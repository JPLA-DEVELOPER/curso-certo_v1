import { pool } from '../db/pool.js';
const one = async (db, sql, params) => (await db.query(sql, params)).rows[0] ?? null;

export const sellableRole = (roleId, db = pool) => one(db,
  `SELECT r.id, r.title, r.price_cents, e.title AS exam FROM roles r JOIN exams e ON e.id = r.exam_id
   WHERE r.id = $1 AND e.published AND r.published AND (r.valid_until IS NULL OR r.valid_until > now())`, [roleId]);
export const upsertUser = (email, db) => one(db,
  'INSERT INTO users (email) VALUES ($1) ON CONFLICT ((lower(email))) DO UPDATE SET email = users.email RETURNING id', [email]);
export const owns = (userId, roleId, db) => one(db,
  'SELECT 1 FROM entitlements WHERE user_id = $1 AND role_id = $2 AND active AND (expires_at IS NULL OR expires_at > now())', [userId, roleId]);
export const pendingOrder = (userId, roleId, db) => one(db,
  "SELECT * FROM orders WHERE user_id = $1 AND role_id = $2 AND status = 'pending' FOR UPDATE", [userId, roleId]);
export const createOrder = (o, db) => one(db,
  'INSERT INTO orders (user_id, role_id, amount_cents, claim_hash, expires_at) VALUES ($1, $2, $3, $4, $5) RETURNING *',
  [o.userId, o.roleId, o.amountCents, o.claimHash, o.expiresAt]);
export const setStatus = (id, status, db = pool) => db.query('UPDATE orders SET status = $2 WHERE id = $1', [id, status]);
export const attachPix = (id, { paymentId, qrCode, qrBase64 }, db = pool) => db.query(
  'UPDATE orders SET mp_payment_id = COALESCE(mp_payment_id, $2), pix_qr_code = $3, pix_qr_base64 = $4 WHERE id = $1', [id, paymentId, qrCode, qrBase64]);
export const findOrder = (id, db = pool) => one(db, 'SELECT * FROM orders WHERE id = $1', [id]);
export const lockOrder = (id, db) => one(db, 'SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
export const markPaid = (id, paymentId, db) => db.query(
  "UPDATE orders SET status = 'paid', paid_at = NOW(), mp_payment_id = $2 WHERE id = $1", [id, paymentId]);
export const grant = (order, db) => db.query(
  `INSERT INTO entitlements (user_id, role_id, order_id, source, active, expires_at)
   SELECT $1, r.id, $3, 'mercadopago_pix', true, r.valid_until FROM roles r WHERE r.id = $2
   ON CONFLICT (user_id, role_id) DO UPDATE SET order_id = EXCLUDED.order_id, source = EXCLUDED.source,
     active = true, revoked_at = NULL, starts_at = now(), expires_at = EXCLUDED.expires_at`,
  [order.user_id, order.role_id, order.id]);
export async function revoke(order, db) {
  // se houver outra compra paga do mesmo cargo, o acesso continua apoiado nela
  await db.query(
    `UPDATE entitlements SET order_id = o.id FROM orders o
     WHERE entitlements.order_id = $1 AND o.user_id = entitlements.user_id AND o.role_id = entitlements.role_id AND o.status = 'paid' AND o.id <> $1`, [order.id]);
  await db.query('UPDATE entitlements SET active = false, revoked_at = now() WHERE order_id = $1', [order.id]);
}

// Devolve null se o evento já foi processado; evento com falha anterior é reprocessado
export const recordEvent = (eventId, payload, db = pool) => one(db,
  `INSERT INTO webhook_events (provider, event_id, payload) VALUES ('mercadopago', $1, $2)
   ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`, [eventId, payload])
  .then((row) => row ?? one(db, "SELECT id FROM webhook_events WHERE provider = 'mercadopago' AND event_id = $1 AND processed_at IS NULL", [eventId]));
export const eventDone = (id, db = pool) => db.query('UPDATE webhook_events SET processed_at = now(), error_message = NULL WHERE id = $1', [id]);
export const eventFailed = (id, message, db = pool) => db.query('UPDATE webhook_events SET error_message = left($2, 500) WHERE id = $1', [id, message]);
