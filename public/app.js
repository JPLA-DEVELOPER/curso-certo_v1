import { overview, roleInfo } from '/page.js';
import { h, md } from '/md.js';
import { toast, track, busy, ask, tip, date } from '/ui.js';
const main = document.querySelector('main');
const MESSAGES = { locked: 'Conteúdo exclusivo para quem adquiriu este cargo.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde um pouco.', validation_error: 'Confira os dados preenchidos.', locked_course: 'Você não tem acesso a este curso.', answer_correctly_first: 'Acerte a questão antes de removê-la.', not_found: 'Não encontrado.', already_owned: 'Este e-mail já tem acesso a este cargo. Entre na sua conta.', checkout_in_progress: 'Pedido em andamento. Tente em instantes.', payments_unavailable: 'Pagamento indisponível no momento.', invalid_link: 'Link inválido ou vencido. Peça um novo.', recent_link_required: 'Para mudar a senha, saia e entre de novo por um link de e-mail.' };

async function api(path, method = 'GET', body) {
  const res = await track(fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }))
    .catch(() => { throw new Error('Sem conexão com a internet. Verifique e tente de novo.'); });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({})); // o proxy pode responder HTML
  if (res.status === 401 && data.error === 'unauthenticated') { account(false); meCache = null; location.hash = '#/entrar'; }
  if (!res.ok) throw new Error(MESSAGES[data.error] ?? 'Não foi possível concluir. Tente novamente.');
  return data;
}

function questionCard(q, roleId, inBook = false) {
  const el = document.createElement('div');
  el.className = 'card question';
  const options = q.kind === 'certo_errado' ? [{ key: 'C', text: 'Certo' }, { key: 'E', text: 'Errado' }] : q.options;
  el.innerHTML = `${q.topic ? `<small class="muted">${h(q.discipline ? `${q.discipline} · ` : '')}${h(q.topic)}</small>` : ''}<p><b>${q.num}.</b> ${h(q.statement)}</p>
    <div class="inline"><label>Quão seguro você está?<select name="confidence"><option value="certeza">Tenho certeza</option><option value="duvida">Estou em dúvida</option><option value="chute">Vou chutar</option></select></label>${tip('Escolha antes de clicar na alternativa. A informação fica guardada junto com a sua resposta.')}</div>
    <p class="muted">Clique em uma alternativa para responder.</p>
    ${options.map((o) => `<button class="opt" data-k="${h(o.key)}">${h(o.key)}) ${h(o.text)}</button>`).join('')}<output></output>`;
  const out = el.querySelector('output');
  let clientId = crypto.randomUUID(); // o mesmo id é reaproveitado se o envio falhar
  el.querySelectorAll('.opt').forEach((button) => button.addEventListener('click', async () => {
    const all = [...el.querySelectorAll('.opt')];
    all.forEach((b) => { b.disabled = true; });
    button.classList.add('busy');
    out.innerHTML = '<p class="wait">Corrigindo sua resposta…</p>';
    try {
      const r = await api('/progress/answer', 'POST', { questionId: Number(q.id), roleId: Number(roleId), answer: button.dataset.k, confidence: el.querySelector('select').value, clientId });
      clientId = crypto.randomUUID();
      all.forEach((b) => { b.classList.toggle('right', b.dataset.k === r.answer); b.classList.toggle('wrong', b === button && !r.correct); });
      out.innerHTML = `<div class="box ${r.correct ? '' : 'atencao'}"><p><b>${r.correct ? '✓ Você acertou!' : '✗ Você errou.'}</b> Resposta correta: ${h(r.answer)}.</p><p>${h(r.comment)}</p></div><p class="muted">Progresso no curso: ${r.role_completion_percent}%${r.in_error_book && !r.correct ? ' · Questão guardada no caderno de erros' : ''}</p>`;
      if (inBook && r.correct) {
        const remove = Object.assign(document.createElement('button'), { textContent: 'Tirar do caderno de erros' });
        remove.onclick = () => busy(remove, 'Removendo…', async () => {
          try { await api(`/error-book/${q.id}`, 'DELETE'); el.remove(); toast('Questão removida do caderno de erros.', 'ok'); } catch (err) { toast(err.message, 'error'); }
        });
        out.append(remove);
      }
    } catch (err) { out.textContent = ''; toast(err.message, 'error'); }
    all.forEach((b) => { b.disabled = false; });
    button.classList.remove('busy');
  }));
  return el;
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
      try { await task(form); } catch (err) { if (note) note.textContent = err.message; else toast(err.message, 'error'); }
    });
  };
}
const field = (label, attrs, help) => `<div class="field"><div class="inline"><label for="${attrs.id}">${label}</label>${help ? tip(help) : ''}</div><input ${Object.entries(attrs).map(([k, v]) => `${k}="${h(v)}"`).join(' ')}></div>`;
const phoneField = (value = '') => field('WhatsApp com DDD', { id: 'phone', name: 'phone', type: 'tel', required: '', autocomplete: 'tel', placeholder: 'Ex.: (88) 99999-9999', value });
const nameField = (value = '') => field('Nome completo', { id: 'name', name: 'name', required: '', minlength: 3, autocomplete: 'name', placeholder: 'Ex.: Maria da Silva', value });
const stateField = (value) => `<div class="field"><label for="state">Estado onde mora</label><select id="state" name="state" required><option value="">Selecione o estado…</option>${UFS.map((u) => `<option${u === value ? ' selected' : ''}>${u}</option>`).join('')}</select></div>`;
const firstName = (me) => (me.name ?? '').trim().split(/\s+/)[0] || '';
const meter = (percent, label) => `<progress max="100" value="${percent}" aria-label="${h(label)}"></progress>`;
const STATUS = { pendente: ['Não iniciada', ''], em_andamento: ['Em andamento', 'doing'], concluido: ['Concluída', 'done'] };
const posted = (v) => (v ? `<small class="muted">Postada em ${date(v)}</small>` : '');

function courseView(course, title) {
  lastExam = `#/curso/${course.role_id}`;
  main.innerHTML = `<a class="back" href="${lastExam}">‹ Voltar ao curso</a><h1>${title}</h1><p class="muted">${h(course.role)} · ${h(course.exam)}</p>`;
}

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const views = {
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
    main.innerHTML = `<section class="hero welcome"><h1>Boas-vindas${firstName(me) ? `, ${h(firstName(me))}` : ''}!</h1><p>${data.length ? 'Seu curso está liberado. Clique nele para começar a estudar.' : 'Você ainda não tem cursos liberados nesta conta.'}</p></section>
      ${data.length ? `<h2>Meus cursos</h2><div class="grid">${data.map((c, i) => `<a class="card exam course" href="#/curso/${c.role_id}">
        ${c.has_image ? `<img src="/api/exams/${h(c.slug)}/image" alt="">` : ''}
        <span>${i === 0 && recent(c) ? '<span class="tag">Liberado agora</span> ' : ''}${h(c.exam)} · ${h(c.city)}/${h(c.state)}</span><b>${h(c.role)}</b>
        ${meter(c.lessons ? Math.round((100 * c.done) / c.lessons) : 0, 'Progresso no curso')}<span>${c.done} de ${c.lessons} aulas concluídas</span>
        <span class="btn">${c.done ? 'Continuar estudando' : 'Começar a estudar'}</span></a>`).join('')}</div>`
    : '<p class="card">Comprou há pouco? O pagamento pode levar alguns instantes para ser confirmado. Atualize a página em um minuto.</p><p><a class="btn" href="#/concursos">Ver concursos disponíveis</a></p>'}`;
  },
  async curso(roleId) {
    const { course, stats, disciplines } = await api(`/my/courses/${Number(roleId)}`);
    lastExam = `#/curso/${course.role_id}`;
    const all = disciplines.flatMap((d) => d.lessons);
    const next = all.find((l) => l.status === 'em_andamento') ?? all.find((l) => l.status === 'pendente');
    const tile = (label, value, help, extra = '') => `<div class="card stat"><div class="inline"><small>${label}</small>${tip(help)}</div><b>${value}</b>${extra}</div>`;
    main.innerHTML = `<a class="back" href="#/inicio">‹ Meus cursos</a><h1>${h(course.role)}</h1>
      <p class="muted">${h(course.exam)} · ${h(course.city)}/${h(course.state)}${course.expires_at ? ` · Acesso até ${date(course.expires_at)}` : ''}</p>
      <section class="grid dashboard" aria-label="Seu desempenho">
        ${tile('Progresso do curso', `${stats.percent}%`, 'Parte das aulas em que você já respondeu todas as questões.', meter(stats.percent, 'Progresso do curso'))}
        ${tile('Aulas concluídas', `${stats.done} de ${stats.lessons}`, 'A aula é concluída quando você responde todas as questões dela.')}
        ${tile('Questões respondidas', `${stats.answered} de ${stats.questions}`, 'Cada questão conta uma vez, mesmo que você responda de novo.')}
        ${tile('Acertos', stats.answered ? `${stats.accuracy}%` : '—', 'Considera a sua resposta mais recente em cada questão.', stats.answered ? `<span class="muted">${stats.correct} certas</span>` : '')}
        ${tile('Revisões de hoje', stats.due, 'Questões respondidas há alguns dias (o padrão é 7) que já vale a pena refazer.', stats.due ? `<a href="#/revisar/${course.role_id}">Fazer revisão</a>` : '<span class="muted">Nada pendente</span>')}
        ${tile('Caderno de erros', stats.errors, 'Toda questão que você errar fica guardada aqui. Depois de acertar, você pode tirá-la.', stats.errors ? `<a href="#/erros/${course.role_id}">Ver questões</a>` : '<span class="muted">Nenhuma questão</span>')}
      </section>
      ${next ? `<p><a class="btn" href="#/topico/${next.id}/${course.role_id}">${stats.answered ? 'Continuar de onde parei' : 'Começar a primeira aula'}</a></p>` : ''}
      <h2>Disciplinas e aulas</h2>${disciplines.map((d) => `<section class="card"><div class="split"><h3>${h(d.discipline)}</h3><small class="muted">${d.done} de ${d.lessons.length} concluídas</small></div>
        <ol class="lessons">${d.lessons.map((l) => `<li><a href="#/topico/${l.id}/${course.role_id}"><span class="num">${l.num}</span><span class="grow"><b>Aula ${l.num}: ${h(l.title)}</b>${posted(l.published_at)}</span><span class="tag ${STATUS[l.status][1]}">${STATUS[l.status][0]}</span></a></li>`).join('')}</ol></section>`).join('') || '<p class="card">As aulas deste curso serão publicadas em breve.</p>'}`;
  },
  async revisar(roleId) {
    const { course, data } = await api(`/my/courses/${Number(roleId)}/reviews`);
    courseView(course, 'Revisões de hoje');
    if (!data.length) main.insertAdjacentHTML('beforeend', '<p class="card">Nenhuma revisão pendente. Volte outro dia!</p>');
    main.append(...data.map((q) => questionCard(q, course.role_id)));
  },
  async comprar(roleId) {
    const saved = JSON.parse(localStorage.getItem('pix') ?? '{}');
    const claim = saved.claim ?? `${crypto.randomUUID()}${crypto.randomUUID()}`;
    localStorage.setItem('pix', JSON.stringify({ ...saved, claim }));
    main.innerHTML = `${back()}<h1>Pagamento por Pix</h1><form class="card"><p>Preencha seus dados para gerar o código Pix. Veja a <a href="#/privacidade">Política de Privacidade</a>.</p>
      ${nameField()}${phoneField()}
      ${field('E-mail que você vai usar para entrar', { id: 'email', name: 'email', type: 'email', required: '', autocomplete: 'email', placeholder: 'Ex.: maria@email.com' }, 'É para este e-mail que enviamos o link do curso. Confira se está certo.')}
      <button>Gerar código Pix</button><p role="alert"></p></form>`;
    onSubmit(main.querySelector('form'), 'Gerando seu Pix…', async (form) => {
      const o = await api('/checkout/pix', 'POST', { ...Object.fromEntries(new FormData(form)), roleId: Number(roleId), claim });
      localStorage.setItem('pix', JSON.stringify({ claim, orderId: o.orderId }));
      sessionStorage.setItem('qr', JSON.stringify(o));
      location.hash = '#/pedido';
    });
  },
  async pedido() {
    const { claim, orderId } = JSON.parse(localStorage.getItem('pix') ?? '{}');
    if (!orderId) { main.innerHTML = '<p class="card">Nenhum pedido feito neste navegador. <a href="#/concursos">Ver concursos</a></p>'; return; }
    const o = JSON.parse(sessionStorage.getItem('qr') ?? '{}');
    main.innerHTML = `<h1>Pague com Pix</h1><div class="card">${o.orderId === orderId ? `<p>Abra o app do seu banco e leia o QR Code, ou copie o código.</p><img alt="QR Code Pix" width="240" src="data:image/png;base64,${h(o.qr_code_base64)}">
      <div class="inline"><label for="code">Pix copia e cola</label>${tip('No app do banco, escolha Pix, depois "Pix copia e cola" e cole este código.')}</div><textarea id="code" readonly rows="4">${h(o.qr_code)}</textarea><p><button id="copy">Copiar código Pix</button></p>` : ''}<p id="st" class="wait" role="status">Aguardando a confirmação do pagamento… Esta tela atualiza sozinha.</p></div>`;
    main.querySelector('#copy')?.addEventListener('click', () => copy(o.qr_code));
    const mine = main.querySelector('#st');
    const check = async () => {
      if (!location.hash.startsWith('#/pedido') || !mine.isConnected) return;
      const r = await api('/checkout/status', 'POST', { orderId, claim }).catch(() => ({ status: 'pending' }));
      if (r.status === 'pending') return setTimeout(check, 5000);
      mine.classList.remove('wait');
      if (r.status !== 'paid') { mine.textContent = 'Este pedido foi encerrado. Gere um novo Pix.'; return; }
      mine.innerHTML = 'Pagamento confirmado! Enviamos para o seu e-mail o link que abre o curso (veja também o spam). <a href="#/entrar">Não recebeu? Peça outro</a>.';
      toast('Pagamento confirmado!', 'ok');
    };
    check();
  },
  async '' () {
    const { data } = await api('/exams');
    main.innerHTML = `<section class="hero"><h1>Estude o que cai no concurso da sua cidade</h1><p>Resumos por tópico, questões comentadas e revisão dos seus erros, organizados por cargo.</p>
        <p><a class="btn" href="#/concursos">Ver concursos disponíveis</a></p></section>
      <h2>Como funciona</h2><ol class="grid steps"><li><b>Escolha seu cargo</b>Veja as disciplinas e experimente os tópicos grátis.</li>
        <li><b>Libere com Pix</b>O link de acesso chega no seu e-mail.</li><li><b>Estude e revise</b>Responda, leia os comentários e refaça o que errou.</li></ol>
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
    main.innerHTML = `<h1>Sobre o Curso Certo</h1><div class="card"><p>O Curso Certo ajuda quem vai prestar concurso municipal a estudar com foco: o conteúdo é organizado por concurso, cargo e disciplina.</p>
      <p>Cada tópico traz um resumo e questões comentadas. O que você erra vai para o caderno de erros, para revisar depois.</p>
      <p>Os resumos e as questões são gerados com apoio de inteligência artificial a partir de textos oficiais e revisados antes da publicação. Na dúvida, vale sempre o edital e a lei.</p></div>`;
  },
  async privacidade() {
    const c = await api('/site');
    const who = [c.seller ?? 'Curso Certo', c.document && `CPF/CNPJ ${c.document}`].filter(Boolean).join(', ');
    const contact = c.email ? `<a href="mailto:${h(c.email)}">${h(c.email)}</a>` : 'os canais da página <a href="#/contato">Contato</a>';
    const sections = [
      ['Quem é responsável', `${h(who)} é o controlador dos dados tratados neste site. Contato: ${contact}.`],
      ['Dados que coletamos', 'Nome, e-mail, WhatsApp e estado; senha (guardada apenas de forma protegida); pedidos e acessos; respostas e progresso nos estudos; e registros técnicos, como endereço IP, para segurança.'],
      ['Para que usamos', 'Criar sua conta, processar a compra, liberar o curso, registrar seu progresso, prestar suporte, prevenir fraudes e cumprir obrigações legais. As bases são a execução do contrato, a obrigação legal e o legítimo interesse (art. 7º da LGPD).'],
      ['Com quem compartilhamos', 'Somente com fornecedores necessários ao serviço: Mercado Pago (pagamentos), Brevo (e-mails), Render e serviços de banco de dados e armazenamento em nuvem (hospedagem). Alguns podem tratar dados fora do Brasil. Não vendemos seus dados.'],
      ['Cookies e conteúdo externo', 'Usamos um cookie para manter você conectado e o armazenamento do navegador para o funcionamento do site. Vídeos do YouTube, quando exibidos, seguem a política do Google.'],
      ['Por quanto tempo guardamos', 'Enquanto a conta existir. Registros de compra são mantidos pelo prazo exigido pela legislação.'],
      ['Seus direitos', `Você pode pedir confirmação, acesso, correção, portabilidade, eliminação e informações sobre o compartilhamento, além de revogar consentimentos (art. 18 da LGPD). Fale por ${contact}. Também é possível reclamar à ANPD.`]];
    main.innerHTML = `<h1>Política de Privacidade</h1><p>Atualizada em dezembro de 2026.</p><div class="card">${sections.map(([t, p]) => `<h2>${t}</h2><p>${p}</p>`).join('')}</div>`;
  },
  async contato() {
    const c = await api('/site');
    main.innerHTML = `<h1>Contato</h1><p>Dúvidas sobre acesso, pagamento ou conteúdo? Fale com a gente.</p><div class="grid">
      ${c.email ? `<a class="card exam" href="mailto:${h(c.email)}"><b>E-mail</b><span>${h(c.email)}</span></a>` : ''}
      ${c.whatsapp ? `<a class="card exam" href="https://wa.me/${h(c.whatsapp)}" target="_blank" rel="noopener"><b>WhatsApp</b><span>+${h(c.whatsapp)}</span></a>` : ''}
      ${c.email || c.whatsapp ? '' : '<p class="card">Os canais de atendimento serão publicados em breve.</p>'}</div>`;
  },
  async concurso(slug) {
    const [{ edital, roles }, { content }] = await Promise.all([api(`/exams/${slug}`), api(`/exams/${slug}/page`)]);
    lastExam = `#/concurso/${slug}`;
    const selling = roles.filter((r) => r.disciplines.length); // só cargos com curso pronto
    main.innerHTML = `<a class="back" href="#/concursos">‹ Concursos</a>${edital.has_image ? `<img class="banner" src="/api/exams/${h(edital.slug)}/image" alt="">` : ''}
      <h1>${h(edital.title)}</h1><p>${h(edital.city)}/${h(edital.state)} · Banca: ${h(edital.board ?? 'a definir')}
      ${edital.notice_url?.startsWith('https://') ? ` · <a href="${h(edital.notice_url)}" rel="noopener" target="_blank">Edital oficial</a>` : ''}
      ${edital.has_notice ? ` · <a href="/api/exams/${h(edital.slug)}/edital" download>Baixar edital (PDF)</a>` : ''}</p>${overview(content)}
      ${selling.length ? `<h2>Para qual cargo você vai concorrer?</h2><select id="role" aria-label="Cargo">${selling.map((r) => `<option value="${r.id}">${h(r.title)}</option>`).join('')}</select><div id="info"></div>` : '<p class="card">Os cursos deste concurso serão publicados em breve.</p>'}`;
    const select = main.querySelector('#role');
    if (!select) return;
    const show = () => {
      const r = selling.find((x) => String(x.id) === select.value);
      main.querySelector('#info').innerHTML = `<div class="buy"><div><b>Curso para ${h(r.title)}</b><span>${money(r.price_cents)}</span></div><a class="btn" href="#/comprar/${r.id}">Comprar este curso com Pix</a></div>
        ${roleInfo(content, r.id)}<h2>Aulas do curso</h2>${r.disciplines.map((d) => `<div class="card"><h3>${h(d.discipline)}</h3><ol class="lessons">${d.topics.map((t) => `<li><a href="#/topico/${t.id}/${r.id}"><span class="num">${t.num}</span><span class="grow"><b>Aula ${t.num}: ${h(t.title)}</b>${posted(t.published_at)}</span>${t.is_free_sample ? '<span class="tag done">Grátis</span>' : '<span class="tag">🔒 No curso completo</span>'}</a></li>`).join('')}</ol></div>`).join('')}`;
    };
    select.onchange = show;
    show();
  },
  async topico(id, roleId) {
    const t = await api(`/topics/${id}`);
    main.innerHTML = `${back()}<p class="muted">${h(t.discipline)}</p><h1>${h(t.title)}</h1><div class="card lesson">${md(t.summary_md)}</div>${materials(t.files)}<h2>Questões da aula</h2>`;
    if (t.color) main.querySelector('.lesson').style.setProperty('--accent', t.color);
    main.append(...t.questions.map((q) => questionCard(q, roleId)));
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
    main.append(...data.map((q) => questionCard(q, q.answer_role_id, true)));
  },
  async link(token) {
    history.replaceState(null, '', '#/link'); // tira o token do histórico
    if (!token) { main.innerHTML = '<h1>Link incompleto</h1><p>Abra o link do e-mail outra vez ou <a href="#/entrar">peça um novo</a>.</p>'; return; }
    main.innerHTML = '<section class="card center"><h1>Quase lá!</h1><p>Clique no botão abaixo para entrar e acessar o seu curso.</p><button>Acessar meu curso</button><p role="alert"></p></section>';
    // exige clique: leitores de e-mail que abrem links não consomem o token
    const button = main.querySelector('button');
    button.onclick = () => busy(button, 'Liberando seu acesso…', async () => {
      try { await api('/auth/consume-link', 'POST', { token }); meCache = null; await afterLogin(); }
      catch (err) {
        const me = await getMe(true).catch(() => ({}));
        main.querySelector('[role=alert]').innerHTML = `${h(err.message)} ${me.authenticated ? '<a href="#/inicio">Você já está conectado: ir para meus cursos</a>' : '<a href="#/entrar">Pedir um novo link</a>'}`;
      }
    });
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
    main.innerHTML = `<h1>Entrar</h1><form class="card" id="magic"><h2>Receber link por e-mail</h2><p>Use no primeiro acesso ou se esqueceu a senha.</p>${email('email1')}<button>Enviar link de acesso</button><p role="alert"></p></form>
      <form class="card" id="pass"><h2>Entrar com senha</h2>${email('email2')}${field('Senha', { id: 'password', name: 'password', type: 'password', required: '', autocomplete: 'current-password', placeholder: 'Sua senha' })}<button>Entrar</button><p role="alert"></p></form>`;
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
  document.querySelector('#acc').textContent = on ? 'Minha conta' : 'Entrar';
  document.querySelector('#adm').hidden = !admin;
  document.querySelector('#mine').hidden = !on;
}
async function afterLogin() {
  const me = await getMe(true);
  let target = '#/inicio';
  if (!me.has_password) target = '#/senha'; // primeiro acesso
  else if (me.is_admin && !(await api('/my/courses')).data.length) return location.assign('/admin.html');
  if (location.hash === target) render(); else location.hash = target;
}

async function render() {
  const [, name = '', ...args] = location.hash.split('/');
  const tab = ['entrar', 'link'].includes(name) ? '#/entrar' : ['inicio', 'curso', 'erros', 'revisar'].includes(name) ? '#/inicio' : name === 'concurso' ? '#/concursos' : `#/${name}`;
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === tab));
  scrollTo(0, 0);
  getMe().catch(() => {});
  main.innerHTML = '<p class="wait">Carregando…</p>';
  try { await (views[name] ?? views[''])(...args); } catch (err) { main.innerHTML = `<p class="card">${h(err.message)}</p>`; }
}
addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
