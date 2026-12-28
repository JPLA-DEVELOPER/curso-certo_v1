// Exponencial com jitter; respeita Retry-After quando a API informar
export function backoffMs(attempt, { retryAfterSeconds, baseMs = 30_000, maxMs = 3_600_000, random = Math.random } = {}) {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  const jittered = Math.round(exp / 2 + random() * (exp / 2));
  return Math.max(jittered, (retryAfterSeconds ?? 0) * 1000);
}
