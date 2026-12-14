/* Web Push sem biblioteca: cifra aes128gcm (RFC 8291) e assinatura VAPID (RFC 8292), só com WebCrypto.
   Segredo VAPID_JWK = chave privada P-256 em JWK; var VAPID_PUB = chave pública crua em base64url. */
const te = new TextEncoder();
export const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const junta = (...p) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const hkdf = async (sal, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info },
  await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

// sub = { p256dh, auth } em base64url, como o navegador entrega
export async function cifra(sub, texto, { sal = crypto.getRandomValues(new Uint8Array(16)), par } = {}) {
  const uaPub = deB64u(sub.p256dh), auth = deB64u(sub.auth);
  par ||= await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const ua = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, par.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, junta(te.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hkdf(sal, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const chave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const corpo = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chave, junta(te.encode(texto), new Uint8Array([2]))));
  return junta(sal, new Uint8Array([0, 0, 16, 0, 65]), asPub, corpo); // rs = 4096, idlen = 65
}

export async function vapid(endpoint, env) {
  const cab = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const dados = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:' + env.REMETENTE })));
  const chave = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const ass = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, te.encode(cab + '.' + dados));
  return `vapid t=${cab}.${dados}.${b64u(ass)}, k=${env.VAPID_PUB}`;
}

// devolve false quando a inscrição morreu (o app foi desinstalado ou o aviso desligado)
export async function envia(env, sub, aviso) {
  const r = await fetch(sub.endpoint, { method: 'POST', body: await cifra(sub, JSON.stringify(aviso)),
    headers: { authorization: await vapid(sub.endpoint, env), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' } });
  if (r.status === 404 || r.status === 410) return false;
  if (!r.ok) console.error('push', r.status, await r.text());
  return true;
}
