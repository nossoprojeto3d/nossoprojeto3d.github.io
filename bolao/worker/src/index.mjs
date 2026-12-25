/* Bolão da Virada (https://bolao.auto-insta.workers.dev), atende nossoprojeto3d.com.br/bolao/.
   Participante (código do aparelho em authorization: Bearer; o Pix só vai para quem já jogou):
   GET  /api/bolao                 prazo, cota, jogos de todos e o meu
   POST /api/jogo {nome, numeros}  cria ou troca o meu jogo, até o prazo
   Organizador (senha em authorization: Bearer):
   GET  /api/admin                 tudo, com quem pagou
   POST /api/admin/config {cota, pix, fecha} · /jogo {id?, nome, numeros} · /pago {id, pago} · /apagar {id} */
import { lerNumeros, lerNome, chaveNome } from './regras.mjs';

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
const comNumeros = (j) => ({ ...j, numeros: JSON.parse(j.numeros) });

// tipo separa envio de jogo e senha errada: um não gasta o limite do outro
async function passou(req, env, tipo, max, soma = 1) {
  const ip = tipo + ':' + (req.headers.get('cf-connecting-ip') || 'local'), hora = Math.floor(Date.now() / 3600e3);
  await roda(env, 'delete from limite_ip where hora < ?', hora);
  const r = await um(env, 'insert into limite_ip (ip, hora, n) values (?,?,?) on conflict(ip, hora) do update set n = n + excluded.n returning n', ip, hora, soma);
  return r.n > max;
}

async function bolao(req, env, tk) {
  const c = await um(env, 'select cota, pix, fecha from config where id = 1');
  const jogos = (await todos(env, 'select id, nome, numeros from jogos order by criado')).map(comNumeros);
  const meu = tk ? await um(env, 'select id, pago from jogos where dono = ?', await sha256(tk)) : null;
  return json(req, { cota: c.cota, fecha: c.fecha, aberto: Date.now() < c.fecha, jogos, meu, pix: meu ? c.pix : '' });
}

async function grava(req, env, sql, ...p) {
  try { await roda(env, sql, ...p); return null; } catch (e) {
    if (/UNIQUE.*jogos\.chave/i.test(String(e.message))) return erro(req, 'nome-usado', 409);
    throw e;
  }
}

async function jogo(req, env, tk) {
  if (!/^[\w-]{32,64}$/.test(tk)) return erro(req, 'codigo');
  if (await passou(req, env, 'jogo', 100)) return erro(req, 'muitas-tentativas', 429);
  const c = await um(env, 'select fecha from config where id = 1');
  if (Date.now() >= c.fecha) return erro(req, 'fechado', 403);
  const b = await req.json().catch(() => ({})), nome = lerNome(b.nome), numeros = lerNumeros(b.numeros);
  if (!nome) return erro(req, 'nome');
  if (!numeros) return erro(req, 'numeros');
  return await grava(req, env, 'insert into jogos (dono, nome, chave, numeros, criado) values (?,?,?,?,?) on conflict(dono) do update set nome = excluded.nome, chave = excluded.chave, numeros = excluded.numeros',
    await sha256(tk), nome, chaveNome(nome), JSON.stringify(numeros), Date.now()) || bolao(req, env, tk);
}

const painel = async (req, env) => json(req, { ...(await um(env, 'select cota, pix, fecha from config where id = 1')),
  jogos: (await todos(env, 'select id, nome, numeros, pago from jogos order by criado')).map(comNumeros) });

async function admin(req, env, tk, p) {
  if (await passou(req, env, 'senha', 20, 0)) return erro(req, 'muitas-tentativas', 429);
  if (!env.SENHA || await sha256(tk) !== await sha256(env.SENHA)) { await passou(req, env, 'senha', 20); return erro(req, 'senha', 401); }
  if (req.method === 'GET') return painel(req, env);
  const b = await req.json().catch(() => ({}));
  if (p === '/api/admin/config') {
    if (!Number.isInteger(b.cota) || b.cota < 0 || !Number.isInteger(b.fecha) || b.fecha <= 0) return erro(req, 'config');
    await roda(env, 'update config set cota = ?, pix = ?, fecha = ? where id = 1', b.cota, String(b.pix ?? '').trim().slice(0, 200), b.fecha);
  } else if (p === '/api/admin/jogo') {
    const nome = lerNome(b.nome), numeros = lerNumeros(b.numeros);
    if (!nome) return erro(req, 'nome');
    if (!numeros) return erro(req, 'numeros');
    const falha = b.id
      ? await grava(req, env, 'update jogos set nome = ?, chave = ?, numeros = ? where id = ?', nome, chaveNome(nome), JSON.stringify(numeros), b.id)
      : await grava(req, env, 'insert into jogos (nome, chave, numeros, criado) values (?,?,?,?)', nome, chaveNome(nome), JSON.stringify(numeros), Date.now());
    if (falha) return falha;
  } else if (p === '/api/admin/pago' && b.id) await roda(env, 'update jogos set pago = ? where id = ?', b.pago ? 1 : 0, b.id);
  else if (p === '/api/admin/apagar' && b.id) await roda(env, 'delete from jogos where id = ?', b.id);
  else return erro(req, 'nao-achei', 404);
  return painel(req, env);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    const p = new URL(req.url).pathname, tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    try {
      if (p === '/api/bolao' && req.method === 'GET') return await bolao(req, env, tk);
      if (p === '/api/jogo' && req.method === 'POST') return await jogo(req, env, tk);
      if (p === '/api/admin' || (p.startsWith('/api/admin/') && req.method === 'POST')) return await admin(req, env, tk, p);
      return erro(req, 'nao-achei', 404);
    } catch (e) { console.error(e); return erro(req, 'interno', 500); }
  },
};
