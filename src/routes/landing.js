import { record } from './metrics.js';
import { pool } from '../db/pool.js';
import { owns } from '../repositories/paymentRepository.js';
import { accounts } from '../services/authService.js';
import { readToken } from '../middlewares/auth.js';
import { isAdmin } from '../repositories/adminRepository.js';
import * as repo from '../repositories/landingRepository.js';
import { env } from '../config/env.js';

const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// HTML pronto no servidor: as redes sociais leem título e imagem sem executar JavaScript
export async function landing(req, res) {
  const role = /^\d{1,15}$/.test(req.params.id) && (await repo.role(req.params.id));
  const token = readToken(req);
  const userId = req.query.previa && token ? await accounts.userOf(token) : null;
  const preview = Boolean(userId && (await isAdmin(userId)));
  if (!role?.content || (!preview && !(role.published && role.exam_published && role.role_published))) return res.redirect('/#/concursos');
  const c = role.content;
  const lessons = await repo.lessons(role.id);
  const image = role.has_image ? `/api/exams/${h(role.slug)}/image` : '/icon-512.png';
  const sid = readToken(req);
  const viewer = sid ? await accounts.userOf(sid) : null;
  const owned = viewer ? await owns(viewer, role.id, pool) : null;
  record(req, { kind: 'sales', path: `/oferta/${role.id}`, roleId: Number(role.id), utm: req.query, referrer: req.get('referer'), userId: viewer });
  const price = (role.price_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const buy = owned ? `<a class="btn" href="/#/curso/${role.id}">Acessar meu curso</a>` : lessons.length ? `<a class="btn" href="/#/comprar/${role.id}">Quero começar por ${price}</a>` : '<p><b>Curso em preparação.</b></p>';
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(c.headline)} | Curso Certo</title><meta name="description" content="${h(c.subheadline)}">
<meta property="og:title" content="${h(c.headline)}"><meta property="og:description" content="${h(c.subheadline)}"><meta property="og:image" content="${h(env.PUBLIC_URL ?? '')}${image}">
<link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/styles.css"></head><body${owned ? ' class="owned"' : ''}>
<header><div><a class="brand" href="/"><img src="/logo.png" alt="" height="30">Curso Certo</a>${lessons.length && !owned ? `<a class="btn" href="/#/comprar/${role.id}">Comprar</a>` : ''}</div></header>
<main>${preview ? '<p class="card"><b>Prévia do administrador</b></p>' : ''}
<section class="hero"><p>${h(role.exam)} · ${h(role.city)}/${h(role.state)}</p><h1>${h(c.headline)}</h1><p>${h(c.subheadline)}</p>${buy}</section>
${role.has_image ? `<img class="banner" src="${image}" alt="">` : ''}
<h2>O que você recebe</h2><ul class="grid">${c.benefits.map((b) => `<li class="card">${h(b)}</li>`).join('')}</ul>
${lessons.length ? `<h2>Aulas para ${h(role.title)}</h2><div class="grid facts">${lessons.map((l) => `<div class="card"><b>${l.total}</b><small>${h(l.discipline)}</small></div>`).join('')}</div>` : ''}
<div class="buy"><div><b>${h(role.title)}</b><span>${price}</span>${role.until ? `Acesso até ${h(role.until)}` : ''}</div>${buy}</div>
${c.faq.length ? `<h2>Dúvidas frequentes</h2>${c.faq.map((f) => `<details class="card"><summary><b>${h(f.q)}</b></summary><p>${h(f.a)}</p></details>`).join('')}` : ''}
<p><a href="/#/concurso/${h(role.slug)}">Ver o edital verticalizado</a> · <a href="/#/privacidade">Política de privacidade</a></p>
<p>© ${new Date().getFullYear()} Curso Certo. Todos os direitos reservados.</p></main></body></html>`);
}
