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
  const outline = Map.groupBy(await repo.outline(role.id), (t) => t.discipline);
  const sum = (key) => lessons.reduce((n, l) => n + l[key], 0);
  const [total, questions, cards] = [sum('total'), sum('questions'), sum('cards')];
  // só anuncia o que o curso tem; sem aulas publicadas, mostra o formato completo
  const features = [
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6l2 2 2-2h6v14h-6l-2 2-2-2H4zM12 7v14"/></svg>', 'Aulas completas e interativas', 'Você não só lê: navega pelas etapas, vira cartões, decide em situações práticas e testa o que aprendeu. Teoria completa em texto, no seu ritmo.', true],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/></svg>', 'Questões comentadas', 'Pratique no estilo da banca e entenda o porquê de cada resposta.', !total || questions],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8h12v12H8zM4 16V4h12"/></svg>', 'Flashcards', 'Memorize os pontos-chave em poucos minutos por dia.', !total || cards],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>', 'Revisões programadas', 'As questões voltam no momento de revisar, para o conteúdo não se perder.', !total || questions],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/></svg>', 'Caderno de erros', 'Reúna o que você errou e ataque seus pontos fracos.', !total || questions],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5zM8 12h8M8 16h6"/></svg>', 'Seus resumos', 'Escreva e guarde suas anotações junto de cada aula.', true],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>', 'Edital verticalizado', 'Marque o que já estudou, revisou e treinou.', true],
    ['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v18H7zM11 18h2"/></svg>', 'No celular e no computador', 'Estude onde estiver, com letra ajustável e leitura confortável.', true],
  ].filter((x) => x[3]);
  const faq = [...(c.faq.some((f) => /v[ií]deo/i.test(`${f.q} ${f.a}`)) ? [] : [{ q: 'As aulas são em vídeo?', a: 'Não são vídeos. São aulas interativas em texto: completas, organizadas por disciplina, com atividades e questões para você participar.' }]), ...c.faq];
  // contagem real até a prova; some depois que a data passa
  const days = role.exam_day ? Math.ceil((Date.parse(`${role.exam_day}T00:00:00-03:00`) - Date.now()) / 86_400_000) : 0;
  const whats = String(env.CONTACT_WHATSAPP ?? '').replace(/\D/g, '');
  const buy = owned ? `<a class="btn" href="/#/curso/${role.id}">Acessar meu curso</a>` : lessons.length ? `<a class="btn" href="/#/comprar/${role.id}">Quero começar por ${price}</a>` : '<p><b>Curso em preparação.</b></p>';
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(c.headline)} | Curso Certo</title><meta name="description" content="${h(c.subheadline)}">
<meta property="og:title" content="${h(c.headline)}"><meta property="og:description" content="${h(c.subheadline)}"><meta property="og:image" content="${h(env.PUBLIC_URL ?? '')}${image}">
<link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700;800&display=swap"><link rel="stylesheet" href="/sales.css"></head><body class="sales${owned ? ' owned' : ''}">
<header><div><a class="brand" href="/"><img src="/logo.png" alt="" height="30"><span>Curso Certo<small>Concursos</small></span></a>${lessons.length && !owned ? `<a class="btn" href="/#/comprar/${role.id}">Comprar</a>` : ''}</div></header>
<main>${preview ? `<p class="card"><b>Prévia do administrador</b>${lessons.length ? '' : '<br>O botão de compra só aparece depois que houver aulas publicadas neste curso.'}</p>` : ''}
<section class="hero"><div class="pitch">${role.has_image ? `<img class="crest" src="${image}" alt="">` : ''}<p class="tag">${h(role.exam)} · ${h(role.city)}/${h(role.state)}</p><h1>${h(c.headline)}</h1><p class="lead">${h(c.subheadline)}</p>
<div class="cta"><span class="price">${price}</span>${buy}</div><p class="pills"><span>Aulas interativas</span><span>Questões comentadas</span><span>Celular e computador</span></p></div>
<div class="demo" aria-label="Exemplo de atividade"><small>Experimente · exemplo de atividade</small><div class="steps-demo"><span>Mapa</span><span>Entenda</span><span>Decida</span><b>Treine</b><span>Resumo</span></div><p><b>Qual palavra está escrita corretamente?</b></p>
<details name="demo"><summary>A) Excessão</summary><p class="no">Não é essa. Tente a outra alternativa.</p></details><details name="demo"><summary>B) Exceção</summary><p class="yes">Certo! “Exceção” se escreve com “xc” e “ç”.</p></details></div></section>
${outline.size ? `<section class="content" id="conteudo"><h2>Conteúdo do curso</h2>${[...outline].map(([discipline, list]) => `<details><summary><b>${h(discipline)}</b><span>${list.length} ${list.length === 1 ? 'aula' : 'aulas'}</span></summary><ol>${list.map((t) => `<li><span>${h(t.title)}</span><em class="${t.published ? 'ok' : ''}">${t.published ? 'Disponível' : 'Aula em preparação'}</em></li>`).join('')}</ol></details>`).join('')}</section>` : ''}
${total ? `<div class="numbers">${[[total, 'aulas completas'], [questions, 'questões comentadas'], [cards, 'flashcards'], [lessons.length, 'disciplinas']].filter(([n]) => n).map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>` : ''}
${days > 0 ? `<div class="countdown"><b data-count="${days}">${days}</b><span>${days === 1 ? 'dia' : 'dias'} até a prova, em ${role.exam_day.split('-').reverse().join('/')}. Cada dia estudado conta.</span></div>` : ''}
<h2>Isso parece com você?</h2><div class="compare"><div class="without"><h3>Estudando sozinho</h3><ul><li>Edital extenso e sem saber por onde começar</li><li>Material espalhado em vários lugares</li><li>Lê hoje e esquece na semana seguinte</li><li>Não sabe onde está errando</li></ul></div><div class="with"><h3>Com o Curso Certo</h3><ul><li>Conteúdo organizado por disciplina</li><li>Aulas, questões e anotações no mesmo lugar</li><li>Revisões no momento certo</li><li>Caderno de erros mostrando o que reforçar</li></ul></div></div>
<h2>Tudo o que você usa para estudar</h2><div class="features">${features.map(([icon, title, text]) => `<article><i aria-hidden="true">${icon}</i><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>
<h2>Como funciona</h2><ol class="path"><li><b>Leia a aula</b>Entenda a teoria com calma.</li><li><b>Treine</b>Responda às questões comentadas.</li><li><b>Revise</b>Volte aos erros e aos pontos-chave.</li></ol>
${lessons.length && !outline.size ? `<h2>Disciplinas do curso</h2><div class="subjects">${lessons.map((l) => `<div><b>${h(l.discipline)}</b><span>${l.total} ${l.total === 1 ? 'aula' : 'aulas'}</span></div>`).join('')}</div>` : ''}
<section class="offer"><p class="eyebrow">Curso para ${h(role.title)}</p><h2>Você leva tudo isto</h2><ul class="take">${features.map(([icon, title]) => `<li><i aria-hidden="true">${icon}</i><span>${title}</span></li>`).join('')}</ul><span class="price">${price}</span>${buy}<small>${role.until ? `Acesso até ${h(role.until)}. ` : ''}Você pode desistir da compra em até 7 dias.</small></section>
<div class="guarantee"><b>7</b><div><h3>Compre sem risco de arrependimento</h3><p>Você tem 7 dias para desistir da compra e pedir o dinheiro de volta.</p></div></div>
<h2>Dúvidas frequentes</h2>${faq.map((f) => `<details class="card"><summary><b>${h(f.q)}</b></summary><p>${h(f.a)}</p></details>`).join('')}
<section class="final"><h2>Sua preparação pode começar hoje</h2><p>${h(role.title)} · ${h(role.exam)}</p>${buy}</section>
${whats ? `<a class="ask" href="https://wa.me/${whats}?text=${encodeURIComponent(`Olá! Tenho uma dúvida sobre o curso de ${role.title}.`)}" target="_blank" rel="noopener">Tirar dúvida no WhatsApp</a>` : ''}
<p class="links"><a href="/#/concurso/${h(role.slug)}">Ver o edital verticalizado</a> · <a href="/#/privacidade">Política de privacidade</a></p>
${lessons.length && !owned ? `<div class="bar"><span>${price}</span><a class="btn" href="/#/comprar/${role.id}">Quero estudar</a></div>` : ''}
<p class="links">© ${new Date().getFullYear()} Curso Certo Concursos. Todos os direitos reservados.</p></main><script src="/sales.js" defer></script></body></html>`);
}
