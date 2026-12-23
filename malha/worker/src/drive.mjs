// Lê arquivos da pasta Malha no Google Drive com a conta de serviço (só leitura).
// Funciona no Worker e no Node (WebCrypto). O token dura 1 h e fica guardado em memória.
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const txt = (s) => b64url(new TextEncoder().encode(s));
let cache = null;

export async function tokenDrive(conta) {
  const agora = Math.floor(Date.now() / 1000);
  if (cache && cache.email === conta.client_email && cache.ate > agora + 60) return cache.token;
  const pem = conta.private_key.replace(/-----[^-]+-----|\s/g, '');
  const chave = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const corpo = txt(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + txt(JSON.stringify({
    iss: conta.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600,
  }));
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(corpo));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + corpo + '.' + b64url(ass),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Drive recusou a conta de serviço: ' + (j.error_description || j.error));
  cache = { email: conta.client_email, token: j.access_token, ate: agora + j.expires_in };
  return j.access_token;
}

export async function infoArquivo(conta, id) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=name,size,md5Checksum`, {
    headers: { authorization: 'Bearer ' + await tokenDrive(conta) } });
  if (!r.ok) throw new Error(`Drive ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return { nome: j.name, tamanho: +j.size, md5: j.md5Checksum };
}

// Pedaço do arquivo (de..ate inclusive). Devolve a Response para o corpo seguir em fluxo.
export async function pedaco(conta, id, de, ate) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
    headers: { authorization: 'Bearer ' + await tokenDrive(conta), range: `bytes=${de}-${ate}` } });
  if (r.status !== 206) throw new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}

// Todos os arquivos que a conta de serviço enxerga (a pasta da Malha e as subpastas), do mais novo ao mais antigo.
export async function listaArquivos(conta) {
  const l = []; let pag = '';
  do {
    const r = await fetch('https://www.googleapis.com/drive/v3/files?' + new URLSearchParams({ q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
      fields: 'nextPageToken,files(id,name,size)', orderBy: 'createdTime desc', pageSize: '1000', ...(pag ? { pageToken: pag } : {}) }), { headers: { authorization: 'Bearer ' + await tokenDrive(conta) } });
    if (!r.ok) throw new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json(); l.push(...(j.files || [])); pag = j.nextPageToken || '';
  } while (pag && l.length < 5000);
  return l;
}
