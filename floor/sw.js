// The Floor's service worker — the smallest job that keeps the blank slate available offline, on purpose.

const VERSION = "floor-shell-v4";
const SHELL = [
  "./",
  "./floor.mjs",
  "./teardown.mjs",
  "./adapter/platform-key.mjs",
  "./adapter/open-seam.mjs",
  "./adapter/open-engine.mjs",
  "./adapter/install.mjs",
  "./adapter/install-loader.mjs",
  "./adapter/bottle-uri.mjs",
  "./adapter/sign.mjs",
  "./adapter/anecdote.mjs",
  "./adapter/probe-client.mjs",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("floor-shell-") && k !== VERSION).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return; // never touch the iframe / mother host
  e.respondWith(
    (async () => {
      // Navigations collapse onto the shell root (there is only one page).
      const cached = await caches.match(req.mode === "navigate" ? "./" : req);
      if (cached) return cached;
      return fetch(req);
    })(),
  );
});
