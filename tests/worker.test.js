import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://u:p@localhost/db', IP_HASH_SECRET: 'x'.repeat(32) });
const { createWorker, buildPrompt } = await import('../src/services/generationWorkerService.js');
const { GeminiError } = await import('../src/services/geminiClient.js');
const { contentSchema } = await import('../src/schemas/contentSchema.js');

const item = { kind: 'certo_errado', statement: 'Afirmação de teste.', answer: 'C', comment: 'Comentário de teste.' };
const good = { summary_md: 'r'.repeat(250), questions: Array(5).fill(item), source_note: 'Texto-base de teste.' };
const log = { info() {}, warn() {} };
function fake(over = {}) {
  const calls = { api: 0, fail: [], hold: 0, saved: 0 };
  const repo = { claim: async () => ({ id: 1, topic_id: 1, attempts: 0, cache_key: 'k', source_text: 'base' }), cached: async () => null, cache: async () => {},
    reserveSlot: async () => true, context: async () => ({ exam: 'E', discipline: 'D', topic: 'T' }), save: async () => { calls.saved++; return 'done'; },
    fail: async (...a) => calls.fail.push(a), holdSlots: async () => { calls.hold++; }, release: async () => {}, ...over };
  return { calls, run: (generate) => createWorker({ repo, log, model: 'm', intervalMs: 0, generate: async (p) => { calls.api++; return generate(p); } })(Date.now() + 1000) };
}

test('cache válido conclui sem chamar a API', async () => {
  const f = fake({ cached: async () => good });
  assert.equal(await f.run(), 'done');
  assert.equal(f.calls.api, 0);
});
test('429 reagenda respeitando Retry-After', async () => {
  const f = fake();
  assert.equal(await f.run(() => { throw new GeminiError(429, 'cota', { retryAfterSeconds: 120 }); }), 'quota');
  assert.ok(f.calls.fail[0][2] >= 120_000);
  assert.equal(f.calls.hold, 1);
});
test('JSON fora do formato não é gravado', async () => {
  const f = fake();
  assert.equal(await f.run(() => JSON.stringify({ ...good, extra: 1 })), 'error');
  assert.equal(f.calls.saved, 0);
  assert.equal(contentSchema.safeParse({ ...good, questions: Array(5).fill({ ...item, answer: 'A' }) }).success, false);
});
test('prompt não leva dados de alunos', () => {
  const prompt = buildPrompt({ exam: 'E', discipline: 'D', topic: 'T', email: 'aluno@x.com', cpf: '123' }, 'base');
  assert.doesNotMatch(prompt, /aluno@x\.com|123/);
});

test('fila no PostgreSQL: claim sem repetição e gravação para revisão', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const { pool } = await import('../src/db/pool.js');
  const repo = await import('../src/repositories/generationJobRepository.js');
  const admin = await import('../src/repositories/adminRepository.js');
  const { enqueueTopic } = await import('../src/routes/admin.js');
  await pool.query('DELETE FROM generation_jobs');
  const tag = `w${Date.now()}`;
  const exam = await admin.saveExam({ slug: tag, title: tag, city: 'C', state: 'CE', board: null, exam_date: null, notice_url: null, published: false });
  const ids = [];
  for (const slug of ['a', 'b']) ids.push((await admin.saveTopic({ examId: exam.id, roleId: null, discipline: 'D', slug, title: slug, is_free_sample: false })).id);
  for (const topicId of ids) await enqueueTopic({ topicId, sourceText: 'texto oficial' });
  assert.deepEqual(await enqueueTopic({ topicId: ids[0], sourceText: 'texto oficial' }), { queued: false });
  const [x, y] = await Promise.all([repo.claim(), repo.claim()]);
  assert.notEqual(x.id, y.id);
  assert.equal(await repo.save(x, good), 'done');
  await repo.fail(y, 'cota', 60_000);
  assert.equal(await repo.claim(), null);
  assert.equal((await pool.query('SELECT status, attempts FROM generation_jobs WHERE id = $1', [y.id])).rows[0].status, 'retry');
  const topic = await admin.topic(x.topic_id);
  assert.deepEqual([topic.published, topic.questions.length], [false, 5]);
  await pool.end();
});

test('aula longa usa duas chamadas e junta o texto', async () => {
  let out;
  const f = fake({ cached: async () => undefined, cache: async () => {}, save: async (_j, c) => { out = c; return 'done'; }, claim: async () => ({ id: 1, topic_id: 1, cache_key: 'k', attempts: 0 }) });
  const replies = [{ summary_md: 'a'.repeat(250), pending_sections: ['Fim'] }, { ...good, summary_md: 'b'.repeat(250) }];
  assert.equal(await f.run(async () => JSON.stringify(replies.shift())), 'done');
  assert.equal(f.calls.api, 2);
  assert.ok(out.summary_md.startsWith('a') && out.summary_md.endsWith('b'));
});

test('layout quebrado é reparado uma vez antes de salvar', async () => {
  const { goodLesson, goodQuestions } = await import('./lessonFixture.js');
  let saved;
  const replies = [
    { summary_md: `# Mapa\n\n${'Texto curto sem o restante do layout obrigatório da aula gerada. '.repeat(5)}`, questions: goodQuestions.map(({ num, ...q }) => q), source_note: 'Fonte de teste.' },
    { summary_md: goodLesson },
  ];
  const repo = {
    claim: async () => ({ id: 1, topic_id: 1, attempts: 0, cache_key: 'layout-k', source_text: 'base' }),
    cached: async () => null, cache: async () => {}, reserveSlot: async () => true,
    context: async () => ({ exam: 'E', discipline: 'D', topic: 'T' }),
    save: async (_job, content) => { saved = content; return 'done'; },
    fail: async () => {}, holdSlots: async () => {}, release: async () => {},
  };
  const run = createWorker({
    repo, log, model: 'm', intervalMs: 0, layout: true,
    generate: async () => JSON.stringify(replies.shift()),
  });
  assert.equal(await run(Date.now() + 1000), 'done');
  assert.equal(saved.summary_md, goodLesson);
});
