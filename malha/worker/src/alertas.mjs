/* Alertas no WhatsApp (pela fila de avisos que o robô do Mac busca em /api/avisos):
   - erro novo na tabela saude (Drive, e-mail, Mercado Pago, interno): no máximo 1 aviso por tipo por hora;
   - uso dos planos grátis perto do limite (80% e 95%): no máximo 1 aviso por item e nível por dia (UTC, quando a Cloudflare zera). */

export const LIMITES = {
  brevo: { nome: 'E-mails do dia (Brevo, Malha + HY)', limite: 300 },
  workers: { nome: 'Acessos aos Workers do dia (Cloudflare, todos os apps)', limite: 100000 },
  kvLeitura: { nome: 'Leituras no KV do dia (Cloudflare)', limite: 100000 },
  kvEscrita: { nome: 'Gravações no KV do dia (Cloudflare)', limite: 1000 },
  kvLista: { nome: 'Listagens no KV do dia (Cloudflare)', limite: 1000 },
  kvApaga: { nome: 'Exclusões no KV do dia (Cloudflare)', limite: 1000 },
  d1Leitura: { nome: 'Linhas lidas no D1 do dia (Cloudflare)', limite: 5000000 },
  d1Escrita: { nome: 'Linhas gravadas no D1 do dia (Cloudflare)', limite: 100000 },
  supabase: { nome: 'Tamanho do banco do Supabase', limite: 500 * 1024 * 1024 },
};
const TIPOS = { drive: 'Download (Google Drive)', brevo: 'E-mail (Brevo)', mp: 'Pix (Mercado Pago)', interno: 'Erro interno do Worker' };

/* 0 = tranquilo, 80 = perto, 95 = quase batendo */
export function nivelUso(usado, limite) {
  const p = usado / limite;
  return p >= 0.95 ? 95 : p >= 0.8 ? 80 : 0;
}

export function textoLimite(item, usado, limite) {
  const n = (x) => (item === 'supabase' ? Math.round(x / 1048576) + ' MB' : Math.round(x).toLocaleString('pt-BR'));
  return `${nivelUso(usado, limite) >= 95 ? '🚨' : '⚠️'} *Malha: limite grátis perto do fim*\n${LIMITES[item].nome}: ${n(usado)} de ${n(limite)} (${Math.floor((usado / limite) * 100)}%)`;
}

// detalhe sem links nem formatação do WhatsApp (pode ter texto vindo de fora)
const limpaDetalhe = (d) => String(d).replace(/https?:\/\/\S+/gi, '[link]').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').slice(0, 160);
export function textoErros(tipo, n, detalhe) {
  return `⚠️ *Malha com erro*\n${TIPOS[tipo] || tipo}: ${n} falha${n > 1 ? 's' : ''} agora há pouco${detalhe ? `\n${limpaDetalhe(detalhe)}` : ''}\nDetalhes no painel › Saúde`;
}

/* ---------- medições (cada uma devolve {item: usado}; se a fonte falhar, devolve {} e não avisa) ---------- */
async function usoBrevo(env) {
  const r = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': env.BREVO_KEY } });
  if (!r.ok) return {};
  const p = ((await r.json()).plan || []).find((x) => x.creditsType === 'sendLimit');
  return p ? { brevo: LIMITES.brevo.limite - p.credits } : {};
}

async function usoCloudflare(env) {
  if (!env.CF_TOKEN || !env.CF_CONTA) return {}; // shortcut: sem o token, a Cloudflare não é medida
  const dia = new Date().toISOString().slice(0, 10), f = `{date:"${dia}"}`;
  const q = `{viewer{accounts(filter:{accountTag:"${env.CF_CONTA}"}){
    w:workersInvocationsAdaptive(limit:100,filter:${f}){sum{requests}}
    k:kvOperationsAdaptiveGroups(limit:10,filter:${f}){sum{requests} dimensions{actionType}}
    d:d1AnalyticsAdaptiveGroups(limit:10,filter:${f}){sum{rowsRead rowsWritten}}}}}`;
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST',
    headers: { authorization: 'Bearer ' + env.CF_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ query: q }) });
  const a = r.ok && (await r.json()).data?.viewer?.accounts?.[0];
  if (!a) return {};
  const soma = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0), kv = (t) => soma(a.k.filter((x) => x.dimensions.actionType === t), (x) => x.sum.requests);
  return { workers: soma(a.w, (x) => x.sum.requests), kvLeitura: kv('read'), kvEscrita: kv('write'), kvLista: kv('list'), kvApaga: kv('delete'),
    d1Leitura: soma(a.d, (x) => x.sum.rowsRead), d1Escrita: soma(a.d, (x) => x.sum.rowsWritten) };
}

async function usoSupabase(env) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/uso_banco`, { method: 'POST', headers: { apikey: env.SUPABASE_KEY, 'content-type': 'application/json' }, body: '{}' });
  const n = r.ok ? Number(await r.json()) : NaN;
  return Number.isFinite(n) ? { supabase: n } : {};
}

/* uso de agora de tudo que tem limite grátis ({item: usado}); item que não deu para medir fica de fora */
export const usoAtual = async (env) => Object.assign({}, ...(await Promise.all([usoBrevo, usoCloudflare, usoSupabase].map((f) => f(env).catch(() => ({}))))));

/* roda no cron (a cada 2 min); db = { um, todos, roda } do index */
export async function alertas(env, db) {
  const t = Date.now(), ajuste = async (k) => (await db.um(env, 'select valor from ajustes where chave = ?', k))?.valor;
  const grava = (k, v) => db.roda(env, 'insert into ajustes (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor', k, String(v));
  const avisa = (texto) => db.roda(env, 'insert into avisos (criado, texto) values (?, ?)', t, texto);

  /* erros novos de cada tipo desde o último aviso desse tipo (no máximo 1 aviso por hora por tipo);
     o que acontece na hora de silêncio entra no aviso seguinte, em vez de sumir */
  const inicio = Number(await ajuste('alerta_erros_desde')) || t;
  if (inicio === t) await grava('alerta_erros_desde', t);
  const l = await db.todos(env, `select tipo, count(*) as n, (select detalhe from saude s2 where s2.tipo = s.tipo and s2.ok = 0 and s2.quando > ? order by quando desc limit 1) as detalhe
    from saude s where ok = 0 and quando > ? group by tipo`, inicio, inicio);
  for (const e of l) {
    const ultimo = Number(await ajuste('alerta_erro_' + e.tipo)) || 0;
    if (t - ultimo < 3600e3) continue;
    const desde = Math.max(ultimo, inicio);
    const n = await db.um(env, `select count(*) as n, (select detalhe from saude where tipo = ? and ok = 0 and quando > ? order by quando desc limit 1) as detalhe
      from saude where tipo = ? and ok = 0 and quando > ?`, e.tipo, desde, e.tipo, desde);
    if (!n || !n.n) continue;
    await avisa(textoErros(e.tipo, n.n, n.detalhe));
    await grava('alerta_erro_' + e.tipo, t);
  }

  /* limites: confere a cada 30 min */
  if (t - (Number(await ajuste('alerta_limites_quando')) || 0) < 30 * 60e3) return;
  await grava('alerta_limites_quando', t);
  const dia = new Date(t).toISOString().slice(0, 10);
  const uso = await usoAtual(env);
  for (const [item, usado] of Object.entries(uso)) {
    const nivel = nivelUso(usado, LIMITES[item].limite);
    if (!nivel) continue;
    const [d, nv] = String((await ajuste('alerta_lim_' + item)) || '').split(':');
    if (d === dia && Number(nv) >= nivel) continue;
    await avisa(textoLimite(item, usado, LIMITES[item].limite));
    await grava('alerta_lim_' + item, `${dia}:${nivel}`);
  }
}
