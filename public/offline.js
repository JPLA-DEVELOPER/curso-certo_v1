// Estudo sem internet: guarda as leituras do aluno no aparelho e envia o que ficou pendente
const net = window.fetch.bind(window);
const DATA = 'cc-data';
const READ = /^\/api\/(auth\/me|site|topics\/\d+|my\/(courses(\/\d+(\/(cards|errors|reviews))?)?|reviews|cards|syllabus\/\d+|topics\/\d+\/summary)|error-book)(\?|$)/;
const WRITE = /^\/api\/(my\/(?!refunds)(?!.*\/generate$)|progress\/answer$|error-book\/\d+$)/;
const LABEL = [[/summary/, 'Resumo de aula'], [/status/, 'Situação de aula'], [/answer/, 'Resposta de questão'], [/cards/, 'Flashcard revisado'], [/reviews/, 'Revisões'], [/syllabus/, 'Conteúdo do edital'], [/error-book/, 'Caderno de erros']];
const json = (d) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const queue = () => { try { return JSON.parse(localStorage.getItem('cc-queue')) ?? []; } catch { return []; } };
const keep = (q) => localStorage.setItem('cc-queue', JSON.stringify(q));
const status = () => {
  let box = document.querySelector('.net');
  if (!box) box = document.body.appendChild(Object.assign(document.createElement('details'), { className: 'net' }));
  const pending = queue();
  box.hidden = navigator.onLine && !pending.length;
  const title = Object.assign(document.createElement('summary'), { textContent: `${navigator.onLine ? 'Sincronizando' : 'Sem internet'} · ${pending.length} alteração(ões) a enviar` });
  const list = document.createElement('ul');
  list.append(...pending.map((q) => Object.assign(document.createElement('li'), { textContent: `${LABEL.find(([re]) => re.test(q.path))?.[1] ?? 'Alteração'} · ${new Date(q.at ?? Date.now()).toLocaleString('pt-BR')}` })));
  box.replaceChildren(title, list);
};

window.fetch = async (url, opts = {}) => {
  const path = String(url); const method = opts.method ?? 'GET';
  if (!path.startsWith('/api/')) return net(url, opts);
  if (/\/auth\/(login|logout|consume-link)/.test(path)) {
    // troca de conta: envia o pendente e apaga o conteúdo guardado
    await sync();
    const res = await net(url, opts);
    if (res.ok) await caches.delete(DATA); // o pendente fica guardado, marcado com a conta de origem
    return res;
  }
  const cache = await caches.open(DATA);
  if (method === 'GET' && READ.test(path)) {
    // o que ainda não foi enviado vale mais que a cópia do servidor
    if (queue().some((q) => q.path === path)) { await sync(); const local = await cache.match(path); if (queue().some((q) => q.path === path) && local) return local; }
    try {
      const res = await net(url, opts);
      if (res.ok) await cache.put(path, res.clone());
      if (res.ok && path === '/api/auth/me') { const { email } = await res.clone().json(); if (email) localStorage.setItem('cc-owner', email); }
      return res;
    } catch (e) { const saved = await cache.match(path); if (saved) return saved; throw e; }
  }
  try { return await net(url, opts); } catch (e) {
    if (method === 'GET' || !WRITE.test(path)) throw e;
    // PUT guarda só a versão mais recente; respostas e cartões são todos enviados
    const rest = method === 'PUT' ? queue().filter((q) => !(q.path === path && q.method === method)) : queue();
    keep([...rest, { path, method, body: opts.body, at: Date.now(), owner: localStorage.getItem('cc-owner') }]);
    const edit = async (key, change) => { const old = await cache.match(key); if (old) await cache.put(key, json({ ...(await old.json()), ...change })); };
    if (method === 'PUT' && path.endsWith('/summary')) {
      const old = await cache.match(path);
      await cache.put(path, json({ ...(old ? await old.json() : {}), ...JSON.parse(opts.body) }));
    }
    const topic = path.match(/topics\/(\d+)\/status$/);
    if (topic) await edit(`/api/topics/${topic[1]}`, JSON.parse(opts.body));
    status();
    return json({ ok: true, queued: true });
  }
};

let syncing;
function sync() {
  syncing ??= (async () => {
    let email = null;
    if (queue().length) { try { email = (await (await net('/api/auth/me')).json()).email; } catch { /* sem conexão */ } }
    // só envia o que pertence à conta que está logada
    for (const item of email ? queue().filter((q) => !q.owner || q.owner === email) : []) {
      try {
        const res = await net(item.path, { method: item.method, body: item.body, headers: item.body && { 'Content-Type': 'application/json' } });
        if (res.status === 401 || res.status === 429 || res.status >= 500) break; // tenta depois
        if (!res.ok && res.status !== 404) continue; // recusado: fica na lista sem travar os outros
      } catch { break; }
      keep(queue().filter((q) => JSON.stringify(q) !== JSON.stringify(item)));
    }
    status();
  })().finally(() => { syncing = null; });
  return syncing;
}

// baixa os cursos, as aulas e os resumos do aluno para usar sem internet
async function download() {
  const get = async (p) => { const r = await window.fetch(`/api${p}`); return r.ok ? r.json() : null; };
  try {
    const courses = await get('/my/courses');
    if (!Array.isArray(courses) || !courses.length) return;
    await get('/auth/me'); await get('/my/reviews'); await get('/my/cards');
    for (const c of courses) {
      const detail = await get(`/my/courses/${c.role_id}`);
      for (const part of ['cards', 'errors', 'reviews']) await get(`/my/courses/${c.role_id}/${part}`);
      for (const l of detail?.disciplines.flatMap((d) => d.lessons) ?? []) {
        if (!navigator.onLine) return;
        await get(`/topics/${l.id}`); await get(`/my/topics/${l.id}/summary`);
      }
    }
  } catch { /* tenta de novo na próxima abertura */ }
}
addEventListener('online', () => sync().then(download));
addEventListener('offline', status);
addEventListener('visibilitychange', () => { if (!document.hidden && queue().length) sync(); });
setInterval(() => { if (queue().length) sync(); }, 30000); // o app nem sempre avisa que a conexão voltou
sync().then(() => setTimeout(download, 4000));
