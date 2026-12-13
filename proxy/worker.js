// Makale Denetim için DergiPark aracısı (Cloudflare Worker).
//
// Tarayıcılar, başka bir sitenin sayfasını izin başlığı (CORS) olmadan okumaya izin vermez.
// Bu küçük aracı yalnız dergipark.org.tr, TR Dizin arama arayüzü (search.trdizin.gov.tr) ve DOAJ
// adreslerini getirir ve yanıta izin başlığını ekler. Başka hiçbir siteyi getirmez, bu yüzden açık bir vekil sunucu olarak kötüye kullanılamaz.
//
// Kurulum için depodaki README.md dosyasının "DergiPark aracısı" bölümüne bakın.

const ALLOWED_HOSTS = ['dergipark.org.tr', 'search.trdizin.gov.tr', 'doaj.org'];

// İsterseniz yalnız kendi uygulama adresinizden gelen istekleri kabul edin.
// Örnek: const ALLOWED_ORIGINS = ['https://kullaniciadi.github.io'];
// Boş liste her kaynağa izin verir.
const ALLOWED_ORIGINS = [];

const MAX_BYTES = 40 * 1024 * 1024; // 40 MB

function cors(origin) {
  const allow = !ALLOWED_ORIGINS.length ? '*' : ALLOWED_ORIGINS.includes(origin) ? origin : 'null';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function hostAllowed(u) {
  return u.protocol === 'https:' && ALLOWED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const headers = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return new Response('Yalnız GET desteklenir', { status: 405, headers });
    if (ALLOWED_ORIGINS.length && origin && !ALLOWED_ORIGINS.includes(origin)) {
      return new Response('Bu kaynaktan erişime izin yok', { status: 403, headers });
    }

    const target = new URL(request.url).searchParams.get('url');
    let url;
    try {
      url = new URL(target);
    } catch {
      return new Response('Geçerli bir url parametresi gerekli', { status: 400, headers });
    }
    if (!hostAllowed(url)) return new Response('Yalnız dergipark.org.tr, search.trdizin.gov.tr ve doaj.org adresleri getirilir', { status: 403, headers });

    let res;
    try {
      res = await fetch(url.toString(), {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MakaleDenetim/1.0)',
          Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr,en;q=0.8',
        },
        cf: { cacheTtl: 3600, cacheEverything: true },
      });
    } catch (e) {
      return new Response(`DergiPark'a ulaşılamadı: ${e}`, { status: 502, headers });
    }
    // Yönlendirme sonrası da yalnız izinli alan adı kabul edilir
    if (!hostAllowed(new URL(res.url))) return new Response('Yönlendirme izinli alan dışına çıktı', { status: 403, headers });
    const len = Number(res.headers.get('Content-Length') || 0);
    if (len > MAX_BYTES) return new Response('Dosya çok büyük', { status: 413, headers });

    const out = new Headers(headers);
    out.set('Content-Type', res.headers.get('Content-Type') || 'application/octet-stream');
    out.set('Cache-Control', 'public, max-age=3600');
    return new Response(res.body, { status: res.status, headers: out });
  },
};
