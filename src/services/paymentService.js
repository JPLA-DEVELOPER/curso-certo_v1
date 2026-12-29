import { createHash } from 'node:crypto';
import { HttpError } from '../config/errors.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { withTransaction } from '../db/pool.js';
import * as paymentRepo from '../repositories/paymentRepository.js';
import { createMercadoPago } from './mercadoPagoClient.js';
import { accounts } from './authService.js';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const view = (o) => ({ orderId: o.id, amount_cents: o.amount_cents, qr_code: o.pix_qr_code, qr_code_base64: o.pix_qr_base64, expires_at: o.expires_at });

export function createPaymentService({
  repo = paymentRepo, tx = withTransaction, publicUrl = env.PUBLIC_URL,
  mp = createMercadoPago({ token: env.MP_ACCESS_TOKEN }),
  notify = (userId) => accounts.sendPurchaseLink(userId),
} = {}) {
  // O status vem sempre da API do MP, nunca do corpo do webhook
  async function sync(paymentId) {
    const payment = await mp.getPayment(paymentId);
    if (!payment || !UUID.test(payment.external_reference ?? '')) return 'ignored';
    let buyer;
    const result = await tx(async (db) => {
      const order = await repo.lockOrder(payment.external_reference, db);
      if (!order) return 'ignored';
      const id = String(payment.id);
      if (order.mp_payment_id && order.mp_payment_id !== id) {
        if (payment.status === 'approved') logger.warn({ orderId: order.id, paymentId: id }, 'pagamento em duplicidade: estornar no Mercado Pago');
        return 'ignored';
      }
      if (payment.status === 'approved') {
        if (payment.currency_id !== 'BRL' || Math.round(payment.transaction_amount * 100) !== order.amount_cents) {
          throw new Error('pagamento divergente do pedido');
        }
        if (['paid', 'refunded'].includes(order.status)) return 'unchanged';
        await repo.markPaid(order.id, id, db);
        await repo.grant(order, db);
        buyer = order.user_id;
        return 'paid';
      }
      if (['refunded', 'charged_back'].includes(payment.status)) {
        await repo.setStatus(order.id, 'refunded', db);
        await repo.revoke(order, db);
        return 'refunded';
      }
      if (['cancelled', 'rejected'].includes(payment.status) && order.status === 'pending' && order.mp_payment_id) {
        await repo.setStatus(order.id, 'cancelled', db);
        return 'cancelled';
      }
      return 'unchanged'; // pending / in_process não rebaixam um pedido pago
    });
    // depois do COMMIT; se o envio falhar, o comprador pede um novo link pelo mesmo e-mail
    if (buyer) await notify(buyer).catch((err) => logger.error({ err, userId: buyer }, 'falha ao enviar link da compra'));
    return result;
  }

  return {
    sync,
    async checkout({ email, roleId, claim, hosted = false }) {
      const claimHash = sha(claim);
      let role;
      const { order, reused } = await tx(async (db) => {
        role = await repo.sellableRole(roleId, db);
        if (!role) throw new HttpError(404, 'not_found');
        const user = await repo.upsertUser(email, db);
        if (await repo.owns(user.id, roleId, db)) throw new HttpError(409, 'already_owned');
        const pending = await repo.pendingOrder(user.id, roleId, db);
        if (pending) {
          // só o mesmo navegador reaproveita a cobrança
          if (!hosted && pending.claim_hash === claimHash && pending.pix_qr_code && new Date(pending.expires_at) > new Date()) return { order: pending, reused: true };
          await repo.setStatus(pending.id, 'cancelled', db);
        }
        const expiresAt = new Date(Date.now() + (hosted ? 3 * 24 * 60 : 30) * 60_000);
        return { order: await repo.createOrder({ userId: user.id, roleId, amountCents: role.price_cents, claimHash, expiresAt }, db) };
      }).catch((err) => { throw err.code === '23505' ? new HttpError(409, 'checkout_in_progress') : err; });
      if (reused) return view(order);
      try { // chamada externa fora da transação
        if (hosted) {
          const pref = await mp.createPreference({
            orderId: order.id, amountCents: order.amount_cents, email, description: `Curso Certo - ${role.exam} - ${role.title}`.slice(0, 200),
            notificationUrl: publicUrl && new URL('/webhooks/mercadopago', publicUrl).href, backUrl: publicUrl && `${publicUrl}/?retorno=pedido`,
          });
          return { orderId: order.id, url: pref.init_point };
        }
        const payment = await mp.createPix({
          orderId: order.id, amountCents: order.amount_cents, email, expiresAt: new Date(order.expires_at),
          description: `Curso Certo - ${role.exam} - ${role.title}`.slice(0, 200),
          notificationUrl: publicUrl && new URL('/webhooks/mercadopago', publicUrl).href,
        });
        const qr = payment.point_of_interaction.transaction_data;
        await repo.attachPix(order.id, { paymentId: String(payment.id), qrCode: qr.qr_code, qrBase64: qr.qr_code_base64 });
        return view({ ...order, pix_qr_code: qr.qr_code, pix_qr_base64: qr.qr_code_base64 });
      } catch (err) {
        await repo.setStatus(order.id, 'cancelled');
        throw err;
      }
    },
    async handleWebhook({ eventId, paymentId, payload }) {
      const event = await repo.recordEvent(eventId, payload);
      if (!event) return 'duplicate';
      try {
        const result = await sync(paymentId);
        await repo.eventDone(event.id);
        return result;
      } catch (err) {
        await repo.eventFailed(event.id, err.message);
        throw err;
      }
    },
    // consulta do comprador; também reconcilia caso o webhook se perca
    async status({ orderId, claim }) {
      let order = await repo.findOrder(orderId);
      if (!order || order.claim_hash !== sha(claim)) throw new HttpError(404, 'not_found');
      if (order.status === 'pending' && order.mp_payment_id) {
        await sync(order.mp_payment_id).catch((err) => logger.warn({ err }, 'reconciliação adiada'));
        order = await repo.findOrder(orderId);
      }
      return { status: order.status };
    },
  };
}
export const payments = createPaymentService();
