// Offline support shared by every trip's expense page. A trip's
// expense/sw.js sets self.EXPENSE_CACHE (a name unique to the trip) and then
// importScripts() this file.
// The page and the shared app files: network first, cached copy when offline
// or slow. Fonts: cache first. Data never goes through here (it is POSTed to
// Apps Script and queued in localStorage).
const PREFIX = self.EXPENSE_CACHE || "expense";
const CACHE = PREFIX + "-v2";
const FONT_CACHE = PREFIX + "-font-v1";
const KEEP = [CACHE, FONT_CACHE];
const SCOPE = self.registration.scope;
const APP_FILES = ["core.js", "app.js", "app.css"].map(f => new URL("../../expense/" + f, SCOPE).href);
const SHELL = [SCOPE].concat(APP_FILES);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX + "-") && !KEEP.includes(k)).map(k => caches.delete(k))))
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
  const bare = url.origin + url.pathname;
  if (req.mode === "navigate" && url.href.startsWith(SCOPE)) { e.respondWith(networkFirst(req, SCOPE)); return; }
  if (APP_FILES.includes(bare)) { e.respondWith(networkFirst(req, bare)); return; }
  if (url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") {
    e.respondWith(caches.open(FONT_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") c.put(req, res.clone());
      return res;
    }))));
  }
});
