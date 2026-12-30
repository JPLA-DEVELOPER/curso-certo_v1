import { aiFetch } from './aiRouter.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool } from '../db/pool.js';
import * as jobs from '../repositories/generationJobRepository.js';
import * as prompts from '../repositories/promptRepository.js';
import { currentModel } from '../repositories/settingsRepository.js';
import { createGemini, retryBusy } from './geminiClient.js';
import { createWorker } from './generationWorkerService.js';
import { reviewNext } from './peerReview.js';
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

export async function searchSources(query) {
  const out = await retryBusy((body) => ask(SEARCH_MODEL, body, 'busca'))({
    contents: [{ parts: [{ text: `Pesquise na web fontes confiáveis, em português do Brasil, priorizando livros e obras de autores renomados da área (cite autor e título), depois sites oficiais e universidades. Use só páginas de acesso legal, como editoras, bibliotecas e repositórios abertos, nunca cópias piratas. Pedido: ${query}` }] }],
    tools: [{ google_search: {} }],
  });
  const chunks = (out?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web?.uri).filter(Boolean).slice(0, 10);
  // o Google devolve links de redirecionamento: troca pelo endereço real
  const urls = await Promise.all(chunks.map((uri) => fetch(uri, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
    .then((r) => r.headers.get('location') || uri).catch(() => null)));
  return [...new Set(urls)].filter((u) => u?.startsWith('https://') && u.length <= 1000 && !BLOCKED.test(u))
    .map((url) => ({ url, domain: new URL(url).hostname.replace(/^www\./, ''), trusted: score(new URL(url).hostname) > 1 }))
    .sort((a, b) => score(b.domain) - score(a.domain));
}

async function prepare(item, enqueue) {
  const t = (await pool.query('SELECT title, discipline FROM topics WHERE id = $1', [item.topic_id])).rows[0];
  const have = await prompts.sources(item.topic_id);
  const { own, general } = await sourceScope(item.topic_id);
  // a busca na internet só entra quando não há fonte nenhuma
  if (!own && !general) {
    let added = 0;
    for (const found of await searchSources(`${t.discipline}: ${item.excerpt}`)) {
      if (added === 3) break;
      const content = await readLink(found.url).catch(() => null);
      if (!content || (content.mime === 'application/pdf' && content.data.length > 4e6)) continue;
      await prompts.addSource(item.topic_id, { title: found.domain, url: found.url, ...content });
      added += 1;
    }
    if (!added) throw new Error('nenhuma fonte legível encontrada');
  }
  if (!have.some((s) => s.title === 'Trecho do edital')) {
    await prompts.addSource(item.topic_id, { title: 'Trecho do edital', mime: 'text/plain', data: Buffer.from(`Cubra todos estes itens do edital: ${item.excerpt}`) });
  }
  let sourceText = '';
  // só com fontes gerais, a cobertura é sempre conferida
  if (item.check_coverage || item.approve || (!own && general)) {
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
        if (await prepare(item, enqueue)) await pool.query('DELETE FROM auto_queue WHERE topic_id = $1', [item.topic_id]);
      } catch (err) {
        logger.error({ err, topicId: item.topic_id }, 'aula automática não preparada');
        // limite da API (429) ou sobrecarga (503) não gasta tentativa
        await pool.query(`UPDATE auto_queue SET last_error = $2, attempts = attempts - $3::int, next_at = now() + interval '30 minutes' WHERE topic_id = $1`,
          [item.topic_id, String(err.message).slice(0, 300), [429, 503].includes(err.status) ? 1 : 0]);
      }
      return;
    }
  }
  if (await reviewNext()) return;
  const model = await currentModel();
  await createWorker({ repo: jobs, model, intervalMs: env.GEMINI_MIN_INTERVAL_MS, log: logger,
    generate: createGemini({ apiKey: env.GEMINI_API_KEY, model, task: 'aula' }) })(Date.now() + 60_000);
}

export function startAuto(enqueue) {
  if (!env.GEMINI_API_KEY) return;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await step(enqueue); } catch (err) { logger.error({ err }, 'fila automática'); } finally { busy = false; }
  }, 45_000).unref();
}
