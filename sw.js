// アプリ本体をキャッシュして、オフラインでも動くようにする。
// 注意: アプリのファイルを直したら、必ず VERSION の数字を上げること。

const VERSION = 6;
// 同じ公開先に別のアプリがあっても消さないように、名前の先頭をそろえる
const PREFIX = 'eitango-';
const CACHE = `${PREFIX}v${VERSION}`;

const FILES = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/backup.js',
  './js/csv.js',
  './js/db.js',
  './js/dom.js',
  './js/highlight.js',
  './js/quiz.js',
  './js/settings.js',
  './js/speech.js',
  './js/srs.js',
  './js/stats.js',
  './js/study.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // ブラウザの古いキャッシュを使わず、取り直して保存する
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true }))
      .then((cached) => cached ?? fetch(request)),
  );
});
