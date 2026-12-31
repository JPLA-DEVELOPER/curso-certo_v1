import { overview, roleInfo } from '/page.js';
import { md } from '/md.js';
import { toast, track, busy, ask, tipEl, date } from '/ui.js';
const main = document.querySelector('main');
const out = document.querySelector('#out');
const say = (t, type = 'ok') => toast(t, type);
import { startTasks, watch } from './tasks.js';
const warn = (t) => { toast(t, 'warn'); };
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key.startsWith('data-')) e.setAttribute(key, value);
    else e[key] = value;
  }
  e.append(...kids);
  return e;
};
const ERRORS = { coverage_missing: 'As fontes gerais não cobrem esta aula. Adicione fontes específicas. Os itens em falta estão em Aulas, na geração em lote.', ai_quota: 'O limite de pedidos deste modelo foi atingido (por minuto ou por dia). Aguarde alguns minutos; se continuar, tente amanhã. Na busca de fontes, o modelo vem da variável SEARCH_MODEL.', no_citations: 'Esta aula não tem fontes citadas. Adicione as referências manualmente.', references_failed: 'Não foi possível sugerir as referências.', not_approved: 'Revise e salve a aula antes de gerar os flashcards.', cards_failed: 'Não foi possível gerar os flashcards. Tente de novo.', review_key: 'Falta a variável GEMINI_API_KEY no servidor.', review_failed: 'A revisão falhou. Confira se a aula tem texto e tente de novo.', search_failed: 'Não foi possível concluir a busca. Confira o modelo de busca (SEARCH_MODEL) e tente de novo.', ai_busy: 'A IA está sobrecarregada agora. Aguarde alguns minutos e tente de novo, ou escolha outro modelo.', not_found: 'Item não encontrado ou não pode ser excluído nesta situação.', no_notice: 'Anexe o PDF do edital ao concurso primeiro.', locked: 'Acesso negado.', forbidden: 'Esta conta não tem permissão de administrador.', page_failed: 'A IA não conseguiu gerar a página. Tente de novo ou preencha à mão.', has_sales: 'Não dá para excluir: há vendas ou pedidos ligados. Despublique em vez de excluir.', invalid_source: 'Não consegui ler esse link. Use um endereço https público, ou envie o PDF ou cole o texto.', no_sources: 'Adicione pelo menos uma fonte antes de gerar.', sources_too_big: 'Os PDFs somam mais de 14 MB. Remova algum.', gemini_missing: 'Crie a variável GEMINI_API_KEY no Render.', gemini_config: 'O Gemini recusou a chamada. Confira a chave e o modelo.', invalid_youtube: 'Link do YouTube não reconhecido.', storage_missing: 'Sem o R2 configurado, o limite é 8 MB. Para vídeos, use um link do YouTube.', invalid_credentials: 'E-mail ou senha incorretos.', rate_limited: 'Muitas tentativas. Aguarde alguns minutos.', not_allowed: 'Ação não permitida. Para publicar, a aula precisa ter pelo menos uma questão; para excluir uma questão, a aula precisa estar despublicada.', invalid_pdf: 'O arquivo não é um PDF válido.', unpublish_first: 'Despublique a aula antes de gerar de novo ou reparar o layout.', layout_quality: 'A aula tem falhas graves de layout. Abra a qualidade do layout, repare ou corrija antes de publicar.', layout_repair_failed: 'O reparo não melhorou o layout e nada foi salvo. Confira os apontamentos e tente corrigir manualmente.' };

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
    if (item.node) { group.append(item.node); continue; }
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
let examFilter = '', lessonSearch = '', lessonDiscipline = '', lessonRole = '', lessonStatus = '', lessonSection = 'producao', currentReviewId = null;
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
const views = {
  'Visão geral'() {
    const drafts = data.topics.filter((t) => !t.published && t.has_content).length;
    const failed = data.jobs.filter((j) => j.status === 'failed').length;
    const pendingOrders = data.orders.filter((o) => o.status === 'pending').length;
    const unpublished = data.exams.filter((e) => !e.published).length;
    const tasks = [
      [data.pending_refunds ?? 0, 'reembolso(s) aguardando confirmação', 'Reembolsos', 'Conferir reembolsos'],
      [drafts, 'aula(s) em rascunho aguardando revisão', 'Aulas', 'Revisar aulas'],
      [failed, 'geração(ões) por IA com falha', 'Gerações por IA', 'Ver falhas'],
      [pendingOrders, 'pedido(s) aguardando pagamento', 'Vendas', 'Ver vendas'],
      [unpublished, 'concurso(s) ainda fora do site', 'Concursos', 'Ver concursos'],
    ].filter(([count]) => count > 0);
    const queue = el('section', { className: 'card action-queue' }, el('h2', { textContent: 'Precisa de você' }),
      ...(tasks.length ? tasks.map(([count, label, target, action]) => el('div', { className: 'row' },
        el('span', { className: 'grow' }, el('b', { textContent: String(count) }), ` ${label}`),
        nav(action, () => { tab = target; show(); }, '')))
        : [hint('Nenhuma pendência importante agora. Bom trabalho!')]));
    const box = el('div', {}, el('p', { className: 'wait', textContent: 'Carregando os números…' }));
    api('/dashboard').then(({ totals: t, sales, top }) => box.replaceChildren(el('div', { className: 'grid facts' },
      ...[['Receita total', brl(t.revenue)], ['Vendas pagas', t.paid], ['Pix aguardando pagamento', t.pending], ['Alunos e usuários', t.users], ['Concursos no site', t.exams], ['Aulas publicadas', t.lessons], ['Aulas em rascunho', t.drafts], ['Gerações por IA com falha', t.failed]]
        .map(([label, value]) => el('div', { className: 'card' }, el('small', { textContent: label }), el('br'), el('b', { textContent: value })))), bars('Receita dos últimos 30 dias', sales), bars('Cargos mais vendidos', top)))
      .catch((err) => box.replaceChildren(hint(err.message)));
    return [el('h1', { textContent: 'Visão geral' }), queue, box];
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
        remove(`/exams/${x.id}`, `Excluir "${x.title}"? Os cargos e as aulas deste concurso também serão apagados.`)]))];
  },
  'Cargos e preços'(r = {}) {
    const f = form([['examId', 'Concurso', examOptions(), r.exam_id ?? data.exams[0]?.id], ['title', 'Cargo', lookup('role', r.title), r.title, { help: 'Para incluir um cargo que não está na lista, use a aba "Opções das listas".' }], ['slug', '', 'hidden', r.slug],
      ['price', 'Preço do curso (R$)', 'text', r.price_cents ? (r.price_cents / 100).toFixed(2).replace('.', ',') : '', { ph: 'Ex.: 49,90', extra: { inputMode: 'decimal' } }],
      ['until', 'Alunos têm acesso até (opcional)', 'date', day(r.valid_until), { help: 'Depois desta data o curso deixa de abrir para quem comprou. Em branco, o acesso não vence.' }]],
    r.id ? 'Salvar cargo' : 'Cadastrar cargo', async ({ price, until, ...d }) => {
      const cents = Math.round(Number(price.replace(/\./g, '').replace(',', '.')) * 100);
      if (!(cents > 0)) return warn('Informe o preço, por exemplo 49,90.');
      const { id } = await api('/roles', 'POST', { ...d, slug: d.slug || slugify(d.title, data.roles), price_cents: cents, valid_until: until ? `${until}T23:59:59-03:00` : null });
      await home(); say('Cargo salvo.');
      if (!(await api(`/roles/${id}/page`)).content) await landingEditor(id, true);
    });
    required(f, 'examId', 'title', 'price');
    return [editing(r, r.id ? r.title : 'Novo cargo'), f, ...cancel(r),
      list('Cargos cadastrados', data.roles.map((x) => [`${x.title} · ${examName(x.exam_id)} · ${brl(x.price_cents)}`, button('Editar', () => show(x)), button('Página de vendas', () => landingEditor(x.id), 'ghost', 'Abrindo…'), remove(`/roles/${x.id}`, `Excluir o cargo "${x.title}"? As aulas exclusivas dele também serão apagadas.`)]))];
  },
  Aulas(t = {}) {
    if (!data.exams.length) return [el('p', { className: 'card', textContent: 'Cadastre um concurso antes de criar aulas.' })];
    const examId = t.exam_id ?? (Number(examFilter) || data.exams[0].id);
    const f = form([['id', '', 'hidden', t.id], ['slug', '', 'hidden', t.slug],
      { section: '1. Onde a aula vai aparecer' },
      ['examId', 'Concurso', examOptions(), examId], ['roleId', 'Cargo', [['', 'Todos os cargos do concurso']], '', { help: 'Escolha "Todos os cargos" para matérias comuns, como Português. Escolha um cargo para conteúdo exclusivo dele.' }],
      ['discipline', 'Disciplina', lookup('discipline', t.discipline), t.discipline, { help: 'Para incluir uma disciplina nova, use a aba "Opções das listas".' }],
      { section: '2. Sobre a aula' },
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
    const count = el('p', { className: 'muted', role: 'status' });
    const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const draw = () => {
      const term = plain(lessonSearch.trim());
      const shown = data.topics.filter((x) => (!examFilter || String(x.exam_id) === String(examFilter))
        && (!lessonDiscipline || x.discipline === lessonDiscipline)
        && (!lessonRole || (lessonRole === 'common' ? !x.role_id : String(x.role_id) === String(lessonRole)))
        && (!lessonStatus || (lessonStatus === 'published' ? x.published : lessonStatus === 'review' ? !x.published && x.has_content : lessonStatus === 'empty' ? !x.published && !x.has_content : x.is_free_sample))
        && (!term || plain(`${x.title} ${x.discipline} ${examName(x.exam_id)} ${roleName(x.role_id)}`).includes(term)));
      count.textContent = `${shown.length} de ${data.topics.length} aula(s) encontrada(s).`;
      const groups = [...Map.groupBy(shown, (x) => `${x.exam_id}|${x.discipline}`).values()];
      listBox.replaceChildren(...(groups.length ? groups.map((items) => el('section', { className: 'card' },
        el('h3', { textContent: `${items[0].discipline} · ${examName(items[0].exam_id)}` }),
        ...rows(items.map((x) => [el('span', { className: 'grow' }, el('b', { textContent: `${x.published ? `${lessonNo(x)}. ` : ''}${x.title}` }), topicStatus(x),
          el('small', { className: 'muted', textContent: ` ${roleName(x.role_id)}${x.published && x.published_at ? ` · postada em ${date(x.published_at)}` : ''}${x.is_free_sample ? ' · amostra grátis' : ''}` })),
          button('Conteúdo e publicação', () => review(x.id), '', 'Abrindo…'), button('Editar dados', () => { lessonSection = 'nova'; show(x); }),
          remove(`/topics/${x.id}`, `Excluir a aula "${x.title}"? Questões, materiais e o progresso dos alunos nela serão apagados.`)])))) : [el('p', { className: 'card muted', textContent: 'Nenhuma aula encontrada com esses filtros.' })]));
    };
    const select = (label, values, value, onChange) => {
      const input = el('select', {}, ...values.map(([v, textContent]) => el('option', { value: v, textContent })));
      input.value = String(value);
      input.onchange = () => { onChange(input.value); draw(); };
      return wrap(label, input);
    };
    const search = el('input', { type: 'search', value: lessonSearch, placeholder: 'Título, disciplina ou cargo' });
    search.oninput = () => { lessonSearch = search.value; draw(); };
    const disciplines = [...new Set(data.topics.map((x) => x.discipline))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const filters = el('section', { className: 'card filters admin-filters', 'aria-label': 'Filtros das aulas' },
      wrap('Buscar aula', search),
      select('Concurso', [['', 'Todos os concursos'], ...examOptions()], examFilter, (v) => { examFilter = v; }),
      select('Disciplina', [['', 'Todas as disciplinas'], ...disciplines.map((d) => [d, d])], lessonDiscipline, (v) => { lessonDiscipline = v; }),
      select('Cargo', [['', 'Todos os cargos'], ['common', 'Comum a todos os cargos'], ...roleOptions()], lessonRole, (v) => { lessonRole = v; }),
      select('Situação', [['', 'Todas as situações'], ['published', 'Publicadas'], ['review', 'Aguardando revisão'], ['empty', 'Sem conteúdo'], ['free', 'Amostras grátis']], lessonStatus, (v) => { lessonStatus = v; }),
      nav('Limpar filtros', () => { examFilter = lessonSearch = lessonDiscipline = lessonRole = lessonStatus = ''; show(t.id ? t : undefined); }));
    draw();
    if (t.id) return [el('h1', { textContent: 'Editar dados da aula' }), editing(t, t.title), f, ...cancel(t)];
    const drafts = data.topics.filter((x) => !x.published && x.has_content).length;
    const sections = [
      ['producao', 'Produção', 0],
      ['revisao', 'Revisão', drafts],
      ['aulas', 'Aulas', 0],
      ['nova', 'Nova aula', 0],
    ];
    const subnav = el('nav', { className: 'tabs lesson-sections', 'aria-label': 'Áreas de aulas' }, ...sections.map(([id, label, pending]) => {
      const b = nav(label, () => { lessonSection = id; show(); });
      if (pending) b.append(' ', el('span', { className: 'count', textContent: pending, title: `${pending} rascunho(s)` }));
      b.setAttribute('aria-pressed', lessonSection === id);
      if (lessonSection === id) b.setAttribute('aria-current', 'page');
      return b;
    }));
    const content = lessonSection === 'revisao'
      ? [el('h2', { textContent: 'Revisar e aprovar' }), hint('Confira os apontamentos antes de publicar. Aulas sem inconsistências já vêm marcadas.'), approvals(true)]
      : lessonSection === 'aulas'
        ? [el('h2', { textContent: `Aulas cadastradas (${data.topics.length})` }), filters, count, listBox]
        : lessonSection === 'nova'
          ? [el('h2', { textContent: 'Criar uma aula manualmente' }), hint('Use este caminho para uma aula avulsa. Para várias aulas do edital, use Produção.'), f]
          : [hint('Caminho mais rápido: cadastre as fontes da disciplina, gere as aulas em lote pelo edital e depois aprove o que ficou pronto em Revisão.'),
            general(), bulk()];
    return [el('h1', { textContent: 'Aulas' }), subnav, ...content];
  },
  'Opções das listas'(old = {}) {
    const f = form([['kind', 'Em qual lista', Object.entries(KINDS), old.kind ?? 'role'], ['value', 'Nome da opção', 'text', old.value, { ph: 'Ex.: Fisioterapeuta' }]], old.value ? 'Salvar alteração' : 'Adicionar à lista', async (d) => {
      if (old.value && old.value !== d.value) await api('/lookups', 'DELETE', old);
      await save('/lookups', d);
    });
    required(f, 'value');
    return [hint('Estas são as opções que aparecem nos campos de seleção dos cadastros.'), f,
      ...Object.entries(KINDS).map(([kind, title]) => list(title, data.lookups.filter((l) => l.kind === kind).map((l) => [l.value, button('Editar', () => show(l)),
        confirmed('Remover', `Remover "${l.value}" da lista?`, () => save('/lookups', l, 'DELETE'), 'Removendo…')])))];
  },
  'Modelos de IA'(p = {}) {
    const f = form([['discipline', 'Disciplina', lookup('discipline', p.discipline), p.discipline], ['color', 'Cor de destaque das aulas', 'color', p.color ?? '#007a52'],
      ['instructions', 'Instruções para a IA escrever as aulas', 'area', p.instructions, { ph: 'Ex.: Linguagem simples, um exemplo por regra, um quadro de atenção com os erros mais comuns e 8 questões no estilo da banca.', help: 'Diga o conteúdo, o estilo e os recursos que a aula deve ter.' }]],
      'Salvar modelo', (d) => save('/prompts', d, 'PUT'));
    required(f, 'discipline', 'instructions');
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
        const owned = new Set(String(u.access ?? '').split(',').map((v) => v.trim()).filter(Boolean));
        const ownedNames = [...owned].map((id) => roleName(Number(id)));
        const select = el('select', { ariaLabel: 'Curso (cargo) a liberar ou retirar' }, ...roleOptions().map(([value, textContent]) => el('option', { value, textContent })));
        const access = (active) => async () => {
          const role = roleName(Number(select.value));
          if (active && owned.has(String(select.value))) return warn(`${u.email} já tem acesso a ${role}.`);
          if (!active && !owned.has(String(select.value))) return warn(`${u.email} não tem acesso a ${role}.`);
          const question = active
            ? `Liberar ${role} para ${u.email}, sem pagamento?`
            : `Retirar o acesso de ${u.email} a ${role}? O aluno deixará de abrir esse curso.`;
          if (!(await ask(question, active ? 'Liberar curso' : 'Retirar acesso'))) return;
          await api(`/users/${u.id}/access`, 'POST', { roleId: select.value, active });
          await search(q);
          say(active ? 'Curso liberado para o aluno.' : 'Acesso ao curso retirado.');
        };
        const edit = button('Dados e compras', async () => {
          const orders = await api(`/users/${u.id}/orders`);
          const f = form([['name', 'Nome completo', 'text', u.name, { ph: 'Ex.: Maria da Silva' }], ['phone', 'WhatsApp com DDD', 'text', u.phone, { ph: 'Ex.: (88) 99999-9999' }], ['state', 'Estado', options(UFS, u.state), u.state ?? '']], 'Salvar dados do aluno', async (d) => { await api(`/users/${u.id}`, 'PUT', d); await search(q); say('Dados do aluno salvos.'); });
          result.replaceChildren(nav('‹ Voltar à busca', () => busy(null, '', () => search(q))), el('h2', { textContent: u.email }), f, list('Compras', orders.map((o) => [`${date(o.created_at)} · ${o.role} · ${brl(o.amount_cents)} · ${ORDER[o.status] ?? o.status}`]), 'Nenhuma compra.'));
        }, 'ghost', 'Abrindo…');
        const del = u.role === 'admin' ? [] : [confirmed('Excluir conta', `Excluir a conta de ${u.email}?`, async () => { await api(`/users/${u.id}`, 'DELETE'); await search(q); say('Conta excluída.'); })];
        const identity = el('span', { className: 'grow' }, `${u.name ? `${u.name} · ` : ''}${u.email}${u.phone ? ` · ${u.phone}` : ''}${u.role === 'admin' ? ' (administrador)' : ''}${u.blocked_at ? ' (bloqueado)' : ''}`,
          el('small', { className: 'muted', textContent: ` Acesso atual: ${ownedNames.length ? ownedNames.join(', ') : 'nenhum curso'}` }));
        return [identity, select,
          button('Liberar curso', access(true), '', 'Liberando…'), button('Retirar curso', access(false), 'ghost', 'Retirando…'), edit,
          ...(u.role === 'admin' ? [] : [button(u.blocked_at ? 'Desbloquear login' : 'Bloquear login', async () => {
            const blocked = !u.blocked_at;
            if (!(await ask(blocked ? `Bloquear o login de ${u.email}? As sessões atuais serão encerradas.` : `Desbloquear o login de ${u.email}?`, blocked ? 'Bloquear login' : 'Desbloquear login'))) return;
            await api(`/users/${u.id}/block`, 'POST', { blocked });
            await search(q);
            say(blocked ? 'Login bloqueado.' : 'Login liberado.');
          })]), ...del];
      }), 'Nenhum usuário encontrado.'));
    };
    return [form([['q', 'E-mail do aluno', 'search', '', { ph: 'Digite parte do e-mail ou deixe em branco para ver os mais recentes', help: '"Liberar curso" dá acesso sem pagamento. "Bloquear login" impede a pessoa de entrar no site.' }]], 'Buscar aluno', ({ q }) => search(q), 'Buscando…'), result];
  },
};

function focusHeading(title) {
  document.title = `${title} · Administração · Curso Certo`;
  scrollTo(0, 0);
  const heading = main.querySelector('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}
function pendingCount(name) {
  if (!data) return 0;
  if (name === 'Reembolsos') return data.pending_refunds ?? 0;
  if (name === 'Aulas') return data.topics.filter((t) => !t.published && t.has_content).length;
  if (name === 'Gerações por IA') return data.jobs.filter((j) => j.status === 'failed').length;
  if (name === 'Vendas') return data.orders.filter((o) => o.status === 'pending').length;
  return 0;
}
const NAV_GROUPS = [
  ['Operação', ['Visão geral', 'Reembolsos', 'Vendas', 'Alunos', 'Métricas']],
  ['Conteúdo', ['Concursos', 'Cargos e preços', 'Aulas']],
  ['Inteligência artificial', ['Modelos de IA', 'Gerações por IA']],
  ['Sistema', ['Opções das listas']],
];
const TAB_SLUGS = {
  'Visão geral': 'visao-geral', Métricas: 'metricas', Reembolsos: 'reembolsos', Concursos: 'concursos',
  'Cargos e preços': 'cargos-e-precos', Aulas: 'aulas', 'Opções das listas': 'opcoes-das-listas',
  'Modelos de IA': 'modelos-de-ia', 'Gerações por IA': 'geracoes-por-ia', Vendas: 'vendas', Alunos: 'alunos',
};
const slugTab = (slug) => Object.entries(TAB_SLUGS).find(([, value]) => value === slug)?.[0];
function routeFromHash() {
  const parts = location.hash.replace(/^#\//, '').split('/').filter(Boolean);
  const reviewId = parts[0] === 'aulas' && parts[1] === 'aula' && /^\d+$/.test(parts[2] ?? '') ? Number(parts[2]) : null;
  const editor = parts[0] === 'concursos' && parts[1] === 'pagina' && /^\d+$/.test(parts[2] ?? '')
    ? { kind: 'exam', id: Number(parts[2]) }
    : parts[0] === 'cargos-e-precos' && parts[1] === 'vendas' && /^\d+$/.test(parts[2] ?? '')
      ? { kind: 'landing', id: Number(parts[2]) } : null;
  return { tab: slugTab(parts[0]) ?? 'Visão geral', reviewId, editor };
}
function show(item) {
  currentReviewId = null;
  window.onbeforeunload = null;
  const navigation = el('nav', { className: 'admin-nav', 'aria-label': 'Seções da administração' },
    ...NAV_GROUPS.map(([group, names]) => el('section', { className: 'admin-nav-group' },
      el('h2', { textContent: group }),
      ...names.map((name) => {
        const count = pendingCount(name);
        const b = nav(name, () => { tab = name; show(); });
        if (count) b.append(' ', el('span', { className: 'count', textContent: count, title: `${count} pendência(s)` }));
        if (name === tab) b.setAttribute('aria-current', 'page');
        return b;
      }))));
  const content = el('section', { className: 'admin-content' }, ...views[tab](item));
  main.replaceChildren(el('div', { className: 'admin-layout' }, navigation, content));
  history.replaceState(null, '', `#/${TAB_SLUGS[tab]}`);
  document.title = `${tab} · Administração · Curso Certo`;
  scrollTo(0, 0);
  const heading = content.querySelector('h1, h2');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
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

async function review(id) {
  currentReviewId = Number(id);
  tab = 'Aulas';
  history.replaceState(null, '', `#/aulas/aula/${Number(id)}`);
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
  });
  required(text, 'content_md', 'source_note');
  text.id = 'lesson-text-form';
  text.querySelector('textarea').rows = 14;
  let dirty = false;
  text.addEventListener('input', () => {
    dirty = true;
    window.onbeforeunload = () => 'Há alterações não salvas nesta aula.';
  });
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const previewBox = el('section', { className: 'card lesson preview student-preview', hidden: true });
  const preview = nav('Prévia completa como aluno', () => {
    if (!previewBox.hidden) { previewBox.hidden = true; preview.textContent = 'Prévia completa como aluno'; return; }
    const cards = t.flashcards_json ?? [];
    const refs = t.references_json ?? [];
    previewBox.innerHTML = `<p class="muted">${esc(t.discipline)}${t.is_free_sample ? ' · Amostra grátis' : ''}</p><h2>${esc(t.title)}</h2>
      ${md(text.querySelector('[name=content_md]').value)}
      ${t.files.length ? `<h3>Materiais de apoio</h3><ul>${t.files.map((f) => `<li>${esc(icon(f.mime))}: ${esc(f.title)}</li>`).join('')}</ul>` : ''}
      ${t.questions.length ? `<h3>Questões (${t.questions.length})</h3>${t.questions.map((q) => `<div class="preview-question"><p><b>${q.num}.</b> ${esc(q.statement)}</p>${q.options ? `<ul>${q.options.map((o) => `<li>${esc(o.key)}) ${esc(o.text)}</li>`).join('')}</ul>` : '<p>Certo ou errado</p>'}</div>`).join('')}` : ''}
      ${cards.length ? `<h3>Flashcards (${cards.length})</h3>${cards.map((c) => `<details><summary>${esc(c.front)}</summary><p>${esc(c.back)}</p></details>`).join('')}` : ''}
      ${refs.length ? `<h3>Referências</h3><ul>${refs.map((r) => `<li>${esc([r.author, r.title, r.edition, r.publisher, r.year].filter(Boolean).join('. '))}</li>`).join('')}</ul>` : ''}`;
    if (t.color) previewBox.style.setProperty('--accent', t.color);
    previewBox.hidden = false;
    preview.textContent = 'Fechar prévia';
    previewBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    block('3. Texto e publicação', null, text),
    block('4. Materiais de apoio', 'Vídeos, áudios, PDFs e páginas que o aluno abre dentro da aula.', ...materials(id, t.files)),
    block(`5. Questões (${t.questions.length})`, null, ...questions, el('h3', { textContent: 'Adicionar uma questão' }), newQuestion(id)),
    block('Revisão por outra IA', 'Confere o texto salvo e as questões contra as fontes. Não substitui a sua conferência.', peer(id, t, text)),
  ];
  const reviewIssues = data.reviews?.[t.id];
  const checklistItems = [
    [t.sources.length > 0, t.sources.length ? `${t.sources.length} fonte(s) específica(s)` : 'Fontes específicas (opcional se a disciplina já tem fontes)', 0, true],
    [Boolean(t.content_md?.trim()), 'Texto da aula preenchido', 2],
    [Boolean(t.source_note?.trim()), 'Fonte oficial registrada', 2],
    [t.questions.length > 0, `${t.questions.length} questão(ões) cadastrada(s)`, 4],
    [(t.flashcards_json ?? []).length > 0, `${(t.flashcards_json ?? []).length} flashcard(s) salvo(s)`, 5, true],
    [(t.references_json ?? []).length > 0, `${(t.references_json ?? []).length} referência(s) salva(s)`, 5, true],
    [reviewIssues === 0, reviewIssues === undefined ? 'Revisão por IA ainda não feita' : reviewIssues ? `${reviewIssues} apontamento(s) da revisão por IA` : 'Revisão por IA sem inconsistências', 5, true],
    [true, t.is_free_sample ? 'Amostra grátis liberada' : 'Amostra grátis não liberada', 2, true],
  ];
  const requiredReady = checklistItems.filter(([, , , optional]) => !optional).every(([done]) => done);
  const checklist = el('section', { className: 'card publish-checklist', 'aria-label': 'Checklist de publicação' },
    el('div', { className: 'split' }, el('h2', { textContent: 'Checklist de publicação' }),
      badge(t.published ? 'Publicada' : requiredReady ? 'Pronta para publicar' : 'Faltam itens obrigatórios', t.published || requiredReady ? 'ok' : 'warn')),
    el('ul', {}, ...checklistItems.map(([done, label, blockIndex, optional]) => el('li', { className: done ? 'done' : 'pending' },
      el('span', { textContent: `${done ? '✓' : '○'} ${label}${optional ? ' (opcional)' : ''}` }),
      nav('Abrir', () => { blocks[blockIndex].open = true; blocks[blockIndex].scrollIntoView({ behavior: 'smooth' }); })))));
  const qualityPanel = el('section', { className: 'card layout-quality', 'aria-label': 'Qualidade do layout da aula' },
    el('h2', { textContent: 'Qualidade do layout' }), hint('Conferindo etapas, blocos, cobertura e questões…'));
  api(`/topics/${id}/layout-quality`).then((quality) => {
    if (!qualityPanel.isConnected) return;
    const metrics = quality.metrics;
    qualityPanel.replaceChildren(
      el('div', { className: 'split' }, el('h2', { textContent: `Qualidade do layout: ${quality.score}/100` }),
        badge(quality.ready ? 'Pronta pelo layout' : quality.severe ? `${quality.severe} falha(s) grave(s)` : 'Boa, com avisos', quality.ready ? 'ok' : 'warn')),
      hint(`${quality.version} · ${metrics.words} palavras · leitura de ~${metrics.readingMinutes} min · ${metrics.sections} seção(ões) · ${metrics.blocks} bloco(s) · ${metrics.internalQuestions} pergunta(s) interna(s) · ${metrics.questions} questão(ões)${metrics.citationCoverage === null ? '' : ` · citações em ${metrics.citationCoverage}% dos trechos factuais`}.`),
      ...(quality.issues.length ? [el('ul', { className: 'quality-issues' }, ...quality.issues.slice(0, 12).map((issue) => el('li', {},
        badge(issue.severity, issue.severity === 'grave' ? 'warn' : ''), ` ${issue.message} `, el('small', { className: 'muted', textContent: issue.fix }))))]
        : [hint('Nenhum problema de layout encontrado.')]),
      ...(quality.coverage.length ? [el('h3', { textContent: 'Cobertura: item/objetivo → seção → questão' }),
        el('ul', { className: 'quality-coverage' }, ...quality.coverage.map((row) => el('li', {},
          badge(row.status, row.status === 'coberto' ? 'ok' : 'warn'),
          ` ${row.item} → ${row.section ?? 'sem seção'}${row.question ? ` → questão ${row.question}` : ''}`)))] : []),
      ...(t.published ? [hint('Para reparar automaticamente, despublique a aula primeiro.')]
        : [button('Reparar layout com IA', async () => {
          await background(`/topics/${id}/layout-repair`, {}, async () => { data = await api('/overview'); await reload(id); });
        }, '', 'Enviando…')]),
    );
  }).catch((err) => { if (qualityPanel.isConnected) qualityPanel.replaceChildren(el('h2', { textContent: 'Qualidade do layout' }), hint(err.message)); });
  const shortcuts = el('div', { className: 'steps-nav' }, ...['Fontes', 'Gerar com IA', 'Texto e publicação', 'Materiais', 'Questões', 'Revisão e extras'].map((name, i) => nav(name, () => (blocks[i].open = true) && blocks[i].scrollIntoView({ behavior: 'smooth' }))));
  const back = nav('‹ Voltar para as aulas', async () => {
    if (dirty && !(await ask('Há alterações não salvas no texto da aula. Voltar mesmo assim?', 'Voltar sem salvar'))) return;
    tab = 'Aulas';
    lessonSection = 'aulas';
    show();
  });
  main.replaceChildren(back,
    el('p', { className: 'muted', textContent: `${examName(t.exam_id)} · ${roleName(t.role_id)} · ${t.discipline}` }),
    el('h1', { textContent: t.published ? `Aula ${lessonNo(data.topics.find((x) => x.id === t.id))}: ${t.title}` : `Rascunho: ${t.title}` }),
    el('p', {}, topicStatus({ ...t, has_content: t.content_md }), ...(t.published && t.published_at ? [el('small', { className: 'muted', textContent: ` Postada em ${date(t.published_at)}` })] : [])),
    checklist, qualityPanel, preview, previewBox, shortcuts, ...blocks);
  focusHeading(t.title);
}

// recarrega sem perder o texto ainda não salvo nem a posição na tela
async function reload(id) {
  const keep = ['content_md', 'source_note', 'instructions'].map((n) => [n, main.querySelector(`[name=${n}]`).value]);
  const y = window.scrollY;
  await review(id);
  for (const [n, v] of keep) main.querySelector(`[name=${n}]`).value = v;
  main.querySelector('#lesson-text-form')?.dispatchEvent(new Event('input', { bubbles: true }));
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
  const targets = data.exams.flatMap((e) => [[`${e.id}:`, `${examName(e.id)} · todos os cargos`], ...data.roles.filter((r) => r.exam_id === e.id).map((r) => [`${e.id}:${r.id}`, `${examName(e.id)} · ${r.title}`])]);
  const f = form([['target', 'Concurso e cargo', targets, targets[0]?.[0]], ['discipline', 'Disciplina', lookup('discipline'), ''], ['text', 'Tópicos da disciplina, como estão no edital', 'area', '']], 'Separar em aulas', async (d) => {
    if (!d.discipline || !d.text.trim()) return warn('Escolha a disciplina e cole os tópicos.');
    plan = (await api('/syllabus/split', 'POST', d)).lessons;
    const [examId, roleId] = d.target.split(':');
    preview.replaceChildren(hint(`${plan.length} aulas. Confira com o edital e desmarque o que não quiser.`),
      ...plan.map((l) => { l.box = el('input', { type: 'checkbox', checked: true }); return el('label', {}, l.box, ` ${l.title}: ${l.excerpt}`); }),
      el('label', {}, check, ' Verificar se as fontes cobrem o edital (1 pedido por aula)'),
      el('label', {}, approve, ' Aprovar o plano de cada aula antes da redação'),
      button('Criar e gerar automaticamente', async () => {
        for (const l of plan.filter((x) => x.box.checked && !x.done)) {
          const { id } = await api('/topics', 'POST', { examId, roleId, discipline: d.discipline, title: l.title, slug: slugify(l.title, data.topics), is_free_sample: false, position: '' });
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

function approvals(open = false) {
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
  const box = el('details', { className: 'card step', open }, el('summary', { textContent: 'Aprovar aulas geradas' }), body);
  box.addEventListener('toggle', () => { if (box.open) load().catch((err) => body.replaceChildren(hint(err.message))); });
  if (open) load().catch((err) => body.replaceChildren(hint(err.message)));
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
      const card = el('div', { className: 'card' }, el('b', { textContent: `${i.status ? `${i.status} · ` : ''}Gravidade ${i.severity} · ${i.question ? `questão ${i.question}` : 'texto da aula'}` }),
        ...(i.quote ? [el('p', { textContent: `Trecho: ${i.quote}` })] : []), el('p', { textContent: i.problem }), fix);
      card.append(button('Aplicar correção', async () => {
        if (!i.quote) return warn('É um item ausente: inclua o texto manualmente.');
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

function generator(id, t) {
  const run = form([['instructions', 'Instruções para a IA nesta aula', 'area', t.instructions, { ph: 'Ex.: Linguagem simples, exemplos práticos e 8 questões comentadas.' }], ['replace', 'Substituir o texto e as questões que já existem', 'checkbox', false, { help: 'Obrigatório marcar quando a aula já tem conteúdo. O que existe será apagado.' }]], 'Gerar texto e questões', async (d) => {
    if (!d.replace && (t.content_md || t.questions.length)) return warn('A aula já tem conteúdo. Marque a opção de substituir para continuar.');
    if (!d.instructions.trim()) return warn('As instruções estão vazias. Volte ao texto original ou escreva novas.');
    const job = await api('/jobs', 'POST', { topicId: id, instructions: d.instructions });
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
      nav('Voltar ao texto original', () => { prompt.value = t.instructions; }), nav('Apagar instruções', () => { prompt.value = ''; })),
    el('details', { className: 'card' }, el('summary', { textContent: 'Regras fixas que sempre vão junto (não editáveis)' }), el('pre', { textContent: t.format }))];
}


// ---- editores estruturados: listas com adicionar/remover/reordenar, sem separadores digitados ----
function structuredList({ title, help = '', items = [], columns, addLabel = 'Adicionar item', empty = 'Nenhum item ainda.' }) {
  const rowsBox = el('div', { className: 'structured-rows' });
  const emptyNote = el('p', { className: 'muted structured-empty', textContent: empty });
  const node = el('section', { className: 'structured-editor', 'aria-label': title },
    el('div', { className: 'structured-head' }, el('h3', { textContent: title }), ...(help ? [tipEl(help)] : [])),
    rowsBox, emptyNote);
  const changed = () => {
    emptyNote.hidden = rowsBox.children.length > 0;
    [...rowsBox.children].forEach((row, index) => {
      row.querySelector('[data-move="up"]').disabled = index === 0;
      row.querySelector('[data-move="down"]').disabled = index === rowsBox.children.length - 1;
      row.querySelector('.structured-index').textContent = `${index + 1}.`;
    });
    node.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const addRow = (item = {}, focus = false) => {
    const row = el('div', { className: 'structured-row' });
    const fields = el('div', { className: 'structured-fields' }, ...columns.map((column) => {
      const input = column.type === 'area'
        ? el('textarea', { rows: column.rows ?? 3, value: item[column.key] ?? '', placeholder: column.placeholder ?? '' })
        : el('input', { type: 'text', value: item[column.key] ?? '', placeholder: column.placeholder ?? '' });
      input.dataset.key = column.key;
      if (column.inputMode) input.inputMode = column.inputMode;
      return wrap(column.label, input);
    }));
    const up = nav('↑', () => { row.previousElementSibling?.before(row); changed(); });
    up.dataset.move = 'up';
    up.setAttribute('aria-label', `Mover ${title} para cima`);
    const down = nav('↓', () => { row.nextElementSibling?.after(row); changed(); });
    down.dataset.move = 'down';
    down.setAttribute('aria-label', `Mover ${title} para baixo`);
    const removeRow = nav('Remover', () => { row.remove(); changed(); });
    removeRow.setAttribute('aria-label', `Remover item de ${title}`);
    row.append(el('span', { className: 'structured-index', 'aria-hidden': 'true' }), fields,
      el('div', { className: 'structured-actions' }, up, down, removeRow));
    rowsBox.append(row);
    changed();
    if (focus) row.querySelector('input, textarea')?.focus();
    return row;
  };
  items.forEach((item) => addRow(item));
  const add = nav(addLabel, () => addRow({}, true), '');
  add.classList.add('structured-add');
  node.append(add);
  changed();
  return {
    node,
    read: () => [...rowsBox.children].map((row) => Object.fromEntries(columns.map((column) => [
      column.key,
      row.querySelector(`[data-key="${column.key}"]`).value.trim(),
    ]))).filter((item) => Object.values(item).some(Boolean)),
  };
}
const textList = ({ title, help, items = [], label = 'Item', placeholder = '', addLabel }) => {
  const editor = structuredList({
    title, help, addLabel: addLabel ?? `Adicionar ${label.toLowerCase()}`,
    items: items.map((value) => ({ value })),
    columns: [{ key: 'value', label, placeholder }],
  });
  return { node: editor.node, read: () => editor.read().map((item) => item.value).filter(Boolean) };
};
const pairList = ({ title, help, items = [], labelName, valueName, labelPlaceholder = '', valuePlaceholder = '', addLabel }) => structuredList({
  title, help, items, addLabel,
  columns: [
    { key: 'label', label: labelName, placeholder: labelPlaceholder },
    { key: 'value', label: valueName, placeholder: valuePlaceholder },
  ],
});
function syllabusEditor(items = []) {
  const box = el('div', { className: 'structured-rows' });
  const emptyNote = el('p', { className: 'muted structured-empty', textContent: 'Nenhuma disciplina ainda.' });
  const node = el('section', { className: 'structured-editor', 'aria-label': 'Conteúdo programático' },
    el('div', { className: 'structured-head' }, el('h3', { textContent: 'Conteúdo programático' }),
      tipEl('Uma disciplina por bloco. Dentro dela, adicione cada assunto separadamente.')),
    box, emptyNote);
  const changed = () => {
    emptyNote.hidden = box.children.length > 0;
    [...box.children].forEach((row, index) => {
      row.querySelector('[data-move="up"]').disabled = index === 0;
      row.querySelector('[data-move="down"]').disabled = index === box.children.length - 1;
    });
    node.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const addDiscipline = (item = {}, focus = false) => {
    const title = el('input', { type: 'text', value: item.discipline ?? '', placeholder: 'Ex.: Língua Portuguesa' });
    title.dataset.key = 'discipline';
    const topics = textList({
      title: 'Assuntos', items: item.topics ?? [], label: 'Assunto',
      placeholder: 'Ex.: Interpretação de texto', addLabel: 'Adicionar assunto',
    });
    topics.node.classList.add('structured-nested');
    const row = el('div', { className: 'structured-row syllabus-row' });
    const up = nav('↑', () => { row.previousElementSibling?.before(row); changed(); });
    up.dataset.move = 'up';
    up.setAttribute('aria-label', 'Mover disciplina para cima');
    const down = nav('↓', () => { row.nextElementSibling?.after(row); changed(); });
    down.dataset.move = 'down';
    down.setAttribute('aria-label', 'Mover disciplina para baixo');
    const removeRow = nav('Remover disciplina', () => { row.remove(); changed(); });
    row.append(el('div', { className: 'structured-fields' }, wrap('Disciplina', title), topics.node),
      el('div', { className: 'structured-actions' }, up, down, removeRow));
    row._read = () => ({ discipline: title.value.trim(), topics: topics.read() });
    box.append(row);
    changed();
    if (focus) title.focus();
  };
  items.forEach((item) => addDiscipline(item));
  const add = nav('Adicionar disciplina', () => addDiscipline({}, true), '');
  add.classList.add('structured-add');
  node.append(add);
  changed();
  return {
    node,
    read: () => [...box.children].map((row) => row._read())
      .filter((item) => item.discipline || item.topics.length),
  };
}
function guardUnsaved(formNode, backLabel, backAction) {
  let dirty = false;
  formNode.addEventListener('input', () => {
    dirty = true;
    window.onbeforeunload = () => 'Há alterações não salvas nesta página.';
  });
  return nav(backLabel, async () => {
    if (dirty && !(await ask('Há alterações não salvas. Voltar mesmo assim?', 'Voltar sem salvar'))) return;
    window.onbeforeunload = null;
    backAction();
  });
}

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
  tab = 'Concursos';
  currentReviewId = null;
  history.replaceState(null, '', `#/concursos/pagina/${Number(id)}`);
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

  const allRoles = structuredList({
    title: 'Todos os cargos do edital',
    help: 'Inclua também cargos que você não vende. Cada cargo é um bloco com campos próprios.',
    items: c.all_roles ?? [], addLabel: 'Adicionar cargo',
    columns: [
      { key: 'title', label: 'Cargo', placeholder: 'Ex.: Fiscal de Tributos' },
      { key: 'vacancies', label: 'Vagas', placeholder: 'Ex.: 10' },
      { key: 'reserve', label: 'Cadastro reserva', placeholder: 'Ex.: 20' },
      { key: 'salary', label: 'Salário', placeholder: 'Ex.: R$ 2.500,00' },
      { key: 'education', label: 'Escolaridade', placeholder: 'Ex.: Ensino médio completo' },
      { key: 'workload', label: 'Carga horária', placeholder: 'Ex.: 40 horas semanais' },
    ],
  });
  const info = pairList({
    title: 'Destaques', help: 'Viram os quadros no topo da página.',
    items: c.info ?? [], labelName: 'Nome', valueName: 'Valor',
    labelPlaceholder: 'Ex.: Vagas', valuePlaceholder: 'Ex.: 120', addLabel: 'Adicionar destaque',
  });
  const dates = pairList({
    title: 'Cronograma', help: 'A página marca o que já encerrou, está em andamento e é o próximo prazo.',
    items: c.dates ?? [], labelName: 'Evento', valueName: 'Data ou período',
    labelPlaceholder: 'Ex.: Inscrições', valuePlaceholder: 'Ex.: 05/01/2027 a 05/02/2027', addLabel: 'Adicionar data',
  });
  const stages = textList({
    title: 'Etapas do concurso', items: c.stages ?? [], label: 'Etapa',
    placeholder: 'Ex.: Prova objetiva', addLabel: 'Adicionar etapa',
  });
  const ruleLists = Object.fromEntries([
    ['alerts', 'Pontos de atenção', 'O que mais elimina ou prejudica o candidato.', 'Ponto de atenção'],
    ['rules', 'O que levar e o que não pode', '', 'Regra'],
    ['approval', 'Critérios de aprovação', '', 'Critério'],
    ['tiebreak', 'Critérios de desempate', 'Na ordem do edital.', 'Critério'],
  ].map(([key, title, help, label]) => [key, textList({
    title, help, items: c[key] ?? [], label, addLabel: `Adicionar ${label.toLowerCase()}`,
  })]));
  const roleEditors = new Map(roles.map((r) => {
    const x = c.roles?.find((y) => String(y.role_id) === String(r.id)) ?? {};
    return [r.id, {
      duties: textList({
        title: 'Atribuições', items: x.duties ?? [], label: 'Atribuição', addLabel: 'Adicionar atribuição',
      }),
      tests: structuredList({
        title: 'Quadro de provas', help: 'Uma disciplina por bloco. Questões, peso e pontos alimentam a fatia da nota.',
        items: x.tests ?? [], addLabel: 'Adicionar disciplina',
        columns: [
          { key: 'discipline', label: 'Disciplina', placeholder: 'Ex.: Língua Portuguesa' },
          { key: 'questions', label: 'Questões', placeholder: 'Ex.: 10', inputMode: 'decimal' },
          { key: 'weight', label: 'Peso', placeholder: 'Ex.: 2', inputMode: 'decimal' },
          { key: 'points', label: 'Pontos', placeholder: 'Ex.: 20', inputMode: 'decimal' },
        ],
      }),
      syllabus: syllabusEditor(x.syllabus ?? []),
    }];
  }));

  const fields = [{ section: 'Cargos do edital' }, { node: allRoles.node },
    { section: 'Informações gerais' },
    ['intro', 'Texto de apresentação', 'area', c.intro, { ph: 'Resumo do concurso em 2 ou 3 frases' }],
    { node: info.node }, { node: dates.node }, { node: stages.node },
    { section: 'Inscrição e prova' },
    ['reg_period', 'Período de inscrição', 'text', c.registration?.period, { ph: '05/01/2027 a 05/02/2027' }],
    ['reg_site', 'Site de inscrição', 'text', c.registration?.site, { ph: 'https://…' }],
    ['reg_how', 'Como se inscrever', 'area', c.registration?.how],
    ['reg_exemption', 'Isenção da taxa', 'area', c.registration?.exemption],
    ['exam_date', 'Data da prova', 'text', c.exam?.date, { ph: '22/03/2027' }], ['exam_time', 'Horário', 'text', c.exam?.time, { ph: '8h às 12h' }],
    ['exam_duration', 'Duração', 'text', c.exam?.duration, { ph: '4 horas' }], ['exam_place', 'Local', 'text', c.exam?.place],
    { section: 'Regras' },
    ...Object.values(ruleLists).map((editor) => ({ node: editor.node })),
    ['validity', 'Validade do concurso', 'text', c.validity, { ph: '2 anos, prorrogáveis por igual período' }]];
  for (const r of roles) {
    const x = c.roles?.find((y) => String(y.role_id) === String(r.id)) ?? {};
    const editors = roleEditors.get(r.id);
    fields.push({ section: `Cargo: ${r.title}` },
      ...[['vacancies', 'Vagas', 'Ex.: 10'], ['reserve', 'Cadastro reserva', 'Ex.: 20'], ['salary', 'Salário', 'Ex.: R$ 2.500,00'], ['workload', 'Carga horária', 'Ex.: 40 horas semanais'], ['requirements', 'Requisitos', 'Ex.: Ensino médio completo'], ['fee', 'Taxa de inscrição', 'Ex.: R$ 80,00'], ['regime', 'Regime', 'Ex.: Estatutário']].map(([k, label, ph]) => [`${k}_${r.id}`, label, 'text', x[k], { ph }]),
      { node: editors.duties.node }, { node: editors.tests.node }, { node: editors.syllabus.node });
  }
  fields.push({ section: 'Publicação' }, ['published', 'Publicar esta página (conferi com o edital)', 'checkbox', published]);

  const read = (d) => ({
    all_roles: allRoles.read(),
    registration: { period: d.reg_period, site: d.reg_site, how: d.reg_how, exemption: d.reg_exemption },
    exam: { date: d.exam_date, time: d.exam_time, place: d.exam_place, duration: d.exam_duration },
    alerts: ruleLists.alerts.read(), rules: ruleLists.rules.read(),
    approval: ruleLists.approval.read(), tiebreak: ruleLists.tiebreak.read(),
    validity: d.validity, intro: d.intro, info: info.read(), dates: dates.read(), stages: stages.read(),
    roles: roles.map((r) => ({
      role_id: Number(r.id), vacancies: d[`vacancies_${r.id}`], salary: d[`salary_${r.id}`],
      workload: d[`workload_${r.id}`], requirements: d[`requirements_${r.id}`],
      reserve: d[`reserve_${r.id}`], fee: d[`fee_${r.id}`], regime: d[`regime_${r.id}`],
      duties: roleEditors.get(r.id).duties.read(),
      tests: roleEditors.get(r.id).tests.read(),
      syllabus: roleEditors.get(r.id).syllabus.read(),
    })),
  });
  const f = form(fields, 'Salvar página', async (d) => {
    await api(`/exams/${id}/page`, 'PUT', { content: read(d), published: d.published });
    window.onbeforeunload = null;
    await pageEditor(id);
    say('Página salva.');
  });
  const esc = (value) => String(value ?? '').replace(/[<>&]/g, '');
  const preview = el('section', { className: 'card editor-preview', 'aria-label': 'Prévia da página do concurso' },
    el('h2', { textContent: 'Prévia ao digitar' }), el('div'));
  const previewBody = preview.lastChild;
  const drawPreview = () => {
    const page = read(Object.fromEntries(new FormData(f)));
    previewBody.innerHTML = overview(page) + roles.map((r) => `<h2>${esc(r.title)}</h2>${roleInfo(page, r.id)}`).join('')
      || '<p class="muted">Preencha os campos para ver a prévia.</p>';
  };
  let previewTimer;
  f.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(drawPreview, 250); });
  const back = guardUnsaved(f, '‹ Voltar aos concursos', () => { tab = 'Concursos'; show(); });
  main.replaceChildren(back, el('h1', { textContent: `Página do concurso: ${data.exams.find((x) => x.id === id)?.title ?? ''}` }),
    hint(roles.length ? 'Gerar de novo com IA substitui o que foi editado. A prévia abaixo já mostra as alterações ainda não salvas.' : 'Cadastre os cargos e gere de novo para incluir os detalhes de cada um.'),
    el('div', { className: 'steps-nav' }, content ? confirmed('Gerar de novo com IA', 'Substituir a página atual por um novo rascunho?', run, 'Gerando…') : button('Gerar rascunho com IA', run, '', 'Gerando…'),
      ...(content ? [nav('Atualizar prévia', drawPreview),
        confirmed('Excluir página', 'Excluir a página deste concurso?', async () => { await api(`/exams/${id}/page`, 'DELETE'); await home(); say('Página excluída.'); })] : [])),
    f, preview);
  drawPreview();
  main.append(await promptCard(`/exams/${id}/prompt`, 'Prompt da página do concurso'));
  focusHeading('Página do concurso');
  if (auto) await run();
}

async function landingEditor(id, auto = false) {
  tab = 'Cargos e preços';
  currentReviewId = null;
  history.replaceState(null, '', `#/cargos-e-precos/vendas/${Number(id)}`);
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
  const benefits = textList({
    title: 'O que o aluno recebe', items: c.benefits ?? [], label: 'Benefício',
    placeholder: 'Ex.: Aulas organizadas por disciplina', addLabel: 'Adicionar benefício',
  });
  const faq = structuredList({
    title: 'Perguntas frequentes', help: 'Cada pergunta tem campos próprios para pergunta e resposta.',
    items: c.faq ?? [], addLabel: 'Adicionar pergunta',
    columns: [
      { key: 'q', label: 'Pergunta', placeholder: 'Ex.: Como recebo o acesso?', type: 'area', rows: 2 },
      { key: 'a', label: 'Resposta', placeholder: 'Ex.: Por e-mail, logo após o pagamento.', type: 'area', rows: 3 },
    ],
  });
  const read = (d) => ({
    headline: d.headline, subheadline: d.subheadline,
    benefits: benefits.read(), faq: faq.read(),
  });
  const f = form([
    ['headline', 'Título principal', 'text', c.headline, { ph: 'Ex.: Passe no concurso de Sobral' }],
    ['subheadline', 'Frase de apoio', 'area', c.subheadline, { ph: 'Uma frase que explica o que o curso oferece' }],
    { node: benefits.node }, { node: faq.node },
    ['published', 'Publicar esta página (revisei o texto)', 'checkbox', role.published],
  ], 'Salvar página de vendas', async (d) => {
    await api(`/roles/${id}/page`, 'PUT', { published: d.published, content: read(d) });
    window.onbeforeunload = null;
    await landingEditor(id);
    say('Página de vendas salva.');
  });
  const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[ch]));
  const preview = el('section', { className: 'card editor-preview', 'aria-label': 'Prévia da página de vendas' },
    el('h2', { textContent: 'Prévia ao digitar' }), el('div'));
  const previewBody = preview.lastChild;
  const drawPreview = () => {
    const page = read(Object.fromEntries(new FormData(f)));
    previewBody.innerHTML = `${page.headline ? `<h3>${esc(page.headline)}</h3>` : ''}
      ${page.subheadline ? `<p>${esc(page.subheadline)}</p>` : ''}
      ${page.benefits.length ? `<h4>O que o aluno recebe</h4><ul>${page.benefits.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
      ${page.faq.length ? `<h4>Perguntas frequentes</h4>${page.faq.map((item) => `<details><summary><b>${esc(item.q)}</b></summary><p>${esc(item.a)}</p></details>`).join('')}` : ''}
      ${!page.headline && !page.subheadline && !page.benefits.length && !page.faq.length ? '<p class="muted">Preencha os campos para ver a prévia.</p>' : ''}`;
  };
  let previewTimer;
  f.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(drawPreview, 250); });
  const link = `${location.origin}/oferta/${id}`;
  const back = guardUnsaved(f, '‹ Voltar aos cargos', () => { tab = 'Cargos e preços'; show(); });
  main.replaceChildren(back, el('h1', { textContent: `Página de vendas: ${role.title}` }),
    hint(`Endereço para usar em anúncios: ${link} (o concurso também precisa estar no site). A prévia abaixo já mostra alterações ainda não salvas.`),
    el('div', { className: 'steps-nav' }, role.content ? confirmed('Gerar de novo com IA', 'Substituir o texto atual por um novo rascunho?', run, 'Gerando…') : button('Gerar rascunho com IA', run, '', 'Gerando…'),
      nav('Atualizar prévia', drawPreview),
      button('Copiar endereço da página', async () => { await navigator.clipboard.writeText(link); say('Endereço copiado.'); }),
      ...(role.content ? [el('a', { className: 'btn', href: `/oferta/${id}?previa=1`, target: '_blank', textContent: 'Ver prévia salva' }),
        confirmed('Excluir página', 'Excluir esta página de vendas?', async () => { await api(`/roles/${id}/page`, 'DELETE'); await home(); say('Página de vendas excluída.'); })] : [])), f, preview);
  drawPreview();
  main.append(await promptCard(`/roles/${id}/prompt`, 'Prompt da página de vendas'));
  focusHeading('Página de vendas');
  if (auto) await run();
}

async function home() {
  data = await api('/overview');
  startTasks({ control: (path, action) => api(path, 'POST', { action }), load: () => api('/ai-tasks'), dismiss: (id) => api(id ? `/ai-tasks/${id}` : '/ai-tasks', 'DELETE'), notify: (t, level) => toast(t, level, { sticky: true }), explain: (m) => ERRORS[m] ?? m });
  const route = routeFromHash();
  tab = route.tab;
  if (route.reviewId) await review(route.reviewId);
  else if (route.editor?.kind === 'exam') await pageEditor(route.editor.id);
  else if (route.editor?.kind === 'landing') await landingEditor(route.editor.id);
  else show();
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
document.querySelector('.skip-link')?.addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
addEventListener('hashchange', () => {
  if (!data) return;
  const route = routeFromHash();
  if (route.reviewId && route.reviewId !== currentReviewId) { tab = 'Aulas'; review(route.reviewId).catch((err) => say(err.message, 'error')); }
  else if (route.editor?.kind === 'exam') pageEditor(route.editor.id).catch((err) => say(err.message, 'error'));
  else if (route.editor?.kind === 'landing') landingEditor(route.editor.id).catch((err) => say(err.message, 'error'));
  else if (!route.reviewId && (route.tab !== tab || currentReviewId)) { tab = route.tab; show(); }
});
out.onclick = () => busy(out, 'Saindo…', async () => { await request('/auth/logout', 'POST', {}); login(); });
start().catch((err) => { if (!err.shown) say(err.message, 'error'); });
