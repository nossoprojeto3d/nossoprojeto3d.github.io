import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerValor, mostraValor, ordena, regiaoDe, janelaEvento, linkSeguro } from '../src/regras.mjs';

test('lê tempo e carga', () => {
  assert.equal(lerValor('tempo', '7:42'), 462);
  assert.equal(lerValor('tempo', '1:02:10'), 3730);
  assert.equal(lerValor('tempo', '7:75'), null);
  assert.equal(lerValor('tempo', 'abc'), null);
  assert.equal(lerValor('carga', '102,5'), 102.5);
  assert.equal(lerValor('carga', '-3'), null);
  assert.equal(mostraValor('tempo', 462), '7:42');
  assert.equal(mostraValor('tempo', 3730), '1:02:10');
  assert.equal(mostraValor('carga', 102.5), '102,5 kg');
});

test('ordena tempo crescente e carga decrescente', () => {
  const l = [{ valor: 500, criado: 1 }, { valor: 400, criado: 2 }, { valor: 400, criado: 1 }];
  assert.deepEqual(ordena('tempo', l).lista.map((r) => [r.valor, r.criado]), [[400, 1], [400, 2], [500, 1]]);
  assert.deepEqual(ordena('carga', l).lista.map((r) => r.valor), [500, 400, 400]);
});

test('top 10 sem vídeo depois de 48 h sai do ranking geral, não do box', () => {
  const agora = 10 * 86400e3, velho = agora - 49 * 3600e3, novo = agora - 3600e3;
  const l = [{ id: 'a', valor: 100, criado: velho }, { id: 'b', valor: 200, criado: novo }, { id: 'c', valor: 300, criado: velho, video: 'https://x.y/v' }];
  const g = ordena('tempo', l, { exigeVideo: true, agora });
  assert.deepEqual(g.lista.map((r) => r.id), ['b', 'c']);
  assert.deepEqual(g.fora.map((r) => r.id), ['a']);
  assert.equal(g.lista[0].falta_video, true);
  assert.equal(ordena('tempo', l, { agora }).lista.length, 3);
});

test('região, janela do banner e link', () => {
  assert.equal(regiaoDe('GO'), 'Centro-Oeste');
  assert.equal(regiaoDe('XX'), null);
  assert.deepEqual(janelaEvento(2, '2027-03-01', '2027-01-01'), { inicio: '2027-01-01', fim: '2027-01-15' });
  assert.deepEqual(janelaEvento(4, '2027-01-10', '2027-01-01'), { inicio: '2027-01-01', fim: '2027-01-10' });
  assert.equal(linkSeguro('javascript:alert(1)'), '');
  assert.equal(linkSeguro('https://sympla.com.br/e'), 'https://sympla.com.br/e');
});
