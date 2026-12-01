const CACHE_NAME = "atp-shell-v11";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./admin.css?v=11",
  "./admin-entry.js",
  "./app.js?v=11",
  "./management.js",
  "./supabase-client.js?v=6",
  "./supabase-config.js",
  "./notifications.js",
  "./offline-store.js",
  "./images/logo-atp.svg"
];
const CACHED_EXTERNAL_HOSTS = new Set([
  "cdn.tailwindcss.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "esm.sh"
]);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("atp-shell-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const appShell = await caches.match("./index.html");
          if (appShell) return appShell;
        }
        throw error;
      }
    })());
    return;
  }

  if (!CACHED_EXTERNAL_HOSTS.has(url.hostname)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone()).catch((error) => {
          console.warn("Ressource distante non mise en cache pour le mode hors ligne.", error);
        });
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request);
      if (cached) return cached;
      throw error;
    }
  })());
});
