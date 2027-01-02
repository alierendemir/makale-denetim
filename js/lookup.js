// Her kaynağı ücretsiz ve üyelik istemeyen açık veri tabanlarında arar:
// OpenAlex, Crossref ve Semantic Scholar. Kitaplar için Google Books ve Open Library'ye de bakar.
// Bulunan kaydı künyeyle karşılaştırır.

import { getJson, titleSim, authorOverlap, currentYear, fold } from './util.js';
import { publisherOf } from './refparse.js';

const OA = 'https://api.openalex.org';
const CR = 'https://api.crossref.org';
const S2 = 'https://api.semanticscholar.org/graph/v1';
const GB = 'https://www.googleapis.com/books/v1/volumes';
const OL = 'https://openlibrary.org/search.json';

export const settings = { openalexKey: '', googleBooksKey: '' };

// Google Books anahtarsız kullanımda ortak bir sınıra takılabilir. Sınır dolduysa oturum boyunca atlanır.
export const gbState = { blocked: false };

function oaUrl(path, params = {}) {
  const u = new URL(OA + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (settings.openalexKey) u.searchParams.set('api_key', settings.openalexKey);
  return u.toString();
}

/** Başlıktaki çevirmen, tez türü gibi parantez içi eklentileri atar. */
export function cleanTitle(t) {
  return String(t || '')
    .replace(/\((?:[^()]*?(?:çev|haz|ed|eds|trans|tez|thesis|dissertation|yayımlanmamış|basılmamış|unpublished)[^()]*)\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---- Kayıt biçimlerini ortak yapıya çevirme ----

export function fromOpenAlex(w) {
  if (!w) return null;
  return {
    source: 'OpenAlex',
    id: w.id,
    title: (w.title || w.display_name || '').replace(/^\s*(RETRACTED|WITHDRAWN)\s*:\s*/i, ''),
    year: w.publication_year || null,
    authors: (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean),
    orcids: (w.authorships || [])
      .map((a) => (a.author?.orcid ? { name: a.author.display_name, orcid: a.author.orcid } : null))
      .filter(Boolean),
    doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : null,
    venue: w.primary_location?.source?.display_name || '',
    type: w.type || '',
    retracted: !!w.is_retracted,
    issns: [...new Set([w.primary_location?.source?.issn_l, ...(w.primary_location?.source?.issn || [])].filter(Boolean))],
    inDoaj: w.primary_location?.source?.is_in_doaj ?? null,
    url: w.doi || w.id,
    pdfUrl: w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || null,
    landingUrl: w.primary_location?.landing_page_url || null,
    volume: w.biblio?.volume || '',
    issue: w.biblio?.issue || '',
    pages: [w.biblio?.first_page, w.biblio?.last_page].filter(Boolean).join('-'),
  };
}

export function fromCrossref(it) {
  if (!it) return null;
  const year =
    it.issued?.['date-parts']?.[0]?.[0] ||
    it['published-print']?.['date-parts']?.[0]?.[0] ||
    it['published-online']?.['date-parts']?.[0]?.[0] ||
    it.created?.['date-parts']?.[0]?.[0] ||
    null;
  return {
    source: 'Crossref',
    id: it.DOI,
    title: [...(it.title || []), ...(it.subtitle || [])].join(': ').replace(/^\s*(RETRACTED|WITHDRAWN)\s*:\s*/i, ''),
    altTitles: [...(it['original-title'] || []), ...(it['short-title'] || []), ...(it.title || []).slice(1)],
    year,
    authors: (it.author || it.editor || []).map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean),
    orcids: (it.author || [])
      .filter((a) => a.ORCID)
      .map((a) => ({ name: [a.given, a.family].filter(Boolean).join(' '), orcid: a.ORCID })),
    doi: it.DOI || null,
    venue: (it['container-title'] || [])[0] || it.publisher || '',
    type: it.type || '',
    // Geri çekme, düzeltme ve kaygı bildirimleri "updated-by" alanında durur. Crossref bu alana
    // Retraction Watch veri tabanındaki kayıtları da ekler (source: "retraction-watch").
    updates: crossrefUpdates(it['updated-by']),
    retracted: crossrefUpdates(it['updated-by']).some((u) => RETRACTION_TYPES.has(u.type)),
    issns: it.ISSN || [],
    authorsStruct: (it.author || []).map((a) => ({ given: a.given || '', family: a.family || a.name || '' })),
    url: it.DOI ? `https://doi.org/${it.DOI}` : it.URL,
    volume: it.volume || '',
    issue: it.issue || '',
    pages: it.page || '',
  };
}

export const RETRACTION_TYPES = new Set(['retraction', 'withdrawal', 'removal', 'partial_retraction']);
export const CORRECTION_TYPES = new Set(['correction', 'erratum', 'corrigendum', 'addendum', 'clarification']);

function crossrefUpdates(list) {
  return (list || [])
    .filter((u) => u && u.type)
    .map((u) => ({
      type: String(u.type).toLowerCase(),
      doi: u.DOI || null,
      label: u.label || '',
      source: u.source || '',
      date: (u.updated?.['date-parts']?.[0] || []).filter(Boolean),
    }));
}

const UPDATE_NAMES = {
  retraction: 'geri çekilmiş',
  partial_retraction: 'kısmen geri çekilmiş',
  withdrawal: 'yayından kaldırılmış (withdrawn)',
  removal: 'yayından kaldırılmış',
  expression_of_concern: 'hakkında kaygı bildirimi (expression of concern) yayımlanmış',
  correction: 'düzeltme almış',
  erratum: 'düzeltme (erratum) almış',
  corrigendum: 'düzeltme (corrigendum) almış',
  addendum: 'ek (addendum) almış',
  clarification: 'açıklama almış',
};

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function trDate(parts) {
  const [y, m, d] = parts || [];
  if (!y) return '';
  if (!m) return String(y);
  return `${d ? `${d} ` : ''}${MONTHS[m - 1]} ${y}`;
}

/** Crossref "updated-by" kayıtlarından okunur bulgular üretir. */
export function updateIssues(updates) {
  const out = [];
  const seen = new Set();
  for (const u of updates || []) {
    const k = `${u.type}|${(u.doi || '').toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const name = UPDATE_NAMES[u.type] || `güncelleme (${u.type}) almış`;
    const when = trDate(u.date);
    const src = u.source === 'retraction-watch' ? 'Retraction Watch verisi, Crossref üzerinden' : 'yayıncının Crossref kaydı';
    const notice = u.doi ? ` Bildirim: https://doi.org/${u.doi}` : '';
    const sentence = `Atıf yapılan yayın ${when ? `${when} tarihinde ` : ''}${name} (${src}).${notice}`;
    if (RETRACTION_TYPES.has(u.type)) {
      out.push({ severity: 'serious', code: 'retracted', text: `${sentence} Makalede bu durum belirtilmiyorsa atıf sorunludur.`, link: u.doi });
    } else if (u.type === 'expression_of_concern') {
      out.push({ severity: 'moderate', code: 'concern', text: `${sentence} Bulguları kullanılırken bu bildirim göz önünde tutulmalıdır.`, link: u.doi });
    } else if (CORRECTION_TYPES.has(u.type)) {
      out.push({ severity: 'info', code: 'corrected', text: `${sentence} Atıf yapılan bilgi düzeltilen kısımdaysa düzeltmeye de atıf yapılabilir.`, link: u.doi });
    }
  }
  // Aynı yayında hem geri çekme hem düzeltme varsa önce geri çekme gösterilir
  return out.sort((a, b) => ['serious', 'moderate', 'info'].indexOf(a.severity) - ['serious', 'moderate', 'info'].indexOf(b.severity));
}

export function fromS2(p) {
  if (!p) return null;
  return {
    source: 'Semantic Scholar',
    id: p.paperId,
    title: p.title || '',
    year: p.year || null,
    authors: (p.authors || []).map((a) => a.name).filter(Boolean),
    orcids: [],
    doi: p.externalIds?.DOI || null,
    venue: p.venue || '',
    type: '',
    retracted: false,
    url: p.paperId ? `https://www.semanticscholar.org/paper/${p.paperId}` : null,
  };
}

export function fromGoogleBooks(v) {
  const i = v?.volumeInfo;
  if (!i?.title) return null;
  const y = parseInt(String(i.publishedDate || '').slice(0, 4), 10);
  return {
    source: 'Google Books',
    id: v.id,
    title: [i.title, i.subtitle].filter(Boolean).join(': '),
    year: Number.isFinite(y) ? y : null,
    authors: i.authors || [],
    orcids: [],
    doi: null,
    venue: i.publisher || '',
    type: 'book',
    isbns: (i.industryIdentifiers || []).filter((x) => /ISBN/.test(x.type)).map((x) => x.identifier),
    retracted: false,
    url: v.id ? `https://books.google.com/books?id=${encodeURIComponent(v.id)}` : null,
  };
}

export function fromOpenLibrary(d, refYear) {
  if (!d?.title) return null;
  // Open Library bir eserin bütün baskılarının yıllarını verir, künyedeki yıla en yakın olanı alınır
  const years = (d.publish_year || []).filter(Number.isFinite);
  let year = d.first_publish_year || null;
  if (refYear && years.length) year = years.reduce((a, b) => (Math.abs(b - refYear) < Math.abs(a - refYear) ? b : a));
  return {
    source: 'Open Library',
    id: d.key,
    title: [d.title, d.subtitle].filter(Boolean).join(': '),
    year,
    authors: d.author_name || [],
    orcids: [],
    doi: null,
    venue: (d.publisher || [])[0] || '',
    publishers: d.publisher || [],
    type: 'book',
    retracted: false,
    url: d.key ? `https://openlibrary.org${d.key}` : null,
  };
}

/** Künyedeki ISBN'i bulur, geçerli uzunlukta değilse boş döner. */
export function extractIsbn(raw) {
  const m = String(raw || '').match(/ISBN(?:-1[03])?\s*:?\s*([0-9Xx][0-9Xx\s-]{8,20}[0-9Xx])/);
  if (!m) return null;
  const d = m[1].replace(/[^0-9Xx]/g, '').toUpperCase();
  return d.length === 10 || d.length === 13 ? d : null;
}

/** Kitap bölümünün yer aldığı kitabın adını künyeden çıkarır. */
export function chapterBookTitle(ref) {
  const raw = ref.raw.replace(/https?:\/\/\S+/g, ' ');
  const pages = '\\((?:ss?|pp?)\\.?\\s*\\d';
  // APA: "A. Kaya (Ed.), Kitap adı içinde (ss. 45-67)" ya da "In A. Brown (Ed.), Book title (pp. 45–67)"
  const apa = raw.match(new RegExp(`\\((?:eds?|ed|haz|der|yay\\. haz)\\.?\\)\\s*,?\\s*(.+?)(?:\\s+içinde)?\\s*${pages}`, 'iu'));
  if (apa) return apa[1].replace(/\s+içinde$/i, '').trim();
  const apa2 = raw.match(new RegExp(`(?:^|[.,]\\s)(?:In|İçinde)\\s*:?\\s*(.+?)\\s*${pages}`, 'u'));
  if (apa2) return apa2[1].replace(/^.*\((?:eds?|ed|haz|der)\.?\)\s*,?\s*/i, '').trim();
  // ISNAD: ayrıştırıcının bulduğu kitap adı
  return ref.container && ref.container.length >= 6 ? ref.container : '';
}

/** Kitap aramasında kullanılacak başlık: kitap bölümünde bölümün değil kitabın adı aranır. */
function bookQuery(ref) {
  const book = ref.type === 'chapter' ? chapterBookTitle(ref) : '';
  const chapter = book.length >= 4;
  const title = cleanTitle(chapter ? book : ref.title).split(/[:.?!]/)[0].trim();
  return { chapter, title, author: chapter ? '' : (ref.authors?.[0] || '').split(/[\s,]+/)[0] };
}

// ---- Tek tek sorgular ----

export async function openAlexByDoi(doi) {
  const r = await getJson(oaUrl(`/works/doi:${encodeURIComponent(doi.toLowerCase())}`));
  if (r.notFound) return { notFound: true };
  if (r.error) return { error: r.error };
  return { record: fromOpenAlex(r.data) };
}

export async function crossrefByDoi(doi) {
  const r = await getJson(`${CR}/works/${encodeURIComponent(doi)}`);
  if (r.notFound) return { notFound: true };
  if (r.error) return { error: r.error };
  const record = fromCrossref(r.data?.message);
  if (record) record.full = true;
  return { record, raw: r.data?.message };
}

export async function dataciteByDoi(doi) {
  const r = await getJson(`https://api.datacite.org/dois/${encodeURIComponent(doi)}`, { retries: 1 });
  if (r.notFound) return { notFound: true };
  if (r.error) return { error: r.error };
  const a = r.data?.data?.attributes;
  if (!a) return { notFound: true };
  return {
    record: {
      source: 'DataCite',
      id: a.doi,
      title: (a.titles || [])[0]?.title || '',
      altTitles: (a.titles || []).slice(1).map((t) => t.title),
      year: a.publicationYear ? Number(a.publicationYear) : null,
      authors: (a.creators || []).map((c) => c.name || [c.givenName, c.familyName].filter(Boolean).join(' ')).filter(Boolean),
      orcids: [],
      doi: a.doi,
      venue: a.publisher?.name || a.publisher || '',
      type: a.types?.resourceTypeGeneral || '',
      retracted: false,
      url: `https://doi.org/${a.doi}`,
    },
  };
}

/** Önce Crossref ve OpenAlex, bulunamazsa DataCite. Satır sonunda kalmış tireli biçimi de dener. */
async function resolveDoi(doi) {
  const tryOne = async (d) => {
    const [oa, cr] = await Promise.all([openAlexByDoi(d), crossrefByDoi(d)]);
    return { oa, cr, doi: d };
  };
  let res = await tryOne(doi);
  if (!res.oa.record && !res.cr.record && res.oa.notFound && res.cr.notFound && /-/.test(doi)) {
    const alt = await tryOne(doi.replace(/-/g, ''));
    if (alt.oa.record || alt.cr.record) res = alt;
  }
  if (!res.oa.record && !res.cr.record) {
    const dc = await dataciteByDoi(res.doi);
    res.dc = dc;
  }
  return res;
}

export async function crossrefSearch(ref) {
  const q = ref.raw.replace(/https?:\/\/\S+/g, '').slice(0, 400);
  const u = new URL(`${CR}/works`);
  u.searchParams.set('query.bibliographic', q);
  u.searchParams.set('rows', '5');
  u.searchParams.set('select', 'DOI,title,subtitle,author,editor,issued,published-print,published-online,created,container-title,publisher,type,URL');
  let r = await getJson(u.toString());
  if (r.error === 'HTTP 400') {
    // Alan seçimi reddedilirse seçim olmadan yeniden dene
    u.searchParams.delete('select');
    r = await getJson(u.toString());
  }
  if (r.error) return { error: r.error };
  return { records: (r.data?.message?.items || []).map(fromCrossref) };
}

export async function openAlexSearch(ref) {
  const title = cleanTitle(ref.title);
  if (title.length < 8) return { records: [] };
  const r = await getJson(oaUrl('/works', { search: title.slice(0, 250), per_page: '5' }));
  if (r.error) return { error: r.error };
  return { records: (r.data?.results || []).map(fromOpenAlex) };
}

export async function s2Match(ref) {
  const title = cleanTitle(ref.title);
  if (title.length < 8) return { records: [] };
  const u = new URL(`${S2}/paper/search/match`);
  u.searchParams.set('query', title.slice(0, 250));
  u.searchParams.set('fields', 'title,year,authors,externalIds,venue');
  const r = await getJson(u.toString(), { retries: 1 });
  if (r.notFound) return { records: [] };
  if (r.error) return { error: r.error };
  return { records: (r.data?.data || []).map(fromS2) };
}

export async function googleBooksSearch(ref) {
  const isbn = extractIsbn(ref.raw);
  const { title, author } = bookQuery(ref);
  const queries = [];
  if (isbn) queries.push(`isbn:${isbn}`);
  if (title.length >= 4) {
    if (author) queries.push(`intitle:${title} inauthor:${author}`);
    queries.push(`intitle:${title}`);
  }
  const records = [];
  for (const q of queries) {
    const u = new URL(GB);
    u.searchParams.set('q', q);
    u.searchParams.set('maxResults', '8');
    u.searchParams.set('printType', 'books');
    if (settings.googleBooksKey) u.searchParams.set('key', settings.googleBooksKey);
    if (gbState.blocked) return { records };
    const r = await getJson(u.toString(), { retries: 0 });
    if (r.error === 'HTTP 429' || r.error === 'HTTP 403') {
      gbState.blocked = true;
      return { records, limited: true };
    }
    if (r.error) return records.length ? { records } : { error: r.error };
    records.push(...(r.data?.items || []).map(fromGoogleBooks).filter(Boolean));
    if (records.length) break;
  }
  return { records };
}

export async function openLibrarySearch(ref) {
  const isbn = extractIsbn(ref.raw);
  const { title, author } = bookQuery(ref);
  const u = new URL(OL);
  if (isbn) u.searchParams.set('isbn', isbn);
  else if (title.length >= 4) {
    u.searchParams.set('title', title);
    if (author) u.searchParams.set('author', author);
  } else return { records: [] };
  u.searchParams.set('limit', '8');
  u.searchParams.set('fields', 'key,title,subtitle,author_name,first_publish_year,publish_year,publisher');
  const r = await getJson(u.toString());
  if (r.error) return { error: r.error };
  return { records: (r.data?.docs || []).map((d) => fromOpenLibrary(d, ref.year)).filter(Boolean) };
}

// ---- Karşılaştırma ----

/** Bir kaydın kaynağa ne kadar uyduğunu ölçer. */
export function compare(ref, rec) {
  const t = cleanTitle(ref.title);
  const titles = [rec.title, ...(rec.altTitles || [])].filter(Boolean);
  // Başlık ayrıştırılamadıysa ya da yanlış ayrıştırıldıysa kayıt başlığının kelimelerini ham künyede de ara
  const rawText = ref.raw.replace(/https?:\/\/\S+/g, ' ');
  // Kayıtta alt başlık yoksa künyedeki ana başlıkla da karşılaştır ("Modern mahrem: Medeniyet ve örtünme" ile "Modern mahrem")
  const tMain = t.includes(':') ? t.split(':')[0].trim() : '';
  const tSim = Math.max(
    0,
    ...titles.map((x) =>
      Math.max(
        t.length >= 8 ? titleSim(t, x) : 0,
        titleSim(x, rawText) * 0.9,
        tMain.length >= 6 && !x.includes(':') ? titleSim(tMain, x) * 0.97 : 0,
      ),
    ),
  );
  const au = authorOverlap(ref.authors, rec.authors);
  const yd = ref.year && rec.year ? Math.abs(ref.year - rec.year) : null;
  let score = tSim;
  if (au !== null) score = score * 0.75 + au * 0.25;
  if (yd !== null) score -= Math.min(yd, 5) * 0.03;
  return { titleSim: tSim, authorMatch: au, yearDiff: yd, score };
}

function best(ref, records) {
  let top = null;
  for (const rec of records || []) {
    if (!rec || !rec.title) continue;
    const c = compare(ref, rec);
    if (!top || c.score > top.cmp.score) top = { rec, cmp: c };
  }
  return top;
}

/** Kaynağın Türkçe olup olmadığını kabaca tahmin eder. */
export function isTurkish(ref) {
  const t = `${ref.title || ''} ${ref.container || ''}`;
  return /[çğıöşüÇĞİÖŞÜ]/.test(t) || /\b(ve|bir|ile|için|üzerine|açısından|dergisi|üniversitesi|araştırma(ları)?|toplum\w*|kadın)\b/i.test(t);
}

// ---- Karışık künye ----

const isJournalArticle = (rec) => /^(journal-article|article)$/.test(rec?.type || '') && !!rec?.venue;

/** Makalenin dergi bilgisini "Poetics 12(4-5), 311-356" biçiminde yazar. */
function journalLine(rec) {
  const vol = rec.volume ? ` ${rec.volume}${rec.issue ? `(${rec.issue})` : ''}` : '';
  return `${rec.venue}${vol}${rec.pages ? `, ${rec.pages}` : ''} (${rec.year || 'yıl yok'})`;
}

/** Makalenin sonradan basıldığı derleme kitabı arar (aynı yazar, aynı ana başlık). */
async function findCollection(ref) {
  const main = cleanTitle(ref.title).split(/,\s*(?:or|ya da|veya)\b|\s+or\s*:|:/i)[0].trim();
  if (main.length < 6) return null;
  const q = { ...ref, title: main, type: 'book', raw: `${ref.authors.join(', ')} ${main}` };
  const recs = [];
  for (const search of [openLibrarySearch, googleBooksSearch]) {
    const r = await search(q);
    if (r.records) recs.push(...r.records);
  }
  const pub = fold(publisherOf(ref.raw));
  const good = recs.filter((r) => titleSim(main, r.title.split(':')[0]) >= 0.85 && (authorOverlap(ref.authors, r.authors) ?? 0) > 0);
  if (!good.length) return null;
  // Künyedeki yayınevini taşıyan kayıt öne alınır, sonra en eski baskı
  const hasPub = (r) => pub && (r.publishers || [r.venue]).some((p) => fold(p).includes(pub) || pub.includes(fold(p)));
  good.sort((a, b) => (hasPub(b) ? 1 : 0) - (hasPub(a) ? 1 : 0) || (a.year || 9999) - (b.year || 9999));
  return good[0];
}

// Yazarlar hiç uyuşmuyorsa yalnız başlık benzerliği yetmez ("Türk Modernleşmesi" gibi kısa başlıklar
// başka yazarların kitaplarıyla karışabilir). Başlık ve yıl tam tutuyorsa yanlış yazar uyarısı için eşleşme kabul edilir.
const MATCH_OK = (c) =>
  c.authorMatch === 0
    ? c.titleSim >= 0.95 && (c.yearDiff ?? 0) <= 1
    : c.titleSim >= 0.8 || (c.titleSim >= 0.62 && (c.authorMatch ?? 0) >= 0.5 && (c.yearDiff ?? 0) <= 1);

/**
 * Bir kaynağı denetler. Dönen nesne: { status, issues[], match, candidates, links }
 * status: 'ok' | 'warn' | 'problem' | 'unverified'
 */
export async function checkReference(ref) {
  const out = { ref, status: 'unverified', issues: [], match: null, cmp: null, sources: [], errors: [] };
  const add = (severity, code, text) => out.issues.push({ severity, code, text });
  const thisYear = currentYear();

  // Yerel kontroller
  if (ref.year && ref.year > thisYear) add('serious', 'future', `Yayın yılı (${ref.year}) gelecekte görünüyor.`);
  if (!ref.year && !/(t\.y\.|n\.d\.|tarihsiz)/i.test(ref.raw)) add('minor', 'noyear', 'Kaynakta yayın yılı bulunamadı.');

  // 1) DOI varsa doğrudan çöz
  if (ref.doi) {
    const { oa, cr, dc, doi } = await resolveDoi(ref.doi);
    if (oa.error) out.errors.push(`OpenAlex: ${oa.error}`);
    if (cr.error) out.errors.push(`Crossref: ${cr.error}`);
    const recs = [cr.record, oa.record, dc?.record].filter(Boolean);
    if (doi !== ref.doi) add('minor', 'doi-typo', `DOI satır sonunda bölünmüş ya da tireyle yazılmış. Doğru yazımı: ${doi}.`);
    if (recs.length) {
      out.sources = recs.map((r) => r.source);
      const b = best(ref, recs);
      out.match = mergeRecords(b.rec, recs);
      out.cmp = b.cmp;
      if (b.cmp.titleSim < 0.45) {
        const sameWork = (b.cmp.authorMatch ?? 0) >= 0.5 && (b.cmp.yearDiff ?? 9) <= 1;
        if (sameWork) {
          add('moderate', 'doi-title', `DOI yazara ve yıla uyuyor ama başlık kayıttakinden çok farklı. Kayıttaki başlık: "${b.rec.title}". Makalenin öteki dildeki başlığı kullanılmış olabilir.`);
        } else {
          add('serious', 'doi-other', `Kaynaktaki DOI başka bir yayına ait görünüyor: "${b.rec.title}" (${b.rec.year || 'yıl yok'}${b.rec.authors?.length ? `, ${b.rec.authors.slice(0, 3).join(', ')}` : ''}).`);
        }
      }
    } else if (oa.notFound && cr.notFound && (!dc || dc.notFound)) {
      add('serious', 'doi-missing', `DOI (${ref.doi}) Crossref, OpenAlex ve DataCite'ta bulunamadı. DOI yanlış yazılmış olabilir. Bağlantıyı açarak kontrol edin.`);
    }
  }

  // 2) DOI yoksa ya da DOI eşleşmediyse künyeyle ara
  if (!out.match || out.issues.some((i) => i.code === 'doi-other')) {
    const found = await searchAll(ref, out);
    if (found && MATCH_OK(found.cmp)) {
      if (out.match) {
        add('info', 'doi-suggest', `Künyeye uyan kayıt: "${found.rec.title}"${found.rec.doi ? `, doğru DOI büyük olasılıkla ${found.rec.doi}` : ''}.`);
      } else {
        out.match = found.rec;
        out.cmp = found.cmp;
      }
    } else if (!out.match && found && found.cmp.titleSim >= 0.5) {
      out.candidate = found.rec;
      out.candidateCmp = found.cmp;
    }
  }

  // 3) Bulunan kaydı ayrıntılı karşılaştır
  if (out.match && !out.issues.some((i) => i.code === 'doi-other')) {
    const c = out.cmp;
    const bookish = ['book', 'chapter'].includes(ref.type) || /book|monograph/i.test(out.match.type || '');
    const pub = publisherOf(ref.raw);
    const venueInRef = out.match.venue && fold(ref.raw).includes(fold(out.match.venue));
    let reprint = false;
    if (isJournalArticle(out.match) && ref.type === 'chapter' && !venueInRef) {
      // Derleme kitaptaki bölüm daha önce dergide çıkmış bir makalenin yeniden basımı olabilir
      reprint = true;
      add('info', 'reprint', `Bu metin ilk olarak ${journalLine(out.match)} makale olarak yayımlanmış. Künyedeki kitap bir yeniden basım olabilir, yıl farkı bundan kaynaklanır.`);
    } else if (isJournalArticle(out.match) && ref.type === 'book' && pub && !venueInRef) {
      const coll = await findCollection(ref);
      const art = `${out.match.authors.slice(0, 3).join(', ')} (${out.match.year || 'yıl yok'}). ${out.match.title}. ${journalLine(out.match).replace(/ \(\d{4}\)$/, '')}${out.match.doi ? `. https://doi.org/${out.match.doi}` : ''}`;
      let text = `Künye karışık olabilir. Bu başlık ${out.match.venue} dergisinde çıkmış bir makaleye ait, künyede ise yayınevi olarak ${pub} verilmiş. Makale kaydı: ${art}.`;
      if (coll) {
        const pubs = (coll.publishers?.length ? coll.publishers.slice(0, 3) : [coll.venue]).filter(Boolean).join(', ');
        text += ` Makaleyi içeren derleme kitap: "${coll.title}" (${pubs}${coll.year ? `, ${coll.year}` : ''}, ${coll.source} kaydı).`;
        if (ref.year && coll.year && ref.year !== coll.year && ref.year === out.match.year) {
          text += ` Künyedeki ${ref.year} yılı makalenin yılı, kitap ${coll.year} yılında çıkmış.`;
        }
        if (coll.url) out.extraLinks = [{ label: `Derleme kitap (${coll.source})`, url: coll.url }];
      } else {
        text += ' Makaleyi içeren bir derleme kitap kayıtlarda bulunamadı.';
      }
      add('moderate', 'mixed', `${text} Makaleye ya da derleme kitaba göre künyeyi düzeltin.`);
      reprint = true;
    }
    if (reprint) {
      // Yıl karşılaştırması yukarıdaki notta ele alındı
    } else if (c.yearDiff !== null && c.yearDiff >= 2 && bookish) {
      add('minor', 'year-edition', `Kayıttaki yıl ${out.match.year}, kaynakta ${ref.year}. Kitabın başka bir baskısı ya da çevirisi kullanılmış olabilir.`);
    } else if (c.yearDiff !== null && c.yearDiff >= 2) {
      add('moderate', 'year', `Yıl uyuşmuyor: kaynakta ${ref.year}, kayıtta ${out.match.year}.`);
    } else if (c.yearDiff === 1) {
      add('minor', 'year1', `Yıl bir yıl farklı (kaynakta ${ref.year}, kayıtta ${out.match.year}). Çevrim içi ve basılı yıl farkı olabilir.`);
    }
    if (c.authorMatch !== null && c.authorMatch < 0.5 && out.match.authors.length) {
      add('moderate', 'author', `Yazar adları kayıtla uyuşmuyor. Kayıttaki yazarlar: ${out.match.authors.slice(0, 5).join(', ')}${out.match.authors.length > 5 ? ' vd.' : ''}.`);
    }
    if (c.titleSim < 0.8 && c.titleSim >= 0.62) {
      add('minor', 'title', `Başlık kayıttakinden biraz farklı yazılmış. Kayıttaki başlık: "${out.match.title}".`);
    }
    // Geri çekilme bilgisi için OpenAlex'e DOI ile bak (ücretsiz sorgu)
    if (out.match.doi && out.match.source !== 'OpenAlex' && !out.sources.includes('OpenAlex')) {
      const oa = await openAlexByDoi(out.match.doi);
      if (oa.record) {
        out.match = mergeRecords(out.match, [out.match, oa.record]);
        out.sources.push('OpenAlex');
      }
    }
    // Geri çekme ve düzeltme bildirimleri ile dergi ISSN'i için Crossref'in tam kaydına bak
    if (out.match.doi && !out.match.full) {
      const cr = await crossrefByDoi(out.match.doi);
      if (cr.record) {
        out.match = mergeRecords(out.match, [cr.record]);
        if (!out.sources.includes('Crossref')) out.sources.push('Crossref');
      }
    }
    if (ref.type === 'chapter' && out.match.type === 'book' && /Google Books|Open Library/.test(out.match.source)) {
      add('info', 'chapter-book', `Bölümün yer aldığı kitap bulundu: "${out.match.title}". Bölüm başlığı kitap kayıtlarında yer almadığı için ayrıca doğrulanamaz.`);
    }
    const ups = updateIssues(out.match.updates);
    for (const u of ups) {
      add(u.severity, u.code, u.text);
      // ||= yerine açık yazım: iOS 13 Safari mantıksal atamayı tanımıyor
      if (u.link) (out.extraLinks = out.extraLinks || []).push({ label: u.code === 'retracted' ? 'Geri çekme bildirimi' : u.code === 'concern' ? 'Kaygı bildirimi' : 'Düzeltme bildirimi', url: `https://doi.org/${u.link}` });
    }
    if (out.match.retracted && !ups.some((u) => u.code === 'retracted')) {
      add('serious', 'retracted', 'Atıf yapılan yayın OpenAlex kaydında geri çekilmiş (retracted) olarak işaretli. Makalede bu durum belirtilmiyorsa atıf sorunludur.');
    }
  }

  // 4) Durum
  if (!out.match) {
    if (ref.type === 'thesis') add('minor', 'thesis', 'Tez, uluslararası veri tabanlarında bulunamadı. YÖK Ulusal Tez Merkezi\'nde kontrol edin.');
    else if (ref.type === 'book' || ref.type === 'chapter') add('minor', 'book', 'Kitap ya da kitap bölümü Google Books, Open Library ve öteki veri tabanlarında bulunamadı. Kitapyurdu ve Milli Kütüphane bağlantılarından kontrol edin.');
    else if (ref.type === 'web' || ref.type === 'report') add('minor', 'web', 'Web kaynağı ya da rapor veri tabanlarında aranmaz. Bağlantıyı elle kontrol edin.');
    else if (!out.issues.some((i) => i.code === 'doi-missing')) {
      if (isTurkish(ref)) {
        add('minor', 'notfound-tr', out.candidate
          ? `Tam uyan kayıt bulunamadı. En yakın kayıt: "${out.candidate.title}" (${out.candidate.year || 'yıl yok'}). Türkçe yayınlar bu veri tabanlarında eksik olabilir, DergiPark ve Google Akademik bağlantılarından kontrol edin.`
          : 'Veri tabanlarında bulunamadı. Türkçe dergi makaleleri OpenAlex, Crossref ve Semantic Scholar\'da sıkça eksiktir. DergiPark ve Google Akademik bağlantılarından kontrol edin.');
      } else {
        add(out.candidate ? 'moderate' : 'serious', 'notfound', out.candidate
          ? `Tam uyan kayıt bulunamadı. En yakın kayıt: "${out.candidate.title}" (${out.candidate.year || 'yıl yok'}). Künye hatalı olabilir.`
          : 'Bu kaynak OpenAlex, Crossref ve Semantic Scholar\'da bulunamadı. Künye hatalı ya da kaynak uydurma olabilir.');
      }
    }
  }
  const sev = out.issues.map((i) => i.severity);
  if (sev.includes('serious')) out.status = 'problem';
  else if (sev.includes('moderate')) out.status = 'warn';
  else if (out.match) out.status = 'ok';
  else out.status = 'unverified';
  if (!out.match && out.errors.length && !out.issues.some((i) => i.severity !== 'minor')) out.status = 'unverified';
  return out;
}

async function searchAll(ref, out) {
  let top = null;
  const bookish = ['book', 'chapter'].includes(ref.type);
  const bestOf = (res, name, cmpRef = ref) => {
    if (res.error) {
      out.errors.push(`${name}: ${res.error}`);
      return null;
    }
    return best(cmpRef, res.records);
  };
  const consider = (res, name, cmpRef) => {
    const b = bestOf(res, name, cmpRef);
    if (b && (!top || b.cmp.score > top.cmp.score)) top = b;
    return b;
  };
  // Kitap bölümünde kitabın kendisi aranır ve kitap adıyla karşılaştırılır
  const bookSearch = async () => {
    const { chapter } = bookQuery(ref);
    const cmpRef = chapter ? { ...ref, title: chapterBookTitle(ref), authors: [] } : ref;
    let bk = bestOf(await googleBooksSearch(ref), 'Google Books', cmpRef);
    if (!bk || !MATCH_OK(bk.cmp)) {
      const ol = bestOf(await openLibrarySearch(ref), 'Open Library', cmpRef);
      if (ol && (!bk || ol.cmp.score > bk.cmp.score)) bk = ol;
    }
    return bk;
  };
  // Kitap künyesinde kitap kaydı dergi makalesinden az uyuyorsa makale seçilir (karışık künye denetimi için)
  const preferBook = (bk) => bk && MATCH_OK(bk.cmp) && (!top || !MATCH_OK(top.cmp) || !isJournalArticle(top.rec) || bk.cmp.titleSim >= top.cmp.titleSim - 0.02);

  consider(await crossrefSearch(ref), 'Crossref');
  if (bookish) {
    const bk = await bookSearch();
    if (preferBook(bk) && (bk.cmp.titleSim >= 0.98 || (top && isJournalArticle(top.rec)))) return bk;
    if (top && MATCH_OK(top.cmp) && top.cmp.titleSim >= 0.9 && !preferBook(bk)) return top;
    consider(await openAlexSearch(ref), 'OpenAlex');
    if (preferBook(bk)) return bk;
    if (top && MATCH_OK(top.cmp)) return top;
    consider(await s2Match(ref), 'Semantic Scholar');
    if (bk && (!top || bk.cmp.score > top.cmp.score)) top = bk;
    return top;
  }
  if (top && MATCH_OK(top.cmp) && top.cmp.titleSim >= 0.9) return top;
  consider(await openAlexSearch(ref), 'OpenAlex');
  if (top && MATCH_OK(top.cmp)) return top;
  consider(await s2Match(ref), 'Semantic Scholar');
  if (top && MATCH_OK(top.cmp)) return top;
  // Türü yanlış tahmin edilmiş kitaplar için son bir deneme
  if (ref.type !== 'web') {
    const bk = await bookSearch();
    if (bk && (!top || bk.cmp.score > top.cmp.score)) top = bk;
  }
  return top;
}

function mergeRecords(primary, recs) {
  const m = { ...primary };
  for (const r of recs) {
    if (!r) continue;
    if (!m.orcids?.length && r.orcids?.length) m.orcids = r.orcids;
    else if (r.orcids?.length) {
      const seen = new Set(m.orcids.map((o) => o.orcid));
      m.orcids = [...m.orcids, ...r.orcids.filter((o) => !seen.has(o.orcid))];
    }
    m.retracted = m.retracted || r.retracted;
    if (r.updates?.length) m.updates = [...(m.updates || []), ...r.updates];
    if (r.issns?.length) m.issns = [...new Set([...(m.issns || []), ...r.issns])];
    if (m.inDoaj == null && r.inDoaj != null) m.inDoaj = r.inDoaj;
    if (!m.authorsStruct?.length && r.authorsStruct?.length) m.authorsStruct = r.authorsStruct;
    for (const f of ['volume', 'issue', 'pages']) if (!m[f] && r[f]) m[f] = r[f];
    if (r.full && r.source === 'Crossref') m.full = true;
    if (!m.doi && r.doi) m.doi = r.doi;
    if (!m.venue && r.venue) m.venue = r.venue;
    if (r.source === 'OpenAlex') m.openalexId = r.id;
  }
  return m;
}

// ---- Kullanıcı için arama bağlantıları ----

export function searchLinks(ref) {
  const t = cleanTitle(ref.title) || ref.raw.slice(0, 150);
  const q = encodeURIComponent(t);
  const links = [
    { label: 'Google Akademik', url: `https://scholar.google.com/scholar?q=${encodeURIComponent(`"${t}"`)}` },
    { label: 'DergiPark', url: `https://dergipark.org.tr/tr/search?q=${q}` },
  ];
  if (['book', 'chapter'].includes(ref.type) || isTurkish(ref)) {
    const bt = encodeURIComponent(bookQuery(ref).title || t);
    links.push({ label: 'Kitapyurdu', url: `https://www.kitapyurdu.com/index.php?route=product/list&filter_name=${bt}` });
    links.push({ label: 'Google Books', url: `https://www.google.com/search?tbm=bks&q=${bt}` });
  }
  if (ref.type === 'thesis') links.unshift({ label: 'YÖK Tez', url: 'https://tez.yok.gov.tr/UlusalTezMerkezi/tarama.jsp', copy: t });
  if (ref.doi) links.unshift({ label: 'DOI', url: `https://doi.org/${ref.doi}` });
  return links;
}

/** Makalenin kendi DOI'si biliniyorsa Crossref'e yatırılmış kaynakçayı getirir. */
export async function crossrefReferencesOf(doi) {
  const r = await crossrefByDoi(doi);
  if (!r.raw) return { error: r.error || 'Crossref kaydı bulunamadı' };
  const refs = (r.raw.reference || [])
    .map((x) => x.unstructured || [x.author, x.year && `(${x.year})`, x['article-title'] || x['volume-title'], x['journal-title'], x.DOI && `https://doi.org/${x.DOI}`].filter(Boolean).join(' '))
    .filter(Boolean);
  return { record: r.record, references: refs };
}

/** ORCID kimliğinin kime ait olduğunu ORCID'in açık arayüzünden okur. */
export async function orcidName(orcid) {
  const id = String(orcid).replace(/^https?:\/\/orcid\.org\//, '');
  const r = await getJson(`https://pub.orcid.org/v3.0/${id}/person`);
  if (r.error || r.notFound) return null;
  const n = r.data?.name;
  if (!n) return null;
  return [n['given-names']?.value, n['family-name']?.value].filter(Boolean).join(' ');
}

export function normalizeForDupes(ref) {
  return fold(cleanTitle(ref.title)).replace(/[^a-z0-9]/g, '');
}
