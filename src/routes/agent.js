import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { answerJob, takeJob, touch } from '../services/localAi.js';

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
agent.post('/ping', (_req, res) => { touch(); res.json({ ok: true }); });
agent.post('/next', (_req, res) => { touch(); res.json(takeJob() ?? {}); });
agent.post('/:id/result', (req, res) => {
  touch();
  answerJob(Number(req.params.id), req.body ?? {});
  res.json({ ok: true });
});
