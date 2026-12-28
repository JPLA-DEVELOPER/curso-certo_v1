import { z } from 'zod';
const text = (min, max) => z.string().trim().min(min).max(max);
const question = z.object({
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
});
export const contentSchema = z.object({ summary_md: text(200, 20000), questions: z.array(question).min(5).max(20), source_note: text(10, 500) }).strict();
