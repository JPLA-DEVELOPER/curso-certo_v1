import * as health from '../services/healthService.js';

// Liveness sem banco: o health check do Render não mantém o Neon acordado
export const live = (_req, res) => res.json({ status: 'ok', uptime: Math.round(process.uptime()) });

export async function ready(req, res) {
  try {
    res.json({ status: 'ok', db: await health.database() });
  } catch (err) {
    req.log.error({ err }, 'banco indisponível');
    res.status(503).json({ status: 'unavailable' });
  }
}
