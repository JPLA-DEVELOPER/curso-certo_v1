import { accounts } from '../services/authService.js';
import { readToken } from '../middlewares/auth.js';
import { HttpError } from '../config/errors.js';
import * as files from '../repositories/fileRepository.js';
import { topicFor } from '../repositories/catalogRepository.js';
import { isAdmin } from '../repositories/adminRepository.js';
import { r2Origin, r2Url } from '../services/r2.js';

// mesmo controle de acesso da aula; o administrador também vê rascunhos
export async function serveFile(req, res) {
  const file = /^\d{1,15}$/.test(req.params.id) && (await files.find(req.params.id));
  if (!file) throw new HttpError(404, 'not_found');
  const token = readToken(req);
  const userId = token ? await accounts.userOf(token) : null;
  if (!(userId && (await isAdmin(userId))) && !(await topicFor(userId, file.topic_id))?.allowed) throw new HttpError(403, 'locked');
  res.set('Cache-Control', 'private, no-store');
  if (file.storage_key) {
    if (!r2Origin) throw new HttpError(404, 'not_found');
    return res.redirect(r2Url('GET', file.storage_key, 7200));
  }
  if (!file.data) throw new HttpError(404, 'not_found');
  res.set({ 'Content-Type': file.mime, 'Accept-Ranges': 'bytes', 'Content-Disposition': 'inline' });
  // página enviada roda isolada: sem acesso a cookies, à sessão ou à API do site
  if (file.mime === 'text/html') {
    res.set('Content-Type', 'text/html; charset=utf-8').set('Content-Security-Policy',
      "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: https:; font-src data: https:; media-src data: https:; frame-ancestors 'self'");
    return res.send(file.data);
  }
  const range = req.range(file.data.length); // necessário para avançar áudio e vídeo (Safari exige)
  if (Array.isArray(range) && range.type === 'bytes') {
    const [{ start, end }] = range;
    return res.status(206).set('Content-Range', `bytes ${start}-${end}/${file.data.length}`).send(file.data.subarray(start, end + 1));
  }
  res.send(file.data);
}
