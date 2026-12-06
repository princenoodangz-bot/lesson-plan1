// Minimal offline shell. Data calls (Supabase / Gemini) always go to the network.
const CACHE = "lessonplan-shell-v5";
const SHELL = ["./", "index.html", "assets/app.css", "assets/app.js", "assets/template.js", "assets/export.js", "assets/qr.js", "assets/qrlib.js", "assets/preview.js", "assets/traits.js", "assets/worksheet.js", "assets/knowledge.js", "assets/bookdoc.js", "assets/curdoc.js", "assets/partdoc.js", "assets/diagram.js", "assets/config.js", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // network first so updates show immediately; fall back to cache offline
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || (e.request.mode === "navigate" ? caches.match("index.html") : undefined))));
});
