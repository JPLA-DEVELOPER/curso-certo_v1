import { h, md } from '/md.js';
const main = document.querySelector('main');
const MESSAGES = { locked: 'Conteúdo exclusivo para quem adquiriu este cargo.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde um pouco.', validation_error: 'Confira os dados (senha com 8+ caracteres).', answer_correctly_first: 'Acerte a questão antes de removê-la.', not_found: 'Não encontrado.', already_owned: 'Este e-mail já tem acesso a este cargo. Entre na sua conta.', checkout_in_progress: 'Pedido em andamento. Tente em instantes.', payments_unavailable: 'Pagamento indisponível no momento.', invalid_link: 'Link inválido ou vencido. Peça um novo.', recent_link_required: 'Para mudar a senha, saia e entre de novo por um link de e-mail.' };

async function api(path, method = 'GET', body) {
  const res = await fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('Sem conexão.'); });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({})); // o proxy pode responder HTML
  if (res.status === 401 && data.error === 'unauthenticated') location.hash = '#/entrar';
  if (!res.ok) throw new Error(MESSAGES[data.error] ?? 'Não foi possível concluir. Tente novamente.');
  return data;
}

function questionCard(q, roleId, inBook = false) {
  const el = document.createElement('div');
  el.className = 'card question';
  const options = q.kind === 'certo_errado' ? [{ key: 'C', text: 'Certo' }, { key: 'E', text: 'Errado' }] : q.options;
  el.innerHTML = `<p><b>${q.num}.</b> ${h(q.statement)}</p>
    <label>Confiança <select><option value="certeza">Certeza</option><option value="duvida">Dúvida</option><option value="chute">Chute</option></select></label>
    ${options.map((o) => `<button class="opt" data-k="${h(o.key)}">${h(o.key)}) ${h(o.text)}</button>`).join('')}<output></output>`;
  const out = el.querySelector('output');
  let clientId = crypto.randomUUID(); // o mesmo id é reaproveitado se o envio falhar
  el.querySelectorAll('.opt').forEach((button) => button.addEventListener('click', async () => {
    try {
      const r = await api('/progress/answer', 'POST', { questionId: Number(q.id), roleId: Number(roleId), answer: button.dataset.k, confidence: el.querySelector('select').value, clientId });
      clientId = crypto.randomUUID();
      el.querySelectorAll('.opt').forEach((b) => { b.classList.toggle('right', b.dataset.k === r.answer); b.classList.toggle('wrong', b === button && !r.correct); });
      out.innerHTML = `<p><b>${r.correct ? 'Você acertou' : 'Você errou'}</b>. Gabarito: ${h(r.answer)}. ${h(r.comment)}</p><p>Cargo concluído: ${r.role_completion_percent}%</p>`;
      if (inBook && r.correct) {
        const remove = Object.assign(document.createElement('button'), { textContent: 'Remover do caderno' });
        remove.onclick = async () => { await api(`/error-book/${q.id}`, 'DELETE'); el.remove(); };
        out.append(remove);
      }
    } catch (err) { out.textContent = err.message; }
  }));
  return el;
}

const player = (f) => (f.youtube_id
  ? `<iframe src="https://www.youtube-nocookie.com/embed/${h(f.youtube_id)}" title="${h(f.title)}" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen" allowfullscreen loading="lazy"></iframe>`
  : f.mime.startsWith('video') ? `<video controls preload="metadata" src="/api/files/${h(f.id)}"></video>`
  : f.mime.startsWith('audio') ? `<audio controls preload="none" src="/api/files/${h(f.id)}"></audio>`
  : `<a class="btn" href="/api/files/${h(f.id)}" target="_blank">Abrir PDF</a>`);
const materials = (files = []) => [['Vídeos', 'video'], ['Áudios', 'audio'], ['Material em PDF', 'application']].map(([title, type]) => {
  const found = files.filter((f) => f.mime.startsWith(type));
  return found.length ? `<h2>${title}</h2>${found.map((f) => `<div class="card"><p><b>${h(f.title)}</b></p>${player(f)}</div>`).join('')}` : '';
}).join('');
const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let lastExam = '#/concursos';
const examCard = (e) => `<a class="card exam" href="#/concurso/${h(e.slug)}"><b>${h(e.title)}</b><span>${h(e.city)}/${h(e.state)}</span></a>`;
const back = () => `<a class="back" href="${h(lastExam)}">‹ Voltar</a>`;
async function copy(button, text) {
  try { await navigator.clipboard.writeText(text); button.textContent = 'Código copiado'; }
  catch { main.querySelector('textarea').select(); button.textContent = 'Selecione e copie o código'; }
}

const views = {
  async comprar(roleId) {
    const saved = JSON.parse(localStorage.getItem('pix') ?? '{}');
    const claim = saved.claim ?? `${crypto.randomUUID()}${crypto.randomUUID()}`;
    localStorage.setItem('pix', JSON.stringify({ ...saved, claim }));
    main.innerHTML = `${back()}<h1>Pagamento por Pix</h1><form class="card"><p>Seu e-mail será o seu login.</p><input name="email" type="email" required placeholder="E-mail"> <button>Gerar Pix</button><p role="alert"></p></form>`;
    main.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      e.submitter.disabled = true;
      try {
        const o = await api('/checkout/pix', 'POST', { email: e.target.email.value, roleId: Number(roleId), claim });
        localStorage.setItem('pix', JSON.stringify({ claim, orderId: o.orderId }));
        sessionStorage.setItem('qr', JSON.stringify(o));
        location.hash = '#/pedido';
      } catch (err) { e.submitter.disabled = false; main.querySelector('[role=alert]').textContent = err.message; }
    };
  },
  async pedido() {
    const { claim, orderId } = JSON.parse(localStorage.getItem('pix') ?? '{}');
    if (!orderId) { main.innerHTML = '<p>Nenhum pedido neste navegador.</p>'; return; }
    const o = JSON.parse(sessionStorage.getItem('qr') ?? '{}');
    main.innerHTML = `<h1>Seu pedido</h1><div class="card">${o.orderId === orderId ? `<img alt="QR Code Pix" width="240" src="data:image/png;base64,${h(o.qr_code_base64)}"><p><textarea readonly rows="4" style="width:100%">${h(o.qr_code)}</textarea></p><button id="copy">Copiar código Pix</button>` : ''}<p id="st" role="status">Aguardando pagamento…</p></div>`;
    main.querySelector('#copy')?.addEventListener('click', (e) => copy(e.target, o.qr_code));
    const mine = main.querySelector('#st');
    const check = async () => {
      if (!location.hash.startsWith('#/pedido') || !mine.isConnected) return;
      const r = await api('/checkout/status', 'POST', { orderId, claim }).catch(() => ({ status: 'pending' }));
      if (r.status === 'pending') return setTimeout(check, 5000);
      const st = main.querySelector('#st');
      if (r.status !== 'paid') { st.textContent = 'Pedido encerrado. Gere um novo Pix.'; return; }
      st.innerHTML = 'Pagamento confirmado! Enviamos um link de acesso para o seu e-mail (veja também o spam). <a href="#/entrar">Não recebeu? Peça outro</a>.';
    };
    check();
  },
  async '' () {
    const { data } = await api('/exams');
    main.innerHTML = `<section class="hero"><h1>Estude o que cai no concurso da sua cidade</h1><p>Resumos por tópico, questões comentadas e revisão dos seus erros, organizados por cargo.</p>
        <p><a class="btn" href="#/concursos">Ver concursos</a></p></section>
      <h2>Como funciona</h2><ol class="grid steps"><li><b>Escolha seu cargo</b>Veja as disciplinas e experimente os tópicos grátis.</li>
        <li><b>Libere com Pix</b>O link de acesso chega no seu e-mail.</li><li><b>Estude e revise</b>Responda, leia os comentários e refaça o que errou.</li></ol>
      ${data.length ? `<h2>Concursos disponíveis</h2><div class="grid">${data.slice(0, 4).map(examCard).join('')}</div>` : ''}`;
  },
  async concursos() {
    const { data } = await api('/exams');
    main.innerHTML = '<h1>Concursos</h1><input type="search" placeholder="Buscar por nome do concurso" aria-label="Buscar concurso"><div class="grid"><select id="uf" aria-label="Estado"></select><select id="city" aria-label="Cidade"></select></div><div id="list" class="grid"></div>';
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
  async contato() {
    const c = await api('/site');
    main.innerHTML = `<h1>Contato</h1><p>Dúvidas sobre acesso, pagamento ou conteúdo? Fale com a gente.</p><div class="grid">
      ${c.email ? `<a class="card exam" href="mailto:${h(c.email)}"><b>E-mail</b><span>${h(c.email)}</span></a>` : ''}
      ${c.whatsapp ? `<a class="card exam" href="https://wa.me/${h(c.whatsapp)}" target="_blank" rel="noopener"><b>WhatsApp</b><span>+${h(c.whatsapp)}</span></a>` : ''}
      ${c.email || c.whatsapp ? '' : '<p class="card">Os canais de atendimento serão publicados em breve.</p>'}</div>`;
  },
  async concurso(slug) {
    const { edital, roles } = await api(`/exams/${slug}`);
    lastExam = `#/concurso/${slug}`;
    main.innerHTML = `<a class="back" href="#/concursos">‹ Concursos</a><h1>${h(edital.title)}</h1><p>${h(edital.city)}/${h(edital.state)} · Banca: ${h(edital.board ?? 'a definir')}
      ${edital.notice_url?.startsWith('https://') ? ` · <a href="${h(edital.notice_url)}" rel="noopener" target="_blank">Edital oficial</a>` : ''}
      ${edital.has_notice ? ` · <a href="/api/exams/${h(edital.slug)}/edital" download>Baixar edital (PDF)</a>` : ''}</p>
      ${roles.map((r) => `<details class="card"><summary><b>${h(r.title)}</b> <span class="price">${money(r.price_cents)}</span></summary><p><a class="btn" href="#/comprar/${r.id}">Comprar com Pix</a></p>
        ${r.disciplines.map((d) => `<h3>${h(d.discipline)}</h3>${d.topics.map((t) => `<p><a href="#/topico/${t.id}/${r.id}">${h(t.num ?? '')} ${h(t.title)}</a> ${t.is_free_sample ? '<span class="tag">amostra grátis</span>' : '🔒'}</p>`).join('')}`).join('')}</details>`).join('')}`;
  },
  async topico(id, roleId) {
    const t = await api(`/topics/${id}`);
    main.innerHTML = `${back()}<h1>${h(t.title)}</h1><div class="card lesson">${md(t.summary_md)}</div>${materials(t.files)}<h2>Questões</h2>`;
    if (t.color) main.querySelector('.lesson').style.setProperty('--accent', t.color);
    main.append(...t.questions.map((q) => questionCard(q, roleId)));
  },
  async erros() {
    const { data } = await api('/error-book?limit=50');
    main.innerHTML = `<h1>Caderno de erros</h1>${data.length ? '' : '<p>Nenhuma questão no caderno.</p>'}`;
    main.append(...data.map((q) => questionCard(q, q.answer_role_id, true)));
  },
  async link(token) {
    history.replaceState(null, '', '#/link'); // tira o token do histórico
    if (!token) { main.innerHTML = '<h1>Link incompleto</h1><p>Abra o link do e-mail outra vez ou <a href="#/entrar">peça um novo</a>.</p>'; return; }
    main.innerHTML = '<h1>Confirmar acesso</h1><p>Toque no botão para entrar na sua conta.</p><button>Entrar</button><p role="alert"></p>';
    // exige clique: leitores de e-mail que abrem links não consomem o token
    main.querySelector('button').onclick = async () => {
      try { await api('/auth/consume-link', 'POST', { token }); await afterLogin(); }
      catch (err) { main.querySelector('[role=alert]').textContent = err.message; }
    };
  },
  async entrar() {
    const me = await api('/auth/me');
    if (me.authenticated) {
      main.innerHTML = `<h1>Minha conta</h1><p>Conectado como <b>${h(me.email)}</b>.</p><p><a class="btn" href="#/erros">Abrir meu caderno de erros</a></p>${me.is_admin ? '<p><a class="btn" href="/admin.html">Abrir painel administrativo</a></p>' : ''}<form class="card"><p>${me.has_password ? 'Trocar' : 'Criar'} senha (opcional)</p><input type="password" minlength="8" required autocomplete="new-password"> <button>Salvar</button><p role="status"></p></form><button id="out">Sair</button>`;
      main.querySelector('#out').onclick = async () => { await api('/auth/logout', 'POST', {}); account(false); location.hash = '#/'; };
      main.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const status = main.querySelector('[role=status]');
        try { await api('/auth/password', 'POST', { password: e.target.querySelector('input').value }); status.textContent = 'Senha salva.'; }
        catch (err) { status.textContent = err.message; }
      };
      return;
    }
    main.innerHTML = '<h1>Entrar</h1><form class="card" id="magic"><p>Receba um link de acesso. Serve para o primeiro acesso e para quem esqueceu a senha.</p><input name="email" type="email" required placeholder="E-mail"> <button>Enviar link</button><p role="status"></p></form><form class="card" id="pass"><p>Ou entre com senha</p><input name="email" type="email" required placeholder="E-mail"> <input name="password" type="password" required placeholder="Senha"> <button>Entrar</button><p role="status"></p></form>';
    const submit = (id, path, done) => {
      const form = main.querySelector(id);
      form.onsubmit = async (e) => {
        e.preventDefault();
        try { await api(path, 'POST', Object.fromEntries(new FormData(form))); done(form); }
        catch (err) { form.querySelector('[role=status]').textContent = err.message; }
      };
    };
    submit('#magic', '/auth/request-link', (f) => { f.querySelector('[role=status]').textContent = 'Se o e-mail estiver correto, o link chegará em instantes.'; });
    submit('#pass', '/auth/login', afterLogin);
  },
};

const account = (on, admin = false) => {
  document.querySelector('#acc').textContent = on ? 'Minha conta' : 'Entrar';
  document.querySelector('#adm').hidden = !admin;
};
const afterLogin = async () => {
  if ((await api('/auth/me')).is_admin) location.assign('/admin.html');
  else if (location.hash === '#/entrar') render();
  else location.hash = '#/entrar';
};
const refreshAccount = () => api('/auth/me').then((me) => account(me.authenticated, me.is_admin)).catch(() => {});

async function render() {
  const [, name = '', ...args] = location.hash.split('/');
  const tab = ['entrar', 'link'].includes(name) ? '#/entrar' : ['erros'].includes(name) ? '#/entrar' : name === 'concurso' ? '#/concursos' : `#/${name}`;
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === tab));
  scrollTo(0, 0);
  refreshAccount();
  main.innerHTML = '<p>Carregando…</p>';
  try { await (views[name] ?? views[''])(...args); } catch (err) { main.innerHTML = `<p class="card">${h(err.message)}</p>`; }
}
addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
