import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://u:p@localhost/db', IP_HASH_SECRET: 'x'.repeat(32) });
const { createTopicReader } = await import('../src/services/catalogService.js');
const { createProgressService, percent } = await import('../src/services/progressService.js');
const { hashPassword, checkPassword } = await import('../src/services/authService.js');

test('tópico sem direito de acesso é bloqueado e não carrega questões', async () => {
  const read = createTopicReader({ topicFor: async () => ({ allowed: false }), questionsOf: () => assert.fail() });
  await assert.rejects(read(1, 1), { status: 403 });
});
test('resposta em tópico bloqueado não grava nada', async () => {
  const service = createProgressService({ tx: (fn) => fn({}), catalog: { topicFor: async () => ({ allowed: false }) }, repo: { question: async () => ({ topic_id: 1 }), insertAttempt: () => assert.fail() } });
  await assert.rejects(service.answer(1, { questionId: 1 }), { status: 403 });
});
test('só remove do caderno depois de acertar', async () => {
  const service = createProgressService({ repo: { state: async () => ({ in_error_book: true, last_correct: false }), removeFromBook: () => assert.fail() } });
  await assert.rejects(service.remove(1, 1), { status: 409 });
});
test('percentual e senha', async () => {
  assert.deepEqual([percent(1, 3), percent(0, 0)], [33, 0]);
  const hash = await hashPassword('segredo123');
  assert.equal(await checkPassword('segredo123', hash), true);
  assert.equal(await checkPassword('outra', hash), false);
});
