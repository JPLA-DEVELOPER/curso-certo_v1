import { pool } from '../db/pool.js';

// Regra única de acesso: alias "t" = topics, $1 = user_id (nulo para visitante)
export const ACCESS = `(t.is_free_sample OR EXISTS (
  SELECT 1 FROM entitlements en JOIN roles r ON r.id = en.role_id
  WHERE en.user_id = $1 AND r.exam_id = t.exam_id AND (t.role_id IS NULL OR en.role_id = t.role_id)
    AND en.active AND en.revoked_at IS NULL AND en.starts_at <= now() AND (en.expires_at IS NULL OR en.expires_at > now())))`;

export async function examBySlug(slug) {
  const { rows: [exam] } = await pool.query(
    'SELECT id, slug, title, city, state, board, exam_date, notice_number, notice_url,\n     EXISTS (SELECT 1 FROM exam_notices n WHERE n.exam_id = exams.id) AS has_notice, EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = exams.id) AS has_image FROM exams WHERE slug = $1 AND published', [slug]);
  if (!exam) return null;
  const [roles, topics] = await Promise.all([
    pool.query('SELECT id, slug, title, price_cents FROM roles WHERE exam_id = $1 AND published ORDER BY title', [exam.id]),
    pool.query('SELECT id, role_id, discipline, title, published_at, is_free_sample FROM topics WHERE exam_id = $1 AND published AND (role_id IS NULL OR role_id IN (SELECT id FROM roles WHERE published)) ORDER BY discipline, position, id', [exam.id]),
  ]);
  return { exam, roles: roles.rows, topics: topics.rows };
}

export async function topicFor(userId, topicId, db = pool) {
  const { rows: [topic] } = await db.query(
    `SELECT t.id, t.exam_id, t.role_id, t.discipline, t.title, t.content_md, t.flashcards_json, t.references_json, t.is_free_sample, ${ACCESS} AS allowed
     FROM topics t JOIN exams e ON e.id = t.exam_id WHERE t.id = $2 AND t.published AND e.published`,
    [userId, topicId]);
  return topic ?? null;
}

// sem gabarito: ele só sai na resposta da tentativa
export const questionsOf = async (topicId) =>
  (await pool.query('SELECT id, num, kind, statement, options FROM questions WHERE topic_id = $1 ORDER BY num', [topicId])).rows;

export const noticeBySlug = async (slug) => (await pool.query(
  'SELECT n.filename, n.data FROM exam_notices n JOIN exams e ON e.id = n.exam_id WHERE e.slug = $1 AND e.published', [slug])).rows[0] ?? null;
