import test from 'node:test';
import assert from 'node:assert/strict';
import { contentSchema } from '../src/schemas/contentSchema.js';

const lesson = (q) => ({ summary_md: 'x'.repeat(200), source_note: 'fonte de teste', questions: Array.from({ length: 10 }, () => q) });
const trueFalse = (answer) => ({ kind: 'certo_errado', statement: 'Enunciado de teste.', options: null, answer, comment: 'Explicação de teste.' });

test('gabarito escrito por extenso vira letra', () => {
  for (const [given, expected] of [['Certo', 'C'], ['Errado', 'E'], [' errado. ', 'E'], ['c', 'C'], ['E', 'E']]) {
    assert.equal(contentSchema.parse(lesson(trueFalse(given))).questions[0].answer, expected);
  }
});
test('gabarito sem sentido continua recusado', () => {
  assert.equal(contentSchema.safeParse(lesson(trueFalse('talvez'))).success, false);
  const multiple = { ...trueFalse('Certo'), kind: 'multipla_escolha', options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: 'opção' })) };
  assert.equal(contentSchema.safeParse(lesson(multiple)).success, false);
});
