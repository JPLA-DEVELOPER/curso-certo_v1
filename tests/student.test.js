import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ??= 'postgresql://u:p@localhost/db';
const { summarize } = await import('../src/controllers/studentController.js');
const { buildTree } = await import('../src/services/catalogService.js');

const lesson = (id, discipline, extra) => ({ id, discipline, title: `A${id}`, status: 'pendente', questions: 2, answered: 0, correct: 0, errors: 0, due: 0, published_at: null, ...extra });

test('resumo do curso: progresso, acertos e numeração por disciplina', () => {
  const { stats, disciplines } = summarize([
    lesson(7, 'Informática', { status: 'concluido', answered: 2, correct: 1, errors: 1 }),
    lesson(3, 'Português'), lesson(9, 'Português', { due: 1 })]);
  assert.deepEqual(stats, { lessons: 3, done: 1, percent: 33, questions: 6, answered: 2, correct: 1, accuracy: 50, errors: 1, due: 1 });
  assert.deepEqual(disciplines.map((d) => d.lessons.map((l) => l.num)), [[1], [1, 2]]);
});
test('página do concurso numera as aulas visíveis de cada cargo sem pular', () => {
  const t = (id, role_id) => ({ id, role_id, discipline: 'D', title: 't' });
  const { roles } = buildTree({ exam: { id: 1 }, roles: [{ id: 1 }], topics: [t(1, 2), t(2, null), t(3, 1)] });
  assert.deepEqual(roles[0].disciplines[0].topics.map((x) => [x.id, x.num]), [[2, 1], [3, 2]]);
});
