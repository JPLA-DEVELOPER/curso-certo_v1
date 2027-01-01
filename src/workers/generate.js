// Uso: node src/workers/generate.js [--max=5] [--budget=240]   (chamado por agendador externo)
import { parseArgs } from 'node:util';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { skipReason } from './schedule.js';
import { pool } from '../db/pool.js';
import * as repo from '../repositories/generationJobRepository.js';
import { currentModel } from '../repositories/settingsRepository.js';
import { createGemini } from '../services/geminiClient.js';
import { createWorker } from '../services/generationWorkerService.js';

const { values } = parseArgs({ options: { max: { type: 'string', default: '5' }, budget: { type: 'string', default: '240' } } });
try {
  if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY ausente');
  // o agendamento só processa a fila de pedidos quando as aulas usam a API e a geração não está pausada
  const reason = await skipReason(pool);
  if (reason) logger.info({ reason }, 'agendamento sem trabalho');
  const model = await currentModel();
  const run = createWorker({ repo, model, intervalMs: env.GEMINI_MIN_INTERVAL_MS, log: logger, layout: true,
    generate: createGemini({ apiKey: env.GEMINI_API_KEY, model, task: 'aula' }) });
  const deadline = Date.now() + Number(values.budget) * 1000;
  for (let i = 0; !reason && i < Number(values.max) && Date.now() < deadline; i++) {
    if (['empty', 'gated', 'quota'].includes(await run(deadline))) break;
  }
} catch (err) {
  logger.error({ err }, 'worker interrompido');
  process.exitCode = 1;
} finally {
  await pool.end();
}
