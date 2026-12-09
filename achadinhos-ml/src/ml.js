/* Leitura das páginas e do Gerador de links do Mercado Livre, sem rede (dá para testar com o HTML salvo).
   Os links meli.la de afiliado abrem a vitrine social do afiliado (/social/<nome>?matt_word=...&matt_tool=...&ref=...),
   com o produto compartilhado em destaque. As páginas de produto pedem verificação de robô a quem não é navegador,
   então título, foto, preço e endereço saem da própria vitrine. */

/* hosts do ML que aceitamos como entrada */
export const ehML = u => {
  try { const h = new URL(u).hostname; return h === 'meli.la' || /(^|\.)mercadoli[vb]re\.com(\.br)?$/.test(h); } catch (e) { return false; }
};

/* endereço do produto sem rastreio de ninguém: só sobra o filtro do anúncio (pdp_filters) */
export function limpaProduto(produtoUrl) {
  const u = new URL(produtoUrl);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (k !== 'pdp_filters') u.searchParams.delete(k);
  return u.toString();
}

/* link de produto direto (sem vitrine): /p/MLB123 ou produto.mercadolivre.com.br/MLB-123 */
export function produtoDireto(urlFinal) {
  const u = new URL(urlFinal);
  const m = u.pathname.match(/\/p\/(MLB\d+)/) || (u.hostname.startsWith('produto.') && u.pathname.match(/\/(MLB)-?(\d+)/));
  if (!m) return null;
  return { id: m[2] ? m[1] + m[2] : m[1], url: urlFinal };
}

const desescapa = s => s.replace(/\\u002F/g, '/').replace(/\\"/g, '"');
/* foto em tamanho cheio (~1000 px); o final -R da vitrine é só uma miniatura de 70 px */
const foto = id => id ? `https://http2.mlstatic.com/D_NQ_NP_2X_${id}-F.webp` : '';

/* o produto em destaque na vitrine: o id vem no evento da página e os dados no cartão (polycard) dele */
export function produtoDaVitrine(html) {
  const ev = html.match(/"page_type":"affiliate-profile"[^}]*?"item_id":"(MLB\d+)"/);
  if (!ev) return null;
  const id = ev[1];
  /* o id do evento pode ser o do anúncio (metadata.id) ou o do produto de catálogo (metadata.product_id) */
  const re = /\{"unique_id":"[^"]*","metadata":\{"id":"(MLB\d+)"(?:,"product_id":"(MLB\d+)")?/g;
  let m, ini = -1;
  while ((m = re.exec(html))) if (m[1] === id || m[2] === id) { ini = m.index; break; }
  if (ini < 0) return null;
  const prox = html.indexOf('{"unique_id"', ini + 20);
  const card = html.slice(ini, prox > 0 ? prox : ini + 20000);
  const up = card.match(/"url_params":"([^"]*)"/);
  if (!up) return null;
  const urlProduto = new URLSearchParams(desescapa(up[1]).replace(/^\?/, '')).get('url');
  if (!urlProduto || !ehML(urlProduto)) return null;
  const titulo = (card.match(/"type":"title","id":"title","title":\{"text":"((?:[^"\\]|\\.)*)"/) || [])[1];
  const preco = (card.match(/"price":\{[^{}]*?"price":([\d.]+)/) || card.match(/"prc":([\d.]+)/) || [])[1];
  const pic = (card.match(/"pictures":\[\{"id":"([^"]+)"/) || [])[1];
  const antes = (card.match(/"previous_price":\{"value":([\d.]+)/) || [])[1];
  const desc = (card.match(/"discount_pct":(\d+)/) || card.match(/"prc_disc_pct":(\d+)/) || [])[1];
  const frete = (card.match(/"shipping_v2":\[\{[^\]]*?"text":"([^"]+)"/) || [])[1];
  const rev = card.match(/Classificação ([\d.,]+) de 5 estrelas\.(?: Mais de ([^ ]+) produtos? vendidos?)?/);
  const vend = card.match(/"seller":\{"text":"Por ((?:[^"\\{]|\\.)+?)\s*(\{icon_cockade\})?"/);
  return {
    id,
    url: urlProduto,
    titulo: titulo ? JSON.parse('"' + titulo + '"') : '',
    preco: preco ? +preco : null,
    foto: foto(pic),
    antes: antes && preco && +antes > +preco ? +antes : null,
    desconto: desc && +desc > 0 ? +desc : null,
    frete: frete ? JSON.parse('"' + frete + '"') : '',
    nota: rev ? rev[1].replace(',', '.') : '',
    vendidos: rev && rev[2] ? rev[2] : '',
    loja: vend ? JSON.parse('"' + vend[1].trim() + '"') : '',
    oficial: !!(vend && vend[2])
  };
}

/* a vitrine do nosso meli.la mostra um produto em destaque (às vezes o ML gera o link com a vitrine vazia) */
export const vitrineComProduto = html => /"page_type":"affiliate-profile"[^}]*?"item_id":"MLB\d+"/.test(html);

/* lista ou perfil sem produto (posts de cupom) */
export const ehLista = urlFinal => /\/lists\//.test(new URL(urlFinal).pathname);

/* separa um comando do bash em palavras ('...', $'...', "..." e barra invertida) */
function palavras(t) {
  const out = []; let cur = null, i = 0;
  const poe = c => { cur = (cur ?? '') + c; };
  while (i < t.length) {
    const c = t[i];
    if (c === '\\' && t[i + 1] === '\n') { i += 2; continue; }
    if (/\s/.test(c)) { if (cur !== null) out.push(cur); cur = null; i++; continue; }
    if (c === "'") { const f = t.indexOf("'", i + 1); poe(t.slice(i + 1, f < 0 ? t.length : f)); i = f < 0 ? t.length : f + 1; continue; }
    if (c === '$' && t[i + 1] === "'") {
      i += 2; let s = '';
      while (i < t.length && t[i] !== "'") {
        if (t[i] === '\\' && i + 1 < t.length) { const n = t[i + 1]; s += n === 'n' ? '\n' : n === 't' ? '\t' : n; i += 2; } else s += t[i++];
      }
      poe(s); i++; continue;
    }
    if (c === '"') {
      i++; let s = '';
      while (i < t.length && t[i] !== '"') { if (t[i] === '\\' && i + 1 < t.length) { s += t[i + 1]; i += 2; } else s += t[i++]; }
      poe(s); i++; continue;
    }
    if (c === '\\' && i + 1 < t.length) { poe(t[i + 1]); i += 2; continue; }
    poe(c); i++;
  }
  if (cur !== null) out.push(cur);
  return out;
}

/* sessão do Gerador de links a partir do "Copy as cURL (bash)" do Chrome (pedido createLink):
   cookies (-b ou -H cookie), x-csrf-token e a etiqueta (tag) do corpo */
export function sessaoDoCurl(txt) {
  const p = palavras(String(txt || '').replace(/\r\n/g, '\n'));
  let cookie = '', csrf = '', corpo = '';
  p.forEach((x, i) => {
    const v = p[i + 1] || '';
    if (x === '-b' || x === '--cookie') cookie = v;
    else if (x === '-H' || x === '--header') {
      const k = v.indexOf(':'), n = v.slice(0, k).trim().toLowerCase(), val = v.slice(k + 1).trim();
      if (n === 'cookie') cookie = val; else if (n === 'x-csrf-token') csrf = val;
    } else if (/^--data/.test(x) || x === '-d') corpo = v;
  });
  const tag = (corpo.match(/"tag"\s*:\s*"([\w.-]{2,60})"/) || [])[1] || '';
  const teste = (corpo.match(/"urls"\s*:\s*\[\s*"([^"]+)"/) || [])[1] || '';
  if (!/(^|;\s*)ssid=/.test(cookie) || !csrf || !tag) return null;
  return { cookie, csrf, tag, teste };
}

/* validade do cookie de login (ssid) quando o ML manda ele renovado: Max-Age vale mais que Expires */
export function validadeDe(setCookies, agora = Date.now()) {
  const sc = (setCookies || []).find(c => /^\s*ssid=/.test(c));
  if (!sc) return null;
  const ma = sc.match(/;\s*max-age=(\d+)/i);
  if (ma) return +ma[1] > 0 ? new Date(agora + +ma[1] * 1000).toISOString() : null;
  const ex = sc.match(/;\s*expires=([^;]+)/i);
  const t = ex ? Date.parse(ex[1]) : NaN;
  return t > agora ? new Date(t).toISOString() : null;
}

/* junta os set-cookie da resposta ao cookie guardado, para a sessão não envelhecer */
export function juntaCookies(cookie, setCookies) {
  const mapa = new Map(cookie.split(/;\s*/).filter(Boolean).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }));
  for (const sc of setCookies || []) {
    const par = sc.split(';')[0], i = par.indexOf('=');
    if (i < 1) continue;
    const n = par.slice(0, i).trim(), v = par.slice(i + 1).trim();
    if (/max-age=0\b|expires=thu, 01[ -]jan[ -]1970/i.test(sc) || v === '') mapa.delete(n); else mapa.set(n, v);
  }
  return [...mapa].map(([n, v]) => `${n}=${v}`).join('; ');
}

/* ---------- Métricas do painel de afiliados (afiliados/dashboard) ----------
   O painel usa estas rotas, todas com ?metric_tab=general&type=GENERAL&filter_time_range=<início>--<fim> (fim exclusivo):
   ganancias (por etiqueta), detalle-diario/general (por dia) e sales/general (venda a venda, 10 por página, sem etiqueta).
   Os números chegam com ~1 dia de atraso e as comissões ficam "IN_REVIEW" até o ML liberar. */
export const PAINEL = 'https://www.mercadolivre.com.br/affiliate-program/api/dashboard/';
const dia = /^\d{4}-\d{2}-\d{2}$/;

/* período de/até (inclusivo, AAAA-MM-DD, horário de Brasília) no formato do painel */
export function periodo(de, ate) {
  if (!dia.test(de || '') || !dia.test(ate || '') || de > ate) return null;
  const fim = new Date(Date.parse(ate + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  if ((Date.parse(fim) - Date.parse(de)) / 864e5 > 92) return null;      /* no máximo ~3 meses por pedido */
  return `${de}T00:00:00.000-03:00--${fim}T00:00:00.000-03:00`;
}
export const urlPainel = (rota, faixa, extra = '') =>
  `${PAINEL}${rota}?metric_tab=general&type=GENERAL&filter_time_range=${encodeURIComponent(faixa)}${extra}`;

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const centavos = v => Math.round(num(v) * 100) / 100;
/* nome que aparece na tela: a etiqueta da conta, ou a rede ligada ao perfil (-ext_instagram_nossoprojeto3d) */
export const nomeEtiqueta = t => { const m = /^-ext_([a-z]+)_/.exec(t || ''); return m ? m[1][0].toUpperCase() + m[1].slice(1) : t || '(sem etiqueta)'; };

/* junta as três respostas do painel num resumo só */
export function resumoVendas(ganhos, diario, vendas) {
  const porEtiqueta = ((ganhos && ganhos.item_list) || []).map(x => ({
    etiqueta: x.tag, nome: nomeEtiqueta(x.tag), cliques: num(x.clicks), unidades: num(x.quantity), ganho: centavos(x.earnings)
  })).sort((a, b) => b.ganho - a.ganho || b.cliques - a.cliques);
  const porDia = ((diario && diario.item_list) || []).map(x => ({
    data: x.date, pedidos: num(x.orders), unidades: num(x.quantity), ganho: centavos(x.earnings), cliques: num(x.touchpoints)
  })).sort((a, b) => a.data.localeCompare(b.data));
  const lista = (vendas || []).map(x => ({
    data: (x.date || '').split('/').reverse().join('-'), produto: x.productName || '', foto: x.productImage || '', link: x.link || '',
    loja: x.storeName || '', categoria: x.categoryName || '', valor: centavos(x.saleValue), unidades: num(x.saleUnits),
    comissao: centavos(x.commissionValue), pct: num(x.commissionPercentage), situacao: x.status || '', direta: x.saleType === 'DIRECT'
  }));
  /* mais vendidos: o mesmo produto somado */
  const prod = new Map();
  for (const v of lista) {
    const p = prod.get(v.produto) || { produto: v.produto, foto: v.foto, link: v.link, unidades: 0, comissao: 0, vendas: 0 };
    p.unidades += v.unidades; p.comissao = centavos(p.comissao + v.comissao); p.vendas++;
    prod.set(v.produto, p);
  }
  return {
    total: {
      ganho: centavos(porDia.reduce((s, d) => s + d.ganho, 0) || porEtiqueta.reduce((s, e) => s + e.ganho, 0)),
      pedidos: porDia.reduce((s, d) => s + d.pedidos, 0),
      unidades: porEtiqueta.reduce((s, e) => s + e.unidades, 0),
      cliques: porEtiqueta.reduce((s, e) => s + e.cliques, 0)
    },
    porEtiqueta, porDia, vendas: lista,
    maisVendidos: [...prod.values()].sort((a, b) => b.comissao - a.comissao || b.unidades - a.unidades).slice(0, 10)
  };
}
