import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { query, touch } from '../services/localAi.js';

const hash = (s) => createHash('sha256').update(s).digest();
export const agent = Router();
// espaços, quebras de linha ou aspas coladas junto no painel do Render não contam
const clean = (s) => String(s ?? '').trim().replace(/^["']+|["']+$/g, '');
agent.use((req, res, next) => {
  const token = clean(process.env.LOCAL_AI_TOKEN);
  const sent = clean((req.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
  // o motivo ajuda a configurar sem revelar nada sobre o token
  const reason = !token ? 'servidor_sem_token' : token.length < 32 ? 'token_do_servidor_curto' : !timingSafeEqual(hash(sent), hash(token)) ? 'token_diferente' : '';
  if (reason) return res.status(401).json({ error: 'unauthorized', reason });
  return next();
});
agent.post('/ping', async (_req, res) => { await touch(); res.json({ ok: true }); });
agent.post('/next', async (_req, res) => {
  await touch();
  const [job] = await query(`UPDATE local_ai_jobs SET status = 'running' WHERE id = (SELECT id FROM local_ai_jobs WHERE status = 'pending' ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id, task, prompt, encode(file, 'base64') AS file`);
  res.json(job ?? {});
});
agent.post('/:id/result', async (req, res) => {
  const { text, error } = req.body ?? {};
  await touch();
  await query('UPDATE local_ai_jobs SET status = $2, result = $3, error = $4 WHERE id = $1',
    [Number(req.params.id) || 0, error ? 'error' : 'done', String(text ?? ''), error ? String(error).slice(0, 300) : null]);
  res.json({ ok: true });
});
