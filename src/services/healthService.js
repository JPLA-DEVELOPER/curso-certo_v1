import * as repo from '../repositories/healthRepository.js';
export async function database() {
  const start = Date.now();
  await repo.ping();
  return { latencyMs: Date.now() - start };
}
