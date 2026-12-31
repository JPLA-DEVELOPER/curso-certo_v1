import { HttpError } from '../config/errors.js';
import * as repo from '../repositories/studentRepository.js';
import { percent } from '../services/progressService.js';

const fresh = (res) => res.set('Cache-Control', 'private, no-store');
const owned = async (userId, roleId) => {
  const c = await repo.course(userId, roleId);
  if (!c) throw new HttpError(403, 'locked');
  return c;
};

export function summarize(lessons) {
  const sum = (key) => lessons.reduce((n, l) => n + l[key], 0);
  const done = lessons.filter((l) => l.status === 'concluido').length;
  const stats = { lessons: lessons.length, done, percent: percent(done, lessons.length), questions: sum('questions'), answered: sum('answered'),
    correct: sum('correct'), accuracy: percent(sum('correct'), sum('answered')), errors: sum('errors'), due: sum('due') };
  const disciplines = [...Map.groupBy(lessons, (l) => l.discipline)].map(([discipline, list]) => ({
    discipline, done: list.filter((l) => l.status === 'concluido').length,
    lessons: list.map(({ id, title, published_at, status, questions, answered }, i) => ({ id, num: i + 1, title, published_at, status, questions, answered })),
  }));
  return { stats, disciplines };
}

export const list = async (req, res) => fresh(res).json({ data: await repo.courses(req.userId) });
export async function detail(req, res) {
  const { id } = req.valid.params;
  const course = await owned(req.userId, id);
  fresh(res).json({ course, ...summarize(await repo.lessons(req.userId, id)) });
}
export const questions = (kind) => async (req, res) => {
  const { id } = req.valid.params;
  const course = await owned(req.userId, id);
  fresh(res).json({ course, data: await repo.questions(req.userId, id, kind) });
};

export async function reviews(req, res) {
  const courses = await Promise.all((await repo.courses(req.userId)).map(async (c) => ({ role_id: c.role_id, role: c.role,
    lessons: (await repo.lessons(req.userId, c.role_id)).filter((l) => l.due).map(({ id, title, discipline, due }) => ({ id, title, discipline, due })) })));
  fresh(res).json({ settings: await repo.settings(req.userId), courses, total: courses.reduce((n, c) => n + c.lessons.reduce((m, l) => m + l.due, 0), 0) });
}
export async function saveReviews(req, res) {
  await repo.saveSettings(req.userId, req.valid.body);
  res.json({ ok: true });
}

export async function cards(req, res) {
  const { id } = req.valid.params;
  const course = await owned(req.userId, id);
  fresh(res).json({ course, data: await repo.cards(req.userId, id) });
}
export async function gradeCard(req, res) {
  const topicId = Number(req.body?.topicId);
  const front = String(req.body?.front ?? '');
  if (!Number.isInteger(topicId) || topicId < 1 || !front || front.length > 2000) throw new HttpError(400, 'validation_error');
  await repo.gradeCard(req.userId, topicId, front, req.body.knew === true);
  res.json({ ok: true });
}
