import { email } from '../services/emailTemplate.js';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { HttpError } from '../config/errors.js';
import { withTransaction } from '../db/pool.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as repo from '../repositories/refundRepository.js';
import * as payments from '../repositories/paymentRepository.js';
import { createMailer } from '../services/emailClient.js';

const text = z.string().trim().max(1000).default('');
const request = { body: z.object({ orderId: z.string().uuid(), reason: text, details: text, improvement: text }) };
const mail = createMailer({ apiKey: env.EMAIL_API_KEY, from: env.EMAIL_FROM, production: env.NODE_ENV === 'production' });

export const refunds = Router();
refunds.use(auth());
refunds.get('/', async (req, res) => res.set('Cache-Control', 'private, no-store').json({ orders: await repo.mine(req.userId) }));
refunds.post('/', validate(request), async (req, res) => {
  const { orderId, ...answers } = req.valid.body;
  const made = await repo.create(req.userId, orderId, answers);
  if (!made) throw new HttpError(409, 'refund_unavailable');
  // confirmação imediata ao consumidor (Decreto 7.962/2013, art. 5º, § 4º)
  const order = (await repo.mine(req.userId)).find((o) => o.order_id === orderId);
  await mail({ to: order.email, subject: `Recebemos seu pedido de reembolso nº ${made.id}`, ...email({ base: env.PUBLIC_URL, title: 'Pedido de reembolso recebido', lines: [`Registramos seu pedido de reembolso do curso ${order.exam} - ${order.role}.`, `Protocolo: ${made.id}`] }) })
    .catch((err) => req.log.error({ err }, 'confirmação de reembolso não enviada'));
  res.status(201).json({ protocol: made.id });
});

// montado dentro do router do admin, que já exige administrador
export const adminRefunds = Router();
adminRefunds.get('/', async (_req, res) => res.set('Cache-Control', 'no-store').json({ requests: await repo.all() }));
adminRefunds.post('/:id/done', validate({ params: z.object({ id: z.coerce.number().int().positive() }) }), async (req, res) => {
  await withTransaction(async (tx) => {
    const done = await repo.resolve(req.valid.params.id, tx);
    if (!done) throw new HttpError(409, 'not_allowed');
    const order = await payments.lockOrder(done.order_id, tx);
    await payments.setStatus(order.id, 'refunded', tx);
    await payments.revoke(order, tx); // encerra o acesso ao curso
  });
  res.json({ ok: true });
});
