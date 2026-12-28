import { md } from '/md.js';
const main = document.querySelector('main');
const out = document.querySelector('#out');
const say = (t) => { document.querySelector('#msg').textContent = t; };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ERRORS = { invalid_source: 'Não consegui ler esse link. Use um endereço https público, ou envie o PDF ou cole o texto.', no_sources: 'Adicione pelo menos uma fonte antes de gerar.', sources_too_big: 'Os PDFs somam mais de 14 MB. Remova algum.', gemini_missing: 'Crie a variável GEMINI_API_KEY no Render.', gemini_config: 'O Gemini recusou a chamada. Confira a chave e o modelo.', invalid_youtube: 'Link do YouTube não reconhecido.', storage_missing: 'Sem o R2 configurado, o limite é 8 MB. Para vídeos, use um link do YouTube.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde alguns minutos.', not_allowed: 'Ação não permitida. Para publicar é preciso ter questões; para excluir, o tópico deve estar despublicado.', invalid_pdf: 'O arquivo não é um PDF válido.', unpublish_first: 'Despublique o tópico antes de gerar de novo.' };

async function request(path, method = 'GET', body) {
  const res = await fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const msg = data.issues?.map((i) => `Confira o campo ${FIELD[i.field.replace('body.', '')] ?? i.field.replace('body.', '')}`).join('; ') ?? ERRORS[data.error] ?? 'Não foi possível concluir.';
  say(msg);
  if (data.error === 'unauthenticated') login();
  throw new Error(msg);
}
const api = (path, method, body) => request(`/admin${path}`, method, body);
const FIELD = { slug: 'Título', title: 'Título', city: 'Cidade', state: 'UF (2 letras)', notice_url: 'Link do edital (começa com https://)', price_cents: 'Preço', discipline: 'Disciplina', sourceText: 'Texto-base', content_md: 'Resumo', source_note: 'Fonte' };
// identificador do endereço, criado a partir do título; nunca repete um existente
const slugify = (text, used) => {
  const base = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'item';
  let slug = base;
  for (let n = 2; used.some((x) => x.slug === slug); n++) slug = `${base}-${n}`;
  return slug;
};

// campos: [nome, rótulo, tipo ou opções, valor inicial]
function form(fields, label, submit) {
  const f = el('form', { className: 'card' });
  for (const [name, text, type = 'text', value = ''] of fields) {
    const input = Array.isArray(type) ? el('select', { name }, ...type.map(([v, t]) => el('option', { value: v, textContent: t })))
      : el(type === 'area' ? 'textarea' : 'input', type === 'area' ? { name, rows: 6 } : { name, type });
    if (type === 'checkbox') input.checked = Boolean(value); else input.value = value ?? '';
    if (type === 'hidden') { f.append(input); continue; }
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
const RESULT = { done: 'Rascunho gerado. Abra "Conteúdo" na aula para revisar.', gated: 'A IA está ocupada. Tente de novo em um minuto.', quota: 'Cota do Gemini esgotada. O item continua na fila.', empty: 'Esse item já está sendo processado.', topic_in_use: 'A aula está publicada ou já foi respondida.', error: 'A geração falhou. Veja o motivo na aba Fila.' };
async function generate(id) {
  const all = [...main.querySelectorAll('button')];
  all.forEach((b) => { b.disabled = true; });
  say('Gerando com IA… pode levar até 2 minutos. Não feche a página.');
  try {
    const { result } = await api(`/jobs/${id}/run`, 'POST', {});
    await home(); say(RESULT[result] ?? 'Concluído.');
  } finally { all.forEach((b) => { b.disabled = false; }); }
}
const list = (title, items) => el('section', { className: 'card' }, el('h2', { textContent: `${title} (${items.length})` }),
  ...(items.length ? items.map(([text, ...actions]) => el('div', { className: 'row' }, el('span', { textContent: text }), el('span', {}, ...actions))) : [el('p', { textContent: 'Nada por aqui ainda.' })]));
const day = (v) => (v ? new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' }) : '');

let data, tab = 'Concursos';
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const KINDS = { board: 'Bancas', role: 'Cargos', discipline: 'Disciplinas' };
const PICK = ['', 'Selecione…'];
// mantém o valor já salvo mesmo que tenha saído da lista
const options = (values, current) => [PICK, ...[...new Set([...values, ...(current ? [current] : [])])].map((v) => [v, v])];
const lookup = (kind, current) => options(data.lookups.filter((l) => l.kind === kind).map((l) => l.value), current);
const required = (f, ...names) => names.forEach((n) => { f.querySelector(`[name=${n}]`).required = true; });
async function loadCities(select, uf, current) {
  const fill = (values) => select.replaceChildren(...options(values, current).map(([value, textContent]) => el('option', { value, textContent })));
  fill([]);
  if (uf) fill(await api(`/cities/${uf}`).catch(() => { say('Não foi possível carregar as cidades. Escolha o estado de novo.'); return []; }));
  select.value = current ?? '';
}
const save = async (path, body, method = 'POST') => { await api(path, method, body); await home(); say('Salvo.'); };
const examName = (id) => data.exams.find((e) => e.id === id)?.title ?? id;
const roleName = (id) => data.roles.find((r) => r.id === id)?.title ?? 'Comum a todos';
const examOptions = () => data.exams.map((e) => [e.id, e.title]);
const roleOptions = () => data.roles.map((r) => [r.id, `${r.title} (${examName(r.exam_id)})`]);

const views = {
  Concursos(e = {}) {
    const file = el('input', { type: 'file', accept: 'application/pdf' });
    const f = form([['slug', '', 'hidden', e.slug], ['title', 'Título do concurso', 'text', e.title], ['state', 'Estado', options(UFS, e.state), e.state], ['city', 'Cidade', options([], e.city), e.city],
      ['board', 'Banca (opcional)', lookup('board', e.board), e.board], ['exam_date', 'Data da prova (opcional)', 'date', e.exam_date], ['notice_url', 'Link do edital (opcional)', 'url', e.notice_url], ['published', 'Publicado no site', 'checkbox', e.published]],
    e.id ? 'Salvar alterações' : 'Criar concurso', async (d) => {
      const pdf = file.files[0];
      if (pdf && pdf.size > 8 * 1024 * 1024) return say('O PDF passa de 8 MB. Comprima o arquivo.');
      const { id } = await api('/exams', 'POST', { ...d, slug: d.slug || slugify(d.title, data.exams) });
      let note = 'Salvo.';
      if (pdf) {
        const res = await fetch(`/api/admin/exams/${id}/notice?name=${encodeURIComponent(pdf.name)}`, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: pdf });
        if (!res.ok) note = 'Concurso salvo, mas o PDF não foi enviado. Clique em Editar e tente de novo.';
      }
      await home(); say(note);
    });
    required(f, 'title', 'state', 'city');
    const city = f.querySelector('[name=city]');
    f.querySelector('[name=state]').onchange = (ev) => loadCities(city, ev.target.value);
    if (e.state) loadCities(city, e.state, e.city);
    f.lastChild.before(el('label', {}, e.notice_file ? `Trocar o PDF do edital (atual: ${e.notice_file})` : 'Anexar edital em PDF (até 8 MB)', file));
    return [f,
    list('Concursos', data.exams.map((x) => [`${x.title} · ${x.published ? 'publicado' : 'rascunho'}`, button('Editar', () => show(x))]))];
  },
  Cargos(r = {}) {
    const f = form([['examId', 'Concurso', examOptions(), r.exam_id ?? data.exams[0]?.id], ['title', 'Cargo', lookup('role', r.title), r.title], ['slug', '', 'hidden', r.slug],
      ['price', 'Preço (R$)', 'text', r.price_cents ? (r.price_cents / 100).toFixed(2).replace('.', ',') : ''], ['until', 'Acesso válido até', 'date', day(r.valid_until)]],
    r.id ? 'Salvar alterações' : 'Criar cargo', ({ price, until, ...d }) => save('/roles', { ...d, slug: d.slug || slugify(d.title, data.roles), price_cents: Math.round(Number(price.replace(',', '.')) * 100), valid_until: until ? `${until}T23:59:59-03:00` : null }));
    required(f, 'examId', 'title', 'price');
    return [f,
    list('Cargos', data.roles.map((x) => [`${x.title} · ${examName(x.exam_id)}`, button('Editar', () => show(x))]))];
  },
  Aulas(t = {}) {
    const f = form([['examId', 'Concurso', examOptions(), t.exam_id ?? data.exams[0]?.id], ['roleId', 'Cargo', [['', 'Comum a todos'], ...roleOptions()], t.role_id], ['discipline', 'Disciplina', lookup('discipline', t.discipline), t.discipline],
      ['title', 'Título da aula', 'text', t.title], ['slug', '', 'hidden', t.slug], ['is_free_sample', 'Amostra grátis', 'checkbox', t.is_free_sample]],
    t.id ? 'Salvar alterações' : 'Criar aula', (d) => save('/topics', { ...d, slug: d.slug || slugify(d.title, data.topics) }));
    required(f, 'examId', 'discipline', 'title');
    return [el('p', { textContent: '1. Crie a aula. 2. Clique em "Conteúdo" para adicionar fontes, ajustar o prompt e gerar, ou escrever à mão. 3. Revise e publique.' }), f,
    list('Aulas', data.topics.map((x) => [`${x.discipline}: ${x.title} · ${roleName(x.role_id)} · ${x.published ? 'publicado' : x.has_content ? 'aguardando revisão' : 'sem conteúdo'}`,
      button('Editar', () => show(x)), button('Conteúdo', () => review(x.id))]))];
  },
  Listas() {
    return [form([['kind', 'Lista', Object.entries(KINDS), 'role'], ['value', 'Novo item']], 'Adicionar', (d) => save('/lookups', d)),
      ...Object.entries(KINDS).map(([kind, title]) => list(title, data.lookups.filter((l) => l.kind === kind).map((l) => [l.value, button('Remover', () => save('/lookups', l, 'DELETE'))])))];
  },
  Prompts(p = {}) {
    const f = form([['discipline', 'Disciplina', lookup('discipline', p.discipline), p.discipline], ['color', 'Cor da aula', 'color', p.color ?? '#007a52'], ['instructions', 'Como a aula deve ser (conteúdo, estilo, componentes)', 'area', p.instructions]],
      'Salvar prompt', (d) => save('/prompts', d, 'PUT'));
    required(f, 'discipline', 'instructions');
    return [el('p', { textContent: 'Um prompt por disciplina. Ele aparece já preenchido em cada aula, onde pode ser ajustado antes de gerar.' }), f,
      list('Prompts salvos', data.prompts.map((x) => [x.discipline, button('Editar', () => show(x)), button('Excluir', () => save('/prompts', { discipline: x.discipline }, 'DELETE'), 'danger')]))];
  },
  Fila() {
    return [list('Geração por IA', data.jobs.map((j) => [`Aula ${j.topic_id} · ${j.status} · ${j.attempts} tentativa(s) ${j.last_error ?? ''}`,
      ...(['pending', 'failed', 'retry'].includes(j.status) ? [button('Gerar agora', () => generate(j.id))] : [])]))];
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
    form([['content_md', 'Texto da aula (## para subtítulo, - para lista, **negrito**)', 'area', t.content_md], ['source_note', 'Fonte oficial', 'text', t.source_note], ['is_free_sample', 'Amostra grátis', 'checkbox', t.is_free_sample], ['published', 'Publicar (conferi com a fonte)', 'checkbox', t.published]],
      'Salvar tópico', async (d) => { await api(`/topics/${id}`, 'PUT', d); say('Salvo.'); }),
    button('Pré-visualizar aula', () => {
      const box = el('div', { className: 'card lesson', innerHTML: md(main.querySelector('[name=content_md]').value) });
      if (t.color) box.style.setProperty('--accent', t.color);
      main.querySelector('.lesson')?.remove();
      main.querySelector('[name=content_md]').closest('form').after(box);
    }),
    el('h2', { textContent: 'Gerar com IA' }), ...generator(id, t),
    el('h2', { textContent: 'Vídeos, áudios e PDFs' }), ...materials(id, t.files),
    ...t.questions.map((q) => {
      const box = form([['statement', `Questão ${q.num}`, 'area', q.statement], ['answer', 'Gabarito', (q.options?.map((o) => o.key) ?? ['C', 'E']).map((k) => [k, k]), q.answer], ['comment', 'Comentário', 'area', q.comment]],
        'Salvar questão', async (d) => { await api(`/questions/${q.id}`, 'PUT', d); say('Salvo.'); });
      if (q.options) box.firstChild.after(el('p', { textContent: q.options.map((o) => `${o.key}) ${o.text}`).join(' | ') }));
      box.append(' ', button('Excluir', () => {
        // segundo toque confirma
        box.append(button('Confirmar exclusão', async () => { await api(`/questions/${q.id}`, 'DELETE'); await reload(id); }, 'danger'));
      }));
      return box;
    }), el('h2', { textContent: 'Nova questão' }), newQuestion(id));
}

// recarrega sem perder o texto da aula ainda não salvo
async function reload(id) {
  const keep = ['content_md', 'source_note', 'instructions'].map((n) => [n, main.querySelector(`[name=${n}]`).value]);
  await review(id);
  for (const [n, v] of keep) main.querySelector(`[name=${n}]`).value = v;
}

function newQuestion(id) {
  const keys = ['A', 'B', 'C', 'D', 'E'];
  const f = form([['kind', 'Tipo', [['multipla_escolha', 'Múltipla escolha'], ['certo_errado', 'Certo ou errado']], 'multipla_escolha'], ['statement', 'Enunciado', 'area'],
    ...keys.map((k) => [`opt${k}`, `Alternativa ${k}${k > 'B' ? ' (opcional)' : ''}`]), ['answer', 'Gabarito', [PICK]], ['comment', 'Comentário da resposta', 'area']],
  'Adicionar questão', async (d) => {
    const multiple = d.kind === 'multipla_escolha';
    await api(`/topics/${id}/questions`, 'POST', { kind: d.kind, statement: d.statement, comment: d.comment, answer: d.answer,
      options: multiple ? keys.filter((k) => d[`opt${k}`].trim()).map((k) => ({ key: k, text: d[`opt${k}`] })) : null });
    await reload(id); say('Questão adicionada.');
  });
  const kind = f.querySelector('[name=kind]');
  const sync = () => {
    const multiple = kind.value === 'multipla_escolha';
    for (const k of keys) f.querySelector(`[name=opt${k}]`).parentElement.hidden = !multiple;
    f.querySelector('[name=answer]').replaceChildren(...[PICK, ...(multiple ? keys.map((k) => [k, k]) : [['C', 'Certo'], ['E', 'Errado']])].map(([value, textContent]) => el('option', { value, textContent })));
  };
  kind.onchange = sync;
  sync();
  required(f, 'statement', 'answer', 'comment');
  return f;
}

const icon = (mime) => (mime.startsWith('video') ? 'Vídeo' : mime.startsWith('audio') ? 'Áudio' : 'PDF');
function materials(id, files) {
  const file = el('input', { type: 'file', accept: '.mp4,.webm,.mp3,.m4a,.ogg,.wav,.pdf' });
  const f = form([['title', 'Nome do material'], ['youtube', 'Link do YouTube (se não for enviar arquivo)', 'url']], 'Adicionar material', async ({ title, youtube }) => {
    const chosen = file.files[0];
    if (!youtube && !chosen) return say('Escolha um arquivo ou cole um link do YouTube.');
    const send = f.lastChild;
    send.disabled = true;
    say('Enviando… não feche a página.');
    let created;
    try {
      created = await api(`/topics/${id}/files`, 'POST', youtube ? { title, youtube } : { title, mime: chosen.type, size: chosen.size });
      if (!youtube) {
        const res = await fetch(created.direct ? created.uploadUrl : `/api/admin/files/${created.id}/data`, { method: 'PUT', headers: { 'Content-Type': chosen.type }, body: chosen });
        if (!res.ok) throw new Error('upload');
      }
      await reload(id); say('Material adicionado.');
    } catch (err) {
      if (created) { await api(`/files/${created.id}`, 'DELETE'); say('O envio falhou. Tente de novo.'); }
    } finally { send.disabled = false; }
  });
  required(f, 'title');
  f.lastChild.before(el('label', {}, 'Arquivo (vídeo, áudio ou PDF)', file));
  return [list('Materiais da aula', files.map((x) => [`${icon(x.mime)}: ${x.title}`,
    ...(x.mime === 'video/youtube' ? [] : [el('a', { href: `/api/files/${x.id}`, target: '_blank', textContent: 'Abrir ' })]),
    button('Remover', (() => { let sure = false; return async () => { if (!sure) { sure = true; return say('Clique em Remover de novo para confirmar.'); } await api(`/files/${x.id}`, 'DELETE'); await reload(id); }; })())])), f];
}

function generator(id, t) {
  const file = el('input', { type: 'file', accept: 'application/pdf' });
  const add = form([['title', 'Nome da fonte'], ['url', 'Link (https)', 'url'], ['text', 'Ou cole um texto', 'area']], 'Adicionar fonte', async ({ title, url, text }) => {
    const pdf = file.files[0];
    if ([url, text.trim(), pdf].filter(Boolean).length !== 1) return say('Informe apenas um: link, texto ou PDF.');
    if (pdf && pdf.size > 8 * 1024 * 1024) return say('O PDF passa de 8 MB.');
    say('Adicionando fonte…');
    const created = await api(`/topics/${id}/sources`, 'POST', { title, ...(url ? { url } : pdf ? {} : { text }) });
    if (pdf) {
      const res = await fetch(`/api/admin/sources/${created.id}/data`, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: pdf });
      if (!res.ok) { await api(`/sources/${created.id}`, 'DELETE'); return say('O PDF não foi aceito.'); }
    }
    await reload(id); say('Fonte adicionada. Clique em "Ver" para conferir o que a IA vai ler.');
  });
  required(add, 'title');
  add.lastChild.before(el('label', {}, 'Ou envie um PDF (até 8 MB)', file));
  const run = form([['instructions', 'Prompt desta aula', 'area', t.instructions], ['replace', 'Substituir o texto e as questões atuais', 'checkbox']], 'Gerar agora', async (d) => {
    if (!d.replace && (t.content_md || t.questions.length)) return say('A aula já tem conteúdo. Marque a opção de substituir para continuar.');
    if (!d.instructions.trim()) return say('O prompt está vazio. Restaure o padrão ou escreva um novo.');
    const job = await api('/jobs', 'POST', { topicId: id, instructions: d.instructions });
    if (!job.queued) return say('Essa geração já está na aba Fila.');
    await generate(job.id); await review(id);
  });
  const prompt = run.querySelector('textarea');
  prompt.rows = 12;
  return [list('Fontes da aula', t.sources.map((x) => [x.title, el('a', { href: `/api/admin/sources/${x.id}`, target: '_blank', textContent: 'Ver ' }),
    button('Excluir', async () => { await api(`/sources/${x.id}`, 'DELETE'); await reload(id); })])), add, run,
  el('div', {}, button('Salvar como padrão da disciplina', async () => { await api('/prompts', 'PUT', { discipline: t.discipline, instructions: prompt.value, color: t.color ?? '#007a52' }); say('Prompt da disciplina salvo.'); }), ' ',
    button('Restaurar padrão', () => { prompt.value = t.instructions; }), ' ', button('Limpar', () => { prompt.value = ''; })),
  el('details', { className: 'card' }, el('summary', { textContent: 'Regras fixas enviadas junto (não editáveis)' }), el('pre', { textContent: t.format }))];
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
