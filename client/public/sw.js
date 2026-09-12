/**
 * Service Worker for 小跑豬海運 PWA
 * Strategy: network-first for deployed application shell and hashed modules,
 * with cache fallback only when the network is unavailable.
 */

const CACHE_NAME = "run-piggy-v3";
const STATIC_ASSETS = [
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];

// ─── Install: Pre-cache static assets ───
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// ─── Activate: Clean up old caches ───
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// ─── Fetch: network-first for API, navigation and versioned application modules ───
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== "GET") return;

  // Skip chrome-extension and other non-http(s) requests
  if (!url.protocol.startsWith("http")) return;

  const isAppShell = event.request.mode === "navigate" || url.pathname.startsWith("/assets/");
  const isCacheableStaticFile = STATIC_ASSETS.includes(url.pathname);

  // API calls are always handled by the network. Application shell and hashed
  // chunks must also prefer the current deployment; otherwise an old cached
  // index can request a chunk that a new deployment no longer contains.
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        const contentType = networkResponse.headers.get("content-type") ?? "";
        const mayCache = networkResponse.ok
          && (isCacheableStaticFile || (isAppShell && !contentType.includes("text/html")));
        if (mayCache) {
          const responseClone = networkResponse.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone)));
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});
