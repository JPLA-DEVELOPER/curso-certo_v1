import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySignature } from '../src/webhooks/mercadopagoSignature.js';
import { rateLimit } from '../src/middlewares/rateLimit.js';
import { validate } from '../src/middlewares/validate.js';
import { listExams } from '../src/schemas/examSchemas.js';
import { backoffMs } from '../src/workers/backoff.js';
import { cacheKey } from '../src/services/generationService.js';

const fakeRes = () => ({ code: 200, headers: {}, set(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });

test('assinatura do Mercado Pago', () => {
  const v1 = createHmac('sha256', 's').update('id:abc;request-id:r1;ts:10;').digest('hex');
  const base = { signature: `ts=10,v1=${v1}`, requestId: 'r1', dataId: 'ABC', secret: 's' };
  assert.equal(verifySignature(base), true);
  assert.equal(verifySignature({ ...base, dataId: 'outro' }), false);
  assert.equal(verifySignature({ ...base, signature: 'ts=10,v1=zz' }), false);
});

test('rate limit bloqueia acima do limite e informa Retry-After', async () => {
  let hits = 0;
  const mw = rateLimit({ name: 't', limit: 1, windowSeconds: 60, secret: 's', now: () => 30_000, store: async () => ({ hits: ++hits, windowStart: new Date(0) }) });
  let passed = 0;
  await mw({ ip: '1' }, fakeRes(), () => passed++);
  const res = fakeRes();
  await mw({ ip: '1' }, res, () => passed++);
  assert.deepEqual([passed, res.code, res.headers['Retry-After']], [1, 429, '30']);
});

test('validação rejeita campo desconhecido e normaliza a UF', () => {
  const bad = fakeRes();
  validate(listExams)({ query: { x: '1' } }, bad, () => assert.fail());
  assert.equal(bad.code, 400);
  const req = { query: { state: 'ce' } };
  validate(listExams)(req, fakeRes(), () => {});
  assert.deepEqual(req.valid.query, { state: 'CE', page: 1, limit: 20 });
});

test('backoff cresce, tem teto e respeita Retry-After', () => {
  const random = () => 1;
  assert.equal(backoffMs(1, { random }), 30_000);
  assert.equal(backoffMs(3, { random }), 120_000);
  assert.equal(backoffMs(30, { random }), 3_600_000);
  assert.equal(backoffMs(1, { random, retryAfterSeconds: 90 }), 90_000);
});

test('cache por hash é estável e recusa dados pessoais', () => {
  const job = { examId: 1, roleId: null, topicSlug: 'crase', promptVersion: 'v1', sourceHash: 'a'.repeat(64) };
  assert.equal(cacheKey(job), cacheKey({ ...job }));
  assert.throws(() => cacheKey({ ...job, email: 'a@b.com' }));
});
