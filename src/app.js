import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { requestLog, errorHandler } from './middlewares/common.js';
import { router } from './routes/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // proxy do Render
  app.use(helmet(), requestLog, express.json({ limit: '100kb' }), express.static(fileURLToPath(new URL('../public', import.meta.url))), router);
  app.get('/admin', (_req, res) => res.redirect('/admin.html'));
  // Página aberta por um endereço errado volta ao início; o navegador mantém o "#/link/..."
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') && req.accepts(['json', 'html']) === 'html' ? res.redirect('/') : next()));
  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));
  app.use(errorHandler);
  return app;
}
