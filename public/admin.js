const main = document.querySelector('main');
const out = document.querySelector('#out');
const say = (t) => { document.querySelector('#msg').textContent = t; };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ERRORS = { invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde alguns minutos.', not_allowed: 'Ação não permitida. Para publicar é preciso ter questões; para excluir, o tópico deve estar despublicado.', unpublish_first: 'Despublique o tópico antes de gerar de novo.' };

async function request(path, method = 'GET', body) {
  const res = await fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const msg = data.issues?.map((i) => `${i.field.replace('body.', '')}: ${i.message}`).join('; ') ?? ERRORS[data.error] ?? 'Não foi possível concluir.';
  say(msg);
  if (data.error === 'unauthenticated') login();
  throw new Error(msg);
}
const api = (path, method, body) => request(`/admin${path}`, method, body);

// campos: [nome, rótulo, tipo ou opções, valor inicial]
function form(fields, label, submit) {
  const f = el('form', { className: 'card' });
  for (const [name, text, type = 'text', value = ''] of fields) {
    const input = Array.isArray(type) ? el('select', { name }, ...type.map(([v, t]) => el('option', { value: v, textContent: t })))
      : el(type === 'area' ? 'textarea' : 'input', type === 'area' ? { name, rows: 6 } : { name, type });
    if (type === 'checkbox') input.checked = Boolean(value); else input.value = value ?? '';
    f.append(el('label', { className: type === 'checkbox' ? 'check' : '' }, ...(type === 'checkbox' ? [input, text] : [text, input])));
  }
  f.append(el('button', { textContent: label }));
  f.onsubmit = async (e) => {
    e.preventDefault();
    say('');
    const data = Object.fromEntries(new FormData(f));
    for (const i of f.querySelectorAll('[type=checkbox]')) data[i.name] = i.checked;
    await submit(data);
  };
  return f;
}
const button = (textContent, fn, className = 'ghost') => el('button', { type: 'button', textContent, className, onclick: async () => { say(''); await fn(); } });
const list = (title, items) => el('section', { className: 'card' }, el('h2', { textContent: `${title} (${items.length})` }),
  ...(items.length ? items.map(([text, ...actions]) => el('div', { className: 'row' }, el('span', { textContent: text }), el('span', {}, ...actions))) : [el('p', { textContent: 'Nada por aqui ainda.' })]));
const day = (v) => (v ? new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' }) : '');

let data, tab = 'Concursos';
const save = async (path, body, method = 'POST') => { await api(path, method, body); await home(); say('Salvo.'); };
const examName = (id) => data.exams.find((e) => e.id === id)?.title ?? id;
const roleName = (id) => data.roles.find((r) => r.id === id)?.title ?? 'Comum a todos';
const examOptions = () => data.exams.map((e) => [e.id, e.title]);
const roleOptions = () => data.roles.map((r) => [r.id, `${r.title} (${examName(r.exam_id)})`]);

const views = {
  Concursos(e = {}) {
    return [form([['title', 'Título', 'text', e.title], ['slug', 'Identificador (ex.: prefeitura-2027)', 'text', e.slug], ['city', 'Cidade', 'text', e.city], ['state', 'UF', 'text', e.state],
      ['board', 'Banca', 'text', e.board], ['exam_date', 'Data da prova', 'date', e.exam_date], ['notice_url', 'Link do edital', 'url', e.notice_url], ['published', 'Publicado no site', 'checkbox', e.published]],
    e.id ? 'Salvar alterações' : 'Criar concurso', (d) => save('/exams', d)),
    list('Concursos', data.exams.map((x) => [`${x.title} · ${x.published ? 'publicado' : 'rascunho'}`, button('Editar', () => show(x))]))];
  },
  Cargos(r = {}) {
    return [form([['examId', 'Concurso', examOptions(), r.exam_id ?? data.exams[0]?.id], ['title', 'Cargo', 'text', r.title], ['slug', 'Identificador', 'text', r.slug],
      ['price', 'Preço (R$)', 'text', r.price_cents ? (r.price_cents / 100).toFixed(2).replace('.', ',') : ''], ['until', 'Acesso válido até', 'date', day(r.valid_until)]],
    r.id ? 'Salvar alterações' : 'Criar cargo', ({ price, until, ...d }) => save('/roles', { ...d, price_cents: Math.round(Number(price.replace(',', '.')) * 100), valid_until: until ? `${until}T23:59:59-03:00` : null })),
    list('Cargos', data.roles.map((x) => [`${x.title} · ${examName(x.exam_id)}`, button('Editar', () => show(x))]))];
  },
  'Tópicos'(t = {}) {
    const drafts = data.topics.filter((x) => !x.published).map((x) => [x.id, `${x.discipline}: ${x.title}`]);
    return [form([['examId', 'Concurso', examOptions(), t.exam_id ?? data.exams[0]?.id], ['roleId', 'Cargo', [['', 'Comum a todos'], ...roleOptions()], t.role_id], ['discipline', 'Disciplina', 'text', t.discipline],
      ['title', 'Título', 'text', t.title], ['slug', 'Identificador', 'text', t.slug], ['is_free_sample', 'Amostra grátis', 'checkbox', t.is_free_sample]],
    t.id ? 'Salvar alterações' : 'Criar tópico', (d) => save('/topics', d)),
    el('h2', { textContent: 'Gerar resumo e questões com IA' }),
    form([['topicId', 'Tópico', drafts, drafts[0]?.[0]], ['sourceText', 'Texto-base oficial (sem dados pessoais)', 'area']], 'Enviar para a fila', (d) => save('/jobs', d)),
    list('Tópicos', data.topics.map((x) => [`${x.discipline}: ${x.title} · ${roleName(x.role_id)} · ${x.published ? 'publicado' : x.has_content ? 'aguardando revisão' : 'sem conteúdo'}`,
      button('Editar', () => show(x)), button('Revisar', () => review(x.id))]))];
  },
  Fila() {
    return [list('Geração por IA', data.jobs.map((j) => [`Tópico ${j.topic_id} · ${j.status} · ${j.attempts} tentativa(s) ${j.last_error ?? ''}`,
      ...(['failed', 'retry'].includes(j.status) ? [button('Repetir', () => save(`/jobs/${j.id}/retry`, {}))] : [])]))];
  },
  Pedidos() {
    return [list('Últimos pedidos', data.orders.map((o) => [`${new Date(o.created_at).toLocaleString('pt-BR')} · ${o.email} · ${roleName(o.role_id)} · R$ ${(o.amount_cents / 100).toFixed(2)} · ${o.status}`]))];
  },
  'Usuários'() {
    const result = el('div');
    const search = async (q) => {
      const users = await api(`/users?q=${encodeURIComponent(q)}`);
      result.replaceChildren(list('Usuários', users.map((u) => {
        const select = el('select', { ariaLabel: 'Cargo' }, ...roleOptions().map(([value, textContent]) => el('option', { value, textContent })));
        const access = (active) => async () => { await api(`/users/${u.id}/access`, 'POST', { roleId: select.value, active }); await search(q); say(active ? 'Acesso liberado.' : 'Acesso revogado.'); };
        return [`${u.email}${u.role === 'admin' ? ' (admin)' : ''}${u.blocked_at ? ' (bloqueado)' : ''}`, select, button('Liberar', access(true)), button('Revogar', access(false)),
          ...(u.role === 'admin' ? [] : [button(u.blocked_at ? 'Desbloquear' : 'Bloquear', async () => { await api(`/users/${u.id}/block`, 'POST', { blocked: !u.blocked_at }); await search(q); })])];
      })));
    };
    return [form([['q', 'Buscar por e-mail']], 'Buscar', ({ q }) => search(q)), result];
  },
};

function show(item) {
  const tabs = el('div', { className: 'tabs' }, ...Object.keys(views).map((name) => {
    const b = button(name, () => { tab = name; show(); });
    if (name === tab) b.setAttribute('aria-current', 'page');
    return b;
  }));
  main.replaceChildren(tabs, ...views[tab](item));
  scrollTo(0, 0);
}

async function review(id) {
  const t = await api(`/topics/${id}`);
  main.replaceChildren(button('‹ Voltar', home), el('h1', { textContent: t.title }),
    form([['content_md', 'Resumo', 'area', t.content_md], ['source_note', 'Fonte', 'text', t.source_note], ['is_free_sample', 'Amostra grátis', 'checkbox', t.is_free_sample], ['published', 'Publicar (conferi com a fonte)', 'checkbox', t.published]],
      'Salvar tópico', async (d) => { await api(`/topics/${id}`, 'PUT', d); say('Salvo.'); }),
    ...t.questions.map((q) => {
      const box = form([['statement', `Questão ${q.num}`, 'area', q.statement], ['answer', 'Gabarito', 'text', q.answer], ['comment', 'Comentário', 'area', q.comment]],
        'Salvar questão', async (d) => { await api(`/questions/${q.id}`, 'PUT', d); say('Salvo.'); });
      if (q.options) box.firstChild.after(el('p', { textContent: q.options.map((o) => `${o.key}) ${o.text}`).join(' | ') }));
      box.append(' ', button('Excluir', () => {
        // segundo toque confirma
        box.append(button('Confirmar exclusão', async () => { await api(`/questions/${q.id}`, 'DELETE'); await review(id); }, 'danger'));
      }));
      return box;
    }));
}

async function home() {
  data = await api('/overview');
  show();
}

function login() {
  out.hidden = true;
  const enter = form([['email', 'E-mail do administrador', 'email'], ['password', 'Senha', 'password']], 'Entrar no painel',
    async (d) => { await request('/auth/login', 'POST', d); await start(); });
  const link = button('Primeiro acesso ou sem senha: receber link', async () => {
    const email = enter.querySelector('[name=email]').value;
    await request('/auth/request-link', 'POST', { email });
    say('Se o e-mail estiver correto, o link chegará em instantes.');
  });
  main.replaceChildren(el('section', { className: 'hero' }, el('h1', { textContent: 'Área administrativa' }), el('p', { textContent: 'Acesso restrito à equipe do Curso Certo.' })), enter, link);
}

async function start() {
  const me = await request('/auth/me');
  if (!me.authenticated) return login();
  out.hidden = false;
  if (!me.is_admin) {
    main.replaceChildren(el('div', { className: 'card' }, el('h1', { textContent: 'Esta conta não é administradora' }),
      el('p', { textContent: `Você entrou como ${me.email}. No Render, defina a variável ADMIN_EMAIL com esse e-mail e faça um novo deploy.` })));
    return;
  }
  await home();
}
out.onclick = async () => { await request('/auth/logout', 'POST', {}); say(''); login(); };
start().catch((err) => say(err.message));
