/* Testes das vendas do painel de afiliados (GET /api/vendas) e da etiqueta no /api/converter: node --test achadinhos-ml/test
   As respostas falsas seguem o formato real do painel visto em 6/12/2026 (ganancias, detalle-diario/general, sales/general). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodo, resumoVendas, nomeEtiqueta } from '../src/ml.js';
import worker from '../src/index.js';

const GANHOS = { item_list: [
  { tag: '-ext_instagram_nossoprojeto3d', clicks: 2, quantity: 0, earnings: 0, cvr: 0, touchpoints: 2 },
  { tag: 'jrmartins', clicks: 260, quantity: 21, earnings: 90.55, cvr: 0.065, touchpoints: 260 }
] };
const DIARIO = { item_list: [
  { date: '2026-12-05', quantity: 3, orders: 1, earnings: 9.93, cvr: 0.05, touchpoints: 20, coupons: 0 },
  { date: '2026-12-04', quantity: 10, orders: 8, earnings: 53.37, cvr: 0.38, touchpoints: 21, coupons: 0 }
] };
const venda = (i, nome, valor, com) => ({ id: String(i), date: '0' + (4 + (i % 2)) + '/12/2026', link: 'https://produto.mercadolivre.com.br/MLB-' + i, productImage: 'https://http2.mlstatic.com/x' + i + '.jpg',
  productName: nome, categoryName: 'Impressão', storeName: 'LOJA', saleValue: valor, saleUnits: 1, commissionValue: com, commissionPercentage: 6, saleType: i % 3 ? 'INDIRECT' : 'DIRECT', status: 'IN_REVIEW', purchaseId: i });

test('período no formato do painel, com o fim exclusivo', () => {
  assert.equal(periodo('2026-12-01', '2026-12-06'), '2026-12-01T00:00:00.000-03:00--2026-12-07T00:00:00.000-03:00');
  assert.equal(periodo('2026-12-31', '2026-12-31'), '2026-12-31T00:00:00.000-03:00--2027-01-01T00:00:00.000-03:00');
  assert.equal(periodo('2026-12-06', '2026-12-01'), null);
  assert.equal(periodo('2026-01-01', '2026-12-01'), null);       /* mais de 3 meses */
  assert.equal(periodo('ontem', '2026-12-01'), null);
});

test('resumo: por etiqueta, por dia, venda a venda e mais vendidos', () => {
  const r = resumoVendas(GANHOS, DIARIO, [venda(1, 'Sílica 1kg', 199.78, 27.85), venda(2, 'Filamento', 74.1, 3.04), venda(3, 'Sílica 1kg', 50, 2.15)]);
  assert.deepEqual(r.porEtiqueta.map(e => [e.etiqueta, e.nome, e.ganho]), [['jrmartins', 'jrmartins', 90.55], ['-ext_instagram_nossoprojeto3d', 'Instagram', 0]]);
  assert.deepEqual(r.porDia.map(d => d.data), ['2026-12-04', '2026-12-05']);
  assert.deepEqual(r.total, { ganho: 63.3, pedidos: 9, unidades: 21, cliques: 262 });
  assert.equal(r.vendas[0].data, '2026-12-05');
  assert.equal(r.vendas[2].direta, true);
  assert.deepEqual(r.maisVendidos.map(p => [p.produto, p.comissao, p.unidades]), [['Sílica 1kg', 30, 2], ['Filamento', 3.04, 1]]);
  assert.deepEqual(resumoVendas(null, null, null).total, { ganho: 0, pedidos: 0, unidades: 0, cliques: 0 });
  assert.equal(nomeEtiqueta(''), '(sem etiqueta)');
});

/* ---------- Worker com KV e fetch falsos ---------- */
const SESSAO = JSON.stringify({ cookie: 'ssid=abc; x=1', csrf: 't', tag: 'jrmartins', em: '2026-12-01T00:00:00Z' });
function ambiente(sessao = SESSAO) {
  const kv = new Map(sessao ? [['sessao', sessao]] : []);
  return { kv, env: { SUPABASE_URL: 'https://sb.test', SUPABASE_KEY: 'pub', DADOS: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); } } } };
}
let pedidos, modo;
function fetchFalso() {
  pedidos = []; modo = 'ok';
  globalThis.fetch = async (url, op = {}) => {
    url = String(url);
    if (url.startsWith('https://sb.test/rest/v1/achadinhos_membros')) return Response.json(op.headers.authorization === 'Bearer membro' ? [{ user_id: 'u1' }] : []);
    pedidos.push({ url, headers: op.headers, corpo: op.body ? JSON.parse(op.body) : null });
    if (modo === 'login') return new Response('', { status: 302, headers: { location: 'https://www.mercadolivre.com.br/login' } });
    if (url.includes('/dashboard/ganancias')) return Response.json(GANHOS);
    if (url.includes('/dashboard/detalle-diario/general')) return Response.json(DIARIO);
    if (url.includes('/dashboard/sales/general')) {
      const pg = +(new URL(url).searchParams.get('page') || 1);
      const todas = Array.from({ length: 13 }, (_, i) => venda(i + 1, 'Produto ' + (i % 4), 10 + i, 1 + i / 10));
      return Response.json({ item_list: todas.slice((pg - 1) * 10, pg * 10), page: pg, items_per_page: 10, total_results: 13 });
    }
    if (url.endsWith('/linkbuilder/createLink')) return Response.json({ urls: [{ short_url: 'https://meli.la/AbC123', title: 'T' }] });
    throw new Error('rede: ' + url);
  };
}
const pede = (env, caminho, corpo, tk = 'membro') => worker.fetch(new Request('https://achadinhos-ml.test' + caminho, {
  method: corpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk, origin: 'https://nossoprojeto3d.com.br', 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined
}), env);

test('worker: vendas do período, todas as páginas, com cache de 15 min', async () => {
  fetchFalso(); const { env, kv } = ambiente();
  assert.equal((await pede(env, '/api/vendas?de=2026-12-01&ate=2026-12-06', null, 'outro')).status, 401);
  const r = await pede(env, '/api/vendas?de=2026-12-01&ate=2026-12-06');
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.vendas.length, 13);
  assert.equal(d.total.ganho, 63.3);
  assert.equal(d.de, '2026-12-01');
  assert.ok(pedidos.every(p => p.headers.cookie === 'ssid=abc; x=1'));
  assert.ok(pedidos.some(p => p.url.includes('&page=2')));
  assert.ok(pedidos[0].url.includes(encodeURIComponent('2026-12-07T00:00:00.000-03:00')));
  const n = pedidos.length;
  await pede(env, '/api/vendas?de=2026-12-01&ate=2026-12-06');
  assert.equal(pedidos.length, n, 'a segunda vez vem do KV');
  await pede(env, '/api/vendas?de=2026-12-01&ate=2026-12-06&novo=1');
  assert.ok(pedidos.length > n, 'novo=1 busca de novo');
  assert.ok([...kv.keys()].some(k => k.startsWith('vendas:')));
});

test('worker: vendas com período errado, sem sessão ou com login vencido', async () => {
  fetchFalso();
  assert.equal((await pede(ambiente().env, '/api/vendas?de=2026-12-06&ate=2026-12-01')).status, 400);
  assert.equal((await pede(ambiente(null).env, '/api/vendas?de=2026-12-01&ate=2026-12-06')).status, 409);
  modo = 'login';
  const r = await pede(ambiente().env, '/api/vendas?de=2026-12-01&ate=2026-12-06');
  assert.equal(r.status, 409); assert.equal((await r.json()).erro, 'sessao');
});

test('worker: converter usa a etiqueta pedida (ou a da sessão) e recusa etiqueta inválida', async () => {
  fetchFalso(); const { env } = ambiente();
  const url = 'https://www.mercadolivre.com.br/filamento/p/MLB24741975';
  assert.equal((await pede(env, '/api/converter', { url, etiqueta: 'achadosfila1' })).status, 200);
  assert.equal(pedidos.findLast(p => p.url.includes("createLink")).corpo.tag, 'achadosfila1');
  await pede(env, '/api/converter', { url });
  assert.equal(pedidos.findLast(p => p.url.includes("createLink")).corpo.tag, 'jrmartins');
  const r = await pede(env, '/api/converter', { url, etiqueta: 'Fila 1!' });
  assert.equal(r.status, 400); assert.equal((await r.json()).erro, 'etiqueta-invalida');
});
