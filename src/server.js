import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';
import { createApp } from './app.js';
import { enqueueTopic } from './routes/admin.js';
import { resume } from './services/taskQueue.js';
import { startAuto } from './services/autoLessons.js';

if (!env.IP_HASH_SECRET) throw new Error('IP_HASH_SECRET ausente');
// Promove o dono sem precisar de terminal. O login continua exigindo acesso ao e-mail ou a senha
const adminEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
if (adminEmail?.includes('@')) {
  await pool.query("INSERT INTO users (email, role) VALUES ($1,'admin') ON CONFLICT ((lower(email))) DO UPDATE SET role = 'admin'", [adminEmail]);
  logger.info('administrador definido por ADMIN_EMAIL');
}
const server = createApp().listen(env.PORT, () => logger.info({ port: env.PORT, publicUrl: env.PUBLIC_URL }, 'servidor iniciado'));

startAuto(enqueueTopic);
resume().catch((err) => logger.error({ err }, 'fila de IA não retomada'));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    logger.info({ signal }, 'encerrando');
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
