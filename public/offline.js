// Estudo sem internet: guarda as leituras do aluno no aparelho e envia o que ficou pendente
const net = window.fetch.bind(window);
const DATA = 'cc-data';
const READ = /^\/api\/(auth\/me|site|topics\/\d+|my\/(courses(\/\d+(\/(cards|errors|reviews))?)?|reviews|cards|syllabus\/\d+|topics\/\d+\/summary)|error-book)(\?|$)/;
const WRITE = /^\/api\/(my\/(topics\/\d+\/summary|reviews|syllabus\/\d+|topics\/\d+\/status)|error-book\/\d+)$/;
const json = (d) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const queue = () => { try { return JSON.parse(localStorage.getItem('cc-queue')) ?? []; } catch { return []; } };
const keep = (q) => localStorage.setItem('cc-queue', JSON.stringify(q));
const notice = (text) => {
  let n = document.querySelector('.net');
  if (!n) n = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'net' }));
  n.setAttribute('role', 'status');
  n.textContent = text; n.hidden = !text;
};
const status = () => notice(!navigator.onLine ? 'Sem internet: suas alterações serão enviadas depois.' : queue().length ? 'Há alterações aguardando envio.' : '');

window.fetch = async (url, opts = {}) => {
  const path = String(url); const method = opts.method ?? 'GET';
  if (!path.startsWith('/api/')) return net(url, opts);
  if (/\/auth\/(login|logout|consume-link)/.test(path)) {
    // troca de conta: envia o pendente e apaga o conteúdo guardado
    await sync();
    const res = await net(url, opts);
    if (res.ok) { await caches.delete(DATA); keep([]); }
    return res;
  }
  const cache = await caches.open(DATA);
  if (method === 'GET' && READ.test(path)) {
    // o que ainda não foi enviado vale mais que a cópia do servidor
    if (queue().some((q) => q.path === path)) { await sync(); const local = await cache.match(path); if (queue().some((q) => q.path === path) && local) return local; }
    try {
      const res = await net(url, opts);
      if (res.ok) await cache.put(path, res.clone());
      return res;
    } catch (e) { const saved = await cache.match(path); if (saved) return saved; throw e; }
  }
  try { return await net(url, opts); } catch (e) {
    if (!WRITE.test(path)) throw e;
    keep([...queue().filter((q) => !(q.path === path && q.method === method)), { path, method, body: opts.body }]);
    if (method === 'PUT' && path.endsWith('/summary')) {
      const old = await cache.match(path);
      await cache.put(path, json({ ...(old ? await old.json() : {}), ...JSON.parse(opts.body) }));
    }
    status();
    return json({ ok: true });
  }
};

let syncing;
function sync() {
  syncing ??= (async () => {
    for (const item of queue()) {
      try {
        const res = await net(item.path, { method: item.method, body: item.body, headers: item.body && { 'Content-Type': 'application/json' } });
        if (!res.ok && res.status !== 404) break; // continua guardado para tentar depois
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
sync().then(() => setTimeout(download, 4000));
