import { HttpError } from '../config/errors.js';
import { accounts } from '../services/authService.js';

// Web usa cookie HttpOnly; o app Android usará Authorization: Bearer
export const readToken = (req) =>
  /^Bearer ([\w-]+)$/.exec(req.get('authorization') ?? '')?.[1] ?? /(?:^|; )sid=([\w-]+)/.exec(req.get('cookie') ?? '')?.[1];

export const auth = ({ required = true } = {}) => async (req, _res, next) => {
  const token = readToken(req);
  const session = token ? await accounts.session(token) : null;
  req.userId = session?.user_id ?? null;
  req.isAdmin = Boolean(session?.is_admin);
  if (required && !req.userId) throw new HttpError(401, 'unauthenticated');
  next();
};
