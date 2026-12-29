import { pool } from '../db/pool.js';
import { ACCESS } from './catalogRepository.js';

export const question = async (id, db) =>
  (await db.query('SELECT id, topic_id, answer, comment FROM questions WHERE id = $1', [id])).rows[0] ?? null;

export const roleBelongs = async (roleId, examId, db) =>
  (await db.query('SELECT 1 FROM roles WHERE id = $1 AND exam_id = $2', [roleId, examId])).rowCount === 1;

// cria/trava a linha do tópico: serializa respostas simultâneas do mesmo aluno
export const lockTopic = (userId, topicId, db) => db.query(
  `INSERT INTO user_topic_progress (user_id, topic_id, status) VALUES ($1, $2, 'em_andamento')
   ON CONFLICT (user_id, topic_id) DO UPDATE SET updated_at = now()`, [userId, topicId]);

export async function insertAttempt(a, db) {
  const { rows } = await db.query(
    `INSERT INTO question_attempts (user_id, question_id, answer, correct, confidence, client_id, review_due_on)
     SELECT u.id, $2, $3, $4, $5, $6, (now() AT TIME ZONE 'America/Fortaleza')::date + u.review_interval_days FROM users u WHERE u.id = $1
     ON CONFLICT (user_id, client_id) DO NOTHING RETURNING id`,
    [a.userId, a.questionId, a.answer, a.correct, a.confidence, a.clientId]);
  return rows.length === 1;
}

export const attemptByClientId = async (userId, clientId, db) =>
  (await db.query('SELECT question_id, correct FROM question_attempts WHERE user_id = $1 AND client_id = $2', [userId, clientId])).rows[0];

// errar coloca no caderno; acertar não tira sozinho
export const saveState = async (userId, questionId, correct, db) => (await db.query(
  `INSERT INTO user_question_state AS s (user_id, question_id, in_error_book, last_correct, wrong_count)
   VALUES ($1, $2, NOT $3::boolean, $3, CASE WHEN $3 THEN 0 ELSE 1 END)
   ON CONFLICT (user_id, question_id) DO UPDATE SET in_error_book = s.in_error_book OR NOT $3::boolean,
     last_correct = $3, wrong_count = s.wrong_count + CASE WHEN $3 THEN 0 ELSE 1 END, updated_at = now()
   RETURNING in_error_book`, [userId, questionId, correct])).rows[0];

export const state = async (userId, questionId, db = pool) =>
  (await db.query('SELECT in_error_book, last_correct FROM user_question_state WHERE user_id = $1 AND question_id = $2', [userId, questionId])).rows[0] ?? null;

export const refreshTopic = (userId, topicId, db) => db.query(
  `UPDATE user_topic_progress SET status = CASE WHEN status = 'concluido' OR NOT EXISTS (
     SELECT 1 FROM questions q WHERE q.topic_id = $2 AND NOT EXISTS (
       SELECT 1 FROM user_question_state s WHERE s.user_id = $1 AND s.question_id = q.id))
     THEN 'concluido' ELSE 'em_andamento' END
   WHERE user_id = $1 AND topic_id = $2`, [userId, topicId]);

export const roleCounts = async (userId, roleId, db) => (await db.query(
  `SELECT count(*)::int AS total, count(*) FILTER (WHERE p.status = 'concluido')::int AS done
   FROM roles r JOIN topics t ON t.exam_id = r.exam_id AND t.published AND (t.role_id IS NULL OR t.role_id = r.id)
   LEFT JOIN user_topic_progress p ON p.topic_id = t.id AND p.user_id = $1 WHERE r.id = $2`, [userId, roleId])).rows[0];

export const errorBook = async (userId, limit, offset) => (await pool.query(
  `SELECT q.id, q.num, q.kind, q.statement, q.options, t.id AS topic_id, t.title AS topic, t.role_id,
     s.wrong_count, s.last_correct AS can_remove,
     (SELECT r.id FROM roles r WHERE r.exam_id = t.exam_id AND (t.role_id IS NULL OR r.id = t.role_id)
      ORDER BY EXISTS (SELECT 1 FROM entitlements x WHERE x.user_id = $1 AND x.role_id = r.id) DESC, r.id LIMIT 1) AS answer_role_id
   FROM user_question_state s JOIN questions q ON q.id = s.question_id JOIN topics t ON t.id = q.topic_id
   WHERE s.user_id = $1 AND s.in_error_book AND t.published AND ${ACCESS}
   ORDER BY s.updated_at DESC LIMIT $2 OFFSET $3`, [userId, limit, offset])).rows;

export const removeFromBook = (userId, questionId) => pool.query(
  'UPDATE user_question_state SET in_error_book = false, updated_at = now() WHERE user_id = $1 AND question_id = $2 AND last_correct', [userId, questionId]);

export const topicStatus = async (userId, topicId) =>
  (await pool.query('SELECT status FROM user_topic_progress WHERE user_id = $1 AND topic_id = $2', [userId, topicId])).rows[0]?.status ?? 'pendente';
export const setTopicStatus = (userId, topicId, status) => pool.query(
  `INSERT INTO user_topic_progress (user_id, topic_id, status) VALUES ($1, $2, $3)
   ON CONFLICT (user_id, topic_id) DO UPDATE SET status = $3, updated_at = now()`, [userId, topicId, status]);
