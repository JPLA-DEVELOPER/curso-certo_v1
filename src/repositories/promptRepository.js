import { pool } from '../db/pool.js';
const rows = async (sql, p) => (await pool.query(sql, p)).rows;

export const all = () => rows('SELECT discipline, instructions, color FROM discipline_prompts ORDER BY discipline');
export const forTopic = async (topicId) => (await rows('SELECT p.discipline, p.instructions, p.color FROM discipline_prompts p JOIN topics t ON t.discipline = p.discipline WHERE t.id = $1', [topicId]))[0] ?? null;
export const save = async (p) => { await rows(`INSERT INTO discipline_prompts (discipline, instructions, color) VALUES ($1, $2, $3)
  ON CONFLICT (discipline) DO UPDATE SET instructions = $2, color = $3, updated_at = now()`, [p.discipline, p.instructions, p.color]); return { ok: true }; };
export const remove = async (discipline) => { await rows('DELETE FROM discipline_prompts WHERE discipline = $1', [discipline]); return { ok: true }; };
export const sources = (topicId) => rows('SELECT id, title, url, mime, octet_length(data) AS size, md5(data) AS hash FROM lesson_sources WHERE topic_id = $1 AND data IS NOT NULL ORDER BY id', [topicId]);
export const source = async (id) => (await rows('SELECT mime, data FROM lesson_sources WHERE id = $1', [id]))[0] ?? null;
export const addSource = async (topicId, s) => (await rows('INSERT INTO lesson_sources (topic_id, title, url, mime, data) SELECT id, $2, $3, $4, $5 FROM topics WHERE id = $1 RETURNING id',
  [topicId, s.title, s.url ?? null, s.mime, s.data ?? null]))[0] ?? null;
export const setPdf = async (id, data) => (await rows("UPDATE lesson_sources SET data = $2 WHERE id = $1 AND mime = 'application/pdf' RETURNING id", [id, data]))[0] ?? null;
export const removeSource = async (id) => (await rows('DELETE FROM lesson_sources WHERE id = $1 RETURNING id', [id]))[0] ?? null;
const COLS = 'id, title, url, mime, discipline, octet_length(data) AS size, md5(data) AS hash';
export const allSources = (topicId) => rows(`SELECT ${COLS}, EXISTS (SELECT 1 FROM source_chunks c WHERE c.source_id = s.id) AS chunked
  FROM lesson_sources s WHERE (s.topic_id = $1 OR s.discipline = (SELECT discipline FROM topics WHERE id = $1)) AND data IS NOT NULL ORDER BY id`, [topicId]);
export const disciplineSources = (discipline) => rows(`SELECT ${COLS} FROM lesson_sources WHERE discipline = $1 AND data IS NOT NULL ORDER BY id`, [discipline]);
export const addDisciplineSource = async (discipline, s) => (await rows('INSERT INTO lesson_sources (discipline, title, url, mime, data) VALUES ($1,$2,$3,$4,$5) RETURNING id',
  [discipline, s.title, s.url ?? null, s.mime, s.data ?? null]))[0];
