import { pool } from '../db/pool.js';

// CDC art. 49: 7 dias corridos, sem contar o dia da compra (vale até o fim do 7º dia, horário de Brasília)
const DEADLINE = "(((o.paid_at AT TIME ZONE 'America/Sao_Paulo')::date + 8)::timestamp AT TIME ZONE 'America/Sao_Paulo')";
const SELECT = `SELECT o.id AS order_id, o.status, o.amount_cents, o.paid_at, o.mp_payment_id, r.title AS role, e.title AS exam, u.email, u.name,
  ${DEADLINE} - interval '1 second' AS deadline, now() < ${DEADLINE} AS in_time,
  f.id, f.reason, f.details, f.improvement, f.created_at, f.resolved_at
  FROM orders o JOIN users u ON u.id = o.user_id JOIN roles r ON r.id = o.role_id JOIN exams e ON e.id = r.exam_id
  LEFT JOIN refund_requests f ON f.order_id = o.id`;

export const mine = async (userId) => (await pool.query(`${SELECT} WHERE o.user_id = $1 AND o.paid_at IS NOT NULL ORDER BY o.paid_at DESC`, [userId])).rows;
export const all = async () => (await pool.query(`${SELECT} WHERE f.id IS NOT NULL ORDER BY (f.resolved_at IS NOT NULL OR o.status = 'refunded'), f.created_at DESC LIMIT 200`)).rows;
// o prazo é conferido no próprio INSERT, com o relógio do banco
export const create = async (userId, orderId, { reason, details, improvement }) => (await pool.query(
  `INSERT INTO refund_requests (order_id, reason, details, improvement)
   SELECT o.id, $3, $4, $5 FROM orders o WHERE o.id = $2 AND o.user_id = $1 AND o.status = 'paid' AND now() < ${DEADLINE}
   ON CONFLICT (order_id) DO NOTHING RETURNING id`, [userId, orderId, reason, details, improvement])).rows[0] ?? null;
export const resolve = async (id, db) => (await db.query(
  'UPDATE refund_requests SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL RETURNING order_id', [id])).rows[0] ?? null;
