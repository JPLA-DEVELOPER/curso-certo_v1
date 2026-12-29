import { HttpError } from '../config/errors.js';

// API HTTPS da Brevo: não depende das portas SMTP
export function createMailer({ apiKey, from, production, fetchImpl = fetch, print = console.log }) {
  return async ({ to, subject, text, html }) => {
    if (!apiKey || !from) {
      if (production) throw new HttpError(503, 'email_unavailable');
      return print(`[e-mail de desenvolvimento] ${subject}\n${text}`);
    }
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: { name: 'Curso Certo', email: from }, to: [{ email: to }], subject, textContent: text, ...(html && { htmlContent: html }) }),
    });
    if (!res.ok) throw new Error(`Brevo HTTP ${res.status}`);
  };
}
