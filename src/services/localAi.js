// Ponte com o chat rodando no PC do administrador: o agente busca os pedidos aqui.
// Sempre que o PC não puder atender, devolve null e a chamada segue pela API.
import { randomBytes } from 'node:crypto';

export const TASKS = {
  aula: 'Aulas (texto)', questoes: 'Questões (só no chat; na API saem junto com a aula)', plano: 'Plano de aula', revisao: 'Revisão das aulas',
  flashcards: 'Flashcards', referencias: 'Referências', divisao: 'Divisão do edital em aulas', resumo_aluno: 'Resumos dos alunos',
  pagina: 'Página do concurso', landing: 'Página do cargo', ocr: 'Leitura de PDF digitalizado', busca: 'Busca de fontes na web',
};
export const API_ONLY = [];
const MAX_CHARS = Number(process.env.LOCAL_AI_MAX_CHARS) || 60_000;
const WAIT_MS = 8 * 60_000;

export async function query(sql, args) {
  if (!process.env.DATABASE_URL) return [];
  try { return (await (await import('../db/pool.js')).pool.query(sql, args)).rows; } catch { return []; }
}
const memory = new Map();
const read = async (key) => {
  if (memory.has(key)) return memory.get(key);
  const rows = await query('SELECT value FROM app_settings WHERE key = $1', [key]);
  const value = rows[0]?.value ? JSON.parse(rows[0].value) : null;
  if (process.env.DATABASE_URL && rows.length) memory.set(key, value);
  return value;
};
const write = async (key, value) => {
  memory.set(key, value);
  await query('INSERT INTO app_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value)]);
};
// pedidos ao PC também em memória: o agente pergunta a cada poucos segundos sem tocar no banco
const jobs = new Map();
let seen = 0;
let sequence = 0;
export function takeJob() {
  const job = [...jobs.values()].find((j) => !j.taken);
  if (!job) return null;
  job.taken = true;
  return { id: job.id, task: job.task, prompt: job.prompt, file: job.file?.toString('base64') ?? null };
}
export function answerJob(id, { text, error }) {
  jobs.get(id)?.done({ status: error ? 'error' : 'done', result: String(text ?? ''), error: error ? String(error).slice(0, 300) : null });
}

export const config = async () => ({ via: 'api', tasks: {}, ...(await read('ai_routing')) });
export const saveConfig = (value) => write('ai_routing', value);
export const state = async () => ({ fails: 0, tripped: false, reason: '', ...(await read('ai_local_state')) });
export const resetState = () => write('ai_local_state', { fails: 0, tripped: false, reason: '' });
export const touch = () => { seen = Date.now(); };
export const online = () => Date.now() - seen < 90_000;
export const available = async () => !(await state()).tripped && online();

export async function routeFor(task) {
  const c = await config();
  const t = c.tasks[task] ?? {};
  return { local: !API_ONLY.includes(task) && (t.via || c.via) === 'local', model: t.model || '' };
}

async function trip(reason) {
  await write('ai_local_state', { fails: 3, tripped: true, reason });
  const { ADMIN_EMAIL: to, EMAIL_API_KEY: apiKey, EMAIL_FROM: from } = process.env;
  if (!to || !apiKey || !from) return;
  try {
    const { createMailer } = await import('./emailClient.js');
    await createMailer({ apiKey, from })({ to, subject: 'Curso Certo: modo local desligado', text: `O chat no PC foi desligado e os pedidos seguem pela API.\nMotivo: ${reason}\nReligue no painel depois de resolver.` });
  } catch { /* o aviso também aparece no painel */ }
}

// um texto só para o chat; PDF vira texto, e o que não couber vai para a API
export async function toPrompt(body) {
  const out = [body.systemInstruction?.parts?.map((p) => p.text).join('\n')];
  for (const p of body.contents.flatMap((c) => c.parts)) {
    if (p.text) out.push(p.text);
    else {
      if (p.inlineData?.mimeType !== 'application/pdf') return null;
      const { extractText, getDocumentProxy } = await import('unpdf');
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(Buffer.from(p.inlineData.data, 'base64'))), { mergePages: false });
      if (!text.every((t) => t.trim().length > 20)) return null; // digitalizado
      out.push(text.join('\n'));
    }
  }
  const prompt = out.filter(Boolean).join('\n\n');
  return prompt.length > MAX_CHARS ? null : prompt;
}

export const wrap = (prompt, start, end) => `${prompt}

FORMATO OBRIGATÓRIO DA RESPOSTA: um único bloco de código \`\`\`json, sem texto fora dele. A primeira linha do bloco é ${start}, depois vem o JSON e a última linha é ${end}.`;

const ids = (text) => new Set(text.match(/\bc\d+\b/g) ?? []);
// devolve o JSON aprovado ou lança o motivo da reprovação
export function approve(raw, { prompt, start, end, check }) {
  const a = raw.indexOf(start);
  const b = raw.lastIndexOf(end);
  if (a < 0 || b <= a) throw new Error('faltou o código de início ou de fim (pedido ou resposta cortados)');
  const text = raw.slice(a + start.length, b).replace(/```(json)?/g, '').trim();
  const value = JSON.parse(text);
  const allowed = ids(prompt);
  const invented = [...text.matchAll(/\[\[([^\]]*)\]\]/g)].flatMap((m) => [...ids(m[1])]).filter((id) => !allowed.has(id));
  if (invented.length) throw new Error(`citações que não foram enviadas: ${invented.join(', ')}`);
  check?.(value);
  return text;
}

function run(task, prompt, file = null) {
  const id = (sequence += 1);
  const started = Date.now();
  return new Promise((resolve) => {
    const finish = (out) => { clearInterval(watch); jobs.delete(id); resolve(out); };
    const watch = setInterval(() => {
      if (!online() || Date.now() - started > WAIT_MS) finish({ status: 'error', error: 'o agente não respondeu a tempo' });
    }, 5000);
    jobs.set(id, { id, task, prompt, file, done: finish });
  });
}

export async function askLocal(task, body, check) {
  if ((await state()).tripped || !online()) return null;
  // para ler PDF digitalizado o agente anexa o próprio arquivo no chat
  const pdf = task === 'ocr' && body.contents[0].parts.find((p) => p.inlineData);
  const file = pdf ? Buffer.from(pdf.inlineData.data, 'base64') : null;
  const prompt = await toPrompt(pdf ? { ...body, contents: [{ parts: body.contents[0].parts.filter((p) => p.text) }] } : body).catch(() => null);
  if (!prompt) return null;
  let why = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const code = randomBytes(4).toString('hex').toUpperCase();
    const [start, end] = [`INICIO-${code}`, `FIM-${code}`];
    const fix = why ? `\n\nA resposta anterior foi recusada: ${why}. Corrija.` : '';
    const row = await run(task, wrap(prompt + fix, start, end), file);
    if (row.status === 'error') {
      if (row.error?.startsWith('bloqueio')) { await trip(row.error); return null; }
      why = row.error;
      continue;
    }
    try {
      const out = approve(row.result, { prompt, start, end, check });
      await resetState();
      return out;
    } catch (err) { why = String(err.message).slice(0, 300); }
  }
  const fails = (await state()).fails + 1;
  if (fails >= 3) await trip(why);
  else await write('ai_local_state', { fails, tripped: false, reason: why });
  return null;
}
