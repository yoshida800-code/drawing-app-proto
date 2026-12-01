// 簡易サービスワーカー：ネット優先、つながらないときだけキャッシュ（本格オフライン対応ではない）
const CACHE = 'scaffold-proto-v3';
const FILES = ['./', './index.html', './style.css', './manifest.webmanifest', './js/app.js', './js/model.js', './js/span.js',
  './js/chat.js', './js/render.js', './js/symbols.js', './js/sample-trace.js', './js/sample.js', './js/outline.js', './js/samples.js', './assets/sample-memo.png',
  './assets/sample-memo-totsu.png', './assets/sample-memo-kunoji.png', './assets/sample-memo-daikei.png', './icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request)));
});
