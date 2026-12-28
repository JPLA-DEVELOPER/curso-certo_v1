import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/pool.js';
import { createApp } from './app.js';

if (!env.IP_HASH_SECRET) throw new Error('IP_HASH_SECRET ausente');
const server = createApp().listen(env.PORT, () => logger.info({ port: env.PORT, publicUrl: env.PUBLIC_URL }, 'servidor iniciado'));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    logger.info({ signal }, 'encerrando');
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
