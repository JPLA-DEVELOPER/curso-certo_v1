import { z } from 'zod';
const text = (min, max) => z.string().trim().min(min).max(max);
// a IA às vezes escreve a palavra no lugar da letra do gabarito de certo/errado
const WORDS = { certo: 'C', correto: 'C', errado: 'E', incorreto: 'E' };
const letter = (q) => {
  if (q?.kind !== 'certo_errado' || typeof q.answer !== 'string') return q;
  const word = q.answer.trim().replace(/\.$/, '').toLowerCase();
  return { ...q, answer: WORDS[word] ?? q.answer.trim().toUpperCase(), options: null };
};
const question = z.preprocess(letter, z.object({
  kind: z.enum(['certo_errado', 'multipla_escolha']),
  statement: text(10, 2000),
  options: z.array(z.object({ key: z.enum(['A', 'B', 'C', 'D', 'E']), text: text(1, 600) }).strict()).min(4).max(5).nullish(),
  answer: z.enum(['A', 'B', 'C', 'D', 'E']),
  comment: text(10, 2000),
}).strict().superRefine((q, ctx) => {
  const ok = q.kind === 'certo_errado'
    ? !q.options && ['C', 'E'].includes(q.answer)
    : q.options && new Set(q.options.map((o) => o.key)).size === q.options.length && q.options.some((o) => o.key === q.answer);
  if (!ok) ctx.addIssue({ code: 'custom', message: 'alternativas ou gabarito incoerentes' });
}));
export const contentSchema = z.object({ summary_md: text(200, 60000), questions: z.array(question).min(10).max(30), source_note: text(10, 500) }).strict();
// primeira metade de uma aula longa: o restante e as questões vêm na segunda chamada
export const partSchema = z.object({ summary_md: text(200, 40000), pending_sections: z.array(text(2, 200)).min(1).max(20) });
