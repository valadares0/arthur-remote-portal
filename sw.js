const CACHE_NAME = 'arthur-remote-shell-v5';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

const API_PREFIXES = [
  '/files',
  '/thumb',
  '/preview',
  '/download',
  '/upload',
  '/received',
  '/history',
  '/health',
  '/info'
];

function isBypassRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (url.hostname === 'api.github.com') return true;
  if (url.hostname === 'raw.githubusercontent.com') return true;
  if (url.hostname.endsWith('trycloudflare.com')) return true;
  if (url.hostname.endsWith('lhr.life')) return true;
  if (url.hostname.endsWith('serveousercontent.com')) return true;
  if (url.hostname.endsWith('serveo.net')) return true;
  const p = url.pathname;
  return API_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`) || p.endsWith(prefix));
}

function isDocumentRequest(request, url) {
  if (request.mode === 'navigate') return true;
  if (request.destination === 'document') return true;
  const p = url.pathname;
  return p.endsWith('/') || p.endsWith('/index.html');
}

function isStaticShellAsset(url) {
  const p = url.pathname;
  return (
    p.endsWith('/manifest.json') ||
    p.endsWith('/icon-192.png') ||
    p.endsWith('/icon-512.png')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(SHELL_ASSETS.map((asset) => cache.add(asset))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isBypassRequest(request, url)) return;

  if (isDocumentRequest(request, url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && url.origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(request)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./'))
          );
        })
    );
    return;
  }

  if (isStaticShellAsset(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        return (await networkPromise) || Response.error();
      })
    );
  }
});
