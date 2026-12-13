// Offline support for the workout tracker. Your workout data lives in the browser's
// localStorage and is never touched by this file; it only caches the app's own files.
const VERSION = 'csr-workout-v6';
const CORE = ['./', './bands-upper-lower.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-512-maskable.png', './apple-touch-icon.png'];
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => Promise.allSettled(CORE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Page itself: network first (so a re-uploaded version shows up immediately), but never make
// the person wait on a stalled connection. iOS often resumes the app before the radio is awake;
// if the network has not answered within 2.5 s, the saved copy opens right away and the fresh
// copy is saved in the background for next time.
const NETWORK_WAIT_MS = 2500;
function networkFirst(request, event) {
  const cached = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./bands-upper-lower.html'));
  const net = fetch(request).then((response) => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(VERSION).then((cache) => cache.put(request, copy));
    }
    return response;
  });
  event.waitUntil(net.catch(() => {}));
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r) => { if (!settled && r) { settled = true; clearTimeout(timer); resolve(r); } };
    const timer = setTimeout(() => { cached().then(finish); }, NETWORK_WAIT_MS);
    net.then(finish, () => cached().then((hit) => { finish(hit); if (!hit && !settled) { settled = true; clearTimeout(timer); resolve(Response.error()); } }));
  });
}

// Fonts and the animation library: serve from cache, refresh in the background.
function staleWhileRevalidate(request) {
  return caches.open(VERSION).then((cache) =>
    cache.match(request).then((hit) => {
      const refresh = fetch(request)
        .then((response) => { if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone()); return response; })
        .catch(() => hit);
      return hit || refresh;
    })
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request, event));
  } else if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
