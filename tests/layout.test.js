import test from 'node:test';
import assert from 'node:assert/strict';
import { requireLayout, validateLessonLayout } from '../src/services/layout.js';
import { goodLesson, goodQuestions } from './lessonFixture.js';

test('aula modelo passa no validador de layout', () => {
  const quality = validateLessonLayout(goodLesson, { questions: goodQuestions });
  assert.equal(quality.severe, 0, JSON.stringify(quality.issues, null, 2));
  assert.ok(quality.score >= 80, `nota ${quality.score}`);
  assert.equal(quality.ready, true);
  assert.equal(quality.coverage.length, 2);
  assert.doesNotThrow(() => requireLayout(goodLesson, { questions: goodQuestions }));
});

test('validador aponta etapa, bloco e pergunta quebrados', () => {
  const broken = `> [!objetivos]
> - Coisas importantes

# Mapa

> [!inventado] Bloco errado
> texto

> [!aquecimento] Pergunta?
> - [x] Uma
> - [x] Outra

# Entenda

Texto solto sem seção.
`;
  const quality = validateLessonLayout(broken, { questions: goodQuestions });
  const codes = new Set(quality.issues.map((issue) => issue.code));
  assert.ok(quality.severe >= 5);
  assert.equal(quality.ready, false);
  for (const code of ['missing_stage', 'unknown_block', 'question_answer', 'missing_sections']) {
    assert.ok(codes.has(code), `faltou ${code}`);
  }
  assert.throws(() => requireLayout(broken), /aula fora do layout/);
});

test('cobertura liga plano, seção e questão', () => {
  const quality = validateLessonLayout(goodLesson, {
    questions: goodQuestions,
    planSections: ['Concordância verbal básica | Explicar concordância verbal', 'Tema ausente xyz | Explicar tema ausente xyz'],
  });
  assert.equal(quality.coverage[0].status, 'coberto');
  assert.equal(quality.coverage[1].status, 'ausente');
  assert.ok(quality.issues.some((issue) => issue.code === 'coverage_missing'));
});
