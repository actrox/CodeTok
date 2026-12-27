/* CodeTok service worker: app shell + seed JSON offline, network-first pages. */
const CACHE = "codetok-shell-v2";
const SCOPE_URL = new URL(self.registration.scope);
const BASE = SCOPE_URL.pathname.endsWith("/") ? SCOPE_URL.pathname : `${SCOPE_URL.pathname}/`;
const INDEX = `${BASE}index.html`;
const SEED = `${BASE}data/codetok-seed.v1.json`;
const MANIFEST = `${BASE}manifest.webmanifest`;

function sameOrigin(url) {
  try {
    return new URL(url, self.location.origin).origin === self.location.origin;
  } catch {
    return false;
  }
}

async function precache() {
  const cache = await caches.open(CACHE);
  const htmlResponse = await fetch(BASE, { cache: "reload" });
  const html = await htmlResponse.clone().text();
  await cache.put(BASE, htmlResponse);

  const assets = new Set([BASE, INDEX, SEED, MANIFEST]);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = match[1];
    if (!value || value.startsWith("data:") || value.startsWith("mailto:")) continue;
    const resolved = new URL(value, SCOPE_URL).href;
    if (!sameOrigin(resolved)) continue;
    if (/\.(?:js|css|woff2?|png|svg|webp|json)(?:[?#].*)?$/i.test(resolved)) {
      assets.add(new URL(resolved).pathname + new URL(resolved).search);
    }
  }

  await Promise.all(
    Array.from(assets).map(async (url) => {
      try {
        const response = await fetch(url, { cache: "reload" });
        if (response.ok) await cache.put(url, response);
      } catch {
        // One missing asset should not fail installation.
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    precache()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("codetok-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!sameOrigin(url.href)) return;
  if (url.pathname.includes("/chat/completions")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(BASE, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE);
          const cached = (await cache.match(BASE)) || (await cache.match(INDEX));
          if (cached) return cached;
          return new Response(
            "<!doctype html><meta charset=\"utf-8\"><title>CodeTok 离线</title><p>当前处于离线状态，页面尚未缓存。请在联网时打开一次 CodeTok。</p>",
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response("", { status: 503 });
      }
    })(),
  );
});
