// Keeps the Tabletop's page and scripts on the device, so a repeat visit opens without the network.
// It is registered for the Tabletop's address alone (builder-scene-loader.tsx); no other page passes through it.
//
// The saved page is shown at once and a newer one fetched behind it, so after a release a visitor
// sees the old version once. To retire this file, replace it with one that deletes the cache and
// calls self.registration.unregister(); deleting it would leave it running on visitors' devices.

const CACHE = "quop-tabletop-1";
const PAGE = self.registration.scope;
const STATIC = "/_next/static/";

const assetsIn = (html) => [...new Set(
  [...html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"]+)"/g)].map((match) => new URL(match[1], PAGE).href),
)];

/** Saves the newest page once all it needs is saved, so the saved page never names a missing script. */
async function refresh() {
  const cache = await caches.open(CACHE);
  const response = await fetch(PAGE, { cache: "no-cache" });
  if (!response.ok) throw new Error(`The Tabletop's page answered ${response.status}`);
  const html = await response.clone().text();
  const old = await cache.match(PAGE);
  const oldHtml = old ? await old.text() : "";
  if (html === oldHtml) return;
  const needed = assetsIn(html);
  const saved = new Set((await cache.keys()).map((request) => request.url));
  await cache.addAll(needed.filter((url) => !saved.has(url)));
  await cache.put(PAGE, response);
  // the version just left may still be starting in this tab, so only those before it go
  const keep = new Set([PAGE, ...needed, ...assetsIn(oldHtml)]);
  await Promise.all([...saved].filter((url) => !keep.has(url) && !url.endsWith(".woff2")).map((url) => cache.delete(url)));
}

async function openPage(event) {
  const cached = await caches.match(PAGE);
  if (!cached) return fetch(event.request);
  event.waitUntil(refresh().catch(() => {}));
  return cached;
}

/** A shared setup may use parts the saved version doesn't know, so it asks the network first. */
async function openShared(event) {
  try {
    return await fetch(event.request);
  } catch {
    return (await caches.match(PAGE)) ?? Response.error();
  }
}

/** A file under _next/static never changes: its name is made from what is in it. */
async function openStatic(event) {
  const cached = await caches.match(event.request.url);
  if (cached) return cached;
  const response = await fetch(event.request);
  // a style sheet names the fonts, not the page, so they are saved as they are used
  if (response.ok && event.request.url.endsWith(".woff2")) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request.url, copy)).catch(() => {}));
  }
  return response;
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(refresh());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.origin + url.pathname === PAGE) {
    event.respondWith(url.hash.startsWith("#s=") ? openShared(event) : openPage(event));
  } else if (url.pathname.includes(STATIC)) {
    event.respondWith(openStatic(event));
  }
});
