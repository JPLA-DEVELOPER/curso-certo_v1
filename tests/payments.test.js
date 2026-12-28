import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://u:p@localhost/db', IP_HASH_SECRET: 'x'.repeat(32) });
const { createPaymentService } = await import('../src/services/paymentService.js');
const { createWebhookHandler } = await import('../src/webhooks/mercadopago.js');

const ORDER = '11111111-1111-4111-8111-111111111111';
function setup() {
  const order = { id: ORDER, user_id: 7, status: 'pending', amount_cents: 2990, mp_payment_id: '99' };
  const events = new Map();
  const calls = { grant: 0, revoke: 0, mail: 0 };
  const payment = { id: 99, status: 'approved', external_reference: ORDER, payment_method_id: 'pix', currency_id: 'BRL', transaction_amount: 29.9 };
  const repo = {
    recordEvent: async (id) => { const e = events.get(id) ?? { id, done: false }; events.set(id, e); return e.done ? null : e; },
    eventDone: async (id) => { events.get(id).done = true; },
    eventFailed: async (id, m) => { events.get(id).error = m; },
    lockOrder: async () => order,
    markPaid: async () => { order.status = 'paid'; },
    setStatus: async (_id, s) => { order.status = s; },
    grant: async () => { calls.grant++; },
    revoke: async () => { calls.revoke++; },
  };
  const mp = { fail: false, getPayment: async () => { if (mp.fail) throw new Error('MP fora'); return { ...payment }; } };
  const service = createPaymentService({ repo, mp, tx: (fn) => fn({}), notify: async () => { calls.mail++; } });
  const send = (eventId) => service.handleWebhook({ eventId, paymentId: '99', payload: {} });
  return { order, events, calls, payment, mp, send, service };
}

test('webhook duplicado libera o acesso uma única vez', async () => {
  const s = setup();
  assert.equal(await s.send('a'), 'paid');
  assert.equal(await s.send('a'), 'duplicate');
  assert.equal(await s.send('b'), 'unchanged');
  assert.deepEqual([s.calls.grant, s.calls.mail], [1, 1]);
});
test('pagamento pendente não libera', async () => {
  const s = setup();
  s.payment.status = 'pending';
  assert.equal(await s.send('a'), 'unchanged');
  assert.deepEqual([s.order.status, s.calls.grant], ['pending', 0]);
});
test('fora de ordem: pendente não rebaixa e aprovado não reativa estorno', async () => {
  const s = setup();
  await s.send('aprovado');
  s.payment.status = 'pending';
  await s.send('criado-atrasado');
  assert.equal(s.order.status, 'paid');
  s.payment.status = 'refunded';
  await s.send('estorno');
  s.payment.status = 'approved';
  await s.send('antigo');
  assert.deepEqual([s.order.status, s.calls.grant, s.calls.revoke], ['refunded', 1, 1]);
});
test('falha é registrada e o reenvio reprocessa', async () => {
  const s = setup();
  s.mp.fail = true;
  await assert.rejects(s.send('a'));
  assert.equal(s.events.get('a').error, 'MP fora');
  s.mp.fail = false;
  assert.equal(await s.send('a'), 'paid');
});
test('valor divergente não libera', async () => {
  const s = setup();
  s.payment.transaction_amount = 1;
  await assert.rejects(s.send('a'));
  assert.equal(s.calls.grant, 0);
});
test('assinatura inválida responde 401 sem gravar', async () => {
  const handler = createWebhookHandler({ secret: 's', service: { handleWebhook: () => assert.fail() } });
  const res = { status(c) { this.code = c; return this; }, json() {} };
  await handler({ body: { type: 'payment' }, query: { 'data.id': '99' }, log: { warn() {} }, get: (h) => (h === 'x-signature' ? `ts=1,v1=${'0'.repeat(64)}` : 'r') }, res);
  assert.equal(res.code, 401);
});
