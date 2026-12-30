import { pool } from '../db/pool.js';

const q = async (sql, args) => (await pool.query(sql, args)).rows;
export const insert = (e) => q(`INSERT INTO events (kind, path, ref, role_id, visitor, user_id, source, medium, campaign) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [e.kind, e.path, e.ref, e.roleId, e.visitor, e.userId, e.source, e.medium, e.campaign]);
export const userByEmail = async (email) => (await q('SELECT id FROM users WHERE lower(email) = lower($1)', [email]))[0]?.id ?? null;

const SINCE = "created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') - make_interval(days => $1 - 1)) AT TIME ZONE 'America/Sao_Paulo'";
// origem = primeira campanha (ou site de referência) vista daquele visitante
const ORIGIN = `origin AS (SELECT DISTINCT ON (visitor) visitor, concat_ws(' / ', coalesce(source, ref, 'direto'), medium, campaign) AS origin
  FROM events WHERE ${SINCE} ORDER BY visitor, (source IS NULL), (ref IS NULL), id)`;
const BUYS = `buys AS (SELECT o.*, (SELECT g.origin FROM events v JOIN origin g USING (visitor)
  WHERE v.kind = 'order' AND v.user_id = o.user_id AND v.role_id = o.role_id ORDER BY v.id DESC LIMIT 1) AS origin FROM orders o WHERE o.${SINCE})`;

export async function report(days) {
  await q("DELETE FROM events WHERE created_at < now() - interval '400 days'");
  const a = [days];
  const [totals] = await q(`SELECT count(*) FILTER (WHERE kind IN ('page','exam','sales','checkout'))::int AS views,
    count(DISTINCT visitor)::int AS visitors, count(*) FILTER (WHERE kind = 'checkout')::int AS checkouts,
    count(DISTINCT visitor) FILTER (WHERE kind = 'checkout')::int AS checkout_people, count(*) FILTER (WHERE kind = 'pay')::int AS pay_clicks,
    (SELECT count(*) FROM orders WHERE ${SINCE})::int AS orders,
    (SELECT count(*) FROM orders WHERE status = 'paid' AND ${SINCE})::int AS paid,
    (SELECT coalesce(sum(amount_cents), 0) FROM orders WHERE status = 'paid' AND ${SINCE})::int AS revenue
    FROM events WHERE ${SINCE}`, a);
  const exams = await q(`WITH v AS (SELECT e.kind, e.visitor, coalesce(x.id, r.exam_id) AS exam_id FROM events e
      LEFT JOIN exams x ON e.kind = 'exam' AND x.slug = e.ref_path LEFT JOIN roles r ON r.id = e.role_id WHERE e.${SINCE}),
    s AS (SELECT r.exam_id, count(*)::int AS paid FROM orders o JOIN roles r ON r.id = o.role_id WHERE o.status = 'paid' AND o.${SINCE} GROUP BY 1)
    SELECT x.title, count(*) FILTER (WHERE v.kind = 'exam')::int AS exam, count(*) FILTER (WHERE v.kind = 'sales')::int AS sales,
      count(*) FILTER (WHERE v.kind = 'checkout')::int AS checkout, count(*) FILTER (WHERE v.kind = 'pay')::int AS pay, coalesce(max(s.paid), 0) AS paid
    FROM v JOIN exams x ON x.id = v.exam_id LEFT JOIN s ON s.exam_id = x.id GROUP BY x.id, x.title ORDER BY exam + 0 DESC`
    .replace('e.ref_path', "split_part(e.path, '/', 3)").replace('ORDER BY exam + 0 DESC', 'ORDER BY count(*) DESC'), a);
  const pages = await q(`SELECT path, count(*)::int AS views, count(DISTINCT visitor)::int AS visitors FROM events
    WHERE kind IN ('page','exam','sales','checkout') AND ${SINCE} GROUP BY path ORDER BY views DESC LIMIT 30`, a);
  const origins = await q(`WITH ${ORIGIN}, ${BUYS},
    t AS (SELECT g.origin, count(DISTINCT g.visitor)::int AS visitors, count(DISTINCT g.visitor) FILTER (WHERE e.kind = 'checkout')::int AS checkout
      FROM origin g JOIN events e USING (visitor) GROUP BY 1)
    SELECT t.*, (SELECT count(*) FROM buys b WHERE b.status = 'paid' AND b.origin = t.origin)::int AS paid FROM t ORDER BY visitors DESC LIMIT 30`, a);
  const people = await q(`WITH ${ORIGIN}, ${BUYS}, p AS (
      SELECT user_id, role_id, status, origin, created_at FROM buys
      UNION ALL SELECT e.user_id, e.role_id, 'visitou', g.origin, max(e.created_at) FROM events e JOIN origin g USING (visitor)
        WHERE e.kind = 'checkout' AND e.user_id IS NOT NULL AND e.${SINCE}
          AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = e.user_id AND o.role_id = e.role_id)
        GROUP BY 1, 2, 4)
    SELECT p.status, p.origin, p.created_at, u.name, u.email, concat_ws(' · ', x.title, r.title) AS course
    FROM p JOIN users u ON u.id = p.user_id LEFT JOIN roles r ON r.id = p.role_id LEFT JOIN exams x ON x.id = r.exam_id
    ORDER BY p.created_at DESC LIMIT 500`, a);
  return { totals, exams, pages, origins, people };
}
