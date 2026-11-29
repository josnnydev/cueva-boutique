/* Cueva Boutique — Service Worker
   Estrategias:
   - Estáticos (imágenes, CSS, JS y fuentes): cache-first.
   - HTML y /api/public/catalog: network-first con respaldo en caché.
   - /admin, autenticación, Supabase y WhatsApp: nunca se cachean.
   El build reemplaza __CACHE_VERSION__ por un sello único en cada despliegue,
   de modo que el SW nuevo toma el control y elimina las cachés anteriores. */

const CACHE_VERSION = "__CACHE_VERSION__";
const STATIC_CACHE = `cueva-static-${CACHE_VERSION}`;
const PAGES_CACHE = `cueva-pages-${CACHE_VERSION}`;
const CATALOG_CACHE = `cueva-catalog-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";
const CATALOG_URL = "/api/public/catalog";

const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.all(
        PRECACHE.map((url) => staticCache.add(url).catch(() => {}))
      );

      // Guarda el HTML de inicio para poder abrirlo sin red.
      const pagesCache = await caches.open(PAGES_CACHE);
      await pagesCache.add("/").catch(() => {});

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const current = new Set([STATIC_CACHE, PAGES_CACHE, CATALOG_CACHE]);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("cueva-") && !current.has(key))
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

function isBypassed(url) {
  if (url.pathname.startsWith("/admin")) return true;
  if (url.pathname.startsWith("/api/auth")) return true;
  if (url.pathname.startsWith("/api/") && url.pathname !== CATALOG_URL) return true;
  return false;
}

function isStaticAsset(request, url) {
  if (
    request.destination === "image" ||
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "font"
  ) {
    return true;
  }
  return /^\/(css|js|assets)\//.test(url.pathname);
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return cached || Response.error();
  }
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    // no-store evita que el navegador reutilice su caché HTTP y devuelva
    // precios u ofertas viejas: network-first debe ir siempre a la red.
    const response = await fetch(request, { cache: "no-store" });
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function navigationHandler(request) {
  const cache = await caches.open(PAGES_CACHE);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;

    const home = await cache.match("/");
    if (home) return home;

    const staticCache = await caches.open(STATIC_CACHE);
    const offline = await staticCache.match(OFFLINE_URL);
    if (offline) return offline;

    return new Response("Sin conexión — revisa tu internet e inténtalo de nuevo.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassed(url)) return;

  if (url.pathname === CATALOG_URL) {
    event.respondWith(networkFirst(request, CATALOG_CACHE));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(navigationHandler(request));
    return;
  }

  if (isStaticAsset(request, url)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
  }
});
