// Offline support for the expense page. The page and core.js: network first,
// cached copy when offline or slow. Fonts: cache first. Data never goes
// through here (it is POSTed to Apps Script and queued in localStorage).
const CACHE = "taipei-2026-expense-v1";
const FONT_CACHE = "taipei-2026-expense-font-v1";
const KEEP = [CACHE, FONT_CACHE];
const SCOPE = self.registration.scope;
const SHELL = [SCOPE, SCOPE + "core.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("taipei-2026-expense-") && !KEEP.includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(req, key) {
  const net = fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return res;
  });
  const slow = new Promise(r => setTimeout(r, 3000)).then(() => caches.match(key)).then(hit => hit || net);
  return Promise.race([net.catch(() => caches.match(key)), slow]).then(r => r || caches.match(key));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate" && url.href.startsWith(SCOPE)) { e.respondWith(networkFirst(req, SCOPE)); return; }
  if (url.href === SCOPE + "core.js") { e.respondWith(networkFirst(req, SCOPE + "core.js")); return; }
  if (url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") {
    e.respondWith(caches.open(FONT_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") c.put(req, res.clone());
      return res;
    }))));
  }
});
