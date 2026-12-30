import assert from 'node:assert/strict';
import test from 'node:test';
import { aiFetch, nextReset } from '../src/services/aiRouter.js';

test('passa ao próximo modelo e não volta ao que está em espera', async () => {
  delete process.env.DATABASE_URL;
  const used = [];
  globalThis.fetch = async (url) => {
    const model = url.match(/models\/([^:]+)/)[1];
    used.push(model);
    return model === 'm1' ? new Response(JSON.stringify({ error: { details: [{ violations: [{ quotaId: 'RequestsPerDay' }] }] } }), { status: 429 }) : new Response('{}');
  };
  const call = () => aiFetch('https://x/models/m1:generateContent', { headers: { 'x-goog-api-key': 'k' }, body: '{}' });
  assert.equal((await call()).status, 200);
  await call();
  assert.deepEqual(used, ['m1', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
});

test('cota diária renova à meia-noite do Pacífico', () => {
  assert.equal(new Date(nextReset(new Date('2026-12-30T20:00:00Z'))).toISOString(), '2026-12-31T08:01:00.000Z');
});

test('sobrecarga sem reserva permite tentar de novo', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response('{}', { status: calls === 1 ? 503 : 200 }); };
  const call = () => aiFetch('https://x/models/busca:generateContent', { headers: { 'x-goog-api-key': 'k' }, body: '{"tools":[{"google_search":{}}]}' });
  assert.equal((await call()).status, 503);
  assert.equal((await call()).status, 200);
});
