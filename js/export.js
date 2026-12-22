// Tarama sonuçlarından düzeltilmiş kaynakça ve kaynak yönetimi programları (Zotero, Mendeley, EndNote) için RIS ve BibTeX dosyası.
import { people } from './format.js';

// Kayıt künyeyle yeterince örtüşüyorsa kullanılır, örtüşmüyorsa künyenin kendisi korunur.
function usableMatch(r) {
  if (!r?.match) return null;
  if (r.issues?.some((i) => ['doi-other', 'mixed', 'doi-title'].includes(i.code))) return null;
  if ((r.cmp?.titleSim ?? 0) < 0.8) return null;
  return r.match;
}

const ARTICLE = /journal-article|^article$|proceedings-article/i;
const BOOK = /^(book|monograph|edited-book|reference-book)$/i;
const CHAPTER = /book-chapter|book-section|^chapter$/i;

/**
 * Düzeltilmiş kaynakça. Önerilen künyesi olan kaynaklarda öneri, DOI'si bulunup künyede yazılmayanlarda
 * künyenin sonuna DOI eklenir, öteki künyeler olduğu gibi kalır. Sıra özgün kaynakçadaki gibidir.
 * Dönen: { text, suggested, doiAdded, kept }
 */
export function correctedBibliography(results) {
  let suggested = 0;
  let doiAdded = 0;
  let kept = 0;
  const lines = results.filter(Boolean).map((r) => {
    // Kitaplarda öneri kullanılmaz: kayıt başka bir baskıya ya da alt başlıklı sürüme ait olabilir
    if (r.suggestion?.text && ARTICLE.test(r.match?.type || '')) {
      suggested++;
      return r.suggestion.text;
    }
    const raw = String(r.ref.raw || '').replace(/\s+/g, ' ').trim();
    const m = usableMatch(r);
    if (m?.doi && !r.ref.doi) {
      doiAdded++;
      return `${raw.replace(/\s*$/, '')} https://doi.org/${m.doi}`;
    }
    kept++;
    return raw;
  });
  return { text: lines.join('\n'), suggested, doiAdded, kept };
}

// Ortak kayıt: bulunan kayıt varsa ondan, yoksa ayrıştırılan künyeden
function entry(r) {
  const m = usableMatch(r);
  const ref = r.ref;
  if (m) {
    const type = ARTICLE.test(m.type || '') ? 'article' : CHAPTER.test(m.type || '') ? 'chapter' : BOOK.test(m.type || '') || ['Google Books', 'Open Library'].includes(m.source) ? 'book' : ref.type;
    return {
      type,
      authors: people(m).map((a) => (a.given ? `${a.family}, ${a.given}` : a.family)),
      title: m.title,
      year: m.year || ref.year,
      venue: type === 'article' || type === 'chapter' ? m.venue : '',
      publisher: m.publishers?.[0] || (type === 'book' ? m.venue : ''),
      volume: m.volume,
      issue: m.issue,
      pages: m.pages,
      doi: m.doi || ref.doi,
      url: ref.url || (m.doi ? `https://doi.org/${m.doi}` : ''),
      note: ref.raw,
    };
  }
  return {
    type: ref.type,
    authors: ref.authors || [],
    title: ref.title,
    year: ref.year,
    venue: ref.type === 'article' || ref.type === 'chapter' ? ref.container : '',
    publisher: '',
    volume: '',
    issue: '',
    pages: '',
    doi: ref.doi,
    url: ref.url || '',
    note: ref.raw,
  };
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const RIS_TYPE = { article: 'JOUR', book: 'BOOK', chapter: 'CHAP', thesis: 'THES', web: 'ELEC', report: 'RPRT' };

/** RIS biçimi (Zotero, Mendeley, EndNote içe aktarır). */
export function toRis(results) {
  return results
    .filter(Boolean)
    .map((r) => {
      const e = entry(r);
      const out = [`TY  - ${RIS_TYPE[e.type] || 'GEN'}`];
      for (const a of e.authors) out.push(`AU  - ${clean(a)}`);
      if (e.title) out.push(`TI  - ${clean(e.title)}`);
      if (e.year) out.push(`PY  - ${e.year}`);
      if (e.venue) out.push(`${e.type === 'chapter' ? 'T2' : 'JO'}  - ${clean(e.venue)}`);
      if (e.publisher) out.push(`PB  - ${clean(e.publisher)}`);
      if (e.volume) out.push(`VL  - ${clean(e.volume)}`);
      if (e.issue) out.push(`IS  - ${clean(e.issue)}`);
      const [sp, ep] = clean(e.pages).split(/\s*[-–—]\s*/);
      if (sp) out.push(`SP  - ${sp}`);
      if (ep) out.push(`EP  - ${ep}`);
      if (e.doi) out.push(`DO  - ${e.doi}`);
      if (e.url) out.push(`UR  - ${e.url}`);
      out.push(`N1  - Kaynakçadaki künye: ${clean(e.note)}`);
      out.push('ER  - ');
      return out.join('\r\n');
    })
    .join('\r\n\r\n')
    .concat('\r\n');
}

const BIB_TYPE = { article: 'article', book: 'book', chapter: 'incollection', thesis: 'phdthesis', report: 'techreport' };
const bibEsc = (s) => clean(s).replace(/([{}&%$#_])/g, '\\$1');

/** BibTeX biçimi. Anahtarlar soyad ve yıldan kurulur, çakışanlara a, b eki verilir. */
export function toBibtex(results) {
  const used = new Map();
  return results
    .filter(Boolean)
    .map((r) => {
      const e = entry(r);
      const first = (e.authors[0] || 'anonim').split(',')[0];
      const base = (first.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^A-Za-z]/g, '').toLowerCase() || 'kaynak') + (e.year || 'ty');
      const n = used.get(base) || 0;
      used.set(base, n + 1);
      const key = n ? `${base}${String.fromCharCode(96 + n)}` : base;
      const f = [];
      if (e.authors.length) f.push(['author', e.authors.map(bibEsc).join(' and ')]);
      if (e.title) f.push(['title', `{${bibEsc(e.title)}}`]);
      if (e.year) f.push(['year', e.year]);
      if (e.venue) f.push([e.type === 'chapter' ? 'booktitle' : 'journal', bibEsc(e.venue)]);
      if (e.publisher) f.push(['publisher', bibEsc(e.publisher)]);
      if (e.volume) f.push(['volume', bibEsc(e.volume)]);
      if (e.issue) f.push(['number', bibEsc(e.issue)]);
      if (e.pages) f.push(['pages', clean(e.pages).replace(/\s*[-–—]\s*/, '--')]);
      if (e.doi) f.push(['doi', e.doi]);
      if (e.url && !e.doi) f.push(['url', e.url]);
      f.push(['note', `Kaynakçadaki künye: ${bibEsc(e.note)}`]);
      return `@${BIB_TYPE[e.type] || 'misc'}{${key},\n${f.map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
    })
    .join('\n\n')
    .concat('\n');
}
