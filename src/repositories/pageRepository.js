import { pool } from '../db/pool.js';
const first = async (sql, p) => (await pool.query(sql, p)).rows[0] ?? null;
const rows = async (sql, p) => (await pool.query(sql, p)).rows;

export const published = (slug) => first('SELECT p.content FROM exam_pages p JOIN exams e ON e.id = p.exam_id WHERE e.slug = $1 AND e.published AND p.published', [slug]);
export const get = (id) => first('SELECT content, published FROM exam_pages WHERE exam_id = $1', [id]);
export const save = (id, content, isPublished) => first(`INSERT INTO exam_pages (exam_id, content, published) SELECT id, $2, $3 FROM exams WHERE id = $1
  ON CONFLICT (exam_id) DO UPDATE SET content = $2, published = $3, updated_at = now() RETURNING exam_id`, [id, JSON.stringify(content), isPublished]);
export const remove = (id) => first('DELETE FROM exam_pages WHERE exam_id = $1 RETURNING exam_id', [id]);
export const notice = (id) => first('SELECT data FROM exam_notices WHERE exam_id = $1', [id]);
export const roles = (id) => rows('SELECT id, title FROM roles WHERE exam_id = $1 ORDER BY id', [id]);
export const image = (slug) => first('SELECT i.mime, i.data FROM exam_images i JOIN exams e ON e.id = i.exam_id WHERE e.slug = $1', [slug]);
export const saveImage = (id, mime, data) => first(`INSERT INTO exam_images (exam_id, mime, data) SELECT id, $2, $3 FROM exams WHERE id = $1
  ON CONFLICT (exam_id) DO UPDATE SET mime = $2, data = $3 RETURNING exam_id`, [id, mime, data]);
export const removeImage = (id) => first('DELETE FROM exam_images WHERE exam_id = $1 RETURNING exam_id', [id]);

export async function dashboard() {
  const [totals, sales, top] = await Promise.all([
    first(`SELECT (SELECT COALESCE(SUM(amount_cents), 0) FROM orders WHERE status = 'paid')::int AS revenue,
      (SELECT COUNT(*) FROM orders WHERE status = 'paid')::int AS paid, (SELECT COUNT(*) FROM orders WHERE status = 'pending')::int AS pending,
      (SELECT COUNT(*) FROM users WHERE role <> 'admin')::int AS users, (SELECT COUNT(*) FROM exams WHERE published)::int AS exams,
      (SELECT COUNT(*) FROM topics WHERE published)::int AS lessons, (SELECT COUNT(*) FROM topics WHERE NOT published)::int AS drafts,
      (SELECT COUNT(*) FROM generation_jobs WHERE status = 'failed')::int AS failed`),
    rows(`SELECT to_char(created_at AT TIME ZONE 'America/Fortaleza', 'DD/MM') AS label, SUM(amount_cents)::int AS value FROM orders
      WHERE status = 'paid' AND created_at > now() - interval '30 days' GROUP BY 1 ORDER BY MIN(created_at)`),
    rows(`SELECT r.title AS label, SUM(o.amount_cents)::int AS value FROM orders o JOIN roles r ON r.id = o.role_id WHERE o.status = 'paid' GROUP BY r.id ORDER BY value DESC LIMIT 5`),
  ]);
  return { totals, sales, top };
}
