import { reason } from './errorReason.js';
import { checkpoint, inBackground, report } from './taskContext.js';
import { aiFetch } from './aiRouter.js';
import { askLocal, routeFor } from './localAi.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool } from '../db/pool.js';
import * as jobs from '../repositories/generationJobRepository.js';
import * as prompts from '../repositories/promptRepository.js';
import { currentModel } from '../repositories/settingsRepository.js';
import { createGemini, retryBusy } from './geminiClient.js';
import { createWorker } from './generationWorkerService.js';
import { lastReview, reviewNext, reviewTopic } from './peerReview.js';
import { makePlan, planText } from './lessonPlan.js';
import { sourceScope } from './coverage.js';
import { readLink } from './linkReader.js';

// no plano gratuito, a busca na web não está disponível em todos os modelos
const SEARCH_MODEL = process.env.SEARCH_MODEL || 'gemini-2.5-flash-lite';
const BLOCKED = /libgen|z-?lib|annas-archive|pdfdrive|lelivros|baixelivros|brainly|passeidireto|studocu|scribd|docsity|youtube|facebook|instagram|tiktok|reddit|wikipedia|pinterest/i;
const score = (host) => (/\.(gov|leg|jus|mp|def)\.br$/.test(host) ? 3 : /\.edu\.br$|(^|\.)(usp|unicamp|ufc|ufmg|ufrj)\.br$/.test(host) ? 2 : 1);

async function ask(model, body, task) {
  const res = await aiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    task, method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const reason = await res.json().then((b) => b.error?.message ?? '', () => '');
    throw Object.assign(new Error(`Gemini ${res.status} (${model}) ${reason.slice(0, 400)}`), { status: res.status });
  }
  return (await res.json()).candidates?.[0];
}

export async function splitSyllabus(discipline, text) {
  const out = await ask(await currentModel(), {
    contents: [{ parts: [{ text: `Disciplina: ${discipline}\nTrecho do edital:\n${text}\n\nDivida em aulas curtas, na ordem do edital, sem omitir nem acrescentar assunto. Responda em JSON: [{"title":"até 100 caracteres","excerpt":"tópicos e subtópicos, copiados do edital"}]` }] }],
    generationConfig: { responseMimeType: 'application/json' },
  }, 'divisao');
  return JSON.parse(out.content.parts.map((p) => p.text ?? '').join(''))
    .filter((l) => l.title && l.excerpt).map((l) => ({ title: String(l.title).slice(0, 150), excerpt: String(l.excerpt).slice(0, 4000) }));
}

const searchPrompt = (query) => `Pesquise na web fontes confiáveis, em português do Brasil, priorizando sites oficiais, universidades e obras de autores renomados. Só páginas de acesso legal. Pedido: ${query}`;
// pelo chat do PC; endereços inventados caem depois, na leitura da página
async function searchInChat(query) {
  if (!(await routeFor('busca')).local) return null;
  const text = await askLocal('busca', { contents: [{ parts: [{ text: `${searchPrompt(query)}\nJSON: {"fontes":[{"url":"https://..."}]} com até 10 endereços completos que você realmente encontrou na busca.` }] }] },
    (v) => { if (!v.fontes?.length) throw new Error('nenhuma fonte'); });
  return text ? JSON.parse(text).fontes.map((f) => String(f.url)).slice(0, 10) : null;
}

export async function searchSources(query) {
  let chunks = await searchInChat(query);
  if (!chunks) {
    const out = await retryBusy((body) => ask(SEARCH_MODEL, body, 'busca'))({ contents: [{ parts: [{ text: searchPrompt(query) }] }], tools: [{ google_search: {} }] });
    chunks = (out?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web?.uri).filter(Boolean).slice(0, 10);
  }
  // o Google devolve links de redirecionamento: troca pelo endereço real
  const urls = await Promise.all(chunks.map((uri) => fetch(uri, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
    .then((r) => r.headers.get('location') || uri).catch(() => null)));
  return [...new Set(urls)].filter((u) => u?.startsWith('https://') && u.length <= 1000 && !BLOCKED.test(u))
    .map((url) => ({ url, domain: new URL(url).hostname.replace(/^www\./, ''), trusted: score(new URL(url).hostname) > 1 }))
    .sort((a, b) => score(b.domain) - score(a.domain));
}

async function addFound(topicId, query) {
  let added = 0;
  await report('Pesquisando fontes na internet');
  for (const found of await searchSources(query)) { // já vêm com as confiáveis na frente
    if (added === 3) break;
    await report(`Lendo a fonte ${found.domain}`);
    const content = await readLink(found.url).catch(() => null);
    if (!content || (content.mime === 'application/pdf' && content.data.length > 4e6)) continue;
    await prompts.addSource(topicId, { title: found.domain, url: found.url, ...content });
    added += 1;
  }
  return added;
}

// fontes -> aula -> revisão, parando no rascunho para o administrador publicar
export async function autoLesson({ topicId, instructions, enqueue, step, resume = false }) {
  const t = (await pool.query("SELECT title, discipline, published, coalesce(content_md, '') <> '' AS written FROM topics WHERE id = $1", [topicId])).rows[0];
  if (!t || t.published) throw new Error('A aula está publicada. Despublique antes.');
  const queued = (await pool.query('DELETE FROM auto_queue WHERE topic_id = $1 RETURNING excerpt', [topicId])).rows[0];
  const saved = (await pool.query("SELECT data FROM lesson_sources WHERE topic_id = $1 AND title = 'Trecho do edital' LIMIT 1", [topicId])).rows[0];
  const excerpt = queued?.excerpt ?? saved?.data?.toString() ?? t.title;

  if (!(resume && t.written)) {
  await step('Etapa 1 de 3: conferindo as fontes');
  const { own, general } = await sourceScope(topicId);
  let sourceText = '';
  if (!own && general) {
    // a web só entra para o que as fontes da disciplina não cobrem
    await step('Etapa 1 de 3: planejando a aula');
    let plan = await makePlan(topicId, excerpt);
    if (plan.missing.length && await addFound(topicId, `${t.discipline}: ${plan.missing.join('; ')}`).catch(() => 0)) plan = await makePlan(topicId, excerpt);
    sourceText = planText(plan.sections, plan.missing);
  } else if (!own && !(await addFound(topicId, `${t.discipline}: ${t.title}. ${excerpt}`))) throw new Error('Etapa 1: nenhuma fonte legível encontrada.');
  if (!saved) await prompts.addSource(topicId, { title: 'Trecho do edital', mime: 'text/plain', data: Buffer.from(`Cubra todos estes itens do edital: ${excerpt}`) });

  await step('Etapa 2 de 3: gerando a aula e as questões');
  const made = await enqueue({ topicId, instructions, sourceText });
  const id = made.id ?? (await pool.query('SELECT id FROM generation_jobs WHERE topic_id = $1 ORDER BY updated_at DESC LIMIT 1', [topicId])).rows[0]?.id;
  const model = await currentModel();
  const deadline = Date.now() + 20 * 60_000;
  // cancelada: o pedido também sai da fila automática
  const stop = () => checkpoint().catch(async (err) => { await dropJob(id); throw err; });
  for (;;) {
    await stop();
    const job = (await pool.query('SELECT status, attempts, last_error, next_run_at FROM generation_jobs WHERE id = $1', [id])).rows[0];
    if (job?.status === 'done') break;
    if (job?.status === 'retry') {
      const at = new Date(job.next_run_at).toLocaleTimeString('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit' });
      await report(`Etapa 2 de 3: a tentativa ${job.attempts} falhou (${job.last_error}). Nova tentativa às ${at}`);
    }
    if (!job || job.status === 'failed') throw new Error(`Etapa 2: a geração do texto falhou. ${job?.last_error ?? 'O pedido foi excluído.'}`);
    if (Date.now() > deadline) throw new Error('Etapa 2: demorou demais. O pedido continua em "Gerações por IA"; revise a aula quando terminar.');
    await createWorker({ repo: { ...jobs, claim: () => jobs.claim(30, id) }, model, intervalMs: env.GEMINI_MIN_INTERVAL_MS, log: logger, layout: true,
      generate: createGemini({ apiKey: env.GEMINI_API_KEY, model, task: 'aula' }) })(Date.now() + 5 * 60_000);
    await stop();
    await new Promise((r) => setTimeout(r, 10_000));
  }

  }

  await step('Etapa 3 de 3: revisando a aula');
  const last = await lastReview(topicId);
  const { issues } = last.issues && !last.stale ? last : await reviewTopic(topicId).catch((err) => { throw new Error(`Etapa 3: a aula foi gerada, mas a revisão falhou (${reason(err)}). Peça a revisão na aula.`); });
  return issues.length ? { level: 'warn', message: `Aula pronta com ${issues.length} apontamento(s) da revisão. Confira e publique.` } : { message: 'Aula pronta, sem inconsistências. Falta só publicar.' };
}

async function prepare(item, enqueue) {
  await report('Conferindo as fontes');
  const t = (await pool.query('SELECT title, discipline FROM topics WHERE id = $1', [item.topic_id])).rows[0];
  const have = await prompts.sources(item.topic_id);
  const { own, general } = await sourceScope(item.topic_id);
  // a busca na internet só entra quando não há fonte nenhuma
  if (!own && !general) {
    if (!(await addFound(item.topic_id, `${t.discipline}: ${item.excerpt}`))) throw new Error('nenhuma fonte legível encontrada');
  }
  if (!have.some((s) => s.title === 'Trecho do edital')) {
    await prompts.addSource(item.topic_id, { title: 'Trecho do edital', mime: 'text/plain', data: Buffer.from(`Cubra todos estes itens do edital: ${item.excerpt}`) });
  }
  let sourceText = '';
  // só com fontes gerais, a cobertura é sempre conferida
  if (item.check_coverage || item.approve || (!own && general)) {
    await report('Planejando a aula');
    const plan = await makePlan(item.topic_id, item.excerpt);
    // com lacuna ou com aprovação pedida, a aula espera o administrador
    if (item.approve || plan.missing.length) {
      await pool.query('UPDATE auto_queue SET held = true, plan = $2, last_error = NULL WHERE topic_id = $1', [item.topic_id, JSON.stringify(plan)]);
      return false;
    }
    sourceText = planText(plan.sections);
  }
  await enqueue({ topicId: item.topic_id, sourceText });
  return true;
}

async function step(enqueue) {
  if (await jobs.reserveSlot(env.GEMINI_MIN_INTERVAL_MS)) {
    const item = (await pool.query(`UPDATE auto_queue SET attempts = attempts + 1, next_at = now() + interval '10 minutes'
      WHERE topic_id = (SELECT topic_id FROM auto_queue WHERE next_at <= now() AND attempts < 4 AND NOT held ORDER BY created_at, topic_id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)).rows[0];
    if (item) {
      try {
        if (await inBackground(Number(item.topic_id), () => prepare(item, enqueue))) await pool.query('DELETE FROM auto_queue WHERE topic_id = $1', [item.topic_id]);
      } catch (err) {
        logger.error({ err, topicId: item.topic_id }, 'aula automática não preparada');
        // limite da API (429) ou sobrecarga (503) não gasta tentativa
        await pool.query(`UPDATE auto_queue SET last_error = $2, attempts = attempts - $3::int, next_at = now() + interval '30 minutes' WHERE topic_id = $1`,
          [item.topic_id, reason(err).slice(0, 300), [429, 503].includes(err.status) ? 1 : 0]);
      }
      return true;
    }
  }
  if (await reviewNext()) return true;
  const model = await currentModel();
  const job = await jobs.claim();
  if (!job) return;
  await inBackground(Number(job.topic_id), () => createWorker({ repo: { ...jobs, claim: async () => job }, model, intervalMs: env.GEMINI_MIN_INTERVAL_MS, log: logger, layout: true,
    generate: createGemini({ apiKey: env.GEMINI_API_KEY, model, task: 'aula' }) })(Date.now() + 60_000));
}

// sem trabalho, a fila dorme e não consulta o banco (que assim pode suspender)
const IDLE_MS = 6 * 3600_000;
let sleepUntil = 0;
export const autoPaused = async () => (await pool.query("SELECT value FROM app_settings WHERE key = 'auto_paused'")).rows[0]?.value === '1';
export async function controlAuto(action) {
  if (action === 'cancel') {
    await pool.query('DELETE FROM auto_queue');
    await pool.query("UPDATE generation_jobs SET status = 'failed', last_error = 'cancelado pelo administrador' WHERE status IN ('pending','retry')");
  } else await pool.query("INSERT INTO app_settings (key, value) VALUES ('auto_paused', $1) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()", [action === 'pause' ? '1' : '0']);
  sleepUntil = 0;
}
export const dropJob = (id) => pool.query("UPDATE generation_jobs SET status = 'failed', last_error = 'cancelado pelo administrador' WHERE id = $1 AND status <> 'done'", [id]);
export const wakeAuto = () => { sleepUntil = 0; };
async function nextDue() {
  const { rows } = await pool.query(`SELECT LEAST(
    (SELECT min(next_at) FROM auto_queue WHERE attempts < 4 AND NOT held),
    (SELECT min(CASE WHEN status = 'running' THEN locked_at + interval '30 minutes' ELSE next_run_at END) FROM generation_jobs WHERE status IN ('pending','retry','running'))) AS due`);
  return rows[0].due ? rows[0].due.getTime() : Date.now() + IDLE_MS;
}

export function startAuto(enqueue) {
  if (!env.GEMINI_API_KEY) return;
  let busy = false;
  setInterval(async () => {
    if (busy || Date.now() < sleepUntil) return;
    busy = true;
    try {
      sleepUntil = Infinity; // um pedido feito durante a rodada volta a zerar
      if (await autoPaused()) { sleepUntil = Date.now() + IDLE_MS; return; }
      const worked = await step(enqueue);
      const due = worked ? 0 : await nextDue();
      if (sleepUntil === Infinity) sleepUntil = Math.min(due, Date.now() + IDLE_MS);
    } catch (err) { sleepUntil = Date.now() + 10 * 60_000; logger.error({ err }, 'fila automática'); } finally { busy = false; }
  }, 45_000).unref();
}
