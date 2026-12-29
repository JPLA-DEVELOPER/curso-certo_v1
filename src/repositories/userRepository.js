import { pool, withTransaction } from '../db/pool.js';
const one = async (sql, params, db = pool) => (await db.query(sql, params)).rows[0] ?? null;

export const ensure = (email) => one('INSERT INTO users (email) VALUES ($1) ON CONFLICT ((lower(email))) DO UPDATE SET email = users.email RETURNING id, email', [email]);
export const findByEmail = (email) => one('SELECT id, password_hash, email_verified_at FROM users WHERE lower(email) = $1', [email]);
export const findById = (id) => one("SELECT id, email, password_hash IS NOT NULL AS has_password, role = 'admin' AS is_admin, name, phone, state FROM users WHERE id = $1", [id]);
export const recentTokens = async (userId) => (await one("SELECT count(*)::int AS n FROM login_tokens WHERE user_id = $1 AND created_at > now() - interval '15 minutes'", [userId])).n;
export const createToken = (hash, userId, minutes) => pool.query(
  'INSERT INTO login_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))', [hash, userId, minutes]);
export const createSession = (hash, userId, viaLink, db = pool) => db.query(
  "INSERT INTO sessions (token_hash, user_id, expires_at, via_link) VALUES ($1, $2, now() + interval '30 days', $3)", [hash, userId, viaLink]);
export const findSession = (hash) => one(
  "SELECT s.user_id, s.via_link AND (u.password_hash IS NULL OR s.created_at > now() - interval '15 minutes') AS fresh, u.role = 'admin' AS is_admin FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now() AND u.blocked_at IS NULL", [hash]);
export const deleteSession = (hash) => pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash]);

// Uso único e atômico. Na primeira verificação, descarta senha e sessões criadas sem prova do e-mail
export const consumeToken = (tokenHash, sessionHash) => withTransaction(async (db) => {
  const token = await one('UPDATE login_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [tokenHash], db);
  if (!token) return false;
  const first = await one('UPDATE users SET email_verified_at = now(), password_hash = NULL WHERE id = $1 AND email_verified_at IS NULL RETURNING id', [token.user_id], db);
  if (first) await db.query('DELETE FROM sessions WHERE user_id = $1', [token.user_id]);
  await createSession(sessionHash, token.user_id, true, db);
  return true;
});

export const setPassword = (userId, passwordHash, keepSession) => withTransaction(async (db) => {
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, keepSession]);
  await db.query('UPDATE login_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
});

export const saveProfile = (id, p) => pool.query('UPDATE users SET name = $2, phone = $3, state = $4 WHERE id = $1', [id, p.name, p.phone, p.state]);
// dados informados na compra só preenchem o que está vazio: quem não provou ser dono não sobrescreve
export const fillContact = (email, name, phone) => pool.query('UPDATE users SET name = COALESCE(name, $2), phone = COALESCE(phone, $3) WHERE lower(email) = $1', [email, name ?? null, phone ?? null]);
