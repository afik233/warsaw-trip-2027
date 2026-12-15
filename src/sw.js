/* Service worker: app shell cache-first (refreshed in background), data.json network-first with cache fallback. */
const VERSION = "__BUILD_ID__";
const CACHE = "warsaw-trip-" + VERSION;
const SHELL = ["./", "index.html", "data.json", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("warsaw-trip-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // weather API etc. go straight to network
  const isData = url.pathname.endsWith("/data.json");
  const isPage = req.mode === "navigate";
  if (isData || isPage) {
    // network-first with a short timeout so weak signal falls back to cache quickly
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const key = isPage ? "index.html" : "data.json";
      try {
        const net = await Promise.race([fetch(req, { cache: "no-cache" }), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3500))]);
        if (net && net.ok) { cache.put(key, net.clone()); return net; }
        throw new Error("bad");
      } catch (err) {
        const hit = await cache.match(key);
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
