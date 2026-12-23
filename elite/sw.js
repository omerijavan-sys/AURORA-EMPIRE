// PrimeGram Elite: keeps the app's own files on the phone so it opens fast and works on a bad connection.
// Only Elite's files are kept. Posts, photos and messages always come from the network.
const CACHE = 'elite-v15';
const SHELL = ['./', './index.html', './elite.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-48.png',
  './ai.js',  './alerts.js',  './api.js',  './badge.js',  './autoplay.js',  './app.js',  './create.js',  './feed.js',  './manage.js',  './messages.js',  './prefs.js',  './profile.js',  './reels.js',  './search.js',  './settings.js',  './stories.js',  './storypost.js',  './wallet.js',  './video.js',  './highlights.js', './tags.js', './privacy.js', './closefriends.js', './sound.js', './music.js', './gallery.js',
  '/compat.js', // the site-wide fill-ins for older phones, kept so Elite still starts offline
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('elite-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// App files: network first, so a new version shows at once; the kept copy is used when offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const mine = url.pathname.startsWith(new URL('./', location).pathname) || url.pathname === '/compat.js';
  if (e.request.method !== 'GET' || url.origin !== location.origin || !mine) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
