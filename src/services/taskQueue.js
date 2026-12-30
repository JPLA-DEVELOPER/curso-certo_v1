// Fila das tarefas de IA pedidas no painel: a resposta volta na hora e o trabalho segue no servidor.
import { pool } from '../db/pool.js';
import { logger } from '../config/logger.js';

const PARALLEL = 2;
const waiting = [];
let running = 0;
// o que ficou pendente antes de um reinício não vai terminar
let boot;
const ready = () => (boot ??= pool.query(`UPDATE ai_tasks SET status = 'error', level = 'error', message = 'Interrompida: o servidor reiniciou. Peça de novo.', finished_at = now() WHERE status IN ('queued','running')`)
  .catch((err) => { boot = null; throw err; }));

const finish = (id, status, level, message, result) => pool.query('UPDATE ai_tasks SET status = $2, level = $3, message = $4, result = $5, finished_at = now() WHERE id = $1',
  [id, status, level, String(message).slice(0, 400), result === undefined ? null : JSON.stringify(result)]);

async function execute({ id, fn }) {
  try {
    await pool.query("UPDATE ai_tasks SET status = 'running' WHERE id = $1", [id]);
    const { message = 'Concluído.', level = 'ok', result } = (await fn()) ?? {};
    await finish(id, 'done', level, message, result);
  } catch (err) {
    logger.error({ err, taskId: id }, 'tarefa de IA falhou');
    const code = err.code && /^[a-z_]+$/.test(err.code) ? err.code : [429, 503].includes(err.status) ? 'ai_busy' : String(err.message);
    await finish(id, 'error', 'error', code).catch(() => {});
  }
}
function pump() {
  while (running < PARALLEL && waiting.length) {
    running += 1;
    execute(waiting.shift()).finally(() => { running -= 1; pump(); });
  }
}
async function create(kind, label, topicId) {
  await ready();
  if (topicId) label = `${label}: ${(await pool.query('SELECT title FROM topics WHERE id = $1', [topicId])).rows[0]?.title ?? topicId}`;
  return Number((await pool.query('INSERT INTO ai_tasks (kind, label, topic_id) VALUES ($1,$2,$3) RETURNING id', [kind, label, topicId])).rows[0].id);
}
const pending = new Map(); // o mesmo pedido em andamento não entra duas vezes
export async function submit({ kind, label, topicId = null, key = `${kind}:${topicId}` }, fn) {
  if (!pending.has(key)) {
    pending.set(key, create(kind, label, topicId).then((id) => {
      waiting.push({ id, fn: () => fn().finally(() => pending.delete(key)) });
      pump();
      return id;
    }).catch((err) => { pending.delete(key); throw err; }));
  }
  return { taskId: await pending.get(key) };
}
// para chamadas que a tela espera (busca, divisão do edital): só aparecem na fila
export async function tracked(kind, label, fn) {
  const id = await create(kind, label, null);
  await pool.query("UPDATE ai_tasks SET status = 'running' WHERE id = $1", [id]);
  try { const out = await fn(); await finish(id, 'done', 'ok', 'Concluído.'); return out; } catch (err) { await finish(id, 'error', 'error', err.message); throw err; }
}
export async function list() {
  await ready();
  const tasks = (await pool.query('SELECT id::int, kind, label, topic_id::int, status, level, message, created_at, finished_at FROM ai_tasks ORDER BY id DESC LIMIT 30')).rows;
  const auto = (await pool.query(`SELECT (SELECT count(*)::int FROM generation_jobs WHERE status IN ('pending','running','retry')) AS lessons, (SELECT count(*)::int FROM auto_queue WHERE NOT held AND attempts < 4) AS preparing`)).rows[0];
  return { tasks, auto };
}
export const lastResult = async (kind, topicId) => (await pool.query("SELECT result FROM ai_tasks WHERE kind = $1 AND topic_id = $2 AND status = 'done' ORDER BY id DESC LIMIT 1", [kind, topicId])).rows[0]?.result ?? null;
