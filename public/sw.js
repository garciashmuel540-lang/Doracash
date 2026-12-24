// Production builds fill these values from the emitted, fingerprinted client assets.
const buildAssets = [];
const cacheName = "doracash-shell-dev";
const pages = ["/", "/ahorro", "/historial", "/ia", "/plan"];
const shellFiles = [
  "/__grok/manifest.webmanifest",
  "/__grok/icon-180.png", "/__grok/icon-192.png", "/__grok/icon-512.png",
  "/doracash-icons/icon-180.png", "/doracash-icons/icon-192.png", "/doracash-icons/icon-512.png",
  "/mascots/companions.webp", "/favicon.svg", "/favicon.ico", ...buildAssets,
];
const publicFiles = new Set(shellFiles);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // Fetch public shells without a session. Fail installation if a required file is unavailable.
    await cache.addAll([...pages, ...shellFiles].map(path =>
      new Request(path, { credentials: "omit", redirect: "error", cache: "reload" })
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("doracash-shell-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search ||
      request.headers.has("authorization") || request.headers.has("range")) return;

  if (request.mode === "navigate" && pages.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () =>
      (await (await caches.open(cacheName)).match(url.pathname)) ?? Response.error()
    ));
  } else if (publicFiles.has(url.pathname)) {
    event.respondWith((async () => {
      try { const fresh = await fetch(request); if (fresh.ok) { const cache = await caches.open(cacheName); void cache.put(request, fresh.clone()); } return fresh; } catch { return (await (await caches.open(cacheName)).match(url.pathname)) ?? Response.error(); } }
    )());
  }
});
