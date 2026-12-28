import { pool, withTransaction } from '../db/pool.js';
const all = async (sql, p, db = pool) => (await db.query(sql, p)).rows;
const one = async (sql, p, db) => (await all(sql, p, db))[0] ?? null;

export const overview = async () => ({
  lookups: await all('SELECT kind, value FROM lookup_values ORDER BY value'),
  exams: await all("SELECT id, slug, title, city, state, board, to_char(exam_date, 'YYYY-MM-DD') AS exam_date, notice_url, published, (SELECT filename FROM exam_notices n WHERE n.exam_id = exams.id) AS notice_file FROM exams ORDER BY id DESC"),
  roles: await all('SELECT id, exam_id, slug, title, price_cents, valid_until FROM roles ORDER BY id'),
  topics: await all('SELECT id, exam_id, role_id, slug, discipline, title, is_free_sample, published, content_md IS NOT NULL AS has_content FROM topics ORDER BY exam_id, discipline, id'),
  jobs: await all('SELECT id, topic_id, status, attempts, max_attempts, next_run_at, last_error FROM generation_jobs ORDER BY id DESC LIMIT 50'),
  orders: await all("SELECT o.created_at, u.email, o.role_id, o.amount_cents, o.status FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 50"),
});
export const saveExam = (e) => one(`INSERT INTO exams (slug,title,city,state,board,exam_date,notice_url,published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
  ON CONFLICT (slug) DO UPDATE SET title=$2, city=$3, state=$4, board=$5, exam_date=$6, notice_url=$7, published=$8 RETURNING id`,
  [e.slug, e.title, e.city, e.state, e.board, e.exam_date, e.notice_url, e.published]);
export const saveRole = (r) => one(`INSERT INTO roles (exam_id,slug,title,price_cents,valid_until) VALUES ($1,$2,$3,$4,$5)
  ON CONFLICT (exam_id,slug) DO UPDATE SET title=$3, price_cents=$4, valid_until=$5 RETURNING id`, [r.examId, r.slug, r.title, r.price_cents, r.valid_until]);
export const saveTopic = (t) => one(`INSERT INTO topics (exam_id,role_id,discipline,slug,title,is_free_sample) VALUES ($1,$2,$3,$4,$5,$6)
  ON CONFLICT (exam_id,role_id,slug) DO UPDATE SET discipline=$3, title=$5, is_free_sample=$6 RETURNING id`,
  [t.examId, t.roleId, t.discipline, t.slug, t.title, t.is_free_sample]);
export const topic = async (id) => {
  const t = await one('SELECT * FROM topics WHERE id = $1', [id]);
  return t && { ...t, files: await all('SELECT id, title, mime FROM lesson_files WHERE topic_id = $1 ORDER BY id', [id]), questions: await all('SELECT * FROM questions WHERE topic_id = $1 ORDER BY num', [id]) };
};
export const reviewTopic = (id, v) => one(`UPDATE topics SET content_md=$2, source_note=$3, published=$4, is_free_sample=$5, reviewed_at=now()
  WHERE id=$1 AND (NOT $4::boolean OR EXISTS (SELECT 1 FROM questions WHERE topic_id=$1)) RETURNING id`, [id, v.content_md, v.source_note, v.published, v.is_free_sample]);
export const editQuestion = (id, q) => one('UPDATE questions SET statement=$2, answer=$3, comment=$4 WHERE id=$1 AND (kind <> $5 OR $3 IN ($6,$7)) RETURNING id',
  [id, q.statement, q.answer, q.comment, 'certo_errado', 'C', 'E']);
export const deleteQuestion = (id) => one('DELETE FROM questions q USING topics t WHERE q.id=$1 AND t.id=q.topic_id AND NOT t.published RETURNING q.id', [id]);
export const topicForJob = (id) => one('SELECT id, exam_id, role_id, slug, published FROM topics WHERE id=$1', [id]);
export const retryJob = (id) => one("UPDATE generation_jobs SET status='pending', attempts=0, next_run_at=now(), last_error=NULL WHERE id=$1 AND status IN ('failed','retry') RETURNING id", [id]);
export const users = (q) => all(`SELECT u.id, u.email, u.role, u.blocked_at, u.email_verified_at,
  (SELECT string_agg(role_id::text, ', ') FROM entitlements e WHERE e.user_id=u.id AND e.active) AS access
  FROM users u WHERE u.email ILIKE '%' || $1 || '%' ORDER BY u.id DESC LIMIT 50`, [q]);
export const block = (id, blocked) => withTransaction(async (db) => {
  const u = await one("UPDATE users SET blocked_at = CASE WHEN $2::boolean THEN now() END WHERE id=$1 AND role <> 'admin' RETURNING id", [id, blocked], db);
  if (u && blocked) await db.query('DELETE FROM sessions WHERE user_id=$1', [id]);
  return u;
});
export const setAccess = (userId, roleId, active) => active
  ? one(`INSERT INTO entitlements (user_id,role_id,source,expires_at) SELECT $1, id, 'manual', valid_until FROM roles WHERE id=$2
      ON CONFLICT (user_id,role_id) DO UPDATE SET active=true, revoked_at=NULL, source='manual', expires_at=EXCLUDED.expires_at RETURNING id`, [userId, roleId])
  : one('UPDATE entitlements SET active=false, revoked_at=now() WHERE user_id=$1 AND role_id=$2 RETURNING id', [userId, roleId]);
export const isAdmin = async (id) => Boolean(await one("SELECT 1 FROM users WHERE id=$1 AND role='admin' AND blocked_at IS NULL", [id]));
export const audit = (adminId, action) => pool.query('INSERT INTO admin_audit (admin_id, action) VALUES ($1,$2)', [adminId, action]);
export const saveNotice = (examId, filename, data) => one(`INSERT INTO exam_notices (exam_id, filename, data) SELECT id, $2, $3 FROM exams WHERE id = $1
  ON CONFLICT (exam_id) DO UPDATE SET filename = $2, data = $3, updated_at = now() RETURNING exam_id`, [examId, filename, data]);
export const addLookup = async ({ kind, value }) => { await pool.query('INSERT INTO lookup_values (kind, value) VALUES ($1, $2) ON CONFLICT DO NOTHING', [kind, value]); return { ok: true }; };
export const removeLookup = async ({ kind, value }) => { await pool.query('DELETE FROM lookup_values WHERE kind = $1 AND value = $2', [kind, value]); return { ok: true }; };
export const addQuestion = (topicId, q) => withTransaction(async (db) => {
  if (!(await one('SELECT id FROM topics WHERE id = $1 FOR UPDATE', [topicId], db))) return null;
  return one(`INSERT INTO questions (topic_id, num, kind, statement, options, answer, comment)
    SELECT $1, COALESCE(MAX(num), 0) + 1, $2, $3, $4, $5, $6 FROM questions WHERE topic_id = $1 RETURNING id`,
    [topicId, q.kind, q.statement, q.options ? JSON.stringify(q.options) : null, q.answer, q.comment], db);
});
