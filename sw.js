// Keeps the whole app on the phone, so it opens and plays with no connection.
const CACHE = "auto-pilot-1eb2fe8053df";
const FILES = ["./", "index.html", "style.css", "phone.css", "app.js", "song.js", "songbar.js", "arrange.js", "setups.js", "phone.js", "bridge.js", "engine-worker.js", "engine.js",
  "speaker.js", "geist-mono.woff2", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
// The recordings are large and rarely change, so an update keeps the ones it has. The app installs without them if
// they can't be fetched, and saves them the next time it opens with a connection.
const TAPE = "recordings.pack?b2ced0bd";
const saveTape = async c => { const old = await caches.match(TAPE); if (old) await c.put(TAPE, old); else await c.add(TAPE); };
addEventListener("install", e => { skipWaiting(); e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map(f => new Request(f, { cache: "reload" })));
  await saveTape(c).catch(() => {});
})()); });
addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("auto-pilot-") && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));
addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (e.request.url.endsWith(TAPE) && !await c.match(TAPE)) await saveTape(c);
    return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === "navigate" && await c.match("./")) || fetch(e.request);
  })());
});
