/* Testes da Agenda (espelho/agenda.mjs): node --test "test/*.test.mjs" */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../espelho/agenda.mjs';

/* 7/12/2026 é segunda; horários em Brasília (UTC-3) */
const em = (dia, hhmm) => Date.parse(`2026-12-${String(dia).padStart(2, '0')}T${hhmm}:00-03:00`);
const G = ['120363-1@g.us'];
const bomDia = { id: 'r1', nome: 'Bom dia', tipo: 'mensagem', texto: '{saudacao}! Hoje é {dia_semana}', dias: [1, 2, 3, 4, 5, 6], hora: '08:00', destinos: G };
const enquete = { id: 'r2', nome: 'Enquete', tipo: 'enquete', texto: 'O que vocês querem ver mais?', opcoes: ['Casa', 'Tecnologia', 'Beleza'], dias: [2], hora: '12:00', destinos: G };

test('valida rotina: hora, dias, destino, texto e opções da enquete', () => {
  assert.equal(A.valida(bomDia), '');
  assert.equal(A.valida(enquete), '');
  assert.equal(A.valida({ ...bomDia, hora: '25:00' }), 'hora inválida');
  assert.equal(A.valida({ ...bomDia, dias: [] }), 'sem dia da semana');
  assert.equal(A.valida({ ...bomDia, destinos: ['5562999@s.whatsapp.net'] }), 'sem grupo de destino');
  assert.equal(A.valida({ ...bomDia, texto: '  ' }), 'mensagem vazia');
  assert.equal(A.valida({ ...enquete, opcoes: ['Só uma'] }), 'enquete precisa de 2 a 12 opções');
  assert.equal(A.valida({ ...enquete, opcoes: ['A', 'A'] }), 'enquete com opção repetida');
  assert.equal(A.valida({ ...enquete, texto: '' }), 'enquete sem pergunta');
});

test('sai no dia e na hora, uma vez por dia', () => {
  assert.deepEqual(A.vencidas([bomDia], em(7, '07:59')), []);
  assert.deepEqual(A.vencidas([bomDia], em(7, '08:00')).map(r => r.id), ['r1']);
  assert.deepEqual(A.vencidas([bomDia], em(7, '08:20')).map(r => r.id), ['r1'], 'robô atrasado até 30 min ainda manda');
  assert.deepEqual(A.vencidas([bomDia], em(7, '08:31')), [], 'passou de 30 min: pula o dia');
  assert.deepEqual(A.vencidas([bomDia], em(7, '08:05'), { r1: '2026-12-07' }), [], 'já saiu hoje');
  assert.deepEqual(A.vencidas([bomDia], em(8, '08:05'), { r1: '2026-12-07' }).map(r => r.id), ['r1'], 'saiu ontem: sai de novo');
  assert.deepEqual(A.vencidas([bomDia], em(6, '08:05')), [], 'domingo não está nos dias');
  assert.deepEqual(A.vencidas([{ ...bomDia, ativa: false }], em(7, '08:05')), []);
  assert.deepEqual(A.vencidas([{ ...bomDia, destinos: [] }], em(7, '08:05')), [], 'rotina incompleta não sai');
});

test('próxima saída', () => {
  assert.equal(A.proxima(bomDia, em(7, '07:00')), em(7, '08:00'));
  assert.equal(A.proxima(bomDia, em(7, '09:00')), em(8, '08:00'));
  assert.equal(A.proxima(bomDia, em(12, '09:00')), em(14, '08:00'), 'sábado depois da hora pula o domingo');
  assert.equal(A.proxima(enquete, em(8, '12:00')), em(15, '12:00'), 'terça na hora exata já é a da semana que vem');
  assert.equal(A.proxima({ ...bomDia, ativa: false }, em(7, '07:00')), null);
});

test('campos do texto e linha de cupom some quando não tem cupom', () => {
  assert.equal(A.preenche('{saudacao}! Hoje é {dia_semana}, {data}', em(7, '08:00')), 'Bom dia! Hoje é segunda-feira, 07/12');
  assert.equal(A.preenche('{saudacao}', em(7, '14:00')), 'Boa tarde');
  assert.equal(A.preenche('{saudacao} às {hora}', em(7, '21:05')), 'Boa noite às 21:05');
  const t = 'Bom dia!\n{cupons}\nAproveitem';
  assert.equal(A.preenche(t, em(7, '08:00')), 'Bom dia!\nAproveitem');
  assert.equal(A.preenche(t, em(7, '08:00'), { cupons: ['MELI10', 'FRETE'] }), 'Bom dia!\n🎟️ MELI10\n🎟️ FRETE\nAproveitem');
  assert.equal(A.preenche('Use {outro}', em(7, '08:00')), 'Use {outro}', 'campo que não existe fica como está');
});
