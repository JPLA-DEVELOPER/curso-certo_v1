// Banco real e Mercado Pago simulado. Use um banco DESCARTÁVEL já migrado: TEST_DATABASE_URL=...
import test from 'node:test';
import assert from 'node:assert/strict';
const url = process.env.TEST_DATABASE_URL;

test('checkout, webhook e liberação no PostgreSQL', { skip: !url }, async () => {
  Object.assign(process.env, { DATABASE_URL: url, IP_HASH_SECRET: 'x'.repeat(32) });
  const { pool } = await import('../src/db/pool.js');
  const { createPaymentService } = await import('../src/services/paymentService.js');
  const tag = `t${Date.now()}`;
  const { rows: [exam] } = await pool.query('INSERT INTO exams (slug,title,city,state,published) VALUES ($1,$1,$1,$2,true) RETURNING id', [tag, 'CE']);
  const { rows: [role] } = await pool.query("INSERT INTO roles (exam_id,slug,title,price_cents,valid_until) VALUES ($1,'a','A',2990, now() + interval '30 days') RETURNING id", [exam.id]);
  let payment;
  const mp = {
    createPix: async (o) => {
      payment = { id: Date.now(), status: 'pending', external_reference: o.orderId, payment_method_id: 'pix', currency_id: 'BRL', transaction_amount: o.amountCents / 100 };
      return { id: payment.id, point_of_interaction: { transaction_data: { qr_code: 'pix', qr_code_base64: 'eA==' } } };
    },
    getPayment: async () => payment,
  };
  const { createAuthService } = await import('../src/services/authService.js');
  const inbox = [];
  const auth = createAuthService({ publicUrl: 'https://x.test', mail: async (m) => inbox.push(m) });
  const service = createPaymentService({ mp, notify: auth.sendPurchaseLink });
  const input = { email: `${tag}@x.com`, roleId: role.id, claim: 'c'.repeat(40) };
  const first = await service.checkout(input);
  assert.equal((await service.checkout(input)).orderId, first.orderId);
  payment.status = 'approved';
  const event = { eventId: tag, paymentId: String(payment.id), payload: {} };
  assert.equal(await service.handleWebhook(event), 'paid');
  assert.equal(await service.handleWebhook(event), 'duplicate');
  const { rows } = await pool.query('SELECT e.active, e.source, e.expires_at = r.valid_until AS same FROM entitlements e JOIN roles r ON r.id = e.role_id WHERE e.order_id = $1', [first.orderId]);
  assert.deepEqual(rows, [{ active: true, source: 'mercadopago_pix', same: true }]);
  assert.deepEqual(await service.status({ orderId: first.orderId, claim: input.claim }), { status: 'paid' });
  const link = inbox[0].text.match(/#\/link\/([\w-]+)/)[1];
  const session = await auth.consumeLink(link);
  await assert.rejects(auth.consumeLink(link), { status: 400 }); // uso único
  await auth.setPassword(session, 'minha-senha-1');
  const byPassword = await auth.login({ email: input.email, password: 'minha-senha-1' });
  await assert.rejects(auth.setPassword(byPassword, 'outra-senha-2'), { status: 403 });
  await assert.rejects(service.checkout(input), { status: 409 });
  payment.status = 'refunded';
  await service.handleWebhook({ ...event, eventId: `${tag}-r` });
  assert.equal((await pool.query('SELECT active FROM entitlements WHERE order_id = $1', [first.orderId])).rows[0].active, false);
  await pool.end();
});
