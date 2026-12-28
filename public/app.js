const main = document.querySelector('main');
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const md = (s) => h(s).split(/\n{2,}/).map((b) => b
  .replace(/^#{1,3} (.+)$/gm, '<h3>$1</h3>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^- (.+)$/gm, '• $1').replace(/\n/g, '<br>'))
  .map((b) => `<p>${b}</p>`).join('');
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

const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let lastExam = '#/';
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
    main.innerHTML = `<section class="hero"><h1>Estude o que cai no seu concurso</h1><p>Resumos, questões comentadas e caderno de erros.</p></section>
      <input type="search" placeholder="Buscar por concurso, cidade ou UF" aria-label="Buscar concurso"><div id="list"></div>`;
    const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const show = (term = '') => {
      const found = data.filter((e) => plain(`${e.title} ${e.city} ${e.state}`).includes(plain(term)));
      main.querySelector('#list').innerHTML = found.map((e) => `<a class="card exam" href="#/concurso/${h(e.slug)}"><b>${h(e.title)}</b><span>${h(e.city)}/${h(e.state)}</span></a>`).join('')
        || `<p class="card">${data.length ? 'Nenhum concurso encontrado. Tente outro termo.' : 'Nenhum concurso publicado.'}</p>`;
    };
    main.querySelector('input').oninput = (e) => show(e.target.value);
    show();
  },
  async concurso(slug) {
    const { edital, roles } = await api(`/exams/${slug}`);
    lastExam = `#/concurso/${slug}`;
    main.innerHTML = `<a class="back" href="#/">‹ Concursos</a><h1>${h(edital.title)}</h1><p>${h(edital.city)}/${h(edital.state)} · Banca: ${h(edital.board ?? 'a definir')}
      ${edital.notice_url?.startsWith('https://') ? ` · <a href="${h(edital.notice_url)}" rel="noopener" target="_blank">Edital oficial</a>` : ''}</p>
      ${roles.map((r) => `<details class="card"><summary><b>${h(r.title)}</b> <span class="price">${money(r.price_cents)}</span></summary><p><a class="btn" href="#/comprar/${r.id}">Comprar com Pix</a></p>
        ${r.disciplines.map((d) => `<h3>${h(d.discipline)}</h3>${d.topics.map((t) => `<p><a href="#/topico/${t.id}/${r.id}">${h(t.num ?? '')} ${h(t.title)}</a> ${t.is_free_sample ? '<span class="tag">amostra grátis</span>' : '🔒'}</p>`).join('')}`).join('')}</details>`).join('')}`;
  },
  async topico(id, roleId) {
    const t = await api(`/topics/${id}`);
    main.innerHTML = `${back()}<h1>${h(t.title)}</h1><div class="card">${md(t.summary_md ?? '')}</div><h2>Questões</h2>`;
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
      main.innerHTML = `<p>Conectado como <b>${h(me.email)}</b>.</p>${me.is_admin ? '<p><a class="btn" href="/admin.html">Abrir painel administrativo</a></p>' : ''}<form class="card"><p>${me.has_password ? 'Trocar' : 'Criar'} senha (opcional)</p><input type="password" minlength="8" required autocomplete="new-password"> <button>Salvar</button><p role="status"></p></form><button id="out">Sair</button>`;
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
  const tab = ['entrar', 'link'].includes(name) ? '#/entrar' : name === 'erros' ? '#/erros' : '#/';
  document.querySelectorAll('nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === tab));
  scrollTo(0, 0);
  refreshAccount();
  main.innerHTML = '<p>Carregando…</p>';
  try { await (views[name] ?? views[''])(...args); } catch (err) { main.innerHTML = `<p class="card">${h(err.message)}</p>`; }
}
addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
