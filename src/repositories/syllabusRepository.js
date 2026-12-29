import { pool } from '../db/pool.js';

export const get = async (userId, roleId) => (await pool.query('SELECT marks FROM syllabus_marks WHERE user_id = $1 AND role_id = $2', [userId, roleId])).rows[0]?.marks ?? {};
// só aceita cargos de concursos publicados
export const save = async (userId, roleId, marks) => (await pool.query(`INSERT INTO syllabus_marks (user_id, role_id, marks)
  SELECT $1, r.id, $3 FROM roles r JOIN exams e ON e.id = r.exam_id AND e.published WHERE r.id = $2
  ON CONFLICT (user_id, role_id) DO UPDATE SET marks = $3, updated_at = now()`, [userId, roleId, JSON.stringify(marks)])).rowCount === 1;
