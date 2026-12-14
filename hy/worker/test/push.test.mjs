import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cifra, vapid, b64u, deB64u } from '../src/push.mjs';

const te = new TextEncoder(), s = crypto.subtle;
const hkdf = async (sal, ikm, info, n) => new Uint8Array(await s.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, await s.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
const junta = (...p) => Uint8Array.from(p.flatMap((x) => [...x]));

// faz o papel do navegador: decifra o que o Worker mandou (RFC 8291)
test('o navegador consegue decifrar o aviso', async () => {
  const ua = await s.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPub = new Uint8Array(await s.exportKey('raw', ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ titulo: 'Treino do dia no ar', corpo: 'Simulado curto ção' });
  const c = await cifra({ p256dh: b64u(uaPub), auth: b64u(auth) }, msg);
  const sal = c.slice(0, 16), rs = new DataView(c.buffer, c.byteOffset + 16, 4).getUint32(0), idlen = c[20], asPub = c.slice(21, 21 + idlen);
  assert.equal(rs, 4096); assert.equal(idlen, 65);
  const as = await s.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await s.deriveBits({ name: 'ECDH', public: as }, ua.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, junta(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hkdf(sal, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(sal, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const claro = new Uint8Array(await s.decrypt({ name: 'AES-GCM', iv: nonce }, await s.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), c.slice(21 + idlen)));
  assert.equal(claro.at(-1), 2);
  assert.equal(new TextDecoder().decode(claro.slice(0, -1)), msg);
});

test('assinatura VAPID confere com a chave pública', async () => {
  const par = await s.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const env = { VAPID_JWK: JSON.stringify(await s.exportKey('jwk', par.privateKey)), VAPID_PUB: b64u(await s.exportKey('raw', par.publicKey)), REMETENTE: 'x@y.z' };
  const h = await vapid('https://web.push.apple.com/abc', env);
  const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, env.VAPID_PUB);
  const [cab, dados, ass] = jwt.split('.');
  assert.equal(JSON.parse(new TextDecoder().decode(deB64u(dados))).aud, 'https://web.push.apple.com');
  assert.ok(await s.verify({ name: 'ECDSA', hash: 'SHA-256' }, par.publicKey, deB64u(ass), te.encode(cab + '.' + dados)));
});
