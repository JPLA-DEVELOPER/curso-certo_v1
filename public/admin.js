import { overview, roleInfo } from '/page.js';
import { md } from '/md.js';
import { toast, track, busy, ask, tipEl, date } from '/ui.js';
const main = document.querySelector('main');
const out = document.querySelector('#out');
const say = (t, type = 'ok') => toast(t, type);
import { startTasks, watch } from './tasks.js';
const warn = (t) => { toast(t, 'warn'); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ERRORS = { coverage_missing: 'As fontes gerais não cobrem esta aula. Adicione fontes específicas. Os itens em falta estão em Aulas, na geração em lote.', ai_quota: 'O limite de pedidos deste modelo foi atingido (por minuto ou por dia). Aguarde alguns minutos; se continuar, tente amanhã. Na busca de fontes, o modelo vem da variável SEARCH_MODEL.', no_citations: 'Esta aula não tem fontes citadas. Adicione as referências manualmente.', references_failed: 'Não foi possível sugerir as referências.', not_approved: 'Revise e salve a aula antes de gerar os flashcards.', cards_failed: 'Não foi possível gerar os flashcards. Tente de novo.', review_key: 'Falta a variável GEMINI_API_KEY no servidor.', review_failed: 'A revisão falhou. Confira se a aula tem texto e tente de novo.', search_failed: 'Não foi possível concluir a busca. Confira o modelo de busca (SEARCH_MODEL) e tente de novo.', ai_busy: 'A IA está sobrecarregada agora. Aguarde alguns minutos e tente de novo, ou escolha outro modelo.', not_found: 'Item não encontrado ou não pode ser excluído nesta situação.', no_notice: 'Anexe o PDF do edital ao concurso primeiro.', locked: 'Acesso negado.', forbidden: 'Esta conta não tem permissão de administrador.', page_failed: 'A IA não conseguiu gerar a página. Tente de novo ou preencha à mão.', has_sales: 'Não dá para excluir: há vendas ou pedidos ligados. Despublique em vez de excluir.', invalid_source: 'Não consegui ler esse link. Use um endereço https público, ou envie o PDF ou cole o texto.', no_sources: 'Adicione pelo menos uma fonte antes de gerar.', sources_too_big: 'Os PDFs somam mais de 14 MB. Remova algum.', gemini_missing: 'Crie a variável GEMINI_API_KEY no Render.', gemini_config: 'O Gemini recusou a chamada. Confira a chave e o modelo.', invalid_youtube: 'Link do YouTube não reconhecido.', storage_missing: 'Sem o R2 configurado, o limite é 8 MB. Para vídeos, use um link do YouTube.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde alguns minutos.', not_allowed: 'Ação não permitida. Para publicar, a aula precisa ter pelo menos uma questão; para excluir uma questão, a aula precisa estar despublicada.', invalid_pdf: 'O arquivo não é um PDF válido.', unpublish_first: 'Despublique a aula antes de gerar de novo.' };

async function request(path, method = 'GET', body) {
  let res;
  try {
    res = await track(fetch(`/api${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }));
  } catch {
    say('Sem conexão com o servidor. Verifique a internet e tente de novo.', 'error');
    throw new Error('offline');
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const msg = data.issues?.map((i) => { const k = i.field.replace('body.', ''); return `Confira o campo "${FIELD[k] ?? k}"`; }).join('; ') ?? ERRORS[data.error] ?? 'Não foi possível concluir. Tente de novo.';
  say(msg, 'error');
  if (data.error === 'unauthenticated') login();
  throw Object.assign(new Error(msg), { shown: true });
}
const api = (path, method, body) => request(`/admin${path}`, method, body);
// erros da API já viraram aviso na tela
addEventListener('unhandledrejection', (e) => { if (e.reason?.shown || e.reason?.message === 'offline') e.preventDefault(); });
const upload = (url, type, body) => track(fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body })).catch(() => ({ ok: false }));
const FIELD = { slug: 'Nome', title: 'Título', city: 'Cidade', state: 'Estado', notice_url: 'Link do edital (começa com https://)', price_cents: 'Preço', discipline: 'Disciplina', sourceText: 'Texto-base', content_md: 'Texto da aula', source_note: 'Fonte oficial', position: 'Número da aula', url: 'Link', text: 'Texto', email: 'E-mail', password: 'Senha', statement: 'Enunciado', comment: 'Explicação da resposta', answer: 'Resposta correta', instructions: 'Instruções para a IA' };
// identificador do endereço, criado a partir do título; nunca repete um existente
const slugify = (text, used) => {
  const base = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'item';
  let slug = base;
  for (let n = 2; used.some((x) => x.slug === slug); n++) slug = `${base}-${n}`;
  return slug;
};

// campos: [nome, rótulo, tipo ou opções, valor inicial, { ph: exemplo, help: explicação, wait: texto enquanto salva }]
// { section: 'Título' } abre um bloco de campos
let uid = 0;
function form(fields, label, submit, wait = 'Salvando…') {
  const f = el('form', { className: 'card' });
  let group = f;
  for (const item of fields) {
    if (item.section) { group = el('fieldset', {}, el('legend', { textContent: item.section })); f.append(group); continue; }
    const [name, text, type = 'text', value = '', { ph, help, extra = {} } = {}] = item;
    const id = `f${++uid}`;
    const input = Array.isArray(type) ? el('select', { name, id }, ...type.map(([v, t]) => el('option', { value: v, textContent: t })))
      : el(type === 'area' ? 'textarea' : 'input', type === 'area' ? { name, id, rows: 6 } : { name, id, type });
    if (ph) input.placeholder = ph;
    Object.assign(input, extra);
    if (type === 'checkbox') input.checked = Boolean(value); else input.value = value ?? '';
    if (type === 'hidden') { f.append(input); continue; }
    group.append(wrap(text, input, help, type));
  }
  const send = el('button', { textContent: label });
  f.append(send);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    for (const i of f.querySelectorAll('[type=checkbox]')) data[i.name] = i.checked;
    await busy(send, wait, () => submit(data));
  };
  return f;
}
function wrap(text, input, help, type) {
  input.id ||= `f${++uid}`;
  const label = el('label', { htmlFor: input.id, textContent: text, className: type === 'checkbox' ? 'check' : '' });
  const head = el('div', { className: 'inline' }, ...(type === 'checkbox' ? [input, label] : [label]), ...(help ? [tipEl(help)] : []));
  return el('div', { className: `field${type === 'area' ? ' wide' : ''}` }, head, ...(type === 'checkbox' ? [] : [input]));
}
const button = (textContent, fn, className = 'ghost', wait = 'Processando…') => {
  const b = el('button', { type: 'button', textContent, className });
  b.onclick = () => busy(b, wait, fn);
  return b;
};
// abas e navegação trocam de tela na hora: não precisam de "processando"
const nav = (textContent, fn, className = 'ghost') => el('button', { type: 'button', textContent, className, onclick: fn });
const confirmed = (label, question, fn, wait = 'Excluindo…') => {
  const b = el('button', { type: 'button', textContent: label, className: 'danger' });
  b.onclick = async () => { if (await ask(question, label)) await busy(b, wait, fn); };
  return b;
};
const remove = (path, question, label = 'Excluir') => confirmed(label, question, async () => { await api(path, 'DELETE'); await home(); say('Excluído.'); });
const rows = (items, empty = 'Nada cadastrado ainda.') => (items.length ? items.map(([text, ...actions]) =>
  el('div', { className: 'row' }, typeof text === 'string' ? el('span', { className: 'grow', textContent: text }) : text, el('span', {}, ...actions))) : [el('p', { className: 'muted', textContent: empty })]);
const list = (title, items, empty) => el('section', { className: 'card' }, el('h2', { textContent: `${title} (${items.length})` }), ...rows(items, empty));
const badge = (text, kind = '') => el('span', { className: `status ${kind}`, textContent: text });
const topicStatus = (t) => el('span', {}, t.published ? badge('Publicada', 'ok') : t.has_content ? badge('Aguardando revisão', 'warn') : badge('Sem conteúdo'),
  ...(data.reviews?.[t.id] === undefined ? [] : [' ', data.reviews[t.id] ? badge(`IA: ${data.reviews[t.id]} apontamento(s)`, 'warn') : badge('IA: sem inconsistências', 'ok')]));
const day = (v) => (v ? new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' }) : '');
const hint = (text) => el('p', { className: 'muted', textContent: text });

// pede em segundo plano: a tela fica livre e o aviso chega quando terminar
async function background(path, body, done) {
  const { taskId } = await api(path, 'POST', body);
  say('Pedido na fila. Pode continuar usando o painel.');
  watch(taskId, done);
}
const generate = (id) => background(`/jobs/${id}/run`, {}, async () => { data = await api('/overview'); });

let data, tab = 'Visão geral';
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const KINDS = { board: 'Bancas organizadoras', role: 'Cargos', discipline: 'Disciplinas' };
const PICK = ['', 'Selecione…'];
// mantém o valor já salvo mesmo que tenha saído da lista
const options = (values, current) => [PICK, ...[...new Set([...values, ...(current ? [current] : [])])].map((v) => [v, v])];
const lookup = (kind, current) => options(data.lookups.filter((l) => l.kind === kind).map((l) => l.value), current);
const required = (f, ...names) => names.forEach((n) => { f.querySelector(`[name=${n}]`).required = true; });
async function loadCities(select, uf, current) {
  const fill = (values) => select.replaceChildren(...options(values, current).map(([value, textContent]) => el('option', { value, textContent })));
  fill([]);
  if (uf) {
    select.firstChild.textContent = 'Carregando cidades…';
    fill(await api(`/cities/${uf}`).catch(() => { say('Não foi possível carregar as cidades. Escolha o estado de novo.', 'error'); return []; }));
  } else select.firstChild.textContent = 'Escolha o estado primeiro';
  select.value = current ?? '';
}
const save = async (path, body, method = 'POST') => { await api(path, method, body); await home(); say('Alterações salvas.'); };
const examName = (id) => data.exams.find((e) => e.id === id)?.title ?? id;
const roleName = (id) => data.roles.find((r) => r.id === id)?.title ?? 'Todos os cargos';
const topicName = (id) => data.topics.find((t) => t.id === id)?.title ?? `Aula ${id}`;
const examOptions = () => data.exams.map((e) => [e.id, e.title]);
const roleOptions = () => data.roles.map((r) => [r.id, `${r.title} (${examName(r.exam_id)})`]);
const editing = (item, title) => el('h2', { textContent: item.id ? `Editando: ${title}` : title });
const cancel = (item) => (item.id ? [nav('Cancelar edição', () => show())] : []);
const JOB = { pending: 'Na fila', retry: 'Vai tentar de novo', running: 'Gerando agora', done: 'Concluída', failed: 'Falhou' };
const ORDER = { pending: 'Aguardando pagamento', paid: 'Pago', expired: 'Expirado', cancelled: 'Cancelado', refunded: 'Estornado' };
let examFilter = '';
// mesma numeração do aluno: só publicadas, comuns + as do cargo (aula comum pode variar entre cargos: "2/3")
const lessonNo = (x) => {
  const ids = x.role_id ? [x.role_id] : data.roles.filter((r) => r.exam_id === x.exam_id).map((r) => r.id);
  return [...new Set((ids.length ? ids : [null]).map((r) => data.topics.filter((y) => y.published && y.exam_id === x.exam_id && y.discipline === x.discipline && (!y.role_id || y.role_id === r)).findIndex((y) => y.id === x.id) + 1))].join('/');
};

const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const bars = (title, items) => {
  const max = Math.max(1, ...items.map((x) => x.value));
  return el('section', { className: 'card' }, el('h2', { textContent: title }), ...(items.length ? items.map((x) => el('div', { className: 'bar' },
    el('span', { textContent: x.label }), el('progress', { max, value: x.value }), el('b', { textContent: brl(x.value) }))) : [hint('Ainda não há vendas.')]));
};
const LEVELS = [['', 'Não definido'], ['fundamental_incompleto', 'Ensino fundamental incompleto'], ['fundamental', 'Ensino fundamental completo'], ['medio', 'Ensino médio'], ['superior', 'Ensino superior']];
const select = (options) => el('select', {}, ...options.map(([value, textContent]) => el('option', { value, textContent })));
// publicar ou ocultar um concurso ou o curso de um cargo
const visibility = (path, item, warning) => {
  const change = async () => {
    await api(`/${path}/${item.id}/publish`, 'POST', { published: !item.published });
    data = await api('/overview'); show(); say(item.published ? 'Despublicado.' : 'Publicado.');
  };
  return item.published ? confirmed('Despublicar', warning, change, 'Salvando…') : button('Publicar', change);
};
const views = {
  'Aproveitar aulas'() {
    const level = select([['', 'Aulas sem nível definido'], ...LEVELS.slice(1)]);
    const target = select(data.exams.flatMap((x) => [[`${x.id}|`, `${x.title} · todos os cargos`], ...data.roles.filter((r) => r.exam_id === x.id).map((r) => [`${x.id}|${r.id}`, `${x.title} · ${r.title}`])]));
    const search = el('input', { type: 'search', placeholder: 'Filtrar por disciplina ou título' });
    const rows = el('div', { className: 'card' });
    const picked = new Set();
    const draw = () => {
      picked.clear();
      const text = search.value.trim().toLowerCase();
      const found = data.topics.filter((t) => (t.level ?? data.roles.find((r) => r.id === t.role_id)?.level ?? '') === level.value && `${t.discipline} ${t.title}`.toLowerCase().includes(text));
      rows.replaceChildren(...(found.length ? found.map((t) => {
        const box = el('input', { type: 'checkbox', onchange: () => (box.checked ? picked.add(t.id) : picked.delete(t.id)) });
        return el('label', { className: 'pick-row' }, box, ` ${t.discipline}: ${t.title} (${examName(t.exam_id)})`);
      }) : [el('p', { textContent: 'Nenhuma aula neste nível.' })]));
    };
    level.onchange = draw; search.oninput = draw; draw();
    const send = async (path, body, message) => {
      if (!picked.size) return warn('Marque ao menos uma aula.');
      const result = await api(path, 'POST', { ids: [...picked].map(Number), ...body });
      data = await api('/overview'); draw(); say(message(result));
    };
    const mark = select(LEVELS);
    return [el('p', { className: 'card', textContent: 'Escolha o nível, marque as aulas e copie para o concurso de destino. As cópias entram como rascunho: confira com o edital e publique.' }),
      el('label', {}, 'Nível das aulas', level), search, rows,
      el('div', { className: 'card' }, el('label', {}, 'Concurso e cargo de destino', target),
        button('Copiar aulas marcadas', () => { const [examId, roleId] = target.value.split('|'); return send('/topics/reuse', { examId: Number(examId), roleId: roleId ? Number(roleId) : null }, (r) => `${r.copied} aula(s) copiada(s). ${r.skipped} já existiam no destino.`); }, '')),
      el('div', { className: 'card' }, el('label', {}, 'Definir o nível das aulas marcadas', mark),
        button('Salvar nível', () => send('/topics/level', { level: mark.value }, (r) => `Nível salvo em ${r.updated} aula(s).`)))];
  },
  'Visão geral'() {
    const box = el('div', {}, el('p', { className: 'wait', textContent: 'Carregando os números…' }));
    api('/dashboard').then(({ totals: t, sales, top }) => box.replaceChildren(el('div', { className: 'grid facts' },
      ...[['Receita total', brl(t.revenue)], ['Vendas pagas', t.paid], ['Pix aguardando pagamento', t.pending], ['Alunos e usuários', t.users], ['Concursos no site', t.exams], ['Aulas publicadas', t.lessons], ['Aulas em rascunho', t.drafts], ['Gerações por IA com falha', t.failed]]
        .map(([label, value]) => el('div', { className: 'card' }, el('small', { textContent: label }), el('br'), el('b', { textContent: value })))), bars('Receita dos últimos 30 dias', sales), bars('Cargos mais vendidos', top)));
    return [box];
  },
  Métricas() {
    try { localStorage.setItem('cc-notrack', '1'); } catch { /* sem armazenamento */ }
    const box = el('div');
    const select = el('select', {}, ...[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '1 ano']].map(([value, textContent]) => el('option', { value, textContent })));
    select.value = 30;
    select.setAttribute('aria-label', 'Período');
    const table = (title, head, rows) => {
      const t = el('table', {}, el('tr', {}, ...head.map((textContent) => el('th', { textContent }))),
        ...rows.map((r) => el('tr', {}, ...r.map((v) => el('td', { textContent: v ?? '—' })))));
      return el('section', { className: 'card' }, el('h2', { textContent: title }), rows.length ? el('div', { style: 'overflow-x:auto' }, t) : hint('Sem dados no período.'));
    };
    const load = () => api(`/metrics?days=${select.value}`).then(({ totals: n, exams, pages, origins, people }) => {
      const rows = people.map((p) => [new Date(p.created_at).toLocaleString('pt-BR'), p.name, p.email, p.course, { paid: 'pagou', pending: 'aguardando', visitou: 'só visitou', expired: 'expirou', cancelled: 'cancelado', refunded: 'estornado' }[p.status], p.origin]);
      const head = ['Data', 'Nome', 'E-mail', 'Curso', 'Situação', 'Origem'];
      const csv = () => {
        const cell = (v) => `"${String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
        const url = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\n')], { type: 'text/csv' }));
        el('a', { href: url, download: 'checkout.csv' }).click();
        URL.revokeObjectURL(url);
      };
      box.replaceChildren(
        table('Resumo', ['Acessos', 'Visitantes', 'Aberturas do checkout', 'Pessoas no checkout', 'Cliques em pagar', 'Pedidos', 'Pagos', 'Receita', 'Visitante → pago'],
          [[n.views, n.visitors, n.checkouts, n.checkout_people, n.pay_clicks, n.orders, n.paid, brl(n.revenue), n.visitors ? `${(100 * n.paid / n.visitors).toFixed(1)}%` : '—']]),
        table('Por concurso', ['Concurso', 'Página do concurso', 'Página de vendas', 'Checkout', 'Cliques em pagar', 'Pagos'], exams.map((e) => [e.title, e.exam, e.sales, e.checkout, e.pay, e.paid])),
        table('Por origem ou campanha', ['Origem', 'Visitantes', 'Chegaram ao checkout', 'Pagos'], origins.map((o) => [o.origin, o.visitors, o.checkout, o.paid])),
        table('Páginas mais acessadas', ['Página', 'Acessos', 'Visitantes'], pages.map((p) => [p.path, p.views, p.visitors])),
        table('Quem chegou ao checkout', head, rows), button('Baixar lista (CSV)', csv));
    }).catch((err) => box.replaceChildren(hint(err.message)));
    select.onchange = load;
    load();
    return [hint(`Para medir campanhas, use links como ${location.origin}/?utm_source=instagram&utm_medium=anuncio&utm_campaign=lancamento#/concursos`), select, box];
  },
  Reembolsos() {
    const box = el('div', {}, el('p', { className: 'wait', textContent: 'Carregando os pedidos…' }));
    const when = (v) => new Date(v).toLocaleString('pt-BR');
    api('/refunds').then(({ requests }) => box.replaceChildren(
      hint('Faça primeiro o estorno no painel do Mercado Pago, usando o número do pagamento. Depois confirme aqui: o acesso do aluno será encerrado.'),
      ...(requests.length ? requests.map((r) => {
        const done = r.resolved_at || r.status === 'refunded';
        return el('section', { className: 'card' }, el('h2', { textContent: `Nº ${r.id} · ${done ? 'Estornado' : 'Pendente'}` }),
          ...[`${r.name ? `${r.name} · ` : ''}${r.email}`, `${r.exam} · ${r.role} · ${brl(r.amount_cents)}`, `Pagamento: ${r.mp_payment_id ?? '—'}`, `Comprou em ${when(r.paid_at)} · pediu em ${when(r.created_at)}`,
            `Motivo: ${r.reason || 'não informado'}`, `Relato: ${r.details || '—'}`, `O que faria ficar: ${r.improvement || '—'}`].map((textContent) => el('p', { textContent })),
          ...(done ? [] : [confirmed('Confirmar estorno feito', `O valor de ${r.email} já foi devolvido no Mercado Pago?`, async () => { await api(`/refunds/${r.id}/done`, 'POST', {}); show(); say('Reembolso concluído.'); }, 'Salvando…')]));
      }) : [hint('Nenhum pedido de reembolso.')])))
      .catch((err) => box.replaceChildren(hint(err.message)));
    return [box];
  },
  Concursos(e = {}) {
    const file = el('input', { type: 'file', accept: 'application/pdf' });
    const photo = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    const f = form([['slug', '', 'hidden', e.slug],
      { section: 'Dados do concurso' },
      ['title', 'Nome do concurso', 'text', e.title, { ph: 'Ex.: Concurso Prefeitura de Sobral 2027' }],
      ['state', 'Estado', options(UFS, e.state), e.state], ['city', 'Cidade', options([], e.city), e.city],
      ['board', 'Banca organizadora (opcional)', lookup('board', e.board), e.board, { help: 'Empresa que aplica a prova. Para incluir uma nova, use a aba "Opções das listas".' }],
      ['exam_date', 'Data da prova (opcional)', 'date', e.exam_date],
      ['notice_url', 'Link do edital no site oficial (opcional)', 'url', e.notice_url, { ph: 'https://www.prefeitura.gov.br/edital.pdf' }],
      { section: 'Arquivos e publicação' },
      ['published', 'Mostrar este concurso no site', 'checkbox', e.published, { help: 'Desmarcado, o concurso fica como rascunho: visitantes não veem e não conseguem comprar.' }]],
    e.id ? 'Salvar concurso' : 'Cadastrar concurso', async (d) => {
      const pdf = file.files[0];
      if (pdf && pdf.size > 8 * 1024 * 1024) return warn('O PDF passa de 8 MB. Comprima o arquivo.');
      if (photo.files[0]?.size > 2 * 1024 * 1024) return warn('A imagem passa de 2 MB.');
      const { id } = await api('/exams', 'POST', { ...d, slug: d.slug || slugify(d.title, data.exams) });
      let problem;
      if (pdf && !(await upload(`/api/admin/exams/${id}/notice?name=${encodeURIComponent(pdf.name)}`, 'application/pdf', pdf)).ok) problem = 'Concurso salvo, mas o PDF não foi enviado. Clique em Editar e tente de novo.';
      const image = photo.files[0];
      if (image && !(await upload(`/api/admin/exams/${id}/image`, image.type, image)).ok) problem = 'Concurso salvo, mas a imagem não foi aceita.';
      await home();
      if (problem) warn(problem); else say('Concurso salvo.');
      // edital novo: gera o rascunho da página, sem sobrescrever uma página já existente
      if (pdf && !problem && !(await api(`/exams/${id}/page`)).content) await pageEditor(id, true);
    });
    if (e.id) promptCard(`/exams/${e.id}/prompt`, 'Prompt da página do concurso').then((card) => { if (f.isConnected) f.after(card); }).catch(() => {});
    required(f, 'title', 'state', 'city');
    const city = f.querySelector('[name=city]');
    f.querySelector('[name=state]').onchange = (ev) => loadCities(city, ev.target.value);
    loadCities(city, e.state, e.city);
    const box = f.querySelectorAll('fieldset')[1];
    box.prepend(wrap('Imagem de capa (até 2 MB)', photo, 'Aparece na lista de concursos. Prefira uma imagem horizontal (16:9).'),
      wrap(e.notice_file ? `Trocar o PDF do edital (atual: ${e.notice_file})` : 'PDF do edital (até 8 MB)', file, 'Os alunos podem baixar, e a IA usa este arquivo para montar a página do concurso.'));
    if (e.has_image) box.append(el('div', {}, el('img', { className: 'banner', src: `/api/exams/${e.slug}/image?v=${Date.now()}`, alt: '' }), confirmed('Excluir imagem', 'Excluir a imagem de capa?', async () => { await api(`/exams/${e.id}/image`, 'DELETE'); await home(); say('Imagem excluída.'); })));
    if (e.notice_file) box.append(el('div', {}, el('a', { href: `/api/exams/${e.slug}/edital`, textContent: 'Baixar edital atual ' }), confirmed('Excluir edital', 'Excluir o PDF do edital?', async () => { await api(`/exams/${e.id}/notice`, 'DELETE'); await home(); say('Edital excluído.'); })));
    return [editing(e, e.id ? e.title : 'Novo concurso'), f, ...cancel(e),
      list('Concursos cadastrados', data.exams.map((x) => [el('span', { className: 'grow' }, `${x.title} `, x.published ? badge('No site', 'ok') : badge('Rascunho')),
        button('Editar', () => show(x)), button('Página do concurso', () => pageEditor(x.id), 'ghost', 'Abrindo…'), ...(x.published ? [el('a', { href: `/#/concurso/${x.slug}`, target: '_blank', textContent: 'Ver no site' })] : []),
        visibility('exams', x, `Despublicar "${x.title}"? Ele sai do site e quem já comprou também deixa de ver o curso até você publicar de novo.`), remove(`/exams/${x.id}`, `Excluir "${x.title}"? Os cargos e as aulas deste concurso também serão apagados.`)]))];
  },
  'Cargos e preços'(r = {}) {
    const f = form([['examId', 'Concurso', examOptions(), r.exam_id ?? data.exams[0]?.id], ['title', 'Cargo', lookup('role', r.title), r.title, { help: 'Para incluir um cargo que não está na lista, use a aba "Opções das listas".' }], ['slug', '', 'hidden', r.slug],
      ['price', 'Preço do curso (R$)', 'text', r.price_cents ? (r.price_cents / 100).toFixed(2).replace('.', ',') : '', { ph: 'Ex.: 49,90', extra: { inputMode: 'decimal' } }],
      ['until', 'Alunos têm acesso até (opcional)', 'date', day(r.valid_until), { help: 'Depois desta data o curso deixa de abrir para quem comprou. Em branco, o acesso não vence.' }],
      ['level', 'Nível de escolaridade do cargo', LEVELS, r.level ?? '', { help: 'As aulas deste cargo usam este nível na geração por IA.' }]],
    r.id ? 'Salvar cargo' : 'Cadastrar cargo', async ({ price, until, ...d }) => {
      const cents = Math.round(Number(price.replace(/\./g, '').replace(',', '.')) * 100);
      if (!(cents > 0)) return warn('Informe o preço, por exemplo 49,90.');
      const { id } = await api('/roles', 'POST', { ...d, slug: d.slug || slugify(d.title, data.roles), price_cents: cents, valid_until: until ? `${until}T23:59:59-03:00` : null });
      await home(); say('Cargo salvo.');
      if (!(await api(`/roles/${id}/page`)).content) await landingEditor(id, true);
    });
    required(f, 'examId', 'title', 'price');
    return [editing(r, r.id ? r.title : 'Novo cargo'), f, ...cancel(r),
      list('Cargos cadastrados', data.roles.map((x) => [`${x.title} · ${examName(x.exam_id)} · ${brl(x.price_cents)}${x.published ? '' : ' · Oculto'}`, button('Editar', () => show(x)), button('Página de vendas', () => landingEditor(x.id), 'ghost', 'Abrindo…'), ...['Mostrar prévia das aulas', 'Ocultar prévia'].map((label, i) => button(label, async () => { const r = await api(`/roles/${x.id}/announce`, 'POST', { published: !i }); say(`Prévia ${i ? 'ocultada' : 'publicada'}: ${r.total ?? 0} aula(s).`); })), visibility('roles', x, `Despublicar o curso de "${x.title}"? Ele deixa de aparecer e de ser vendido. Quem já comprou continua com acesso.`), remove(`/roles/${x.id}`, `Excluir o cargo "${x.title}"? As aulas exclusivas dele também serão apagadas.`)]))];
  },
  Aulas(t = {}) {
    if (!data.exams.length) return [el('p', { className: 'card', textContent: 'Cadastre um concurso antes de criar aulas.' })];
    const examId = t.exam_id ?? (Number(examFilter) || data.exams[0].id);
    const f = form([['id', '', 'hidden', t.id], ['slug', '', 'hidden', t.slug],
      { section: '1. Onde a aula vai aparecer' },
      ['examId', 'Concurso', examOptions(), examId], ['roleId', 'Cargo', [['', 'Todos os cargos do concurso']], '', { help: 'Escolha "Todos os cargos" para matérias comuns, como Português. Escolha um cargo para conteúdo exclusivo dele.' }],
      ['discipline', 'Disciplina', lookup('discipline', t.discipline), t.discipline, { help: 'Para incluir uma disciplina nova, use a aba "Opções das listas".' }],
      { section: '2. Sobre a aula' },
      ['level', 'Nível de escolaridade', LEVELS, t.level ?? '', { help: 'Em branco, vale o nível do cargo. Muda a linguagem da IA e permite aproveitar a aula em outros concursos.' }],
      ['title', 'Título da aula', 'text', t.title, { ph: 'Ex.: Concordância verbal' }],
      ['position', 'Posição na disciplina (opcional)', 'number', t.position, { ph: 'Em branco: entra no fim', help: 'Define a ordem das aulas. O aluno vê as aulas publicadas numeradas em sequência (Aula 1, Aula 2…).', extra: { min: 1, max: 999 } }],
      ['is_free_sample', 'Liberar como amostra grátis', 'checkbox', t.is_free_sample, { help: 'Qualquer visitante pode abrir esta aula sem comprar.' }]],
    t.id ? 'Salvar alterações' : 'Criar aula e adicionar conteúdo', async (d) => {
      const { id } = await api('/topics', 'POST', { ...d, id: d.id || undefined, slug: d.slug || slugify(d.title, data.topics) });
      examFilter = d.examId;
      if (t.id) { await home(); say('Aula atualizada.'); } else { data = await api('/overview'); await review(id); say('Aula criada. Agora adicione o conteúdo.'); }
    });
    required(f, 'examId', 'discipline', 'title');
    f.classList.add('lesson-form');
    // o cargo depende do concurso escolhido
    const exam = f.querySelector('[name=examId]');
    const role = f.querySelector('[name=roleId]');
    const roles = () => {
      role.replaceChildren(...[['', 'Todos os cargos do concurso'], ...data.roles.filter((r) => String(r.exam_id) === exam.value).map((r) => [r.id, r.title])].map(([value, textContent]) => el('option', { value, textContent })));
      role.value = String(t.role_id ?? '');
      if (role.selectedIndex < 0) role.value = '';
    };
    exam.onchange = roles;
    roles();

    const listBox = el('div');
    const draw = () => {
      const shown = data.topics.filter((x) => !examFilter || String(x.exam_id) === String(examFilter));
      const groups = [...Map.groupBy(shown, (x) => `${x.exam_id}|${x.discipline}`).values()];
      listBox.replaceChildren(...(groups.length ? groups.map((items) => el('section', { className: 'card' },
        el('h3', { textContent: `${items[0].discipline} · ${examName(items[0].exam_id)}` }),
        ...rows(items.map((x) => [el('span', { className: 'grow' }, el('b', { textContent: `${x.published ? `${lessonNo(x)}. ` : ''}${x.title}` }), topicStatus(x),
          el('small', { className: 'muted', textContent: ` ${roleName(x.role_id)}${x.published && x.published_at ? ` · postada em ${date(x.published_at)}` : ''}${x.is_free_sample ? ' · amostra grátis' : ''}` })),
          button('Conteúdo e publicação', () => review(x.id), '', 'Abrindo…'), button('Editar dados', () => show(x)),
          remove(`/topics/${x.id}`, `Excluir a aula "${x.title}"? Questões, materiais e o progresso dos alunos nela serão apagados.`)])))) : [el('p', { className: 'card muted', textContent: 'Nenhuma aula cadastrada neste concurso.' })]));
    };
    const filter = el('select', {}, ...[['', 'Todos os concursos'], ...examOptions()].map(([value, textContent]) => el('option', { value, textContent })));
    filter.value = String(examFilter);
    filter.onchange = () => { examFilter = filter.value; draw(); };
    draw();
    return [...(t.id ? [] : [hint('Caminho mais rápido: cadastre as fontes da disciplina, gere as aulas em lote pelo edital e aprove o que ficou pronto. Fontes específicas de cada aula são opcionais.')]),
      ...(t.id ? [editing(t, t.title), f, ...cancel(t)] : [general(), bulk(), approvals(),
        el('details', { className: 'card step' }, el('summary', { textContent: '3. Criar uma aula manualmente' }), f)]),
      el('h2', { textContent: `Aulas cadastradas (${data.topics.length})` }), wrap('Mostrar aulas de', filter), listBox];
  },
  'Opções das listas'(old = {}) {
    const f = form([['kind', 'Em qual lista', Object.entries(KINDS), old.kind ?? 'role'], ['value', 'Nome da opção', 'text', old.value, { ph: 'Ex.: Fisioterapeuta' }]], old.value ? 'Salvar alteração' : 'Adicionar à lista', async (d) => {
      if (old.value && old.value !== d.value) await api('/lookups', 'DELETE', old);
      await save('/lookups', d);
    });
    required(f, 'value');
    const style = lessonStyleCard();
    return [hint('Estas são as opções que aparecem nos campos de seleção dos cadastros.'), f, style,
      ...Object.entries(KINDS).map(([kind, title]) => list(title, data.lookups.filter((l) => l.kind === kind).map((l) => [l.value, button('Editar', () => show(l)),
        confirmed('Remover', `Remover "${l.value}" da lista?`, () => save('/lookups', l, 'DELETE'), 'Removendo…')])))];
  },
  'Modelos de IA'(p = {}) {
    const f = form([['discipline', 'Disciplina', lookup('discipline', p.discipline), p.discipline], ['color', 'Cor de destaque das aulas', 'color', p.color ?? '#007a52'],
      ['instructions', 'Observações sobre o conteúdo (opcional)', 'area', p.instructions, { ph: 'Ex.: priorize a lei seca e os prazos.', help: 'Só conteúdo. O estilo de todas as aulas é definido em "Opções das listas".' }]],
      'Salvar modelo', (d) => save('/prompts', d, 'PUT'));
    required(f, 'discipline');
    return [hint('Um modelo por disciplina. Ele já vem preenchido em cada aula e pode ser ajustado antes de gerar.'), f,
      list('Modelos salvos', data.prompts.map((x) => [x.discipline, button('Editar', () => show(x)), confirmed('Excluir', `Excluir o modelo de "${x.discipline}"?`, () => save('/prompts', { discipline: x.discipline }, 'DELETE'))]))];
  },
  'Gerações por IA'() {
    const state = el('div', { className: 'card' });
    api('/ai-status').then(({ blocks, paid }) => state.replaceChildren(el('h3', { textContent: 'Situação dos modelos' }),
      hint(paid ? 'Conta paga configurada como reserva.' : 'Somente a conta gratuita.'),
      ...(blocks.length ? blocks.map((b) => el('p', { textContent: `${b.model} (${b.account}): em espera até ${new Date(b.until).toLocaleString('pt-BR')} · ${b.reason}` })) : [hint('Nenhum modelo em espera.')])))
      .catch((err) => state.replaceChildren(hint(err.message)));
    const f = form([['model', 'Modelo do Gemini', [['', `Padrão do servidor (${data.ai.fallback})`], ...data.ai.models.map((m) => [m, m])], data.ai.model,
      { help: 'Vale para as próximas gerações: aulas, páginas do concurso e do cargo e resumos dos alunos.' }]], 'Salvar modelo', (d) => save('/ai-model', d, 'PUT'));
    const routing = el('div');
    api('/ai-routing').then(({ config, tasks, apiOnly, models, state: s, online, token }) => {
      const vias = [['api', 'API oficial'], ['local', 'Chat no meu PC']];
      const fields = [['via', 'IA usada em todo o sistema', vias, config.via]];
      for (const [k, label] of Object.entries(tasks)) {
        const t = config.tasks[k] ?? {};
        fields.push({ section: label },
          [`via_${k}`, 'Onde rodar', apiOnly.includes(k) ? [['', 'Somente API']] : [['', 'Seguir a opção geral'], ...vias], apiOnly.includes(k) ? '' : t.via ?? ''],
          [`model_${k}`, 'Modelo da API (também é a reserva do chat)', [['', 'Modelo padrão'], ...models.map((m) => [m, m])], t.model ?? '']);
      }
      routing.replaceChildren(el('div', { className: 'card' }, el('h3', { textContent: 'Chat no PC' }),
        hint(!token ? 'Crie a variável LOCAL_AI_TOKEN (32 caracteres ou mais) no Render.' : online ? 'Agente conectado.' : 'Agente desconectado: tudo está indo para a API.'),
        ...(s.tripped ? [el('p', { textContent: `Modo local DESLIGADO: ${s.reason}` }), button('Religar modo local', () => save('/ai-local/reset', {}, 'POST'))] : [])),
        form(fields, 'Salvar escolha de IA', (d) => save('/ai-routing', d, 'PUT')));
    }).catch((err) => routing.replaceChildren(hint(err.message)));
    return [hint('Escolha a IA de cada tarefa e acompanhe os pedidos.'), fold('IA de cada tarefa', null, routing), fold('Modelo padrão da API', null, f), fold('Situação dos modelos', null, state), list('Pedidos de geração', data.jobs.map((j) => [`${topicName(j.topic_id)} · ${JOB[j.status] ?? j.status} · ${j.attempts} tentativa(s) ${j.last_error ?? ''}`,
      ...(['pending', 'failed', 'retry'].includes(j.status) ? [button('Gerar agora', () => generate(j.id), 'ghost', 'Gerando…')] : []),
      button('Abrir aula', () => review(j.topic_id), 'ghost', 'Abrindo…'),
      ...(j.status === 'running' ? [] : [confirmed('Excluir', 'Excluir este pedido de geração?', () => save(`/jobs/${j.id}`, undefined, 'DELETE'))])]))];
  },
  Vendas() {
    return [list('Últimas vendas', data.orders.map((o) => [`${new Date(o.created_at).toLocaleString('pt-BR')} · ${o.email} · ${roleName(o.role_id)} · ${brl(o.amount_cents)} · ${ORDER[o.status] ?? o.status}`,
      button('Copiar código do pedido', async () => { await navigator.clipboard.writeText(o.id); say(`Código copiado: ${o.id}`); }),
      ...(['expired', 'cancelled'].includes(o.status) ? [confirmed('Excluir', 'Excluir este pedido não pago?', () => save(`/orders/${o.id}`, undefined, 'DELETE'))] : [])]))];
  },
  Alunos() {
    const result = el('div');
    const search = async (q) => {
      const users = await api(`/users?q=${encodeURIComponent(q)}`);
      result.replaceChildren(list('Resultado', users.map((u) => {
        const select = el('select', { ariaLabel: 'Curso (cargo) a liberar ou retirar' }, ...roleOptions().map(([value, textContent]) => el('option', { value, textContent })));
        const access = (active) => async () => { await api(`/users/${u.id}/access`, 'POST', { roleId: select.value, active }); await search(q); say(active ? 'Curso liberado para o aluno.' : 'Acesso ao curso retirado.'); };
        const edit = button('Dados e compras', async () => {
          const orders = await api(`/users/${u.id}/orders`);
          const f = form([['name', 'Nome completo', 'text', u.name, { ph: 'Ex.: Maria da Silva' }], ['phone', 'WhatsApp com DDD', 'text', u.phone, { ph: 'Ex.: (88) 99999-9999' }], ['state', 'Estado', options(UFS, u.state), u.state ?? '']], 'Salvar dados do aluno', async (d) => { await api(`/users/${u.id}`, 'PUT', d); await search(q); say('Dados do aluno salvos.'); });
          result.replaceChildren(nav('‹ Voltar à busca', () => busy(null, '', () => search(q))), el('h2', { textContent: u.email }), f, list('Compras', orders.map((o) => [`${date(o.created_at)} · ${o.role} · ${brl(o.amount_cents)} · ${ORDER[o.status] ?? o.status}`]), 'Nenhuma compra.'));
        }, 'ghost', 'Abrindo…');
        const del = u.role === 'admin' ? [] : [confirmed('Excluir conta', `Excluir a conta de ${u.email}?`, async () => { await api(`/users/${u.id}`, 'DELETE'); await search(q); say('Conta excluída.'); })];
        return [`${u.name ? `${u.name} · ` : ''}${u.email}${u.phone ? ` · ${u.phone}` : ''}${u.role === 'admin' ? ' (administrador)' : ''}${u.blocked_at ? ' (bloqueado)' : ''}`, select,
          button('Liberar curso', access(true), '', 'Liberando…'), button('Retirar curso', access(false), 'ghost', 'Retirando…'), edit,
          ...(u.role === 'admin' ? [] : [button(u.blocked_at ? 'Desbloquear login' : 'Bloquear login', async () => { await api(`/users/${u.id}/block`, 'POST', { blocked: !u.blocked_at }); await search(q); say(u.blocked_at ? 'Login liberado.' : 'Login bloqueado.'); })]), ...del];
      }), 'Nenhum usuário encontrado.'));
    };
    return [form([['q', 'E-mail do aluno', 'search', '', { ph: 'Digite parte do e-mail ou deixe em branco para ver os mais recentes', help: '"Liberar curso" dá acesso sem pagamento. "Bloquear login" impede a pessoa de entrar no site.' }]], 'Buscar aluno', ({ q }) => search(q), 'Buscando…'), result];
  },
};

// 'Aproveitar aulas' é declarada primeiro; aqui ela vai para logo depois de 'Aulas'
{ const reuse = views['Aproveitar aulas']; delete views['Aproveitar aulas']; const after = Object.keys(views).slice(Object.keys(views).indexOf('Aulas') + 1); views['Aproveitar aulas'] = reuse;
  for (const name of after) { const view = views[name]; delete views[name]; views[name] = view; } }

function show(item) {
  const tabs = el('div', { className: 'tabs' }, ...Object.keys(views).map((name) => {
    const b = nav(name, () => { tab = name; show(); });
    if (name === tab) b.setAttribute('aria-current', 'page');
    return b;
  }));
  main.replaceChildren(tabs, ...views[tab](item));
  scrollTo(0, 0);
  dirty = false;
  const key = item && Object.keys(data).find((k) => data[k]?.includes?.(item));
  redraw = () => show(key ? data[key].find((x) => x.id === item.id) : item);
}

// bloco numerado da tela de conteúdo, com atalho no topo
// seções recolhidas; as que estavam abertas continuam abertas quando a tela é redesenhada
const opened = new Set();
const fold = (title, help, ...kids) => {
  const box = el('details', { className: 'block', open: opened.has(title) }, el('summary', {}, el('h2', { className: 'inline' }, title, ...(help ? [tipEl(help)] : []))), ...kids);
  box.addEventListener('toggle', () => opened[box.open ? 'add' : 'delete'](title));
  return box;
};
const block = fold;

// aviso (não impede salvar) quando a edição manual sai do layout
function layoutGaps(md) {
  const off = ['Mapa', 'Entenda', 'Decida', 'Treine', 'Resumo'].filter((x) => !new RegExp(`^# ${x}\\s*$`, 'm').test(md)).map((x) => `# ${x}`);
  off.push(...['mapa', 'pergunta', 'como-ler', 'resumo'].filter((x) => !new RegExp(`^> ?\\[!${x}\\]`, 'mi').test(md)).map((x) => `[!${x}]`));
  return off;
}

async function review(id) {
  dirty = false;
  redraw = () => review(id);
  const t = await api(`/topics/${id}`);
  const text = form([['content_md', 'Texto da aula', 'area', t.content_md, { ph: '## Subtítulo\n\nExplique o assunto aqui.\n\n- item de lista\n**trecho em negrito**', help: 'Use ## para subtítulo, - para item de lista e **texto** para negrito.' }],
    ['source_note', 'Fonte oficial consultada', 'text', t.source_note, { ph: 'Ex.: Lei Orgânica do Município, art. 10 a 15', help: 'Registro interno de onde o conteúdo foi conferido.' }],
    ['is_free_sample', 'Liberar como amostra grátis', 'checkbox', t.is_free_sample],
    ['published', 'Publicar para os alunos (conferi com a fonte)', 'checkbox', t.published, { help: 'Só é possível publicar uma aula que tenha texto, fonte e pelo menos uma questão.' }]],
  'Salvar aula', async (d) => {
    await api(`/topics/${id}`, 'PUT', d);
    data = await api('/overview');
    say(d.published ? 'Aula salva e publicada.' : 'Aula salva como rascunho.');
    await reload(id);
    const off = layoutGaps(d.content_md);
    if (off.length) say(`A aula foi salva, mas está fora do padrão: falta ${off.join(', ')}.`, 'error');
  });
  required(text, 'content_md', 'source_note');
  text.querySelector('textarea').rows = 14;
  const preview = nav('Ver como o aluno vê', () => {
    const box = el('div', { className: 'card lesson preview', innerHTML: md(text.querySelector('[name=content_md]').value) });
    if (t.color) box.style.setProperty('--accent', t.color);
    main.querySelector('.preview')?.remove();
    preview.after(box);
  });
  const questions = t.questions.map((q) => {
    const box = form([['statement', 'Enunciado', 'area', q.statement], ['answer', 'Resposta correta', (q.options?.map((o) => o.key) ?? ['C', 'E']).map((k) => [k, q.options ? k : k === 'C' ? 'Certo' : 'Errado']), q.answer], ['comment', 'Explicação da resposta', 'area', q.comment, { help: 'O aluno lê esta explicação depois de responder.' }]],
      'Salvar questão', async (d) => { await api(`/questions/${q.id}`, 'PUT', d); say('Questão salva.'); });
    if (q.options) box.firstChild.after(el('p', { textContent: q.options.map((o) => `${o.key}) ${o.text}`).join(' | ') }));
    box.append(confirmed('Excluir questão', 'Excluir esta questão?', async () => { await api(`/questions/${q.id}`, 'DELETE'); await reload(id); say('Questão excluída.'); }));
    return el('details', { className: 'card' }, el('summary', { textContent: `Questão ${q.num}: ${q.statement.slice(0, 80)}${q.statement.length > 80 ? '…' : ''}` }), box);
  });
  const blocks = [
    block('1. Fontes', 'Material que a IA lê para escrever a aula: link oficial, texto colado ou PDF.', ...sources(id, t)),
    block('2. Gerar com IA', 'A IA escreve o texto e as questões a partir das fontes. Revise tudo antes de publicar.', ...generator(id, t)),
    block('3. Texto e publicação', null, text, preview),
    block('4. Materiais de apoio', 'Vídeos, áudios, PDFs e páginas que o aluno abre dentro da aula.', ...materials(id, t.files)),
    block(`5. Questões (${t.questions.length})`, null, ...questions, el('h3', { textContent: 'Adicionar uma questão' }), newQuestion(id)),
    block('Revisão por outra IA', 'Confere o texto salvo e as questões contra as fontes. Não substitui a sua conferência.', peer(id, t, text)),
  ];
  const shortcuts = el('div', { className: 'steps-nav' }, ...['Fontes', 'Gerar com IA', 'Texto e publicação', 'Materiais', 'Questões'].map((name, i) => nav(name, () => (blocks[i].open = true) && blocks[i].scrollIntoView({ behavior: 'smooth' }))));
  main.replaceChildren(nav('‹ Voltar para as aulas', () => { tab = 'Aulas'; show(); }),
    el('p', { className: 'muted', textContent: `${examName(t.exam_id)} · ${roleName(t.role_id)} · ${t.discipline}` }),
    el('h1', { textContent: t.published ? `Aula ${lessonNo(data.topics.find((x) => x.id === t.id))}: ${t.title}` : `Rascunho: ${t.title}` }),
    el('p', {}, topicStatus({ ...t, has_content: t.content_md }), ...(t.published && t.published_at ? [el('small', { className: 'muted', textContent: ` Postada em ${date(t.published_at)}` })] : [])),
    shortcuts, ...blocks);
}

// recarrega sem perder o texto ainda não salvo nem a posição na tela
async function reload(id) {
  const keep = ['content_md', 'source_note', 'instructions'].map((n) => [n, main.querySelector(`[name=${n}]`).value]);
  const y = window.scrollY;
  await review(id);
  for (const [n, v] of keep) main.querySelector(`[name=${n}]`).value = v;
  scrollTo(0, y);
}

function newQuestion(id) {
  const keys = ['A', 'B', 'C', 'D', 'E'];
  const f = form([['kind', 'Tipo de questão', [['multipla_escolha', 'Múltipla escolha'], ['certo_errado', 'Certo ou errado']], 'multipla_escolha'], ['statement', 'Enunciado', 'area', '', { ph: 'Escreva a pergunta como o aluno vai ler' }],
    ...keys.map((k) => [`opt${k}`, `Alternativa ${k}${k > 'B' ? ' (opcional)' : ''}`, 'text', '', { ph: `Texto da alternativa ${k}` }]), ['answer', 'Resposta correta', [PICK]], ['comment', 'Explicação da resposta', 'area', '', { ph: 'Por que esta é a resposta certa?' }]],
  'Adicionar questão', async (d) => {
    const multiple = d.kind === 'multipla_escolha';
    await api(`/topics/${id}/questions`, 'POST', { kind: d.kind, statement: d.statement, comment: d.comment, answer: d.answer,
      options: multiple ? keys.filter((k) => d[`opt${k}`].trim()).map((k) => ({ key: k, text: d[`opt${k}`] })) : null });
    await reload(id); say('Questão adicionada.');
  }, 'Adicionando…');
  const kind = f.querySelector('[name=kind]');
  const sync = () => {
    const multiple = kind.value === 'multipla_escolha';
    for (const k of keys) f.querySelector(`[name=opt${k}]`).closest('.field').hidden = !multiple;
    f.querySelector('[name=answer]').replaceChildren(...[PICK, ...(multiple ? keys.map((k) => [k, k]) : [['C', 'Certo'], ['E', 'Errado']])].map(([value, textContent]) => el('option', { value, textContent })));
  };
  kind.onchange = sync;
  sync();
  required(f, 'statement', 'answer', 'comment');
  return f;
}

const icon = (mime) => (mime === 'text/html' ? 'Página interativa' : mime.startsWith('video') ? 'Vídeo' : mime.startsWith('audio') ? 'Áudio' : 'PDF');
function materials(id, files) {
  const file = el('input', { type: 'file', accept: '.html,.mp4,.webm,.mp3,.m4a,.ogg,.wav,.pdf' });
  const f = form([['title', 'Título que o aluno vê', 'text', '', { ph: 'Ex.: Videoaula sobre concordância' }], ['youtube', 'Link do YouTube', 'url', '', { ph: 'https://youtu.be/…', help: 'Preencha o link OU escolha um arquivo, não os dois.' }]], 'Adicionar material', async ({ title, youtube }) => {
    const chosen = file.files[0];
    if (!youtube && !chosen) return warn('Escolha um arquivo ou cole um link do YouTube.');
    let created;
    try {
      created = await api(`/topics/${id}/files`, 'POST', youtube ? { title, youtube } : { title, mime: chosen.type, size: chosen.size });
      if (!youtube && !(await upload(created.direct ? created.uploadUrl : `/api/admin/files/${created.id}/data`, chosen.type, chosen)).ok) throw new Error('upload');
      await reload(id); say('Material adicionado.');
    } catch (err) {
      if (created) { await api(`/files/${created.id}`, 'DELETE'); say('O envio falhou. Tente de novo.', 'error'); } else if (!err.shown) throw err;
    }
  }, 'Enviando… não feche a página');
  required(f, 'title');
  f.lastChild.before(wrap('Ou envie um arquivo', file, 'Vídeo, áudio, PDF ou página HTML. Sem armazenamento externo configurado, o limite é 8 MB.'));
  return [list('Materiais desta aula', files.map((x) => [`${icon(x.mime)}: ${x.title}`,
    ...(x.mime === 'video/youtube' ? [] : [el('a', { href: `/api/files/${x.id}`, target: '_blank', textContent: 'Abrir' })]),
    confirmed('Remover', `Remover "${x.title}" da aula?`, async () => { await api(`/files/${x.id}`, 'DELETE'); await reload(id); say('Material removido.'); }, 'Removendo…')]), 'Nenhum material ainda.'), f];
}

function bulk() {
  let plan = [];
  const preview = el('div');
  const status = el('div');
  const check = el('input', { type: 'checkbox', checked: true });
  const approve = el('input', { type: 'checkbox' });
  const announce = el('input', { type: 'checkbox', checked: true });
  const targets = data.exams.flatMap((e) => [[`${e.id}:`, `${examName(e.id)} · todos os cargos`], ...data.roles.filter((r) => r.exam_id === e.id).map((r) => [`${e.id}:${r.id}`, `${examName(e.id)} · ${r.title}`])]);
  const f = form([['target', 'Concurso e cargo', targets, targets[0]?.[0]], ['discipline', 'Disciplina', lookup('discipline'), ''], ['text', 'Tópicos da disciplina, como estão no edital', 'area', '']], 'Separar em aulas', async (d) => {
    if (!d.discipline || !d.text.trim()) return warn('Escolha a disciplina e cole os tópicos.');
    plan = (await api('/syllabus/split', 'POST', d)).lessons;
    const [examId, roleId] = d.target.split(':');
    preview.replaceChildren(hint(`${plan.length} aulas. Confira com o edital e desmarque o que não quiser.`),
      ...plan.map((l) => { l.box = el('input', { type: 'checkbox', checked: true }); return el('label', {}, l.box, ` ${l.title}: ${l.excerpt}`); }),
      el('label', {}, check, ' Verificar se as fontes cobrem o edital (1 pedido por aula)'),
      el('label', {}, approve, ' Aprovar o plano de cada aula antes da redação'),
      el('label', {}, announce, ' Publicar prévia na página de vendas (só os títulos, como "aula em preparação")'),
      button('Criar e gerar automaticamente', async () => {
        for (const l of plan.filter((x) => x.box.checked && !x.done)) {
          const { id } = await api('/topics', 'POST', { examId, roleId, discipline: d.discipline, title: l.title, slug: slugify(l.title, data.topics), is_free_sample: false, position: '' });
          if (announce.checked) await api(`/topics/${id}/announce`, 'POST', { published: true });
          await api('/auto', 'POST', { topicId: id, excerpt: l.excerpt, check: check.checked, approve: approve.checked });
          l.done = true;
          data = await api('/overview');
        }
        show(); say('Aulas na fila. Elas serão geradas aos poucos, como rascunho para revisão.');
      }, '', 'Criando…'));
  }, 'Lendo o edital…');
  f.append(button('✨ Gerar tudo automaticamente', async () => {
    const d = Object.fromEntries(new FormData(f));
    if (!d.discipline?.trim() || !d.text?.trim()) return warn('Escolha a disciplina e cole os tópicos.');
    const [examId, roleId] = d.target.split(':');
    await background('/auto-batch', { examId, roleId, discipline: d.discipline, text: d.text }, async () => { data = await api('/overview'); });
  }, 'ghost', 'Enviando…'));
  const title = el('summary', { textContent: '2. Gerar aulas em lote pelo edital' });
  const shell = el('details', { className: 'card step' }, title, f, preview, status);
  const refresh = () => api('/auto').then(({ items }) => {
    const waiting = items.filter((x) => !x.held);
    const held = items.length - waiting.length;
    title.textContent = `2. Gerar aulas em lote pelo edital${held ? ` · ⚠ ${held} aguardando você` : ''}`;
    if (held) shell.open = true;
    status.replaceChildren(...(waiting.length ? [hint(`Na fila de preparação: ${waiting.length}`)] : []),
      ...waiting.filter((x) => x.last_error).map((x) => hint(`${x.title}: ${x.last_error}${x.attempts >= 4 ? ' (parou após 4 tentativas)' : ''}`)),
      ...items.filter((x) => x.held).map((x) => {
        const sections = el('textarea', { rows: 6, value: x.plan.sections });
        sections.setAttribute('aria-label', 'Seções e objetivos');
        const send = (body, message) => async () => { await api(`/auto/${x.id}`, 'POST', body()); say(message); await refresh(); };
        return el('div', { className: 'card' }, el('b', { textContent: `Aguardando você: ${x.title}` }),
          ...(x.plan.missing.length ? [hint(`Sem fonte suficiente: ${x.plan.missing.join('; ')}. Anexe fontes na aula e verifique de novo, ou gere sem esses itens.`)] : []), sections,
          button(x.plan.missing.length ? 'Gerar sem os itens em falta' : 'Aprovar e gerar', send(() => ({ sections: sections.value }), 'Aula enviada para geração.')),
          button('Verificar de novo', send(() => ({ recheck: true }), 'Verificação reagendada.')));
      }), button('Atualizar fila', refresh));
  }).catch((err) => status.replaceChildren(hint(err.message)));
  refresh();
  return shell;
}

function approvals() {
  const body = el('div');
  const load = async () => {
    const { drafts } = await api('/drafts');
    const picks = drafts.map((d) => ({ ...d, box: el('input', { type: 'checkbox', checked: d.issues === 0 }) }));
    const groups = [...new Set(picks.map((p) => `${examName(p.exam_id)} · ${p.discipline}`))];
    body.replaceChildren(...(picks.length ? [] : [hint('Nenhum rascunho aguardando aprovação.')]),
      ...groups.flatMap((g) => [el('h4', { textContent: g }), ...picks.filter((p) => `${examName(p.exam_id)} · ${p.discipline}` === g).map((p) => el('p', {}, p.box, ` ${p.title} `,
        p.issues === 0 ? badge('sem inconsistências', 'ok') : badge(p.issues === null ? 'sem revisão' : `${p.issues} apontamento(s)`, 'warn'), ' ', button('Abrir', () => review(p.id), 'ghost', 'Abrindo…')))]),
      ...(picks.length ? [button('Publicar selecionadas', async () => {
        const ids = picks.filter((p) => p.box.checked).map((p) => p.id);
        if (!ids.length) return warn('Marque pelo menos uma aula.');
        const { failed } = await api('/drafts/publish', 'POST', { ids });
        data = await api('/overview');
        await load();
        say(failed.length ? `Não publicadas (confira texto, fonte e questões): ${failed.join(', ')}` : 'Aulas publicadas.', failed.length ? 'error' : undefined);
      }, '', 'Publicando…')] : []), button('Atualizar lista', load, 'ghost'));
  };
  const box = el('details', { className: 'card step' }, el('summary', { textContent: 'Aprovar aulas geradas' }), body);
  box.addEventListener('toggle', () => { if (box.open) load().catch((err) => body.replaceChildren(hint(err.message))); });
  return box;
}

function finder(id, t) {
  const query = el('textarea', { rows: 2, value: `Livros de autores renomados e fontes oficiais sobre ${t.title} (${t.discipline})` });
  query.setAttribute('aria-label', 'O que buscar');
  const found = el('div');
  return el('div', {}, el('h4', { textContent: 'Buscar fontes na internet' }), query, button('Buscar fontes', async () => {
    const { results } = await api('/search', 'POST', { query: query.value });
    if (!results.length) return found.replaceChildren(hint('Nada encontrado. Mude o texto da busca.'));
    const picks = results.map((r) => {
      const box = el('input', { type: 'checkbox', checked: r.trusted });
      const row = el('p', {}, box, ' ', el('a', { href: r.url, target: '_blank', rel: 'noopener', textContent: r.url }), r.trusted ? ' (oficial ou acadêmica) ' : ' ');
      const pick = { ...r, box, row };
      row.append(button('Excluir', () => { row.remove(); picks.splice(picks.indexOf(pick), 1); }));
      return pick;
    });
    found.replaceChildren(...picks.map((p) => p.row), button('Adicionar selecionadas', async () => {
      const failed = [];
      for (const p of picks.filter((x) => x.box.checked)) await api(`/topics/${id}/sources`, 'POST', { url: p.url, title: p.domain }).catch(() => failed.push(p.domain));
      await reload(id);
      say(failed.length ? `Não foi possível ler: ${failed.join(', ')}` : 'Fontes adicionadas.', failed.length ? 'error' : undefined);
    }, '', 'Lendo as fontes…'));
  }, '', 'Buscando…'));
}

function peer(id, t, text) {
  const out = el('div');
  const draw = ({ issues, error, stale, created_at: at }) => {
    if (error) return out.replaceChildren(hint(`A última revisão falhou: ${error}`));
    if (!issues) return out.replaceChildren(hint('Ainda sem revisão. Aulas geradas são revisadas automaticamente em instantes.'));
    const high = issues.filter((i) => i.severity === 'alta').length;
    out.replaceChildren(el('p', { className: `verdict ${high ? 'error' : issues.length ? 'warn' : ''}`, textContent: issues.length ? `⚠ ${issues.length} inconsistência(s) encontrada(s)${high ? `, ${high} de gravidade alta` : ''}.` : '✓ Revisão concluída: nenhuma inconsistência encontrada.' }),
      hint(`Revisado em ${new Date(at ?? Date.now()).toLocaleString('pt-BR')}.${stale ? ' O texto mudou depois disso: revise de novo.' : ''}`), ...issues.map((i) => {
      const fix = el('textarea', { rows: 3, value: i.suggestion ?? '' });
      fix.setAttribute('aria-label', 'Correção');
      if (i.status === 'repetido') fix.placeholder = 'Deixe em branco e clique em "Aplicar correção" para retirar o trecho repetido.';
      const card = el('div', { className: 'card' }, el('b', { textContent: `${i.status ? `${i.status} · ` : ''}Gravidade ${i.severity} · ${i.question ? `questão ${i.question}` : 'texto da aula'}` }),
        ...(i.quote ? [el('p', { textContent: `Trecho: ${i.quote}` })] : []), el('p', { textContent: i.problem }), fix);
      card.append(button('Aplicar correção', async () => {
        if (!i.quote) return warn('É um item ausente: inclua o texto manualmente.');
        if (i.question && i.status === 'repetido') return warn(`Exclua a questão ${i.question} na seção 5 (Questões).`);
        if (i.question) {
          const q = (await api(`/topics/${id}`)).questions.find((x) => x.num === i.question);
          const field = ['statement', 'comment'].find((k) => q?.[k].includes(i.quote));
          if (!field) return warn('Trecho não encontrado. Edite a questão na seção 5.');
          await api(`/questions/${q.id}`, 'PUT', { statement: q.statement, answer: q.answer, comment: q.comment, [field]: q[field].replace(i.quote, () => fix.value) });
          say('Questão corrigida. Confira o gabarito na seção 5.');
        } else {
          const area = text.querySelector('[name=content_md]');
          if (!area.value.includes(i.quote)) return warn('Trecho não encontrado. Corrija direto no texto.');
          area.value = area.value.replace(i.quote, () => fix.value);
          say('Correção aplicada. Clique em "Salvar aula" para gravar.');
        }
        card.remove();
      }), button('Ignorar', () => card.remove()));
      return card;
    }));
  };
  api(`/topics/${id}/review`).then(draw).catch((err) => out.replaceChildren(hint(err.message)));
  return el('div', {}, button('Verificar agora', async () => background(`/topics/${id}/review`, {}, async () => { if (out.isConnected) draw(await api(`/topics/${id}/review`)); }), '', 'Enviando…'), out, citations(id), flashcards(id), references(id));
}

function flashcards(id) {
  const list = el('div');
  let rows = [];
  const draw = ({ cards }) => {
    rows = cards.map((c) => {
      const front = el('input', { value: c.front });
      const back = el('textarea', { rows: 2, value: c.back });
      front.setAttribute('aria-label', 'Pergunta');
      back.setAttribute('aria-label', 'Resposta');
      const row = { read: () => ({ ...c, front: front.value, back: back.value }) };
      row.node = el('div', { className: 'card' }, front, back, button('Remover', () => { rows.splice(rows.indexOf(row), 1); row.node.remove(); }));
      return row;
    });
    list.replaceChildren(...rows.map((r) => r.node));
  };
  api(`/topics/${id}/flashcards`).then(draw).catch((err) => list.replaceChildren(hint(err.message)));
  return el('div', {}, el('h4', { textContent: 'Flashcards' }),
    button('Gerar flashcards', async () => background(`/topics/${id}/flashcards`, {}, async () => { if (list.isConnected) draw(await api(`/topics/${id}/flashcards`)); }), '', 'Enviando…'), list,
    button('Salvar flashcards', async () => { draw(await api(`/topics/${id}/flashcards`, 'PUT', { cards: rows.map((r) => r.read()) })); say('Flashcards salvos.'); }, '', 'Salvando…'));
}

function references(id) {
  const list = el('div');
  let rows = [];
  const add = (r = {}) => {
    const inputs = [['author', 'Autor'], ['title', 'Título'], ['edition', 'Edição'], ['publisher', 'Editora ou órgão'], ['year', 'Ano'], ['url', 'Link']].map(([name, label]) => {
      const input = el('input', { name, value: r[name] ?? '', placeholder: label });
      input.setAttribute('aria-label', label);
      return input;
    });
    const row = { read: () => Object.fromEntries(inputs.map((i) => [i.name, i.value])) };
    row.node = el('div', { className: 'card' }, ...inputs, button('Remover', () => { rows.splice(rows.indexOf(row), 1); row.node.remove(); }));
    rows.push(row);
    list.append(row.node);
  };
  const draw = ({ references: items, suggested }) => { rows = []; list.replaceChildren(); (items.length ? items : suggested ?? []).forEach(add); };
  api(`/topics/${id}/references`).then(draw).catch((err) => list.replaceChildren(hint(err.message)));
  return el('div', {}, el('h4', { textContent: 'Referências mostradas ao aluno' }),
    hint('Só aparecem depois de salvas. Confira cada dado e mantenha apenas o que realmente serviu de base.'),
    button('Sugerir pelas fontes citadas', async () => background(`/topics/${id}/references`, {}, async (task) => { if (list.isConnected && task.status === 'done') { const r = await api(`/topics/${id}/references`); draw({ references: r.suggested ?? r.references }); } }), '', 'Enviando…'),
    button('Adicionar manualmente', () => add()), list,
    button('Salvar referências', async () => { draw(await api(`/topics/${id}/references`, 'PUT', { references: rows.map((r) => r.read()) })); say('Referências salvas.'); }, '', 'Salvando…'));
}

function citations(id) {
  const box = el('div');
  api(`/topics/${id}/citations`).then(({ paragraphs, chunks }) => {
    if (!paragraphs.length) return box.replaceChildren(hint('Sem citações: aula antiga, ou fontes sem texto extraível.'));
    const bad = paragraphs.filter((p) => !p.ids.length || p.unknown.length);
    const item = (p) => el('details', {}, el('summary', { textContent: `${p.unknown.length ? 'ID inexistente' : p.ids.length ? p.ids.join(', ') : 'sem fonte'} · ${p.text}` }),
      ...p.ids.map((c) => el('p', { textContent: chunks[c] ? `[${c}] ${chunks[c].title}${chunks[c].page ? `, p. ${chunks[c].page}` : ''}: ${chunks[c].content}` : `[${c}] a fonte foi removida` })));
    box.replaceChildren(el('h4', { textContent: 'Citações da geração' }), hint(`${paragraphs.length - bad.length} parágrafo(s) com fonte e ${bad.length} a conferir. Referem-se ao texto como foi gerado, antes das suas edições.`), ...bad.map(item),
      el('details', {}, el('summary', { textContent: 'Ver parágrafos com fonte' }), ...paragraphs.filter((p) => p.ids.length).map(item)));
  }).catch((err) => box.replaceChildren(hint(err.message)));
  return box;
}

const kindOf = (x) => (x.url ? 'Link' : x.mime === 'application/pdf' ? 'PDF' : 'Texto');
function sourceAdder(save, remove) {
  const file = el('input', { type: 'file', accept: 'application/pdf' });
  const f = form([['url', 'Link de uma página ou PDF', 'url', '', { ph: 'https://…' }], ['text', 'Ou cole um texto', 'area', '']], 'Adicionar fonte', async ({ url, text }) => {
    const pdf = file.files[0];
    if ([url, text.trim(), pdf].filter(Boolean).length !== 1) return warn('Preencha apenas uma opção: link, texto ou PDF.');
    if (pdf && pdf.size > 8 * 1024 * 1024) return warn('O PDF passa de 8 MB.');
    const created = await save(url ? { url } : pdf ? { title: pdf.name.slice(0, 150) } : { text });
    if (pdf && !(await upload(`/api/admin/sources/${created.id}/data`, 'application/pdf', pdf)).ok) { await api(`/sources/${created.id}`, 'DELETE'); return say('O PDF não foi aceito.', 'error'); }
    f.reset();
    await remove();
    say('Fonte adicionada.');
  }, 'Lendo a fonte…');
  f.lastChild.before(wrap('Ou envie um PDF (até 8 MB)', file));
  return f;
}

function general() {
  const names = lookup('discipline');
  const select = el('select', {}, ...names.map(([value, textContent]) => el('option', { value, textContent })));
  select.setAttribute('aria-label', 'Disciplina');
  const items = el('div');
  const load = async () => {
    if (!select.value) return items.replaceChildren(hint('Escolha a disciplina.'));
    const { sources: found } = await api(`/discipline-sources?discipline=${encodeURIComponent(select.value)}`);
    items.replaceChildren(list('Fontes gerais', found.map((x) => [x.title, el('a', { href: `/api/admin/sources/${x.id}`, target: '_blank', textContent: 'Conferir conteúdo' }),
      confirmed('Remover', 'Remover esta fonte de todas as aulas da disciplina?', async () => { await api(`/sources/${x.id}`, 'DELETE'); await load(); }, 'Removendo…')]), 'Nenhuma fonte ainda.'));
  };
  select.onchange = () => load().catch((err) => say(err.message, 'error'));
  load().catch(() => {});
  const add = sourceAdder((body) => { if (!select.value) throw new Error('Escolha a disciplina.'); return api('/discipline-sources', 'POST', { discipline: select.value, ...body }); }, load);
  return el('details', { className: 'card step' }, el('summary', { textContent: '1. Fontes gerais da disciplina' }),
    hint('Servem de base para todas as aulas da disciplina, em qualquer concurso.'), wrap('Disciplina', select), items, add);
}

function sources(id, t) {
  const file = el('input', { type: 'file', accept: 'application/pdf' });
  const add = form([['url', 'Link de uma página ou PDF', 'url', '', { ph: 'https://www.planalto.gov.br/…', help: 'Use páginas públicas com endereço https.' }], ['text', 'Ou cole um texto', 'area', '', { ph: 'Cole aqui o trecho da lei, apostila ou anotação (sem e-mails ou CPF)' }]], 'Adicionar fonte', async ({ url, text }) => {
    const pdf = file.files[0];
    if ([url, text.trim(), pdf].filter(Boolean).length !== 1) return warn('Preencha apenas uma opção: link, texto ou PDF.');
    if (pdf && pdf.size > 8 * 1024 * 1024) return warn('O PDF passa de 8 MB.');
    const created = await api(`/topics/${id}/sources`, 'POST', url ? { url } : pdf ? { title: pdf.name.slice(0, 150) } : { text });
    if (pdf && !(await upload(`/api/admin/sources/${created.id}/data`, 'application/pdf', pdf)).ok) { await api(`/sources/${created.id}`, 'DELETE'); return say('O PDF não foi aceito.', 'error'); }
    await reload(id); say('Fonte adicionada. Use "Conferir conteúdo" para ver o que a IA vai ler.');
  }, 'Lendo a fonte…');
  add.lastChild.before(wrap('Ou envie um PDF (até 8 MB)', file));
  return [list('Fontes específicas desta aula (opcionais)', t.sources.map((x) => [`${kindOf(x)}: ${x.title}`, el('a', { href: `/api/admin/sources/${x.id}`, target: '_blank', textContent: 'Conferir conteúdo' }),
    confirmed('Remover', 'Remover esta fonte?', async () => { await api(`/sources/${x.id}`, 'DELETE'); await reload(id); say('Fonte removida.'); }, 'Removendo…')]), 'Nenhuma fonte ainda.'), finder(id, t), add];
}

// instrução única de estilo, junto do cadastro de disciplinas
function lessonStyleCard() {
  const area = el('textarea', { rows: 12, maxLength: 8000, ariaLabel: 'Estilo das aulas', disabled: true });
  const syntax = el('pre', { style: 'white-space:pre-wrap' });
  const load = async () => { const saved = await api('/lesson-style'); area.value = saved.style; syntax.textContent = saved.syntax; area.disabled = false; };
  load().catch(() => say('Não foi possível carregar o estilo das aulas.', 'error'));
  return el('details', { className: 'card' }, el('summary', { textContent: 'Estilo das aulas (vale para todas as disciplinas)' }),
    hint('Escreva como as aulas devem ser. Vale para as próximas gerações; as aulas já geradas não mudam.'), area,
    el('div', { className: 'steps-nav' },
      button('Salvar estilo', async () => { if (area.disabled) return; await api('/lesson-style', 'PUT', { style: area.value }); say('Estilo das aulas salvo.'); }, '', 'Salvando…'),
      confirmed('Restaurar padrão', 'Voltar ao estilo padrão?', async () => { await api('/lesson-style', 'PUT', { style: '' }); await load(); say('Estilo padrão restaurado.'); })),
    el('details', {}, el('summary', { textContent: 'Estrutura e blocos fixos (o sistema precisa deles)' }), syntax));
}

function generator(id, t) {
  const run = form([['instructions', 'Observações sobre o conteúdo desta aula (opcional)', 'area', t.instructions, { ph: 'Ex.: dê atenção especial às exceções.' }], ['replace', 'Substituir o texto e as questões que já existem', 'checkbox', false, { help: 'Obrigatório marcar quando a aula já tem conteúdo. O que existe será apagado.' }]], 'Gerar texto e questões', async (d) => {
    if (!d.replace && (t.content_md || t.questions.length)) return warn('A aula já tem conteúdo. Marque a opção de substituir para continuar.');
    const job = await api('/jobs', 'POST', { topicId: id, instructions: d.instructions.trim() || undefined });
    if (!job.queued) return warn('Essa geração já está na aba "Gerações por IA".');
    await generate(job.id);
  }, 'Enviando…');
  const prompt = run.querySelector('textarea');
  prompt.rows = 10;
  // fica ao lado do botão de gerar
  run.querySelector('button:last-of-type').after(' ', button('✨ Criar aula automaticamente', async () => {
    if (!run.querySelector('[type=checkbox]').checked && (t.content_md || t.questions.length)) return warn('A aula já tem conteúdo. Marque a opção de substituir para continuar.');
    await background(`/topics/${id}/auto`, { instructions: prompt.value }, async () => { data = await api('/overview'); });
  }, 'ghost', 'Enviando…'));
  return [run,
    el('div', { className: 'steps-nav' }, button('Usar como modelo desta disciplina', async () => { await api('/prompts', 'PUT', { discipline: t.discipline, instructions: prompt.value, color: t.color ?? '#007a52' }); say('Modelo da disciplina salvo.'); }),
      nav('Voltar ao texto original', () => { prompt.value = t.instructions; }), nav('Apagar observações', () => { prompt.value = ''; })),
    el('details', { className: 'card' }, el('summary', { textContent: 'Estilo e regras que vão junto na geração' }), el('pre', { textContent: t.format }))];
}

const pairs = (t) => t.split('\n').filter((l) => l.trim()).map((l) => { const [label, ...v] = l.split(':'); return { label: label.trim(), value: v.join(':').trim() }; });
const unpairs = (x = []) => x.map((p) => `${p.label}: ${p.value}`).join('\n');
const syllabus = (t) => t.split(/^## /m).filter((b) => b.trim()).map((b) => { const [discipline, ...topics] = b.split('\n'); return { discipline: discipline.trim(), topics: topics.map((l) => l.replace(/^- /, '').trim()).filter(Boolean) }; });
const unsyllabus = (x = []) => x.map((d) => `## ${d.discipline}\n${d.topics.map((t) => `- ${t}`).join('\n')}`).join('\n\n');

// prompt editável: salvar, ver e voltar ao padrão
async function promptCard(url, title) {
  const saved = await api(url);
  const area = el('textarea', { rows: 8, maxLength: 10000, value: saved.instructions });
  area.setAttribute('aria-label', title);
  return el('section', { className: 'card' }, el('h2', { textContent: title }), hint('Edite e salve para personalizar. Excluir volta ao padrão.'), area,
    button('Salvar prompt', async () => { await api(url, 'PUT', { instructions: area.value }); say('Prompt salvo.'); }, '', 'Salvando…'),
    confirmed('Excluir prompt', 'Voltar ao prompt padrão?', async () => { await api(url, 'DELETE'); area.value = (await api(url)).instructions; say('Prompt padrão restaurado.'); }));
}

async function pageEditor(id, auto = false) {
  const run = async () => {
    const screen = main.firstElementChild;
    let typed = false;
    main.addEventListener('input', () => { typed = true; }, { once: true });
    await background(`/exams/${id}/page/generate`, {}, async (task) => {
      // só recarrega se você continua nesta tela e não digitou nada
      if (task.status === 'done' && screen.isConnected && !typed) await pageEditor(id);
    });
  };
  const { content, published } = await api(`/exams/${id}/page`);
  const c = content ?? { intro: '', info: [], dates: [], stages: [], roles: [] };
  const roles = data.roles.filter((r) => r.exam_id === id);
  const fields = [{ section: 'Cargos do edital' },
    ['all_roles', 'Todos os cargos', 'area', (c.all_roles ?? []).map((r) => [r.title, r.vacancies, r.reserve, r.salary, r.education, r.workload].join(' | ')).join('\n'), { help: 'Um por linha: Cargo | Vagas | Cadastro reserva | Salário | Escolaridade | Carga horária' }],
    { section: 'Informações gerais' },
    ['intro', 'Texto de apresentação', 'area', c.intro, { ph: 'Resumo do concurso em 2 ou 3 frases' }],
    ['info', 'Destaques', 'area', unpairs(c.info), { ph: 'Vagas: 120\nInscrição: R$ 80,00', help: 'Um por linha, no formato "Nome: valor". Viram os quadros no topo da página.' }],
    ['dates', 'Cronograma', 'area', unpairs(c.dates), { ph: 'Inscrições: 05/01 a 05/02\nProva: 22/03', help: 'Um por linha, no formato "Evento: data".' }],
    ['stages', 'Etapas do concurso', 'area', c.stages.join('\n'), { ph: 'Prova objetiva\nProva de títulos', help: 'Uma etapa por linha.' }],
    { section: 'Inscrição e prova' },
    ['reg_period', 'Período de inscrição', 'text', c.registration?.period, { ph: '05/01/2027 a 05/02/2027' }],
    ['reg_site', 'Site de inscrição', 'text', c.registration?.site, { ph: 'https://…' }],
    ['reg_how', 'Como se inscrever', 'area', c.registration?.how],
    ['reg_exemption', 'Isenção da taxa', 'area', c.registration?.exemption],
    ['exam_date', 'Data da prova', 'text', c.exam?.date, { ph: '22/03/2027' }], ['exam_time', 'Horário', 'text', c.exam?.time, { ph: '8h às 12h' }],
    ['exam_duration', 'Duração', 'text', c.exam?.duration, { ph: '4 horas' }], ['exam_place', 'Local', 'text', c.exam?.place],
    ['validity', 'Validade do concurso', 'text', c.validity, { ph: '2 anos, prorrogáveis por igual período' }]];
  for (const r of roles) {
    const x = c.roles.find((y) => String(y.role_id) === String(r.id)) ?? {};
    fields.push({ section: `Cargo: ${r.title}` },
      ...[['vacancies', 'Vagas', 'Ex.: 10'], ['reserve', 'Cadastro reserva', 'Ex.: 20'], ['salary', 'Salário', 'Ex.: R$ 2.500,00'], ['workload', 'Carga horária', 'Ex.: 40 horas semanais'], ['requirements', 'Requisitos', 'Ex.: Ensino médio completo'], ['fee', 'Taxa de inscrição', 'Ex.: R$ 80,00'], ['regime', 'Regime', 'Ex.: Estatutário']].map(([k, label, ph]) => [`${k}_${r.id}`, label, 'text', x[k], { ph }]),
      [`duties_${r.id}`, 'Atribuições', 'area', (x.duties ?? []).join('\n'), { help: 'Uma por linha.' }],
      [`tests_${r.id}`, 'Quadro de provas', 'area', (x.tests ?? []).map((t) => [t.discipline, t.questions, t.weight, t.points].join(' | ')).join('\n'), { ph: 'Língua Portuguesa | 10 | 2 | 20', help: 'Uma disciplina por linha: nome | questões | peso | pontos.' }],
      [`syllabus_${r.id}`, 'Conteúdo programático', 'area', unsyllabus(x.syllabus), { ph: '## Língua Portuguesa\n- Interpretação de texto\n- Crase', help: 'Use "## " antes de cada disciplina e "- " antes de cada assunto.' }]);
  }
  fields.push({ section: 'Publicação' }, ['published', 'Publicar esta página (conferi com o edital)', 'checkbox', published]);
  const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const table = (t) => lines(t).map((l) => { const [discipline, questions = '', weight = '', points = ''] = l.split('|').map((v) => v.trim()); return { discipline, questions, weight, points }; });
  const read = (d) => ({ all_roles: lines(d.all_roles).map((l) => { const [title, vacancies = '', reserve = '', salary = '', education = '', workload = ''] = l.split('|').map((v) => v.trim()); return { title, vacancies, reserve, salary, education, workload }; }), registration: { period: d.reg_period, site: d.reg_site, how: d.reg_how, exemption: d.reg_exemption },
    exam: { date: d.exam_date, time: d.exam_time, place: d.exam_place, duration: d.exam_duration },
    alerts: c.alerts ?? [], rules: c.rules ?? [], approval: c.approval ?? [], tiebreak: c.tiebreak ?? [], validity: d.validity, intro: d.intro, info: pairs(d.info), dates: pairs(d.dates), stages: d.stages.split('\n').filter((l) => l.trim()),
    roles: roles.map((r) => ({ role_id: Number(r.id), vacancies: d[`vacancies_${r.id}`], salary: d[`salary_${r.id}`], workload: d[`workload_${r.id}`], requirements: d[`requirements_${r.id}`],
      reserve: d[`reserve_${r.id}`], fee: d[`fee_${r.id}`], regime: d[`regime_${r.id}`], duties: lines(d[`duties_${r.id}`]), tests: table(d[`tests_${r.id}`]), syllabus: syllabus(d[`syllabus_${r.id}`]) })) });
  const f = form(fields, 'Salvar página', async (d) => { await api(`/exams/${id}/page`, 'PUT', { content: read(d), published: d.published }); await pageEditor(id); say('Página salva.'); });
  const preview = el('div');
  main.replaceChildren(nav('‹ Voltar aos concursos', () => show()), el('h1', { textContent: `Página do concurso: ${data.exams.find((x) => x.id === id)?.title ?? ''}` }),
    hint(roles.length ? 'Gerar de novo com IA substitui o que foi editado.' : 'Cadastre os cargos e gere de novo para incluir os detalhes de cada um.'),
    el('div', { className: 'steps-nav' }, content ? confirmed('Gerar de novo com IA', 'Substituir a página atual por um novo rascunho?', run, 'Gerando…') : button('Gerar rascunho com IA', run, '', 'Gerando…'),
      ...(content ? [nav('Pré-visualizar', () => {
        const page = read(Object.fromEntries(new FormData(f)));
        preview.innerHTML = overview(page) + roles.map((r) => `<h2>${r.title.replace(/[<>&]/g, '')}</h2>${roleInfo(page, r.id)}`).join('');
        preview.scrollIntoView();
      }), confirmed('Excluir página', 'Excluir a página deste concurso?', async () => { await api(`/exams/${id}/page`, 'DELETE'); await home(); say('Página excluída.'); })] : [])),
    f, preview);
  main.append(await promptCard(`/exams/${id}/prompt`, 'Prompt da página do concurso'));
  scrollTo(0, 0);
  if (auto) await run();
}

async function landingEditor(id, auto = false) {
  const run = async () => {
    const screen = main.firstElementChild;
    let typed = false;
    main.addEventListener('input', () => { typed = true; }, { once: true });
    await background(`/roles/${id}/page/generate`, {}, async (task) => {
      // só recarrega se você continua nesta tela e não digitou nada
      if (task.status === 'done' && screen.isConnected && !typed) await landingEditor(id);
    });
  };
  const role = await api(`/roles/${id}/page`);
  const c = role.content ?? { headline: '', subheadline: '', benefits: [], faq: [] };
  const f = form([['headline', 'Título principal', 'text', c.headline, { ph: 'Ex.: Passe no concurso de Sobral' }], ['subheadline', 'Frase de apoio', 'area', c.subheadline, { ph: 'Uma frase que explica o que o curso oferece' }],
    ['benefits', 'O que o aluno recebe', 'area', c.benefits.join('\n'), { ph: 'Aulas organizadas por disciplina\nQuestões comentadas', help: 'Um benefício por linha.' }],
    ['faq', 'Perguntas frequentes', 'area', c.faq.map((x) => `${x.q} | ${x.a}`).join('\n'), { ph: 'Como recebo o acesso? | Por e-mail, logo após o pagamento.', help: 'Uma por linha: a pergunta, o símbolo | e a resposta.' }],
    ['published', 'Publicar esta página (revisei o texto)', 'checkbox', role.published]], 'Salvar página de vendas', async (d) => {
    const faq = d.faq.split('\n').filter((l) => l.includes('|')).map((l) => { const [q, ...a] = l.split('|'); return { q: q.trim(), a: a.join('|').trim() }; });
    await api(`/roles/${id}/page`, 'PUT', { published: d.published, content: { headline: d.headline, subheadline: d.subheadline, benefits: d.benefits.split('\n').filter((l) => l.trim()), faq } });
    await landingEditor(id); say('Página de vendas salva.');
  });
  const link = `${location.origin}/oferta/${id}`;
  main.replaceChildren(nav('‹ Voltar aos cargos', () => show()), el('h1', { textContent: `Página de vendas: ${role.title}` }), hint(`Endereço para usar em anúncios: ${link} (o concurso também precisa estar no site)`),
    el('div', { className: 'steps-nav' }, role.content ? confirmed('Gerar de novo com IA', 'Substituir o texto atual por um novo rascunho?', run, 'Gerando…') : button('Gerar rascunho com IA', run, '', 'Gerando…'),
      ...(role.content ? [el('a', { className: 'btn', href: `/oferta/${id}?previa=1`, target: '_blank', textContent: 'Ver prévia salva' }),
        button('Copiar endereço da página', async () => { await navigator.clipboard.writeText(link); say('Endereço copiado.'); }),
        confirmed('Excluir página', 'Excluir esta página de vendas?', async () => { await api(`/roles/${id}/page`, 'DELETE'); await home(); say('Página de vendas excluída.'); })] : [])), f);
  main.append(await promptCard(`/roles/${id}/prompt`, 'Prompt da página de vendas'));
  scrollTo(0, 0);
  if (auto) await run();
}

async function home() {
  data = await api('/overview');
  startTasks({ control: (path, action) => api(path, 'POST', { action }), load: () => api('/ai-tasks'), dismiss: (id) => api(id ? `/ai-tasks/${id}` : '/ai-tasks', 'DELETE'), notify: (t, level) => toast(t, level, { sticky: true }), explain: (m) => ERRORS[m] ?? m });
  show();
}

function login() {
  out.hidden = true;
  const enter = form([['email', 'E-mail do administrador', 'email', '', { ph: 'voce@email.com' }], ['password', 'Senha', 'password', '', { ph: 'Sua senha' }]], 'Entrar no painel',
    async (d) => { await request('/auth/login', 'POST', d); await start(); }, 'Entrando…');
  required(enter, 'email', 'password');
  const link = button('Primeiro acesso ou esqueci a senha: enviar link', async () => {
    const email = enter.querySelector('[name=email]').value;
    if (!email) return warn('Digite o seu e-mail no campo acima.');
    await request('/auth/request-link', 'POST', { email });
    say('Se o e-mail estiver correto, o link chegará em instantes.');
  }, 'ghost', 'Enviando…');
  main.replaceChildren(el('section', { className: 'hero' }, el('h1', { textContent: 'Área administrativa' }), el('p', { textContent: 'Acesso restrito à equipe do Curso Certo.' })), enter, link);
}

async function start() {
  const me = await request('/auth/me');
  if (!me.authenticated) return login();
  out.hidden = false;
  if (!me.is_admin) {
    main.replaceChildren(el('div', { className: 'card' }, el('h1', { textContent: 'Acesso restrito à equipe' }),
      el('p', { textContent: `A conta ${me.email} não tem permissão para abrir o painel. Seus cursos continuam disponíveis na área do aluno. Se você é da equipe, saia e entre com a conta de administrador.` }), el('a', { className: 'btn', href: '/#/inicio', textContent: 'Ir para meus cursos' })));
    return;
  }
  main.replaceChildren(el('p', { className: 'wait', textContent: 'Carregando o painel…' }));
  await home();
}
out.onclick = () => busy(out, 'Saindo…', async () => { await request('/auth/logout', 'POST', {}); login(); });
start().catch((err) => { if (!err.shown) say(err.message, 'error'); });

// atualiza a tela conforme as fases terminam, sem apagar o que está sendo digitado
let redraw, dirty = false, refreshing = false;
document.querySelector('main').addEventListener('input', () => { dirty = true; });
addEventListener('cc-progress', async () => {
  if (!redraw || refreshing) return;
  if (dirty || document.querySelector('.ed, dialog[open]')) { say('Há novidades da IA. Salve o que está fazendo para atualizar a tela.'); return; }
  refreshing = true;
  try {
    const y = scrollY;
    data = await api('/overview');
    if (!dirty) { await redraw(); requestAnimationFrame(() => scrollTo(0, y)); }
  } finally { refreshing = false; }
});
