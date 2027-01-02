import { pool } from '../db/pool.js';
const rows = async (sql, p) => (await pool.query(sql, p)).rows;
const first = async (sql, p) => (await rows(sql, p))[0] ?? null;

export const role = (id) => first(`SELECT r.id, r.title, r.price_cents, to_char(r.valid_until AT TIME ZONE 'America/Fortaleza', 'DD/MM/YYYY') AS until,
  e.id AS exam_id, e.slug, e.title AS exam, e.city, e.state, e.published AS exam_published, to_char(e.exam_date, 'YYYY-MM-DD') AS exam_day, r.published AS role_published, p.content, p.published,
  EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = e.id) AS has_image
  FROM roles r JOIN exams e ON e.id = r.exam_id LEFT JOIN role_pages p ON p.role_id = r.id WHERE r.id = $1`, [id]);
export const lessons = (roleId) => rows(`SELECT t.discipline, COUNT(*)::int AS total,
  COALESCE(SUM((SELECT COUNT(*) FROM questions q WHERE q.topic_id = t.id)), 0)::int AS questions,
  COALESCE(SUM(CASE WHEN jsonb_typeof(t.flashcards_json) = 'array' THEN jsonb_array_length(t.flashcards_json) ELSE 0 END), 0)::int AS cards FROM topics t JOIN roles r ON r.exam_id = t.exam_id
  WHERE r.id = $1 AND t.published AND (t.role_id IS NULL OR t.role_id = r.id) GROUP BY t.discipline ORDER BY t.discipline`, [roleId]);
export const save = (id, content, published) => first(`INSERT INTO role_pages (role_id, content, published) SELECT id, $2, $3 FROM roles WHERE id = $1
  ON CONFLICT (role_id) DO UPDATE SET content = $2, published = $3 RETURNING role_id`, [id, JSON.stringify(content), published]);
export const remove = (id) => first('DELETE FROM role_pages WHERE role_id = $1 RETURNING role_id', [id]);
export const prompt = async (id) => (await first('SELECT instructions FROM landing_prompts WHERE role_id = $1', [id]))?.instructions ?? null;
export const savePrompt = (id, text) => first(`INSERT INTO landing_prompts (role_id, instructions) SELECT id, $2 FROM roles WHERE id = $1
  ON CONFLICT (role_id) DO UPDATE SET instructions = $2 RETURNING role_id`, [id, text]);
export const removePrompt = (id) => rows('DELETE FROM landing_prompts WHERE role_id = $1', [id]);

// títulos do curso: aulas publicadas e as anunciadas como "em preparação"
export const outline = async (roleId) => (await pool.query(`SELECT t.discipline, t.title, t.published FROM topics t JOIN roles r ON r.exam_id = t.exam_id
  WHERE r.id = $1 AND (t.published OR t.announced) AND (t.role_id IS NULL OR t.role_id = r.id) ORDER BY t.discipline, t.position NULLS LAST, t.id`, [roleId])).rows;
