// Gym Tracker service worker.
// WHEN FILES ARE ADDED, RENAMED OR REMOVED under src/ or assets/: update the
// PRECACHE list below AND bump CACHE_NAME (e.g. v1 -> v2), then run
// `node scripts/check-precache.mjs`. Changing any cached file's content also
// needs a version bump, otherwise returning users keep the old copy.
const CACHE_NAME = 'gym-tracker-v7';

const PRECACHE = [
  './',
  'index.html',
  'manifest.json',
  'assets/fonts/Inter.woff2',
  'assets/fonts/SpaceGrotesk.woff2',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'assets/mascot/bodybuilder.png',
  'src/logic/backup.js',
  'src/logic/days.js',
  'src/logic/exercises.js',
  'src/logic/history.js',
  'src/logic/ids.js',
  'src/logic/lastTime.js',
  'src/logic/meals.js',
  'src/logic/records.js',
  'src/logic/routines.js',
  'src/logic/settings.js',
  'src/logic/timer.js',
  'src/logic/validate.js',
  'src/logic/version.js',
  'src/logic/water.js',
  'src/logic/workouts.js',
  'src/storage.js',
  'src/ui/actions.js',
  'src/ui/app.js',
  'src/ui/backup.js',
  'src/ui/calories.js',
  'src/ui/data.js',
  'src/ui/dialogs.js',
  'src/ui/dom.js',
  'src/ui/food.js',
  'src/ui/history.js',
  'src/ui/library.js',
  'src/ui/mascot.js',
  'src/ui/restTimer.js',
  'src/ui/routines.js',
  'src/ui/screens.css',
  'src/ui/styles.css',
  'src/ui/sw-register.js',
  'src/ui/today.js',
  'src/ui/workout.js',
];

const scopeUrl = (path) => new URL(path, self.registration.scope).href;
const INDEX_URL = scopeUrl('index.html');

// No skipWaiting: a new worker waits until every old tab is closed, so one
// session never mixes old and new files. The cache is fully filled before
// this worker can activate.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(PRECACHE.map((p) => new Request(scopeUrl(p), { cache: 'reload' })))
    )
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === 'navigate') {
          const index = await cache.match(INDEX_URL);
          if (index) return index;
        }
        throw err;
      }
    })
  );
});
