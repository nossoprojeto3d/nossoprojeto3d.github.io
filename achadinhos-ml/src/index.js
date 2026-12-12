/* Gerador de meli.la do Nossos Achadinhos (https://achadinhos-ml.auto-insta.workers.dev).
   Faz o mesmo que o Gerador de links do ML (afiliados/linkbuilder), com a sessão da conta guardada aqui.
   GET  /api/sessao     sessão salva? ({ tag, em, validade }; o cookie nunca sai daqui)
   POST /api/sessao     { curl }: o "Copy as cURL (bash)" do createLink no Chrome; testa e guarda cookie, csrf e etiqueta
   POST /api/converter  { url, etiqueta? }: abre o link de outro grupo, acha o produto e devolve o meli.la da conta
                        (com título, foto, preço, preço antigo, desconto, frete, nota, vendidos e loja, para o modelo do post).
                        etiqueta = etiqueta do ML já criada no Administrador de etiquetas (sem ela, a da sessão)
   GET  /api/vendas?de=AAAA-MM-DD&ate=AAAA-MM-DD  vendas e comissões do painel de afiliados: por etiqueta, por dia e venda a venda
                        (guardado 15 min no KV; ?novo=1 busca de novo)
   GET  /api/modelo     modelos das mensagens ({ oferta: { texto, em }, cupom: { texto, em } }; o que não tiver fica de fora)
   POST /api/modelo     { tipo: 'oferta' | 'cupom', texto }: guarda o modelo (vazio = volta ao padrão do app)
   POST /api/robo       { acao: status | qr | grupos | enviar | desconectar }: ponte para o robô do WhatsApp (src/robo.js)
   Só atende quem está logado no app e é membro (achadinhos_membros no Supabase), ou o robô do espelho com a chave dele (x-robo-chave). */
import { criaRobo } from './robo.js';
import { ehML, limpaProduto, produtoDireto, produtoDaVitrine, vitrineComProduto, ehLista, sessaoDoCurl, juntaCookies, validadeDe, periodo, urlPainel, resumoVendas } from './ml.js';

const UA_CEL = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const UA_PC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
const CRIA = 'https://www.mercadolivre.com.br/affiliate-program/api/v2/affiliates/linkbuilder/createLink';
const TIPOS = ['oferta', 'cupom']; /* modelos de mensagem */
const ORIGENS = ['https://nossoprojeto3d.com.br', 'http://localhost:4321', 'http://localhost:8788'];

function cors(req) {
  const o = req.headers.get('origin');
  return {
    'access-control-allow-origin': ORIGENS.includes(o) ? o : ORIGENS[0],
    'access-control-allow-headers': 'authorization, content-type, x-robo-chave',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'vary': 'origin'
  };
}
const json = (req, dados, status = 200) => Response.json(dados, { status, headers: cors(req) });
const falha = codigo => Object.assign(new Error(codigo), { codigo });

/* o token do Supabase vale e a conta é membro: com o token dela, a tabela só devolve a própria linha se ela for membro */
async function membro(req, env) {
  const robo = req.headers.get('x-robo-chave');
  if (robo) return roboValido(env, robo);
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tk) return false;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/achadinhos_membros?select=user_id&limit=1`, {
    headers: { apikey: env.SUPABASE_KEY, authorization: 'Bearer ' + tk }
  });
  if (!r.ok) return false;
  const l = await r.json().catch(() => []);
  return Array.isArray(l) && l.length > 0;
}

/* o robô do espelho (achadinhos-robo-local/espelho) não tem login: manda a chave dele, que o Supabase confere
   (public.achadinhos_robo, ação 'valido'). Lembra o resultado bom por 10 min para não perguntar a cada link. */
const robosOk = new Map();
async function roboValido(env, chave) {
  const t = robosOk.get(chave);
  if (t && Date.now() - t < 600e3) return true;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/achadinhos_robo`, {
    method: 'POST', headers: { apikey: env.SUPABASE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ chave, acao: 'valido' })
  });
  if (!r.ok || (await r.json().catch(() => false)) !== true) return false;
  robosOk.set(chave, Date.now());
  return true;
}

/* segue os redirecionamentos do meli.la e traz a página final */
async function abre(url) {
  const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA_CEL, 'accept-language': 'pt-BR,pt;q=0.9' } });
  return { final: r.url || url, html: await r.text() };
}

/* pede o meli.la ao Gerador de links com a sessão; renova os cookies que o ML mandar */
async function geraMeli(env, s, url, etiqueta) {
  const r = await fetch(CRIA, {
    method: 'POST', redirect: 'manual',
    headers: {
      'content-type': 'application/json', accept: 'application/json, text/plain, */*', 'accept-language': 'pt-BR,pt;q=0.9',
      origin: 'https://www.mercadolivre.com.br', referer: 'https://www.mercadolivre.com.br/afiliados/linkbuilder',
      'user-agent': UA_PC, 'x-csrf-token': s.csrf, cookie: s.cookie
    },
    body: JSON.stringify({ urls: [url], tag: etiqueta || s.tag })
  });
  const novos = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (novos.length) {
    const c = juntaCookies(s.cookie, novos), v = validadeDe(novos) || s.validade;
    if (c !== s.cookie || v !== s.validade) { s.cookie = c; s.validade = v; if (s.em) await env.DADOS.put('sessao', JSON.stringify(s)); }
  }
  if (r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400)) throw falha('sessao');
  const j = await r.json().catch(() => null);
  const u = j && Array.isArray(j.urls) && j.urls[0];
  if (!u || !/^https:\/\/meli\.la\/\w+$/.test(u.short_url || '')) throw falha(r.status >= 500 ? 'ml-fora' : 'ml-recusou');
  return { curto: u.short_url, titulo: u.title || '' };
}

async function converter(req, env) {
  const { url, etiqueta } = await req.json().catch(() => ({}));
  if (!url || !ehML(url)) return json(req, { erro: 'nao-ml' }, 400);
  if (etiqueta != null && etiqueta !== '' && !ETIQUETA.test(etiqueta)) return json(req, { erro: 'etiqueta-invalida' }, 400);
  const s = JSON.parse((await env.DADOS.get('sessao')) || 'null');
  if (!s) return json(req, { erro: 'sem-sessao' }, 409);
  let prod = produtoDireto(url);
  if (!prod) {
    let p;
    try { p = await abre(url); } catch (e) { return json(req, { erro: 'ml-fora' }, 502); }
    if (ehLista(p.final)) return json(req, { erro: 'lista' }, 422);
    prod = produtoDireto(p.final) || produtoDaVitrine(p.html);
    if (!prod) return json(req, { erro: 'sem-produto' }, 422);
  }
  try {
    /* confere a vitrine do link novo: vazia, pede outro; vazia de novo, não devolve link (o post abriria o perfil sem o item) */
    let m = null;
    for (let i = 0; i < 2 && !m; i++) {
      const g = await geraMeli(env, s, limpaProduto(prod.url), etiqueta || '');
      const v = await abre(g.curto).catch(() => null);
      if (!v || vitrineComProduto(v.html)) m = g;
    }
    if (!m) throw falha('ml-recusou');
    const { url: _u, ...extra } = prod;
    return json(req, { ...extra, titulo: prod.titulo || m.titulo, preco: prod.preco ?? null, foto: prod.foto || '', curto: m.curto });
  } catch (e) {
    return json(req, { erro: e.codigo || 'ml-fora' }, e.codigo === 'sessao' ? 409 : 502);
  }
}

/* preço de agora do produto de um meli.la nosso (12/12/2026: o robô confere antes de postar e depois, para avisar
   no grupo quando a oferta acaba). Só lê a vitrine pública: não usa a sessão nem gera link. */
async function precoAgora(req) {
  const { url } = await req.json().catch(() => ({}));
  if (!/^https:\/\/meli\.la\/\w+$/.test(url || '')) return json(req, { erro: 'nao-ml' }, 400);
  let p;
  try { p = await abre(url); } catch (e) { return json(req, { erro: 'ml-fora' }, 502); }
  const prod = produtoDaVitrine(p.html);
  if (!prod) return json(req, { erro: 'sem-produto' }, 422);
  return json(req, { titulo: prod.titulo, preco: prod.preco, antes: prod.antes });
}

/* etiqueta do ML: só letras minúsculas e números (regra do Administrador de etiquetas) */
const ETIQUETA = /^[a-z0-9]{2,30}$/;

/* GET no painel de afiliados com a sessão; login vencido vira 'sessao' */
async function painel(s, url) {
  const r = await fetch(url, {
    redirect: 'manual',
    headers: { accept: 'application/json, text/plain, */*', 'accept-language': 'pt-BR,pt;q=0.9', referer: 'https://www.mercadolivre.com.br/afiliados/dashboard', 'user-agent': UA_PC, cookie: s.cookie }
  });
  if (r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400)) throw falha('sessao');
  if (!r.ok) throw falha('ml-fora');
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== 'object') throw falha('ml-fora');
  return j;
}

async function vendas(req, env) {
  const q = new URL(req.url).searchParams;
  const faixa = periodo(q.get('de'), q.get('ate'));
  if (!faixa) return json(req, { erro: 'periodo' }, 400);
  const chave = 'vendas:' + faixa;
  if (!q.get('novo')) {
    const c = JSON.parse((await env.DADOS.get(chave)) || 'null');
    if (c && Date.now() - Date.parse(c.em) < 15 * 60e3) return json(req, c);
  }
  const s = JSON.parse((await env.DADOS.get('sessao')) || 'null');
  if (!s) return json(req, { erro: 'sem-sessao' }, 409);
  try {
    const [ganhos, diario, primeira] = await Promise.all([
      painel(s, urlPainel('ganancias', faixa)), painel(s, urlPainel('detalle-diario/general', faixa)), painel(s, urlPainel('sales/general', faixa))
    ]);
    /* venda a venda vem de 10 em 10: busca o resto (no máximo 20 páginas) */
    const lista = [...(primeira.item_list || [])];
    const paginas = Math.min(20, Math.ceil((primeira.total_results || 0) / (primeira.items_per_page || 10)));
    for (let p = 2; p <= paginas; p++) lista.push(...((await painel(s, urlPainel('sales/general', faixa, '&page=' + p))).item_list || []));
    const r = { ...resumoVendas(ganhos, diario, lista), de: q.get('de'), ate: q.get('ate'), em: new Date().toISOString() };
    await env.DADOS.put(chave, JSON.stringify(r), { expirationTtl: 3600 });
    return json(req, r);
  } catch (e) {
    return json(req, { erro: e.codigo || 'ml-fora' }, e.codigo === 'sessao' ? 409 : 502);
  }
}

async function salvaSessao(req, env) {
  const { curl } = await req.json().catch(() => ({}));
  const s = sessaoDoCurl(curl);
  if (!s) return json(req, { erro: 'curl-invalido' }, 400);
  const { teste, ...guardar } = s;
  try { await geraMeli(env, guardar, teste && ehML(teste) ? limpaProduto(teste) : 'https://www.mercadolivre.com.br/p/MLB24741975'); }
  catch (e) { return json(req, { erro: e.codigo === 'sessao' ? 'sessao' : 'teste-falhou' }, 422); }
  guardar.em = new Date().toISOString();
  await env.DADOS.put('sessao', JSON.stringify(guardar));
  return json(req, { tag: guardar.tag, em: guardar.em, validade: guardar.validade || null });
}

export default {
  async fetch(req, env) {
    const p = new URL(req.url).pathname;
    if (!p.startsWith('/api/')) return Response.redirect('https://nossoprojeto3d.com.br/achadinhos/', 302);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (!(await membro(req, env))) return json(req, { erro: 'sem-acesso' }, 401);
    if (p === '/api/sessao' && req.method === 'GET') {
      const s = JSON.parse((await env.DADOS.get('sessao')) || 'null');
      return json(req, s ? { tag: s.tag, em: s.em, validade: s.validade || null } : {});
    }
    if (p === '/api/sessao' && req.method === 'POST') return salvaSessao(req, env);
    if (p === '/api/converter' && req.method === 'POST') return converter(req, env);
    if (p === '/api/vendas' && req.method === 'GET') return vendas(req, env);
    if (p === '/api/preco' && req.method === 'POST') return precoAgora(req);
    if (p === '/api/robo' && req.method === 'POST') {
      const r = await criaRobo(env)(await req.json().catch(() => ({})));
      return json(req, r.dados, r.status);
    }
    if (p === '/api/modelo' && req.method === 'GET') {
      const r = {};
      for (const t of TIPOS) { const m = await env.DADOS.get('modelo-' + t); if (m) r[t] = JSON.parse(m); }
      return json(req, r);
    }
    if (p === '/api/modelo' && req.method === 'POST') {
      const { tipo, texto } = await req.json().catch(() => ({}));
      if (!TIPOS.includes(tipo) || typeof texto !== 'string' || texto.length > 3000) return json(req, { erro: 'modelo-invalido' }, 400);
      if (!texto.trim()) { await env.DADOS.delete('modelo-' + tipo); return json(req, {}); }
      const m = { texto, em: new Date().toISOString() };
      await env.DADOS.put('modelo-' + tipo, JSON.stringify(m));
      return json(req, m);
    }
    return json(req, { erro: 'rota' }, 404);
  }
};
