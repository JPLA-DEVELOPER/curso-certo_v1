const main = document.querySelector('main');
const say = (t) => { document.querySelector('#msg').textContent = t; };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
async function api(path, method = 'GET', body) {
  const res = await fetch(`/api/admin${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) { const msg = data.issues?.map((i) => `${i.field}: ${i.message}`).join('; ') ?? data.error; say(msg); throw new Error(msg); }
  return data;
}
// fields: [nome, rótulo, tipo ou opções, valor]
function form(title, fields, submit, open = false) {
  const f = el('form');
  for (const [name, label, type = 'text', value = ''] of fields) {
    const input = Array.isArray(type) ? el('select', { name }, ...type.map(([v, t]) => el('option', { value: v, textContent: t })))
      : el(type === 'area' ? 'textarea' : 'input', type === 'area' ? { name, rows: 6 } : { name, type });
    if (type === 'checkbox') input.checked = Boolean(value); else input.value = value ?? '';
    f.append(el('label', {}, `${label} `, input), el('br'));
  }
  f.append(el('button', { textContent: 'Salvar' }));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    for (const i of f.querySelectorAll('[type=checkbox]')) data[i.name] = i.checked;
    await submit(data); say('Salvo.');
  };
  return el('details', { open }, el('summary', { textContent: title }), f);
}
const action = (label, fn) => el('button', { type: 'button', textContent: label, onclick: async () => { await fn(); say('Feito.'); } });
const table = (title, rows, cols, actions = () => []) => el('details', {}, el('summary', { textContent: `${title} (${rows.length})` }),
  el('div', { className: 't' }, el('table', {}, el('tr', {}, ...cols.map((c) => el('th', { textContent: c }))),
    ...rows.map((r) => el('tr', {}, ...cols.map((c) => el('td', { textContent: r[c] ?? '' })), el('td', {}, ...actions(r)))))));

async function review(id) {
  const t = await api(`/topics/${id}`);
  main.replaceChildren(action('← Voltar', home),
    form(`Revisar: ${t.title}`, [['content_md', 'Resumo', 'area', t.content_md], ['source_note', 'Fonte', 'text', t.source_note],
      ['is_free_sample', 'Amostra grátis', 'checkbox', t.is_free_sample], ['published', 'Publicar (conferi com a fonte)', 'checkbox', t.published]],
      (d) => api(`/topics/${id}`, 'PUT', d), true),
    ...t.questions.map((q) => {
      const box = form(`Q${q.num} (${q.answer}) ${q.statement.slice(0, 60)}`, [['statement', 'Enunciado', 'area', q.statement],
        ['answer', 'Gabarito', 'text', q.answer], ['comment', 'Comentário', 'area', q.comment]], (d) => api(`/questions/${q.id}`, 'PUT', d));
      if (q.options) box.append(el('pre', { textContent: q.options.map((o) => `${o.key}) ${o.text}`).join('\n') }));
      box.append(action('Excluir questão', async () => { await api(`/questions/${q.id}`, 'DELETE'); await review(id); }));
      return box;
    }));
}

async function home() {
  const o = await api('/overview');
  const exams = o.exams.map((e) => [e.id, e.title]);
  const roles = o.roles.map((r) => [r.id, `${r.id} · ${r.title}`]);
  const post = (path, fix = (d) => d) => async (d) => { await api(path, 'POST', fix(d)); await home(); };
  const users = el('div');
  main.replaceChildren(
    form('Concurso (mesmo slug atualiza)', [['slug', 'Slug'], ['title', 'Título'], ['city', 'Cidade'], ['state', 'UF'], ['board', 'Banca'], ['exam_date', 'Data', 'date'], ['notice_url', 'Link do edital', 'url'], ['published', 'Publicado', 'checkbox']], post('/exams')),
    form('Cargo, preço e validade', [['examId', 'Concurso', exams], ['slug', 'Slug'], ['title', 'Cargo'], ['price', 'Preço (R$)', 'number'], ['until', 'Acesso válido até', 'date']],
      post('/roles', ({ price, until, ...d }) => ({ ...d, price_cents: Math.round(Number(price.replace(',', '.')) * 100), valid_until: until ? `${until}T23:59:59-03:00` : null }))),
    form('Tópico', [['examId', 'Concurso', exams], ['roleId', 'Cargo', [['', 'Comum a todos'], ...roles]], ['discipline', 'Disciplina'], ['slug', 'Slug'], ['title', 'Título'], ['is_free_sample', 'Amostra grátis', 'checkbox']], post('/topics')),
    form('Enfileirar geração por IA', [['topicId', 'Tópico', o.topics.filter((t) => !t.published).map((t) => [t.id, `${t.discipline}: ${t.title}`])], ['sourceText', 'Texto-base oficial (sem dados pessoais)', 'area']], post('/jobs')),
    table('Tópicos', o.topics, ['id', 'discipline', 'title', 'has_content', 'published'], (t) => [action('Revisar', () => review(t.id))]),
    table('Fila', o.jobs, ['id', 'topic_id', 'status', 'attempts', 'next_run_at', 'last_error'], (j) => (['failed', 'retry'].includes(j.status) ? [action('Repetir', async () => { await api(`/jobs/${j.id}/retry`, 'POST', {}); await home(); })] : [])),
    table('Cargos', o.roles, ['id', 'exam_id', 'title', 'price_cents', 'valid_until']),
    table('Pedidos', o.orders, ['created_at', 'email', 'role_id', 'amount_cents', 'status']),
    form('Buscar usuários', [['q', 'E-mail']], async ({ q }) => {
      const list = await api(`/users?q=${encodeURIComponent(q)}`);
      const t = table('Usuários', list, ['id', 'email', 'role', 'access', 'blocked_at'], (u) => [action(u.blocked_at ? 'Desbloquear' : 'Bloquear', () => api(`/users/${u.id}/block`, 'POST', { blocked: !u.blocked_at }))]);
      t.open = true;
      users.replaceChildren(t);
    }), users,
    form('Liberar ou revogar acesso', [['userId', 'ID do usuário', 'number'], ['roleId', 'Cargo', roles], ['active', 'Liberar (desmarque para revogar)', 'checkbox', true]],
      ({ userId, ...d }) => api(`/users/${userId}/access`, 'POST', d)));
}
home().catch(() => say('Entre com uma conta de administrador.'));
