import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerNumeros, lerNome, chaveNome } from '../src/regras.mjs';

test('aceita só 6 dezenas diferentes de 1 a 60', () => {
  assert.deepEqual(lerNumeros([60, 1, 9, 10, 33, 2]), [1, 2, 9, 10, 33, 60]);
  for (const ruim of [null, '123456', [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6, 7], [1, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 61], [1.5, 2, 3, 4, 5, 6], ['1', 2, 3, 4, 5, 6]])
    assert.equal(lerNumeros(ruim), null);
});
test('nome sem espaço sobrando, e acento ou maiúscula não criam outra pessoa', () => {
  assert.equal(lerNome('  José   Silva '), 'José Silva');
  assert.equal(lerNome(null), '');
  for (const n of ['JOSE silva', 'José Silva.', 'José-Silva', 'JoséSilva', 'José Silva 😀', 'José S\u200bilva']) assert.equal(chaveNome(n), chaveNome('José Silva'));
  assert.notEqual(chaveNome('José Silva'), chaveNome('José Souza'));
  assert.equal(chaveNome('😀 .'), '');
});
test('prazo do schema é 31/12/2026 às 12h de Brasília', () => assert.equal(Date.parse('2026-12-31T12:00-03:00'), 1798729200000));
