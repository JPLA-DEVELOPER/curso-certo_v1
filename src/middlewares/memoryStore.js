// Contador em memória para o limite geral: evita uma ida ao banco em toda requisição.
// Os limites de login e pagamento continuam no Postgres.
const windows = new Map();
let current = 0;
export async function memoryHit(key, windowSeconds, now = Date.now()) {
  const start = Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000;
  if (start !== current) { windows.clear(); current = start; }
  const hits = (windows.get(key) ?? 0) + 1;
  windows.set(key, hits);
  return { hits, windowStart: new Date(start) };
}
