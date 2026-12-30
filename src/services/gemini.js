import { aiFetch } from './aiRouter.js';
import { currentModel } from '../repositories/settingsRepository.js';

export async function geminiJson(parts, { task, model, check } = {}) {
  const res = await aiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model ?? await currentModel()}:generateContent`, {
    task, check, method: 'POST', signal: AbortSignal.timeout(180_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } }),
  });
  if (!res.ok) throw Object.assign(new Error(`Gemini ${res.status}`), { status: res.status });
  const out = (await res.json()).candidates?.[0];
  if (out?.finishReason !== 'STOP') throw new Error(`resposta incompleta (${out?.finishReason ?? 'vazia'})`);
  return JSON.parse(out.content.parts.filter((p) => !p.thought).map((p) => p.text ?? '').join(''));
}
