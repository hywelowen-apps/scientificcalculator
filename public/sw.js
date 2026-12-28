// Keeps the app working offline. The page is fetched fresh when there is a connection; its other files have a hash in their names or rarely change.
// Change the number when an icon or the manifest changes.
const CACHE = "calculator-3";
// Some servers send "Vary: Origin", which would stop scripts and styles matching their saved copies.
const ANY = { ignoreVary: true };
const EXTRAS = ["/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"];

/** Saves the page only once the files it needs are saved, then drops files from older versions. */
async function keep(page) {
  const cache = await caches.open(CACHE), html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/static\/[^"]+)"/g)].map((m) => m[1]);
  for (const file of [...files, ...EXTRAS]) if (!(await cache.match(file, ANY))) await cache.add(file);
  await cache.put("/", page);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/static/") && !files.includes(pathname)) await cache.delete(request);
  }
}

self.addEventListener("install", (e) => e.waitUntil(fetch("/", { cache: "no-cache" }).then(keep).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate" && url.pathname === "/") {
    e.respondWith(fetch(e.request).then((page) => {
      if (page.ok) e.waitUntil(keep(page.clone()).catch(() => {}));
      return page;
    }).catch(() => caches.match("/", ANY)));
  } else e.respondWith(caches.match(e.request, ANY).then((hit) => hit ?? fetch(e.request)));
});
