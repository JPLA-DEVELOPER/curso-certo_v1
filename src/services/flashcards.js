import { pool } from '../db/pool.js';
import { geminiJson } from './gemini.js';

const clean = (list) => (Array.isArray(list) ? list : []).filter((c) => c?.front && c?.back).slice(0, 30)
  .map((c) => ({ front: String(c.front).slice(0, 300), back: String(c.back).slice(0, 600), hint: String(c.hint ?? '').slice(0, 200) }));

export const cardsOf = async (id) => (await pool.query('SELECT flashcards_json FROM topics WHERE id = $1', [id])).rows[0]?.flashcards_json ?? [];
export async function saveCards(id, list) {
  const cards = clean(list);
  await pool.query('UPDATE topics SET flashcards_json = $2 WHERE id = $1', [id, JSON.stringify(cards)]);
  return { cards };
}
// só a partir do texto que o administrador já salvou ou publicou
export async function makeCards(id) {
  const t = (await pool.query('SELECT content_md FROM topics WHERE id = $1 AND (published OR reviewed_at IS NOT NULL)', [id])).rows[0];
  if (!t?.content_md) throw Object.assign(new Error('aula não aprovada'), { code: 'not_approved' });
  return saveCards(id, await geminiJson([{ text: `Crie de 8 a 15 flashcards de revisão usando apenas a AULA abaixo: conceitos, comparações e erros comuns, um por ideia, sem repetir. Responda em JSON: [{"front":"pergunta","back":"resposta curta","hint":"dica"}]\n\nAULA:\n${t.content_md}` }], { task: 'flashcards', check: (v) => { if (!clean(v).length) throw new Error('lista de flashcards vazia'); } }));
}
