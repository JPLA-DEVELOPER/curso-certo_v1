import { createHash } from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../config/errors.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as repo from '../repositories/adminRepository.js';
import * as jobs from '../repositories/generationJobRepository.js';
import * as s from '../schemas/adminSchemas.js';
import { cacheKey } from '../services/generationService.js';
import { PROMPT_VERSION } from '../services/generationWorkerService.js';

export async function enqueueTopic({ topicId, sourceText }) {
  const t = await repo.topicForJob(topicId);
  if (!t) throw new HttpError(404, 'not_found');
  if (t.published) throw new HttpError(409, 'unpublish_first');
  const sourceHash = createHash('sha256').update(sourceText).digest('hex');
  const key = cacheKey({ examId: t.exam_id, roleId: t.role_id, topicSlug: t.slug, promptVersion: PROMPT_VERSION, sourceHash });
  const job = await jobs.enqueue({ examId: t.exam_id, roleId: t.role_id, topicSlug: t.slug, topicId: t.id, sourceText, sourceHash, cacheKey: key, maxAttempts: env.GEMINI_MAX_ATTEMPTS });
  return { queued: Boolean(job) };
}
const found = (v) => { if (!v) throw new HttpError(409, 'not_allowed'); return v; };
const route = (fn) => async (req, res) => {
  const out = await fn(req.valid ?? {});
  if (req.method !== 'GET') await repo.audit(req.userId, `${req.method} ${req.path}`);
  res.set('Cache-Control', 'no-store').json(out);
};

export const admin = Router();
admin.use(auth(), async (req, _res, next) => { if (!(await repo.isAdmin(req.userId))) throw new HttpError(403, 'forbidden'); next(); });
admin.get('/overview', route(() => repo.overview()));
admin.post('/exams', validate(s.exam), route(({ body }) => repo.saveExam(body)));
admin.post('/roles', validate(s.role), route(({ body }) => repo.saveRole(body)));
admin.post('/topics', validate(s.topic), route(({ body }) => repo.saveTopic(body)));
admin.get('/topics/:id', validate(s.byId), route(async ({ params }) => found(await repo.topic(params.id))));
admin.put('/topics/:id', validate(s.review), route(async ({ params, body }) => found(await repo.reviewTopic(params.id, body))));
admin.put('/questions/:id', validate(s.question), route(async ({ params, body }) => found(await repo.editQuestion(params.id, body))));
admin.delete('/questions/:id', validate(s.byId), route(async ({ params }) => found(await repo.deleteQuestion(params.id))));
admin.post('/jobs', validate(s.job), route(({ body }) => enqueueTopic(body)));
admin.post('/jobs/:id/retry', validate(s.byId), route(async ({ params }) => found(await repo.retryJob(params.id))));
admin.get('/users', validate(s.search), route(({ query }) => repo.users(query.q)));
admin.post('/users/:id/block', validate(s.block), route(async ({ params, body }) => found(await repo.block(params.id, body.blocked))));
admin.post('/users/:id/access', validate(s.access), route(async ({ params, body }) => found(await repo.setAccess(params.id, body.roleId, body.active))));
