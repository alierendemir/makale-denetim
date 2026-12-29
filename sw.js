// Aynı adreste (alierendemir.github.io) başka uygulamalar da çalıştığı için yalnızca "makale-denetim-" ile başlayan eski önbellekler silinir.
// Uygulama dosyalarını önbelleğe alır, böylece uygulama bağlantı zayıfken de açılır.
// Veri tabanı sorguları önbelleğe alınmaz, her zaman güncel sonuç istenir.
const CACHE = 'makale-denetim-v1.3.2';
const ASSETS = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/util.js',
  'js/refparse.js',
  'js/lookup.js',
  'js/score.js',
  'js/dergipark.js',
  'js/pdftext.js',
  'js/intext.js',
  'js/abstracts.js',
  'js/prompt.js',
  'js/viewer.js',
  'js/aed-uygulamalar.js',
  'js/format.js',
  'js/journals.js',
  'js/stats.js',
  'js/docx.js',
  'js/pdfwrite.js',
  'js/stq.js',
  'js/export.js',
  'js/history.js',
  'vendor/pdfjs/pdf.min.mjs',
  'vendor/pdfjs/pdf.worker.min.mjs',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('makale-denetim-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Önce ağ (tarayıcı önbelleğini atlayarak), olmazsa önbellek: güncellemeler hemen görünür
  e.respondWith(
    fetch(new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }))
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))),
  );
});
