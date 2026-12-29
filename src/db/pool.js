import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

pg.types.setTypeParser(20, Number); // bigint como número (ids cabem com folga)

// Compatível com o pooler do Neon: sem SET de sessão, "options" ou prepared statements nomeados
export function createPool(connectionString, max = env.DB_POOL_MAX) {
  const url = new URL(connectionString);
  url.searchParams.delete('sslmode'); // o SSL é definido abaixo
  url.searchParams.delete('channel_binding');
  const pool = new pg.Pool({
    connectionString: url.toString(),
    ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
    max,
    // abrir conexão com o Neon custa várias idas e vindas: mantém aberta entre um clique e outro
    idleTimeoutMillis: 4 * 60_000,
    keepAlive: true,
    connectionTimeoutMillis: 15_000, // tempo para o Neon sair do autosuspend
  });
  // Sem este handler, uma conexão ociosa encerrada pelo Neon derruba o processo
  pool.on('error', (err) => logger.warn({ err }, 'conexão ociosa encerrada'));
  return pool;
}

export const pool = createPool(env.DATABASE_URL);

export async function withTransaction(fn, db = pool) {
  const client = await db.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch((e) => { broken = e; });
    throw err;
  } finally {
    client.release(broken);
  }
}
