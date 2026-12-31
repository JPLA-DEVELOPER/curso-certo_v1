// Toda chamada ao Gemini passa por aqui: modelo em espera não recebe requisição.
import { checkpoint } from './taskContext.js';
import { askLocal, routeFor } from './localAi.js';

const LITE = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const FLASH = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview'];
const memory = new Map();

export function chain(model, body = '') {
  if (body.includes('"google_search"')) return [model]; // só este modelo tem busca gratuita
  const reviewer = process.env.REVIEW_MODEL || FLASH[0];
  // a revisão não cai para um modelo leve: prefere esperar
  return [...new Set([model, ...(model === reviewer ? FLASH : LITE)])];
}

// a cota diária renova à meia-noite do Pacífico
export function nextReset(now = new Date()) {
  const [h, m, s] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .format(now).split(':').map(Number);
  return now.getTime() + (86_400 - ((h % 24) * 3600 + m * 60 + s) + 60) * 1000;
}

async function db(sql, args) {
  if (!process.env.DATABASE_URL) return [];
  try { return (await (await import('../db/pool.js')).pool.query(sql, args)).rows; } catch { return []; }
}

export async function blocks() {
  for (const r of await db('SELECT account, model, until, reason FROM ai_blocks WHERE until > now()')) memory.set(`${r.account}|${r.model}`, { ...r, until: new Date(r.until).getTime() });
  return [...memory.values()].filter((b) => b.until > Date.now());
}

async function block(account, model, until, reason) {
  memory.set(`${account}|${model}`, { account, model, until, reason });
  await db(`INSERT INTO ai_blocks (account, model, until, reason) VALUES ($1,$2,$3,$4)
    ON CONFLICT (account, model) DO UPDATE SET until = $3, reason = $4`, [account, model, new Date(until), reason]);
}

async function waitFor(res) {
  const details = await res.clone().json().then((b) => b.error?.details ?? [], () => []);
  if (details.some((d) => d.violations?.some((v) => /PerDay/i.test(v.quotaId ?? '')))) return [nextReset(), 'limite diário'];
  const seconds = parseFloat(details.find((d) => d.retryDelay)?.retryDelay) || 60;
  return [Date.now() + seconds * 1000, 'limite por minuto'];
}

export async function aiFetch(url, options) {
  await checkpoint();
  const res = await send(url, options);
  await checkpoint(); // cancelada durante a chamada: o resultado não é gravado
  return res;
}
async function send(url, { task, check, ...options }) {
  let wanted = decodeURIComponent(url.match(/models\/([^:]+):/)[1]);
  if (task) {
    const route = await routeFor(task);
    wanted = route.model || wanted;
    url = url.replace(/models\/[^:]+:/, `models/${wanted}:`);
    if (route.local) {
      const text = await askLocal(task, JSON.parse(options.body), check);
      if (text) return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }));
      options.signal = AbortSignal.timeout(180_000); // o prazo antigo correu enquanto esperava o PC
    }
  }
  // a conta paga é opcional e só entra quando todos os modelos gratuitos estão em espera
  const accounts = [['gratuita', options.headers['x-goog-api-key']], ['paga', process.env.GEMINI_PAID_API_KEY]].filter(([, key]) => key);
  const waiting = new Set((await blocks()).map((b) => `${b.account}|${b.model}`));
  let last;
  for (const [account, key] of accounts) {
    for (const model of chain(wanted, String(options.body))) {
      if (waiting.has(`${account}|${model}`)) continue;
      const res = await fetch(url.replace(/models\/[^:]+:/, `models/${model}:`), { ...options, headers: { ...options.headers, 'x-goog-api-key': key } });
      if (res.ok || ![404, 429, 503].includes(res.status)) return res;
      last = res;
      // sobrecarga em tarefa sem modelo reserva: não põe em espera, para a nova tentativa chegar ao Google
      if (res.status === 503 && chain(wanted, String(options.body)).length === 1) continue;
      const [until, reason] = res.status === 429 ? await waitFor(res) : res.status === 503 ? [Date.now() + 60_000, 'sobrecarga'] : [Date.now() + 3_600_000, 'modelo indisponível'];
      await block(account, model, until, reason);
    }
  }
  return last ?? new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'todos os modelos desta tarefa estão em espera' } }), { status: 429 });
}
