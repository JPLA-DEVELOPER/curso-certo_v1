import { createHmac } from 'node:crypto';

// Contador no Postgres: sobrevive a spin-down e vale para várias instâncias
export function rateLimit({ name, limit, windowSeconds, secret, store, failClosed = false, now = Date.now }) {
  return async (req, res, next) => {
    const id = createHmac('sha256', secret).update(req.ip ?? '').digest('hex'); // não grava o IP
    let result;
    try {
      result = await store(`${name}:${id}`, windowSeconds);
    } catch (err) {
      req.log?.error({ err }, 'rate limit indisponível');
      return failClosed ? res.status(503).json({ error: 'unavailable' }) : next();
    }
    res.set('RateLimit-Limit', String(limit));
    res.set('RateLimit-Remaining', String(Math.max(0, limit - result.hits)));
    if (result.hits <= limit) return next();
    const reset = new Date(result.windowStart).getTime() + windowSeconds * 1000;
    res.set('Retry-After', String(Math.max(1, Math.ceil((reset - now()) / 1000))));
    res.status(429).json({ error: 'rate_limited' });
  };
}
