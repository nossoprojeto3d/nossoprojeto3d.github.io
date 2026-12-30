/* Loja Malha (https://malha.auto-insta.workers.dev), atende a página nossoprojeto3d.com.br/stl/.
   Cliente (token do login no cabeçalho authorization: Bearer):
   GET  /api/modelos               vitrine (só publicados; baixados = compras pagas + grátis, para ordenar)
   POST /api/entrar   {email}      manda o código de 6 dígitos por e-mail (Brevo)
   POST /api/confirmar {email, codigo} → {token}  (vale 90 dias)
   POST /api/sair
   GET  /api/eu                    e-mail, nome e "Meus arquivos" (pedidos pagos e Pix pendentes)
   POST /api/cupom    {codigo, modelo}  confere o cupom e devolve o preço com desconto (sem login)
   GET  /api/comentarios?modelo=ID  "Quem imprimiu": só os aprovados
   POST /api/comentario (formulário: modelo, nome, texto, foto JPEG)  só de quem pegou o arquivo; espera a aprovação no painel
   GET|POST /sair/ID/TOKEN         sair da lista do e-mail de lançamento (e voltar)
   POST /api/comprar  {modelo, licenca, nome?, cupom?}  cria o Pix (ou libera, se grátis) → pedido com QR
   GET  /api/pedido/ID             situação do Pix (confere no Mercado Pago se ainda pendente)
   POST /api/baixar   {pedido}     link de download de uso único, 10 min; quantas vezes quiser
   GET|POST /b/PEDIDO/CHAVE        botão "Baixar agora" do e-mail da compra, sem login: 7 dias e até 5 downloads (o POST manda para o /d/)
   GET  /d/ID                      o ZIP do Drive com LICENCA.txt do comprador dentro
   GET  /f/ID                      foto de modelo
   GET  /m/ID                      link para compartilhar um modelo: prévia com a foto dele e manda para a loja
   GET  /og/ID                     imagem da prévia do modelo (JPEG 1200×630 que o painel gera)
   POST /api/evento   {evento, modelo?, origem?}  soma 1 na contagem do dia (sem login, sem dado pessoal)
   POST /api/mp                    aviso do Mercado Pago (só dispara uma conferência na API, não confia no corpo)
   Painel (token do Supabase de quem é de achadinhos_membros):
   GET  /api/painel                vendas, modelos e saúde (Drive, Brevo, Mercado Pago)
   GET  /api/painel/desempenho     visitas, toques, Pix, vendas e downloads por modelo, origem das visitas e dicas (aba Desempenho)
   GET  /api/painel/drive          arquivos da pasta do Drive que ainda não têm modelo cadastrado
   GET  /api/painel/clientes       comentários, cupons e e-mail de lançamento (aba Clientes)
   POST /api/painel/comentario {id, aprovar}  aprova, ou apaga o comentário e a foto
   POST /api/painel/cupom {codigo, pct, ate?, limite?} cria | {codigo, ativo} liga ou desliga
   POST /api/painel/lancamento {acao: previa|teste|enviar|parar, modelos}  o envio entra na fila e sai no cron
   POST /api/painel/modelo {...}   cria ou altera um modelo (confere o ZIP no Drive)
   POST /api/painel/reenviar {pedido}  manda de novo o e-mail da compra, com o botão de baixar valendo mais 7 dias
   POST /api/painel/no-ar {id, publicado}  liga/desliga o modelo na loja
   POST /api/painel/excluir {id}   sem pedidos: apaga o modelo e as fotos; com pedidos: tira da loja e do painel, e quem comprou continua baixando
   POST /api/painel/manutencao {ligar}  pausa a loja (compras e grátis) ou reabre
   POST /api/painel/destaque {id}  põe (ou tira) o modelo no topo da loja; os outros seguem do mais novo ao mais antigo
   GET  /api/painel/erros          falhas dos últimos 7 dias (Drive, e-mail, Mercado Pago e erros internos) para a tela Erros; o banco guarda 30 dias
   POST /api/painel/erros/lidos    marca todos os erros como lidos (o selo do painel zera, para todos que usam o painel)
   GET  /api/painel/limites        uso de hoje de cada limite grátis (Brevo, Cloudflare, Supabase; usado null = não deu para medir) e downloads de 7 dias, para a aba Saúde
   POST /api/painel/conferir {pedido, codigo}  confere se a licença de um arquivo é verdadeira
   POST /api/painel/foto           corpo = imagem (webp/jpeg/png até 1,5 MB) → {url}
   POST /api/painel/og?id=&foto=   corpo = JPEG da prévia do link do modelo (feito no painel a partir da 1ª foto)
   Robô do WhatsApp (x-robo-chave, a mesma do espelho do Achadinhos):
   GET  /api/avisos                avisos de venda, erros e limites grátis ainda não mandados, com os números que recebem (e marca como mandados; os alertas saem de alertas.mjs no cron) */
import { WorkerEntrypoint } from 'cloudflare:workers';
import { infoArquivo, listaArquivos, pedaco } from './drive.mjs';
import { alertas, usoAtual, planoBrevo, tetos, limitesAgora, RESERVA_COMPRAS } from './alertas.mjs';
import { lerFim, emendaLicenca, conteudoDoCD } from './zip.mjs';
import { emailValido, normalizaEmail, aleatorio, codigoEntrada, idPedido, eventoValido, aparelhoDe, fluxoVenda, dicas, nomeDoArquivo, arquivoAberto, sha256, reais, esperaCodigo, statusDaOrder, textoLicenca, nomeZip, slug, idDrive, linkMakerWorld, precoComercial, codigoLicenca, tipoArquivo, paginaCompartilhar, limpaTextoCliente, codigoCupom, comCupom, emailCodigo, emailCodigoCalculadora, emailCompra, emailLancamento, paginaBaixar, paginaSair } from './loja.mjs';

const ORIGENS = ['https://nossoprojeto3d.com.br', 'http://localhost:4321', 'http://localhost:8788'];
const DIA = 86400e3; // tetos de e-mail e de códigos por dia seguem o plano da Brevo (TETOS em alertas.mjs)
// códigos de login por dia: o resto da cota fica para os e-mails de compra; por IP por hora contra quem pede em massa
const CODIGOS_POR_IP = 10, TENTATIVAS_POR_IP = 30;
// palpites por código: 5 por IP (um estranho sozinho não queima o código do cliente) e 15 no total (contra quem usa muitos IPs)
const PALPITES_POR_IP = 5, PALPITES_POR_CODIGO = 15, FALHAS_ACESSO_POR_IP = 20;
const MP = 'https://api.mercadopago.com', LINKS = 'https://malha.nossoprojeto3d.com.br';

const cors = (req) => {
  const o = req.headers.get('origin');
  return { 'access-control-allow-origin': ORIGENS.includes(o) ? o : ORIGENS[0], 'access-control-allow-headers': 'authorization, content-type, x-robo-chave',
    'access-control-allow-methods': 'GET, POST, OPTIONS', vary: 'origin' };
};
const json = (req, dados, status = 200) => Response.json(dados, { status, headers: cors(req) });
const erro = (req, codigo, status = 400, extra = {}) => json(req, { erro: codigo, ...extra }, status);
const corpo = (req) => req.json().then((b) => (b && typeof b === 'object' && !Array.isArray(b) ? b : {}), () => ({})); // sempre objeto
const agora = () => Date.now();
const dataBR = (t) => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const um = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).first();
const todos = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results;
const roda = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).run();
const saude = (env, tipo, ok, ms, detalhe = '') =>
  roda(env, 'insert into saude (quando, tipo, ok, ms, detalhe) values (?,?,?,?,?)', agora(), tipo, ok ? 1 : 0, ms, String(detalhe).slice(0, 300)).catch(() => {});

/* ---------- limites (D1, atômico) ---------- */
// soma 1 no balde da chave (zera quando a janela vence) e diz se passou de max
async function estourou(env, chave, max, janela) {
  const t = agora();
  const r = await um(env, `insert into limites (chave, n, ate) values (?, 1, ?) on conflict(chave) do update set
    n = case when ate < ? then 1 else n + 1 end, ate = case when ate < ? then excluded.ate else ate end returning n`, chave, t + janela, t, t);
  return r.n > max;
}
// só olha o balde, sem somar
const cheio = async (env, chave, max) => { const r = await um(env, 'select n from limites where chave = ? and ate > ?', chave, agora()); return !!r && r.n >= max; };
// IP guardado só como hash curto
// IPv6 agrupado por /64 (um aparelho troca de endereço dentro do bloco); IPv4 inteiro
const redeIp = (ip) => ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
const chaveIp = async (req, env, tipo) => tipo + ':' + (await sha256(redeIp(req.headers.get('cf-connecting-ip') || 'sem-ip') + ':' + env.SEGREDO)).slice(0, 20);

/* ---------- login ---------- */
async function cliente(req, env) {
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tk) return null;
  const s = await um(env, 'select c.* from sessoes s join clientes c on c.id = s.cliente where s.hash = ? and s.ate > ?', await sha256(tk), agora());
  return s || null;
}

async function emailDoDia(env) {
  const dia = new Date().toISOString().slice(0, 10);
  const r = await um(env, 'select qtd from emails where dia = ?', dia);
  return { dia, qtd: r ? r.qtd : 0 };
}
async function mandaEmail(env, para, assunto, html, texto, headers, nome = 'Malha') {
  // reserva a vaga antes de enviar (atômico); se a Brevo falhar, devolve
  const dia = new Date().toISOString().slice(0, 10), teto = tetos(await planoBrevo(env, { um }));
  const vaga = await um(env, 'insert into emails (dia, qtd) values (?, 1) on conflict(dia) do update set qtd = qtd + 1 where qtd < ? returning qtd', dia, teto.emails);
  if (!vaga) { await saude(env, 'brevo', false, 0, 'limite do dia'); throw new Error('limite de e-mails'); }
  const t0 = agora();
  const r = await fetch((env.BREVO_URL || 'https://api.brevo.com') + '/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': env.BREVO_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { name: nome, email: env.REMETENTE }, to: [{ email: para }], subject: assunto, htmlContent: html, textContent: texto, headers }),
  });
  await saude(env, 'brevo', r.ok, agora() - t0, r.ok ? '' : await r.text());
  if (!r.ok) { await roda(env, 'update emails set qtd = qtd - 1 where dia = ?', dia); throw new Error('brevo ' + r.status); }
}

/* Turnstile (Cloudflare, grátis): só e-mail novo passa por ele. Fora do ar = não trava (os limites seguem valendo) */
const TURNSTILE_TESTE = '1x0000000000000000000000000000000AA'; // chave de teste da Cloudflare: sempre aprova
async function humano(req, env, token) {
  const secret = env.TURNSTILE_SECRET || (env.LOCAL === '1' ? TURNSTILE_TESTE : '');
  if (!secret) return true; // sem segredo configurado não trava o login
  if (!token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST',
      body: new URLSearchParams({ secret, response: String(token).slice(0, 2048), remoteip: req.headers.get('cf-connecting-ip') || '' }) });
    return !!(await r.json()).success;
  } catch { return true; }
}

async function entrar(req, env) {
  const b = await corpo(req), email = normalizaEmail(b.email);
  if (!emailValido(email)) return erro(req, 'email-invalido');
  const t = agora();
  const c = await um(env, 'select envios from codigos where email = ?', email);
  const envios = c ? JSON.parse(c.envios) : [];
  const espera = esperaCodigo(envios, t);
  if (espera) return erro(req, 'espere', 429, { segundos: espera });
  if (await estourou(env, 'email:' + email, 1, 60e3)) return erro(req, 'espere', 429, { segundos: 60 }); // 1/min mesmo com pedidos em paralelo
  if (await estourou(env, await chaveIp(req, env, 'entrar'), CODIGOS_POR_IP, 3600e3)) return erro(req, 'muitos-pedidos', 429);
  // o teto do dia vale só para e-mail novo: quem já é cliente sempre consegue entrar
  const jaCliente = await um(env, 'select 1 from clientes where email = ?', email);
  // e-mail novo prova que é gente; reenviar o código na mesma hora não pede de novo
  if (!jaCliente && !envios.some((x) => t - x < 3600e3) && !(await humano(req, env, b.turnstile))) return erro(req, 'verificar', 403);
  const teto = tetos(await planoBrevo(env, { um }));
  // no plano pago, os últimos créditos do mês ficam para os e-mails de compra
  if (!jaCliente && teto.pago && teto.restam !== null && teto.restam < RESERVA_COMPRAS) return erro(req, 'muitos-pedidos', 429);
  if (!jaCliente && await estourou(env, 'codigos:' + new Date(t).toISOString().slice(0, 10), teto.codigos, DIA)) return erro(req, 'muitos-pedidos', 429);
  const codigo = codigoEntrada();
  const novos = [...envios.filter((x) => t - x < 3600e3), t];
  await roda(env, `insert into codigos (email, hash, ate, tentativas, envios) values (?,?,?,0,?)
    on conflict(email) do update set antes = hash, antes_ate = ate, hash = excluded.hash, ate = excluded.ate, tentativas = 0, envios = excluded.envios`,
    email, await sha256(email + ':' + codigo + ':' + env.SEGREDO), t + 10 * 60e3, JSON.stringify(novos));
  try {
    const e = emailCodigo(codigo, env.LOJA);
    await mandaEmail(env, email, e.assunto, e.html, e.texto);
  } catch (e) { return erro(req, 'email-falhou', 503); }
  return json(req, { ok: true });
}

async function confirmar(req, env) {
  const b = await corpo(req), email = normalizaEmail(b.email), codigo = String(b.codigo || '').replace(/\D/g, '');
  if (await estourou(env, await chaveIp(req, env, 'confirmar'), TENTATIVAS_POR_IP, 3600e3)) return erro(req, 'tentativas', 429);
  const t = agora();
  const v = await um(env, 'select hash, ate from codigos where email = ?', email);
  if (!v || !v.hash || v.ate < t) return erro(req, 'codigo-vencido');
  // balde deste IP para este código (o ate muda a cada código novo)
  const meu = await chaveIp(req, env, 'palpite:' + email + ':' + v.ate);
  if (await cheio(env, meu, PALPITES_POR_IP)) return erro(req, 'tentativas', 429);
  // gasta a tentativa antes de comparar, numa instrução só: palpites em paralelo não passam do teto
  const c = await um(env, 'update codigos set tentativas = tentativas + 1 where email = ? and hash = ? and ate > ? and tentativas < ? returning hash, tentativas, antes, antes_ate', email, v.hash, t, PALPITES_POR_CODIGO);
  if (!c) return erro(req, 'tentativas', 429);
  const dado = await sha256(email + ':' + codigo + ':' + env.SEGREDO);
  if (dado !== c.hash && !(dado === c.antes && c.antes_ate > t)) { // pediu outro e digitou o anterior: vale, no prazo dele
    await estourou(env, meu, PALPITES_POR_IP, v.ate - t + 60e3);
    const n = (await um(env, 'select n from limites where chave = ?', meu))?.n || PALPITES_POR_IP;
    return erro(req, 'codigo-errado', 400, { restam: Math.max(0, Math.min(PALPITES_POR_IP - n, PALPITES_POR_CODIGO - c.tentativas)) });
  }
  const usado = await roda(env, 'update codigos set hash = null, antes = null where email = ? and hash = ?', email, c.hash);
  if (!usado.meta.changes) return erro(req, 'codigo-vencido'); // código de uso único
  await roda(env, 'insert into clientes (email, criado) values (?, ?) on conflict(email) do nothing', email, agora());
  const cl = await um(env, 'select id from clientes where email = ?', email);
  const token = aleatorio(40, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  await roda(env, 'insert into sessoes (hash, cliente, ate) values (?,?,?)', await sha256(token), cl.id, agora() + 90 * DIA);
  return json(req, { token, email });
}

/* ---------- vitrine ---------- */
const PUBLICO = 'id, nome, descricao, preco, preco_comercial, fotos, cores, ficha, conteudo, ordem';
const abreModelo = (m) => m && ({ ...m, fotos: JSON.parse(m.fotos), cores: JSON.parse(m.cores), ficha: JSON.parse(m.ficha), conteudo: JSON.parse(m.conteudo) });
/* manutenção: ninguém compra nem pega grátis; quem já pagou continua baixando */
async function manutencao(env) { const r = await um(env, `select valor from ajustes where chave = 'manutencao'`); return r ? Number(r.valor) : null; }
async function poeManutencao(req, env) {
  const ligar = !!(await corpo(req)).ligar;
  if (ligar) await roda(env, `insert into ajustes (chave, valor) values ('manutencao', ?) on conflict(chave) do nothing`, String(agora()));
  else await roda(env, `delete from ajustes where chave = 'manutencao'`);
  return json(req, { manutencao: await manutencao(env) });
}
// a lista fica 60 s na memória do Worker: contar os pedidos a cada visita gastava as linhas grátis do D1
let vitrine = { ate: 0, l: null };
async function listaVitrine(env) {
  if (vitrine.ate > agora()) return vitrine.l;
  const l = await todos(env, `select ${PUBLICO}, (select count(*) from pedidos p where p.modelo = modelos.id and p.status = 'pago' and ${SEM_TESTE}) as baixados from modelos where publicado = 1 and excluido = 0 order by ordem, criado desc`);
  vitrine = { ate: agora() + 60e3, l };
  return l;
}
async function modelos(req, env) {
  const [l, manut, cupom] = await Promise.all([listaVitrine(env), manutencao(env), um(env, 'select 1 from cupons where ativo = 1 and (ate is null or ate > ?) limit 1', agora())]);
  return new Response(JSON.stringify({ modelos: l.map(abreModelo), manutencao: manut, cupom: !!cupom }), { headers: { ...cors(req), 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
}

/* contagem por dia, modelo, evento e origem: só números, nada que identifique a pessoa */
const EVENTOS_POR_DIA = 15000;
async function evento(req, env) {
  const e = eventoValido(await corpo(req));
  if (!e) return erro(req, 'evento');
  // teto do dia: cada contagem grava umas 3 linhas no D1 (100 mil por dia no plano grátis, as mesmas das vendas); passou, só a contagem para
  if (await cheio(env, 'eventos', EVENTOS_POR_DIA) || await estourou(env, 'eventos', EVENTOS_POR_DIA, DIA)) return json(req, { ok: true });
  if (await estourou(env, await chaveIp(req, env, 'evento'), 600, 3600e3)) return json(req, { ok: true }); // ninguém infla os números sozinho; folga porque a internet do celular divide o IP
  if (e.modelo && !(await um(env, 'select 1 from modelos where id = ? and publicado = 1', e.modelo))) return erro(req, 'modelo', 404);
  const dia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await roda(env, 'insert into metricas (dia, modelo, evento, origem, aparelho, n) values (?,?,?,?,?,1) on conflict(dia, modelo, evento, origem, aparelho) do update set n = n + 1', dia, e.modelo, e.evento, e.origem, aparelhoDe(req.headers.get('user-agent')));
  return json(req, { ok: true });
}

/* ---------- Pix ---------- */
async function mp(env, metodo, caminho, dados, idem) {
  const t0 = agora();
  const r = await fetch((env.MP_URL || MP) + caminho, { method: metodo, headers: { authorization: 'Bearer ' + env.MP_TOKEN, 'content-type': 'application/json', ...(idem ? { 'x-idempotency-key': idem } : {}) },
    body: dados ? JSON.stringify(dados) : undefined });
  const j = await r.json().catch(() => ({}));
  await saude(env, 'mp', r.ok, agora() - t0, r.ok ? '' : r.status + ' ' + JSON.stringify(j).slice(0, 200));
  if (!r.ok) throw new Error('mp ' + r.status);
  return j;
}

const pedidoPublico = (p, m) => ({ id: p.id, status: p.status, valor: p.valor, licenca: p.licenca, modelo: m ? { id: m.id, nome: m.nome, fotos: JSON.parse(m.fotos) } : p.modelo,
  qr: p.status === 'pendente' ? p.qr : undefined, qr64: p.status === 'pendente' ? p.qr64 : undefined, expira: p.expira, criado: p.criado, pago: p.pago });

/* contas de teste (segredo CONTAS_TESTE, e-mails separados por vírgula): compram sem Pix de verdade, o pedido se paga sozinho em 15 s
   e segue o fluxo normal (e-mail, aviso, download); ficam fora da soma de vendas do painel */
const QR_TESTE = 'iVBORw0KGgoAAAANSUhEUgAAANwAAADcAQAAAAAzIfIsAAACqElEQVR42u2ZP2jUUBzHvy95mgyRpjp4g21ScXAp3GbR1osFQUF3N290EFykOBz0nRTs2LGL0MHdDlKEUvuUDh0qHK4iXkuhHSyXcKHmNJfncD1smvcytPiX/MZ88vu+3z/eyx8ioLRAQ44dH8LPQb9ozZPAilAYx18YbQELWMACFrCAcigIoXVC8dYLCHEIsXuQ9u+iAIRnAHC3MrIxgAQxgKZ8zRiJPCAKIIIA4B6BJDEiImI4bMCvcEP4slSqnkyWHDxQuMzMQgFogA0gAsxstAngc4f1uETWXj/klpIVxEQHiIAOcSXRmrDV0VKEClkAOpKf0WSKwIRClogIT8BMwBBNiSwMliOLKpfLakAHNsxs+QSQAOsMXpQtX89cgCuLAO57ypahuaBoWZdo9iYDgICYqbklB4UH66hqS0GURdA0nO73LhNtQvhY73rf3Vc/FPrFVlPA3wUv50Cxm+fJcyApq2Hbs9fEraB7N1zLwuRTdB3jjRrHmywki1+uYWlguU6Xs1DTFwFvFJVYdnSI6iRmtikgWTNOHiWo7fiDuiyVwfo70JLV6k5LZFuNb3i1B+6vSGTh3caH8NTTSzclsmdLk1gbmfGsSRw+3wAAlrUN8ZoNnyur+xk2Um+9h3aTRAjfUe4mDFZV5VnsQyeHDXjH9CxnPIP2xPOr4axwZ+vv514E6ZbxxxdKQ/t6bOhswyDN6VTLBlYWP770p8jnqRoeXmnxlOyoBoDcE/Po2owemb5t6tKLpPx9rrUfnIfNUp478abfvD+m78ehwA2ehiU41ojNsTWza9PVchruJQtY4A+6CBtBDMHSqZSHImeYxIaOO+1aP5UDuLk0HldWzyTOM2x8nfBFCor2seeW5sE4D1rFxBewgAX8v+C/9VWd/IH/Dj8AU/x+Lrwqw0IAAAAASUVORK5CYII=';
const contaTeste = (env, email) => String(env.CONTAS_TESTE || '').split(',').map((e) => normalizaEmail(e)).filter(Boolean).includes(normalizaEmail(email));
const ehTeste = (p) => String(p.mp || '').startsWith('teste:');
const SEM_TESTE = `coalesce(p.mp, '') not like 'teste:%'`;

async function comprar(req, env, cl) {
  if (await manutencao(env)) return erro(req, 'manutencao', 503);
  const b = await corpo(req), licenca = b.licenca === 'comercial' ? 'comercial' : 'pessoal';
  const m = await um(env, 'select * from modelos where id = ? and publicado = 1', String(b.modelo || ''));
  if (!m) return erro(req, 'modelo', 404);
  let valor = licenca === 'comercial' ? m.preco_comercial : m.preco;
  if (valor == null) return erro(req, 'sem-licenca-comercial');
  if (b.nome && String(b.nome).trim()) await roda(env, 'update clientes set nome = ? where id = ?', limpaTextoCliente(b.nome, 80), cl.id);
  /* já tem esse arquivo com essa licença (ou melhor)? não cobra de novo */
  const ja = await um(env, `select * from pedidos where cliente = ? and modelo = ? and status = 'pago' and (licenca = ? or licenca = 'comercial')`, cl.id, m.id, licenca);
  if (ja) return json(req, { pedido: pedidoPublico(ja, m), jaTinha: true });
  if (JSON.parse(m.ficha).makerworld) return erro(req, 'makerworld'); // baixa lá; quem pegou aqui antes já saiu no jaTinha
  const id = idPedido(), t = agora(), ap = aparelhoDe(req.headers.get('user-agent'));
  let cupom = null;
  if (valor && b.cupom) {
    cupom = await cupomVale(env, b.cupom);
    if (!cupom) return erro(req, 'cupom');
    valor = comCupom(valor, cupom.pct);
  }
  if (!valor) {
    await roda(env, `insert into pedidos (id, cliente, modelo, licenca, valor, status, criado, pago, aparelho) values (?,?,?,?,0,'pago',?,?,?)`, id, cl.id, m.id, licenca, t, t, ap);
    return json(req, { pedido: pedidoPublico(await um(env, 'select * from pedidos where id = ?', id), m) });
  }
  /* Pix pendente igual e ainda válido: devolve o mesmo QR */
  const aberto = await um(env, `select * from pedidos where cliente = ? and modelo = ? and licenca = ? and valor = ? and status = 'pendente' and expira > ?`, cl.id, m.id, licenca, valor, t + 3 * 60e3);
  if (aberto) return json(req, { pedido: pedidoPublico(aberto, m) });
  if (cupom && !(await usaCupom(env, cupom, id, cl.id, t))) return erro(req, 'cupom-usado');
  if (contaTeste(env, cl.email)) {
    await roda(env, `insert into pedidos (id, cliente, modelo, licenca, valor, mp, status, qr, qr64, expira, criado) values (?,?,?,?,?,?,'pendente',?,?,?,?)`,
      id, cl.id, m.id, licenca, valor, 'teste:' + id, 'TESTE-MALHA-NAO-PAGUE', QR_TESTE, t + 30 * 60e3, t);
    return json(req, { pedido: pedidoPublico(await um(env, 'select * from pedidos where id = ?', id), m) });
  }
  let o;
  try {
    o = await mp(env, 'POST', '/v1/orders', {
      type: 'online', processing_mode: 'automatic', total_amount: (valor / 100).toFixed(2), external_reference: id,
      description: 'Malha: ' + m.nome, payer: { email: cl.email },
      transactions: { payments: [{ amount: (valor / 100).toFixed(2), payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: 'PT30M' }] },
    }, id);
  } catch (e) { if (cupom) await roda(env, 'delete from cupom_usos where pedido = ?', id); return erro(req, 'pix-falhou', 502); }
  const pm = o.transactions.payments[0].payment_method;
  await roda(env, `insert into pedidos (id, cliente, modelo, licenca, valor, mp, status, qr, qr64, expira, criado, aparelho) values (?,?,?,?,?,?,'pendente',?,?,?,?,?)`,
    id, cl.id, m.id, licenca, valor, o.id, pm.qr_code, pm.qr_code_base64, t + 30 * 60e3, t, ap);
  return json(req, { pedido: pedidoPublico(await um(env, 'select * from pedidos where id = ?', id), m) });
}

/* cupom: conta o que foi pago e o Pix que ainda pode ser pago (assim um limite de 10 não vira 15 vendas) */
const USO_VALE = `(p.status = 'pago' or ((p.status is null or p.status = 'pendente') and u.ate > ?))`;
const USOS = `(select count(*) from cupom_usos u left join pedidos p on p.id = u.pedido where u.cupom = c.codigo and ${USO_VALE})`;
const cupomVale = (env, codigo) => um(env, `select c.* from cupons c where codigo = ? and ativo = 1 and (ate is null or ate > ?) and (limite is null or ${USOS} < limite)`, codigoCupom(codigo), agora(), agora());
// reserva o uso numa instrução só: pedidos ao mesmo tempo não passam do limite nem de um uso por cliente
async function usaCupom(env, c, pedido, cliente, t) {
  const r = await roda(env, `insert into cupom_usos (pedido, cupom, cliente, ate) select ?, c.codigo, ?, ? from cupons c where c.codigo = ? and (c.limite is null or ${USOS} < c.limite)
    and not exists (select 1 from cupom_usos u left join pedidos p on p.id = u.pedido where u.cupom = c.codigo and u.cliente = ? and ${USO_VALE})`, pedido, cliente, t + 33 * 60e3, c.codigo, t, cliente, t);
  return !!r.meta.changes;
}
async function cupom(req, env) {
  if (await estourou(env, await chaveIp(req, env, 'cupom'), 30, 3600e3)) return erro(req, 'tentativas', 429); // contra quem tenta adivinhar
  const b = await corpo(req), m = await um(env, 'select preco from modelos where id = ? and publicado = 1', String(b.modelo || ''));
  if (!m || !m.preco) return erro(req, 'modelo', 404);
  const c = await cupomVale(env, b.codigo);
  return c ? json(req, { codigo: c.codigo, pct: c.pct, valor: comCupom(m.preco, c.pct) }) : erro(req, 'cupom');
}

/* ---------- "Quem imprimiu" ---------- */
const urlFoto = (req, id) => (id ? new URL('/f/' + id, req.url).href : '');
async function comentarios(req, env, modelo) {
  const l = await todos(env, `select id, nome, texto, foto, criado from comentarios where modelo = ? and status = 'aprovado' order by criado desc limit 40`, modelo);
  return new Response(JSON.stringify({ comentarios: l.map((c) => ({ ...c, foto: urlFoto(req, c.foto) })) }), { headers: { ...cors(req), 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
}
async function comentar(req, env, cl) {
  if (Number(req.headers.get('content-length')) > 2e6) return erro(req, 'grande', 413);
  const f = await req.formData().catch(() => null);
  if (!f) return erro(req, 'formulario');
  const modelo = String(f.get('modelo') || ''), nome = limpaTextoCliente(f.get('nome'), 40), texto = limpaTextoCliente(f.get('texto'), 500), arq = f.get('foto');
  if (nome.length < 2 || texto.length < 3) return erro(req, 'campos');
  if (!(await um(env, `select 1 from pedidos where cliente = ? and modelo = ? and status = 'pago'`, cl.id, modelo))) return erro(req, 'sem-arquivo', 403);
  if (await estourou(env, 'comentario:' + cl.id, 10, DIA)) return erro(req, 'tentativas', 429);
  let foto = null;
  if (arq && typeof arq !== 'string' && arq.size) {
    const b = await arq.arrayBuffer(), i = new Uint8Array(b, 0, Math.min(3, b.byteLength));
    if (b.byteLength > 1.5e6) return erro(req, 'grande', 413);
    if (i[0] !== 0xff || i[1] !== 0xd8 || i[2] !== 0xff) return erro(req, 'tipo'); // a página sempre manda JPEG
    foto = aleatorio(16, 'abcdefghijklmnopqrstuvwxyz0123456789');
    await env.FOTOS.put(foto, b, { metadata: { tipo: 'image/jpeg' } });
  }
  const antes = await um(env, 'select foto from comentarios where modelo = ? and cliente = ?', modelo, cl.id);
  // mandar de novo troca o anterior; o id novo impede aprovar um texto que mudou depois de lido no painel
  await roda(env, `insert into comentarios (id, modelo, cliente, nome, texto, foto, criado) values (?,?,?,?,?,?,?) on conflict(modelo, cliente) do update set
    id = excluded.id, nome = excluded.nome, texto = excluded.texto, foto = excluded.foto, criado = excluded.criado, status = 'esperando'`, aleatorio(12), modelo, cl.id, nome, texto, foto, agora());
  if (antes && antes.foto) await env.FOTOS.delete(antes.foto);
  return json(req, { ok: true });
}
async function julgaComentario(req, env) {
  const b = await corpo(req), id = String(b.id || '');
  const c = b.aprovar ? await um(env, `update comentarios set status = 'aprovado' where id = ? returning id`, id) : await um(env, 'delete from comentarios where id = ? returning id, foto', id);
  if (!c) return erro(req, 'comentario', 404);
  if (c.foto) await env.FOTOS.delete(c.foto);
  return json(req, { ok: true });
}

/* ---------- e-mail de lançamento ---------- */
const NA_FILA = 'enviado is null and falhas < 3';
const casa = (env) => JSON.stringify(String(env.CONTAS_TESTE || '').split(',').map((e) => normalizaEmail(e)).filter(Boolean));
const NA_LISTA = 'c.id not in (select cliente from sem_aviso) and c.email not in (select value from json_each(?))'; // sem quem saiu e sem as contas da casa
const tokenSair = async (env, id) => (await sha256('sair:' + id + ':' + env.SEGREDO)).slice(0, 24);
const linkSair = async (env, id) => `${LINKS}/sair/${id}/${await tokenSair(env, id)}`;
async function sair(req, env, resto) {
  const [id, tk] = resto.split('/');
  if (!/^\d{1,12}$/.test(id) || tk !== await tokenSair(env, id)) return Response.redirect(env.LOJA, 302);
  let fora = false, feito = false;
  if (req.method === 'POST') {
    feito = true; fora = (await req.text()) !== 'volta=1';
    if (fora) { await roda(env, 'insert into sem_aviso (cliente, quando) values (?, ?) on conflict(cliente) do nothing', id, agora()); await roda(env, `delete from lancamento_fila where cliente = ? and ${NA_FILA}`, id); }
    else await roda(env, 'delete from sem_aviso where cliente = ?', id);
  } else fora = !!(await um(env, 'select 1 from sem_aviso where cliente = ?', id));
  return new Response(paginaSair(fora, env.LOJA, feito), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}
// imagem JPEG da prévia (o Outlook não mostra WebP); sem ela, a primeira foto
const fotoDoEmail = (m, tem) => (m.id in tem ? `${LINKS}/og/${encodeURIComponent(m.id)}` : JSON.parse(m.fotos)[0] || '');
// modelos no ar, na ordem escolhida
async function modelosDoEmail(env, ids) {
  const l = await todos(env, 'select id, nome, preco, fotos from modelos where publicado = 1 and excluido = 0 and id in (select value from json_each(?))', JSON.stringify(ids)), tem = await ogs(env);
  return ids.map((id) => l.find((m) => m.id === id)).filter(Boolean).map((m) => ({ id: m.id, nome: m.nome, preco: m.preco, imagem: fotoDoEmail(m, tem) }));
}
async function lancamento(req, env) {
  const b = await corpo(req);
  if (b.acao === 'parar') { await roda(env, `delete from lancamento_fila where ${NA_FILA}`); return json(req, { ok: true }); }
  const ids = [...new Set((Array.isArray(b.modelos) ? b.modelos : []).map(String))], l = ids.length && ids.length <= 10 ? await modelosDoEmail(env, ids) : [];
  if (!l.length || l.length !== ids.length) return erro(req, 'modelos');
  const e = emailLancamento(l, { loja: env.LOJA, sair: env.LOJA });
  if (b.acao === 'previa') return json(req, { assunto: e.assunto, html: e.html });
  if (b.acao === 'teste') {
    const para = JSON.parse(casa(env));
    if (!para.length) return erro(req, 'sem-conta');
    try { for (const p of para) await mandaEmail(env, p, '[Teste] ' + e.assunto, e.html, e.texto); } catch { return erro(req, 'email-falhou', 502); }
    return json(req, { ok: true, n: para.length });
  }
  if (b.acao !== 'enviar') return erro(req, 'acao');
  const id = aleatorio(10);
  const [n, f] = await env.DB.batch([ // dois toques no botão não viram dois envios
    env.DB.prepare(`insert into lancamentos (id, modelos, assunto, criado) select ?, ?, ?, ? where not exists (select 1 from lancamento_fila where ${NA_FILA})`).bind(id, JSON.stringify(ids), e.assunto, agora()),
    env.DB.prepare(`insert into lancamento_fila (lancamento, cliente) select l.id, c.id from lancamentos l, clientes c where l.id = ? and ${NA_LISTA}`).bind(id, casa(env)),
  ]);
  return n.meta.changes ? json(req, { ok: true, pessoas: f.meta.changes }) : erro(req, 'em-andamento', 409);
}
/* cron: 5 por vez (o plano grátis deixa 50 consultas ao D1 por execução, somando tudo do cron), sempre deixando RESERVA_COMPRAS para códigos de entrada e compras */
async function enviaFila(env) {
  const l = await todos(env, `select f.lancamento, f.cliente, c.email, l.modelos from lancamento_fila f join clientes c on c.id = f.cliente join lancamentos l on l.id = f.lancamento where ${NA_FILA} limit 5`);
  if (!l.length) return;
  const plano = tetos(await planoBrevo(env, { um })), ms = await modelosDoEmail(env, JSON.parse(l[0].modelos));
  if (!ms.length) return void await roda(env, `delete from lancamento_fila where lancamento = ? and ${NA_FILA}`, l[0].lancamento); // saíram todos do ar
  if (plano.restam != null && plano.restam <= RESERVA_COMPRAS + 10) return; // o saldo é lido a cada 2 min
  const cabem = Math.max(0, plano.emails - RESERVA_COMPRAS - (await emailDoDia(env)).qtd);
  for (const p of l.slice(0, cabem)) {
    // marca antes de mandar: se o Worker cair no meio, ninguém recebe duas vezes
    if (!(await roda(env, `update lancamento_fila set enviado = ? where lancamento = ? and cliente = ? and ${NA_FILA}`, agora(), p.lancamento, p.cliente)).meta.changes) continue;
    const s = await linkSair(env, p.cliente), e = emailLancamento(ms, { loja: env.LOJA, sair: s });
    try { await mandaEmail(env, p.email, e.assunto, e.html, e.texto, { 'List-Unsubscribe': `<${s}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }); }
    catch (er) { // só endereço recusado gasta tentativa; Brevo fora do ar espera a próxima rodada
      const recusado = er.message === 'brevo 400';
      await roda(env, 'update lancamento_fila set enviado = null, falhas = falhas + ? where lancamento = ? and cliente = ?', recusado ? 1 : 0, p.lancamento, p.cliente);
      if (!recusado) return;
    }
  }
}

/* aba Clientes do painel */
async function clientes(req, env) {
  const [com, cup, lan, pessoas, sairam, ms] = await Promise.all([
    todos(env, `select k.id, k.nome, k.texto, k.foto, k.status, k.criado, m.nome as modelo, c.email from comentarios k join modelos m on m.id = k.modelo join clientes c on c.id = k.cliente order by k.status = 'aprovado', k.criado desc limit 100`),
    todos(env, `select c.*, ${USOS} as usos from cupons c order by ativo desc, criado desc`, agora()),
    todos(env, `select l.*, (select count(*) from lancamento_fila f where f.lancamento = l.id and enviado is not null) as enviados, (select count(*) from lancamento_fila f where f.lancamento = l.id and ${NA_FILA}) as faltam from lancamentos l order by criado desc limit 50`),
    um(env, `select count(*) as n from clientes c where ${NA_LISTA}`, casa(env)),
    um(env, 'select count(*) as n from sem_aviso'),
    todos(env, 'select id, nome, preco, fotos from modelos where publicado = 1 and excluido = 0 order by criado desc'),
  ]);
  const avisado = (id) => (lan.find((l) => JSON.parse(l.modelos).includes(id)) || {}).criado || null;
  return json(req, { comentarios: com.map((c) => ({ ...c, foto: urlFoto(req, c.foto) })), cupons: cup, pessoas: pessoas.n, sairam: sairam.n, porDia: tetos(await planoBrevo(env, { um })).emails - RESERVA_COMPRAS,
    lancamentos: lan.slice(0, 5).map(({ modelos, ...l }) => l), modelos: ms.map((m) => ({ id: m.id, nome: m.nome, preco: m.preco, foto: JSON.parse(m.fotos)[0] || '', avisado: avisado(m.id) })) });
}
async function salvaCupom(req, env) {
  const b = await corpo(req), codigo = codigoCupom(b.codigo);
  if (!codigo) return erro(req, 'codigo');
  if ('ativo' in b) { const r = await roda(env, 'update cupons set ativo = ? where codigo = ?', b.ativo ? 1 : 0, codigo); return r.meta.changes ? json(req, { ok: true }) : erro(req, 'cupom', 404); }
  const pct = Number(b.pct), limite = b.limite ? Number(b.limite) : null, ate = b.ate ? Date.parse(b.ate + 'T23:59:59-03:00') : null; // vale até o fim do dia
  if (!Number.isInteger(pct) || pct < 1 || pct > 90) return erro(req, 'pct');
  if (limite !== null && (!Number.isInteger(limite) || limite < 1)) return erro(req, 'limite');
  if (ate !== null && !(ate > agora())) return erro(req, 'ate');
  const r = await roda(env, 'insert into cupons (codigo, pct, ate, limite, criado) values (?,?,?,?,?) on conflict(codigo) do nothing', codigo, pct, ate, limite, agora());
  return r.meta.changes ? json(req, { ok: true }) : erro(req, 'ja-existe', 409);
}

async function mandaCompra(env, p, m, c) {
  const e = emailCompra(abreModelo(m), { id: p.id, valor: p.valor, loja: env.LOJA, imagem: fotoDoEmail(m, await ogs(env).catch(() => ({}))), baixar: await linkBaixa(env, p.id) }); // sem a prévia, o e-mail sai com a primeira foto
  await mandaEmail(env, c.email, (ehTeste(p) ? '[Teste] ' : '') + e.assunto, e.html, e.texto);
}
/* painel: manda de novo o e-mail da compra; o botão dele volta a valer 7 dias e 5 downloads */
async function reenviaCompra(req, env) {
  const p = await um(env, `select * from pedidos where id = ? and status = 'pago' and valor > 0`, String((await corpo(req)).pedido || ''));
  if (!p) return erro(req, 'pedido', 404);
  if ((await confereDevolucao(env, p)).status !== 'pago') return erro(req, 'devolvido', 410);
  const m = await um(env, 'select * from modelos where id = ?', p.modelo), c = await um(env, 'select email from clientes where id = ?', p.cliente);
  await roda(env, 'delete from limites where chave = ?', 'baixa-email:' + p.id);
  await roda(env, 'insert into limites (chave, n, ate) values (?, 1, ?) on conflict(chave) do update set ate = excluded.ate', 'baixa-prazo:' + p.id, agora() + EMAIL_BAIXA_DIAS * DIA);
  try { await mandaCompra(env, p, m, c); } catch { return erro(req, 'email', 502); }
  return json(req, { ok: true });
}

/* pergunta ao Mercado Pago; se pagou, libera, manda o e-mail e deixa o aviso para o robô */
async function atualiza(env, p) {
  if (p.status !== 'pendente' || !p.mp) return p;
  let o;
  if (ehTeste(p)) o = { teste: true };
  else try { o = await mp(env, 'GET', '/v1/orders/' + p.mp); } catch (e) {
    /* o Mercado Pago não conhece mais esse Pix (ex.: criado com o token de teste): para de perguntar a cada 2 min */
    if (e.message === 'mp 404') { await roda(env, `update pedidos set status = 'cancelado' where id = ? and status = 'pendente'`, p.id); return { ...p, status: 'cancelado' }; }
    return p;
  }
  const st = o.teste ? (agora() - p.criado > 15e3 ? 'pago' : 'pendente') : statusDaOrder(o);
  if (st === 'pendente') {
    if (p.expira < agora() - 10 * 60e3) { await roda(env, `update pedidos set status = 'expirado' where id = ?`, p.id); return { ...p, status: 'expirado' }; }
    return p;
  }
  const r = await roda(env, `update pedidos set status = ?, pago = ? where id = ? and status = 'pendente'`, st, st === 'pago' ? agora() : null, p.id);
  if (st === 'pago' && r.meta.changes) {
    const m = await um(env, 'select * from modelos where id = ?', p.modelo), c = await um(env, 'select email, nome from clientes where id = ?', p.cliente);
    await roda(env, 'insert into avisos (criado, texto) values (?, ?)', agora(),
      `${ehTeste(p) ? '🧪 *TESTE (não é venda)*' : '💸 *Venda na Malha*'}\n${m.nome} (${p.licenca})\n${reais(p.valor)} · pedido ${p.id}\n${c.nome ? limpaTexto(c.nome) + ' · ' : ''}${limpaTexto(c.email)}`);
    await mandaCompra(env, p, m, c).catch(() => {});
  }
  return { ...p, status: st };
}

/* Pix devolvido depois de pago: o pedido deixa de valer (some de Meus arquivos, não baixa mais e sai das vendas) */
async function confereDevolucao(env, p) {
  if (p.status !== 'pago' || !p.valor || !p.mp || ehTeste(p)) return p;
  let o;
  try { o = await mp(env, 'GET', '/v1/orders/' + p.mp); } catch { return p; } // Mercado Pago fora do ar não trava quem pagou
  if (statusDaOrder(o) !== 'devolvido') return p;
  await roda(env, `update pedidos set status = 'devolvido' where id = ? and status = 'pago'`, p.id);
  return { ...p, status: 'devolvido' };
}

async function verPedido(req, env, cl, id) {
  let p = await um(env, 'select * from pedidos where id = ? and cliente = ?', id, cl.id);
  if (!p) return erro(req, 'pedido', 404);
  p = await atualiza(env, p);
  return json(req, { pedido: pedidoPublico(p, await um(env, 'select * from modelos where id = ?', p.modelo)) });
}

async function eu(req, env, cl) {
  const l = await todos(env, `select p.*, m.nome as m_nome, m.fotos as m_fotos, m.conteudo as m_conteudo, m.cores as m_cores, m.arquivo as m_arquivo
    from pedidos p join modelos m on m.id = p.modelo where p.cliente = ? and (p.status = 'pago' or (p.status = 'pendente' and p.expira > ?)) order by p.criado desc`, cl.id, agora());
  return json(req, { email: cl.email, nome: cl.nome, painel: contaTeste(env, cl.email), arquivos: l.map((p) => ({ id: p.id, status: p.status, licenca: p.licenca, valor: p.valor, criado: p.criado, pago: p.pago,
    modelo: { id: p.modelo, nome: p.m_nome, fotos: JSON.parse(p.m_fotos), conteudo: JSON.parse(p.m_conteudo), cores: JSON.parse(p.m_cores), tipo: tipoArquivo(p.m_arquivo) || 'zip' } })) });
}

/* ---------- download ---------- */
/* compra paga: antes do primeiro download a pessoa confirma que, depois de baixar, não cabe desistência; a data fica no pedido */
async function faltaAceite(env, p, sim) {
  if (!p.valor || p.aceite) return false;
  if (sim) { await roda(env, 'update pedidos set aceite = ? where id = ? and aceite is null', agora(), p.id); return false; }
  return !(await um(env, 'select 1 from downloads where pedido = ? and usado is not null limit 1', p.id)); // já baixou antes desta regra: não pergunta
}
async function baixar(req, env, cl) {
  const b = await corpo(req), p = await um(env, `select * from pedidos where id = ? and cliente = ? and status in ('pago', 'devolvido')`, String(b.pedido || ''), cl.id);
  if (!p) return erro(req, 'pedido', 404);
  if ((await confereDevolucao(env, p)).status !== 'pago') return erro(req, 'devolvido', 410);
  if (await faltaAceite(env, p, b.aceite === true)) return erro(req, 'aceite', 409);
  return json(req, { url: await novoLink(req, env, p.id), fetch: 1 }); // fetch: o /d/ aceita ser baixado pela página (CORS)
}
async function novoLink(req, env, pedido) {
  await roda(env, 'delete from downloads where pedido = ? and usado is null', pedido); // só o link mais novo vale
  const id = aleatorio(32, 'abcdefghijklmnopqrstuvwxyz0123456789');
  await roda(env, 'insert into downloads (id, pedido, criado) values (?,?,?)', id, pedido, agora());
  return new URL('/d/' + id, req.url).href;
}

/* botão "Baixar agora" do e-mail da compra: baixa sem login só aquele pedido */
const EMAIL_BAIXA_DIAS = 7, EMAIL_BAIXA_MAX = 5;
const tokenBaixa = async (env, pedido) => (await sha256('baixa:' + pedido + ':' + env.SEGREDO)).slice(0, 32);
const linkBaixa = async (env, pedido) => `${LINKS}/b/${pedido}/${await tokenBaixa(env, pedido)}`;
async function baixarDoEmail(req, env, resto) {
  const [id, tk] = resto.split('/');
  if (!/^[A-Z0-9]{8}$/.test(id) || tk !== await tokenBaixa(env, id)) return Response.redirect(env.LOJA, 302);
  const p = await um(env, `select p.*, m.nome as m_nome from pedidos p join modelos m on m.id = p.modelo where p.id = ? and p.status in ('pago', 'devolvido')`, id);
  if (!p) return Response.redirect(env.LOJA, 302);
  const sim = req.method === 'POST' && (await req.formData().catch(() => new FormData())).get('aceite') === '1';
  const pagina = async (acabou, reembolsado) => new Response(paginaBaixar(p.m_nome, env.LOJA, acabou, reembolsado, !acabou && !reembolsado && await faltaAceite(env, p, false)), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  if (p.status === 'devolvido') return pagina(false, id);
  const balde = 'baixa-email:' + id;
  const noPrazo = agora() <= p.pago + EMAIL_BAIXA_DIAS * DIA || await cheio(env, 'baixa-prazo:' + id, 1); // reenviado pelo painel: prazo novo
  let acabou = !noPrazo || await cheio(env, balde, EMAIL_BAIXA_MAX);
  if (req.method === 'POST' && !acabou) {
    if ((await confereDevolucao(env, p)).status !== 'pago') return pagina(false, id);
    if (await faltaAceite(env, p, sim)) return pagina(false);
    acabou = await estourou(env, balde, EMAIL_BAIXA_MAX, (EMAIL_BAIXA_DIAS + 1) * DIA);
    if (!acabou) return Response.redirect(await novoLink(req, env, id), 303);
  }
  return pagina(acabou);
}

async function zipDoDrive(env, conta, drive, nomeLic, texto) {
  const { tamanho } = await infoArquivo(conta, drive);
  let cauda = 65536, fim;
  for (;;) {
    const de = Math.max(0, tamanho - cauda);
    fim = lerFim(await pedaco(conta, drive, de, tamanho - 1), tamanho);
    if (!fim.precisa) break;
    if (cauda >= tamanho) throw new Error('fim do ZIP ilegível');
    cauda = fim.precisa + 22 + 65535;
  }
  const { ate, extra } = emendaLicenca(fim, nomeLic, texto);
  return { ate, extra, fim };
}

/* a loja baixa com fetch no computador (bloqueador de anúncio não derruba a aba): CORS e nome do arquivo à vista */
const corsD = (req, h = {}) => ({ ...cors(req), 'access-control-expose-headers': 'content-disposition, content-length', ...h });
async function entregaZip(req, env, ctx, id) {
  const d = await um(env, 'select * from downloads where id = ?', id);
  if (!d || d.usado || d.criado < agora() - 10 * 60e3) return new Response('Link vencido. Volte em Meus arquivos e toque em Baixar de novo.', { status: 410, headers: corsD(req, { 'content-type': 'text/plain; charset=utf-8' }) });
  /* marca antes de mandar: link de uso único */
  const r = await roda(env, 'update downloads set usado = ? where id = ? and usado is null', agora(), id);
  if (!r.meta.changes) return new Response('Link já usado.', { status: 410, headers: corsD(req) });
  const p = await um(env, `select * from pedidos where id = ? and status = 'pago'`, d.pedido); // reembolso depois do link: não entrega
  const m = p && await um(env, 'select * from modelos where id = ?', p.modelo), c = p && await um(env, 'select * from clientes where id = ?', p.cliente);
  if (!p || !m || !c) return new Response('Pedido indisponível.', { status: 410, headers: corsD(req) });
  const t0 = agora();
  try {
    const conta = JSON.parse(env.DRIVE_CONTA), tipo = tipoArquivo(m.arquivo) || 'zip';
    let ate, extra;
    if (!p.valor) { ({ tamanho: ate } = await infoArquivo(conta, m.drive)); extra = new Uint8Array(0); } // grátis: o arquivo não é nosso, vai sem licença da Malha
    else {
      const codigo = await codigoLicenca(p.id, c.email, p.licenca, env.SEGREDO);
      const texto = textoLicenca({ modelo: m.nome, nome: c.nome, email: c.email, pedido: p.id, licenca: p.licenca, data: dataBR(p.pago || p.criado), codigo });
      /* zip: LICENCA.txt à vista; 3mf: a mesma licença escondida em Metadata/ (o fatiador ignora) */
      ({ ate, extra } = await zipDoDrive(env, conta, m.drive, tipo === '3mf' ? 'Metadata/malha-licenca.txt' : 'LICENCA.txt', texto));
    }
    /* cada pedaço chega inteiro do Drive antes de seguir para o cliente; o primeiro, antes até de responder */
    const PEDACO = 8 * 1024 * 1024, parte = (de) => pedaco(conta, m.drive, de, Math.min(de + PEDACO, ate) - 1), total = ate + extra.length;
    const primeiro = await parte(0);
    const { readable, writable } = new FixedLengthStream(total);
    ctx.waitUntil((async () => {
      const w = writable.getWriter(); let quem = 'internet do cliente';
      try {
        await w.write(primeiro);
        for (let de = PEDACO; de < ate; de += PEDACO) {
          quem = 'Google Drive'; const b = await parte(de);
          quem = 'internet do cliente'; await w.write(b);
        }
        await w.write(extra); await w.close(); await saude(env, 'drive', true, agora() - t0, m.id);
      } catch (e) { // caiu no meio: o mesmo link volta a valer até vencer os 10 minutos dele
        await roda(env, 'update downloads set usado = null where id = ?', id);
        await w.abort(e).catch(() => {});
        await saude(env, 'drive', false, agora() - t0, `caiu no meio (${quem}): ${e.message}`);
      }
    })());
    const ct = { zip: 'application/zip', '3mf': 'model/3mf' }[tipo];
    return new Response(readable, { headers: corsD(req, { 'content-type': ct, 'content-disposition': `attachment; filename="${nomeZip(m.nome, tipo)}"`, 'cache-control': 'no-store' }) });
  } catch (e) {
    await saude(env, 'drive', false, agora() - t0, m.id + ': ' + e.message);
    await roda(env, 'update downloads set usado = null where id = ?', id); // não gasta o download
    return new Response('O arquivo não abriu agora. Tente de novo em alguns minutos; se continuar, fale com a gente no WhatsApp.', { status: 502, headers: corsD(req, { 'content-type': 'text/plain; charset=utf-8' }) });
  }
}

/* ---------- painel ---------- */
async function membro(req, env) {
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tk) return false;
  // LOCAL=1 só existe no teste local (wrangler dev --var LOCAL:1): o wrangler dev troca o host da URL pelo do ar
  if (env.LOCAL === '1' && env.PAINEL_TESTE && tk === env.PAINEL_TESTE) return true; // só no teste local (.dev.vars), nunca no ar
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/achadinhos_membros?select=user_id&limit=1`, { headers: { apikey: env.SUPABASE_KEY, authorization: 'Bearer ' + tk } });
  const l = r.ok ? await r.json().catch(() => []) : [];
  return Array.isArray(l) && l.length > 0;
}
const roboOk = new Map();
async function robo(req, env) {
  const chave = req.headers.get('x-robo-chave');
  if (!chave) return false;
  if (Date.now() - (roboOk.get(chave) || 0) < 600e3) return true;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/achadinhos_robo`, { method: 'POST', headers: { apikey: env.SUPABASE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ chave, acao: 'valido' }) });
  if (!r.ok || (await r.json().catch(() => false)) !== true) return false;
  roboOk.set(chave, Date.now());
  return true;
}

// painel e robô: depois de 20 senhas/chaves erradas por hora, o IP para de ser conferido
async function acesso(req, env, confere) {
  const k = await chaveIp(req, env, 'acesso-errado');
  if (await cheio(env, k, FALHAS_ACESSO_POR_IP)) return false;
  if (await confere(req, env)) return true;
  if (req.headers.get('authorization') || req.headers.get('x-robo-chave')) await estourou(env, k, FALHAS_ACESSO_POR_IP, 3600e3);
  return false;
}

/* ?de=AAAA-MM-DD&ate=AAAA-MM-DD → início e fim em ms (dias de Brasília) */
function periodoDe(u, max = 400) {
  const dia = (d) => new Date(d + 'T00:00:00-03:00').getTime(), ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''), br = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const ate = ok(u.searchParams.get('ate')) ? u.searchParams.get('ate') : br(agora());
  const de = ok(u.searchParams.get('de')) ? u.searchParams.get('de') : br(dia(ate) - 6 * DIA);
  const ini = dia(de), fim = dia(ate) + DIA;
  return ini < fim && fim - ini <= max * DIA ? { de, ate, ini, fim } : null;
}
/* GET /api/painel/desempenho?de&ate: visitas e toques vêm de metricas; Pix, pago e baixado, dos pedidos.
   Nada antes de INICIO_CONTAGEM: sem as visitas daquela época, a conversão sairia errada. */
const INICIO_CONTAGEM = Date.parse('2026-12-23T11:47:00Z');
async function desempenho(req, env) {
  const p = periodoDe(new URL(req.url), 4000);
  if (!p) return erro(req, 'periodo');
  const ini = Math.max(p.ini, INICIO_CONTAGEM);
  const [ms, ev, og, mt, pd, gerados, pagos] = await Promise.all([
    todos(env, 'select id, nome, preco, fotos, ficha, publicado from modelos where excluido = 0'),
    todos(env, 'select modelo, evento, sum(n) as n from metricas where dia >= ? and dia <= ? group by modelo, evento', p.de, p.ate),
    todos(env, `select origem, sum(n) as n from metricas where dia >= ? and dia <= ? and evento = 'visita' group by origem order by n desc`, p.de, p.ate),
    todos(env, `select modelo, aparelho, evento, origem, sum(n) as n from metricas where dia >= ? and dia <= ? and aparelho <> '' and modelo <> '' group by modelo, aparelho, evento, origem`, p.de, p.ate),
    todos(env, `select modelo, aparelho, count(distinct cliente) as pix, count(distinct case when status in ('pago', 'devolvido') then cliente end) as pagou, count(distinct case when aceite is not null then cliente end) as aceite,
      count(distinct case when exists (select 1 from downloads d where d.pedido = p.id and d.usado is not null) then cliente end) as baixou
      from pedidos p where valor > 0 and aparelho is not null and criado >= ? and criado < ? and ${SEM_TESTE} group by modelo, aparelho`, ini, p.fim),
    todos(env, `select modelo, count(*) as n from pedidos p where valor > 0 and criado >= ? and criado < ? and ${SEM_TESTE} group by modelo`, ini, p.fim),
    todos(env, `select modelo, count(*) as n, sum(valor) as total, sum(exists (select 1 from downloads d where d.pedido = p.id and d.usado is not null)) as baixaram
      from pedidos p where status = 'pago' and pago >= ? and pago < ? and ${SEM_TESTE} group by modelo`, ini, p.fim),
  ]);
  const n = (m, e) => (ev.find((x) => x.modelo === m && x.evento === e) || {}).n || 0;
  const modelos = ms.map((m) => {
    const g = gerados.find((x) => x.modelo === m.id), v = pagos.find((x) => x.modelo === m.id) || {}, fora = !!JSON.parse(m.ficha).makerworld;
    return { id: m.id, nome: m.nome, preco: m.preco, publicado: m.publicado, foto: JSON.parse(m.fotos)[0] || '', viu: n(m.id, 'viu'), tocou: n(m.id, 'tocou'), compartilhou: n(m.id, 'compartilhou'), filamento: n(m.id, 'filamento'),
      pix: g ? g.n : 0, fora, pegaram: fora ? n(m.id, 'tocou') : v.n || 0, // no MakerWorld só dá para saber quem foi para lá
      baixaram: v.baixaram || 0, total: v.total || 0 };
  }).filter((m) => m.publicado || m.viu || m.pegaram).sort((a, b) => b.viu - a.viu || b.pegaram - a.pegaram);
  return json(req, { periodo: { de: p.de, ate: p.ate }, inicio: INICIO_CONTAGEM, visitas: n('', 'visita'), origens: og, fluxo: fluxoVenda(mt, pd), modelos, dicas: dicas(modelos) });
}
/* GET /api/painel/drive: arquivos ZIP/3MF da pasta que ainda não são de nenhum modelo (nem dos excluídos) */
async function semCadastro(req, env) {
  let l;
  try { l = await listaArquivos(JSON.parse(env.DRIVE_CONTA)); } catch (e) { return erro(req, 'drive', 502); }
  const usados = new Set((await todos(env, 'select drive from modelos where drive is not null')).map((m) => m.drive));
  return json(req, { arquivos: l.filter((a) => tipoArquivo(a.name) && !usados.has(a.id)).map((a) => ({ id: a.id, arquivo: a.name, nome: nomeDoArquivo(a.name), tamanho: +a.size || 0 })) });
}

/* GET /api/painel?de=AAAA-MM-DD&ate=AAAA-MM-DD (dias de Brasília, ate incluso; padrão: últimos 7 dias) */
async function painel(req, env) {
  const t = agora(), per = periodoDe(new URL(req.url));
  if (!per) return erro(req, 'periodo');
  const { de, ate, ini, fim } = per;
  const falhas = async (tipo) => ({
    falhas24h: (await um(env, 'select count(*) as n from saude where tipo = ? and ok = 0 and quando > ?', tipo, t - DIA)).n,
    ultimaFalha: await um(env, 'select quando, detalhe from saude where tipo = ? and ok = 0 order by quando desc limit 1', tipo),
  });
  const v = await um(env, `select count(*) as n, coalesce(sum(valor),0) as total, sum(valor = 0) as gratis from pedidos p where status = 'pago' and pago >= ? and pago < ? and ${SEM_TESTE}`, ini, fim);
  const dl = await um(env, `select sum(ok = 1) as ok, sum(ok = 0) as falhas from saude where tipo = 'drive' and quando >= ? and quando < ?`, ini, fim);
  return json(req, { manutencao: await manutencao(env),
    periodo: { de, ate, total: v.total, vendas: v.n - (v.gratis || 0), gratis: v.gratis || 0,
      clientesNovos: (await um(env, 'select count(*) as n from clientes where criado >= ? and criado < ?', ini, fim)).n },
    ultimos: await todos(env, `select p.id, p.valor, p.licenca, p.pago, m.nome as modelo, c.email from pedidos p join modelos m on m.id = p.modelo join clientes c on c.id = p.cliente
      where p.status = 'pago' and p.pago >= ? and p.pago < ? and ${SEM_TESTE} order by p.pago desc limit 10`, ini, fim),
    downloads: { ok: dl.ok || 0, falhas: dl.falhas || 0 },
    emails: { hoje: (await emailDoDia(env)).qtd, limite: tetos(await planoBrevo(env, { um })).emails },
    ogs: await ogs(env), comentarios: (await um(env, `select count(*) as n from comentarios where status = 'esperando'`)).n,
    modelos: (await todos(env, `select m.*, (select count(*) from pedidos p where p.modelo = m.id and p.status = 'pago' and ${SEM_TESTE}) as vendas from modelos m where excluido = 0 order by ordem, criado desc`)).map(abreModelo),
    saude: { drive: await falhas('drive'), brevo: await falhas('brevo'), mp: await falhas('mp') },
    erros24h: (await um(env, 'select count(*) as n from saude where ok = 0 and quando > ?', Math.max(agora() - DIA, await errosLidos(env)))).n,
  });
}

const centavos = (v) => (v === '' || v == null ? null : Math.round(Number(String(v).replace(',', '.')) * 100));
/* confere a licença achada num arquivo: o pedido existe e o código bate com o que a loja gera? */
async function conferir(req, env) {
  const b = await corpo(req), pedido = String(b.pedido || '').trim().toUpperCase(), codigo = String(b.codigo || '').trim().toUpperCase();
  const p = await um(env, `select p.id, p.status, p.licenca, p.valor, p.criado, p.pago, m.nome as modelo, c.email, c.nome
    from pedidos p join modelos m on m.id = p.modelo join clientes c on c.id = p.cliente where p.id = ?`, pedido);
  if (!p) return json(req, { achou: false });
  const certo = await codigoLicenca(p.id, p.email, p.licenca, env.SEGREDO);
  const n = await um(env, 'select count(*) as n from downloads where pedido = ? and usado is not null', p.id);
  return json(req, { achou: true, codigo: codigo ? (codigo === certo ? 'confere' : 'nao-confere') : 'sem-codigo',
    pedido: { ...p, downloads: n.n } });
}

/* destaque = ordem -1 (só um); o resto fica 0 e a loja ordena por ordem e depois pelo mais novo */
async function destaque(req, env) {
  const b = await corpo(req), m = await um(env, 'select id, ordem from modelos where id = ?', String(b.id || ''));
  if (!m) return erro(req, 'modelo', 404);
  await roda(env, 'update modelos set ordem = 0 where ordem != 0');
  if (m.ordem >= 0) await roda(env, 'update modelos set ordem = -1 where id = ?', m.id);
  return json(req, { ok: true, destaque: m.ordem >= 0 ? m.id : null });
}

async function excluiModelo(req, env) {
  const m = await um(env, 'select id, fotos from modelos where id = ? and excluido = 0', String((await corpo(req)).id || ''));
  if (!m) return erro(req, 'modelo', 404);
  const pedidos = (await um(env, 'select count(*) as n from pedidos where modelo = ?', m.id)).n;
  const coment = await todos(env, 'delete from comentarios where modelo = ? returning foto', m.id);
  await Promise.all(coment.filter((c) => c.foto).map((c) => env.FOTOS.delete(c.foto)));
  if (pedidos) { // apagar quebraria Meus arquivos, o download e o histórico de vendas
    await roda(env, 'update modelos set excluido = 1, publicado = 0, ordem = 0, atualizado = ? where id = ?', agora(), m.id);
    return json(req, { ok: true, apagado: false });
  }
  await roda(env, 'delete from modelos where id = ?', m.id);
  const fotos = JSON.parse(m.fotos || '[]').map((u) => chaveFoto(u)).filter(Boolean);
  await Promise.all([...fotos, 'og:' + m.id].map((k) => env.FOTOS.delete(k)));
  return json(req, { ok: true, apagado: true });
}

async function poeNoAr(req, env) {
  const b = await corpo(req), m = await um(env, 'select id, drive, ficha from modelos where id = ? and excluido = 0', String(b.id || ''));
  if (!m) return erro(req, 'modelo', 404);
  if (b.publicado && !m.drive && !JSON.parse(m.ficha).makerworld) return erro(req, 'sem-zip');
  await roda(env, 'update modelos set publicado = ?, atualizado = ? where id = ?', b.publicado ? 1 : 0, agora(), m.id);
  return json(req, { ok: true });
}
// foto só do próprio Worker: .../f/<16 letras e números> (vai em url() de style na loja)
const chaveFoto = (u) => (String(u).match(/^https?:\/\/[a-z0-9.-]+\/f\/([a-z0-9]{16})$/) || [])[1] || '';
// nome e e-mail do cliente no aviso do WhatsApp: sem formatação nem links
const limpaTexto = (s) => String(s).replace(/https?:\/\/\S+/gi, '[link]').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').slice(0, 120);
// cor só #RGB a #RRGGBBAA e link só http(s): a loja põe isso em style e href
const limpaCores = (l) => (Array.isArray(l) ? l.slice(0, 20) : []).filter((c) => c && typeof c === 'object').map((c) => ({
  hex: /^#[0-9a-f]{3,8}$/i.test(c.hex) ? c.hex : '#888888', nome: String(c.nome || '').slice(0, 60), marca: String(c.marca || '').slice(0, 60),
  link: /^https?:\/\//i.test(c.link || '') ? String(c.link).slice(0, 500) : '' }));
// arquivo pago não pode estar como "qualquer pessoa com o link": sem conta Google, um arquivo fechado cai no login
async function abertoNoDrive(id) {
  try {
    const r = await fetch('https://drive.google.com/uc?export=download&id=' + id);
    await r.body?.cancel();
    return arquivoAberto(r.status, r.url);
  } catch { return false; } // Google fora do ar não trava o cadastro
}
async function salvaModelo(req, env) {
  const b = await corpo(req), t = agora();
  const nome = String(b.nome || '').trim().slice(0, 120);
  if (!nome) return erro(req, 'nome');
  if (b.id && (await um(env, 'select 1 from modelos where id = ? and excluido = 1', String(b.id)))) return erro(req, 'modelo'); // excluído não volta
  const preco = centavos(b.preco) || 0, comercial = precoComercial(preco);
  if (preco < 0 || preco > 100000 || (comercial != null && (comercial < 100 || comercial > 300000))) return erro(req, 'preco');
  if (preco > 0 && preco < 100) return erro(req, 'preco'); // o Pix do MP pede pelo menos R$ 1
  const drive = idDrive(b.drive), ficha = b.ficha && typeof b.ficha === 'object' ? { ...b.ficha } : {};
  if (ficha.makerworld) {
    ficha.makerworld = linkMakerWorld(ficha.makerworld);
    if (!ficha.makerworld) return erro(req, 'makerworld');
    if (preco) return erro(req, 'preco');
  }
  if (b.publicado && !drive && !ficha.makerworld) return erro(req, 'sem-zip');
  if (drive && preco > 0 && await abertoNoDrive(drive)) return erro(req, 'drive-publico');
  let arq = null;
  if (drive) {
    try {
      const conta = JSON.parse(env.DRIVE_CONTA), info = await infoArquivo(conta, drive);
      const tipo = tipoArquivo(info.nome);
      if (!tipo) return erro(req, 'nao-zip');
      const { fim } = await zipDoDrive(env, conta, drive, 'x', 'x'); // confere que o zip/3mf abre
      arq = { nome: info.nome, tamanho: info.tamanho, conteudo: tipo === 'zip' ? conteudoDoCD(fim.cd) : [{ nome: info.nome, tamanho: info.tamanho }] };
    } catch (e) { return erro(req, 'drive', 400, { detalhe: e.message }); }
  }
  const id = b.id || slug(nome) + '-' + aleatorio(3, 'abcdefghjkmnpqrstuvwxyz23456789');
  await roda(env, `insert into modelos (id, nome, descricao, preco, preco_comercial, fotos, cores, ficha, drive, arquivo, tamanho, conteudo, publicado, ordem, criado, atualizado)
    values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict(id) do update set nome=excluded.nome, descricao=excluded.descricao, preco=excluded.preco, preco_comercial=excluded.preco_comercial,
    fotos=excluded.fotos, cores=excluded.cores, ficha=excluded.ficha, drive=excluded.drive, arquivo=excluded.arquivo, tamanho=excluded.tamanho, conteudo=excluded.conteudo,
    publicado=excluded.publicado, atualizado=excluded.atualizado`, // ordem só muda pelo Destaque
    id, nome, String(b.descricao || '').slice(0, 2000), preco, comercial, JSON.stringify((Array.isArray(b.fotos) ? b.fotos : []).filter(chaveFoto).slice(0, 20)), JSON.stringify(limpaCores(b.cores)), JSON.stringify(ficha),
    drive || null, arq && arq.nome, arq && arq.tamanho, JSON.stringify(arq ? arq.conteudo : []), b.publicado ? 1 : 0, 0, t, t);
  return json(req, { modelo: abreModelo(await um(env, 'select * from modelos where id = ?', id)) });
}

async function salvaFoto(req, env) {
  const tipo = req.headers.get('content-type') || '';
  if (!/^image\/(webp|jpeg|png)$/.test(tipo)) return erro(req, 'tipo');
  const b = await req.arrayBuffer();
  if (b.byteLength > 1.5e6) return erro(req, 'grande');
  const id = aleatorio(16, 'abcdefghijklmnopqrstuvwxyz0123456789');
  await env.FOTOS.put(id, b, { metadata: { tipo } });
  return json(req, { url: new URL('/f/' + id, req.url).href });
}
async function foto(env, id) {
  if (!/^(og:)?[a-zA-Z0-9-]{1,64}$/.test(id)) return new Response('', { status: 404 });
  const { value, metadata } = await env.FOTOS.getWithMetadata(id, { type: 'arrayBuffer', cacheTtl: 86400 });
  if (!value) return new Response('', { status: 404 });
  return new Response(value, { headers: { 'content-type': (metadata && metadata.tipo) || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
}

/* prévia do link por modelo: o WhatsApp não lê o que vem depois do # da loja, então o link compartilhado é /m/ID aqui */
async function compartilhar(req, env, id) {
  const m = await um(env, 'select id, nome, fotos from modelos where id = ? and publicado = 1', id);
  const loja = env.LOJA || 'https://nossoprojeto3d.com.br/stl/';
  if (!m) return Response.redirect(loja, 302);
  const og = await env.FOTOS.getWithMetadata('og:' + m.id, { type: 'stream', cacheTtl: 3600 });
  const imagem = og.value ? new URL('/og/' + m.id, req.url).href + '?v=' + encodeURIComponent((og.metadata || {}).v || '') : JSON.parse(m.fotos)[0];
  return new Response(paginaCompartilhar({ nome: m.nome, imagem, url: req.url, destino: loja + '?o=link#/m/' + m.id }),
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
async function salvaOg(req, env, u) {
  const id = u.searchParams.get('id'), fotoUsada = u.searchParams.get('foto') || '';
  if (!id || !(await um(env, 'select id from modelos where id = ? and excluido = 0', id))) return erro(req, 'modelo');
  if ((req.headers.get('content-type') || '') !== 'image/jpeg') return erro(req, 'tipo');
  const b = await req.arrayBuffer();
  if (b.byteLength > 600e3) return erro(req, 'grande');
  await env.FOTOS.put('og:' + id, b, { metadata: { tipo: 'image/jpeg', foto: fotoUsada.slice(0, 300), v: String(agora()) } });
  return json(req, { ok: true });
}
/* de qual foto saiu a prévia de cada modelo (o painel refaz quando a 1ª foto muda) */
async function ogs(env) {
  const r = {}; let cursor;
  do { const l = await env.FOTOS.list({ prefix: 'og:', cursor }); for (const k of l.keys) r[k.name.slice(3)] = (k.metadata || {}).foto || ''; cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return r;
}

/* até quando os erros já foram vistos na tela Erros do painel */
async function errosLidos(env) { const r = await um(env, `select valor from ajustes where chave = 'erros_lidos'`); return r ? Number(r.valor) : 0; }

/* números que recebem os avisos no WhatsApp (painel › Saúde); vazio = o robô usa o avisos.json dele */
async function numerosAlerta(env) { const r = await um(env, `select valor from ajustes where chave = 'numeros_alerta'`); try { return r ? JSON.parse(r.valor) : []; } catch (e) { return []; } }
async function salvaNumeros(req, env) {
  const l = (await corpo(req)).numeros;
  if (!Array.isArray(l) || l.length > 2 || !l.every((n) => /^55\d{10,11}$/.test(n))) return erro(req, 'números inválidos', 400);
  await roda(env, `insert into ajustes (chave, valor) values ('numeros_alerta', ?) on conflict(chave) do update set valor = excluded.valor`, JSON.stringify([...new Set(l)]));
  return json(req, { ok: true });
}

async function avisos(req, env) {
  // pega e marca numa instrução só: duas buscas juntas do robô não mandam o mesmo aviso duas vezes
  const l = (await todos(env, 'update avisos set enviado = ? where id in (select id from avisos where enviado is null order by id limit 10) returning id, texto', agora())).sort((a, b) => a.id - b.id);
  return json(req, { avisos: l.map((a) => a.texto), numeros: await numerosAlerta(env) });
}

/* confere os Pix pendentes (cron) */
async function confereTodos(env) {
  const l = await todos(env, `select * from pedidos where status = 'pendente' and expira > ? order by criado desc limit 25`, agora() - 3 * DIA); // 3 dias: uma queda não deixa Pix pago preso
  for (const p of l) await atualiza(env, p);
  await roda(env, 'delete from saude where quando < ?', agora() - 30 * DIA);
  await roda(env, 'delete from sessoes where ate < ?', agora());
  await roda(env, 'delete from codigos where ate < ?', agora() - DIA);
  await roda(env, 'delete from limites where ate < ?', agora());
  await roda(env, 'delete from avisos where enviado < ?', agora() - 30 * DIA);
}

// rota sem o que o visitante digitou: /api/... só com letras e barras, o resto vira /x/…
const rotaLimpa = (c) => c.startsWith('/api/') ? c.replace(/[^a-z/-]/gi, '').slice(0, 40) : '/' + (c.split('/')[1] || '').replace(/[^a-z]/gi, '').slice(0, 10) + '/…';

/* Entrada interna (service binding): só o Worker da calculadora chama; não existe endereço público para ela.
   Assim a chave da Brevo fica só aqui, e os e-mails dela contam no mesmo teto do dia. */
export class Correio extends WorkerEntrypoint {
  humano(token, ip) { return humano({ headers: new Headers({ 'cf-connecting-ip': ip }) }, this.env, token); }
  async codigoCalculadora(email, codigo) {
    if (!emailValido(email) || !/^\d{6}$/.test(codigo)) throw new Error('dados');
    // os últimos e-mails do dia (e do mês, no plano pago) são das compras
    const plano = tetos(await planoBrevo(this.env, { um }));
    if ((await emailDoDia(this.env)).qtd >= plano.emails - RESERVA_COMPRAS || (plano.restam != null && plano.restam <= RESERVA_COMPRAS)) throw new Error('reserva');
    const e = emailCodigoCalculadora(codigo);
    await mandaEmail(this.env, email, e.assunto, e.html, e.texto, undefined, 'Nosso Projeto 3D');
  }
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    const u = new URL(req.url), c = u.pathname, M = req.method;
    try {
      if (M === 'GET' && c.startsWith('/d/')) return await entregaZip(req, env, ctx, c.slice(3));
      if (M === 'GET' && c.startsWith('/f/')) return await foto(env, c.slice(3));
      if (M === 'GET' && c.startsWith('/og/')) return await foto(env, 'og:' + c.slice(4));
      if (M === 'GET' && c.startsWith('/m/')) {
        let id; try { id = decodeURIComponent(c.slice(3)); } catch { return Response.redirect(env.LOJA || 'https://nossoprojeto3d.com.br/stl/', 302); }
        return await compartilhar(req, env, id);
      }
      if ((M === 'GET' || M === 'POST') && c.startsWith('/b/')) return await baixarDoEmail(req, env, c.slice(3));
      if ((M === 'GET' || M === 'POST') && c.startsWith('/sair/')) return await sair(req, env, c.slice(6));
      if (M === 'GET' && c === '/api/comentarios') return await comentarios(req, env, u.searchParams.get('modelo') || '');
      if (M === 'POST' && c === '/api/cupom') return await cupom(req, env);
      if (M === 'GET' && c === '/api/modelos') return await modelos(req, env);
      if (M === 'POST' && c === '/api/evento') return await evento(req, env);
      if (M === 'POST' && c === '/api/entrar') return await entrar(req, env);
      if (M === 'POST' && c === '/api/confirmar') return await confirmar(req, env);
      if (M === 'POST' && c === '/api/mp') {
        const b = await corpo(req), oid = String((b.data && b.data.id) || u.searchParams.get('data.id') || u.searchParams.get('id') || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(oid)) return new Response('ok');
        if (await estourou(env, await chaveIp(req, env, 'mp'), 300, 3600e3)) return new Response('ok'); // o cron confere o Pix de qualquer jeito
        const p = await um(env, `select * from pedidos where mp = ? and status in ('pendente', 'pago')`, oid);
        if (p) ctx.waitUntil(p.status === 'pago' ? confereDevolucao(env, p) : atualiza(env, p));
        return new Response('ok');
      }
      if (c.startsWith('/api/painel')) {
        if (!(await acesso(req, env, membro))) return erro(req, 'login', 401);
        if (M === 'GET' && c === '/api/painel') return await painel(req, env);
        if (M === 'GET' && c === '/api/painel/desempenho') return await desempenho(req, env);
        if (M === 'GET' && c === '/api/painel/drive') return await semCadastro(req, env);
        if (M === 'GET' && c === '/api/painel/clientes') return await clientes(req, env);
        if (M === 'POST' && c === '/api/painel/comentario') return await julgaComentario(req, env);
        if (M === 'POST' && c === '/api/painel/cupom') return await salvaCupom(req, env);
        if (M === 'POST' && c === '/api/painel/lancamento') return await lancamento(req, env);
        if (M === 'POST' && c === '/api/painel/modelo') return await salvaModelo(req, env);
        if (M === 'POST' && c === '/api/painel/foto') return await salvaFoto(req, env);
        if (M === 'POST' && c === '/api/painel/og') return await salvaOg(req, env, u);
        if (M === 'POST' && c === '/api/painel/reenviar') return await reenviaCompra(req, env);
        if (M === 'POST' && c === '/api/painel/no-ar') return await poeNoAr(req, env);
        if (M === 'POST' && c === '/api/painel/excluir') return await excluiModelo(req, env);
        if (M === 'POST' && c === '/api/painel/destaque') return await destaque(req, env);
        if (M === 'POST' && c === '/api/painel/manutencao') return await poeManutencao(req, env);
        if (M === 'POST' && c === '/api/painel/conferir') return await conferir(req, env);
        if (M === 'GET' && c === '/api/painel/limites') {
          const u = await usoAtual(env), LIMITES = limitesAgora(await planoBrevo(env, { um })), dl = await um(env, `select sum(ok = 1) as ok, sum(ok = 0) as falhas from saude where tipo = 'drive' and quando > ?`, agora() - 7 * DIA);
          return json(req, { limites: Object.entries(LIMITES).map(([id, l]) => ({ id, ...l, usado: u[id] ?? null })), downloads7: { ok: dl.ok || 0, falhas: dl.falhas || 0 } });
        }
        if (M === 'GET' && c === '/api/painel/numeros') return json(req, { numeros: await numerosAlerta(env) });
        if (M === 'POST' && c === '/api/painel/numeros') return await salvaNumeros(req, env);
        if (M === 'GET' && c === '/api/painel/erros') return json(req, { lidos: await errosLidos(env), erros: await todos(env, 'select quando, tipo, ms, detalhe from saude where ok = 0 and quando > ? order by quando desc limit 200', agora() - 7 * DIA) });
        if (M === 'POST' && c === '/api/painel/erros/lidos') { await roda(env, `insert into ajustes (chave, valor) values ('erros_lidos', ?) on conflict(chave) do update set valor = excluded.valor`, String(agora())); return json(req, { ok: true }); }
        return erro(req, 'rota', 404);
      }
      if (M === 'GET' && c === '/api/avisos') return (await acesso(req, env, robo)) ? await avisos(req, env) : erro(req, 'login', 401);
      const cl = await cliente(req, env);
      if (c.startsWith('/api/') && !cl) return erro(req, 'login', 401);
      if (M === 'POST' && c === '/api/sair') { await roda(env, 'delete from sessoes where hash = ?', await sha256((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''))); return json(req, { ok: true }); }
      if (M === 'GET' && c === '/api/eu') return await eu(req, env, cl);
      if (M === 'POST' && c === '/api/comentario') return await comentar(req, env, cl);
      if (M === 'POST' && c === '/api/comprar') return await comprar(req, env, cl);
      if (M === 'GET' && c.startsWith('/api/pedido/')) return await verPedido(req, env, cl, c.slice(12));
      if (M === 'POST' && c === '/api/baixar') return await baixar(req, env, cl);
      return erro(req, 'rota', 404);
    } catch (e) {
      console.error(e);
      ctx.waitUntil(saude(env, 'interno', false, 0, M + ' ' + rotaLimpa(c) + ': ' + String(e && e.message).slice(0, 120))); // aparece na tela Erros do painel
      return erro(req, 'interno', 500);
    }
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(confereTodos(env));
    ctx.waitUntil(enviaFila(env).catch((e) => console.error('fila', e)));
    ctx.waitUntil(alertas(env, { um, todos, roda }).catch((e) => console.error('alertas', e))); // erros e limites grátis → WhatsApp
  },
};
