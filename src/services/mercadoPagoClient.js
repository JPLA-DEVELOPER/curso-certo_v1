import { HttpError } from '../config/errors.js';

export function createMercadoPago({ token, fetchImpl = fetch }) {
  async function call(path, options = {}) {
    if (!token) throw new HttpError(503, 'payments_unavailable');
    const res = await fetchImpl(`https://api.mercadopago.com${path}`, {
      ...options,
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw Object.assign(new Error(`Mercado Pago HTTP ${res.status}`), { status: 502 });
    return res.json();
  }
  return {
    getPayment: (id) => call(`/v1/payments/${encodeURIComponent(id)}`),
    createPix: ({ orderId, amountCents, email, description, expiresAt, notificationUrl }) => call('/v1/payments', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': orderId },
      body: JSON.stringify({
        transaction_amount: amountCents / 100, description, payment_method_id: 'pix', payer: { email },
        external_reference: orderId, notification_url: notificationUrl,
        date_of_expiration: expiresAt.toISOString().replace('Z', '+00:00'),
      }),
    }),
  };
}
