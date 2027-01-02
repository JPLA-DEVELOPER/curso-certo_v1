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
  const sum = (key) => lessons.reduce((n, l) => n + l[key], 0);
  const [total, questions, cards] = [sum('total'), sum('questions'), sum('cards')];
  // só anuncia o que o curso tem; sem aulas publicadas, mostra o formato completo
  const features = [
    ['📖', 'Aulas completas por escrito', 'Teoria explicada do começo ao fim, com exemplos, destaques e quadros. Não são videoaulas: você lê no seu ritmo e volta ao ponto que quiser.', true],
    ['✏️', 'Questões comentadas', 'Pratique no estilo da banca e entenda o porquê de cada resposta.', !total || questions],
    ['🗂️', 'Flashcards', 'Memorize os pontos-chave em poucos minutos por dia.', !total || cards],
    ['🔁', 'Revisões programadas', 'As questões voltam no momento de revisar, para o conteúdo não se perder.', !total || questions],
    ['🎯', 'Caderno de erros', 'Reúna o que você errou e ataque seus pontos fracos.', !total || questions],
    ['📝', 'Seus resumos', 'Escreva e guarde suas anotações junto de cada aula.', true],
    ['✅', 'Edital verticalizado', 'Marque o que já estudou, revisou e treinou.', true],
    ['📱', 'No celular e no computador', 'Estude onde estiver, com letra ajustável e leitura confortável.', true],
  ].filter((x) => x[3]);
  const faq = [...(c.faq.some((f) => /v[ií]deo/i.test(`${f.q} ${f.a}`)) ? [] : [{ q: 'As aulas são em vídeo?', a: 'Não. As aulas são escritas, completas e organizadas por disciplina.' }]), ...c.faq];
  const buy = owned ? `<a class="btn" href="/#/curso/${role.id}">Acessar meu curso</a>` : lessons.length ? `<a class="btn" href="/#/comprar/${role.id}">Quero começar por ${price}</a>` : '<p><b>Curso em preparação.</b></p>';
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(c.headline)} | Curso Certo</title><meta name="description" content="${h(c.subheadline)}">
<meta property="og:title" content="${h(c.headline)}"><meta property="og:description" content="${h(c.subheadline)}"><meta property="og:image" content="${h(env.PUBLIC_URL ?? '')}${image}">
<link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700;800&display=swap"><link rel="stylesheet" href="/sales.css"></head><body class="sales${owned ? ' owned' : ''}">
<header><div><a class="brand" href="/"><img src="/logo.png" alt="" height="30"><span>Curso Certo<small>Concursos</small></span></a>${lessons.length && !owned ? `<a class="btn" href="/#/comprar/${role.id}">Comprar</a>` : ''}</div></header>
<main>${preview ? '<p class="card"><b>Prévia do administrador</b></p>' : ''}
<section class="hero"><p class="tag">${h(role.exam)} · ${h(role.city)}/${h(role.state)}</p><h1>${h(c.headline)}</h1><p class="lead">${h(c.subheadline)}</p>
<p class="pills"><span>Aulas escritas, não são vídeos</span><span>Celular e computador</span>${role.until ? `<span>Acesso até ${h(role.until)}</span>` : ''}</p>${buy}</section>
${role.has_image ? `<img class="banner" src="${image}" alt="">` : ''}
${total ? `<div class="numbers">${[[total, 'aulas completas'], [questions, 'questões comentadas'], [cards, 'flashcards'], [lessons.length, 'disciplinas']].filter(([n]) => n).map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>` : ''}
<h2>Tudo o que você usa para estudar</h2><div class="features">${features.map(([icon, title, text]) => `<article><i aria-hidden="true">${icon}</i><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>
<h2>Como funciona</h2><ol class="path"><li><b>Leia a aula</b>Entenda a teoria com calma.</li><li><b>Treine</b>Responda às questões comentadas.</li><li><b>Revise</b>Volte aos erros e aos pontos-chave.</li></ol>
${c.benefits.length ? `<h2>Destaques para ${h(role.title)}</h2><ul class="checks">${c.benefits.map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : ''}
${lessons.length ? `<h2>Disciplinas do curso</h2><div class="subjects">${lessons.map((l) => `<div><b>${h(l.discipline)}</b><span>${l.total} ${l.total === 1 ? 'aula' : 'aulas'}</span></div>`).join('')}</div>` : ''}
<section class="offer"><h2>Curso para ${h(role.title)}</h2><span class="price">${price}</span><ul class="checks">${features.slice(0, 5).map(([, title]) => `<li>${title}</li>`).join('')}</ul>${buy}<small>${role.until ? `Acesso até ${h(role.until)}. ` : ''}Você pode desistir da compra em até 7 dias.</small></section>
<h2>Dúvidas frequentes</h2>${faq.map((f) => `<details class="card"><summary><b>${h(f.q)}</b></summary><p>${h(f.a)}</p></details>`).join('')}
<p class="links"><a href="/#/concurso/${h(role.slug)}">Ver o edital verticalizado</a> · <a href="/#/privacidade">Política de privacidade</a></p>
<p class="links">© ${new Date().getFullYear()} Curso Certo Concursos. Todos os direitos reservados.</p></main></body></html>`);
}
