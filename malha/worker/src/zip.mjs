// Põe um arquivo de licença dentro de um ZIP sem descompactar nada.
// O Worker baixa só o fim do ZIP (Range), lê o diretório central e devolve:
// - ate: quantos bytes do começo do ZIP passam direto (tudo antes do diretório central);
// - extra: licença (sem compressão) + diretório central antigo + entrada nova + fim do ZIP.
// Assim o trabalho do Worker é só emendar bytes: quase nada de CPU no plano gratuito.

const TAB = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TAB[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosData(d) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dia = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, dia };
}

// cauda: os últimos bytes do ZIP (pelo menos 22 + comentário + diretório central); total: tamanho do ZIP.
export function lerFim(cauda, total) {
  const v = new DataView(cauda.buffer, cauda.byteOffset, cauda.byteLength);
  for (let i = cauda.length - 22; i >= 0; i--) {
    if (v.getUint32(i, true) !== 0x06054b50) continue;
    const qtd = v.getUint16(i + 10, true);
    const tamCD = v.getUint32(i + 12, true);
    const iniCD = v.getUint32(i + 16, true);
    if (qtd === 0xffff || tamCD === 0xffffffff || iniCD === 0xffffffff) throw new Error('ZIP64 não suportado');
    const posNaCauda = iniCD - (total - cauda.length);
    if (posNaCauda < 0) return { precisa: total - iniCD }; // cauda curta: buscar de novo com esse tamanho
    if (v.getUint32(posNaCauda, true) !== 0x02014b50) throw new Error('diretório central inválido');
    return { qtd, iniCD, cd: cauda.subarray(posNaCauda, posNaCauda + tamCD) };
  }
  throw new Error('não é um ZIP');
}

export function emendaLicenca({ qtd, iniCD, cd }, nome, texto, agora = new Date()) {
  const n = new TextEncoder().encode(nome);
  const dados = new TextEncoder().encode(texto);
  const crc = crc32(dados);
  const { hora, dia } = dosData(agora);
  const local = new Uint8Array(30 + n.length);
  const l = new DataView(local.buffer);
  l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); // UTF-8
  l.setUint16(8, 0, true); l.setUint16(10, hora, true); l.setUint16(12, dia, true);
  l.setUint32(14, crc, true); l.setUint32(18, dados.length, true); l.setUint32(22, dados.length, true);
  l.setUint16(26, n.length, true); local.set(n, 30);

  const ent = new Uint8Array(46 + n.length);
  const e = new DataView(ent.buffer);
  e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true);
  e.setUint16(8, 0x0800, true); e.setUint16(10, 0, true); e.setUint16(12, hora, true); e.setUint16(14, dia, true);
  e.setUint32(16, crc, true); e.setUint32(20, dados.length, true); e.setUint32(24, dados.length, true);
  e.setUint16(28, n.length, true); e.setUint32(42, iniCD, true); ent.set(n, 46);

  const novoIniCD = iniCD + local.length + dados.length;
  const fim = new Uint8Array(22);
  const f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, qtd + 1, true); f.setUint16(10, qtd + 1, true);
  f.setUint32(12, cd.length + ent.length, true); f.setUint32(16, novoIniCD, true);

  const extra = new Uint8Array(local.length + dados.length + cd.length + ent.length + 22);
  let p = 0;
  for (const parte of [local, dados, cd, ent, fim]) { extra.set(parte, p); p += parte.length; }
  return { ate: iniCD, extra };
}

// Nomes e tamanhos dos arquivos dentro do ZIP, lidos do diretório central (para mostrar na loja).
export function conteudoDoCD(cd) {
  const v = new DataView(cd.buffer, cd.byteOffset, cd.byteLength), l = [];
  for (let p = 0; p + 46 <= cd.length && v.getUint32(p, true) === 0x02014b50;) {
    const n = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true);
    const nome = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + n));
    if (!nome.endsWith('/') && !nome.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(nome)) l.push({ nome, tamanho: v.getUint32(p + 24, true) });
    p += 46 + n + x + c;
  }
  return l;
}
