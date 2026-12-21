// Offline support for the Cebu 2027 trip page.
// Page: network first (owner may update the plan mid-trip), cached copy when offline.
// Assets and fonts: cache first.
const PAGE_CACHE = "cebu-2027-page-v11";
const IMG_CACHE = "cebu-2027-img-v11";
const FONT_CACHE = "cebu-2027-font-v11";
const KEEP = [PAGE_CACHE, IMG_CACHE, FONT_CACHE];
const PAGE_KEY = new URL("./", self.registration.scope).href;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(PAGE_CACHE).then(c => c.add(PAGE_KEY)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("cebu-2027-") && !KEEP.includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function pageFromNetwork(req) {
  return fetch(req).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(PAGE_CACHE).then(c => c.put(PAGE_KEY, copy));
    }
    return res;
  });
}

function cacheFirst(req, cacheName) {
  return caches.open(cacheName).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === "opaque") c.put(req, res.clone());
    return res;
  })));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.pathname.includes("/expense/")) return;
  if (req.mode === "navigate" && url.href.startsWith(self.registration.scope)) {
    const net = pageFromNetwork(req);
    const slow = new Promise(resolve => setTimeout(resolve, 4000))
      .then(() => caches.match(PAGE_KEY)).then(hit => hit || net);
    e.respondWith(Promise.race([net.catch(() => caches.match(PAGE_KEY)), slow]).then(r => r || caches.match(PAGE_KEY)));
    return;
  }
  if (url.origin === self.location.origin && url.pathname.includes("/assets/")) {
    e.respondWith(cacheFirst(req, IMG_CACHE));
    return;
  }
  if (url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") {
    e.respondWith(cacheFirst(req, FONT_CACHE));
  }
});
