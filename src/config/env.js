import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  ADMIN_EMAIL: z.string().optional(), // este e-mail vira administrador ao iniciar o servidor
  CONTACT_EMAIL: z.string().optional(), // aparecem na página Contato
  CONTACT_WHATSAPP: z.string().optional(), // com DDI e DDD, ex.: 5588999999999
  SELLER_NAME: z.string().optional(), // nome ou razão social (política de privacidade)
  SELLER_DOC: z.string().optional(), // CPF ou CNPJ
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  DATABASE_URL_DIRECT: z.string().url().optional(),
  DB_SSL: z.enum(['true', 'false']).default('true'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  IP_HASH_SECRET: z.string().min(32).optional(), // exigido pelo servidor, não pelo worker
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(12000),
  GEMINI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  PUBLIC_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(), // preenchida pelo próprio Render
  MP_ACCESS_TOKEN: z.string().optional(),
  MP_WEBHOOK_SECRET: z.string().optional(),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().email().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Só os nomes das variáveis: nunca registrar valores
  throw new Error(`Variáveis de ambiente inválidas: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
}
const data = parsed.data;
// Só a origem (sem barra final nem caminho): um PUBLIC_URL como ".../app" quebrava o link do e-mail.
// Valor de exemplo ou vazio: usa o endereço informado pelo Render.
const site = data.PUBLIC_URL && !data.PUBLIC_URL.includes('seu-app.onrender.com') ? data.PUBLIC_URL : data.RENDER_EXTERNAL_URL;
export const env = { ...data, PUBLIC_URL: site ? new URL(site).origin : undefined };
