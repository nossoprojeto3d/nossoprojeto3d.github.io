import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { pedaco } from '../src/drive.mjs';

const conta = { client_email: 'x@y', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) };
const falso = (respostas) => { let n = 0; globalThis.fetch = async (u) => {
  if (String(u).includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 });
  const r = respostas[n++]; if (r instanceof Error) throw r; return r;
}; return () => n; };
const ok = (b) => new Response(new Uint8Array(b), { status: 206 });

test('pedaco: queda e resposta incompleta do Drive são repetidas; o cliente recebe os bytes certos', async () => {
  const n = falso([new Error('Network connection lost.'), ok([1, 2]), ok([1, 2, 3])]);
  assert.deepEqual([...await pedaco(conta, 'a', 0, 2)], [1, 2, 3]); assert.equal(n(), 3);
});
test('pedaco: desiste na terceira queda, e 404 nem repete', async () => {
  let n = falso([1, 2, 3, 4].map(() => new Error('caiu')));
  await assert.rejects(pedaco(conta, 'a', 0, 2), /caiu/); assert.equal(n(), 3);
  n = falso([new Response('', { status: 404 }), ok([1, 2, 3])]);
  await assert.rejects(pedaco(conta, 'a', 0, 2), /404/); assert.equal(n(), 1);
});
