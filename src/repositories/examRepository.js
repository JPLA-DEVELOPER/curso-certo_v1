import { pool } from '../db/pool.js';
async function listRaw({ state, limit, offset }) {
  const { rows } = await pool.query(
    `SELECT slug, title, city, state, board, exam_date, EXISTS (SELECT 1 FROM exam_images i WHERE i.exam_id = exams.id) AS has_image,
     (SELECT content FROM exam_pages p WHERE p.exam_id = exams.id AND p.published) AS page FROM exams
     WHERE published AND ($1::text IS NULL OR state = $1)
     ORDER BY exam_date NULLS LAST, id LIMIT $2 OFFSET $3`,
    [state ?? null, limit, offset],
  );
  return rows;
}

// total de vagas e maior salário, tirados da página publicada do concurso
const count = (v) => Number(String(v ?? '').replace(/\./g, '').match(/\d+/)?.[0] ?? 0);
const money = (v) => Math.max(0, ...(String(v ?? '').match(/\d{1,3}(\.\d{3})+(,\d{2})?|\d+(,\d{2})?/g) ?? []).map((n) => Number(n.replace(/\./g, '').replace(',', '.'))).filter((n) => n >= 500));
export const summarize = ({ page, ...exam }) => {
  const roles = page?.all_roles?.length ? page.all_roles : page?.roles ?? [];
  const total = page?.info?.find((i) => /total de vagas|^vagas/i.test(i.label))?.value;
  const vacancies = count(total) || roles.reduce((sum, r) => sum + count(r.vacancies), 0);
  const salary = Math.max(0, ...[...(page?.all_roles ?? []), ...(page?.roles ?? [])].map((r) => money(r.salary)));
  return { ...exam, vacancies: vacancies || null, max_salary: salary || null };
};
export const listPublished = async (options) => (await listRaw(options)).map(summarize);
