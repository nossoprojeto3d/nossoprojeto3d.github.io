import test from 'node:test';
import assert from 'node:assert/strict';
import { nivelUso, textoLimite, textoErros, alertas } from '../src/alertas.mjs';

test('nível de uso: 80% e 95%', () => {
  assert.equal(nivelUso(239, 300), 0);
  assert.equal(nivelUso(240, 300), 80);
  assert.equal(nivelUso(285, 300), 95);
});

test('textos dos avisos', () => {
  assert.match(textoLimite('brevo', 250, 300), /250 de 300 \(83%\)/);
  assert.match(textoLimite('supabase', 450 * 1048576, 500 * 1048576), /450 MB de 500 MB/);
  assert.match(textoErros('drive', 2, 'downloadQuotaExceeded'), /Download \(Google Drive\): 2 falhas/);
});

/* banco falso: só o que alertas() usa */
function bancoFalso(erros) {
  const ajustes = new Map(), avisos = [];
  const db = {
    um: async (env, sql, k, desde) => {
      if (sql.includes('count(*)')) { const l = erros.filter((e) => e.tipo === k && e.quando > desde); return { n: l.length, detalhe: l.length ? l[l.length - 1].detalhe : null }; }
      return ajustes.has(k) ? { valor: ajustes.get(k) } : null;
    },
    todos: async (env, sql, desde) => erros.filter((e) => e.quando > desde).reduce((l, e) => {
      const g = l.find((x) => x.tipo === e.tipo);
      if (g) { g.n++; g.ult = Math.max(g.ult, e.quando); } else l.push({ tipo: e.tipo, n: 1, ult: e.quando, detalhe: e.detalhe });
      return l;
    }, []),
    roda: async (env, sql, a, b) => { if (sql.includes('into avisos')) avisos.push(b); else ajustes.set(a, b); },
  };
  return { db, ajustes, avisos };
}

test('erro e limite avisam uma vez só', async () => {
  const env = { BREVO_KEY: 'x', SUPABASE_URL: 'https://s', SUPABASE_KEY: 'k' };
  globalThis.fetch = async (url) => ({ ok: true, json: async () => (String(url).includes('brevo') ? { plan: [{ creditsType: 'sendLimit', credits: 20 }] } : 1e6) });
  const erros = [];
  const { db, ajustes, avisos } = bancoFalso(erros);
  ajustes.set('alerta_erros_desde', String(Date.now() - 1000));
  erros.push({ tipo: 'brevo', quando: Date.now(), detalhe: 'limite do dia' });
  await alertas(env, db);
  assert.equal(avisos.length, 2); // erro do Brevo + 280 de 300 e-mails
  assert.ok(avisos.some((a) => a.includes('E-mail (Brevo)')));
  assert.ok(avisos.some((a) => a.includes('280 de 300')));
  erros.push({ tipo: 'brevo', quando: Date.now() + 1, detalhe: 'de novo' });
  ajustes.delete('alerta_limites_quando'); // força conferir os limites de novo
  await alertas(env, db);
  assert.equal(avisos.length, 2); // mesma hora e mesmo nível: nada novo
});

test('textoErros tira links e formatação do detalhe', () => {
  const t = textoErros('interno', 1, 'GET /x/…: *falso* veja https://golpe.example/pix');
  assert.ok(!t.includes('https://golpe'));
  assert.ok(t.includes('[link]') && t.includes('falso') && !t.includes('*falso*'));
});

test('erro na hora de silêncio entra no aviso seguinte', async () => {
  const env = { BREVO_KEY: 'x', SUPABASE_URL: 'https://s', SUPABASE_KEY: 'k' };
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  const erros = [];
  const { db, ajustes, avisos } = bancoFalso(erros);
  const t = Date.now();
  ajustes.set('alerta_erros_desde', String(t - 3 * 3600e3));
  ajustes.set('alerta_limites_quando', String(t));
  ajustes.set('alerta_erro_interno', String(t - 2 * 3600e3)); // último aviso há 2 h
  erros.push({ tipo: 'interno', quando: t - 1800e3, detalhe: 'falha real' });
  await alertas(env, db);
  assert.equal(avisos.length, 1);
  assert.ok(avisos[0].includes('falha real'));
});

test('plano da Brevo: grátis e pago mudam os tetos', async () => {
  const { lePlano, tetos, TETOS } = await import('../src/alertas.mjs');
  const gratis = lePlano([{ type: 'free', credits: 298, creditsType: 'sendLimit' }]);
  assert.deepEqual(gratis, { pago: false, restam: 298 });
  assert.equal(tetos(gratis).codigos, TETOS.gratis.codigos);
  const pago = lePlano([{ type: 'subscription', credits: 4800, creditsType: 'sendLimit' }]);
  assert.deepEqual(pago, { pago: true, restam: 4800 });
  assert.equal(tetos(pago).codigos, TETOS.pago.codigos);
  assert.deepEqual(lePlano(undefined), { pago: false, restam: null });
});
