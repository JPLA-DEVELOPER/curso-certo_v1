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
