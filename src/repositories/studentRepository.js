import { pool } from '../db/pool.js';
const rows = async (sql, p) => (await pool.query(sql, p)).rows;

// acesso válido do aluno ao cargo; $1 = user_id
const MINE = `entitlements en JOIN roles r ON r.id = en.role_id JOIN exams e ON e.id = r.exam_id AND e.published
  WHERE en.user_id = $1 AND en.active AND en.revoked_at IS NULL AND en.starts_at <= now() AND (en.expires_at IS NULL OR en.expires_at > now())`;
// aulas do curso (comuns ao concurso + exclusivas do cargo)
const LESSONS = 'topics t ON t.exam_id = r.exam_id AND t.published AND (t.role_id IS NULL OR t.role_id = r.id)';
// questão com revisão vencida: vale a data da resposta mais recente
const DUE = `(SELECT a.review_due_on FROM question_attempts a WHERE a.user_id = $1 AND a.question_id = q.id ORDER BY a.id DESC LIMIT 1)
  <= (now() AT TIME ZONE 'America/Fortaleza')::date`;

export const courses = (userId) => rows(
  `SELECT r.id AS role_id, r.title AS role, e.title AS exam, e.slug, e.city, e.state, en.starts_at, en.expires_at,
     EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = e.id) AS has_image,
     (SELECT count(*)::int FROM ${LESSONS.replace(' ON ', ' WHERE ')}) AS lessons,
     (SELECT count(*)::int FROM user_topic_progress p JOIN ${LESSONS} WHERE p.topic_id = t.id AND p.user_id = $1 AND p.status = 'concluido') AS done
   FROM ${MINE} ORDER BY en.starts_at DESC, r.id DESC`, [userId]);

export const course = async (userId, roleId) => (await rows(
  `SELECT r.id AS role_id, r.title AS role, e.title AS exam, e.slug, e.city, e.state, en.expires_at FROM ${MINE} AND r.id = $2`, [userId, roleId]))[0] ?? null;

export const lessons = (userId, roleId) => rows(
  `SELECT t.id, t.discipline, t.title, t.published_at, COALESCE(p.status, 'pendente') AS status,
     count(q.id)::int AS questions, count(s.question_id)::int AS answered, count(*) FILTER (WHERE s.last_correct)::int AS correct,
     count(*) FILTER (WHERE s.in_error_book)::int AS errors, count(*) FILTER (WHERE ${DUE})::int AS due
   FROM roles r JOIN ${LESSONS}
   LEFT JOIN user_topic_progress p ON p.topic_id = t.id AND p.user_id = $1
   LEFT JOIN questions q ON q.topic_id = t.id
   LEFT JOIN user_question_state s ON s.question_id = q.id AND s.user_id = $1
   WHERE r.id = $2 GROUP BY t.id, p.status ORDER BY t.discipline, t.position, t.id`, [userId, roleId]);

// sem gabarito; "erros" = caderno de erros, "revisao" = revisões vencidas
export const questions = (userId, roleId, kind) => rows(
  `SELECT q.id, q.num, q.kind, q.statement, q.options, t.title AS topic, t.discipline
   FROM roles r JOIN ${LESSONS} JOIN questions q ON q.topic_id = t.id
   JOIN user_question_state s ON s.question_id = q.id AND s.user_id = $1
   WHERE r.id = $2 AND ${kind === 'erros' ? 's.in_error_book' : DUE}
   ORDER BY s.updated_at ${kind === 'erros' ? 'DESC' : 'ASC'}
   LIMIT ${kind === 'erros' ? '50' : '(SELECT daily_review_limit FROM users WHERE id = $1)'}`, [userId, roleId]);
