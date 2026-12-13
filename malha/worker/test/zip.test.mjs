import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerFim, emendaLicenca, crc32 } from '../src/zip.mjs';

const pasta = mkdtempSync(join(tmpdir(), 'malha-zip-'));
const licenca = 'Licença pessoal de João Ção\nCompra #123, joao@exemplo.com\n';

function monta(zip, cauda = 65536) {
  const total = zip.length;
  let f = lerFim(zip.subarray(Math.max(0, total - cauda)), total);
  if (f.precisa) f = lerFim(zip.subarray(total - f.precisa - 22 - 65535 > 0 ? total - f.precisa - 22 - 65535 : 0), total);
  const { ate, extra } = emendaLicenca(f, 'LICENCA.txt', licenca);
  return Buffer.concat([zip.subarray(0, ate), extra]);
}

function confere(arq, nomes) {
  execFileSync('unzip', ['-tq', arq]);
  assert.equal(execFileSync('unzip', ['-p', arq, 'LICENCA.txt']).toString(), licenca);
  const lista = execFileSync('unzip', ['-Z1', arq]).toString().trim().split('\n');
  assert.deepEqual(lista.sort(), [...nomes, 'LICENCA.txt'].sort());
  const destino = mkdtempSync(join(tmpdir(), 'malha-ditto-'));
  execFileSync('ditto', ['-x', '-k', arq, destino]); // o "Utilitário de Arquivo" do Mac
  assert.equal(readFileSync(join(destino, 'LICENCA.txt'), 'utf8'), licenca);
}

test('crc32 conhecido', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));

test('ZIP do zip (comprimido) ganha a licença e continua íntegro', () => {
  const peca = Buffer.alloc(3_000_000); for (let i = 0; i < peca.length; i++) peca[i] = (i * 7919) % 251;
  writeFileSync(join(pasta, 'peca-a.3mf'), peca); writeFileSync(join(pasta, 'peca-b.3mf'), peca.subarray(0, 900_000));
  execFileSync('zip', ['-q', '-9', 'a.zip', 'peca-a.3mf', 'peca-b.3mf'], { cwd: pasta });
  writeFileSync(join(pasta, 'a2.zip'), monta(readFileSync(join(pasta, 'a.zip'))));
  confere(join(pasta, 'a2.zip'), ['peca-a.3mf', 'peca-b.3mf']);
});

test('ZIP do Python com descritor de dados e cauda curta', () => {
  execFileSync('python3', ['-c', `
import zipfile,io
with open('b.zip','wb') as f:
  z=zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED)
  for i in range(40): z.writestr('pasta/parte-%02d.3mf'%i, ('facet normal 0 0 1 %d\\n'%i)*5000)
  z.close()`], { cwd: pasta });
  writeFileSync(join(pasta, 'b2.zip'), monta(readFileSync(join(pasta, 'b.zip')), 200));
  confere(join(pasta, 'b2.zip'), Array.from({ length: 40 }, (_, i) => `pasta/parte-${String(i).padStart(2, '0')}.3mf`));
});

test('arquivo que não é ZIP dá erro', () => assert.throws(() => lerFim(new Uint8Array(100), 100), /não é um ZIP/));
