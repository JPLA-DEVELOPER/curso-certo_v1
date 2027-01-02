import { aiFetch } from './aiRouter.js';
export class GeminiError extends Error {
  constructor(status, message, { retryAfterSeconds = 0, daily = false, detail = '' } = {}) {
    super(message); Object.assign(this, { status, retryAfterSeconds, daily, detail });
  }
}
export function createGemini({ apiKey, model, task, fetchImpl = aiFetch }) {
  return async ({ system, prompt, files = [], check, task: step }) => {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      task: step ?? task, check, method: 'POST', signal: AbortSignal.timeout(180_000),
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }, ...files] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 32768 } }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const details = body.error?.details ?? [];
      throw new GeminiError(res.status, `Gemini ${res.status} ${body.error?.status ?? ''}`, {
        detail: String(body.error?.message ?? '').replaceAll(apiKey || '\u0000', '***').replace(/\s+/g, ' ').slice(0, 160),
        retryAfterSeconds: parseFloat(details.find((d) => d.retryDelay)?.retryDelay) || 0,
        daily: /PerDay/i.test(JSON.stringify(details)),
      });
    }
    const out = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
    if (!out) throw new GeminiError(502, 'resposta vazia ou bloqueada');
    return out;
  };
}

// sobrecarga do Gemini (503) costuma passar em segundos: tenta de novo nas gerações feitas na hora
export const retryBusy = (generate, waits = [3000, 8000], sleep = (ms) => new Promise((r) => setTimeout(r, ms))) => async (input) => {
  for (let i = 0; ; i += 1) {
    try { return await generate(input); } catch (err) {
      if (err.status !== 503 || i >= waits.length) throw err;
      await sleep(waits[i]);
    }
  }
};
