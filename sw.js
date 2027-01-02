// Aynı adreste (alierendemir.github.io) başka uygulamalar da çalıştığı için yalnızca "makale-denetim-" ile başlayan eski önbellekler silinir.
// Uygulama dosyalarını önbelleğe alır, böylece uygulama bağlantı zayıfken de açılır.
// Veri tabanı sorguları önbelleğe alınmaz, her zaman güncel sonuç istenir.
const CACHE = 'makale-denetim-v1.4.0';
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
  'js/aed-sayac.js',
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
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];
// Ağ bu süre içinde yanıt vermezse sayfa önbellekten açılır. Zayıf bağlantıda boş ekranda beklenmez.
const PAGE_TIMEOUT = 4000;

self.addEventListener('install', (e) => {
  // Dosyalar tek tek alınır. Biri eksik ya da o an ulaşılamaz olsa bile kurulum yarıda kalmaz.
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(ASSETS.map((a) => c.add(new Request(a, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('makale-denetim-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

function store(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return Promise.resolve();
  const copy = res.clone();
  return caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
}

function fromCache(req, isPage) {
  return caches.match(req, { ignoreSearch: true }).then((r) => r || (isPage ? caches.match('index.html').then((i) => i || caches.match('./')) : undefined));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate';
  // Önce ağ (tarayıcı önbelleğini atlayarak), olmazsa önbellek: güncellemeler hemen görünür
  const net = fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }));
  e.waitUntil(net.then((res) => store(req, res), () => {}));

  if (!isPage) {
    e.respondWith(net.catch(() => fromCache(req, false).then((r) => r || Response.error())));
    return;
  }

  e.respondWith(
    new Promise((resolve) => {
      let done = false;
      const give = (r) => {
        if (!done) {
          done = true;
          resolve(r);
        }
      };
      // Süre dolduğunda önbellekte sayfa yoksa ağ yanıtı beklenmeye devam edilir
      const timer = setTimeout(() => fromCache(req, true).then((r) => r && give(r)), PAGE_TIMEOUT);
      net.then(
        (r) => {
          clearTimeout(timer);
          give(r);
        },
        () => {
          clearTimeout(timer);
          fromCache(req, true).then((r) => give(r || Response.error()), () => give(Response.error()));
        },
      );
    }),
  );
});
