import { randomUUID } from 'node:crypto';
import { logger } from '../config/logger.js';

export function requestLog(req, res, next) {
  const start = Date.now();
  const requestId = randomUUID();
  req.log = logger.child({ requestId });
  res.set('X-Request-Id', requestId);
  res.on('finish', () => {
    if (req.path !== '/health') req.log.info({ method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start }, 'request');
  });
  next();
}

export function errorHandler(err, req, res, _next) {
  const status = err.status ?? ({ 23505: 409, 23503: 400 })[err.code] ?? 500;
  if (status >= 500) req.log?.error({ err }, 'erro não tratado');
  res.status(status).json({ error: status >= 500 ? 'internal_error' : err.code ?? 'bad_request' });
}
