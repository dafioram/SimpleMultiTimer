// Bump this when the list of FILES changes. Code updates no longer need a
// bump: pages and scripts are fetched network-first, so new versions are
// picked up on the next load while online.
const CACHE_PREFIX = "multi-timer-";
const CACHE_NAME = CACHE_PREFIX + "v5";

const basePath = self.location.pathname.replace('/sw.js', '');

const FILES = [
    `${basePath}/`,
    `${basePath}/index.html`,
    `${basePath}/history.html`,
    `${basePath}/common.js`,
    `${basePath}/manifest.json`,
    `${basePath}/icons/icon-192.png`,
    `${basePath}/icons/icon-512.png`
];

self.addEventListener("install", event => {
    self.skipWaiting();

    event.waitUntil(
        caches.open(CACHE_NAME)
            // cache: "reload" skips the browser's HTTP cache so we store fresh copies
            .then(cache => cache.addAll(FILES.map(url => new Request(url, { cache: "reload" }))))
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

// Network first: try the server, update the cache, fall back to the cache
// when offline OR when the server answers with an error (e.g. a 404 because
// the site was taken down) so the installed app keeps working.
async function fromCache(request) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
        return cache.match(`${basePath}/index.html`);
    }
}

async function networkFirst(request) {
    let response;
    try {
        response = await fetch(request);
    } catch (err) {
        const cached = await fromCache(request);
        if (cached) return cached;
        throw err;
    }

    if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
        return response;
    }

    // Server reachable but returned an error: prefer our saved copy.
    return (await fromCache(request)) || response;
}

// Cache first for images, which rarely change.
async function cacheFirst(request) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    return cached || fetch(request);
}

self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

    event.respondWith(
        request.destination === "image" ? cacheFirst(request) : networkFirst(request)
    );
});
