import { env } from '../config/env.js';
import { pool } from '../db/pool.js';

export const savedModel = async () => (await pool.query("SELECT value FROM app_settings WHERE key = 'gemini_model'")).rows[0]?.value ?? '';
// sem escolha no painel, vale o GEMINI_MODEL do servidor
export const currentModel = async () => (await savedModel()) || env.GEMINI_MODEL;
export const saveModel = async (model) => {
  if (model) await pool.query(`INSERT INTO app_settings (key, value) VALUES ('gemini_model', $1)
    ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`, [model]);
  else await pool.query("DELETE FROM app_settings WHERE key = 'gemini_model'");
  return { ok: true };
};

export const lessonStyle = async () => (await pool.query("SELECT value FROM app_settings WHERE key = 'lesson_style'")).rows[0]?.value ?? '';
// texto vazio volta ao estilo padrão
export const saveLessonStyle = async (style) => {
  if (style) await pool.query(`INSERT INTO app_settings (key, value) VALUES ('lesson_style', $1)
    ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`, [style]);
  else await pool.query("DELETE FROM app_settings WHERE key = 'lesson_style'");
  return { ok: true };
};
