import { pool } from '../db/pool.js';
export async function hit(key, windowSeconds) {
  const { rows: [row] } = await pool.query(
    `INSERT INTO rate_limits (key, window_start)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2::int) * $2::int))
     ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limits.hits + 1
     RETURNING hits, window_start`,
    [key, windowSeconds],
  );
  // limpeza oportunista, sem depender de timer em memória
  if (Math.random() < 0.01) await pool.query("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
  return { hits: row.hits, windowStart: row.window_start };
}
