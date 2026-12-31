import { accounts } from '../services/authService.js';
import * as catalog from '../services/catalogService.js';
import { progress } from '../services/progressService.js';
import * as files from '../repositories/fileRepository.js';
import { forTopic } from '../repositories/promptRepository.js';
import * as progressRepo from '../repositories/progressRepository.js';
import * as catalogRepo from '../repositories/catalogRepository.js';
import * as userRepo from '../repositories/userRepository.js';
import { readToken } from '../middlewares/auth.js';

const cookie = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 864e5 });
const open = (req, res, token) => {
  res.cookie('sid', token, cookie());
  res.json(req.valid.body.client === 'app' ? { token } : { ok: true }); // a web nunca recebe o token em JS
};
export const login = async (req, res) => open(req, res, await accounts.login(req.valid.body));
export const consumeLink = async (req, res) => open(req, res, await accounts.consumeLink(req.valid.body.token));
export async function requestLink(req, res) {
  await accounts.requestLink(req.valid.body);
  res.status(202).json({ ok: true });
}
export async function setPassword(req, res) {
  await accounts.setPassword(readToken(req), req.valid.body.password);
  res.json({ ok: true });
}
export async function logout(req, res) {
  await accounts.logout(readToken(req));
  res.clearCookie('sid').json({ ok: true });
}
export async function me(req, res) {
  const user = req.userId ? await accounts.profile(req.userId) : null;
  res.set('Cache-Control', 'no-store').json({ authenticated: Boolean(user), email: user?.email, has_password: user?.has_password, is_admin: Boolean(user?.is_admin), name: user?.name, phone: user?.phone, state: user?.state });
}
export const exam = async (req, res) => res.json(await catalog.exam(req.valid.params.slug));
export async function topic(req, res) {
  const lesson = await catalog.topic(req.userId, req.valid.params.id); // recusa antes de listar os materiais
  const [list, prompt, navigation] = await Promise.all([
    files.list(lesson.id),
    forTopic(lesson.id),
    catalogRepo.lessonNavigation(req.userId ?? null, lesson, req.valid.query.roleId),
  ]);
  res.set('Cache-Control', 'private, no-store').json({ ...lesson, files: list, color: prompt?.color, navigation, status: req.userId ? await progressRepo.topicStatus(req.userId, lesson.id) : null });
}
export const answer = async (req, res) => res.json(await progress.answer(req.userId, req.valid.body));
export const errorBook = async (req, res) => res.json({ data: await progress.errorBook(req.userId, req.valid.query) });
export async function removeError(req, res) {
  await progress.remove(req.userId, req.valid.params.questionId);
  res.status(204).end();
}

export async function saveProfile(req, res) {
  await userRepo.saveProfile(req.userId, req.valid.body);
  res.json({ ok: true });
}

export async function setStatus(req, res) {
  const { id } = req.valid.params;
  await catalog.topic(req.userId, id); // 403 se não tiver acesso
  await progressRepo.setTopicStatus(req.userId, id, req.valid.body.status);
  res.json({ ok: true });
}
