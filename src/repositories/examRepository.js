import { pool } from '../db/pool.js';
export async function listPublished({ state, limit, offset }) {
  const { rows } = await pool.query(
    `SELECT slug, title, city, state, board, exam_date, EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = exams.id) AS has_image FROM exams
     WHERE published AND ($1::text IS NULL OR state = $1)
     ORDER BY exam_date NULLS LAST, id LIMIT $2 OFFSET $3`,
    [state ?? null, limit, offset],
  );
  return rows;
}
