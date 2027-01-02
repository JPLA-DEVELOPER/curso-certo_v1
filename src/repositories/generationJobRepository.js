import { labeledSources } from '../services/chunks.js';
import { extract, strip } from '../services/citations.js';
import { pool, withTransaction } from '../db/pool.js';
const one = async (sql, p, db = pool) => (await db.query(sql, p)).rows[0] ?? null;
const OWNED = "id = $1 AND status = 'running' AND date_trunc('milliseconds', locked_at) = $2";

export const enqueue = (j) => one(
  `INSERT INTO generation_jobs (exam_id, role_id, topic_slug, topic_id, source_text, source_hash, cache_key, max_attempts, instructions)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (cache_key) DO UPDATE SET status = 'pending', attempts = 0, next_run_at = now(), last_error = NULL
   WHERE generation_jobs.status IN ('failed','done') RETURNING id`,
  [j.examId, j.roleId, j.topicSlug, j.topicId, j.sourceText, j.sourceHash, j.cacheKey, j.maxAttempts, j.instructions]);

export async function claim(staleMinutes = 30, jobId = null) {
  // worker que morreu conta como tentativa
  await pool.query(`UPDATE generation_jobs SET status = 'failed', attempts = attempts + 1, locked_at = NULL, last_error = 'lock expirado'
    WHERE status = 'running' AND attempts + 1 >= max_attempts AND locked_at < now() - make_interval(mins => $1)`, [staleMinutes]);
  return one(`UPDATE generation_jobs SET attempts = attempts + (status = 'running')::int, status = 'running', locked_at = now(), updated_at = now()
    WHERE id = (SELECT id FROM generation_jobs
      WHERE ($2::bigint IS NULL OR id = $2) AND ((status IN ('pending','retry') AND next_run_at <= now() AND (locked_at IS NULL OR locked_at < now() - make_interval(mins => $1)))
         OR (status = 'running' AND locked_at < now() - make_interval(mins => $1)))
      ORDER BY next_run_at, id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`, [staleMinutes, jobId]);
}

// Somente dados públicos do edital: nenhuma tabela de usuário entra nesta consulta
export const context = (topicId) => one(
  `SELECT e.title AS exam, e.board, r.title AS role, t.discipline, t.title AS topic, COALESCE(t.level, r.level) AS level FROM topics t
   JOIN exams e ON e.id = t.exam_id LEFT JOIN roles r ON r.id = t.role_id WHERE t.id = $1`, [topicId]);
export const style = async () => (await one("SELECT value FROM app_settings WHERE key = 'lesson_style'"))?.value ?? '';
export const cached = async (key) => (await one('SELECT content FROM generated_content WHERE cache_key = $1', [key]))?.content ?? null;
export const cache = (key, content, model) => pool.query(
  'INSERT INTO generated_content VALUES ($1,$2,$3) ON CONFLICT (cache_key) DO UPDATE SET content = $2, model = $3', [key, content, model]);

export const reserveSlot = async (intervalMs) => Boolean(await one(
  "UPDATE worker_state SET next_call_at = now() + $1::int * interval '1 millisecond' WHERE key = 'gemini' AND next_call_at <= now() RETURNING key", [intervalMs]));
export const slotWaitMs = async () => (await one("SELECT greatest(0, extract(epoch FROM next_call_at - now()) * 1000)::float AS ms FROM worker_state WHERE key = 'gemini'")).ms;
export const holdSlots = (ms) => pool.query(
  "UPDATE worker_state SET next_call_at = greatest(next_call_at, now() + $1::bigint * interval '1 millisecond') WHERE key = 'gemini'", [Math.ceil(ms)]);

export const release = (job) => pool.query(`UPDATE generation_jobs SET status = 'pending', locked_at = NULL WHERE ${OWNED}`, [job.id, job.locked_at]);
export const fail = (job, error, delayMs, permanent = false) => pool.query(
  `UPDATE generation_jobs SET attempts = attempts + 1, last_error = left($3, 500), locked_at = NULL, updated_at = now(),
     status = CASE WHEN $5::boolean OR attempts + 1 >= max_attempts THEN 'failed' ELSE 'retry' END,
     next_run_at = now() + $4::bigint * interval '1 millisecond' WHERE ${OWNED}`,
  [job.id, job.locked_at, String(error), Math.ceil(delayMs), permanent]);

// grava conteúdo e conclui o job na mesma transação; o tópico fica despublicado até a revisão
export const save = (job, content) => withTransaction(async (db) => {
  if (!(await one(`SELECT id FROM generation_jobs WHERE ${OWNED} FOR UPDATE`, [job.id, job.locked_at], db))) return 'lost_lock';
  const topic = await one(`SELECT published, EXISTS (SELECT 1 FROM question_attempts a JOIN questions q ON q.id = a.question_id WHERE q.topic_id = t.id) AS used
    FROM topics t WHERE id = $1 FOR UPDATE`, [job.topic_id], db);
  if (!topic || topic.published || topic.used) return 'topic_in_use';
  const ids = (await db.query('SELECT c.id FROM source_chunks c JOIN lesson_sources s ON s.id = c.source_id WHERE (s.topic_id = $1 OR s.discipline = (SELECT discipline FROM topics WHERE id = $1))', [job.topic_id])).rows;
  const { markdown, paragraphs } = extract(content.summary_md, new Set(ids.map((r) => `c${r.id}`)));
  await db.query('UPDATE topics SET citations_json = $2 WHERE id = $1', [job.topic_id, ids.length ? JSON.stringify(paragraphs) : null]);
  await db.query('UPDATE topics SET content_md = $2, source_note = $3, blocks_json = $4, flashcards_json = NULL, references_json = NULL, reviewed_at = NULL WHERE id = $1', [job.topic_id, markdown, strip(content.source_note),
    // blocos como saíram da geração; o texto oficial (e editável) é o content_md
    JSON.stringify(markdown.split(/^(?=## )/m).map((markdown, i) => ({ block_id: `b${i + 1}`, markdown: markdown.trim() })))]);
  await db.query('DELETE FROM questions WHERE topic_id = $1', [job.topic_id]);
  for (const [i, q] of content.questions.entries()) {
    await db.query('INSERT INTO questions (topic_id, num, kind, statement, options, answer, comment) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [job.topic_id, i + 1, q.kind, strip(q.statement), q.options ? strip(JSON.stringify(q.options)) : null, q.answer, strip(q.comment)]);
  }
  await db.query("UPDATE generation_jobs SET status = 'done', locked_at = NULL, last_error = NULL, updated_at = now() WHERE id = $1", [job.id]);
  return 'done';
});
export const sources = labeledSources;
// pedido manual repetido deve gerar de novo, não devolver o resultado guardado
export const forget = (cacheKey) => pool.query('DELETE FROM generated_content WHERE cache_key = $1', [cacheKey]);
