/* Bhagam Bhaag PWA service worker */
const CACHE_PREFIX = "bhagam-bhaag-";
const STATIC_CACHE = `${CACHE_PREFIX}static-v1`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-v1`;
const APP_BASE = new URL(self.registration.scope);

const PRECACHE_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.json",
  "./js/pwa-install.js",
  "./js/characters.js",
  "./js/audio.js",
  "./js/assets.js",
  "./js/game.js",
  "./js/main.js",
  "./js/namo3d.js",
  "./assets/characters/baba.jpg",
  "./assets/characters/deede.jpg",
  "./assets/characters/namo.jpg",
  "./assets/characters/raga.jpg",
  "./assets/obstacles/kal_tak_van.jpg",
  "./assets/obstacles/reporters_crowd.jpg",
  "./namo3d/Narendra_Modi.bin",
  "./namo3d/Narendra_Modi.gltf",
  "./namo3d/Running.fbx",
  "./namo3d/Running%20Slide.fbx",
  "./namo3d/Unarmed%20Jump%20Running.fbx",
  "./namo3d/images/modiii.jpg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png"
];

const toAppUrl = (path) => new URL(path, APP_BASE).toString();

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const requests = PRECACHE_FILES.map((path) =>
      new Request(toAppUrl(path), { cache: "reload" })
    );
    await cache.addAll(requests);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) &&
          key !== STATIC_CACHE && key !== RUNTIME_CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;

    const appShell = await caches.match(toAppUrl("./"));
    if (appShell) return appShell;
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(
      new URL(request.url).origin === self.location.origin
        ? STATIC_CACHE
        : RUNTIME_CACHE
    );
    await cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);

  const refresh = fetch(request).then(async (response) => {
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  });

  if (cached) {
    // Refresh the cached copy in the background.
    refresh.catch(() => {});
    return cached;
  }
  return refresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isSameOrigin) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Cache the Three.js modules and web fonts after their first successful load.
  if (
    url.hostname === "unpkg.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
