// Keeps the app on the device, so it opens without a connection (D-011, D-069).
// VERSION and FILES are written by tools/stamp. A change to any of the files changes VERSION, and
// that is how a device with an old version gets the new one: the new files are all fetched first,
// then they replace the old ones together. tools/shard stamps too; tools/verify checks.
/* stamp */
const VERSION = '170f62cd2fcd';
const FILES = [
  'app/app.js',
  'app/appearance.js',
  'app/backup-row.js',
  'app/backup.js',
  'app/boot.js',
  'app/card.js',
  'app/controls.js',
  'app/data.js',
  'app/drawer.js',
  'app/ending.js',
  'app/expiry.js',
  'app/feed.js',
  'app/geometry.js',
  'app/gestures.js',
  'app/header.js',
  'app/icons.js',
  'app/inbox.js',
  'app/keys.js',
  'app/main.js',
  'app/motion.js',
  'app/note.js',
  'app/pack-pile.js',
  'app/packs-tab.js',
  'app/packs.js',
  'app/pile.js',
  'app/read.js',
  'app/report.js',
  'app/rest.js',
  'app/saved-read.js',
  'app/saved.js',
  'app/stop.js',
  'app/stops.js',
  'app/store.js',
  'app/strip.js',
  'app/surface.js',
  'app/your-feed.js',
  'fonts/instrument-sans-latin-ext.woff2',
  'fonts/instrument-sans-latin.woff2',
  'fonts/young-serif-latin-ext.woff2',
  'fonts/young-serif-latin.woff2',
  'grain/raised-x.png',
  'grain/raised-x2.png',
  'grain/raised-y.png',
  'grain/raised-y2.png',
  'icons/apple-touch-icon-180.png',
  'icons/favicon-32.png',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'index.html',
  'manifest.webmanifest',
  'shards/feed-0.json',
  'shards/feed-1.json',
  'shards/feed-10.json',
  'shards/feed-11.json',
  'shards/feed-12.json',
  'shards/feed-2.json',
  'shards/feed-3.json',
  'shards/feed-4.json',
  'shards/feed-5.json',
  'shards/feed-6.json',
  'shards/feed-7.json',
  'shards/feed-8.json',
  'shards/feed-9.json',
  'shards/manifest.json',
  'styles/card.css',
  'styles/controls.css',
  'styles/drawer.css',
  'styles/feed.css',
  'styles/fonts.css',
  'styles/header.css',
  'styles/packs.css',
  'styles/pile.css',
  'styles/read.css',
  'styles/report.css',
  'styles/saved.css',
  'styles/stop.css',
  'styles/surface.css',
  'styles/tokens.css',
];
/* end of stamp */

const HOME = new URL('./', location.href);
const APP = 'deckameron-app-', SHELL = APP + VERSION;
const READS = 'deckameron-reads';        // the read files, kept across versions (app/data.js uses it too)
const SLOW = 3000;                       // after this, a story that is on the device is good enough
const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);    // edits must show at once

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL)
    .then((cache) => Promise.all(FILES.map(async (file) => {
      // The version goes in the address, so that no cache on the way can answer with the file from
      // before: it would be kept as the new one until the next release.
      const url = new URL(file, HOME), res = await fetch(`${url}?v=${VERSION}`, { cache: 'reload' });
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      await cache.put(url.href, res);
    })))
    .then(() => self.skipWaiting()));
});

// Only caches with these names are touched: on GitHub Pages other apps share the origin.
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith(APP) && name !== SHELL).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== HOME.origin || !url.pathname.startsWith(HOME.pathname)) return;
  const file = url.pathname.slice(HOME.pathname.length) || 'index.html';
  if (/^shards\/read-\d+\.json$/.test(file)) event.respondWith(story(event));
  else if (FILES.includes(file)) event.respondWith(app(request, new URL(file, HOME).href));
});

/** The app's own files: from the device, so a start needs no network. */
async function app(request, url) {
  const kept = () => caches.open(SHELL).then((cache) => cache.match(url, { ignoreVary: true }));
  if (DEV) return fetch(request).catch(async (error) => (await kept()) ?? Promise.reject(error));
  return (await kept()) ?? fetch(request);
}

/** A read file: the newest one when the network answers in time, or else the one on the device. */
async function story(event) {
  const url = event.request.url;
  const cache = await caches.open(READS);
  const kept = await cache.match(url, { ignoreVary: true });
  const fresh = fetch(url, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(url, res.clone()).catch(() => {});       // a full disk must not lose the story
    return res;
  });
  if (!kept) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  const slow = new Promise((ok) => setTimeout(ok, SLOW, kept));
  return Promise.race([fresh.then((res) => (res.ok ? res : kept), () => kept), slow]);
}
