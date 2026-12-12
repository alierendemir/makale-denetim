// Ortak yardımcılar: metin normalleştirme, benzerlik ölçüleri, ağ istekleri.

const TR_FOLD = {
  'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g',
  'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c',
  'â': 'a', 'Â': 'a', 'î': 'i', 'Î': 'i', 'û': 'u', 'Û': 'u',
};

/** Türkçe karakterleri ve aksanları sadeleştirip küçük harfe çevirir. */
export function fold(s) {
  if (!s) return '';
  let out = String(s).replace(/[ıİşŞğĞüÜöÖçÇâÂîÎûÛ]/g, (c) => TR_FOLD[c] || c);
  out = out.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  return out.toLowerCase();
}

const STOP = new Set([
  'the', 'a', 'an', 'of', 'and', 'in', 'on', 'for', 'to', 'with', 'from', 'by', 'at', 'as', 'its',
  've', 'ile', 'bir', 'bu', 'da', 'de', 'icin', 'uzerine', 'olarak', 'ya', 'veya', 'ki',
]);

/** Başlık karşılaştırması için anlamlı kelimeler. */
export function tokens(s) {
  return fold(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Kelime kümesi üzerinden Dice benzerliği (0-1). */
export function dice(a, b) {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return (2 * inter) / (A.size + B.size);
}

/**
 * Başlık benzerliği. Alt başlıkların bir tarafta eksik olabileceğini hesaba katar:
 * kısa başlığın kelimelerinin büyük kısmı uzun başlıkta geçiyorsa yüksek puan verir.
 */
export function titleSim(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.length || !B.length) return 0;
  const d = dice(a, b);
  const [short, long] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)];
  let hit = 0;
  for (const w of short) if (long.has(w)) hit++;
  const containment = short.length >= 3 ? hit / short.length : 0;
  return Math.max(d, containment * 0.95);
}

/** Yazar soyadlarını karşılaştırır, referanstaki soyadlarının kayıtta bulunma oranını döndürür. */
export function authorOverlap(refSurnames, recordNames) {
  if (!refSurnames?.length || !recordNames?.length) return null;
  const recTokens = new Set();
  for (const n of recordNames) for (const t of fold(n).split(/[^a-z]+/)) if (t.length > 1) recTokens.add(t);
  let hit = 0;
  for (const s of refSurnames) {
    const parts = fold(s).split(/[^a-z]+/).filter((p) => p.length > 1);
    if (parts.some((p) => recTokens.has(p))) hit++;
  }
  return hit / refSurnames.length;
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Aynı anda en fazla `limit` işi çalıştırır. */
export async function pool(items, limit, worker, onEach) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = await worker(items[i], i);
      } catch (e) {
        results[i] = { error: String(e?.message || e) };
      }
      onEach?.(results[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

/** Sunucu başına basit hız sınırlayıcı. */
const lastCall = new Map();
const GAP = { 'api.semanticscholar.org': 1100, 'api.openalex.org': 150, 'api.crossref.org': 120, 'www.googleapis.com': 250, 'openlibrary.org': 400 };

/**
 * JSON getirir. 429 ve geçici hatalarda bir kez yeniden dener.
 * `fetchImpl` testlerde sahte yanıt vermek için değiştirilebilir.
 */
export const net = { fetchImpl: (...a) => fetch(...a) };

export async function getJson(url, { retries = 1, timeout = 20000 } = {}) {
  const host = new URL(url).host;
  const gap = GAP[host] || 0;
  const wait = (lastCall.get(host) || 0) + gap - Date.now();
  lastCall.set(host, Date.now() + Math.max(wait, 0));
  if (wait > 0) await sleep(wait);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await net.fetchImpl(url, { signal: ctrl?.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return { notFound: true };
    if ((res.status === 429 || res.status >= 500) && retries > 0) {
      await sleep(res.status === 429 ? 2500 : 1200);
      return getJson(url, { retries: retries - 1, timeout });
    }
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return { data: await res.json() };
  } catch (e) {
    if (retries > 0) {
      await sleep(1000);
      return getJson(url, { retries: retries - 1, timeout });
    }
    return { error: e?.name === 'AbortError' ? 'zaman aşımı' : String(e?.message || e) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function currentYear() {
  return new Date().getFullYear();
}
