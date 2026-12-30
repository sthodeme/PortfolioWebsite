// Keeps the app and the models that were used on the device, so it also works offline.
// Adds the two headers a browser asks for before it lets a page use several processor cores.
const SHELL = 'shell-1', MODELS = 'models-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if ((k.startsWith('shell-') || k.startsWith('models-')) && ![SHELL, MODELS].includes(k)) await caches.delete(k);
  await clients.claim();
})()));
const withHeaders = r => {
  if (!r || r.status !== 200) return r;
  const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, { status: 200, headers: h });
};
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL('./', self.location);
  if (e.request.method !== 'GET' || !u.href.startsWith(base.href) || e.request.headers.has('range')) return;
  const big = /\/(models|ort)\//.test(u.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(big ? MODELS : SHELL), key = u.origin + u.pathname;
    if (big) { const hit = await cache.match(key); if (hit) return withHeaders(hit); }
    try { const r = await fetch(e.request); if (r.status === 200) e.waitUntil(cache.put(key, r.clone()).catch(() => {})); return withHeaders(r); }
    catch (err) { const hit = await cache.match(key); if (hit) return withHeaders(hit); throw err; }
  })());
});
