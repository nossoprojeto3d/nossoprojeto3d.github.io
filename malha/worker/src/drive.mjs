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

// Uma queda do Google não pode chegar no cliente: tenta 3 vezes, cada uma com até 20 s. Arquivo que não existe (404) não adianta repetir.
async function doDrive(conta, url, range, le) {
  for (let vez = 1; ; vez++) {
    try {
      const r = await fetch('https://www.googleapis.com/drive/v3/files/' + url, { signal: AbortSignal.timeout(20e3),
        headers: { authorization: 'Bearer ' + await tokenDrive(conta), ...(range ? { range } : {}) } });
      if (r.status === 401) cache = null; // token recusado: pede outro
      if (r.status !== (range ? 206 : 200)) throw Object.assign(new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 300)}`), { status: r.status });
      return await le(r);
    } catch (e) {
      if (vez === 3 || e.status === 404) throw e;
      await new Promise((ok) => setTimeout(ok, vez * 400));
    }
  }
}

export async function infoArquivo(conta, id) {
  const j = await doDrive(conta, `${id}?fields=name,size,md5Checksum`, '', (r) => r.json());
  return { nome: j.name, tamanho: +j.size, md5: j.md5Checksum };
}

// Pedaço do arquivo (de..ate inclusive), inteiro na memória e com o tamanho conferido.
export function pedaco(conta, id, de, ate) {
  return doDrive(conta, `${id}?alt=media`, `bytes=${de}-${ate}`, async (r) => {
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length !== ate - de + 1) throw new Error(`Drive mandou ${b.length} de ${ate - de + 1} bytes`);
    return b;
  });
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
