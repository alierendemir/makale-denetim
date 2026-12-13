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
    `(${NAME})(?:\\s+(?:ve|and|&)\\s+(${NAME})|(\\s*,\\s*${NAME}\\s+(?:ve|and|&)\\s+${NAME})|(\\s+(?:vd\\.|et al\\.|ve ark(?:\\.|adaşları)|ve diğerleri)))?(?:['’]\\p{L}+)?\\s*\\((${YEAR}(?:\\s*[,/]\\s*${YEAR})*)(?:\\s*[:,]\\s*[^)]{0,30})?\\)`,
    'gu',
  );
  while ((m = narrRe.exec(text))) {
    const surname = m[1].replace(/['’]\p{L}+$/u, '');
    if (isStopName(surname)) continue;
    const form = m[4] ? 'etal' : m[3] ? 3 : m[2] ? 2 : 1;
    for (const y of m[5].split(/\s*[,/]\s*/)) {
      cites.push({ surname, second: m[2] || null, form, year: y, raw: m[0], offset: m.index, context: context(text, m.index, m[0].length) });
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
  const m = s.match(new RegExp(`^(${NAME})(?:\\s+(?:ve|and|&)\\s+(${NAME})|(\\s*,\\s*${NAME}\\s+(?:ve|and|&)\\s+${NAME})|(\\s+(?:vd\\.|et al\\.|ve ark(?:\\.|adaşları)|ve diğerleri)))?\\s*,?\\s*((?:${YEAR})(?:\\s*[,/]\\s*${YEAR})*)`, 'u'));
  if (!m) return null;
  const surname = m[1];
  if (isStopName(surname)) return null;
  const years = m[5].split(/\s*[,/]\s*/);
  const form = m[4] ? 'etal' : m[3] ? 3 : m[2] ? 2 : 1;
  return { surname, second: m[2] || null, form, year: years[0], years, raw: seg.trim() };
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
 * Dipnotlu atıfları (İSNAD, Chicago) bulur.
 * İlk dipnot: "12 Afet İnan, Piri Reis'in Hayatı ve Eserleri (Ankara: Türk Tarih Kurumu, 2018), 22."
 * Sonraki dipnot: "13 İnan, Piri Reis'in Hayatı ve Eserleri, 34."
 */
export function extractFootnotes(body) {
  const out = [];
  const names = `(?:${NAME})(?:\\s+(?:${NAME}|[A-ZÇĞİÖŞÜ]\\.)){0,4}`;
  const re = new RegExp(`^\\s*(\\d{1,3})[.)]?\\s+(?:(?:bkz|bk|krş|ayrıca bkz|see|cf)\\.?\\s+)?(${names}(?:\\s*[-–]\\s*${names})*(?:\\s+vd\\.)?)\\s*,\\s+(.{4,})$`, 'iu');
  let offset = 0;
  for (const line of String(body).split('\n')) {
    const m = line.match(re);
    const here = offset;
    offset += line.length + 1;
    if (!m) continue;
    const who = m[2];
    const rest = m[3].trim();
    if (/^(a\.\s?g\.\s?[em]|age|agm|a\.\s?y\.|ibid|aynı (yer|eser))/i.test(rest) || /^(ibid|a\.g\.e)/i.test(who)) continue;
    const ym = rest.match(/\([^()]*?\b(1[5-9]\d\d|20\d\d)\b[^()]*\)/);
    const quoted = rest.match(/^["“](.+?)["”]/);
    if (!ym && !quoted && !/,\s*\d{1,4}(?:\s*[-–]\s*\d{1,4})?\.?$/.test(rest)) continue;
    const authors = who.replace(/\s+vd\.$/, '').split(/\s*[-–]\s*/);
    const first = authors[0].trim().split(/\s+/);
    const surname = first[first.length - 1];
    if (isStopName(surname)) continue;
    const second = authors[1] ? authors[1].trim().split(/\s+/).pop() : null;
    out.push({
      surname,
      second,
      form: /vd\.$/.test(who) ? 'etal' : authors.length,
      year: ym ? ym[1] : null,
      title: quoted ? quoted[1] : rest.split(/\s*[,(]/)[0],
      raw: line.trim(),
      footnote: Number(m[1]),
      short: !ym && first.length === 1,
      offset: here,
      context: line.trim(),
    });
  }
  return out;
}

/** Kaynakçada aynı yazarın aynı yıla ait birden çok eseri a, b ekiyle ayrılmamışsa bulur. */
export function sameYearClashes(refs) {
  const g = new Map();
  for (const r of refs) {
    if (!r.authors?.[0] || !r.year) continue;
    const k = `${fold(r.authors[0])}|${r.year}`;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  return [...g.values()].filter((l) => l.length > 1 && new Set(l.map((r) => r.yearSuffix || '')).size < l.length);
}

/**
 * Metindeki yazar sayısı kaynakçadakiyle uyuşuyor mu (APA 7 ve İSNAD: bir ya da iki yazarın hepsi anılır,
 * üç ve daha fazla yazarda ilk yazar ve "vd." yazılır).
 */
function authorFormIssue(c, r) {
  const n = r.etal ? Math.max(3, r.authors.length) : r.authors.length;
  if (!n) return null;
  const key = (x) => fold(x).replace(/[^a-z]/g, '');
  if (c.form === 2 && c.second && r.authors[1] && key(c.second) !== key(r.authors[1]) && !r.authors.slice(1).some((a) => key(a) === key(c.second))) {
    return `metinde ikinci yazar ${c.second}, kaynakçada ${r.authors[1]}`;
  }
  if (c.form === 'etal' && n <= 2) return `metinde "vd." kullanılmış, kaynakçada ${n === 1 ? 'tek' : 'iki'} yazar var`;
  if (c.form === 1 && n === 2) return `kaynakçada iki yazar var, metinde yalnız ${c.surname} anılmış`;
  if (c.form === 1 && n >= 3) return `kaynakçada ${r.etal ? 'üç ya da daha fazla' : n} yazar var, metinde "vd." eklenmemiş`;
  if ((c.form === 2 || c.form === 3) && n >= 3 && !r.etal) return `kaynakçada ${n} yazar var, üç ve daha fazla yazarda ilk yazar ve "vd." yazılır`;
  return null;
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
  const authorForm = [];
  let matched = 0;
  for (const c of cites) {
    const list = bySurname.get(key(c.surname)) || findLoose(bySurname, key(c.surname));
    if (!list || !list.length) {
      missing.push(c);
      continue;
    }
    let hit;
    if (!c.year) {
      // Kısa dipnotta yıl yoktur: soyadı ve başlığın başıyla eşleştirilir
      const t = key(c.title || '').slice(0, 14);
      hit = list.length === 1 ? list[0] : list.find((r) => t && key(r.title || '').startsWith(t)) || list[0];
    } else {
      const y = Number(c.year.slice(0, 4));
      hit = list.find((r) => r.year === y && (!c.year[4] || !r.yearSuffix || r.yearSuffix === c.year[4]));
    }
    if (hit) {
      cited.add(hit.id);
      matched++;
      if (!c.short) {
        const f = authorFormIssue(c, hit);
        if (f) authorForm.push({ cite: c, ref: hit, text: f });
      }
    } else {
      yearMismatch.push({ cite: c, refYears: list.map((r) => r.year).filter(Boolean) });
      list.forEach((r) => cited.add(r.id));
    }
  }
  const uncited = refs.filter((r) => !cited.has(r.id) && r.authors?.length);
  return { missing: groupCites(missing), uncited, yearMismatch: groupMismatch(yearMismatch), authorForm: groupForm(authorForm), sameYear: sameYearClashes(refs), matched, total: cites.length };
}

function findLoose(map, k) {
  // Kurumsal yazarlar ya da çok kelimeli soyadları için gevşek eşleşme
  for (const [mk, list] of map) if (k.length >= 4 && (mk.startsWith(k) || k.startsWith(mk))) return list;
  return null;
}

function groupCites(list) {
  const g = new Map();
  for (const c of list) {
    const k = `${fold(c.surname)}|${c.year || ''}`;
    if (!g.has(k)) g.set(k, { surname: c.surname, year: c.year, footnote: c.footnote, count: 0, examples: [] });
    const e = g.get(k);
    e.count++;
    if (e.examples.length < 2) e.examples.push(c);
  }
  return [...g.values()];
}

function groupForm(list) {
  const g = new Map();
  for (const x of list) {
    const k = `${x.ref.id}|${x.text}`;
    if (!g.has(k)) g.set(k, { ...x, count: 0 });
    g.get(k).count++;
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
