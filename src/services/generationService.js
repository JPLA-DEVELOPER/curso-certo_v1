import { createHash } from 'node:crypto';
import { z } from 'zod';

// strict(): só dados públicos do edital entram no job, nunca dados de alunos
export const jobSchema = z.object({
  examId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable(),
  topicSlug: z.string().regex(/^[a-z0-9-]{1,120}$/),
  promptVersion: z.string().min(1),
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export function cacheKey(input) {
  const j = jobSchema.parse(input);
  return createHash('sha256')
    .update(JSON.stringify([j.examId, j.roleId, j.topicSlug, j.promptVersion, j.sourceHash]))
    .digest('hex');
}
