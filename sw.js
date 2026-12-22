// Keeps the whole app on the phone, so it opens and plays with no connection.
const CACHE = "auto-pilot-f79f4a8b0301";
const FILES = ["./", "index.html", "style.css", "phone.css", "app.js", "song.js", "songbar.js", "arrange.js", "setups.js", "phone.js", "bridge.js", "engine-worker.js", "engine.js",
  "speaker.js", "geist-mono.woff2", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
addEventListener("install", e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); });
addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("auto-pilot-") && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));
addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === "navigate" && await c.match("./")) || fetch(e.request);
  })());
});
