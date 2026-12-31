/* Bolão da Virada (https://bolao.auto-insta.workers.dev), atende nossoprojeto3d.com.br/bolao/.
   Participante (código do aparelho em authorization: Bearer; o Pix só vai para quem já jogou):
   GET  /api/bolao                          prazo, cota (por jogo), jogos de todos e os meus; depois do prazo, só os pagos (e os meus), os comprovantes publicados e os números sorteados
   POST /api/jogo {nome, numeros, id | ref} troca o jogo id ou cria outro (no máximo 3 por pessoa), até o prazo (pago também troca)
   POST /api/apagar {id}                    só jogo não pago
   Organizador (senha em authorization: Bearer):
   GET  /api/admin                 tudo, com quem pagou
   POST /api/admin/config {cota, pix, fecha} · /jogo {id?, nome, numeros} · /pago {ids, pago} · /apagar {id}
                                   /registrar {id, registrado} aposta feita na Caixa (só depois do prazo e só jogo pago)
                                   /foto (corpo = JPEG) · /foto-apagar {id} · /publicar {publicado} · /resultado {numeros} (todo mundo vê; null tira do ar)
   GET  /api/foto/ID               comprovante (id impossível de adivinhar; só sai na lista depois de publicado) */
import { lerNumeros, lerNome, chaveNome, MAX } from './regras.mjs';

const ORIGENS = ['https://nossoprojeto3d.com.br', 'http://localhost:4321'];
const cors = (req) => {
  const o = req.headers.get('origin');
  return { 'access-control-allow-origin': ORIGENS.includes(o) ? o : ORIGENS[0], 'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS', 'cache-control': 'no-store', vary: 'origin' };
};
const json = (req, d, status = 200) => Response.json(d, { status, headers: cors(req) });
const erro = (req, codigo, status = 400) => json(req, { erro: codigo }, status);
const um = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).first();
const todos = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results;
const roda = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).run();
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const lerRes = (r) => (r ? JSON.parse(r) : null);
const comNumeros = (j) => ({ ...j, numeros: JSON.parse(j.numeros) });

// tipo separa envio de jogo e senha errada: um não gasta o limite do outro
async function passou(req, env, tipo, max, soma = 1) {
  const ip = tipo + ':' + (req.headers.get('cf-connecting-ip') || 'local'), hora = Math.floor(Date.now() / 3600e3);
  await roda(env, 'delete from limite_ip where hora < ?', hora);
  const r = await um(env, 'insert into limite_ip (ip, hora, n) values (?,?,?) on conflict(ip, hora) do update set n = n + excluded.n returning n', ip, hora, soma);
  return r.n > max;
}

const fotos = async (env) => (await todos(env, 'select id from comprovantes order by criado, id')).map((f) => f.id);

async function bolao(req, env, tk) {
  const c = await um(env, 'select cota, pix, fecha, publicado, resultado from config where id = 1');
  const dono = tk ? await sha256(tk) : '';
  const meus = tk ? await todos(env, 'select id, pago, registrado from jogos where dono = ? order by id', dono) : [];
  // prazo encerrado: só os jogos pagos contam; quem não pagou recebe só os próprios, para saber que ficaram de fora
  if (Date.now() >= c.fecha) return json(req, { cota: c.cota, fecha: c.fecha, aberto: false, meus, pix: '', resultado: lerRes(c.resultado), fotos: c.publicado ? await fotos(env) : null,
    jogos: (await todos(env, 'select id, nome, numeros from jogos where pago = 1 or dono = ? order by id', dono)).map(comNumeros),
    registrados: (await um(env, 'select count(*) n from jogos where registrado = 1')).n });
  const jogos = (await todos(env, 'select id, nome, numeros from jogos order by id')).map(comNumeros);
  return json(req, { cota: c.cota, fecha: c.fecha, aberto: Date.now() < c.fecha, jogos, meus, pix: meus.length ? c.pix : '' });
}

// cria (com ref) ou troca (com id) um jogo da pessoa; o nome vale para todos os jogos dela
async function jogo(env, dono, b) {
  const nome = lerNome(b.nome), chave = chaveNome(nome), numeros = lerNumeros(b.numeros);
  if (!chave) return 'nome';
  if (!numeros) return 'numeros';
  if (await um(env, 'select 1 from jogos where chave = ? and dono is not ? limit 1', chave, dono)) return 'nome-usado';
  const n = JSON.stringify(numeros);
  if (b.id) {
    // o prazo pode ser reaberto: aposta já feita na Caixa não muda mais
    if (await um(env, 'select 1 from jogos where id = ? and dono = ? and registrado = 1', b.id, dono)) return 'registrado';
    if (!(await roda(env, 'update jogos set numeros = ? where id = ? and dono = ?', n, b.id, dono)).meta.changes) return 'sumiu';
  } else {
    if (!/^[\w-]{16,64}$/.test(b.ref || '')) return 'codigo';
    // conta e cria numa instrução só: dois envios juntos não passam do limite. ref que já existe é reenvio, não jogo novo
    await roda(env, `insert into jogos (dono, ref, nome, chave, numeros, criado) select ?1,?2,?3,?4,?5,?6
      where (select count(*) from jogos where dono = ?1) < ?7 or exists (select 1 from jogos where ref = ?2)
      on conflict(ref) do update set numeros = excluded.numeros where dono = excluded.dono and registrado = 0`, dono, b.ref, nome, chave, n, Date.now(), MAX);
    if (!await um(env, 'select 1 from jogos where ref = ?', b.ref)) return 'maximo';
  }
  await roda(env, 'update jogos set nome = ?, chave = ? where dono = ?', nome, chave, dono);
}

async function participante(req, env, tk, p) {
  if (!/^[\w-]{32,64}$/.test(tk)) return erro(req, 'codigo');
  if (await passou(req, env, 'jogo', 300)) return erro(req, 'muitas-tentativas', 429);
  if (Date.now() >= (await um(env, 'select fecha from config where id = 1')).fecha) return erro(req, 'fechado', 403);
  const b = await req.json().catch(() => ({})), dono = await sha256(tk);
  const falha = p === '/api/jogo' ? await jogo(env, dono, b) : await apaga(env, b.id, dono);
  return falha ? erro(req, falha, 409) : bolao(req, env, tk);
}

// jogo pago nunca é apagado, nem pelo organizador (se marcou errado, desmarca antes)
async function apaga(env, id, dono) {
  const j = await um(env, 'select pago, dono from jogos where id = ?', id ?? 0);
  if (!j || (dono && j.dono !== dono)) return 'sumiu';
  if (!(await roda(env, 'delete from jogos where id = ? and pago = 0', id)).meta.changes) return 'pago';
}

const painel = async (req, env) => json(req, { ...(await um(env, 'select cota, pix, fecha, publicado from config where id = 1')), fotos: await fotos(env),
  resultado: lerRes((await um(env, 'select resultado from config where id = 1')).resultado),
  jogos: (await todos(env, 'select id, nome, numeros, pago, registrado from jogos order by id')).map(comNumeros) });

async function admin(req, env, tk, p) {
  if (await passou(req, env, 'senha', 20, 0)) return erro(req, 'muitas-tentativas', 429);
  if (!env.SENHA || await sha256(tk) !== await sha256(env.SENHA)) { await passou(req, env, 'senha', 20); return erro(req, 'senha', 401); }
  if (req.method === 'GET') return painel(req, env);
  if (p === '/api/admin/foto') {
    const f = new Uint8Array(await req.arrayBuffer());
    if (f.length > 3e6 || f[0] !== 0xff || f[1] !== 0xd8 || f[2] !== 0xff) return erro(req, 'foto');
    if ((await um(env, 'select count(*) n from comprovantes')).n >= 100) return erro(req, 'fotos-demais');
    const id = crypto.randomUUID();
    await env.FOTOS.put(id, f);
    await roda(env, 'insert into comprovantes (id, criado) values (?,?)', id, Date.now());
    return painel(req, env);
  }
  const b = await req.json().catch(() => ({}));
  const fechado = async () => Date.now() >= (await um(env, 'select fecha from config where id = 1')).fecha;
  if (p === '/api/admin/config') {
    if (!Number.isInteger(b.cota) || b.cota < 0 || !Number.isInteger(b.fecha) || b.fecha <= 0) return erro(req, 'config');
    await roda(env, 'update config set cota = ?, pix = ?, fecha = ? where id = 1', b.cota, String(b.pix ?? '').trim().slice(0, 200), b.fecha);
  } else if (p === '/api/admin/jogo') {
    const nome = lerNome(b.nome), numeros = lerNumeros(b.numeros);
    if (!chaveNome(nome)) return erro(req, 'nome');
    if (!numeros) return erro(req, 'numeros');
    if ((await um(env, 'select count(*) n from jogos where chave = ? and id <> ?', chaveNome(nome), b.id ?? 0)).n >= MAX) return erro(req, 'maximo', 409);
    if (b.id) {
      if (!(await roda(env, 'update jogos set nome = ?, chave = ?, numeros = ? where id = ? and registrado = 0', nome, chaveNome(nome), JSON.stringify(numeros), b.id)).meta.changes) return erro(req, 'registrado', 409);
    }
    else await roda(env, 'insert into jogos (nome, chave, numeros, criado) values (?,?,?,?)', nome, chaveNome(nome), JSON.stringify(numeros), Date.now());
  } else if (p === '/api/admin/pago' && Array.isArray(b.ids) && b.ids.length) {
    if (!b.pago && await um(env, `select 1 from jogos where registrado = 1 and id in (${b.ids.slice(0, 100).map(() => '?').join()}) limit 1`, ...b.ids.slice(0, 100))) return erro(req, 'registrado', 409);
    // só os jogos que o organizador viu na tela: um jogo feito depois não entra como pago
    await env.DB.batch(b.ids.slice(0, 100).map((id) => env.DB.prepare('update jogos set pago = ? where id = ?').bind(b.pago ? 1 : 0, id)));
  } else if (p === '/api/admin/apagar') {
    const falha = await apaga(env, b.id);
    if (falha) return erro(req, falha, 409);
  } else if (p === '/api/admin/registrar') {
    if (b.registrado && !(await fechado())) return erro(req, 'aberto', 409);
    if (!(await roda(env, 'update jogos set registrado = ? where id = ? and pago = 1', b.registrado ? 1 : 0, b.id ?? 0)).meta.changes) return erro(req, 'sumiu', 409);
  } else if (p === '/api/admin/foto-apagar') {
    await roda(env, 'delete from comprovantes where id = ?', String(b.id));
    await roda(env, 'update config set publicado = 0 where not exists (select 1 from comprovantes)');
    if (/^[\w-]{36}$/.test(b.id)) await env.FOTOS.delete(b.id);
  } else if (p === '/api/admin/publicar') {
    if (b.publicado && !(await fechado())) return erro(req, 'aberto', 409);
    if (b.publicado && !(await fotos(env)).length) return erro(req, 'sem-foto', 409);
    await roda(env, 'update config set publicado = ? where id = 1', b.publicado ? 1 : 0);
  } else if (p === '/api/admin/resultado') {
    if (!(await fechado())) return erro(req, 'aberto', 409);
    const r = b.numeros === null ? '' : lerNumeros(b.numeros);
    if (r === null) return erro(req, 'numeros');
    await roda(env, 'update config set resultado = ? where id = 1', r && JSON.stringify(r));
  } else return erro(req, 'nao-achei', 404);
  return painel(req, env);
}

// cópia de hora em hora fora do banco (KV), só quando algo mudou; o histórico de cada jogo fica na tabela historico
async function copia(env, agora) {
  const dados = JSON.stringify({ config: await um(env, 'select * from config where id = 1'), jogos: await todos(env, 'select * from jogos order by id'), historico: await todos(env, 'select * from historico order by id') });
  if (dados === await env.FOTOS.get('copia:ultima')) return;
  await env.FOTOS.put('copia:' + new Date(agora - 3 * 3600e3).toISOString().slice(0, 13), dados);
  await env.FOTOS.put('copia:ultima', dados);
}

export default {
  scheduled: (ev, env) => copia(env, ev.scheduledTime),
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    const p = new URL(req.url).pathname, tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    try {
      if (p === '/api/bolao' && req.method === 'GET') return await bolao(req, env, tk);
      if (/^\/api\/foto\/[\w-]{36}$/.test(p) && req.method === 'GET') {
        const f = await env.FOTOS.get(p.slice(10), 'stream');
        return f ? new Response(f, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } }) : erro(req, 'nao-achei', 404);
      }
      if ((p === '/api/jogo' || p === '/api/apagar') && req.method === 'POST') return await participante(req, env, tk, p);
      if (p === '/api/admin' || (p.startsWith('/api/admin/') && req.method === 'POST')) return await admin(req, env, tk, p);
      return erro(req, 'nao-achei', 404);
    } catch (e) { console.error(e); return erro(req, 'interno', 500); }
  },
};
