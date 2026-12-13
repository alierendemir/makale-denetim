// Makaleye 1-5 arası puan verir. 5: kayda değer sorun yok, 1: ağır sorunlar.
// Puan otomatik bir ön taramadır ve insan denetiminin yerini tutmaz.

import { normalizeForDupes } from './lookup.js';

export const WEIGHTS = { serious: 1, moderate: 0.45, minor: 0.1, info: 0 };

// Yalnız bilgi veren notlar puanı düşürmez: kitabın başka baskısı, bir yıllık çevrim içi ve basılı farkı,
// veri tabanlarında eksik olabilecek Türkçe yayınlar, kitaplar, tezler ve web kaynakları.
export const NEUTRAL = new Set(['year-edition', 'year1', 'book', 'notfound-tr', 'thesis', 'web', 'chapter-book', 'doi-suggest', 'reprint', 'corrected']);

/** Kaynak sonuçları ve isteğe bağlı ek bulgulardan puan hesaplar. */
export function scoreArticle(results, extraFindings = []) {
  const n = results.length;
  const counts = { ok: 0, warn: 0, problem: 0, unverified: 0 };
  let weight = 0;
  let serious = 0;
  let retracted = 0;
  for (const r of results) {
    counts[r.status] = (counts[r.status] || 0) + 1;
    // Her kaynak en fazla 1 puanlık ağırlık taşır
    let w = 0;
    for (const i of r.issues) {
      if (!NEUTRAL.has(i.code)) w += WEIGHTS[i.severity] || 0;
      if (i.severity === 'serious') serious++;
      if (i.code === 'retracted') retracted++;
    }
    weight += Math.min(w, 1);
  }
  // Metin içi atıf ve özet bulguları
  let extra = 0;
  for (const f of extraFindings) extra += WEIGHTS[f.severity] || 0;
  const denom = Math.max(n, 10);
  const rate = (weight + Math.min(extra, denom * 0.5)) / denom;

  let score;
  if (rate < 0.03) score = 5;
  else if (rate < 0.08) score = 4;
  else if (rate < 0.18) score = 3;
  else if (rate < 0.35) score = 2;
  else score = 1;
  if (serious >= 3) score = Math.min(score, 3);
  if (serious >= 6) score = Math.min(score, 2);
  if (retracted) score = Math.min(score, 4);
  if (!n) score = null;

  return { score, rate, counts, serious, retracted, total: n, label: score ? LABELS[score] : 'Kaynak bulunamadı' };
}

export const LABELS = {
  5: 'Kayda değer bir sorun görünmüyor',
  4: 'Küçük sorunlar var',
  3: 'Dikkat gerektiren sorunlar var',
  2: 'Ciddi sorunlar var',
  1: 'Ağır sorunlar var',
};

/** Kaynakçada aynı yayının iki kez yer alıp almadığını bulur. */
export function findDuplicates(refs) {
  const seen = new Map();
  const dupes = [];
  for (const r of refs) {
    const key = r.doi ? `doi:${r.doi.toLowerCase()}` : normalizeForDupes(r);
    if (!key || key.length < 12) continue;
    if (seen.has(key)) dupes.push([seen.get(key), r.id]);
    else seen.set(key, r.id);
  }
  return dupes;
}
