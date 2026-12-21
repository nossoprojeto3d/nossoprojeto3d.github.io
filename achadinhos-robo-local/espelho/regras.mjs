/* Regras do espelho de grupos: palavras, horário, fila e repetidos. Só funções puras (testes em test/regras.test.mjs).
   Horário sempre no fuso de Brasília, para o robô se comportar igual no Mac e num servidor de outro fuso. */

/* tira acento e põe em minúsculas: "Promoção" e "PROMOCAO" viram "promocao" */
export const normaliza = t => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/* lista "a, b ,c" ou ["a","b"] → ["a","b","c"], sem vazios nem repetidos */
export function listaDePalavras(v) {
  const l = Array.isArray(v) ? v : String(v || '').split(/[,\n]/);
  return [...new Set(l.map(p => String(p).trim()).filter(Boolean))];
}

const escapa = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* a palavra aparece inteira no texto (não pega "fone" dentro de "telefone"), sem ligar para maiúscula nem acento */
export function achaPalavra(texto, palavras) {
  const t = normaliza(texto);
  for (const p of listaDePalavras(palavras)) {
    const n = normaliza(p).trim();
    if (n && new RegExp(`(^|[^\\p{L}\\p{N}])${escapa(n)}($|[^\\p{L}\\p{N}])`, 'u').test(t)) return p;
  }
  return '';
}

/* decide se a oferta passa pelas palavras da fila.
   tipo 'bloqueio': passa tudo, menos o que tem palavra bloqueada.
   tipo 'chave': só passa o que tem uma das palavras-chave (e as bloqueadas continuam valendo). */
/* tipo 'bloqueio': passa tudo menos as bloqueadas; tipo 'chave': só com a palavra-chave (as bloqueadas não valem) */
export function passaPalavras(fila, texto) {
  if (fila.tipo === 'chave') {
    if (!listaDePalavras(fila.chaves).length) return { ok: false, motivo: 'sem palavra-chave escolhida' };
    if (!achaPalavra(texto, fila.chaves)) return { ok: false, motivo: 'sem a palavra-chave' };
    return { ok: true };
  }
  const b = achaPalavra(texto, fila.bloqueadas);
  if (b) return { ok: false, motivo: `palavra bloqueada "${b}"` };
  return { ok: true };
}

const reais = n => 'R$ ' + n.toFixed(2).replace('.', ',');
/* preço "R$ 1.234,56" → 1234.56 (null se não tem) */
export function numeroDoPreco(p) {
  if (typeof p === 'number') return p;
  const m = String(p || '').match(/(\d[\d.]*)(?:,(\d{1,2}))?/);
  return m ? +(m[1].replace(/\./g, '') + '.' + (m[2] || '0')) : null;
}
export function passaPreco(fila, preco) {
  const v = numeroDoPreco(preco);
  if (v == null) return { ok: true };
  if (fila.precoMin && v < fila.precoMin) return { ok: false, motivo: `abaixo de R$ ${fila.precoMin}` };
  if (fila.precoMax && v > fila.precoMax) return { ok: false, motivo: `acima de R$ ${fila.precoMax}` };
  return { ok: true };
}

const FUSO = 'America/Sao_Paulo';
/* minuto do dia (0–1439) e dia da semana (0 = domingo) em Brasília */
export function relogio(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: FUSO, hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { min: (+p.hour % 24) * 60 + +p.minute, dia };
}
const minutos = hhmm => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
/* está dentro do horário da fila? Janela pode passar da meia-noite (08:00–02:00): a madrugada conta como o dia anterior. */
export function dentroDoHorario(fila, ms) {
  const { min, dia } = relogio(ms), ini = minutos(fila.inicio || '00:00'), fim = minutos(fila.fim || '00:00');
  const dias = Array.isArray(fila.dias) && fila.dias.length ? fila.dias : [0, 1, 2, 3, 4, 5, 6];
  if (ini === fim) return dias.includes(dia);                    /* 24 h */
  if (ini < fim) return min >= ini && min < fim && dias.includes(dia);
  if (min >= ini) return dias.includes(dia);
  if (min < fim) return dias.includes((dia + 6) % 7);
  return false;
}

/* a fila pode mandar agora? (horário e intervalo desde o último envio) */
export function podeEnviar(fila, ms, ultimoEnvio) {
  if (!dentroDoHorario(fila, ms)) return false;
  return !ultimoEnvio || ms - ultimoEnvio >= (fila.intervaloMin ?? 5) * 60e3;
}

/* esperou demais na fila? */
export const venceu = (fila, item, ms) => !!fila.maxEsperaMin && ms - item.chegou > fila.maxEsperaMin * 60e3;

/* mesma oferta (ou mesma lista de cupons) já saiu nas últimas horas? */
export function chaveDoProduto(titulo) { return normaliza(titulo).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
export function repetido(enviados, chave, ms, horas = 12) {
  return !!chave && enviados.some(e => e.chave === chave && ms - e.em < horas * 3600e3);
}

/* preço que não bate com o do anúncio no ML (6/12/2026: "Por R$ 1,65" num kit de R$ 77,51, "R$ 1.000" que era o limite do
   cupom): cupom e Pix tiram no máximo uns 20 a 30%, então abaixo de 40% do preço do anúncio (ou de 25% do "De") a leitura
   errou. Barra em vez de mandar errado. */
export function precoSuspeito(preco, conv = {}) {
  const p = numeroDoPreco(preco);
  if (!p) return { ok: true };
  const ml = typeof conv.preco === 'number' && conv.preco > 0 ? conv.preco : null;
  const de = typeof conv.antes === 'number' && conv.antes > 0 ? conv.antes : null;
  if (ml && p < ml * 0.4) return { ok: false, motivo: `preço suspeito: a mensagem diz ${reais(p)}, mas o anúncio está ${reais(ml)}` };
  /* 8/12/2026: "R$ 2.487,70" de uma impressora num link de filamento de R$ 100: mais do dobro do anúncio também é erro */
  if (ml && p > ml * 2) return { ok: false, motivo: `preço suspeito: a mensagem diz ${reais(p)}, mas o anúncio está só ${reais(ml)}` };
  if (!ml && de && p < de * 0.25) return { ok: false, motivo: `preço suspeito: ${reais(p)} contra ${reais(de)} de antes` };
  return { ok: true };
}

/* preço do post x preço do anúncio no ML agora (12/12/2026: "Por R$ 69,93" saiu sem o cupom de 30% do 12.12 e o
   anúncio estava R$ 99,90). Barra quando:
   - o anúncio subiu mais de 5% desde que a oferta chegou (a promoção acabou enquanto esperava na fila);
   - o post não fala de cupom e o preço está mais de 15% abaixo do anúncio (20% quando a mensagem fala em Pix).
   Sem preço de um dos lados, não dá para conferir e passa. */
export function confereAnuncio({ preco, temCupom, pix }, mlAntes, mlAgora) {
  const p = numeroDoPreco(preco), ml = typeof mlAgora === 'number' && mlAgora > 0 ? mlAgora : null;
  if (!p || !ml) return { ok: true };
  if (mlAntes > 0 && ml > mlAntes * 1.05) return { ok: false, motivo: `o anúncio subiu de ${reais(mlAntes)} para ${reais(ml)}` };
  if (!temCupom && p < ml * (pix ? 0.8 : 0.85)) return { ok: false, motivo: `o post diz ${reais(p)} sem cupom, mas o anúncio está ${reais(ml)}` };
  return { ok: true };
}

/* depois de enviada: o anúncio subiu mais de 5% em relação ao preço da hora do envio? (aí avisa no grupo) */
export const subiuDepois = (mlEnvio, mlAgora) => mlEnvio > 0 && typeof mlAgora === 'number' && mlAgora > mlEnvio * 1.05;

/* aviso no grupo quando a oferta acaba depois de enviada */
export const textoOfertaAcabou = (titulo, preco, hora, novo) =>
  `⚠️ *Oferta encerrada*\n${titulo}\n\nO preço de ${preco} que postamos às ${hora} acabou: agora o anúncio está ${reais(novo)}.\nSe ainda não comprou, confira o valor antes de fechar o pedido 🙏`;

/* o link leva ao produto da mensagem? (8/12/2026: o grupo de origem mandou "Impressora Creality Sparkx i7" e "Kit 24 velas LED"
   com links que no ML caíam num filamento; saiu o nome do filamento com o preço da impressora.)
   Palavras marcantes = sem as genéricas (filamento, 3d, 1kg, cores...). Errado quando nenhuma palavra marcante do anúncio
   aparece na mensagem, ou quando o nome lido da mensagem não tem nada do anúncio e a mensagem cita pouco dele.
   Calibrado em 990 ofertas reais da linha do tempo: barrou 34, todas com produto trocado ou mensagem sem produto. */
const GENERICAS = new Set(('para com sem por the and das dos kit unidade unidades und pecas peca cor cores novo nova original oficial produto ' +
  'oferta promo promocao impressao impressora impressoras filamento filamentos alta qualidade premium pro plus max mini preto preta branco branca ' +
  'cinza azul vermelho verde amarelo rosa roxo laranja marrom bege prata dourado transparente natural').split(' '));
const raiz = w => w.replace(/(oes|aes|ais|eis|res|ns|s)$/, '').slice(0, 6);
const marcantes = t => [...new Set(normaliza(t).replace(/[^a-z0-9]+/g, ' ').split(' ')
  .filter(w => w.length >= 3 && !GENERICAS.has(w) && !/^\d+(mm|kg|g|ml|cm|v|w)?$/.test(w)).map(raiz))];
/* parte das palavras marcantes de `a` que aparecem em `b` (null quando uma das duas não tem nenhuma) */
function cobre(a, b) {
  const pa = marcantes(a), pb = marcantes(b);
  if (!pa.length || !pb.length) return null;
  return pa.filter(w => pb.some(x => x === w || (x.length >= 4 && w.length >= 4 && (x.startsWith(w) || w.startsWith(x))))).length / pa.length;
}
const NOME_LIXO = /off|min:|max:|juros|chama|comigo|cupo|resgat|mercado livre|link|levando|comprando|leve \d|^\d/i;
export function produtoBate(texto, nomeDaMensagem, tituloML) {
  if (!tituloML) return { ok: true };
  const doML = cobre(tituloML, texto);
  const nome = String(nomeDaMensagem || '');
  const doNome = !NOME_LIXO.test(nome) && marcantes(nome).length >= 2 ? cobre(nome, tituloML) : null;
  if (doML === 0 || (doNome === 0 && doML < 0.5))
    return { ok: false, motivo: `o link leva a outro produto: no ML é "${tituloML}"${doNome === 0 ? `, mas a mensagem fala de "${nome}"` : ''}` };
  return { ok: true };
}

/* resposta ao pedido de aprovação no particular: "SIM 12", "não 12", "12 25,00" (manda com esse preço).
   Sem número só vale quando há um pedido só esperando. → { acao: 'sim' | 'nao', cod, preco? } ou null */
export function leResposta(texto, pendentes = []) {
  const t = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[*_~`]/g, '').trim().toLowerCase();
  const unico = pendentes.length === 1 ? pendentes[0] : null;
  let m = t.match(/^(sim|s|ok|pode|manda|envia|aprovo|aprovado)(?![a-z])[\s,#nº°.:-]*(\d{1,3})?\s*!*$/);
  if (m) { const cod = m[2] ? +m[2] : unico; return cod ? { acao: 'sim', cod } : null; }
  m = t.match(/^(?:n[ºo°]?\s*)?#?(\d{1,3})\s*!*$/);               /* só o número ("24"): manda assim */
  if (m) return { acao: 'sim', cod: +m[1] };
  m = t.match(/^(nao|n|descarta|recuso|cancela)(?![a-z])[\s,#nº°.:-]*(\d{1,3})?\s*!*$/);
  if (m) { const cod = m[2] ? +m[2] : unico; return cod ? { acao: 'nao', cod } : null; }
  m = t.match(/^(?:preco\s*)?#?(\d{1,3})\s*[:=-]?\s*(?:por\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)$/);
  if (m) return { acao: 'sim', cod: +m[1], preco: m[2] };
  return null;
}

/* preço que aparece na mensagem original e fica perto do anúncio (21/12/2026: "R$ 94,90" no título, mas o post saiu com
   o "R$40 OFF" do cupom e o anúncio estava R$ 104,90). Sugestão para a resposta "24 94,90". null se não há. */
export function precoSugerido(original, postPreco, mlPreco) {
  if (!mlPreco) return null;
  const atual = numeroDoPreco(postPreco);
  const valores = [...String(original || '').matchAll(/r\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)(?!\s*(?:off|de desconto))/gi)]
    .map(m => numeroDoPreco(m[1])).filter(v => v && v !== atual && v >= mlPreco * 0.5 && v <= mlPreco * 1.2);
  if (!valores.length) return null;
  return valores.sort((a, b) => Math.abs(a - mlPreco) - Math.abs(b - mlPreco))[0];
}

/* pedido de aprovação no particular: o que está errado em 3 linhas e como responder (21/12/2026: o antigo era confuso
   e tinha "NÃO 24", que não faz sentido porque sem resposta ela já não sai) */
export function textoAprovacao(item, horas = 2) {
  const cod = item.cod, post = numeroDoPreco(item.preco), ml = item.mlPreco || null;
  const sug = precoSugerido(item.original, item.preco, ml);
  const original = String(item.original || '').trim().split('\n').filter(l => l.trim()).slice(0, 10).map(l => '> ' + l).join('\n');
  const linhas = [
    `🤖 *Oferta nº ${cod} parada: confere o preço?*`,
    [
      item.titulo ? `📦 ${item.titulo}` : '',
      `📝 No post: *${post ? reais(post) : item.preco || 'sem preço'}*`,
      ml ? `🛒 No anúncio agora: *${reais(ml)}*` : '',
      sug ? `💬 Na mensagem do grupo aparece: *${reais(sug)}*` : ''
    ].filter(Boolean).join('\n'),
    original ? `Mensagem do grupo${item.origemNome ? ` (${item.origemNome})` : ''}:\n${original}` : '',
    [
      'Ela só vai pro grupo se você responder:',
      `✅ *${cod}* → sai como está no post acima`,
      `✏️ *${cod} ${(sug || ml || post || 25).toFixed(2).replace('.', ',')}* → sai com esse preço (troque pelo certo)`,
      `Sem resposta em ${horas} h, ela será excluída da fila.`
    ].join('\n')
  ];
  return linhas.filter(Boolean).join('\n\n');
}

/* mesmo produto de novo (de outro grupo ou mais tarde): só passa se vier mais barato.
   Na fila: o mais barato toma o lugar do outro ('troca'). Já enviado nas últimas horas: sai de novo só se baixou. */
export function decideRepetido(enviados, naFila, chave, preco, ms, horas = 12) {
  if (!chave) return { acao: 'passa' };
  const p = numeroDoPreco(preco);
  const fila = naFila.find(x => x.chave === chave);
  if (fila) {
    const pf = numeroDoPreco(fila.preco);
    if (p && pf && p < pf) return { acao: 'troca', alvo: fila };
    return { acao: 'barra', motivo: 'esse produto já está na fila pelo mesmo preço ou menor' };
  }
  const ult = enviados.filter(e => e.chave === chave && ms - e.em < horas * 3600e3).sort((a, b) => b.em - a.em)[0];
  if (!ult) return { acao: 'passa' };
  if (p && ult.preco && p < ult.preco) return { acao: 'passa', baixou: `baixou de ${reais(ult.preco)} para ${reais(p)}` };
  return { acao: 'barra', motivo: `esse produto já saiu nas últimas ${horas} h${ult.preco ? ` por ${reais(ult.preco)}` : ''}` };
}

/* hora estimada em que cada item da fila sai, na ordem da fila */
export function previsoes(fila, itens, ms, ultimoEnvio) {
  const passo = (fila.intervaloMin ?? 5) * 60e3;
  let t = Math.max(ms, ultimoEnvio ? ultimoEnvio + passo : ms);
  return itens.map(() => { const v = t; t += passo; return v; });
}

/* fila nova com o que a EVOLT usava em 5/12/2026 */
export const FILA_PADRAO = {
  nome: 'Fila 1', ativa: true, tipo: 'bloqueio', origens: [], destinos: [],
  bloqueadas: ['Masterprint', 'fremover', 'polimus', 'Econômico', 'Cadeira', 'fone', 'mouse', 'zentrys', 'X-full', 'Flashforge', 'Brasfila',
    'Filazyx', 'Sol3d', 'Zimbo', 'GTMax3D', 'Creality', 'Roteador', 'Hexafil', 'Blackout', 'Printalot', 'Xiaozhuzi', 'Panchroma'],
  chaves: [], intervaloMin: 5, inicio: '08:00', fim: '02:00', dias: [0, 1, 2, 3, 4, 5, 6], maxEsperaMin: 60,
  precoMin: null, precoMax: null, cupons: true, comImagem: true
};
