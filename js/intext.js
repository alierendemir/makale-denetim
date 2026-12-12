// Metin içi atıfları (Yazar, Yıl) bulur ve kaynakçayla eşleştirir.

import { fold } from './util.js';

const NAME = "[A-ZÇĞİÖŞÜÂÎÛ][A-Za-zÇĞİÖŞÜçğıöşüâîûéèáàíóúñ'’\\-]+";
const YEAR = '(?:1[5-9]\\d\\d|20\\d\\d)[a-z]?';

/** Parantez içi ve anlatı biçimindeki atıfları çıkarır. */
export function extractCitations(body) {
  const cites = [];
  const text = String(body).replace(/\s*\n\s*/g, ' ');

  // Parantez içi: (Bourdieu, 1986: 45; Arık ve Akboğa, 2017) (Smith vd., 2019) (Weber 1905/2011)
  const parenRe = /\(([^()]{3,400}?)\)/g;
  let m;
  while ((m = parenRe.exec(text))) {
    const inner = m[1];
    if (!new RegExp(YEAR).test(inner)) continue;
    for (const seg of inner.split(/;\s*/)) {
      const c = parseCitationSegment(seg);
      if (c) cites.push({ ...c, offset: m.index, context: context(text, m.index, m[0].length) });
    }
  }

  // Anlatı biçimi: Bourdieu (1986), Arık ve Akboğa (2017: 12), Smith vd. (2019)
  const narrRe = new RegExp(
    `(${NAME})(?:\\s+(?:ve|and|&)\\s+(${NAME})|\\s*,\\s*${NAME}\\s+(?:ve|and|&)\\s+${NAME}|\\s+(?:vd\\.|et al\\.|ve ark\\.|ve diğerleri))?(?:['’]\\p{L}+)?\\s*\\((${YEAR}(?:\\s*[,/]\\s*${YEAR})*)(?:\\s*[:,]\\s*[^)]{0,30})?\\)`,
    'gu',
  );
  while ((m = narrRe.exec(text))) {
    const surname = m[1].replace(/['’]\p{L}+$/u, '');
    if (isStopName(surname)) continue;
    for (const y of m[3].split(/\s*[,/]\s*/)) {
      cites.push({ surname, second: m[2] || null, year: y, raw: m[0], offset: m.index, context: context(text, m.index, m[0].length) });
    }
  }
  return dedupe(cites);
}

const STOP_NAMES = new Set(['tablo', 'table', 'şekil', 'sekil', 'figure', 'grafik', 'ek', 'bkz', 'akt', 'aktaran', 'see', 'cf', 'yıl', 'yil', 'sayı', 'cilt', 'tüik', 'türkiye', 'ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'madde', 'kanun', 'law', 'article']);
function isStopName(s) {
  return STOP_NAMES.has(String(s).toLocaleLowerCase('tr'));
}

function parseCitationSegment(seg) {
  const s = seg.trim().replace(/^(bkz\.|akt\.|aktaran|see|cf\.|e\.g\.,?|örn\.,?|ayrıca bkz\.)\s*/i, '');
  const m = s.match(new RegExp(`^(${NAME})(?:\\s+(?:ve|and|&)\\s+(${NAME})|\\s*,\\s*${NAME}\\s+(?:ve|and|&)\\s+${NAME}|\\s+(?:vd\\.|et al\\.|ve ark\\.|ve diğerleri))?\\s*,?\\s*((?:${YEAR})(?:\\s*[,/]\\s*${YEAR})*)`, 'u'));
  if (!m) return null;
  const surname = m[1];
  if (isStopName(surname)) return null;
  const years = m[3].split(/\s*[,/]\s*/);
  return { surname, second: m[2] || null, year: years[0], years, raw: seg.trim() };
}

function context(text, i, len) {
  return text.slice(Math.max(0, i - 90), Math.min(text.length, i + len + 60)).trim();
}

function dedupe(cites) {
  const seen = new Set();
  return cites.filter((c) => {
    const k = `${c.offset}|${fold(c.surname)}|${c.year}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Atıfları kaynakçayla eşleştirir.
 * refs: parseReference çıktıları. Dönen: { missing[], uncited[], yearMismatch[], matched }
 */
export function matchCitations(cites, refs) {
  const key = (s) => fold(s).replace(/[^a-z]/g, '');
  const bySurname = new Map();
  for (const r of refs) {
    const first = r.authors?.[0];
    if (!first) continue;
    const k = key(first);
    if (!bySurname.has(k)) bySurname.set(k, []);
    bySurname.get(k).push(r);
  }
  const cited = new Set();
  const missing = [];
  const yearMismatch = [];
  let matched = 0;
  for (const c of cites) {
    const list = bySurname.get(key(c.surname)) || findLoose(bySurname, key(c.surname));
    if (!list || !list.length) {
      missing.push(c);
      continue;
    }
    const y = Number(c.year.slice(0, 4));
    const hit = list.find((r) => r.year === y && (!c.year[4] || !r.yearSuffix || r.yearSuffix === c.year[4]));
    if (hit) {
      cited.add(hit.id);
      matched++;
    } else {
      yearMismatch.push({ cite: c, refYears: list.map((r) => r.year).filter(Boolean) });
      list.forEach((r) => cited.add(r.id));
    }
  }
  const uncited = refs.filter((r) => !cited.has(r.id) && r.authors?.length);
  return { missing: groupCites(missing), uncited, yearMismatch: groupMismatch(yearMismatch), matched, total: cites.length };
}

function findLoose(map, k) {
  // Kurumsal yazarlar ya da çok kelimeli soyadları için gevşek eşleşme
  for (const [mk, list] of map) if (k.length >= 4 && (mk.startsWith(k) || k.startsWith(mk))) return list;
  return null;
}

function groupCites(list) {
  const g = new Map();
  for (const c of list) {
    const k = `${fold(c.surname)}|${c.year}`;
    if (!g.has(k)) g.set(k, { surname: c.surname, year: c.year, count: 0, examples: [] });
    const e = g.get(k);
    e.count++;
    if (e.examples.length < 2) e.examples.push(c);
  }
  return [...g.values()];
}

function groupMismatch(list) {
  const g = new Map();
  for (const x of list) {
    const k = `${fold(x.cite.surname)}|${x.cite.year}`;
    if (!g.has(k)) g.set(k, { ...x, count: 0 });
    g.get(k).count++;
  }
  return [...g.values()];
}

/** Numaralı atıf biçimi ([1], [2-4]) kullanılıyor mu? */
export function numericCitationCheck(body, refCount) {
  const nums = [...String(body).matchAll(/\[(\d{1,3})(?:\s*[-–,]\s*(\d{1,3}))*\]/g)].map((m) => Number(m[1]));
  if (nums.length < 5) return null;
  const max = Math.max(...nums);
  return { used: true, max, beyond: max > refCount ? max : null };
}
