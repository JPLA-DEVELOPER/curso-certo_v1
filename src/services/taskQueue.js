// Fila das tarefas de IA pedidas no painel: a resposta volta na hora e o trabalho segue no servidor.
import { checkpoint, context, controls, Canceled, live, report, reporters } from './taskContext.js';
import { reason } from './errorReason.js';
import { pool } from '../db/pool.js';
import { logger } from '../config/logger.js';

const PARALLEL = 2;
const waiting = [];
let running = 0;
const handlers = {}; // tarefas que recomeçam sozinhas depois de um reinício
export const resumable = (kind, fn) => { handlers[kind] = fn; };
let boot;
async function recover() {
  await pool.query(`UPDATE ai_tasks SET status = 'error', level = 'error', message = 'Interrompida: o servidor reiniciou. Peça de novo.', finished_at = now() WHERE status IN ('queued','running','paused') AND NOT (kind = ANY($1))`, [Object.keys(handlers)]);
  (await pool.query("SELECT id::int FROM ai_tasks WHERE status = 'paused'")).rows.forEach((r) => controls.set(r.id, 'pause'));
  const { rows } = await pool.query(`UPDATE ai_tasks SET status = CASE WHEN status = 'paused' THEN status ELSE 'queued' END WHERE status IN ('queued','running','paused') AND topic_id IS NOT NULL RETURNING id::int, kind, topic_id::int AS topic`);
  for (const r of rows.sort((a, b) => a.id - b.id)) {
    const key = `${r.kind}:${r.topic}`;
    pending.set(key, Promise.resolve(r.id));
    waiting.push({ id: r.id, kind: r.kind, fn: (step) => handlers[r.kind](r.topic, step).finally(() => pending.delete(key)) });
  }
  pump();
}
export const resume = () => (boot ??= recover().catch((err) => { boot = null; throw err; }));
const finish = (id, status, level, message, result) => pool.query('UPDATE ai_tasks SET status = $2, level = $3, message = $4, result = $5, finished_at = now() WHERE id = $1',
  [id, status, level, String(message).slice(0, 400), result === undefined ? null : JSON.stringify(result)]);

async function execute({ id, fn }) {
  try {
    await pool.query("UPDATE ai_tasks SET status = 'running', started_at = now(), phase = 'Iniciando' WHERE id = $1", [id]);
    reporters.set(id, (phase) => pool.query('UPDATE ai_tasks SET phase = $2 WHERE id = $1', [id, String(phase).slice(0, 400)]));
    const { message = 'Concluído.', level = 'ok', result } = (await context.run(id, () => fn(async (m) => { await checkpoint(); await report(m); }))) ?? {};
    await finish(id, 'done', level, message, result);
  } catch (err) {
    if (err instanceof Canceled || controls.get(id) === 'cancel') return finish(id, 'canceled', 'warn', 'Cancelada.').catch(() => {});
    logger.error({ err, taskId: id }, 'tarefa de IA falhou');
    await finish(id, 'error', 'error', reason(err)).catch(() => {});
  } finally { reporters.delete(id); }
}
let autos = 0; // uma aula automática por vez, para sobrar lugar aos outros pedidos
function pump() {
  while (running < PARALLEL) {
    const i = waiting.findIndex((t) => !controls.has(t.id) && (t.kind !== 'auto' || !autos));
    if (i < 0) return;
    const [task] = waiting.splice(i, 1);
    const auto = task.kind === 'auto';
    running += 1;
    autos += auto;
    execute(task).finally(() => { running -= 1; autos -= auto; pump(); });
  }
}
async function create(kind, label, topicId) {
  await resume();
  if (topicId) label = `${label}: ${(await pool.query('SELECT title FROM topics WHERE id = $1', [topicId])).rows[0]?.title ?? topicId}`;
  return Number((await pool.query('INSERT INTO ai_tasks (kind, label, topic_id) VALUES ($1,$2,$3) RETURNING id', [kind, label, topicId])).rows[0].id);
}
const pending = new Map(); // o mesmo pedido em andamento não entra duas vezes
export async function submit({ kind, label, topicId = null, key = `${kind}:${topicId}` }, fn) {
  if (!pending.has(key)) {
    pending.set(key, create(kind, label, topicId).then((id) => {
      waiting.push({ id, kind, fn: (step) => fn(step).finally(() => pending.delete(key)) });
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
  try { const out = await fn(); await finish(id, 'done', 'ok', 'Concluído.'); return out; } catch (err) { await finish(id, 'error', 'error', reason(err)); throw err; }
}
export async function list() {
  await resume();
  const tasks = (await pool.query('SELECT id::int, kind, label, topic_id::int, status, level, message, phase, created_at, started_at, finished_at FROM ai_tasks WHERE NOT dismissed ORDER BY id DESC LIMIT 100')).rows;
  const auto = (await pool.query(`SELECT (SELECT count(*)::int FROM generation_jobs WHERE status IN ('pending','running','retry')) AS lessons, (SELECT count(*)::int FROM auto_queue WHERE NOT held AND attempts < 4) AS preparing`)).rows[0];
  // o que roda ou parou na fila automática, fora das tarefas pedidas no painel
  const shown = new Set(tasks.filter((t) => ['queued', 'running', 'paused'].includes(t.status)).map((t) => t.topic_id));
  const jobs = (await pool.query(`SELECT t.id::int AS topic_id, t.title, j.status, j.attempts, j.last_error, j.next_run_at FROM generation_jobs j JOIN topics t ON t.id = j.topic_id
    WHERE j.status IN ('pending','running','retry') OR (j.status = 'failed' AND j.updated_at > now() - interval '2 days') ORDER BY j.updated_at DESC LIMIT 30`)).rows;
  const preparing = (await pool.query('SELECT t.id::int AS topic_id, t.title, q.attempts, q.last_error, q.held, q.next_at FROM auto_queue q JOIN topics t ON t.id = q.topic_id ORDER BY q.created_at LIMIT 30')).rows;
  const queue = [...jobs, ...preparing.map((q) => ({ ...q, status: q.held ? 'held' : q.attempts >= 4 ? 'failed' : 'preparing', next_run_at: q.next_at }))]
    .filter((q) => !shown.has(q.topic_id)).map((q) => ({ ...q, phase: live.get(q.topic_id) ?? null }));
  for (const [topic, phase] of live) if (!shown.has(topic) && !queue.some((q) => q.topic_id === topic)) {
    queue.unshift({ topic_id: topic, title: (await pool.query('SELECT title FROM topics WHERE id = $1', [topic])).rows[0]?.title ?? `Aula ${topic}`, status: 'running', phase });
  }
  return { tasks, auto, queue };
}
// sem id, fecha todas as terminadas
export const dismiss = (id = null) => pool.query("UPDATE ai_tasks SET dismissed = true WHERE status IN ('done','error','canceled') AND ($1::bigint IS NULL OR id = $1)", [id]);
// pausa e cancelamento valem entre uma chamada de IA e outra; sem id, vale para todas
export async function control(action, id = null) {
  await resume();
  const { rows } = await pool.query(`SELECT id::int, started_at FROM ai_tasks WHERE status IN ('queued','running','paused') AND ($1::bigint IS NULL OR id = $1)`, [id]);
  for (const t of rows) {
    const at = waiting.findIndex((w) => w.id === t.id);
    if (action === 'resume') controls.delete(t.id); else controls.set(t.id, action);
    if (action === 'cancel' && at >= 0) {
      const [w] = waiting.splice(at, 1);
      w.fn = null;
      for (const [key, value] of pending) if ((await value) === t.id) pending.delete(key);
    }
    if (action === 'cancel') await finish(t.id, 'canceled', 'warn', 'Cancelada.');
    else await pool.query('UPDATE ai_tasks SET status = $2 WHERE id = $1', [t.id, action === 'pause' ? 'paused' : t.started_at && at < 0 ? 'running' : 'queued']);
  }
  pump();
}
export const lastResult = async (kind, topicId) => (await pool.query("SELECT result FROM ai_tasks WHERE kind = $1 AND topic_id = $2 AND status = 'done' ORDER BY id DESC LIMIT 1", [kind, topicId])).rows[0]?.result ?? null;
