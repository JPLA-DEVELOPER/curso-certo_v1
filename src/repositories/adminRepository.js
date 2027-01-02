import { pool, withTransaction } from '../db/pool.js';
const all = async (sql, p, db = pool) => (await db.query(sql, p)).rows;
const one = async (sql, p, db) => (await all(sql, p, db))[0] ?? null;

// tudo em uma única ida ao banco
const json = (sql) => `(SELECT COALESCE(json_agg(x), '[]') FROM (${sql}) x)`;
export const overview = () => one(`SELECT
  ${json('SELECT kind, value FROM lookup_values ORDER BY value')} AS lookups,
  ${json("SELECT id, slug, title, city, state, board, to_char(exam_date, 'YYYY-MM-DD') AS exam_date, notice_url, published, (SELECT filename FROM exam_notices n WHERE n.exam_id = exams.id) AS notice_file, EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = exams.id) AS has_image FROM exams ORDER BY id DESC")} AS exams,
  ${json('SELECT id, exam_id, slug, title, price_cents, valid_until, published, level FROM roles ORDER BY id')} AS roles,
  ${json('SELECT id, exam_id, role_id, slug, discipline, title, is_free_sample, published, published_at, position, level, content_md IS NOT NULL AS has_content FROM topics ORDER BY exam_id, discipline, position, id')} AS topics,
  ${json('SELECT id, topic_id, status, attempts, max_attempts, next_run_at, last_error FROM generation_jobs ORDER BY id DESC LIMIT 50')} AS jobs,
  ${json('SELECT o.id, o.created_at, u.email, o.role_id, o.amount_cents, o.status FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 50')} AS orders,
  ${json('SELECT discipline, instructions, color FROM discipline_prompts ORDER BY discipline')} AS prompts`);
export const saveExam = (e) => one(`INSERT INTO exams (slug,title,city,state,board,exam_date,notice_url,published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
  ON CONFLICT (slug) DO UPDATE SET title=$2, city=$3, state=$4, board=$5, exam_date=$6, notice_url=$7, published=$8 RETURNING id`,
  [e.slug, e.title, e.city, e.state, e.board, e.exam_date, e.notice_url, e.published]);
const upsertRole = (r) => one(`INSERT INTO roles (exam_id,slug,title,price_cents,valid_until) VALUES ($1,$2,$3,$4,$5)
  ON CONFLICT (exam_id,slug) DO UPDATE SET title=$3, price_cents=$4, valid_until=$5 RETURNING id`, [r.examId, r.slug, r.title, r.price_cents, r.valid_until]);
export const saveRole = async (r) => {
  const saved = await upsertRole(r);
  if (saved && r.level !== undefined) await pool.query('UPDATE roles SET level = $2 WHERE id = $1', [saved.id, r.level || null]);
  return saved;
};
export const saveTopic = (t) => withTransaction(async (db) => {
  const values = [t.examId, t.roleId, t.discipline, t.slug, t.title, t.is_free_sample, t.position ?? null];
  // com id é edição: trocar concurso ou cargo não cria uma aula repetida
  const saved = await (t.id
    ? one(`UPDATE topics SET exam_id=$1, role_id=$2, discipline=$3, slug=$4, title=$5, is_free_sample=$6, position=COALESCE($7, position) WHERE id=$8 RETURNING id`, [...values, t.id], db)
    : one(`INSERT INTO topics (exam_id,role_id,discipline,slug,title,is_free_sample,position) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (exam_id,role_id,slug) DO UPDATE SET discipline=$3, title=$5, is_free_sample=$6, position=COALESCE($7, topics.position) RETURNING id`, values, db));
  if (saved && t.level !== undefined) await db.query('UPDATE topics SET level = $2 WHERE id = $1', [saved.id, t.level || null]);
  if (saved && t.position) await db.query(`UPDATE topics SET position = position + 1 WHERE exam_id = $1 AND discipline = $2 AND position >= $3 AND id <> $4
    AND EXISTS (SELECT 1 FROM topics x WHERE x.exam_id = $1 AND x.discipline = $2 AND x.position = $3 AND x.id <> $4)`, [t.examId, t.discipline, t.position, saved.id]);
  return saved;
});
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
export const users = (q) => all(`SELECT u.id, u.email, u.name, u.phone, u.state, u.role, u.blocked_at, u.email_verified_at,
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
// pedidos e acessos não têm cascata: o banco recusa excluir o que já foi vendido
const DOOMED = { topics: 't.id = $1', roles: 't.role_id = $1', exams: 't.exam_id = $1' };
export const removeItem = async (table, id) => {
  const { rows } = await pool.query(`SELECT f.storage_key FROM lesson_files f JOIN topics t ON t.id = f.topic_id WHERE f.storage_key IS NOT NULL AND ${DOOMED[table]}`, [id]);
  const done = await one(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id]);
  return done && rows.map((x) => x.storage_key);
};
export const editUser = (id, p) => one('UPDATE users SET name = $2, phone = $3, state = $4 WHERE id = $1 RETURNING id', [id, p.name || null, p.phone || null, p.state || null]);
export const userOrders = (id) => all('SELECT o.id, o.status, o.amount_cents, o.created_at, r.title AS role FROM orders o JOIN roles r ON r.id = o.role_id WHERE o.user_id = $1 ORDER BY o.created_at DESC', [id]);
// quem já comprou não pode ser apagado (registro da venda): os dados pessoais são removidos
export const deleteUser = async (id) => {
  try { return await one("DELETE FROM users WHERE id = $1 AND role <> 'admin' RETURNING id", [id]); } catch (err) {
    if (err.code !== '23503') throw err;
    return one(`UPDATE users SET email = 'removido-' || id || '@anonimo.invalid', name = NULL, phone = NULL, state = NULL, password_hash = NULL, blocked_at = now()
      WHERE id = $1 AND role <> 'admin' RETURNING id`, [id]);
  }
};
export const deleteOrder = (id) => one("DELETE FROM orders WHERE id::text = $1 AND status IN ('expired', 'cancelled') RETURNING id", [id]);
export const deleteJob = (id) => one("DELETE FROM generation_jobs WHERE id = $1 AND status <> 'running' RETURNING id", [id]);
export const deleteNotice = (examId) => one('DELETE FROM exam_notices WHERE exam_id = $1 RETURNING exam_id', [examId]);

export const setLevel = async (ids, level) => ({ updated: (await pool.query('UPDATE topics SET level = $2 WHERE id = ANY($1::bigint[])', [ids, level || null])).rowCount });

// copia aulas (com questões) para outro concurso; a cópia entra como rascunho, para conferir com o edital
const columnsOf = async (db, table, skip) => (await db.query('SELECT column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND is_generated = $2 ORDER BY ordinal_position', [table, 'NEVER']))
  .rows.map((r) => r.c).filter((c) => !skip.includes(c)).map((c) => `"${c}"`).join(', ');
export const reuseTopics = ({ ids, examId, roleId }) => withTransaction(async (db) => {
  const topic = await columnsOf(db, 'topics', ['id', 'exam_id', 'role_id', 'published', 'published_at', 'is_free_sample', 'position', 'announced']);
  const question = await columnsOf(db, 'questions', ['id', 'topic_id']);
  let copied = 0;
  for (const source of ids) {
    const row = (await db.query(`INSERT INTO topics (exam_id, role_id, ${topic}) SELECT $2, $3, ${topic} FROM topics t WHERE t.id = $1
      AND NOT EXISTS (SELECT 1 FROM topics x WHERE x.exam_id = $2 AND x.slug = t.slug AND (x.role_id IS NULL OR $3::bigint IS NULL OR x.role_id = $3))
      ON CONFLICT DO NOTHING RETURNING id`, [source, examId, roleId ?? null])).rows[0];
    if (!row) continue;
    // a aula sem nível próprio leva o nível do cargo de origem
    await db.query('UPDATE topics SET level = COALESCE(level, (SELECT r.level FROM topics s JOIN roles r ON r.id = s.role_id WHERE s.id = $2)) WHERE id = $1', [row.id, source]);
    await db.query(`INSERT INTO questions (topic_id, ${question}) SELECT $2, ${question} FROM questions WHERE topic_id = $1`, [source, row.id]);
    copied += 1;
  }
  return { copied, skipped: ids.length - copied };
});

export const publishExam = (id, on) => one('UPDATE exams SET published = $2 WHERE id = $1 RETURNING id', [id, on]);
export const publishRole = (id, on) => one('UPDATE roles SET published = $2 WHERE id = $1 RETURNING id', [id, on]);

export const announceTopic = (id, on) => one('UPDATE topics SET announced = $2 WHERE id = $1 RETURNING id', [id, on]);
export const announceRole = (id, on) => one(`WITH done AS (UPDATE topics t SET announced = $2 FROM roles r WHERE r.id = $1 AND t.exam_id = r.exam_id AND (t.role_id IS NULL OR t.role_id = r.id) RETURNING t.id)
  SELECT COUNT(*)::int AS total FROM done`, [id, on]);
