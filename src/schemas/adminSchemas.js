import { z } from 'zod';
const id = z.coerce.number().int().positive();
const str = (max = 200) => z.string().trim().min(1).max(max);
const slug = z.string().regex(/^[a-z0-9-]{1,120}$/);
const opt = (schema) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable());
const bool = z.preprocess((v) => v === true || v === 'true' || v === 'on', z.boolean());
const body = (shape) => ({ body: z.object(shape).strict() });
const withId = (shape) => ({ params: z.object({ id }), body: z.object(shape).strict() });

export const byId = { params: z.object({ id }) };
export const search = { query: z.object({ q: z.string().max(100).default('') }) };
export const exam = body({ slug, title: str(), city: str(), state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/), board: opt(str()), exam_date: opt(z.string().date()),
  notice_url: opt(z.string().url().startsWith('https://')), published: bool });
export const role = body({ level: z.enum(['fundamental_incompleto', 'fundamental', 'medio', 'superior', '']).optional(), examId: id, slug, title: str(), price_cents: id, valid_until: opt(z.string().datetime({ offset: true })) });
const level = z.enum(['fundamental_incompleto', 'fundamental', 'medio', 'superior', '']);
export const topicIds = body({ ids: z.array(id).min(1).max(200), level: level.optional(), examId: id.optional(), roleId: opt(id).optional() });
export const topic = body({ level: level.optional(), id: id.optional(), position: opt(z.coerce.number().int().min(1).max(999)).optional(), examId: id, roleId: opt(id), discipline: str(), slug, title: str(), is_free_sample: bool });
export const review = withId({ content_md: str(60000), source_note: str(500), published: bool, is_free_sample: bool });
export const question = withId({ statement: str(2000), answer: z.enum(['A', 'B', 'C', 'D', 'E']), comment: str(2000) });
// o texto-base vai para a IA: recusa e-mail e CPF colados por engano
export const job = body({ topicId: id, instructions: str(10000).optional(), sourceText: z.string().trim().max(30000).default('').refine((s) => !/[\w.+-]+@[\w-]+\.\w+|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(s), 'remova e-mails e CPFs do texto-base') });
export const block = withId({ blocked: bool });
export const access = withId({ roleId: id, active: bool });
export const lookup = body({ kind: z.enum(['board', 'role', 'discipline']), value: str(120) });
export const newQuestion = withId({ kind: z.enum(['certo_errado', 'multipla_escolha']), statement: str(2000), comment: str(2000),
  options: z.array(z.object({ key: z.enum(['A', 'B', 'C', 'D', 'E']), text: str(600) })).min(2).max(5).nullable(), answer: z.enum(['A', 'B', 'C', 'D', 'E']) });
newQuestion.body = newQuestion.body.refine((q) => (q.kind === 'certo_errado' ? !q.options && ['C', 'E'].includes(q.answer) : q.options?.some((o) => o.key === q.answer)),
  { path: ['answer'], message: 'o gabarito precisa ser uma das alternativas' });
export const newFile = withId({ title: str(150), youtube: z.string().max(300).optional(), size: z.number().int().positive().max(500 * 1024 * 1024).optional(),
  mime: z.enum(['video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/wav', 'application/pdf', 'text/html']).optional() });
export const lessonStyle = body({ style: z.string().trim().max(8000) });
export const prompt = body({ discipline: str(), instructions: z.string().trim().max(10000).default(''), color: z.string().regex(/^#[0-9a-f]{6}$/i) });
// modelos que o administrador pode escolher no painel
export const MODELS = ['gemini-helium', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
export const aiModel = body({ model: z.enum(['', ...MODELS]) });
export const promptKey = body({ discipline: str() });
export const newSource = withId({ title: str(150).optional(), url: z.string().url().max(1000).optional(), text: z.string().trim().min(1).max(60000).optional() });
export const editUser = withId({ name: z.string().trim().max(120), phone: z.string().trim().max(20), state: z.string().regex(/^([A-Z]{2})?$/) });
