import { readdir, readFile } from 'node:fs/promises';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { createPool, withTransaction } from './pool.js';

const dir = new URL('../../migrations/', import.meta.url);
const db = createPool(env.DATABASE_URL_DIRECT ?? env.DATABASE_URL, 1);
try {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  await withTransaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(727001)'); // um deploy por vez
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of files) {
      const { rowCount } = await tx.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name]);
      if (rowCount) continue;
      await tx.query(await readFile(new URL(name, dir), 'utf8'));
      await tx.query('INSERT INTO schema_migrations(name) VALUES($1)', [name]);
      logger.info({ migration: name }, 'migration aplicada');
    }
  }, db);
} catch (err) {
  logger.error({ err }, 'falha na migration');
  process.exitCode = 1;
} finally {
  await db.end();
}
