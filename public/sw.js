// Só a casca do app é guardada. O conteúdo do aluno para uso sem internet é tratado em offline.js
const CACHE = 'cc-v54';
const SHELL = ['/', '/app.js', '/deck.js', '/icons.js', '/md.js', '/blocks.js', '/lesson.js', '/lesson.css', '/ui.js', '/page.js', '/exam.js', '/summary.js', '/editor.js', '/doc.js', '/templates.js', '/editor.css', '/exam.css', '/manifest.webmanifest', '/styles.css', '/theme.css', '/reading.js', '/icons-ui.js', '/wa.js', '/offline.js', '/logo.png', '/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'cc-data').map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  const { pathname } = new URL(e.request.url);
  if (e.request.method !== 'GET' || !SHELL.includes(pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
