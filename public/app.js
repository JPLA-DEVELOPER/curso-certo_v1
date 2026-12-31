import { deck } from './deck.js';
import { ic } from '/icons.js';
import { mountSummary } from '/summary.js';
import { mountExam } from '/exam.js';
import { h, md } from '/md.js';
import { mountLesson } from '/lesson.js';
import { toast, track, busy, ask, tip, date } from '/ui.js';
const main = document.querySelector('main');
const MESSAGES = { ai_unavailable: 'A IA não conseguiu gerar o resumo agora. Tente de novo em instantes.', locked: 'Conteúdo exclusivo para quem adquiriu este cargo.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde um pouco.', validation_error: 'Confira os dados preenchidos.', locked_course: 'Você não tem acesso a este curso.', answer_correctly_first: 'Acerte a questão antes de removê-la.', not_found: 'Não encontrado.', already_owned: 'Este e-mail já tem acesso a este cargo. Entre na sua conta.', refund_unavailable: 'Este pedido não pode mais ser reembolsado ou já foi solicitado.', checkout_in_progress: 'Pedido em andamento. Tente em instantes.', payments_unavailable: 'Pagamento indisponível no momento.', invalid_link: 'Link inválido ou vencido. Peça um novo.', recent_link_required: 'Para mudar a senha, saia e entre de novo por um link de e-mail.' };

async function api(path, method = 'GET', body) {
  const res = await track(fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }))
    .catch(() => { throw new Error('Sem conexão com a internet. Verifique e tente de novo.'); });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({})); // o proxy pode responder HTML
  if (res.status === 401 && data.error === 'unauthenticated') { account(false); meCache = null; location.hash = '#/entrar'; }
  if (!res.ok) throw new Error(MESSAGES[data.error] ?? 'Não foi possível concluir. Tente novamente.');
  return data;
}

// envio de arquivo (imagem do resumo)
async function upload(path, blob) {
  const res = await track(fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }))
    .catch(() => { throw new Error('Sem conexão com a internet. Verifique e tente de novo.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error({ too_many_images: 'Esta aula já tem o máximo de imagens.', invalid_image: 'Formato de imagem não aceito.', rate_limited: MESSAGES.rate_limited }[data.error] ?? 'Não foi possível enviar a imagem.');
  return data;
}

function questionCard(q, roleId, inBook = false, onAnswered = null) {
  const el = document.createElement('div');
  el.className = 'card question';
  const options = q.kind === 'certo_errado' ? [{ key: 'C', text: 'Certo' }, { key: 'E', text: 'Errado' }] : q.options;
  el.innerHTML = `${q.topic ? `<small class="muted">${h(q.discipline ? `${q.discipline} · ` : '')}${h(q.topic)}</small>` : ''}<p><b>${q.num}.</b> ${h(q.statement)}</p>
    <p class="muted">Escolha uma alternativa. Você pode trocar antes de responder.</p>
    <div class="question-options" role="group" aria-label="Alternativas">${options.map((o) => `<button type="button" class="opt" data-k="${h(o.key)}" aria-pressed="false">${h(o.key)}) ${h(o.text)}</button>`).join('')}</div>
    <div class="confidence"><span>Como você está?</span><div class="segmented" role="group" aria-label="Nível de confiança">
      <button type="button" data-confidence="chute" aria-pressed="false">Chutei</button>
      <button type="button" data-confidence="duvida" aria-pressed="true">Dúvida</button>
      <button type="button" data-confidence="certeza" aria-pressed="false">Certeza</button>
    </div>${tip('Isso ajuda a decidir quais questões voltam nas revisões.')}</div>
    <button type="button" class="answer-btn" disabled>Responder</button><output></output>`;
  const out = el.querySelector('output');
  const answerButton = el.querySelector('.answer-btn');
  let selected = null;
  let confidence = 'duvida';
  let clientId = crypto.randomUUID(); // o mesmo id é reaproveitado se o envio falhar
  el.querySelectorAll('.opt').forEach((button) => button.addEventListener('click', () => {
    selected = button.dataset.k;
    el.querySelectorAll('.opt').forEach((b) => {
      const on = b === button;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on);
    });
    answerButton.disabled = false;
  }));
  el.querySelectorAll('[data-confidence]').forEach((button) => button.addEventListener('click', () => {
    confidence = button.dataset.confidence;
    el.querySelectorAll('[data-confidence]').forEach((b) => b.setAttribute('aria-pressed', b === button));
  }));
  answerButton.addEventListener('click', async () => {
    if (!selected) return;
    const controls = [...el.querySelectorAll('.opt, [data-confidence], .answer-btn')];
    controls.forEach((b) => { b.disabled = true; });
    answerButton.classList.add('busy');
    answerButton.textContent = 'Corrigindo…';
    out.innerHTML = '<p class="wait">Corrigindo sua resposta…</p>';
    try {
      const r = await api('/progress/answer', 'POST', { questionId: Number(q.id), roleId: Number(roleId), answer: selected, confidence, clientId });
      clientId = crypto.randomUUID();
      el.querySelectorAll('.opt').forEach((b) => {
        b.classList.toggle('right', b.dataset.k === r.answer);
        b.classList.toggle('wrong', b.dataset.k === selected && !r.correct);
      });
      out.innerHTML = `<div class="box ${r.correct ? '' : 'atencao'}"><p><b>${r.correct ? '✓ Você acertou!' : '✗ Você errou.'}</b> Resposta correta: ${h(r.answer)}.</p><p>${h(r.comment)}</p></div><p class="muted">Progresso no curso: ${r.role_completion_percent}%${r.in_error_book && !r.correct ? ' · Questão guardada no caderno de erros' : ''}</p>`;
      answerButton.remove();
      if (inBook && r.correct) {
        const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Tirar do caderno de erros' });
        remove.onclick = () => busy(remove, 'Removendo…', async () => {
          try { await api(`/error-book/${q.id}`, 'DELETE'); el.remove(); toast('Questão removida do caderno de erros.', 'ok'); } catch (err) { toast(err.message, 'error'); }
        });
        out.append(remove);
      }
      if (onAnswered) onAnswered(r, out);
      else {
        const again = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', textContent: 'Responder novamente' });
        again.onclick = () => el.replaceWith(questionCard(q, roleId, inBook, onAnswered));
        out.append(again);
      }
    } catch (err) {
      out.textContent = '';
      toast(err.message, 'error');
      controls.forEach((b) => { b.disabled = false; });
      answerButton.classList.remove('busy');
      answerButton.textContent = 'Responder';
    }
  });
  return el;
}

function questionSession(questions, { roleId = null, inBook = false, finishLabel = 'Voltar às revisões', finishHref = '#/revisoes' } = {}) {
  const box = document.createElement('section');
  box.className = 'question-session';
  let index = 0;
  let answered = 0;
  let correct = 0;
  const draw = () => {
    if (index >= questions.length) {
      box.innerHTML = `<div class="card session-result"><h2>Sessão concluída</h2>
        <p>Você respondeu <b>${answered}</b> questão(ões) e acertou <b>${correct}</b>${answered ? ` (${Math.round((100 * correct) / answered)}%)` : ''}.</p>
        <p><a class="btn" href="${finishHref}">${finishLabel}</a> <button type="button" class="ghost" data-again>Refazer esta sessão</button></p></div>`;
      box.querySelector('[data-again]').onclick = () => { index = answered = correct = 0; draw(); };
      return;
    }
    const q = questions[index];
    box.innerHTML = `<div class="session-head"><b>Questão ${index + 1} de ${questions.length}</b><span>${answered} respondida(s) · ${correct} acerto(s)</span></div>
      <progress max="${questions.length}" value="${index}" aria-label="Progresso da sessão"></progress><div data-question></div>`;
    const card = questionCard(q, q.answer_role_id ?? roleId, inBook, (result) => {
      answered += 1;
      if (result.correct) correct += 1;
      const next = Object.assign(document.createElement('button'), {
        type: 'button',
        textContent: index + 1 < questions.length ? 'Próxima questão' : 'Ver resultado',
      });
      next.onclick = () => { index += 1; draw(); box.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      box.append(next);
      next.focus();
    });
    box.querySelector('[data-question]').append(card);
  };
  draw();
  return box;
}

const player = (f) => (f.youtube_id
  ? `<iframe src="https://www.youtube-nocookie.com/embed/${h(f.youtube_id)}" title="${h(f.title)}" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen" allowfullscreen loading="lazy"></iframe>`
  : f.mime === 'text/html' ? `<iframe class="page" sandbox="allow-scripts" src="/api/files/${h(f.id)}" title="${h(f.title)}"></iframe><p><a href="/api/files/${h(f.id)}" target="_blank">Abrir em tela cheia</a></p>`
  : f.mime.startsWith('video') ? `<video controls preload="metadata" src="/api/files/${h(f.id)}"></video>`
  : f.mime.startsWith('audio') ? `<audio controls preload="none" src="/api/files/${h(f.id)}"></audio>`
  : `<a class="btn" href="/api/files/${h(f.id)}" target="_blank">Abrir PDF</a>`);
const materials = (files = []) => [['Vídeos', 'video'], ['Áudios', 'audio'], ['Material em PDF', 'application'], ['Aulas interativas', 'text/html']].map(([title, type]) => {
  const found = files.filter((f) => f.mime.startsWith(type));
  return found.length ? `<h2>${title}</h2>${found.map((f) => `<div class="card"><p><b>${h(f.title)}</b></p>${player(f)}</div>`).join('')}` : '';
}).join('');
const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let lastExam = '#/concursos';
const examCard = (e) => `<a class="card exam" href="#/concurso/${h(e.slug)}">${e.has_image ? `<img src="/api/exams/${h(e.slug)}/image" alt="">` : ''}<b>${h(e.title)}</b><span>${h(e.city)}/${h(e.state)}</span></a>`;
const back = () => `<a class="back" href="${h(lastExam)}">‹ Voltar</a>`;
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Código Pix copiado. Cole no app do seu banco.', 'ok'); }
  catch { main.querySelector('textarea').select(); toast('Não consegui copiar sozinho. O código está selecionado: copie manualmente.', 'warn'); }
}
// envio de formulário com o botão em "processando"; o erro aparece junto ao botão
function onSubmit(form, label, task) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const note = form.querySelector('[role=alert]');
    if (note) note.textContent = '';
    await busy(e.submitter ?? form.querySelector('button:not(.help)'), label, async () => {
      try { await task(form, e.submitter); } catch (err) { if (note) note.textContent = err.message; else toast(err.message, 'error'); }
    });
  };
}
const field = (label, attrs, help) => `<div class="field"><div class="inline"><label for="${attrs.id}">${label}</label>${help ? tip(help) : ''}</div><input ${Object.entries(attrs).map(([k, v]) => `${k}="${h(v)}"`).join(' ')}></div>`;
const phoneField = (value = '') => field('WhatsApp com DDD', { id: 'phone', name: 'phone', type: 'tel', required: '', autocomplete: 'tel', placeholder: 'Ex.: (88) 99999-9999', value });
const nameField = (value = '') => field('Nome completo', { id: 'name', name: 'name', required: '', minlength: 3, autocomplete: 'name', placeholder: 'Ex.: Maria da Silva', value });
const stateField = (value) => `<div class="field"><label for="state">Estado onde mora</label><select id="state" name="state" required><option value="">Selecione o estado…</option>${UFS.map((u) => `<option${u === value ? ' selected' : ''}>${u}</option>`).join('')}</select></div>`;
const firstName = (me) => (me.name ?? '').trim().split(/\s+/)[0] || '';
const meter = (percent, label) => `<progress max="100" value="${percent}" aria-label="${h(label)}"></progress>`;
const STATUS = { pendente: ['Pendente', ''], em_andamento: ['Iniciada', 'doing'], concluido: ['Concluída', 'done'] };
const posted = (v) => (v ? `<small class="muted">Postada em ${date(v)}</small>` : '');

function courseView(course, title) {
  lastExam = `#/curso/${course.role_id}`;
  main.innerHTML = `<a class="back" href="${lastExam}">‹ Voltar ao curso</a><h1>${title}</h1><p class="muted">${h(course.role)} · ${h(course.exam)}</p>`;
}

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
// aviso de revisões: número no menu e um alerta por visita
let warned = false;
function badge(total) {
  document.querySelectorAll('#rev .count, .mobile-nav .count').forEach((el) => {
    el.textContent = total;
    el.hidden = !total;
  });
  if (total && !warned && !location.hash.startsWith('#/revisoes')) toast(`Você tem ${total} questão(ões) para revisar. Abra "Revisões" no menu.`, 'warn');
  if (total) warned = true;
}
const views = {
  async cartoes(roleId) {
    const { course, data } = await api(`/my/courses/${Number(roleId)}/cards`);
    courseView(course, 'Flashcards');
    if (!data.length) return main.insertAdjacentHTML('beforeend', '<p class="card">Os flashcards das suas aulas aparecerão aqui.</p>');
    const due = data.filter((c) => c.due);
    main.insertAdjacentHTML('beforeend', `<p class="muted">${due.length} para revisar hoje · ${data.filter((c) => c.fresh).length} ainda não vistos · ${data.length} no total</p>
      <div class="filters"><label>Disciplina<select id="disc"><option value="">Todas</option>${[...new Set(data.map((c) => c.discipline))].map((d) => `<option>${h(d)}</option>`).join('')}</select></label>
      <label>O que estudar<select id="which"><option value="due">Para revisar hoje</option><option value="fresh">Ainda não vistos</option><option value="">Todos</option></select></label></div><div id="deck"></div>`);
    const which = main.querySelector('#which');
    const disc = main.querySelector('#disc');
    if (!due.length) which.value = data.some((c) => c.fresh) ? 'fresh' : '';
    const show = () => {
      const list = data.filter((c) => (!disc.value || c.discipline === disc.value) && (!which.value || c[which.value]));
      const box = main.querySelector('#deck');
      if (!list.length) box.innerHTML = '<p class="card">Nenhum cartão nesta seleção.</p>';
      else deck(box, list, (c, knew) => { c.fresh = false; c.due = !knew; api('/my/cards', 'POST', { topicId: c.topicId, front: c.front, knew }).catch(() => toast('Não foi possível salvar a revisão.', 'error')); });
    };
    which.onchange = show;
    disc.onchange = show;
    show();
  },
  async revisoes() {
    const { settings, courses, total } = await api('/my/reviews');
    badge(total);
    const box = (v, text) => `<label class="check"><input type="checkbox" name="include" value="${v}"${settings.include.includes(v) ? ' checked' : ''}>${text}</label>`;
    const pending = courses.filter((c) => c.lessons.length);
    main.innerHTML = `<h1>Revisões de hoje</h1><section class="card today-card"><div><h2>${total ? `${total} questão(ões) para refazer` : 'Nenhuma questão vencida'}</h2><p class="muted">${total ? 'Comece pelas questões e depois revise os flashcards.' : 'Você está em dia. Os flashcards continuam disponíveis abaixo.'}</p></div>${pending[0] ? `<a class="btn" href="#/revisar/${pending[0].role_id}">Começar revisão</a>` : ''}</section>${pending.map((c) => `<section class="card"><h2>${h(c.role)}</h2><p>Releia estes resumos e depois refaça as questões.</p>
        <ol class="lessons">${c.lessons.map((l) => `<li><a href="#/topico/${l.id}/${c.role_id}"><span class="grow"><b>${h(l.title)}</b><small class="muted">${h(l.discipline)}</small></span><span class="tag">${l.due} para refazer</span></a></li>`).join('')}</ol>
        <a class="btn" href="#/revisar/${c.role_id}">Refazer questões</a></section>`).join('') || '<p class="card">Nada para revisar hoje.</p>'}
      ${courses.map((c) => `<section class="card review-cards"><div><h2>Flashcards</h2><p class="muted">${h(c.role)}</p></div><a class="btn" href="#/cartoes/${c.role_id}">Revisar cartões</a></section>`).join('')}
      <details class="card review-settings"><summary>Preferências de revisão</summary><form><h2>Como quero revisar questões</h2>
        ${field('Refazer depois de quantos dias', { id: 'days', type: 'number', min: 1, max: 365, required: '', value: settings.days }, 'Conta a partir da sua última resposta em cada questão.')}
        <fieldset><legend>Quais questões voltam</legend>${box('todas', 'Todas')}${box('erradas', 'As que errei')}${box('duvida', 'As que marquei com dúvida')}${box('chute', 'As que chutei')}</fieldset>
        ${field('Máximo de questões por vez', { id: 'limit', type: 'number', min: 1, max: 500, required: '', value: settings.limit })}
        <button>Salvar preferências</button><p role="alert"></p></form></details>`;
    onSubmit(main.querySelector('form'), 'Salvando…', async (form) => {
      const include = [...form.querySelectorAll('[name=include]:checked')].map((i) => i.value);
      if (!include.length) throw new Error('Marque pelo menos um tipo de questão.');
      await api('/my/reviews', 'PUT', { days: Number(form.querySelector('#days').value), limit: Number(form.querySelector('#limit').value), include });
      toast('Preferências salvas.', 'ok');
      await views.revisoes();
    });
  },
  async senha() {
    const me = await getMe();
    if (!me.authenticated) { location.hash = '#/entrar'; return; }
    main.innerHTML = `<h1>Complete seu cadastro</h1><p>Falta pouco para começar. Confira seus dados e crie uma senha.</p>
      <form class="card"><p class="muted">Conta: <b>${h(me.email)}</b></p>${nameField(me.name)}${phoneField(me.phone)}${stateField(me.state)}
      ${field('Crie uma senha', { id: 'pw1', type: 'password', minlength: 8, required: '', autocomplete: 'new-password', placeholder: 'No mínimo 8 caracteres' }, 'Com a senha você entra direto, sem precisar pedir um link por e-mail.')}
      ${field('Repita a senha', { id: 'pw2', type: 'password', required: '', autocomplete: 'new-password', placeholder: 'Digite a mesma senha' })}
      <button>Salvar e ir para meus cursos</button><p role="alert"></p></form><p><a href="#/inicio">Pular por enquanto</a></p>`;
    onSubmit(main.querySelector('form'), 'Salvando seus dados…', async (form) => {
      const password = form.querySelector('#pw1').value;
      if (password !== form.querySelector('#pw2').value) throw new Error('As senhas não são iguais.');
      const data = Object.fromEntries(new FormData(form));
      await api('/auth/profile', 'PUT', data).catch(() => { throw new Error('Confira o nome, o WhatsApp (DDD + número) e o estado.'); });
      await api('/auth/password', 'POST', { password });
      meCache = null;
      toast('Cadastro concluído!', 'ok');
      // administrador sem curso comprado segue para o painel
      if (me.is_admin && !(await api('/my/courses')).data.length) location.assign('/admin.html'); else location.hash = '#/inicio';
    });
  },
  async inicio() {
    const [me, { data }] = await Promise.all([getMe(), api('/my/courses')]);
    const recent = (c) => Date.now() - new Date(c.starts_at) < 7 * 864e5;
    // A tela inicial responde “o que faço agora?” antes de listar os cursos.
    const [reviews, details, cardSets] = await Promise.all([
      api('/my/reviews').catch(() => ({ total: 0, courses: [] })),
      Promise.all(data.slice(0, 4).map((c) => api(`/my/courses/${c.role_id}`).catch(() => null))),
      Promise.all(data.slice(0, 4).map((c) => api(`/my/courses/${c.role_id}/cards`).catch(() => ({ data: [] })))),
    ]);
    badge(reviews.total ?? 0);
    const continuations = details.filter(Boolean).map((detail) => {
      const lessons = detail.disciplines.flatMap((d) => d.lessons.map((l) => ({ ...l, discipline: d.discipline })));
      const lesson = lessons.find((l) => l.status === 'em_andamento') ?? lessons.find((l) => l.status === 'pendente');
      return lesson && { course: detail.course, lesson, started: detail.stats.done > 0 || detail.stats.answered > 0 };
    }).filter(Boolean);
    const continuation = continuations.find((x) => x.started) ?? continuations[0];
    const dueCards = cardSets.reduce((n, set) => n + set.data.filter((c) => c.due).length, 0);
    const freshCards = cardSets.reduce((n, set) => n + set.data.filter((c) => c.fresh).length, 0);
    const firstCardCourse = data[cardSets.findIndex((set) => set.data.some((c) => c.due || c.fresh))] ?? data[0];
    const today = data.length ? `<section aria-labelledby="today-title"><h2 id="today-title">Hoje</h2><div class="grid today-grid">
      ${continuation ? `<a class="card today-card" href="#/topico/${continuation.lesson.id}/${continuation.course.role_id}"><small>${continuation.started ? 'Continuar de onde parei' : 'Começar agora'}</small><b>${h(continuation.lesson.title)}</b><span>${h(continuation.lesson.discipline)} · ${h(continuation.course.role)}</span><span class="btn">${continuation.started ? 'Continuar aula' : 'Começar aula'}</span></a>` : '<div class="card today-card"><small>Continuar</small><b>Você concluiu as aulas disponíveis</b><span>Use as revisões para manter o conteúdo fresco.</span></div>'}
      <a class="card today-card" href="#/revisoes"><small>Revisões de hoje</small><b>${reviews.total ? `${reviews.total} questão(ões) para refazer` : 'Nenhuma questão vencida'}</b><span>${reviews.total ? 'Refaça antes de avançar para uma aula nova.' : 'Você está em dia com as questões.'}</span><span class="btn ${reviews.total ? '' : 'ghost'}">${reviews.total ? 'Fazer revisão' : 'Ver revisões'}</span></a>
      ${firstCardCourse ? `<a class="card today-card" href="#/cartoes/${firstCardCourse.role_id}"><small>Flashcards</small><b>${dueCards ? `${dueCards} cartão(ões) vencido(s)` : freshCards ? `${freshCards} cartão(ões) novo(s)` : 'Nenhum cartão pendente'}</b><span>Revisão rápida para fixar o essencial.</span><span class="btn ${dueCards || freshCards ? '' : 'ghost'}">Revisar cartões</span></a>` : ''}
    </div></section>` : '';
    main.innerHTML = `<section class="hero welcome"><h1>Boas-vindas${firstName(me) ? `, ${h(firstName(me))}` : ''}!</h1><p>${data.length ? 'Seu próximo passo já está separado abaixo.' : 'Você ainda não tem cursos liberados nesta conta.'}</p></section>
      ${today}
      ${data.length ? `<h2 id="meus-cursos">Meus cursos</h2><div class="grid">${data.map((c, i) => `<a class="card exam course" href="#/curso/${c.role_id}">
        ${c.has_image ? `<img src="/api/exams/${h(c.slug)}/image" alt="">` : ''}
        <span>${i === 0 && recent(c) ? '<span class="tag">Liberado agora</span> ' : ''}${h(c.exam)} · ${h(c.city)}/${h(c.state)}</span><b>${h(c.role)}</b>
        ${meter(c.lessons ? Math.round((100 * c.done) / c.lessons) : 0, 'Progresso no curso')}<span>${c.done} de ${c.lessons} aulas concluídas</span>
        <span class="btn">${c.done ? 'Continuar estudando' : 'Começar a estudar'}</span></a>`).join('')}</div>`
    : '<p class="card">Comprou há pouco? O pagamento pode levar alguns instantes para ser confirmado. Atualize a página em um minuto.</p><p><a class="btn" href="#/concursos">Ver concursos disponíveis</a></p>'}`;
  },
  async cursos() {
    await views.inicio();
    document.querySelector('#meus-cursos')?.scrollIntoView();
  },
  async curso(roleId) {
    const { course, stats, disciplines } = await api(`/my/courses/${Number(roleId)}`);
    lastExam = `#/curso/${course.role_id}`;
    const all = disciplines.flatMap((d) => d.lessons);
    const next = all.find((l) => l.status === 'em_andamento') ?? all.find((l) => l.status === 'pendente');
    const tile = (label, value, help, extra = '') => `<div class="card stat"><div class="inline"><small>${label}</small>${tip(help)}</div><b>${value}</b>${extra}</div>`;
    main.innerHTML = `<a class="back" href="#/inicio">‹ Meus cursos</a><h1>${h(course.role)}</h1>
      <p class="muted">${h(course.exam)} · ${h(course.city)}/${h(course.state)}${course.expires_at ? ` · Acesso até ${date(course.expires_at)}` : ''}</p>
      ${next ? `<section class="card today-card"><div><small>${stats.answered ? 'Continuar de onde parei' : 'Começar agora'}</small><h2>${h(next.title)}</h2><p class="muted">${stats.done} de ${stats.lessons} aulas concluídas · ${stats.percent}% do curso</p></div><a class="btn" href="#/topico/${next.id}/${course.role_id}">${stats.answered ? 'Continuar aula' : 'Começar a primeira aula'}</a></section>` : '<p class="card"><b>Você concluiu todas as aulas disponíveis.</b> Continue pelas revisões e flashcards.</p>'}
      <section class="grid dashboard" aria-label="Seu desempenho">
        ${tile('Progresso do curso', `${stats.percent}%`, 'Parte das aulas do curso que estão concluídas.', meter(stats.percent, 'Progresso do curso'))}
        ${tile('Aulas concluídas', `${stats.done} de ${stats.lessons}`, 'Conta quando você responde todas as questões ou marca a aula como concluída.')}
        ${tile('Questões respondidas', `${stats.answered} de ${stats.questions}`, 'Cada questão conta uma vez, mesmo que você responda de novo.')}
        ${tile('Acertos', stats.answered ? `${stats.accuracy}%` : '—', 'Considera a sua resposta mais recente em cada questão.', stats.answered ? `<span class="muted">${stats.correct} certas</span>` : '')}
        ${tile('Revisões de hoje', stats.due, 'Questões que já vale a pena refazer. Você escolhe o prazo e os tipos no menu Revisões.', stats.due ? `<a href="#/revisar/${course.role_id}">Fazer revisão</a>` : '<span class="muted">Nada pendente</span>')}
        ${tile('Caderno de erros', stats.errors, 'Toda questão que você errar fica guardada aqui. Depois de acertar, você pode tirá-la.', stats.errors ? `<a href="#/erros/${course.role_id}">Ver questões</a>` : '<span class="muted">Nenhuma questão</span>')}
      </section>
      <h2>Disciplinas e aulas</h2>${disciplines.map((d) => `<section class="card"><div class="split"><h3>${h(d.discipline)}</h3><small class="muted">${d.done} de ${d.lessons.length} concluídas</small></div>
        <ol class="lessons">${d.lessons.map((l) => `<li><a href="#/topico/${l.id}/${course.role_id}"><span class="num">${l.num}</span><span class="grow"><b>Aula ${l.num}: ${h(l.title)}</b>${posted(l.published_at)}</span><span class="tag ${STATUS[l.status][1]}">${STATUS[l.status][0]}</span></a></li>`).join('')}</ol></section>`).join('') || '<p class="card">As aulas deste curso serão publicadas em breve.</p>'}`;
  },
  async revisar(roleId) {
    const { course, data } = await api(`/my/courses/${Number(roleId)}/reviews`);
    courseView(course, 'Revisões de hoje');
    if (!data.length) main.insertAdjacentHTML('beforeend', '<p class="card">Nenhuma revisão pendente. Volte outro dia!</p>');
    else main.append(questionSession(data, { roleId: course.role_id, finishLabel: 'Voltar ao curso', finishHref: `#/curso/${course.role_id}` }));
  },
  async comprar(roleId) {
    if ((await getMe()).authenticated && (await api('/my/courses')).data.some((c) => c.role_id == roleId)) { location.replace(`#/curso/${Number(roleId)}`); return; }
    const offer = await api(`/checkout/roles/${Number(roleId)}`);
    const saved = JSON.parse(localStorage.getItem('pix') ?? '{}');
    const claim = saved.claim ?? `${crypto.randomUUID()}${crypto.randomUUID()}`;
    localStorage.setItem('pix', JSON.stringify({ ...saved, claim, offer }));
    main.addEventListener('submit', () => beacon('pay', `/comprar/${Number(roleId)}`, Number(roleId)), { capture: true, once: true });
    const access = offer.valid_until ? `Acesso até ${date(offer.valid_until)}` : 'Acesso sem data de vencimento';
    main.innerHTML = `${back()}<h1>Comprar o curso</h1>
      <section class="card order-summary" aria-labelledby="order-title"><div><small>Resumo do pedido</small><h2 id="order-title">${h(offer.role)}</h2>
      <p>${h(offer.exam)} · ${h(offer.city)}/${h(offer.state)}</p>
      <ul class="order-facts"><li><b>${offer.lessons}</b> aulas em ${offer.disciplines} disciplinas</li><li><b>${offer.questions}</b> questões comentadas</li>${offer.free_lessons ? `<li><b>${offer.free_lessons}</b> aula(s) grátis para experimentar</li>` : ''}<li>${access}</li><li>Reembolso integral em até 7 dias, conforme o CDC</li></ul></div>
      <p class="order-price"><small>Total</small><b>${money(offer.price_cents)}</b></p></section>
      <form class="card"><p>Preencha seus dados e escolha como pagar. Veja a <a href="#/privacidade">Política de Privacidade</a>.</p>
      ${nameField()}${phoneField()}
      ${field('E-mail que você vai usar para entrar', { id: 'email', name: 'email', type: 'email', required: '', autocomplete: 'email', placeholder: 'Ex.: maria@email.com' }, 'É para este e-mail que enviamos o link do curso. Confira se está certo.')}
      ${field('Confirme o e-mail', { id: 'email-confirm', type: 'email', required: '', autocomplete: 'email', placeholder: 'Digite o mesmo e-mail' })}
      <button value="pix">Pagar ${money(offer.price_cents)} com Pix</button><button value="link" class="ghost">Pagar com cartão ou boleto</button>
      <small class="muted">Cartão e boleto abrem a página segura do Mercado Pago. O boleto pode levar até 3 dias úteis para ser confirmado.</small><p role="alert"></p></form>`;
    onSubmit(main.querySelector('form'), 'Preparando o pagamento…', async (form, button) => {
      const data = Object.fromEntries(new FormData(form));
      if (data.email.trim().toLowerCase() !== form.querySelector('#email-confirm').value.trim().toLowerCase()) {
        form.querySelector('#email-confirm').focus();
        throw new Error('Os e-mails não são iguais. Confira antes de pagar.');
      }
      if (button?.value === 'link') {
        const l = await api('/checkout/link', 'POST', { ...data, roleId: Number(roleId), claim });
        localStorage.setItem('pix', JSON.stringify({ claim, orderId: l.orderId, hosted: true, offer }));
        location.assign(l.url);
        return;
      }
      const o = await api('/checkout/pix', 'POST', { ...data, roleId: Number(roleId), claim });
      localStorage.setItem('pix', JSON.stringify({ claim, orderId: o.orderId, offer }));
      sessionStorage.setItem('qr', JSON.stringify(o));
      location.hash = '#/pedido';
    });
  },
  async pedido() {
    const { claim, orderId, hosted, offer } = JSON.parse(localStorage.getItem('pix') ?? '{}');
    if (!orderId) { main.innerHTML = '<p class="card">Nenhum pedido feito neste navegador. <a href="#/concursos">Ver concursos</a></p>'; return; }
    const o = JSON.parse(sessionStorage.getItem('qr') ?? '{}');
    const expires = o.expires_at ?? o.expiration_date ?? o.date_of_expiration;
    main.innerHTML = `<h1>${hosted ? 'Seu pedido' : 'Pague com Pix'}</h1>${offer ? `<section class="card order-summary"><div><small>Pedido</small><h2>${h(offer.role)}</h2><p>${h(offer.exam)}</p></div><p class="order-price"><small>Total</small><b>${money(offer.price_cents)}</b></p></section>` : ''}<div class="card">${o.orderId === orderId ? `<p>Abra o app do seu banco e leia o QR Code, ou copie o código.${expires ? ` Este Pix vence em ${new Date(expires).toLocaleString('pt-BR')}.` : ''}</p><img alt="QR Code Pix" width="240" src="data:image/png;base64,${h(o.qr_code_base64)}">
      <div class="inline"><label for="code">Pix copia e cola</label>${tip('No app do banco, escolha Pix, depois "Pix copia e cola" e cole este código.')}</div><textarea id="code" readonly rows="4">${h(o.qr_code)}</textarea><p><button id="copy">Copiar código Pix</button></p>` : ''}<p id="st" class="wait" role="status">Aguardando a confirmação do pagamento… Esta tela atualiza sozinha.</p><p><button type="button" id="check-payment" class="ghost">Já paguei, verificar agora</button></p>${hosted ? '<p>No boleto, a confirmação leva até 3 dias úteis. Pode fechar esta página: o link de acesso chega por e-mail.</p>' : ''}</div>`;
    main.querySelector('#copy')?.addEventListener('click', () => copy(o.qr_code));
    const mine = main.querySelector('#st');
    let checking = false;
    const check = async () => {
      if (checking || !location.hash.startsWith('#/pedido') || !mine.isConnected) return;
      checking = true;
      try {
        const r = await api('/checkout/status', 'POST', { orderId, claim }).catch(() => ({ status: 'pending' }));
        if (r.status === 'pending') { setTimeout(check, 5000); return; }
        mine.classList.remove('wait');
        main.querySelector('#check-payment')?.remove();
        if (r.status !== 'paid') { mine.textContent = 'Este pedido foi encerrado. Faça um novo pedido.'; return; }
        mine.innerHTML = 'Pagamento confirmado! Enviamos para o seu e-mail o link que abre o curso (veja também o spam). <a href="#/entrar">Não recebeu? Peça outro</a>.';
        toast('Pagamento confirmado!', 'ok');
      } finally { checking = false; }
    };
    main.querySelector('#check-payment')?.addEventListener('click', () => busy(main.querySelector('#check-payment'), 'Verificando…', check));
    check();
  },
  async '' () {
    const { data } = await api('/exams');
    main.innerHTML = `<section class="hero"><h1>Estude o que cai no seu concurso</h1><p>Aulas escritas a partir do edital, questões comentadas no estilo da banca e revisões programadas para você não esquecer o que estudou.</p>
        <p><a class="btn" href="#/concursos">Encontrar meu concurso</a></p></section>
      <h2>O que você encontra</h2><ul class="grid features"><li><b>📘 Aulas focadas no edital</b>Texto claro e organizado por cargo e disciplina.</li>
        <li><b>✏️ Questões comentadas</b>No estilo da banca, com a explicação do gabarito.</li><li><b>🗂️ Flashcards</b>Cartões para fixar o essencial.</li>
        <li><b>🔁 Revisões programadas</b>O que precisa voltar aparece no dia certo.</li><li><b>📝 Suas anotações</b>Um espaço para escrever e montar seus resumos.</li><li><b>✨ Resumos com IA</b>Apoio para sintetizar o que você estudou.</li></ul>
      <h2>Como funciona</h2><ol class="grid steps"><li><b>Escolha seu cargo</b>Veja as disciplinas e experimente as aulas grátis.</li>
        <li><b>Pague com Pix, cartão ou boleto</b>O link de acesso chega no seu e-mail.</li><li><b>Estude e revise</b>Leia, responda, anote e volte nas revisões.</li></ol>
      ${data.length ? `<h2>Concursos disponíveis</h2><div class="grid">${data.slice(0, 4).map(examCard).join('')}</div>` : ''}`;
  },
  async concursos() {
    const { data } = await api('/exams');
    main.innerHTML = '<h1>Concursos</h1><input type="search" placeholder="Digite o nome do concurso ou da prefeitura" aria-label="Buscar concurso"><div class="grid"><select id="uf" aria-label="Estado"></select><select id="city" aria-label="Cidade"></select></div><div id="list" class="grid"></div>';
    const fill = (id, label, values) => { main.querySelector(id).innerHTML = `<option value="">${label}</option>${[...new Set(values)].sort().map((v) => `<option>${h(v)}</option>`).join('')}`; };
    const uf = main.querySelector('#uf');
    const city = main.querySelector('#city');
    fill('#uf', 'Todos os estados', data.map((e) => e.state));
    const cities = () => fill('#city', 'Todas as cidades', data.filter((e) => !uf.value || e.state === uf.value).map((e) => e.city));
    cities();
    const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const show = () => {
      const term = main.querySelector('input').value;
      const found = data.filter((e) => plain(e.title).includes(plain(term)) && (!uf.value || e.state === uf.value) && (!city.value || e.city === city.value));
      main.querySelector('#list').innerHTML = found.map(examCard).join('') || `<p class="card">${data.length ? 'Nenhum concurso encontrado. Tente outro termo.' : 'Nenhum concurso publicado ainda.'}</p>`;
    };
    main.querySelector('input').oninput = show;
    uf.onchange = () => { cities(); show(); };
    city.onchange = show;
    show();
  },
  async sobre() {
    main.innerHTML = `<h1>Sobre o Curso Certo</h1><div class="card"><p>O Curso Certo é uma plataforma de estudo para concursos públicos. O conteúdo é organizado por concurso, cargo e disciplina, seguindo o que o edital pede.</p>
      <p>Você estuda por aulas escritas, fixa com flashcards, treina com questões comentadas no estilo da banca e volta ao que precisa nas revisões programadas. Também pode fazer suas anotações e gerar resumos com apoio de IA.</p>
      <p>Aulas e questões são produzidas com apoio de inteligência artificial a partir de fontes consultadas e revisadas antes da publicação. Na dúvida, vale sempre o edital e a lei.</p></div>`;
  },
  async privacidade() {
    const c = await api('/site');
    const who = [c.seller ?? 'Curso Certo', c.document && `CPF/CNPJ ${c.document}`].filter(Boolean).join(', ');
    const contact = c.email ? `<a href="mailto:${h(c.email)}">${h(c.email)}</a>` : 'os canais da página <a href="#/contato">Contato</a>';
    const sections = [
      ['Quem é responsável', `${h(who)} é o controlador dos dados tratados neste site. Contato: ${contact}.`],
      ['Dados que coletamos', 'Nome, e-mail, WhatsApp e estado; senha (guardada apenas de forma protegida); pedidos e acessos; respostas, resumos e progresso nos estudos; e registros técnicos, como endereço IP, para segurança.'],
      ['Para que usamos', 'Criar sua conta, processar a compra, liberar o curso, registrar seu progresso, prestar suporte, prevenir fraudes e cumprir obrigações legais. As bases são a execução do contrato, a obrigação legal e o legítimo interesse (art. 7º da LGPD).'],
      ['Com quem compartilhamos', 'Somente com fornecedores necessários ao serviço: Mercado Pago (pagamentos), Brevo (e-mails), Render e serviços de banco de dados e armazenamento em nuvem (hospedagem). Alguns podem tratar dados fora do Brasil. Não vendemos seus dados.'],
      ['Cookies e conteúdo externo', 'Usamos um cookie essencial para manter você conectado. Se você aceitar, cookies de preferência guardam escolhas como a última aba de estudo; você pode mudar isso em “Preferências de cookies”, no rodapé. Vídeos do YouTube, quando exibidos, seguem a política do Google.'],
      ['Por quanto tempo guardamos', 'Enquanto a conta existir. Registros de compra são mantidos pelo prazo exigido pela legislação.'],
      ['Seus direitos', `Você pode pedir confirmação, acesso, correção, portabilidade, eliminação e informações sobre o compartilhamento, além de revogar consentimentos (art. 18 da LGPD). Fale por ${contact}. Também é possível reclamar à ANPD.`]];
    main.innerHTML = `<h1>Política de Privacidade</h1><p>Atualizada em dezembro de 2026.</p><div class="card"><h2>Estatísticas de acesso</h2><p>Registramos as páginas visitadas, a origem da visita (campanha ou site) e a passagem pela compra, para melhorar o site e a divulgação. Não usamos cookies de publicidade nem guardamos o seu endereço IP; para quem está conectado ou inicia uma compra, o registro fica ligado à conta por até 400 dias.</p>${sections.map(([t, p]) => `<h2>${t}</h2><p>${p}</p>`).join('')}</div>`;
  },
  async contato() {
    const c = await api('/site');
    main.innerHTML = `<h1>Contato</h1><p>Dúvidas sobre acesso, pagamento ou conteúdo? Fale com a gente.</p><div class="grid">
      ${c.email ? `<a class="card exam" href="mailto:${h(c.email)}"><b>E-mail</b><span>${h(c.email)}</span></a>` : ''}
      ${c.whatsapp ? `<a class="card exam" href="https://wa.me/${h(c.whatsapp)}" target="_blank" rel="noopener"><b>WhatsApp</b><span>+${h(c.whatsapp)}</span></a>` : ''}
      ${c.email || c.whatsapp ? '' : '<p class="card">Os canais de atendimento serão publicados em breve.</p>'}</div>`;
  },
  async concurso(slug) {
    const [{ edital, roles }, { content }, me] = await Promise.all([api(`/exams/${slug}`), api(`/exams/${slug}/page`), getMe().catch(() => ({}))]);
    lastExam = `#/concurso/${slug}`;
    mountExam(main, { edital, roles, content, api, signedIn: Boolean(me.authenticated) });
  },
  async topico(id, roleId) {
    const t = await api(`/topics/${id}${roleId ? `?roleId=${Number(roleId)}` : ''}`);
    main.innerHTML = `<div id="lessonView">${roleId ? `<a class="back" href="#/curso/${Number(roleId)}">‹ Voltar ao curso</a>` : back()}<p class="muted">${h(t.discipline)}${t.navigation ? ` · Aula ${t.navigation.position} de ${t.navigation.total}` : ''}</p><h1>${h(t.title)}</h1>${t.status ? `<div class="inline"><label for="status">Situação da aula</label><select id="status">${Object.entries(STATUS).map(([v, [n]]) => `<option value="${v}"${v === t.status ? ' selected' : ''}>${n}</option>`).join('')}</select>${tip('Marque como você está nesta aula. A escolha é salva na hora e atualiza o progresso do curso.')}</div>` : ''}<div data-panel="aula"><div class="card lesson">${md(t.summary_md)}</div>${materials(t.files)}</div><div data-panel="cards" hidden></div><div data-panel="questoes" hidden></div></div>`;
    const focus = Object.assign(document.createElement('button'), { type: 'button', className: 'focus-btn' });
    const paint = () => {
      const on = document.body.classList.contains('focus-lesson');
      focus.innerHTML = ic(on ? 'minimize-2' : 'maximize-2');
      focus.title = on ? 'Encolher a aula' : 'Expandir a aula';
      focus.setAttribute('aria-label', focus.title);
    };
    focus.onclick = () => { document.body.classList.toggle('focus-lesson'); paint(); };
    paint();
    main.append(focus);
    const status = main.querySelector('#status');
    if (status) status.onchange = async () => {
      status.disabled = true;
      try { await api(`/my/topics/${Number(id)}/status`, 'PUT', { status: status.value }); toast('Situação da aula salva.', 'ok'); }
      catch (err) { toast(err.message, 'error'); }
      status.disabled = false;
    };
    if (t.color) main.querySelector('.lesson').style.setProperty('--accent', t.color);
    let paintLessonBar = () => {};
    const conclude = async () => {
      if (!t.status) { toast('Entre na sua conta para concluir a aula.', 'error'); return ''; }
      try { await api(`/my/topics/${Number(id)}/status`, 'PUT', { status: 'concluido' }); } catch (err) { toast(err.message, 'error'); return ''; }
      t.status = 'concluido';
      if (status) status.value = 'concluido';
      paintLessonBar();
      return 'Aula concluída ✓ As questões respondidas voltam em Revisões';
    };
    if (t.navigation || t.status) {
      const nav = t.navigation ?? {};
      const bar = document.createElement('nav');
      bar.className = 'lesson-bar';
      bar.setAttribute('aria-label', 'Navegação da aula');
      const side = (item, label, arrow) => item
        ? `<a class="btn ghost" href="#/topico/${item.id}/${Number(roleId)}" title="${h(item.title)}">${arrow} ${label}</a>`
        : `<span class="btn ghost is-disabled" aria-disabled="true">${arrow} ${label}</span>`;
      bar.innerHTML = `${side(nav.previous, 'Anterior', '‹')}<span class="lesson-bar-center"></span>${side(nav.next, 'Próxima', '›')}`;
      const center = bar.querySelector('.lesson-bar-center');
      paintLessonBar = () => {
        if (!t.status) {
          center.innerHTML = roleId ? `<a class="btn" href="#/comprar/${Number(roleId)}">Comprar o curso completo</a>` : '';
          return;
        }
        if (t.status === 'concluido') {
          center.innerHTML = '<span class="tag done">Aula concluída ✓</span>';
          return;
        }
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Concluir aula' });
        button.onclick = () => busy(button, 'Salvando…', async () => { if (await conclude()) toast('Aula concluída. Bom estudo!', 'ok'); });
        center.replaceChildren(button);
      };
      paintLessonBar();
      main.append(bar);
      document.body.classList.add('has-lesson-bar');
    }
    if (!mountLesson(main.querySelector('.lesson'), { questions: t.questions, card: (q) => questionCard(q, roleId), conclude })) addTabs(main.querySelector('.lesson'));
    if (t.references_json?.length) main.querySelector('.lesson').insertAdjacentHTML('afterend', `<section class="card refs"><h2>Referências</h2><ul>${t.references_json.map((r) => `<li>${[r.author, r.title, r.edition, r.publisher, r.year].filter(Boolean).map((v) => h(v.replace(/\.$/, ''))).join('. ')}.${r.url ? ` <a href="${h(r.url)}" target="_blank" rel="noopener noreferrer">Acessar</a>` : ''}</li>`).join('')}</ul></section>`);
    studyTabs(main.querySelector('#lessonView'), t, roleId);
    if (t.status) await mountSummary(main, Number(id), api, t.color, upload).catch(() => toast('Não foi possível carregar o seu resumo.', 'error'));
  },
  async erros(roleId) {
    let data;
    if (roleId) {
      const r = await api(`/my/courses/${Number(roleId)}/errors`);
      courseView(r.course, 'Caderno de erros');
      data = r.data.map((q) => ({ ...q, answer_role_id: r.course.role_id }));
    } else {
      ({ data } = await api('/error-book?limit=50'));
      main.innerHTML = '<h1>Caderno de erros</h1>';
    }
    if (!data.length) main.insertAdjacentHTML('beforeend', '<p class="card">Nenhuma questão no caderno. Muito bem!</p>');
    else main.append(questionSession(data, { inBook: true, finishLabel: roleId ? 'Voltar ao curso' : 'Ir para Hoje', finishHref: roleId ? `#/curso/${Number(roleId)}` : '#/inicio' }));
  },
  async link(token, mode) {
    history.replaceState(null, '', '#/link'); // tira o token do histórico
    if (!token) { main.innerHTML = '<h1>Link incompleto</h1><p>Abra o link do e-mail outra vez ou <a href="#/entrar">peça um novo</a>.</p>'; return; }
    main.innerHTML = '<section class="card center"><h1>Quase lá!</h1><p>Clique no botão abaixo para entrar e acessar o seu curso.</p><button>Acessar meu curso</button><p role="alert"></p></section>';
    // exige clique: leitores de e-mail que abrem links não consomem o token
    const button = main.querySelector('button');
    button.onclick = () => busy(button, 'Liberando seu acesso…', async () => {
      try { await api('/auth/consume-link', 'POST', { token }); meCache = null; await afterLogin(mode === 'redefinir'); }
      catch (err) {
        const me = await getMe(true).catch(() => ({}));
        main.querySelector('[role=alert]').innerHTML = `${h(err.message)} ${me.authenticated ? '<a href="#/inicio">Você já está conectado: ir para meus cursos</a>' : '<a href="#/entrar">Pedir um novo link</a>'}`;
      }
    });
  },
  async estorno() {
    const me = await getMe(true);
    if (!me.authenticated) { main.innerHTML = '<h1>Solicitar reembolso</h1><p class="card">Entre com o e-mail usado na compra e volte a este link no rodapé. <a href="#/entrar">Entrar</a></p>'; return; }
    const { orders } = await api('/my/refunds');
    const card = (o) => {
      const head = `<h2>${h(o.exam)} · ${h(o.role)}</h2><p>${money(o.amount_cents)} · comprado em ${date(o.paid_at)}</p>`;
      if (o.status === 'refunded') return `<section class="card">${head}<p><b>Valor estornado.</b></p></section>`;
      if (o.id) return `<section class="card">${head}<p><b>Pedido registrado (protocolo ${h(String(o.id))}).</b> ${o.resolved_at ? 'Concluído.' : 'Em processamento.'}</p></section>`;
      if (!o.in_time) return `<section class="card">${head}<p role="note"><b>Não é mais possível solicitar o reembolso por desistência:</b> o prazo terminou em ${date(o.deadline)}.</p>
        <p>O art. 49 do Código de Defesa do Consumidor (Lei nº 8.078/1990) dá 7 dias, contados da assinatura do contrato ou do recebimento do produto ou serviço, para desistir de compras feitas fora do estabelecimento comercial, como as pela internet. O Decreto nº 7.962/2013, art. 5º, aplica esse direito ao comércio eletrônico.</p></section>`;
      return `<form class="card" data-order="${h(o.order_id)}">${head}<p>Você pode desistir até ${date(o.deadline)} e receber o valor integral (art. 49 do CDC). Não é preciso justificar: as perguntas são opcionais e nos ajudam a melhorar.</p>
        <div class="field"><label>Qual o principal motivo?<select name="reason"><option value="">Prefiro não informar</option>${['O conteúdo não era o que eu esperava', 'Qualidade do material', 'Dificuldade para usar o site', 'Desisti do concurso', 'Compra por engano ou repetida', 'Outro'].map((v) => `<option>${v}</option>`).join('')}</select></label></div>
        <div class="field"><label>Conte o que aconteceu<textarea name="details" rows="3" maxlength="1000"></textarea></label></div>
        <div class="field"><label>O que faria você ter ficado?<textarea name="improvement" rows="2" maxlength="1000"></textarea></label></div>
        <p>Após o estorno, o acesso ao curso é encerrado.</p><button>Solicitar reembolso</button><p role="alert"></p></form>`;
    };
    main.innerHTML = `<h1>Solicitar reembolso</h1>${orders.map(card).join('') || '<p class="card">Não encontramos compras pagas nesta conta.</p>'}`;
    main.querySelectorAll('form[data-order]').forEach((form) => onSubmit(form, 'Enviando…', async () => {
      await api('/my/refunds', 'POST', { orderId: form.dataset.order, ...Object.fromEntries(new FormData(form)) });
      toast('Pedido de reembolso registrado.');
      await render();
    }));
  },
  async entrar() {
    const me = await getMe(true);
    if (me.authenticated) {
      main.innerHTML = `<h1>Minha conta</h1><p>Conectado como <b>${h(me.email)}</b>.</p><p><a class="btn" href="#/inicio">Ir para meus cursos</a>${me.is_admin ? ' <a class="btn" href="/admin.html">Abrir painel administrativo</a>' : ''}</p>
        <form class="card" id="data"><h2>Meus dados</h2>${nameField(me.name)}${phoneField(me.phone)}${stateField(me.state)}<button>Atualizar meus dados</button><p role="alert"></p></form>
        <form class="card" id="pw"><h2>${me.has_password ? 'Trocar senha' : 'Criar senha'}</h2>${field('Nova senha', { id: 'newpw', type: 'password', minlength: 8, required: '', autocomplete: 'new-password', placeholder: 'No mínimo 8 caracteres' }, 'Por segurança, só funciona logo depois de entrar pelo link enviado ao seu e-mail.')}<button>${me.has_password ? 'Trocar senha' : 'Criar senha'}</button><p role="alert"></p></form>
        <button id="out" class="ghost">Sair da conta</button>`;
      const out = main.querySelector('#out');
      out.onclick = () => busy(out, 'Saindo…', async () => {
        try { await api('/auth/logout', 'POST', {}); meCache = null; account(false); location.hash = '#/'; } catch (err) { toast(err.message, 'error'); }
      });
      onSubmit(main.querySelector('#data'), 'Salvando…', async (form) => {
        await api('/auth/profile', 'PUT', Object.fromEntries(new FormData(form))).catch(() => { throw new Error('Confira o nome e o WhatsApp (DDD + número).'); });
        meCache = null;
        toast('Seus dados foram atualizados.', 'ok');
      });
      onSubmit(main.querySelector('#pw'), 'Salvando senha…', async (form) => {
        await api('/auth/password', 'POST', { password: form.querySelector('input').value });
        form.reset();
        toast('Senha salva.', 'ok');
      });
      return;
    }
    const email = (id) => field('E-mail', { id, name: 'email', type: 'email', required: '', autocomplete: 'email', placeholder: 'O mesmo e-mail usado na compra' });
    main.innerHTML = `<div class="login"><div class="login-head"><img src="/logo.png" alt="" height="44"><h1>Entre para estudar</h1><p>Use o e-mail da sua compra.</p></div>
      <form class="card" id="pass">${email('email2')}${field('Senha', { id: 'password', name: 'password', type: 'password', required: '', autocomplete: 'current-password', placeholder: 'Sua senha' })}<button>Entrar</button><p role="alert"></p></form>
      <p class="login-links"><button type="button" class="linkbtn" data-t="Primeiro acesso">Primeiro acesso</button><button type="button" class="linkbtn" data-t="Recuperar senha">Esqueci minha senha</button></p>
      <form class="card" id="magic" hidden><h2></h2><p class="muted">Enviamos um link para você entrar e criar sua senha.</p>${email('email1')}<button>Enviar link de acesso</button><p role="alert"></p></form></div>`;
    main.querySelectorAll('.linkbtn').forEach((b) => { b.onclick = () => {
      const box = main.querySelector('#magic');
      box.hidden = false;
      box.querySelector('h2').textContent = b.dataset.t;
      box.querySelector('input').value = main.querySelector('#email2').value;
      box.querySelector('input').focus();
    }; });
    onSubmit(main.querySelector('#magic'), 'Enviando…', async (form) => {
      await api('/auth/request-link', 'POST', Object.fromEntries(new FormData(form)));
      toast('Se o e-mail estiver correto, o link chegará em instantes. Veja também o spam.', 'ok');
    });
    onSubmit(main.querySelector('#pass'), 'Entrando…', async (form) => {
      await api('/auth/login', 'POST', Object.fromEntries(new FormData(form)));
      meCache = null;
      await afterLogin();
    });
  },
};

// uma consulta por vez e reaproveitada entre telas
let meCache;
function getMe(force = false) {
  if (force || !meCache) {
    meCache = api('/auth/me').then((me) => { account(me.authenticated, me.is_admin); return me; });
    meCache.catch(() => { meCache = null; });
  }
  return meCache;
}
function account(on, admin = false) {
  document.querySelector('#acc').innerHTML = on ? `${ic('user')} Minha conta` : 'Entrar';
  for (const [id, icon, label] of [['#bell', 'bell', 'Notificações'], ['#logout', 'log-out', 'Sair']]) {
    const b = document.querySelector(id);
    b.hidden = !on; b.innerHTML = ic(icon); b.title = label; b.setAttribute('aria-label', label);
  }
  if (!on) document.querySelector('#notes').hidden = true;
  document.querySelector('#acc2').textContent = on ? 'Minha conta' : 'Entrar';
  document.querySelector('#adm').hidden = !admin;
  document.querySelector('#mine').hidden = !on;
  document.querySelector('#rev').hidden = !on;
  document.querySelector('.mobile-nav').hidden = !on;
  document.body.classList.toggle('has-mobile-nav', on);
}
const notes = document.querySelector('#notes');
document.querySelector('#bell').onclick = async () => {
  if (!notes.hidden) { notes.hidden = true; return; }
  try {
    const { courses, total } = await api('/my/reviews');
    badge(total);
    const items = courses.flatMap((c) => c.lessons.map((l) => `<li><a href="#/topico/${l.id}/${c.role_id}"><b>${h(l.title)}</b><br><small>${h(c.role)} · ${l.due} ${l.due > 1 ? 'questões' : 'questão'} para revisar</small></a></li>`));
    notes.innerHTML = `<h2>Notificações</h2>${items.length ? `<ul>${items.join('')}</ul><a href="#/revisoes">Ver todas as revisões</a>` : '<p>Nenhuma revisão pendente hoje.</p>'}`;
    notes.hidden = false;
  } catch (err) { toast(err.message, 'error'); }
};
document.querySelector('#logout').onclick = async () => {
  try { await api('/auth/logout', 'POST', {}); meCache = null; account(false); if (location.hash === '#/') render(); else location.hash = '#/'; } catch (err) { toast(err.message, 'error'); }
};
addEventListener('hashchange', () => { notes.hidden = true; });
async function afterLogin(reset) {
  const me = await getMe(true);
  let target = '#/inicio';
  if (reset || !me.has_password) target = '#/senha'; // primeiro acesso
  else if (me.is_admin && !(await api('/my/courses')).data.length) return location.assign('/admin.html');
  if (location.hash === target) render(); else location.hash = target;
}

const utm = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith('utm_')));
function beacon(kind, path, roleId) {
  try { if (localStorage.getItem('cc-notrack')) return; } catch { /* armazenamento bloqueado */ }
  fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ kind, path, roleId, utm, referrer: document.referrer }) }).catch(() => {});
}
function trackView(name, arg) {
  if (name === 'concurso') beacon('exam', `/concurso/${arg}`);
  else if (name === 'comprar') beacon('checkout', `/comprar/${Number(arg)}`, Number(arg));
  else if (['', 'concursos', 'sobre', 'contato', 'entrar'].includes(name)) beacon('page', `/${name}`);
}

// abas por seção: só escondem trechos, sem mudar o texto (grifos e resumo continuam iguais)
// Aula, Flashcards e Questões em abas separadas
function studyTabs(view, t, roleId) {
  const panel = (name) => view.querySelector(`[data-panel="${name}"]`);
  const cards = t.flashcards_json ?? [];
  if (cards.length) deck(panel('cards'), cards, (c, knew) => { if (t.status) api('/my/cards', 'POST', { topicId: t.id, front: c.front, knew }).catch(() => {}); });
  panel('questoes').append(...t.questions.map((q) => questionCard(q, roleId)));
  const bar = Object.assign(document.createElement('div'), { className: 'tabs study-tabs' });
  for (const [name, label, count] of [['aula', 'Aula', 1], ['cards', `Flashcards (${cards.length})`, cards.length], ['questoes', `Questões (${t.questions.length})`, t.questions.length]]) {
    if (!count) continue;
    const tab = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', textContent: label });
    tab.setAttribute('aria-pressed', name === 'aula');
    tab.onclick = () => {
      view.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
      for (const b of bar.children) b.setAttribute('aria-pressed', b === tab);
    };
    tab.dataset.tab = name;
    tab.addEventListener('click', () => prefer('cc_aba', name));
    bar.append(tab);
  }
  panel('aula').before(bar);
  bar.querySelector(`[data-tab="${readCookie('cc_aba')}"]`)?.click();
}

function addTabs(lesson) {
  const parts = [...lesson.children];
  const titles = parts.filter((n) => n.tagName === 'H3');
  if (titles.length < 2) return;
  const bar = Object.assign(document.createElement('div'), { className: 'tabs' });
  const pick = (title, tab) => {
    let current = null;
    for (const node of parts) { if (node.tagName === 'H3') current = node; node.hidden = Boolean(title) && current !== title; }
    for (const b of bar.children) b.setAttribute('aria-pressed', b === tab);
  };
  for (const title of [null, ...titles]) {
    const tab = Object.assign(document.createElement('button'), { type: 'button', textContent: title?.textContent ?? 'Aula completa' });
    tab.onclick = () => pick(title, tab);
    bar.append(tab);
  }
  lesson.before(bar);
  pick(null, bar.firstChild);
}

const PAGE_TITLES = { '': 'Estudo para concursos públicos', inicio: 'Hoje', cursos: 'Meus cursos', curso: 'Meu curso', topico: 'Aula', revisoes: 'Revisões de hoje', revisar: 'Revisões de hoje', cartoes: 'Flashcards', erros: 'Caderno de erros', concursos: 'Concursos', concurso: 'Concurso', comprar: 'Comprar o curso', pedido: 'Seu pedido', entrar: 'Entrar', senha: 'Complete seu cadastro', sobre: 'Sobre', contato: 'Contato', privacidade: 'Política de Privacidade', estorno: 'Solicitar reembolso', link: 'Acesso ao curso' };
async function render() {
  const [, name = '', ...args] = location.hash.split('/');
  document.body.classList.remove('has-lesson-bar');
  const tab = ['entrar', 'link'].includes(name) ? '#/entrar' : ['inicio', 'curso', 'erros', 'revisar', 'cartoes', 'topico'].includes(name) ? '#/inicio' : name === 'concurso' ? '#/concursos' : `#/${name}`;
  document.querySelectorAll('header nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === tab));
  const mobile = name === 'cursos' || name === 'curso' ? 'cursos' : ['revisoes', 'revisar', 'erros', 'cartoes'].includes(name) ? 'revisoes' : ['entrar', 'senha', 'estorno'].includes(name) ? 'conta' : 'inicio';
  document.querySelectorAll('.mobile-nav a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.mobile === mobile));
  scrollTo(0, 0);
  trackView(name, args[0]);
  document.body.classList.remove('focus-lesson');
  getMe().then(async (me) => { if (me.authenticated && name !== 'revisoes' && !['link', 'senha'].includes(name)) badge((await api('/my/reviews')).total); }).catch(() => {});
  main.innerHTML = '<p class="wait">Carregando…</p>';
  try { await (views[name] ?? views[''])(...args); } catch (err) { main.innerHTML = `<p class="card">${h(err.message)}</p>`; }
  const heading = main.querySelector('h1');
  document.title = `${heading?.textContent?.trim() || PAGE_TITLES[name] || 'Curso Certo'} · Curso Certo`;
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}
// volta do Mercado Pago
if (new URLSearchParams(location.search).has('retorno')) history.replaceState(null, '', '/#/pedido');
function readCookie(name) { return document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1] ?? ''; }
function setCookie(name, value, days) { document.cookie = `${name}=${value}; max-age=${days * 86400}; path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; }
function prefer(name, value) { if (readCookie('cc_consent') === 'all') setCookie(name, value, 180); }
function askCookies() {
  document.querySelector('.cookie-bar')?.remove();
  const bar = Object.assign(document.createElement('div'), { className: 'cookie-bar card' });
  bar.innerHTML = '<p>Usamos um cookie essencial para o login. Com sua permissão, também guardamos suas preferências de estudo. <a href="#/privacidade">Saiba mais</a></p><div><button type="button" data-v="all">Aceitar</button> <button type="button" class="ghost" data-v="essential">Só o essencial</button></div>';
  bar.onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v) return;
    setCookie('cc_consent', v, 365);
    if (v !== 'all') setCookie('cc_aba', '', 0);
    bar.remove();
  };
  document.body.append(bar);
}
const prefs = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost cookie-link', textContent: 'Preferências de cookies', onclick: askCookies });
document.querySelector('footer').append(prefs);
if (!readCookie('cc_consent')) askCookies();
document.querySelector('.skip-link')?.addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
