import { createHmac } from 'node:crypto';
import { env } from '../config/env.js';
import { readToken } from '../middlewares/auth.js';
import { accounts } from '../services/authService.js';
import * as repo from '../repositories/metricsRepository.js';

const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|headless|curl|monitor/i;
const cut = (v) => (typeof v === 'string' && v ? v.slice(0, 100) : null);
const host = (v) => { try { return new URL(v).host; } catch { return null; } };

// nunca atrapalha a navegação: registra em segundo plano, sem cookie próprio e sem guardar o IP
export async function record(req, { kind, path, roleId, utm = {}, referrer, userId }) {
  try {
    const agent = req.get('user-agent') ?? '';
    if (BOT.test(agent)) return;
    const token = readToken(req);
    const from = host(referrer);
    await repo.insert({
      kind, path: path.slice(0, 200), roleId: Number.isInteger(roleId) && roleId > 0 ? roleId : null,
      visitor: createHmac('sha256', env.IP_HASH_SECRET).update(`${new Date().toISOString().slice(0, 10)}|${req.ip}|${agent}`).digest('hex').slice(0, 24),
      userId: userId ?? (token ? await accounts.userOf(token) : null),
      ref: from && from !== req.get('host') ? from : null,
      source: cut(utm.utm_source), medium: cut(utm.utm_medium), campaign: cut(utm.utm_campaign),
    });
  } catch (err) { req.log?.warn({ err }, 'métrica não registrada'); }
}

export function track(req, res) {
  const { kind, path, roleId, utm, referrer } = req.body ?? {};
  if (['page', 'exam', 'checkout', 'pay'].includes(kind) && /^\/[\w\/-]*$/.test(path)) record(req, { kind, path, roleId: Number(roleId), utm: utm ?? {}, referrer });
  res.status(204).end();
}

// liga o pedido criado ao visitante, para saber de qual campanha veio a venda
export function trackOrder(req, res, next) {
  res.on('finish', async () => {
    if (req.method !== 'POST' || res.statusCode >= 300 || !req.body?.roleId) return;
    const userId = typeof req.body.email === 'string' ? await repo.userByEmail(req.body.email).catch(() => null) : undefined;
    record(req, { kind: 'order', path: '/pedido-criado', roleId: Number(req.body.roleId), userId });
  });
  next();
}
