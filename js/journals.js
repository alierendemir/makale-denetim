// Atıf yapılan dergilerin TR Dizin ve DOAJ kayıtları.
//
// - DOAJ: https://doaj.org/api/search/journals/issn:XXXX-XXXX (açık arayüz, ISSN ile arama)
// - TR Dizin: https://search.trdizin.gov.tr/api/defaultSearch/journal/ (TR Dizin arama sayfasının kullandığı
//   arayüz). Dergi kaydında dizinde yer aldığı yıllar (journalYear) ve reddedildiği yıllar bulunur.
// Tarayıcı bir kayda ulaşamazsa sonuç "doğrulanamadı" olarak gösterilir ve arama bağlantısı verilir.

import { getJson } from './util.js';
import { proxy } from './dergipark.js';

const TRD = 'https://search.trdizin.gov.tr/api/defaultSearch/journal/';
const normIssn = (s) => String(s || '').toUpperCase().replace(/[^0-9X]/g, '').replace(/^(\d{4})(\d{3}[0-9X])$/, '$1-$2');

/** Doğrulanan sonuçlardan benzersiz dergi listesi çıkarır. */
export function collectJournals(results) {
  const list = [];
  for (const r of results) {
    const m = r?.match;
    if (!m || !/journal-article|^article$/i.test(m.type || '') || !m.issns?.length) continue;
    if (r.issues?.some((i) => ['doi-other', 'mixed'].includes(i.code))) continue;
    const issns = [...new Set(m.issns.map(normIssn).filter((x) => x.length === 9))];
    if (!issns.length) continue;
    let j = list.find((x) => x.issns.some((i) => issns.includes(i)));
    if (!j) {
      j = { name: m.venue || '', issns: [], refs: [], years: [], inDoaj: null };
      list.push(j);
    }
    j.issns = [...new Set([...j.issns, ...issns])];
    j.refs.push(r.ref.id);
    const y = m.year || r.ref.year;
    if (y && !j.years.includes(y)) j.years.push(y);
    if (m.inDoaj != null && j.inDoaj == null) j.inDoaj = m.inDoaj;
  }
  for (const j of list) j.years.sort();
  return list.sort((a, b) => b.refs.length - a.refs.length);
}

async function getVia(url) {
  let r = await getJson(url, { retries: 1, timeout: 15000 });
  if (r.error && proxy.url) {
    const base = proxy.url.replace(/\/+$/, '');
    r = await getJson(`${base}/?url=${encodeURIComponent(url)}`, { retries: 0, timeout: 15000 });
  }
  return r;
}

export async function doajLookup(journal) {
  const issn = journal.issns[0];
  const searchUrl = `https://doaj.org/search/journals?source=${encodeURIComponent(JSON.stringify({ query: { query_string: { query: journal.issns.join(' OR '), default_operator: 'AND' } } }))}`;
  for (const i of journal.issns) {
    const r = await getVia(`https://doaj.org/api/search/journals/issn:${i}`);
    if (r.error) return { status: 'unknown', error: r.error, url: searchUrl };
    const hit = r.data?.results?.[0];
    if (hit) return { status: 'yes', title: hit.bibjson?.title || '', url: `https://doaj.org/toc/${i}` };
  }
  return { status: 'no', url: searchUrl, issn };
}

export function parseTrDizin(data, issns) {
  const hits = data?.hits?.hits || [];
  for (const h of hits) {
    const s = h._source || {};
    const own = [s.issn, s.eissn].map(normIssn);
    if (!own.some((x) => issns.includes(x))) continue;
    const years = (s.journalYear || []).map((y) => Number(y.year)).filter(Boolean).sort((a, b) => a - b);
    const rejected = [...(s.rejectYearList || []), ...(s.lastYearList || []).filter((y) => /RET/i.test(y.processStatus || ''))]
      .map((y) => Number(y.year))
      .filter(Boolean);
    return {
      status: 'yes',
      title: s.title || '',
      years,
      rejected: [...new Set(rejected)].sort((a, b) => a - b),
      active: s.isActive ?? null,
      url: s.id ? `https://search.trdizin.gov.tr/tr/dergi/detay/${s.id}` : null,
    };
  }
  return null;
}

// TR Dizin dergi araması ISSN ile sonuç vermez (13 Aralık 2026'da denendi), dergi adıyla aranır ve
// sonuçlar ISSN ile süzülür.
export async function trDizinLookup(journal) {
  const name = (journal.name || '').trim();
  const searchUrl = `https://search.trdizin.gov.tr/tr/dergi/ara?q=${encodeURIComponent(name || journal.issns[0])}`;
  if (!name) return { status: 'unknown', url: searchUrl };
  const queries = [...new Set([name, name.split(/\s*[:=]\s*/)[0]])].filter((q) => q.length >= 3);
  for (const q of queries) {
    const u = `${TRD}?q=${encodeURIComponent(q)}&order=title-ASC&page=1&limit=20`;
    const r = await getVia(u);
    if (r.error) return { status: 'unknown', error: r.error, url: searchUrl };
    const hit = parseTrDizin(r.data, journal.issns);
    if (hit) return hit;
  }
  return { status: 'no', url: searchUrl };
}

/** Atıf yapılan yılların TR Dizin kapsamına girip girmediği. */
export function trCoverage(tr, years) {
  if (tr?.status !== 'yes' || !tr.years.length) return null;
  const inside = years.filter((y) => tr.years.includes(y));
  const outside = years.filter((y) => !tr.years.includes(y));
  return { inside, outside };
}

export function rangeText(years) {
  if (!years?.length) return '';
  const parts = [];
  let a = years[0];
  let b = a;
  for (const y of years.slice(1)) {
    if (y === b + 1) b = y;
    else {
      parts.push(a === b ? `${a}` : `${a}–${b}`);
      a = b = y;
    }
  }
  parts.push(a === b ? `${a}` : `${a}–${b}`);
  return parts.join(', ');
}

/** Bir dergi için okunur özet satırları. */
export function journalLines(j) {
  const out = [];
  const tr = j.tr;
  if (tr?.status === 'yes') {
    const cov = trCoverage(tr, j.years);
    let t = `TR Dizin: kayıtlı, dizinde yer aldığı yıllar ${rangeText(tr.years) || 'belirtilmemiş'}`;
    if (tr.rejected.length) t += `, reddedildiği yıllar ${rangeText(tr.rejected)}`;
    if (cov?.outside.length) t += `. Atıf yapılan ${cov.outside.join(', ')} yılı dizin kapsamı dışında`;
    else if (cov?.inside.length) t += `. Atıf yapılan yıllar kapsamda`;
    out.push(`${t}.`);
  } else if (tr?.status === 'no') {
    out.push('TR Dizin: kayıt bulunamadı.');
  } else if (tr) {
    out.push(proxy.url ? 'TR Dizin: doğrulanamadı (kayda ulaşılamadı).' : 'TR Dizin: doğrulanamadı. TR Dizin tarayıcıdan doğrudan sorgulanmaya izin vermiyor. "TR Dizin\'de ara" bağlantısından bakabilir ya da Ayarlar\'da ara sunucu adresi tanımlayabilirsiniz.');
  }
  const d = j.doaj;
  if (d?.status === 'yes') out.push('DOAJ: kayıtlı.');
  else if (d?.status === 'no') out.push(j.inDoaj ? 'DOAJ: arayüzde bulunamadı, OpenAlex kaydı DOAJ\'da olduğunu gösteriyor.' : 'DOAJ: kayıtlı değil.');
  else if (d) out.push(j.inDoaj === true ? 'DOAJ: arayüze ulaşılamadı, OpenAlex kaydı DOAJ\'da olduğunu gösteriyor.' : 'DOAJ: doğrulanamadı (kayda ulaşılamadı).');
  return out;
}

/** Dergileri sırayla sorgular. onEach her dergi tamamlandığında çağrılır. */
export async function lookupJournals(list, onEach, limit = 25) {
  for (const j of list.slice(0, limit)) {
    const [tr, doaj] = await Promise.all([trDizinLookup(j), doajLookup(j)]);
    j.tr = tr;
    j.doaj = doaj;
    onEach?.(j);
  }
  return list;
}
