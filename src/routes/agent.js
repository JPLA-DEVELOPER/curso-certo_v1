import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { query, touch } from '../services/localAi.js';

const hash = (s) => createHash('sha256').update(s).digest();
export const agent = Router();
agent.use((req, res, next) => {
  const token = process.env.LOCAL_AI_TOKEN ?? '';
  if (token.length < 32 || !timingSafeEqual(hash(req.get('authorization') ?? ''), hash(`Bearer ${token}`))) return res.status(401).json({ error: 'unauthorized' });
  return next();
});
agent.post('/ping', async (_req, res) => { await touch(); res.json({ ok: true }); });
agent.post('/next', async (_req, res) => {
  await touch();
  const [job] = await query(`UPDATE local_ai_jobs SET status = 'running' WHERE id = (SELECT id FROM local_ai_jobs WHERE status = 'pending' ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id, task, prompt`);
  res.json(job ?? {});
});
agent.post('/:id/result', async (req, res) => {
  const { text, error } = req.body ?? {};
  await touch();
  await query('UPDATE local_ai_jobs SET status = $2, result = $3, error = $4 WHERE id = $1',
    [Number(req.params.id) || 0, error ? 'error' : 'done', String(text ?? ''), error ? String(error).slice(0, 300) : null]);
  res.json({ ok: true });
});
