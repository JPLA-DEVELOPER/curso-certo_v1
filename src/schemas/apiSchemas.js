import { z } from 'zod';
const id = z.coerce.number().int().positive();
const email = z.string().trim().toLowerCase().email().max(254);
const client = z.enum(['web', 'app']).default('web');
const password = z.string().min(8).max(128);
export const credentials = { body: z.object({ email, password, client }).strict() };
export const linkRequest = { body: z.object({ email }).strict() };
export const linkConsume = { body: z.object({ token: z.string().regex(/^[\w-]{43}$/), client }).strict() };
export const newPassword = { body: z.object({ password }).strict() };
const personName = z.string().trim().min(3).max(120);
const phone = z.string().transform((v) => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,13}$/));
export const profile = { body: z.object({ name: personName, phone, state: z.string().regex(/^[A-Z]{2}$/) }).strict() };
export const bySlug = { params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,120}$/) }) };
export const byId = { params: z.object({ id }) };
export const topic = { params: z.object({ id }), query: z.object({ roleId: id.optional() }).strict() };
export const byQuestion = { params: z.object({ questionId: id }) };
export const answer = { body: z.object({
  questionId: z.number().int().positive(),
  roleId: z.number().int().positive(),
  answer: z.enum(['A', 'B', 'C', 'D', 'E']),
  confidence: z.enum(['certeza', 'duvida', 'chute']),
  clientId: z.string().uuid(),
}).strict() };
export const paging = { query: z.object({ page: id.max(1000).default(1), limit: id.max(50).default(20) }).strict() };
const claim = z.string().regex(/^[\w-]{32,128}$/);
export const checkout = { body: z.object({ email: z.string().trim().toLowerCase().email().max(254), roleId: z.number().int().positive(), claim, name: personName.optional(), phone: phone.optional() }).strict() };
export const orderStatus = { body: z.object({ orderId: z.string().uuid(), claim }).strict() };
export const topicStatus = { params: byId.params, body: z.object({ status: z.enum(['pendente', 'em_andamento', 'concluido']) }).strict() };
export const syllabusMarks = { params: byId.params, body: z.object({ marks: z.record(z.string().regex(/^[a-z0-9]{1,8}$/), z.number().int().min(1).max(7))
  .refine((m) => Object.keys(m).length <= 3000) }).strict() };
export const reviewSettings = { body: z.object({ days: z.number().int().min(1).max(365), limit: z.number().int().min(1).max(500), include: z.array(z.enum(['todas', 'erradas', 'duvida', 'chute'])).min(1) }).strict() };
