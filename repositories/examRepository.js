import { pool } from '../db/pool.js';
export async function listPublished({ state, limit, offset }) {
  const { rows } = await pool.query(
    `SELECT slug, title, city, state, board, exam_date FROM exams
     WHERE published AND ($1::text IS NULL OR state = $1)
     ORDER BY exam_date NULLS LAST, id LIMIT $2 OFFSET $3`,
    [state ?? null, limit, offset],
  );
  return rows;
}
