/* Faixa "Nosso Projeto 3D" em cima da foto do produto (escolha do Junior em 5/12/2026, opção A):
   verde do app (#0E3A34), logo NP pintada de amarelo (#FFD23F) e o nome em branco, centralizados.
   A foto fica inteira embaixo, com 1000 px de largura. */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOGO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'achadinhos', 'logo-np-verde.png');
const LARG = 1000, ALT = 150, VERDE = '#0E3A34', AMARELO = '#FFD23F', NOME = 'Nosso Projeto 3D';

let logoPronta = null;
async function logoAmarela(altura) {
  if (logoPronta) return logoPronta;
  const l = await sharp(readFileSync(LOGO)).resize({ height: altura }).png().toBuffer();
  const { width } = await sharp(l).metadata();
  /* mantém só o desenho da logo e pinta de amarelo */
  const buf = await sharp({ create: { width, height: altura, channels: 4, background: AMARELO } })
    .composite([{ input: l, blend: 'dest-in' }]).png().toBuffer();
  return (logoPronta = { buf, width });
}

export async function comMarca(foto) {
  const prod = await sharp(foto).flatten({ background: '#ffffff' }).resize({ width: LARG, withoutEnlargement: false }).jpeg().toBuffer();
  const { height } = await sharp(prod).metadata();
  const logo = await logoAmarela(92);
  const fonte = 58, larguraTexto = Math.round(NOME.length * fonte * 0.505), vao = 26;
  const x0 = Math.round((LARG - (logo.width + vao + larguraTexto)) / 2);
  const faixa = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${LARG}" height="${ALT}">
    <rect width="100%" height="100%" fill="${VERDE}"/>
    <text x="${x0 + logo.width + vao}" y="${ALT / 2}" dominant-baseline="central" fill="#FFFFFF"
      font-family="Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif" font-weight="800" font-size="${fonte}" letter-spacing="-1">${NOME}</text>
  </svg>`);
  return sharp({ create: { width: LARG, height: ALT + height, channels: 3, background: '#ffffff' } })
    .composite([
      { input: faixa, top: 0, left: 0 },
      { input: logo.buf, top: Math.round((ALT - 92) / 2), left: x0 },
      { input: prod, top: ALT, left: 0 }
    ])
    .jpeg({ quality: 88 }).toBuffer();
}
