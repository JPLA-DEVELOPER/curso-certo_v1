import { createHash } from 'node:crypto';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../config/errors.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as repo from '../repositories/adminRepository.js';
import * as jobs from '../repositories/generationJobRepository.js';
import * as s from '../schemas/adminSchemas.js';
import { partKey } from '../services/generationWorkerService.js';
import { cacheKey } from '../services/generationService.js';
import { randomUUID } from 'node:crypto';
import * as landings from '../repositories/landingRepository.js';
import { landingContent, LANDING_RULES, LANDING_FORMAT } from '../services/landingService.js';
import * as pages from '../repositories/pageRepository.js';
import { pageContent, PAGE_PROMPT, PAGE_RULES } from '../services/examPageService.js';
import * as files from '../repositories/fileRepository.js';
import { createGemini, retryBusy } from '../services/geminiClient.js';
import { r2Origin, r2Url } from '../services/r2.js';
import { DEFAULT_STYLE, SYNTAX, layoutText } from '../services/layout.js';
import * as prompts from '../repositories/promptRepository.js';
import * as settings from '../repositories/settingsRepository.js';
import { splitSyllabus, searchSources, autoLesson, wakeAuto, autoPaused, controlAuto, dropJob } from '../services/autoLessons.js';
import { pool } from '../db/pool.js';
import { reviewTopic as peerReview, lastReview } from '../services/peerReview.js';
import { report as metricsReport } from '../repositories/metricsRepository.js';
import { cardsOf, saveCards, makeCards } from '../services/flashcards.js';
import { referencesOf, saveReferences, suggestReferences } from '../services/references.js';
import { planText } from '../services/lessonPlan.js';
import { sourceScope } from '../services/coverage.js';
import { ensureChunks } from '../services/chunks.js';
import { makePlan } from '../services/lessonPlan.js';
import { blocks } from '../services/aiRouter.js';
import { readLink } from '../services/linkReader.js';
import { createWorker, DEFAULT_PROMPT, FORMAT, PROMPT_VERSION } from '../services/generationWorkerService.js';

export async function enqueueTopic({ topicId, sourceText = '', instructions }) {
  const t = await repo.topicForJob(topicId);
  if (!t) throw new HttpError(404, 'not_found');
  if (t.published) throw new HttpError(409, 'unpublish_first');
  await ensureChunks(topicId); // PDF já dividido vai como texto e não pesa no limite
  const sources = await prompts.allSources(topicId);
  if (!sourceText && !sources.length) throw new HttpError(400, 'no_sources');
  if (sources.filter((x) => x.mime === 'application/pdf' && !x.chunked).reduce((n, x) => n + x.size, 0) > 14e6) throw new HttpError(400, 'sources_too_big');
  const text = instructions || (await prompts.forTopic(topicId))?.instructions || DEFAULT_PROMPT;
  const sourceHash = createHash('sha256').update(JSON.stringify([sourceText, text, await settings.lessonStyle(), sources.map((x) => x.hash), (await jobs.context(t.id))?.level ?? null])).digest('hex');
  const key = cacheKey({ examId: t.exam_id, roleId: t.role_id, topicSlug: t.slug, promptVersion: PROMPT_VERSION, sourceHash });
  const job = await jobs.enqueue({ examId: t.exam_id, roleId: t.role_id, topicSlug: t.slug, topicId: t.id, sourceText, sourceHash, cacheKey: key, maxAttempts: env.GEMINI_MAX_ATTEMPTS, instructions: text });
  if (job) { await jobs.forget(key); await jobs.forget(partKey(key)); }
  return job ? { queued: true, id: job.id } : { queued: false };
}
const found = (v) => { if (!v) throw new HttpError(409, 'not_allowed'); return v; };
const route = (fn) => async (req, res) => {
  const out = await fn(req.valid ?? {});
  // o registro de auditoria não segura a resposta
  if (req.method !== 'GET') repo.audit(req.userId, `${req.method} ${req.path}`).catch((err) => req.log.error({ err }, 'auditoria não gravada'));
  res.set('Cache-Control', 'no-store').json(out);
};

import * as queue from '../services/taskQueue.js';
import { checkpoint, report } from '../services/taskContext.js';
import * as local from '../services/localAi.js';
import { adminRefunds } from './refunds.js';

export const admin = Router();
// qualquer alteração no painel acorda a fila automática
admin.use((req, _res, next) => { if (req.method !== 'GET') wakeAuto(); next(); });
admin.use(auth(), (req, _res, next) => { if (!req.isAdmin) throw new HttpError(403, 'forbidden'); next(); });
admin.use('/refunds', adminRefunds);
admin.get('/overview', route(async () => ({ ...(await repo.overview()), reviews: Object.fromEntries((await pool.query('SELECT topic_id, jsonb_array_length(issues) AS n FROM topic_reviews WHERE issues IS NOT NULL')).rows.map((r) => [r.topic_id, r.n])), ai: { model: await settings.savedModel(), models: s.MODELS, fallback: env.GEMINI_MODEL } })));
admin.put('/ai-model', validate(s.aiModel), route(({ body }) => settings.saveModel(body.model)));
for (const [path, save] of [['exams', repo.publishExam], ['roles', repo.publishRole]]) {
  admin.post(`/${path}/:id/publish`, validate(s.byId), async (req, res) => {
    await repo.audit(req.userId, `POST ${req.path} ${req.body.published === true}`);
    if (!(await save(req.valid.params.id, req.body.published === true))) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  });
}
for (const [path, save] of [['topics', repo.announceTopic], ['roles', repo.announceRole]]) {
  admin.post(`/${path}/:id/announce`, validate(s.byId), async (req, res) => {
    await repo.audit(req.userId, `POST ${req.path} ${req.body.published === true}`);
    res.json((await save(req.valid.params.id, req.body.published === true)) ?? {});
  });
}
admin.post('/exams', validate(s.exam), route(({ body }) => repo.saveExam(body)));
admin.put('/exams/:id/notice', validate(s.byId), express.raw({ type: 'application/pdf', limit: '8mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 5).toString() !== '%PDF-') throw new HttpError(400, 'invalid_pdf');
  const filename = String(req.query.name ?? 'edital.pdf').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120) || 'edital.pdf';
  found(await repo.saveNotice(req.valid.params.id, filename, req.body));
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json({ ok: true });
});
admin.post('/lookups', validate(s.lookup), route(({ body }) => repo.addLookup(body)));
admin.delete('/lookups', validate(s.lookup), route(({ body }) => repo.removeLookup(body)));
admin.post('/topics/:id/questions', validate(s.newQuestion), route(async ({ params, body }) => found(await repo.addQuestion(params.id, body))));
const cities = new Map(); // nomes oficiais do IBGE, guardados em memória
admin.get('/cities/:uf', async (req, res) => {
  const uf = req.params.uf.toUpperCase();
  if (!/^[A-Z]{2}$/.test(uf)) throw new HttpError(400, 'bad_request');
  if (!cities.has(uf)) {
    const out = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`, { signal: AbortSignal.timeout(8000) });
    const names = out.ok ? (await out.json()).map((c) => c.nome) : [];
    if (!names.length) return res.status(502).json({ error: 'unavailable' });
    cities.set(uf, names);
  }
  res.json(cities.get(uf));
});
admin.post('/roles', validate(s.role), route(({ body }) => repo.saveRole(body)));
admin.post('/topics/level', validate(s.topicIds), route(({ body }) => repo.setLevel(body.ids, body.level)));
admin.post('/topics/reuse', validate(s.topicIds), async (req, res) => {
  if (!req.valid.body.examId) return res.status(400).json({ error: 'exam_required' });
  await repo.audit(req.userId, `POST ${req.path}`);
  res.json(await repo.reuseTopics(req.valid.body));
});
admin.post('/topics', validate(s.topic), route(({ body }) => repo.saveTopic(body)));
admin.get('/topics/:id', validate(s.byId), route(async ({ params }) => {
  const topic = found(await repo.topic(params.id));
  const prompt = await prompts.forTopic(params.id);
  return { ...topic, sources: await prompts.sources(params.id), instructions: prompt?.instructions ?? DEFAULT_PROMPT, color: prompt?.color, format: `${layoutText(await settings.lessonStyle())}\n\n${FORMAT}`, defaultPrompt: DEFAULT_PROMPT };
}));
admin.put('/topics/:id', validate(s.review), route(async ({ params, body }) => found(await repo.reviewTopic(params.id, body))));
admin.put('/questions/:id', validate(s.question), route(async ({ params, body }) => found(await repo.editQuestion(params.id, body))));
admin.delete('/questions/:id', validate(s.byId), route(async ({ params }) => found(await repo.deleteQuestion(params.id))));
const ai = (fn) => async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  try { return res.json(await queue.tracked(req.path === '/search' ? 'busca' : 'divisao', req.path === '/search' ? 'Busca de fontes' : 'Divisão do edital em aulas', () => fn(req.body ?? {}, req.params))); } catch (err) {
    req.log.error({ err }, 'chamada de IA falhou');
    return res.status(502).json({ error: err.status === 429 ? 'ai_quota' : err.status === 503 ? 'ai_busy' : 'search_failed' });
  }
};
admin.post('/syllabus/split', ai(async ({ discipline, text }) => ({ lessons: await splitSyllabus(String(discipline).slice(0, 150), String(text).slice(0, 20000)) })));
admin.post('/search', ai(async ({ query }) => ({ results: await searchSources(String(query).slice(0, 1000)) })));
admin.post('/auto', async (req, res) => {
  const { topicId, excerpt, check = true, approve = false } = req.body ?? {};
  if (!Number.isInteger(Number(topicId)) || !String(excerpt ?? '').trim()) throw new HttpError(400, 'validation_error');
  await pool.query('INSERT INTO auto_queue (topic_id, excerpt, check_coverage, approve) VALUES ($1, $2, $3, $4) ON CONFLICT (topic_id) DO UPDATE SET excerpt = $2, check_coverage = $3, approve = $4, held = false, plan = NULL, attempts = 0, next_at = now()', [Number(topicId), String(excerpt).slice(0, 4000), Boolean(check), Boolean(approve)]);
  await repo.audit(req.userId, 'POST /auto');
  res.json({ ok: true });
});
admin.get('/auto', async (_req, res) => res.json({ items: (await pool.query('SELECT t.id, t.title, q.attempts, q.last_error, q.held, q.plan FROM auto_queue q JOIN topics t ON t.id = q.topic_id ORDER BY q.created_at, q.topic_id')).rows }));
admin.get('/topics/:id/review', validate(s.byId), async (req, res) => res.json(await lastReview(req.valid.params.id)));
const ACTIONS = ['pause', 'resume', 'cancel'];
const action = (req) => { if (!ACTIONS.includes(req.body?.action)) throw new HttpError(400, 'validation_error'); return req.body.action; };
admin.post('/ai-tasks/control', async (req, res) => { await queue.control(action(req)); res.json({ ok: true }); });
admin.post('/ai-tasks/:id/control', validate(s.byId), async (req, res) => { await queue.control(action(req), req.valid.params.id); res.json({ ok: true }); });
admin.post('/ai-auto/control', async (req, res) => { await controlAuto(action(req)); res.json({ ok: true }); });
admin.get('/exams/:id/prompt', validate(s.byId), route(async ({ params }) => { const saved = (await pool.query('SELECT instructions FROM exam_prompts WHERE exam_id = $1', [params.id])).rows[0]?.instructions; return { instructions: saved ?? PAGE_RULES, custom: saved !== undefined }; }));
admin.put('/exams/:id/prompt', validate(s.byId), async (req, res) => {
  const text = String(req.body?.instructions ?? '').trim();
  if (!text || text.length > 10000) throw new HttpError(400, 'validation_error');
  const out = await pool.query('INSERT INTO exam_prompts (exam_id, instructions) SELECT id, $2 FROM exams WHERE id = $1 ON CONFLICT (exam_id) DO UPDATE SET instructions = $2', [req.valid.params.id, text]);
  found(out.rowCount);
  res.json({ ok: true });
});
admin.delete('/exams/:id/prompt', validate(s.byId), route(async ({ params }) => { await pool.query('DELETE FROM exam_prompts WHERE exam_id = $1', [params.id]); return { ok: true }; }));
admin.get('/ai-tasks', async (_req, res) => res.set('Cache-Control', 'no-store').json({ ...(await queue.list()), autoPaused: await autoPaused() }));
admin.delete('/ai-tasks', async (_req, res) => { await queue.dismiss(); res.json({ ok: true }); });
admin.delete('/ai-tasks/:id', validate(s.byId), async (req, res) => { await queue.dismiss(req.valid.params.id); res.json({ ok: true }); });
admin.post('/topics/:id/auto', validate(s.byId), async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  const { id } = req.valid.params;
  const instructions = String(req.body?.instructions ?? '').slice(0, 20_000) || undefined;
  await repo.audit(req.userId, `POST ${req.path}`);
  return res.status(202).json(await queue.submit({ kind: 'auto', label: 'Aula automática', topicId: id },
    (step) => autoLesson({ topicId: id, instructions, enqueue: enqueueTopic, step })));
});
queue.resumable('auto', (topicId, step) => autoLesson({ topicId, enqueue: enqueueTopic, step, resume: true }));
const slugOf = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90) || 'aula';
// edital -> aulas -> fontes, texto e revisão de cada uma, parando nos rascunhos
admin.post('/auto-batch', async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  const examId = Number(req.body?.examId);
  const roleId = Number(req.body?.roleId) || null;
  const discipline = String(req.body?.discipline ?? '').trim().slice(0, 120);
  const text = String(req.body?.text ?? '').trim().slice(0, 30_000);
  if (!Number.isInteger(examId) || examId < 1 || !discipline || !text) throw new HttpError(400, 'validation_error');
  await repo.audit(req.userId, 'POST /auto-batch');
  return res.status(202).json(await queue.submit({ kind: 'lote', label: `Lote de ${discipline}`, key: `lote:${examId}:${roleId}:${discipline}` }, async (step) => {
    await step('Separando o edital em aulas');
    let queued = 0;
    for (const lesson of await splitSyllabus(discipline, text)) {
      const found = (await pool.query(`SELECT id::int, published OR coalesce(content_md, '') <> '' AS ready FROM topics WHERE exam_id = $1 AND role_id IS NOT DISTINCT FROM $2 AND discipline = $3 AND title = $4`, [examId, roleId, discipline, lesson.title])).rows[0];
      if (found?.ready) continue;
      let id = found?.id;
      if (!id) {
        const used = new Set((await pool.query('SELECT slug FROM topics WHERE exam_id = $1', [examId])).rows.map((r) => r.slug));
        let slug = slugOf(lesson.title);
        for (let n = 2; used.has(slug); n += 1) slug = `${slugOf(lesson.title)}-${n}`;
        id = Number((await repo.saveTopic({ examId, roleId, discipline, slug, title: lesson.title, is_free_sample: false })).id);
      }
      if (!(await prompts.sources(id)).some((x) => x.title === 'Trecho do edital')) await prompts.addSource(id, { title: 'Trecho do edital', mime: 'text/plain', data: Buffer.from(`Cubra todos estes itens do edital: ${lesson.excerpt}`) });
      await queue.submit({ kind: 'auto', label: 'Aula automática', topicId: id }, (s2) => autoLesson({ topicId: id, enqueue: enqueueTopic, step: s2 }));
      queued += 1;
    }
    return { message: queued ? `${queued} aula(s) na fila. Aprove quando ficarem prontas.` : 'Nenhuma aula nova: todas já têm conteúdo.' };
  }));
});
admin.get('/drafts', async (_req, res) => res.json({ drafts: (await pool.query(`SELECT t.id::int, t.title, t.discipline, t.exam_id::int, CASE WHEN r.content_hash = md5(t.content_md) THEN jsonb_array_length(r.issues) END AS issues
  FROM topics t LEFT JOIN topic_reviews r ON r.topic_id = t.id WHERE NOT t.published AND coalesce(t.content_md, '') <> '' ORDER BY t.discipline, t.position, t.id`)).rows }));
// mesmas exigências da publicação uma a uma
admin.post('/drafts/publish', async (req, res) => {
  const failed = [];
  for (const id of (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger).slice(0, 200)) {
    const t = await repo.topic(id);
    const ok = t && await repo.reviewTopic(id, { id, content_md: t.content_md, source_note: t.source_note || 'Fontes da aula', published: true, is_free_sample: t.is_free_sample }).catch(() => null);
    if (!ok) failed.push(t?.title ?? String(id));
  }
  await repo.audit(req.userId, 'POST /drafts/publish');
  res.json({ failed });
});
const SEVERITY = ['alta', 'média', 'baixa'];
admin.post('/topics/:id/review', validate(s.byId), async (req, res) => {
  const { id } = req.valid.params;
  res.status(202).json(await queue.submit({ kind: 'revisao', label: 'Revisão', topicId: id }, async () => {
    const { issues } = await peerReview(id);
    if (!issues.length) return { message: 'Nenhuma inconsistência encontrada.' };
    const count = SEVERITY.map((v) => [issues.filter((i) => i.severity === v).length, v]).filter(([n]) => n).map(([n, v]) => `${n} ${v}`).join(', ');
    return { level: 'warn', message: `${issues.length} inconsistência(s) encontrada(s)${count ? ` (${count})` : ''}. Abra a aula para revisar.` };
  }));
});
admin.get('/metrics', async (req, res) => res.set('Cache-Control', 'no-store').json(await metricsReport([1, 7, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30)));
admin.get('/topics/:id/citations', validate(s.byId), async (req, res) => {
  const paragraphs = (await pool.query('SELECT citations_json FROM topics WHERE id = $1', [req.valid.params.id])).rows[0]?.citations_json ?? [];
  const ids = paragraphs.flatMap((p) => p.ids).map((id) => Number(id.slice(1)));
  const chunks = (await pool.query(`SELECT c.id, c.page, c.content, s.title FROM source_chunks c JOIN lesson_sources s ON s.id = c.source_id WHERE c.id = ANY($1::bigint[])`, [ids])).rows;
  res.json({ paragraphs, chunks: Object.fromEntries(chunks.map((c) => [`c${c.id}`, c])) });
});
admin.get('/topics/:id/flashcards', validate(s.byId), async (req, res) => res.json({ cards: await cardsOf(req.valid.params.id) }));
admin.put('/topics/:id/flashcards', validate(s.byId), async (req, res) => {
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json(await saveCards(req.valid.params.id, req.body?.cards));
});
admin.post('/topics/:id/flashcards', validate(s.byId), async (req, res) => {
  const { id } = req.valid.params;
  res.status(202).json(await queue.submit({ kind: 'flashcards', label: 'Flashcards', topicId: id }, async () => {
    const { cards } = await makeCards(id);
    return { message: `${cards.length} flashcards gerados.` };
  }));
});
admin.get('/topics/:id/references', validate(s.byId), async (req, res) => res.json({ references: await referencesOf(req.valid.params.id), suggested: await queue.lastResult('referencias', req.valid.params.id) }));
admin.put('/topics/:id/references', validate(s.byId), async (req, res) => {
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json(await saveReferences(req.valid.params.id, req.body?.references));
});
admin.post('/topics/:id/references', validate(s.byId), async (req, res) => {
  const { id } = req.valid.params;
  res.status(202).json(await queue.submit({ kind: 'referencias', label: 'Referências', topicId: id }, async () => {
    const { references } = await suggestReferences(id);
    return { message: 'Referências sugeridas. Confira e salve.', result: references };
  }));
});
admin.post('/auto/:id', validate(s.byId), async (req, res) => {
  const id = req.valid.params.id;
  const item = (await pool.query('SELECT plan FROM auto_queue WHERE topic_id = $1 AND held', [id])).rows[0];
  if (!item) throw new HttpError(409, 'not_allowed');
  if (req.body?.recheck) await pool.query('UPDATE auto_queue SET held = false, plan = NULL, attempts = 0, next_at = now() WHERE topic_id = $1', [id]);
  else {
    const sections = String(req.body?.sections ?? '').trim().slice(0, 4000);
    if (!sections) throw new HttpError(400, 'validation_error');
    await enqueueTopic({ topicId: id, sourceText: planText(sections, item.plan.missing) });
    await pool.query('DELETE FROM auto_queue WHERE topic_id = $1', [id]);
  }
  await repo.audit(req.userId, `POST ${req.path}`);
  res.json({ ok: true });
});
const titleOf = ({ title, url, text }) => (title || (url ? url.replace(/^https?:\/\/(www\.)?/, '') : text ? text.replace(/\s+/g, ' ') : 'PDF enviado')).slice(0, 150);
admin.get('/discipline-sources', async (req, res) => res.json({ sources: await prompts.disciplineSources(String(req.query.discipline ?? '')) }));
admin.post('/discipline-sources', async (req, res) => {
  const { discipline, title, url, text } = req.body ?? {};
  if (!String(discipline ?? '').trim() || (url && !/^https:\/\//.test(url))) throw new HttpError(400, 'validation_error');
  const content = url ? await readLink(String(url)) : text ? { mime: 'text/plain', data: Buffer.from(String(text)) } : { mime: 'application/pdf' };
  const made = await prompts.addDisciplineSource(String(discipline).slice(0, 150), { title: titleOf({ title, url, text }), url, ...content });
  await repo.audit(req.userId, 'POST /discipline-sources');
  res.json(made);
});
// geração manual só com fontes gerais: confere antes se elas bastam
admin.post('/jobs', async (req, _res, next) => {
  const topicId = Number(req.body?.topicId);
  if (!topicId || !env.GEMINI_API_KEY) return next();
  const { own, general } = await sourceScope(topicId);
  if (own || !general) return next();
  const t = (await pool.query('SELECT title, published FROM topics WHERE id = $1', [topicId])).rows[0];
  if (!t || t.published) return next();
  const plan = await makePlan(topicId, t.title).catch((err) => { throw new HttpError(502, [429, 503].includes(err.status) ? 'ai_busy' : 'search_failed'); });
  if (!plan.missing.length) return next();
  await pool.query(`INSERT INTO auto_queue (topic_id, excerpt, held, plan) VALUES ($1,$2,true,$3)
    ON CONFLICT (topic_id) DO UPDATE SET held = true, plan = $3`, [topicId, t.title, JSON.stringify(plan)]);
  throw new HttpError(409, 'coverage_missing');
});
admin.get('/ai-routing', async (_req, res) => res.json({ config: await local.config(), tasks: local.TASKS, apiOnly: local.API_ONLY, models: s.MODELS,
  state: await local.state(), online: local.online(), token: (process.env.LOCAL_AI_TOKEN ?? '').length >= 32 }));
admin.put('/ai-routing', async (req, res) => {
  const b = req.body ?? {};
  const via = (v) => (['api', 'local'].includes(v) ? v : '');
  const tasks = Object.fromEntries(Object.keys(local.TASKS).map((k) => [k, { via: via(b[`via_${k}`]), model: s.MODELS.includes(b[`model_${k}`]) ? b[`model_${k}`] : '' }]));
  await local.saveConfig({ via: via(b.via) || 'api', tasks });
  await repo.audit(req.userId, 'PUT /ai-routing');
  res.json({ ok: true });
});
admin.post('/ai-local/reset', route(async () => { await local.resetState(); return { ok: true }; }));
admin.get('/ai-status', async (_req, res) => res.json({ blocks: await blocks(), paid: Boolean(process.env.GEMINI_PAID_API_KEY) }));
admin.post('/jobs', validate(s.job), route(({ body }) => enqueueTopic(body)));
admin.post('/jobs/:id/retry', validate(s.byId), route(async ({ params }) => found(await repo.retryJob(params.id))));
const GENERATED = { done: ['Rascunho gerado. Revise antes de publicar.', 'ok'], gated: ['A IA está ocupada. Tente em um minuto.', 'warn'], quota: ['Cota esgotada. O pedido continua na fila.', 'warn'], empty: ['Este pedido já está sendo processado pela fila automática.', 'warn'], topic_in_use: ['A aula está publicada ou já foi respondida.', 'warn'], error: ['A geração falhou.', 'error'] };
admin.post('/jobs/:id/run', validate(s.byId), async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  const { id } = req.valid.params;
  const topicId = (await pool.query('SELECT topic_id FROM generation_jobs WHERE id = $1', [id])).rows[0]?.topic_id ?? null;
  await repo.audit(req.userId, `POST ${req.path}`);
  return res.status(202).json(await queue.submit({ kind: 'aula', label: 'Geração de aula', topicId, key: `job:${id}` }, async () => {
    await repo.retryJob(id); // quem falhou volta para a fila antes de rodar
    const model = await settings.currentModel();
    const run = createWorker({ repo: { ...jobs, claim: () => jobs.claim(30, id) }, model, intervalMs: env.GEMINI_MIN_INTERVAL_MS,
      log: req.log, layout: true, generate: createGemini({ apiKey: env.GEMINI_API_KEY, model, task: 'aula' }) });
    await report('Iniciando a geração');
    const outcome = await run(Date.now() + 5 * 60_000);
    await checkpoint().catch(async (err) => { await dropJob(id); throw err; });
    const [message, level] = GENERATED[outcome] ?? ['Concluído.', 'ok'];
    const why = ['error', 'quota'].includes(outcome) ? (await pool.query('SELECT last_error FROM generation_jobs WHERE id = $1', [id])).rows[0]?.last_error : null;
    return { message: why ? `${message} Motivo: ${why}` : message, level };
  }));
});
admin.post('/topics/:id/files', validate(s.newFile), route(async ({ params, body }) => {
  const youtubeId = body.youtube ? /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/.exec(body.youtube)?.[1] : null;
  if (body.youtube && !youtubeId) throw new HttpError(400, 'invalid_youtube');
  if (!youtubeId && !r2Origin && body.size > 8 * 1024 * 1024) throw new HttpError(400, 'storage_missing');
  const storageKey = !youtubeId && r2Origin && body.mime !== 'text/html' ? `aulas/${params.id}/${randomUUID()}` : null;
  const file = found(await files.create({ topicId: params.id, title: body.title, mime: youtubeId ? 'video/youtube' : body.mime, storageKey, youtubeId }));
  return { id: file.id, uploadUrl: storageKey && r2Url('PUT', storageKey, 3600), direct: Boolean(storageKey) };
}));
admin.put('/files/:id/data', validate(s.byId), express.raw({ type: () => true, limit: '8mb' }), async (req, res) => {
  found(Buffer.isBuffer(req.body) && (await files.setData(req.valid.params.id, req.get('content-type'), req.body)));
  res.json({ ok: true });
});
admin.delete('/files/:id', validate(s.byId), route(async ({ params }) => {
  const file = found(await files.remove(params.id));
  if (file.storage_key && r2Origin) await fetch(r2Url('DELETE', file.storage_key, 60), { method: 'DELETE' }).catch(() => {});
  return { ok: true };
}));
admin.get('/lesson-style', route(async () => { const saved = await settings.lessonStyle(); return { style: saved || DEFAULT_STYLE, custom: Boolean(saved), syntax: SYNTAX }; }));
admin.put('/lesson-style', validate(s.lessonStyle), route(({ body }) => settings.saveLessonStyle(body.style === DEFAULT_STYLE ? '' : body.style)));
admin.put('/prompts', validate(s.prompt), route(({ body }) => prompts.save(body)));
admin.delete('/prompts', validate(s.promptKey), route(({ body }) => prompts.remove(body.discipline)));
admin.post('/topics/:id/sources', validate(s.newSource), route(async ({ params, body: { title: given, url, text } }) => {
  // sem campo de nome: o título vem do próprio material
  const title = (given || (url ? url.replace(/^https?:\/\/(www\.)?/, '') : text ? text.replace(/\s+/g, ' ') : 'PDF enviado')).slice(0, 150);
  const content = url ? await readLink(url) : text ? { mime: 'text/plain', data: Buffer.from(text) } : { mime: 'application/pdf' };
  return found(await prompts.addSource(params.id, { title, url, ...content }));
}));
admin.put('/sources/:id/data', validate(s.byId), express.raw({ type: 'application/pdf', limit: '8mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 5).toString() !== '%PDF-') throw new HttpError(400, 'invalid_pdf');
  found(await prompts.setPdf(req.valid.params.id, req.body));
  res.json({ ok: true });
});
admin.get('/sources/:id', validate(s.byId), async (req, res) => {
  const file = await prompts.source(req.valid.params.id);
  if (!file?.data) throw new HttpError(404, 'not_found');
  res.set('Cache-Control', 'no-store').type(file.mime === 'text/plain' ? 'text/plain; charset=utf-8' : file.mime).send(file.data);
});
admin.delete('/sources/:id', validate(s.byId), route(async ({ params }) => found(await prompts.removeSource(params.id))));
for (const table of ['exams', 'roles', 'topics']) {
  admin.delete(`/${table}/:id`, validate(s.byId), async (req, res) => {
    let keys;
    try { keys = found(await repo.removeItem(table, req.valid.params.id)); } catch (err) {
      if (err.code === '23503') return res.status(409).json({ error: 'has_sales' });
      throw err;
    }
    await repo.audit(req.userId, `DELETE ${req.path}`);
    if (r2Origin) await Promise.allSettled(keys.map((key) => fetch(r2Url('DELETE', key, 60), { method: 'DELETE' })));
    res.json({ ok: true });
  });
}
admin.get('/dashboard', route(() => pages.dashboard()));
admin.get('/exams/:id/page', validate(s.byId), route(async ({ params }) => (await pages.get(params.id)) ?? { content: null, published: false }));
admin.put('/exams/:id/page', validate(s.byId), async (req, res) => {
  const content = pageContent.safeParse(req.body?.content);
  if (!content.success) throw new HttpError(400, 'bad_request');
  found(await pages.save(req.valid.params.id, content.data, req.body.published === true));
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json({ ok: true });
});
admin.delete('/exams/:id/page', validate(s.byId), route(async ({ params }) => found(await pages.remove(params.id))));
admin.post('/exams/:id/page/generate', validate(s.byId), async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  const { id } = req.valid.params;
  const file = await pages.notice(id);
  if (!file) return res.status(400).json({ error: 'no_notice' });
  return res.status(202).json(await queue.submit({ kind: 'pagina', label: 'Página do concurso', key: `pagina:${id}` }, async () => {
    const generate = retryBusy(createGemini({ apiKey: env.GEMINI_API_KEY, model: await settings.currentModel(), task: 'pagina' }));
    const out = await generate({ check: (v) => { pageContent.parse(v); }, system: `${PAGE_PROMPT}\n\nInstruções do administrador sobre o conteúdo e o tom (não mudam o formato JSON):\n${(await pool.query('SELECT instructions FROM exam_prompts WHERE exam_id = $1', [id])).rows[0]?.instructions ?? PAGE_RULES}`, prompt: `Cargos: ${JSON.stringify(await pages.roles(id))}`,
      files: [{ inlineData: { mimeType: 'application/pdf', data: file.data.toString('base64') } }] });
    await pages.save(id, pageContent.parse(JSON.parse(out)), false); // nasce como rascunho
    return { message: 'Rascunho da página criado. Revise antes de publicar.' };
  }));
});
admin.put('/exams/:id/image', validate(s.byId), express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '2mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'bad_request');
  found(await pages.saveImage(req.valid.params.id, req.get('content-type'), req.body));
  res.json({ ok: true });
});
admin.delete('/exams/:id/image', validate(s.byId), route(async ({ params }) => found(await pages.removeImage(params.id))));
admin.get('/roles/:id/prompt', validate(s.byId), route(async ({ params }) => { const saved = await landings.prompt(params.id); return { instructions: saved ?? LANDING_RULES, custom: saved !== null }; }));
admin.put('/roles/:id/prompt', validate(s.byId), async (req, res) => {
  const text = String(req.body?.instructions ?? '').trim();
  if (!text || text.length > 10000) throw new HttpError(400, 'validation_error');
  found(await landings.savePrompt(req.valid.params.id, text));
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json({ ok: true });
});
admin.delete('/roles/:id/prompt', validate(s.byId), route(async ({ params }) => { await landings.removePrompt(params.id); return { ok: true }; }));
admin.get('/roles/:id/page', validate(s.byId), route(async ({ params }) => found(await landings.role(params.id))));
admin.put('/roles/:id/page', validate(s.byId), async (req, res) => {
  const content = landingContent.safeParse(req.body?.content);
  if (!content.success) throw new HttpError(400, 'bad_request');
  found(await landings.save(req.valid.params.id, content.data, req.body.published === true));
  await repo.audit(req.userId, `PUT ${req.path}`);
  res.json({ ok: true });
});
admin.delete('/roles/:id/page', validate(s.byId), route(async ({ params }) => found(await landings.remove(params.id))));
admin.post('/roles/:id/page/generate', validate(s.byId), async (req, res) => {
  if (!env.GEMINI_API_KEY) return res.status(400).json({ error: 'gemini_missing' });
  const role = found(await landings.role(req.valid.params.id));
  return res.status(202).json(await queue.submit({ kind: 'landing', label: 'Página do cargo', key: `landing:${role.id}` }, async () => {
    const generate = retryBusy(createGemini({ apiKey: env.GEMINI_API_KEY, model: await settings.currentModel(), task: 'landing' }));
    const out = await generate({ check: (v) => { landingContent.parse(v); }, system: `${(await landings.prompt(role.id)) ?? LANDING_RULES}\n${LANDING_FORMAT}`, prompt: JSON.stringify({ cargo: role.title, concurso: role.exam, cidade: role.city, uf: role.state,
      disciplinas: (await landings.lessons(role.id)).map((l) => l.discipline), recursos: ['resumos por tópico', 'questões comentadas', 'caderno de erros'] }) });
    await landings.save(role.id, landingContent.parse(JSON.parse(out)), false);
    return { message: 'Rascunho da página criado. Revise antes de publicar.' };
  }));
});
admin.put('/users/:id', validate(s.editUser), route(async ({ params, body }) => found(await repo.editUser(params.id, body))));
admin.get('/users/:id/orders', validate(s.byId), route(({ params }) => repo.userOrders(params.id)));
admin.delete('/users/:id', validate(s.byId), route(async ({ params }) => found(await repo.deleteUser(params.id))));
admin.delete('/orders/:id', async (req, res) => {
  found(await repo.deleteOrder(String(req.params.id)));
  await repo.audit(req.userId, `DELETE ${req.path}`);
  res.json({ ok: true });
});
admin.delete('/jobs/:id', validate(s.byId), route(async ({ params }) => found(await repo.deleteJob(params.id))));
admin.delete('/exams/:id/notice', validate(s.byId), route(async ({ params }) => found(await repo.deleteNotice(params.id))));
admin.get('/users', validate(s.search), route(({ query }) => repo.users(query.q)));
admin.post('/users/:id/block', validate(s.block), route(async ({ params, body }) => found(await repo.block(params.id, body.blocked))));
admin.post('/users/:id/access', validate(s.access), route(async ({ params, body }) => found(await repo.setAccess(params.id, body.roleId, body.active))));
