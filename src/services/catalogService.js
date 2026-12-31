import { HttpError } from '../config/errors.js';
import * as repo from '../repositories/catalogRepository.js';

export function buildTree({ exam, roles, topics }) {
  const tree = (list) => [...Map.groupBy(list, (t) => t.discipline)].map(([discipline, items]) => ({
    discipline, topics: items.map(({ id, title, published_at, is_free_sample }, i) => ({ id, title, num: i + 1, published_at, is_free_sample })),
  }));
  const { id, ...edital } = exam;
  return { edital, roles: roles.map((r) => ({ ...r, disciplines: tree(topics.filter((t) => t.role_id === null || t.role_id === r.id)) })) };
}
export async function exam(slug) {
  const data = await repo.examBySlug(slug);
  if (!data) throw new HttpError(404, 'not_found');
  return buildTree(data);
}
export function createTopicReader(catalog = repo) {
  return async (userId, topicId) => {
    const t = await catalog.topicFor(userId, topicId);
    if (!t) throw new HttpError(404, 'not_found');
    if (!t.allowed) throw new HttpError(403, 'locked');
    return { id: t.id, exam_id: t.exam_id, discipline: t.discipline, title: t.title, summary_md: t.content_md, flashcards_json: t.flashcards_json, references_json: t.references_json, is_free_sample: t.is_free_sample, role_id: t.role_id, questions: await catalog.questionsOf(t.id) };
  };
}
export const topic = createTopicReader();
