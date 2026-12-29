import { Router } from 'express';
import { env } from '../config/env.js';
import * as health from '../controllers/healthController.js';
import * as exams from '../controllers/examController.js';
import * as api from '../controllers/apiController.js';
import { auth } from '../middlewares/auth.js';
import { memoryHit } from '../middlewares/memoryStore.js';
import * as student from '../controllers/studentController.js';
import { validate } from '../middlewares/validate.js';
import { rateLimit } from '../middlewares/rateLimit.js';
import { hit } from '../repositories/rateLimitRepository.js';
import { noticeBySlug } from '../repositories/catalogRepository.js';
import { HttpError } from '../config/errors.js';
import { serveFile } from './files.js';
import * as pages from '../repositories/pageRepository.js';
import { landing } from './landing.js';
import { listExams } from '../schemas/examSchemas.js';
import { admin } from './admin.js';
import * as s from '../schemas/apiSchemas.js';
import * as checkout from '../controllers/checkoutController.js';
import { payments } from '../services/paymentService.js';
import { createWebhookHandler } from '../webhooks/mercadopago.js';

const limiter = (name, limit, windowSeconds, failClosed, store = hit) => rateLimit({ name, limit, windowSeconds, failClosed, store, secret: env.IP_HASH_SECRET });
const general = limiter('api', 120, 60, false, memoryHit);
const sensitive = limiter('auth', 10, 600, true);

export const router = Router();
router.get('/health', health.live);
router.get('/health/db', limiter('health-db', 10, 60), health.ready);
router.use('/api', general);
router.use('/api/admin', admin);
router.get('/api/exams', validate(listExams), exams.list);
router.get('/api/exams/:slug', validate(s.bySlug), api.exam);
router.get('/oferta/:id', landing);
router.get('/api/site', (_req, res) => res.json({ seller: env.SELLER_NAME, document: env.SELLER_DOC, email: env.CONTACT_EMAIL, whatsapp: env.CONTACT_WHATSAPP?.replace(/\D/g, '') }));
router.get('/api/exams/:slug/page', validate(s.bySlug), async (req, res) => res.json({ content: (await pages.published(req.valid.params.slug))?.content ?? null }));
router.get('/api/exams/:slug/image', validate(s.bySlug), async (req, res) => {
  const image = await pages.image(req.valid.params.slug);
  if (!image) throw new HttpError(404, 'not_found');
  res.set('Cache-Control', 'public, max-age=300').type(image.mime).send(image.data);
});
router.get('/api/exams/:slug/edital', validate(s.bySlug), async (req, res) => {
  const file = await noticeBySlug(req.valid.params.slug);
  if (!file) throw new HttpError(404, 'not_found');
  res.attachment(file.filename).type('application/pdf').send(file.data);
});
router.post('/api/auth/request-link', sensitive, validate(s.linkRequest), api.requestLink);
router.post('/api/auth/consume-link', limiter('link', 20, 600, true), validate(s.linkConsume), api.consumeLink);
router.post('/api/auth/password', auth(), sensitive, validate(s.newPassword), api.setPassword);
router.put('/api/auth/profile', auth(), validate(s.profile), api.saveProfile);
router.post('/api/auth/login', sensitive, validate(s.credentials), api.login);
router.post('/api/auth/logout', auth(), api.logout);
router.get('/api/auth/me', auth({ required: false }), api.me);
router.get('/api/files/:id', serveFile);
router.get('/api/topics/:id', auth({ required: false }), validate(s.byId), api.topic);
router.post('/api/progress/answer', auth(), validate(s.answer), api.answer);
router.get('/api/error-book', auth(), validate(s.paging), api.errorBook);
router.delete('/api/error-book/:questionId', auth(), validate(s.byQuestion), api.removeError);

router.get('/api/my/courses', auth(), student.list);
router.get('/api/my/courses/:id', auth(), validate(s.byId), student.detail);
router.get('/api/my/courses/:id/errors', auth(), validate(s.byId), student.questions('erros'));
router.get('/api/my/courses/:id/reviews', auth(), validate(s.byId), student.questions('revisao'));

router.post('/api/checkout/pix', limiter('checkout', 8, 600, true), validate(s.checkout), checkout.pix);
router.post('/api/checkout/status', validate(s.orderStatus), checkout.status);
router.post('/webhooks/mercadopago', limiter('webhook', 600, 60), createWebhookHandler({ service: payments }));
