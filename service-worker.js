const CACHE_NAME = "harvest-tracker-cache-v7";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=1.3.0",
  "./script.js?v=1.3.0",
  "./core.js?v=1.3.0",
  "./orders.js?v=1.3.0",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("harvest-tracker-cache-") && key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).then(response => response.ok ? response : caches.match("./index.html").then(cached => cached || response))
      .catch(() => caches.match("./index.html").then(cached => cached || Response.error())));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)));
          }
          return response;
        })
        .catch(() => Response.error());
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const existing = windows[0];
      return existing ? existing.focus() : clients.openWindow("./index.html");
    })
  );
});
