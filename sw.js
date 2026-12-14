/**
 * Lightweight per-user browser cache Service Worker for static HTTPS hosting (GitHub Pages).
 * - App shell (HTML/JS/CSS/pokemon.json): network-first with cache fallback so updates arrive
 *   immediately while still supporting fast repeat loads & offline resilience.
 * - Pokémon sprite images (PokeAPI CDN & local images/): cache-first for instant repeat spins.
 */

const SHELL_CACHE = 'pokedex-randomiser-shell-v1';
const SPRITE_CACHE = 'pokedex-randomiser-sprites-v1';
const MAX_CACHED_SPRITES = 1200;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(['./', './index.html', './data/pokemon.json']))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, SPRITE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isSpriteRequest(url) {
  if (url.hostname === 'raw.githubusercontent.com' && url.pathname.includes('/PokeAPI/sprites/')) {
    return true;
  }
  return url.origin === self.location.origin && /\/images\/.+\.(png|webp|gif|jpe?g|svg)$/i.test(url.pathname);
}

async function trimSpriteCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_CACHED_SPRITES) return;
  const excess = keys.length - MAX_CACHED_SPRITES;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.pathname.includes('/api/')) return;

  if (isSpriteRequest(url)) {
    event.respondWith(
      caches.open(SPRITE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone()).then(() => trimSpriteCache(cache)).catch(() => {});
          }
          return res;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const exact = await caches.match(req);
          if (exact) return exact;
          if (req.mode === 'navigate') {
            return (await caches.match('./index.html')) || (await caches.match('./'));
          }
          return Response.error();
        })
    );
  }
});
