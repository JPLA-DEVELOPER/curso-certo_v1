import { pool } from '../db/pool.js';
const rows = async (sql, p) => (await pool.query(sql, p)).rows;
const READY = '(data IS NOT NULL OR storage_key IS NOT NULL OR youtube_id IS NOT NULL)';

export const list = (topicId) => rows(`SELECT id, title, mime, youtube_id FROM lesson_files WHERE topic_id = $1 AND ${READY} ORDER BY id`, [topicId]);
export const find = async (id) => (await rows('SELECT topic_id, title, mime, storage_key, data FROM lesson_files WHERE id = $1', [id]))[0] ?? null;
export const create = async (f) => (await rows(
  'INSERT INTO lesson_files (topic_id, title, mime, storage_key, youtube_id) SELECT id, $2, $3, $4, $5 FROM topics WHERE id = $1 RETURNING id',
  [f.topicId, f.title, f.mime, f.storageKey ?? null, f.youtubeId ?? null]))[0] ?? null;
export const setData = async (id, mime, data) => (await rows('UPDATE lesson_files SET data = $3 WHERE id = $1 AND mime = $2 AND storage_key IS NULL RETURNING id', [id, mime, data]))[0] ?? null;
export const remove = async (id) => (await rows('DELETE FROM lesson_files WHERE id = $1 RETURNING storage_key', [id]))[0] ?? null;
