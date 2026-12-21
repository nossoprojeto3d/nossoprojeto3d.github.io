/* Robô do espelho de grupos do Nossos Achadinhos (substitui o "Espelhar grupo" da EVOLT).
   Fica ligado o tempo todo no Mac (servico.command instala como serviço) e, no futuro, num servidor.
   É o único aparelho conectado do chip provisório: também envia os posts do Clonar oferta / Nova oferta (tabela achadinhos_envios).

   Para cada mensagem nova de um grupo de origem: acha o link do ML, troca pelo nosso meli.la (Worker achadinhos-ml),
   monta o post com o Template do app, aplica as regras da fila e põe na fila de envio. Lista de cupons sai na hora.
   Configuração, pedidos (QR, sair) e a linha do tempo passam pelo Supabase (função achadinhos_robo, com a chave
   guardada em <pasta>/chave). Modo 'simular' faz tudo menos enviar.
   Rodar na mão: node espelho/robo.mjs   (pasta: ESPELHO_PASTA, padrão ~/Library/Application Support/Nossos Achadinhos Espelho) */
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import sharp from 'sharp';
import { criaConexao } from '../whatsapp.mjs';
import { traduzErroRobo, criaRobo } from '../nucleo.mjs';
import { paginaViva } from './pagina.mjs';
import { comMarca } from './marca.mjs';
import { classifica, viraCupom, montaOferta, montaCupom, comCodigos } from './montagem.mjs';
import * as R from './regras.mjs';
import * as A from './agenda.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SITE = join(AQUI, '..', '..', 'public', 'achadinhos');
const PASTA = process.env.ESPELHO_PASTA || join(homedir(), 'Library', 'Application Support', 'Nossos Achadinhos Espelho');
const ARQ_ESTADO = join(PASTA, 'estado.json');
const CHAVE = readFileSync(join(PASTA, 'chave'), 'utf8').trim();
const CFG = (() => { const c = { window: {} }; vm.runInNewContext(readFileSync(join(SITE, 'config.js'), 'utf8'), c); return c.window.NA_CONFIG; })();
const pagina = paginaViva(join(SITE, 'index.html'));
const IMG_CUPOM = 'arquivo:' + join(SITE, 'cupom-padrao.jpg');

const espera = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), ...a);

/* ---------- estado guardado no disco (sobrevive a reinício) ---------- */
let E = { fila: [], enviados: [], ultimo: {}, pedidoVisto: '', vistos: [], aprovar: [], codAprova: 0 };
try { if (existsSync(ARQ_ESTADO)) E = { ...E, ...JSON.parse(readFileSync(ARQ_ESTADO, 'utf8')) }; } catch (e) { log('estado.json ilegível, começando do zero'); }
let tGuarda;
function guarda() {
  clearTimeout(tGuarda);
  tGuarda = setTimeout(() => { writeFileSync(ARQ_ESTADO + '.tmp', JSON.stringify(E)); renameSync(ARQ_ESTADO + '.tmp', ARQ_ESTADO); }, 500);
}

/* ---------- Supabase (só pela função achadinhos_robo) e Worker ---------- */
async function rpc(acao, dados = {}) {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/achadinhos_robo`, {
    method: 'POST', headers: { apikey: CFG.supabaseKey, 'content-type': 'application/json' },
    body: JSON.stringify({ chave: CHAVE, acao, dados }), signal: AbortSignal.timeout(15000)
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && j.message) || 'Supabase ' + r.status);
  return j;
}
async function worker(caminho, corpo) {
  const r = await fetch(CFG.ml + caminho, {
    method: corpo ? 'POST' : 'GET', headers: { 'x-robo-chave': CHAVE, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(30000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'falha'), { codigo: j.erro || 'ml-fora' });
  return j;
}
const ERRO_ML = {
  'sem-produto': 'o link não leva a um produto', lista: 'o link é de uma lista, sem cupom', 'sem-sessao': 'o Mercado Livre não está conectado no app',
  sessao: 'a conexão com o Mercado Livre venceu: reconecte em Ajustes', 'ml-recusou': 'o ML não gerou o link desse produto',
  'nao-ml': 'o link não é do Mercado Livre', 'sem-acesso': 'o gerador de links não aceitou a chave do robô', 'ml-fora': 'o Mercado Livre não respondeu'
};

/* ---------- configuração vinda da tela Espelhar ---------- */
let conf = { modo: 'desligado', filas: [] }, agenda = { rotinas: [] }, pedido = null, modelos = { oferta: '', cupom: '' }, mlVencido = false;
/* etiqueta do ML: a 1ª fila usa achadosfila1 e a 2ª achadosfila2 se a tela ainda não gravou outra ('' = a da conta) */
const filas = () => (conf.filas || []).map((f, i) => f && { ...R.FILA_PADRAO, etiqueta: i < 2 ? 'achadosfila' + (i + 1) : '', ...f }).filter(f => f && f.ativa !== false);
async function leConfig() {
  const r = await rpc('ler');
  conf = { modo: 'desligado', filas: [], ...(r.espelho || {}) };
  pedido = r.espelho_pedido || null;
  agenda = { rotinas: [], ...(r.agenda || {}) };
}
async function leModelos() {
  try { const m = await worker('/api/modelo'); modelos = { oferta: m.oferta?.texto || '', cupom: m.cupom?.texto || '' }; }
  catch (e) { log('não consegui ler o Template:', e.message); }
}

/* ---------- avisos no WhatsApp particular do Junior ----------
   Números em <pasta>/avisos.json ({ "numeros": ["55DDD...", ...] }, Junior e Thai), fora do código. Só uma mensagem por problema,
   com intervalo mínimo por tipo. O robô não avisa que ele mesmo caiu (o chip cai junto): avisa quando volta. */
const AVISOS = (() => { try { return JSON.parse(readFileSync(join(PASTA, 'avisos.json'), 'utf8')); } catch (e) { return {}; } })();
const NUMEROS_AVISO = AVISOS.numeros || (AVISOS.numero ? [AVISOS.numero] : []);
const jidsAviso = {};
let avisosPendentes = [];
const hora = ms => new Date(ms).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
async function avisa(tipo, texto, intervaloMin = 60, cabeca = '🤖 *Robô do Achadinhos*\n', numeros = NUMEROS_AVISO) {
  if (!numeros.length) return;
  E.avisos = E.avisos || {};
  if (Date.now() - (E.avisos[tipo] || 0) < intervaloMin * 60e3) return;
  E.avisos[tipo] = Date.now(); guarda();
  if (conexao.estado() !== 'conectado') { avisosPendentes.push(texto); return; }
  for (const [i, num] of numeros.entries()) {
    try {
      if (i) await espera(3000 + Math.random() * 3000);
      jidsAviso[num] = jidsAviso[num] || await conexao.contato(num);
      if (!jidsAviso[num]) { log(`o número ${num} não tem WhatsApp`); continue; }
      await conexao.enviaTexto(jidsAviso[num], cabeca + texto);
      log(`aviso "${tipo}" enviado para ${num.slice(-4)}`);
    } catch (e) { log('aviso não saiu:', e.message); }
  }
}
async function mandaPendentes() {
  const l = avisosPendentes; avisosPendentes = [];
  for (const t of l) { E.avisos.pendente = 0; await avisa('pendente', t, 0); }
}
let errosSeguidos = 0;
function resultadoEnvio(erro) {
  if (!erro) { errosSeguidos = 0; return; }
  if (++errosSeguidos === 3) avisa('erros', `⚠️ 3 envios seguidos falharam. Último erro: ${erro}. Confira o app (aba Espelhar).`);
}
function marcaMl(vencido) {
  if (vencido && !mlVencido) avisa('ml', '⚠️ A conexão com o Mercado Livre venceu: as ofertas do Espelhar não estão saindo. Reconecte em Ajustes › Mercado Livre no app.', 180);
  if (!vencido && mlVencido && E.avisos?.ml) avisa('ml-ok', '✅ Mercado Livre reconectado: as ofertas voltaram a sair.', 0);
  mlVencido = vencido;
}

/* ---------- WhatsApp ---------- */
let grupos = [], publicar = () => {}, foraDesde = 0;
const conexao = criaConexao(join(PASTA, 'sessao'), ev => {
  log({ qr: 'QR Code pronto na tela Espelhar.', conectado: `Conectado ao WhatsApp (${conexao.numero()}).`, saiu: 'O número foi desconectado.' }[ev] || ev);
  if (ev === 'conectado') {
    atualizaGrupos();
    const fora = foraDesde ? Date.now() - foraDesde : 0;
    if (fora > 10 * 60e3) avisa('volta', `🔄 O WhatsApp do robô voltou às ${hora(Date.now())}. Ficou fora desde ${hora(foraDesde)}.`, 0);
    foraDesde = 0;
    setTimeout(mandaPendentes, 3000);
    /* uma vez por lista de números: confirma que o aviso chega */
    const lista = NUMEROS_AVISO.join(',');
    if (lista && E.avisosConfirmados !== lista) setTimeout(() => { E.avisosConfirmados = lista; avisa('confirma', '✅ Avisos ligados. Vou mandar mensagem aqui quando:\n• a conexão com o Mercado Livre vencer;\n• 3 envios seguidos falharem;\n• eu voltar depois de ficar parado (Mac desligado, dormindo ou sem internet).', 0); }, 8000);
  } else if (!foraDesde) foraDesde = Date.now();
  publicar(true);
}, {
  aoMensagem: m => { corrente = corrente.then(() => recebe(m)).catch(e => log('erro ao processar:', e.message)); },
  aoParticular: m => { corrente = corrente.then(() => respostaAprovacao(m)).catch(e => log('erro na resposta de aprovação:', e.message)); }
});
let corrente = Promise.resolve();
async function atualizaGrupos() {
  try { grupos = await conexao.grupos(); publicar(true); } catch (e) { log('não li os grupos:', e.message); }
}
const nomeDoGrupo = jid => (grupos.find(g => g.jid === jid) || {}).nome || jid;

/* ---------- linha do tempo (achadinhos_espelho) ---------- */
let pendentes = new Map(), tEventos;
function registra(item) {
  pendentes.set(item.id, {
    id: item.id, criado_em: new Date(item.chegou).toISOString(), fila: item.filaNome, origem: item.origemNome, tipo: item.tipo,
    situacao: item.situacao, motivo: item.motivo || null, titulo: item.titulo || null, preco: item.preco || null,
    original: item.original || null, texto: item.mensagens ? item.mensagens[0].texto : null, foto: item.mensagens && item.mensagens[0].tipo === 'imagem' && !item.mensagens[0].url.startsWith('arquivo:') ? item.mensagens[0].url : null,
    sai_em: item.sai_em ? new Date(item.sai_em).toISOString() : null, enviado_em: item.enviado_em ? new Date(item.enviado_em).toISOString() : null
  });
  clearTimeout(tEventos);
  tEventos = setTimeout(mandaEventos, 1500);
}
async function mandaEventos() {
  if (!pendentes.size) return;
  const lote = [...pendentes.values()]; pendentes = new Map();
  try { await rpc('eventos', lote); }
  catch (e) { log('linha do tempo não subiu, tento de novo:', e.message); for (const x of lote) if (!pendentes.has(x.id)) pendentes.set(x.id, x); tEventos = setTimeout(mandaEventos, 30000); }
}

/* ---------- recebendo do grupo de origem ---------- */
async function recebe(m) {
  if (conf.modo === 'desligado') return;
  for (const fila of filas().filter(f => (f.origens || []).includes(m.jid))) {
    const id = `${m.id}:${fila.id || fila.nome}`;
    if (E.vistos.includes(id)) continue;
    E.vistos = E.vistos.concat(id).slice(-1000);
    await processa(fila, m, id);
  }
  guarda();
}

async function processa(fila, m, id) {
  const P = pagina(), agora = Date.now();
  const item = { id, fila: fila.id || fila.nome, filaNome: fila.nome, origemNome: nomeDoGrupo(m.jid), chegou: Math.min(agora, m.em || agora), situacao: 'fila', original: m.texto };  /* hora da mensagem: a que chegou atrasada (sem internet) vence pelo tempo real */
  const barra = motivo => { item.situacao = 'bloqueada'; item.motivo = motivo; registra(item); log(`[${fila.nome}] bloqueada: ${motivo}`); };
  let cls = classifica(P, m.texto);
  if (cls.tipo === 'ignorar') return;                        /* conversa do grupo, sem oferta: nem entra na linha do tempo */
  item.tipo = cls.tipo; item.titulo = P.ler(m.texto).produto || 'Mensagem do grupo';
  if (!R.dentroDoHorario(fila, agora)) return barra('fora do horário da fila');
  /* aqui só as bloqueadas: a palavra-chave pode estar só no nome do produto do ML, conferido depois */
  const bloq = fila.tipo === 'chave' ? { ok: true } : R.passaPalavras(fila, m.texto);
  if (!bloq.ok) return barra(bloq.motivo);

  let conv = null;
  if (cls.tipo === 'oferta') {
    try { conv = await worker('/api/converter', { url: cls.link, etiqueta: fila.etiqueta || '' }); marcaMl(false); }
    catch (e) {
      if (viraCupom(P, m.texto, e.codigo)) cls = { tipo: 'cupom' };
      else {
        if (e.codigo === 'sessao' || e.codigo === 'sem-sessao') { marcaMl(true); publicar(true); }
        item.situacao = 'erro'; item.motivo = ERRO_ML[e.codigo] || 'não consegui gerar o nosso link'; registra(item); return;
      }
    }
  }

  if (cls.tipo === 'cupom') {
    item.tipo = 'cupom';
    if (!fila.cupons) return barra('espelhar lista de cupons está desligado');
    const palC = R.passaPalavras(fila, m.texto);
    if (!palC.ok) return barra(palC.motivo);
    const post = montaCupom(P, m.texto, modelos.cupom, conf.linkCupons, IMG_CUPOM);
    Object.assign(item, { titulo: post.titulo, mensagens: post.mensagens, codigos: [...post.codigos], chave: 'cupom:' + [...post.codigos].sort().join(',') });
    if (R.repetido(E.enviados, item.chave, agora)) return barra('essa lista já saiu nas últimas 12 h');
    log(`[${fila.nome}] lista de cupons: sai agora`);
    return envia(fila, item);                                 /* lista sai na hora, fora do intervalo */
  }

  const nomeDaMensagem = item.titulo;
  const post = montaOferta(P, m.texto, conv, modelos.oferta, fila.comImagem !== false);
  Object.assign(item, { titulo: post.titulo, preco: post.preco, mensagens: post.mensagens, chave: R.chaveDoProduto(post.titulo),
    link: conv.curto, mlPreco: typeof conv.preco === 'number' ? conv.preco : null, temCupom: post.temCupom, pix: /\bpix\b/i.test(m.texto) });
  /* link que cai em outro produto no ML: nem aprovação resolve (o link está errado), então barra */
  const bate = R.produtoBate(m.texto, nomeDaMensagem, conv && conv.titulo);
  if (!bate.ok) return barra(bate.motivo);
  const pal = R.passaPalavras(fila, m.texto + '\n' + post.titulo);   /* mensagem + nome do produto no ML */
  if (!pal.ok) return barra(pal.motivo);
  const preco = R.passaPreco(fila, post.preco);
  if (!preco.ok) return barra(preco.motivo);
  const susp = R.precoSuspeito(post.preco, conv);
  if (!susp.ok) {
    /* preço que não bate com o anúncio: não sai sozinho, vai para o particular do Junior e da Thai aprovarem */
    if (conf.modo !== 'ligado' || !NUMEROS_AVISO.length) return barra(susp.motivo);
    item.motivo = susp.motivo;
    return pedeAprovacao(fila, item);
  }
  /* preço abaixo do anúncio sem falar de cupom: quem abrir o link vai ver outro preço */
  const anun = R.confereAnuncio(item, null, item.mlPreco);
  if (!anun.ok) return barra(anun.motivo);
  const rep = R.decideRepetido(E.enviados, E.fila, item.chave, item.preco, agora);
  if (rep.acao === 'barra') return barra(rep.motivo);
  if (rep.acao === 'troca') {
    /* o mesmo produto chegou mais barato: entra no lugar do que estava esperando */
    const i = E.fila.indexOf(rep.alvo);
    Object.assign(rep.alvo, { situacao: 'descartada', motivo: `chegou o mesmo produto mais barato (${item.preco})` });
    registra(rep.alvo);
    item.motivo = `mais barato que o que estava na fila (${rep.alvo.preco})`;
    E.fila.splice(i, 1, item);
    previsao(fila); guarda();
    return log(`[${fila.nome}] trocado pelo mais barato: ${item.titulo}`);
  }
  if (rep.baixou) item.motivo = rep.baixou;
  E.fila.push(item);
  previsao(fila);
  log(`[${fila.nome}] na fila: ${item.titulo}`);
}

/* ---------- preço suspeito: aprovação no particular ----------
   O post vai para os números de avisos.json com um número (nº 12). Respondem "12" (ou "SIM 12") para mandar assim ou
   "12 25,00" para mandar com o preço corrigido; "NÃO 12" ainda descarta, mas não aparece no pedido. Aprovada, entra na fila normal; sem resposta em 2 h, é descartada. */
const APROVA_HORAS = 2;
async function pedeAprovacao(fila, item) {
  E.codAprova = (E.codAprova % 99) + 1;
  Object.assign(item, { situacao: 'aprovar', cod: E.codAprova, pedidoEm: Date.now(), avisado: false });
  E.aprovar = (E.aprovar || []).filter(x => x.cod !== item.cod).concat(item);
  item.motivo = `nº ${item.cod} esperando aprovação no WhatsApp (${item.motivo})`;
  registra(item); guarda();
  log(`[${fila.nome}] preço suspeito, pedi aprovação (nº ${item.cod}): ${item.titulo}`);
  await avisaAprovacao(item);
}
async function avisaAprovacao(item) {
  if (item.avisado || conexao.estado() !== 'conectado') return;
  item.avisado = true; guarda();
  const post = item.mensagens[0], cod = item.cod;
  const pedido = (item.teste ? '🧪 *TESTE: responda à vontade, nada vai pro grupo.*\n\n' : '') + R.textoAprovacao(item, APROVA_HORAS);
  for (const [i, num] of NUMEROS_AVISO.entries()) {
    try {
      if (i) await espera(3000 + Math.random() * 3000);
      jidsAviso[num] = jidsAviso[num] || await conexao.contato(num);
      if (!jidsAviso[num]) { log(`o número ${num} não tem WhatsApp`); continue; }
      if (post.tipo === 'imagem') await conexao.enviaImagem(jidsAviso[num], await imagem(post.url), post.texto);
      else await conexao.enviaTexto(jidsAviso[num], post.texto);
      await espera(1500);
      await conexao.enviaTexto(jidsAviso[num], pedido);
      log(`pedido de aprovação nº ${cod} enviado para ${num.slice(-4)}`);
    } catch (e) { log('pedido de aprovação não saiu:', e.message); }
  }
}
/* a mensagem veio do Junior ou da Thai? (compara os 8 últimos dígitos, por causa do 9 a mais e do @lid) */
const digitos = j => String(j || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function ehDosAvisos(m) {
  const meus = NUMEROS_AVISO.map(n => digitos(n).slice(-8)).concat(Object.values(jidsAviso).filter(Boolean).map(j => digitos(j).slice(-8)));
  return [m.jid, ...(m.alt || [])].some(j => { const d = digitos(j); return d.length >= 8 && meus.includes(d.slice(-8)); });
}
async function respostaAprovacao(m) {
  if (!(E.aprovar || []).length || !ehDosAvisos(m)) return;
  const r = R.leResposta(m.texto, E.aprovar.map(x => x.cod));
  if (!r) return;
  const responde = t => conexao.enviaTexto(m.jid, '🤖 ' + t).catch(e => log('resposta não saiu:', e.message));
  const it = E.aprovar.find(x => x.cod === r.cod);
  if (!it) return responde(`Não tem oferta nº ${r.cod} esperando aprovação (já foi respondida ou passou das ${APROVA_HORAS} h).`);
  E.aprovar = E.aprovar.filter(x => x !== it);
  if (it.teste) {                                           /* pedido de teste: só diz o que faria, nada entra na fila */
    guarda();
    return responde(`🧪 TESTE: ${r.acao === 'nao' ? `a nº ${it.cod} seria descartada` : `a nº ${it.cod} entraria na fila${r.preco ? ` por R$ ${r.preco}` : ' como está'}`}. Nada foi pro grupo.`);
  }
  if (r.acao === 'nao') {
    Object.assign(it, { situacao: 'descartada', motivo: 'recusada no WhatsApp' }); registra(it); guarda();
    log(`nº ${it.cod} recusada no WhatsApp`);
    return responde(`🗑️ Oferta nº ${it.cod} descartada. Não vai pro grupo.`);
  }
  if (r.preco) {
    const novo = 'R$ ' + r.preco, velho = String(it.preco || '').split(' no ')[0].split(' em ')[0];
    const sem = v => v.replace(/^R\$\s*/, '');
    const troca = t => !velho ? t : t.includes(velho) ? t.split(velho).join(novo) : t.split(sem(velho)).join(sem(novo));
    it.mensagens = it.mensagens.map((x, i) => i ? x : { ...x, texto: troca(x.texto) });
    it.preco = String(it.preco || novo).replace(velho || /^$/, novo) || novo;
  }
  const f = filas().find(x => (x.id || x.nome) === it.fila);
  if (!f) { Object.assign(it, { situacao: 'descartada', motivo: 'a fila foi desligada' }); registra(it); guarda(); return responde(`A fila dessa oferta foi desligada, então a nº ${it.cod} não saiu.`); }
  const rep = R.decideRepetido(E.enviados, E.fila, it.chave, it.preco, Date.now());
  if (rep.acao === 'barra') { Object.assign(it, { situacao: 'descartada', motivo: rep.motivo }); registra(it); guarda(); return responde(`A nº ${it.cod} não vai sair: ${rep.motivo}.`); }
  if (rep.acao === 'troca') { Object.assign(rep.alvo, { situacao: 'descartada', motivo: `aprovada no WhatsApp mais barata (${it.preco})` }); registra(rep.alvo); E.fila = E.fila.filter(x => x !== rep.alvo); }
  Object.assign(it, { situacao: 'fila', chegou: Date.now(), aprovado: true, motivo: r.preco ? `aprovada no WhatsApp com o preço ${it.preco}` : 'aprovada no WhatsApp' });
  delete it.avisado;
  E.fila.push(it); previsao(f); registra(it); guarda();
  log(`nº ${it.cod} aprovada no WhatsApp: ${it.titulo} (${it.preco})`);
  return responde(`✅ Oferta nº ${it.cod} aprovada${r.preco ? ` por ${it.preco}` : ''}. Entrou na fila e sai por volta das ${hora(it.sai_em || Date.now())}.`);
}

/* recalcula o "sai às" de quem está na fila */
function previsao(fila) {
  const daFila = E.fila.filter(x => x.fila === (fila.id || fila.nome) && x.situacao === 'fila');
  R.previsoes(fila, daFila, Date.now(), E.ultimo[fila.id || fila.nome]).forEach((t, i) => {
    if (daFila[i].sai_em !== t) { daFila[i].sai_em = t; registra(daFila[i]); }
  });
  guarda();
}

/* ---------- envio ---------- */
let enviando = false;
/* foto do ML sempre no tamanho cheio (ofertas que já estavam na fila ainda vêm com a miniatura -R de 70 px) */
const fotoGrande = url => url.replace(/\/D_(?:Q_|NQ_)?NP_(?:2X_)?(\d+-[A-Z]{3}\d+_\d+)-[A-Z]\.(?:webp|jpe?g|png)$/i, '/D_NQ_NP_2X_$1-F.webp');
async function imagem(url) {
  if (!url.startsWith('arquivo:')) url = fotoGrande(url);
  const bruta = url.startsWith('arquivo:') ? readFileSync(url.slice(8))
    : Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(15000) })).arrayBuffer());
  if (url.startsWith('arquivo:')) return sharp(bruta).jpeg({ quality: 88 }).toBuffer();
  /* foto do produto: com a faixa "Nosso Projeto 3D" em cima; se a faixa falhar, vai a foto pura */
  try { return await comMarca(bruta); } catch (e) { log('faixa da foto falhou:', e.message); return sharp(bruta).jpeg({ quality: 88 }).toBuffer(); }
}
/* preço de agora do produto do nosso meli.la (null quando o ML não respondeu: aí não dá para conferir) */
async function precoAgora(link) {
  if (!link) return null;
  try { const r = await worker('/api/preco', { url: link }); return typeof r.preco === 'number' ? r.preco : null; }
  catch (e) { log('não conferi o preço agora:', e.message); return null; }
}

async function envia(fila, item) {
  /* 12/12/2026: confere o anúncio logo antes de postar; a promoção pode ter acabado enquanto esperava na fila.
     Não passou: não sai e fica na linha do tempo com o motivo (sem aviso no particular, pedido do Junior). */
  let mlAgora = null;
  if (item.tipo === 'oferta' && item.link && !item.aprovado) {
    mlAgora = await precoAgora(item.link);
    const c = R.confereAnuncio(item, item.mlPreco, mlAgora);
    if (!c.ok) {
      Object.assign(item, { situacao: 'descartada', motivo: 'não saiu: ' + c.motivo }); registra(item); guarda();
      return log(`[${fila.nome}] descartada na hora de sair: ${c.motivo} (${item.titulo})`);
    }
  }
  const agora = Date.now();
  E.ultimo[fila.id || fila.nome] = item.tipo === 'cupom' ? (E.ultimo[fila.id || fila.nome] || 0) : agora;
  E.enviados = E.enviados.filter(x => agora - x.em < 24 * 3600e3).concat({ chave: item.chave, em: agora, preco: R.numeroDoPreco(item.preco) || null });
  if (conf.modo === 'simular') {
    item.situacao = 'simulada'; item.enviado_em = agora; item.motivo = null;
    registra(item); guarda(); log(`[${fila.nome}] simulada: ${item.titulo}`); return;
  }
  if (conexao.estado() !== 'conectado') { item.situacao = 'erro'; item.motivo = 'o robô está desconectado do WhatsApp'; registra(item); guarda(); return; }
  item.situacao = 'enviando'; registra(item);
  let buf = null;
  const falhas = [];
  /* item que entrou na fila antes de 8/12/2026 tem os códigos em mensagens separadas: junta no post (uma mensagem só) */
  if (item.mensagens.length > 1) item.mensagens = [{ ...item.mensagens[0], texto: comCodigos(item.mensagens[0].texto, item.mensagens.slice(1).map(m => m.texto)) }];
  const destinos = (fila.destinos || []).filter(j => /@g\.us$/.test(j));
  for (const [i, jid] of destinos.entries()) {
    if (i) await espera(10000 + Math.random() * 10000);        /* 10 a 20 s entre grupos (cuidado contra banimento) */
    try {
      for (const [k, msg] of item.mensagens.entries()) {
        if (k) await espera(1000 + Math.random() * 2000);
        if (msg.tipo === 'imagem') {
          try { buf = buf || await imagem(msg.url); } catch (e) { buf = null; }
          if (buf) await conexao.enviaImagem(jid, buf, msg.texto); else await conexao.enviaTexto(jid, msg.texto);
        } else await conexao.enviaTexto(jid, msg.texto);
      }
    } catch (e) { falhas.push(`${nomeDoGrupo(jid)}: ${traduzErroRobo(e && e.message)}`); }
  }
  item.enviado_em = Date.now();
  item.situacao = !destinos.length ? 'erro' : falhas.length === destinos.length ? 'erro' : 'enviada';
  resultadoEnvio(falhas[0] || (!destinos.length ? 'fila sem grupo de destino' : null));
  item.motivo = !destinos.length ? 'a fila não tem grupo de destino' : falhas.join('; ') || null;
  /* cupons da última lista que saiu: a Agenda usa no campo {cupons} */
  if (item.tipo === 'cupom' && item.situacao === 'enviada' && item.codigos && item.codigos.length) E.cupons = { codigos: item.codigos, em: Date.now() };
  /* oferta enviada: o robô confere o preço por 3 h e avisa no grupo se a oferta acabar (conferirEnviadas) */
  const mlEnvio = mlAgora || item.mlPreco;
  if (item.tipo === 'oferta' && item.situacao === 'enviada' && item.link && mlEnvio)
    E.conferir = (E.conferir || []).concat({ id: item.id, fila: item.fila, titulo: item.titulo, preco: item.preco, link: item.link, ml: mlEnvio, em: Date.now() });
  registra(item); guarda();
  log(`[${fila.nome}] ${item.situacao}: ${item.titulo}${item.motivo ? ' (' + item.motivo + ')' : ''}`);
}

/* ---------- oferta que acabou depois de enviada (12/12/2026) ----------
   A cada 30 min confere as ofertas enviadas nas últimas 3 h. Se o anúncio subiu mais de 5% desde o envio, manda no(s)
   grupo(s) de destino da fila um aviso de que a oferta acabou (pedido do Junior: no grupo, não no particular).
   Um aviso por oferta, 10 a 20 s entre grupos. Cupom que acabou não aparece no preço do anúncio: esse não dá para ver. */
const CONFERE_HORAS = 3, CONFERE_MIN = 30;
let conferindo = false;
async function conferirEnviadas() {
  if (conferindo || conf.modo !== 'ligado' || conexao.estado() !== 'conectado') return;
  const agora = Date.now();
  if (agora - (E.conferidoEm || 0) < CONFERE_MIN * 60e3) return;
  conferindo = true; E.conferidoEm = agora;
  try {
    E.conferir = (E.conferir || []).filter(x => agora - x.em < CONFERE_HORAS * 3600e3);
    for (const x of E.conferir.slice()) {
      const novo = await precoAgora(x.link);
      if (!R.subiuDepois(x.ml, novo)) continue;
      E.conferir = E.conferir.filter(y => y !== x); guarda();      /* tira antes: se cair no meio, não repete */
      const f = filas().find(y => (y.id || y.nome) === x.fila);
      const destinos = ((f && f.destinos) || []).filter(j => /@g\.us$/.test(j));
      const texto = R.textoOfertaAcabou(pagina().nomeCurto(x.titulo), x.preco, hora(x.em), novo);
      for (const [i, jid] of destinos.entries()) {
        if (i) await espera(10000 + Math.random() * 10000);
        try { await conexao.enviaTexto(jid, texto); }
        catch (e) { log(`aviso de oferta encerrada não saiu em ${nomeDoGrupo(jid)}:`, e.message); }
      }
      log(`oferta encerrada avisada no grupo: ${x.titulo} (${x.preco} → R$ ${novo})`);
      await espera(5000);
    }
  } finally { conferindo = false; guarda(); }
}

/* ---------- Agenda: mensagens e enquetes no dia e hora marcados (achadinhos_ajustes 'agenda') ---------- */
E.agenda = E.agenda || {};          /* { [id]: 'AAAA-MM-DD' do último envio } */
E.agendaRes = E.agendaRes || {};    /* { [id]: { em, erro } } para a tela */
let agendando = false;
async function mandaRotina(r) {
  const agora = Date.now();
  const cupons = E.cupons && agora - E.cupons.em < 24 * 3600e3 ? E.cupons.codigos : [];
  const texto = A.preenche(r.texto, agora, { cupons });
  const opcoes = (r.opcoes || []).map(o => String(o).trim()).filter(Boolean);
  const falhas = [], destinos = (r.destinos || []).filter(j => /@g\.us$/.test(j));
  for (const [i, jid] of destinos.entries()) {
    if (i) await espera(10000 + Math.random() * 10000);        /* 10 a 20 s entre grupos */
    try {
      if (r.tipo === 'enquete') await conexao.enviaEnquete(jid, texto, opcoes, !!r.multipla);
      else await conexao.enviaTexto(jid, texto);
    } catch (e) { falhas.push(`${nomeDoGrupo(jid)}: ${traduzErroRobo(e && e.message)}`); }
  }
  const erro = falhas.length ? falhas.join('; ') : null;
  E.agendaRes[r.id] = { em: new Date().toISOString(), erro };
  resultadoEnvio(erro);
  log(`[agenda] ${r.nome || r.id}: ${erro || 'enviada'}`);
  guarda(); publicar(true);
}
async function atendeAgenda() {
  if (agendando || conexao.estado() !== 'conectado') return;
  const lista = A.vencidas(agenda.rotinas, Date.now(), E.agenda);
  if (!lista.length) return;
  agendando = true;
  try {
    for (const r of lista) {
      E.agenda[r.id] = A.dataDe(Date.now()); guarda();          /* marca antes: se cair no meio, não repete */
      await mandaRotina(r);
    }
  } finally { agendando = false; }
}

async function tique() {
  if (enviando) return;
  enviando = true;
  try {
    const agora = Date.now(), fs = filas();
    for (const it of E.fila) {                                 /* fila apagada, venceu ou robô desligado */
      const f = fs.find(x => (x.id || x.nome) === it.fila);
      if (!f) { it.situacao = 'descartada'; it.motivo = 'a fila foi desligada'; }
      else if (R.venceu(f, it, agora)) { it.situacao = 'descartada'; it.motivo = `esperou mais de ${f.maxEsperaMin >= 60 ? f.maxEsperaMin / 60 + ' h' : f.maxEsperaMin + ' min'} na fila`; }
      else if (conf.modo === 'desligado') { it.situacao = 'descartada'; it.motivo = 'o espelho foi desligado'; }
      if (it.situacao !== 'fila') registra(it);
    }
    E.fila = E.fila.filter(x => x.situacao === 'fila');
    /* pedidos de aprovação: manda os que ficaram sem aviso (chip estava fora) e descarta os sem resposta */
    for (const it of E.aprovar || []) {
      if (agora - it.pedidoEm > APROVA_HORAS * 3600e3) { Object.assign(it, { situacao: 'descartada', motivo: `preço suspeito e ninguém aprovou em ${APROVA_HORAS} h` }); if (!it.teste) registra(it); }
      else if (!it.avisado) await avisaAprovacao(it);
    }
    E.aprovar = (E.aprovar || []).filter(x => x.situacao === 'aprovar');
    for (const f of fs) {
      const prox = E.fila.find(x => x.fila === (f.id || f.nome));
      if (!prox || !R.podeEnviar(f, agora, E.ultimo[f.id || f.nome])) continue;
      E.fila = E.fila.filter(x => x !== prox);
      await envia(f, prox);
      previsao(f);
    }
    guarda();
  } finally { enviando = false; }
}

/* ---------- estado para a tela (achadinhos_ajustes 'espelho_estado') ---------- */
let ultimoEstado = '', ultimoEnvioEstado = 0;
publicar = async (forcar) => {
  const est = {
    conectado: conexao.estado() === 'conectado', situacao: conexao.estado(), numero: conexao.numero(), qr: conexao.qr() || '',
    grupos, mlVencido, naFila: E.fila.length, agenda: E.agendaRes, visto_em: new Date().toISOString()
  };
  const sem = JSON.stringify({ ...est, visto_em: 0 });
  if (!forcar && sem === ultimoEstado && Date.now() - ultimoEnvioEstado < 60000) return;
  ultimoEstado = sem; ultimoEnvioEstado = Date.now();
  try { await rpc('estado', est); } catch (e) { log('estado não subiu:', e.message); }
};

async function atendePedido() {
  if (!pedido || !pedido.em || pedido.em === E.pedidoVisto) return;
  E.pedidoVisto = pedido.em; guarda();
  if (Date.now() - Date.parse(pedido.em) > 5 * 60e3) return;    /* pedido velho (robô estava desligado) */
  log('pedido da tela:', pedido.acao);
  if (pedido.acao === 'qr' && conexao.estado() !== 'conectado') { await conexao.liga().catch(e => log('não liguei:', e.message)); }
  if (pedido.acao === 'sair') { await conexao.sai(); grupos = []; }
  if (pedido.acao === 'grupos') await atualizaGrupos();
  /* "Postar agora" da tela: tira o item da fila e manda já, sem esperar o intervalo */
  if (pedido.acao === 'postar-agora' && pedido.id) {
    const it = E.fila.find(x => x.id === pedido.id), f = it && filas().find(x => (x.id || x.nome) === it.fila);
    if (!it || !f) log('postar agora: o item não está mais na fila');
    else if (enviando) { E.pedidoVisto = null; guarda(); }         /* fila mandando agora: tenta no próximo giro */
    else {
      enviando = true;
      try { E.fila = E.fila.filter(x => x !== it); await envia(f, it); previsao(f); guarda(); }
      finally { enviando = false; }
    }
  }
  /* "Tirar da fila" da tela: a tela manda todos os ids que cancelou nos últimos minutos (o pedido é uma chave só,
     então um cancelamento logo depois do outro não se perde) */
  if (pedido.acao === 'cancelar' && Array.isArray(pedido.ids)) {
    const ids = new Set(pedido.ids.map(String));
    for (const it of E.fila.concat(E.aprovar || []).filter(x => ids.has(x.id))) {
      Object.assign(it, { situacao: 'descartada', motivo: 'cancelada no app' }); registra(it);
      log(`cancelada no app: ${it.titulo}`);
    }
    E.fila = E.fila.filter(x => !ids.has(x.id)); E.aprovar = (E.aprovar || []).filter(x => !ids.has(x.id));
    for (const f of filas()) previsao(f);
    guarda();
  }
  /* reenviar um post pronto pela fila (mesmo caminho do espelho: faixa na foto, grupos de destino da fila) */
  if (pedido.acao === 'reenviar' && pedido.item && Array.isArray(pedido.item.mensagens)) {
    const fs = filas(), fila = fs.find(f => (f.id || f.nome) === pedido.item.fila) || fs[0];
    if (fila) {
      const id = 'reenvio:' + Date.now();
      await envia(fila, { id, chave: id, fila: fila.id || fila.nome, filaNome: fila.nome, origemNome: 'reenvio pelo app', chegou: Date.now(),
        situacao: 'fila', tipo: 'oferta', titulo: pedido.item.titulo, preco: pedido.item.preco, mensagens: pedido.item.mensagens });
    }
  }
  /* "Enviar agora" de uma rotina da Agenda (teste): manda já, sem mexer no envio do dia */
  if (pedido.acao === 'agenda-agora' && pedido.id && conexao.estado() === 'conectado') {
    const r = (agenda.rotinas || []).find(x => x.id === pedido.id);
    if (!r || A.valida(r)) log('agenda agora: rotina não encontrada ou incompleta');
    else if (agendando) { E.pedidoVisto = null; guarda(); }
    else { agendando = true; try { await mandaRotina(r); } finally { agendando = false; } }
  }
  /* teste do pedido de preço suspeito (21/12/2026): mesma mensagem, marcada como teste; a resposta não põe nada na fila */
  if (pedido.acao === 'teste-aprovacao') {
    E.codAprova = (E.codAprova % 99) + 1;
    const original = '🔴🔥 *FILAMENTO PLA VELVET VOOLT3D PRETO 1KG POR R$94,90 A UNIDADE!* 🔥\n\n🎟️ Use o cupom *MELI3E* para chegar nesse valor!\n\n💰 R$40 OFF acima de R$399.\n\n🛒 https://meli.la/2AGYhD4';
    const item = { id: 'teste:' + Date.now(), teste: true, situacao: 'aprovar', cod: E.codAprova, pedidoEm: Date.now(), avisado: false,
      titulo: 'Filamento PLA Velvet Voolt3D Preto 1kg', preco: 'R$ 40,00', mlPreco: 104.9, origemNome: 'TESTE', original,
      mensagens: [{ tipo: 'texto', texto: '🧪 *TESTE: este post não vai pro grupo.*\n\n🔥 *Filamento PLA Velvet Voolt3D Preto 1kg*\n\n💰 *R$ 40,00*\n🎟️ Cupom: *MELI3E*\n\n🛒 https://meli.la/2AGYhD4' }] };
    E.aprovar = (E.aprovar || []).filter(x => x.cod !== item.cod).concat(item); guarda();
    log(`teste do pedido de aprovação (nº ${item.cod})`);
    await avisaAprovacao(item);
  }
  if (pedido.acao === 'teste-avisos') {
    const h = hora(Date.now()), antes = hora(Date.now() - 47 * 60e3);
    await avisa('teste', [
      '🧪 *TESTE: nada disso aconteceu.* São os avisos que eu mando quando algo dá errado:',
      '', '1️⃣ ⚠️ A conexão com o Mercado Livre venceu: as ofertas do Espelhar não estão saindo. Reconecte em Ajustes › Mercado Livre no app.',
      '', '2️⃣ ✅ Mercado Livre reconectado: as ofertas voltaram a sair.',
      '', '3️⃣ ⚠️ 3 envios seguidos falharam. Último erro: NOSSOS ACHADINHOS ✨: o número não pode mandar mensagem nesse grupo. Confira o app (aba Espelhar).',
      '', `4️⃣ 🔄 O WhatsApp do robô voltou às ${h}. Ficou fora desde ${antes}.`,
      '', 'Cada aviso real chega numa mensagem separada, no máximo 1 por hora de cada tipo.'
    ].join('\n'), 0);
  }
  publicar(true);
}

/* ---------- envio do Clonar oferta / Nova oferta (tabela achadinhos_envios) ----------
   Um número só: este robô é o único aparelho conectado do chip. A página grava um post por grupo e espera o resultado. */
const manual = criaRobo(conexao);
let pegando = false;
async function atendeEnvios() {
  if (pegando || conexao.estado() !== 'conectado') return;
  pegando = true;
  try {
    const lista = await rpc('envios');
    for (const v of lista || []) {
      const r = await manual({ acao: 'enviar', jid: v.jid, mensagens: v.mensagens });
      const erro = r.status === 200 ? null : (r.dados && r.dados.erro) || 'o WhatsApp recusou a mensagem';
      log(`envio manual para ${nomeDoGrupo(v.jid)}: ${erro || 'ok'}`);
      resultadoEnvio(erro);
      await rpc('envio_fim', { id: v.id, erro }).catch(e => log('não marquei o envio:', e.message));
    }
  } catch (e) { log('não li os envios:', e.message); }
  finally { pegando = false; }
}

/* ---------- laço principal ---------- */
async function laco() {
  E.sinal = Date.now(); guarda();
  try { await leConfig(); await atendePedido(); } catch (e) { log('não li a configuração:', e.message); }
  await tique().catch(e => log('erro na fila:', e.message));
  atendeAgenda().catch(e => log('erro na agenda:', e.message));
  conferirEnviadas().catch(e => log('erro ao conferir enviadas:', e.message));
  await publicar(false);
}

log(`Espelho ligado. Pasta: ${PASTA}`);
/* o robô estava parado (Mac desligado, dormindo, sem internet ou travado)? avisa assim que o WhatsApp conectar */
if (E.sinal && Date.now() - E.sinal > 10 * 60e3) { foraDesde = E.sinal; }
await leModelos();
setInterval(leModelos, 10 * 60e3);
setInterval(() => { if (conexao.estado() === 'conectado') atualizaGrupos(); }, 30 * 60e3);
if (existsSync(join(PASTA, 'sessao', 'creds.json'))) conexao.liga().catch(e => log('não reconectei:', e.message));
await laco();
setInterval(laco, 10000);
setInterval(atendeEnvios, 2000);
/* vendas da loja Malha (malha/worker): o Worker guarda o aviso e entrega uma vez, com a mesma chave do robô */
async function avisosMalha() {
  const r = await fetch('https://malha.auto-insta.workers.dev/api/avisos', { headers: { 'x-robo-chave': CHAVE }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return;
  const { avisos = [], numeros = [] } = await r.json(); // números do painel › Saúde; vazio = os do avisos.json
  for (const t of avisos) await avisa('malha-' + Date.now(), t, 0, '', numeros.length ? numeros : NUMEROS_AVISO);
}
setInterval(() => avisosMalha().catch(e => log('avisos da Malha:', e.message)), 60e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { await mandaEventos().catch(() => {}); process.exit(0); });
