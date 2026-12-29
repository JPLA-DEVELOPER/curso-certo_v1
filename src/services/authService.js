import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from '../config/errors.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import * as userRepo from '../repositories/userRepository.js';
import { email } from './emailTemplate.js';
import { createMailer } from './emailClient.js';

const derive = promisify(scrypt);
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
export async function hashPassword(password, salt = randomBytes(16)) {
  return `${salt.toString('hex')}:${(await derive(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 64), Buffer.from(key, 'hex'));
}

export function createAuthService({
  users = userRepo,
  publicUrl = env.PUBLIC_URL ?? (env.NODE_ENV === 'production' ? null : `http://localhost:${env.PORT}`),
  mail = createMailer({ apiKey: env.EMAIL_API_KEY, from: env.EMAIL_FROM, production: env.NODE_ENV === 'production' }),
} = {}) {
  async function sendLink(user, { minutes = 30, purchase = false } = {}) {
    if (!publicUrl) throw new HttpError(503, 'email_unavailable'); // nunca montar o link pelo header Host
    if (!purchase && (await users.recentTokens(user.id)) >= 3) return; // evita inundar a caixa de alguém
    const token = newToken();
    await users.createToken(tokenHash(token), user.id, minutes);
    const first = !(await users.findById?.(user.id))?.has_password;
    const kind = purchase ? {
      subject: 'Pagamento confirmado: seu curso está liberado', title: 'Seu curso está liberado!',
      lines: ['Recebemos o seu pagamento. Bons estudos!', first ? 'Entre pelo botão abaixo e crie a sua senha.' : 'Entre pelo botão abaixo.'], button: 'Acessar meu curso',
    } : first ? {
      subject: 'Seu primeiro acesso ao Curso Certo', title: 'Boas-vindas ao Curso Certo',
      lines: ['Este é o seu primeiro acesso. Entre pelo botão abaixo e crie a sua senha.'], button: 'Fazer primeiro acesso',
    } : {
      subject: 'Redefinição de senha do Curso Certo', title: 'Vamos criar uma nova senha',
      lines: ['Recebemos um pedido de recuperação de acesso para esta conta.'], button: 'Redefinir minha senha',
    };
    await mail({
      to: user.email,
      subject: kind.subject,
      // no fragmento (#) o token não aparece em logs de servidor
      ...email({ ...kind, base: publicUrl, url: `${publicUrl}/#/link/${token}${first ? '' : '/redefinir'}`,
        note: `O link vale uma vez, por ${purchase ? '24 horas' : '30 minutos'}. Se você não pediu, ignore este e-mail: nada muda na sua conta.` }),
    });
  }
  return {
    sendLink,
    async requestLink({ email }) {
      const user = await users.ensure(email);
      // sem await: a resposta é igual e igualmente rápida para qualquer e-mail
      sendLink(user).catch((err) => logger.error({ err, userId: user.id }, 'falha ao enviar link'));
    },
    async sendPurchaseLink(userId) {
      await sendLink(await users.findById(userId), { minutes: 1440, purchase: true });
    },
    async consumeLink(token) {
      const session = newToken();
      if (!(await users.consumeToken(tokenHash(token), tokenHash(session)))) throw new HttpError(400, 'invalid_link');
      return session;
    },
    async login({ email, password }) {
      const user = await users.findByEmail(email);
      if (!user?.password_hash || !user.email_verified_at || !(await checkPassword(password, user.password_hash))) throw new HttpError(401, 'invalid_credentials');
      const token = newToken();
      await users.createSession(tokenHash(token), user.id, false);
      return token;
    },
    // criar ou trocar a senha exige ter entrado por link há pouco
    async setPassword(token, password) {
      const session = await users.findSession(tokenHash(token));
      if (!session?.fresh) throw new HttpError(403, 'recent_link_required');
      await users.setPassword(session.user_id, await hashPassword(password), tokenHash(token));
    },
    session: (token) => users.findSession(tokenHash(token)),
    userOf: async (token) => (await users.findSession(tokenHash(token)))?.user_id ?? null,
    profile: (userId) => users.findById(userId),
    logout: (token) => users.deleteSession(tokenHash(token)),
  };
}
export const accounts = createAuthService();
