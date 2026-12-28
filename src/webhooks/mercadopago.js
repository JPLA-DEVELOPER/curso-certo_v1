import { env } from '../config/env.js';
import { verifySignature } from './mercadopagoSignature.js';

export function createWebhookHandler({ service, secret = env.MP_WEBHOOK_SECRET }) {
  return async (req, res) => {
    const body = req.body ?? {};
    const type = body.type ?? req.query.type ?? req.query.topic;
    const paymentId = String(req.query['data.id'] ?? body.data?.id ?? req.query.id ?? '');
    if (type !== 'payment' || !/^\d{1,30}$/.test(paymentId)) return res.json({ result: 'ignored' });

    const signature = req.get('x-signature');
    if (signature && secret && !verifySignature({ signature, secret, requestId: req.get('x-request-id'), dataId: paymentId })) {
      req.log.warn({ paymentId }, 'assinatura inválida');
      return res.status(401).json({ error: 'invalid_signature' });
    }
    // separa o namespace sem assinatura, para terceiros não "queimarem" ids legítimos
    const eventId = `${signature && secret ? 'signed' : 'unsigned'}:${paymentId}:${body.id ?? req.get('x-request-id') ?? body.action ?? 'ipn-' + Date.now()}`.slice(0, 200);
    try {
      const result = await service.handleWebhook({ eventId, paymentId, payload: { type, action: body.action ?? null, id: body.id ?? null, data: { id: paymentId } } });
      req.log.info({ paymentId, result }, 'webhook processado');
      res.json({ result });
    } catch (err) {
      req.log.error({ err, paymentId }, 'falha no webhook');
      res.status(503).json({ error: 'retry_later' }); // sem 200: o Mercado Pago reenvia
    }
  };
}
