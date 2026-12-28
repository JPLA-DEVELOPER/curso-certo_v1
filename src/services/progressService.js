import { HttpError } from '../config/errors.js';
import { withTransaction } from '../db/pool.js';
import * as catalogRepo from '../repositories/catalogRepository.js';
import * as progressRepo from '../repositories/progressRepository.js';

export const percent = (done, total) => (total ? Math.round((100 * done) / total) : 0);

export function createProgressService({ repo = progressRepo, catalog = catalogRepo, tx = withTransaction } = {}) {
  return {
    answer: (userId, { questionId, roleId, answer, confidence, clientId }) => tx(async (db) => {
      const q = await repo.question(questionId, db);
      const topic = q && (await catalog.topicFor(userId, q.topic_id, db));
      if (!topic) throw new HttpError(404, 'not_found');
      if (!topic.allowed) throw new HttpError(403, 'locked');
      if (!(await repo.roleBelongs(roleId, topic.exam_id, db)) || (topic.role_id && topic.role_id !== roleId)) throw new HttpError(400, 'invalid_role');
      await repo.lockTopic(userId, q.topic_id, db);
      let correct = q.answer === answer;
      const fresh = await repo.insertAttempt({ userId, questionId, answer, correct, confidence, clientId }, db);
      let state;
      if (fresh) {
        state = await repo.saveState(userId, questionId, correct, db);
        await repo.refreshTopic(userId, q.topic_id, db);
      } else { // reenvio: devolve o resultado original sem contar de novo
        const old = await repo.attemptByClientId(userId, clientId, db);
        if (old.question_id !== questionId) throw new HttpError(409, 'client_id_reused');
        correct = old.correct;
        state = await repo.state(userId, questionId, db);
      }
      const { done, total } = await repo.roleCounts(userId, roleId, db);
      return { correct, answer: q.answer, comment: q.comment, in_error_book: state.in_error_book, role_completion_percent: percent(done, total) };
    }),
    errorBook: (userId, { page, limit }) => repo.errorBook(userId, limit, (page - 1) * limit),
    async remove(userId, questionId) {
      const state = await repo.state(userId, questionId);
      if (!state?.in_error_book) throw new HttpError(404, 'not_found');
      if (!state.last_correct) throw new HttpError(409, 'answer_correctly_first');
      await repo.removeFromBook(userId, questionId);
    },
  };
}
export const progress = createProgressService();
