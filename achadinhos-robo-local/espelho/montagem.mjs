/* Monta o post do espelho com as funções da página (P = carregaPagina(...)), igual ao "Clonar oferta":
   oferta → Template de Oferta; lista de cupons → Template de Cupom. Tudo numa mensagem só, com os códigos dentro. */

const LINKS = /https?:\/\/[^\s*_~]+/gi;
const so = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/* códigos de cupom da mensagem, sem os que são só uma palavra do nome do produto (marca em maiúscula, como
   "VOOLT3D" num filamento Voolt3D, não é cupom) */
export function codigosDaOferta(P, d, titulo) {
  const palavras = new Set(String(titulo || '').split(/[^\p{L}\p{N}]+/u).map(so).filter(Boolean));
  return P.codigos(d).filter(c => !palavras.has(so(c)));
}

/* o que é essa mensagem do grupo de origem? */
export function classifica(P, msg) {
  const links = (String(msg || '').match(LINKS) || []).filter(l => P.ML.test(l));
  if (!links.length) return { tipo: 'ignorar', motivo: 'sem link do Mercado Livre' };
  const cupons = P.lerCupom(msg).cupons;
  if (P.pareceCupom(msg) && cupons.length) return { tipo: 'cupom', link: links[0] };
  return { tipo: 'oferta', link: links[0] };
}

/* lista de cupons: quando o Worker diz que o link é de lista e a mensagem tem códigos, vira post de cupom */
export const viraCupom = (P, msg, erroConversao) => erroConversao === 'lista' && P.lerCupom(msg).cupons.length > 0;

/* campos do Template de Oferta, como camposOferta() da página */
export function camposDaOferta(P, msg, conv) {
  const d = P.ler(msg);
  const titulo = conv.titulo ? P.nomeML(conv.titulo) : d.produto;
  const cs = codigosDaOferta(P, d, (conv.titulo || '') + ' ' + (d.produto || ''));
  const preco = d.preco || (typeof conv.preco === 'number' ? P.reais(conv.preco) : '');
  const descMsg = (msg.match(/(\d{1,2})\s*%\s*(?:off|de desconto)/i) || [])[1] || '';
  const frases = cs.length ? P.FRASES.concat(P.FRASES_CUPOM) : P.FRASES;
  return {
    titulo: P.nomeCurto(titulo), preco: preco.trim(),
    cupom: cs.length === 1 ? cs[0] : '',
    cupons: cs.length > 1 ? cs.map(c => `🎟️ ${c}${d.regras && d.regras[c] ? ': ' + d.regras[c] : ''}`).join('\n') : '',
    desconto: conv.desconto ? conv.desconto + '% OFF' : descMsg ? descMsg + '% OFF' : '',
    de: P.precoDe(conv.antes || d.de, preco),
    frete: conv.frete || '',
    avaliacao: conv.nota ? `⭐ ${conv.nota}${conv.vendidos ? ` · +${conv.vendidos} vendidos` : ''}` : '',
    loja: conv.loja ? conv.loja + (conv.oficial ? ' (loja oficial)' : '') : '',
    frase: P.escolhe('frase', cs.length ? 'frase-cupom' : 'frase', frases).trim(),
    absurda: '', link: conv.curto
  };
}

/* 8/12/2026: os códigos vão só dentro do post, sem mensagens separadas (mensagens seguidas arriscam bloqueio no WhatsApp).
   Template sem {cupom}/{cupons}/{codigos}: o código que faltar entra no fim do post, para não sumir. */
export function comCodigos(texto, codigos) {
  const faltam = codigos.filter(c => !texto.includes(c));
  return faltam.length ? texto.replace(/\s+$/, '') + '\n\n🎟️ Cupom: ' + faltam.join(' ou ') : texto;
}

/* { titulo, preco, codigos, mensagens: [{ tipo: 'imagem', url, texto } | { tipo: 'texto', texto }] } (uma mensagem só) */
export function montaOferta(P, msg, conv, modelo, comImagem = true) {
  const d = P.ler(msg), v = camposDaOferta(P, msg, conv), codigos = codigosDaOferta(P, d, (conv.titulo || '') + ' ' + (d.produto || ''));
  const texto = comCodigos(P.aplicaModelo(modelo || P.MODELO_PADRAO.oferta, v), codigos);
  const post = comImagem && conv.foto ? { tipo: 'imagem', url: conv.foto, texto } : { tipo: 'texto', texto };
  /* titulo inteiro (não o cortado do post): é a chave de produto repetido, e cores diferentes ficam no fim do nome */
  return { titulo: (conv.titulo ? P.nomeML(conv.titulo) : d.produto || '').trim(), preco: v.preco, codigos, mensagens: [post] };
}

export function montaCupom(P, msg, modelo, linkCupons, imagemUrl) {
  const lc = P.lerCupom(msg);
  const v = {
    abertura: P.escolhe('abre', 'abre', P.ABERTURAS).trim(), aviso: (lc.nota || '').trim(),
    cupons: lc.cupons.map(c => c.code + (c.regra ? ': ' + c.regra : '')).join('\n'),
    codigos: lc.cupons.map(c => c.code).join(' · '),
    chamada: P.CHAMADA.trim(), link: linkCupons || P.LINK_FIXO_PADRAO
  };
  const codigos = lc.cupons.map(c => c.code);
  const texto = comCodigos(P.aplicaModelo(modelo || P.MODELO_PADRAO.cupom, v), codigos);
  const post = imagemUrl ? { tipo: 'imagem', url: imagemUrl, texto } : { tipo: 'texto', texto };
  return { titulo: 'Lista de cupons: ' + codigos.join(', '), preco: '', codigos, mensagens: [post] };
}
