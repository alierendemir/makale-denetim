// APA 7 ve İSNAD 2 biçim denetimi ve bulunan kayda göre düzeltilmiş künye önerisi.
//
// Kalıplar:
// - APA 7: Soyad, A. B., & Soyad, C. (Yıl). Başlık. Dergi, Cilt(Sayı), ss–ss. https://doi.org/...
//   Kitap: Soyad, A. (Yıl). Başlık. Yayınevi.
// - İSNAD 2 kaynakça (Sakarya Üniversitesi SBE İsnad Dipnotlu Atıf Sistemi rehberindeki örnekler):
//   Makale: Çiftci, Adem. "Başlık". Dergi 19/1 (Haziran 2015), 23-46.
//   Kitap: İnan, Afet. Piri Reis'in Hayatı ve Eserleri. Ankara: Türk Tarih Kurumu, 2018.
//   İki yazar "Kalaycı, Mehmet - Eren, Muhammet Emin.", üç ve daha fazla yazar "Ayten, Ali vd."
//   DOI kaynakçada https://doi.org/... biçiminde yazılır.

const ARTICLE_TYPES = /journal-article|^article$|proceedings-article/i;
const BOOK_TYPES = /^(book|monograph|edited-book|reference-book)$/i;

/** Künyenin yazıldığı biçimi tahmin eder: 'apa', 'isnad' ya da null. */
export function styleOf(ref) {
  const raw = ref.raw || '';
  if (ref.style === 'isnad') return 'isnad';
  // APA: yıl, yazar adlarından hemen sonra ayraç içinde gelir
  if (/^[^"“”]{2,250}?\(\s*(\d{4}[a-z]?|t\.\s?y\.|n\.\s?d\.|baskıda|in press)\s*[),]/i.test(raw)) return 'apa';
  return null;
}

/** Kaynakçanın baskın biçimi ve karışıklık bilgisi. */
export function dominantStyle(refs) {
  const n = { apa: 0, isnad: 0 };
  const by = { apa: [], isnad: [] };
  for (const r of refs) {
    const s = styleOf(r);
    if (s) {
      n[s]++;
      by[s].push(r.id);
    }
  }
  const style = n.apa >= n.isnad ? 'apa' : 'isnad';
  const other = style === 'apa' ? 'isnad' : 'apa';
  const total = n.apa + n.isnad;
  const mixed = total >= 4 && n[other] >= 2 && n[other] / total >= 0.15;
  return { style: total ? style : null, counts: n, mixed, minority: mixed ? by[other] : [] };
}

export const STYLE_NAMES = { apa: 'APA 7', isnad: 'İSNAD 2' };

const hasVolumeIssue = (raw) => /\b\d{1,4}\s*\(\s*[\d\s,–-]+\)|\b\d{1,4}\s*\/\s*\d{1,3}\b|\b(cilt|vol\.?|volume|c\.)\s*\d/i.test(raw);
const hasPages = (raw) => /\b\d{1,5}\s*[-–—]\s*\d{1,5}\b|\b(ss?|pp?)\.\s*\d|\be\d{3,}\b|\barticle\s+\d/i.test(raw);

/**
 * Tek bir künye için biçim notları. Puanı etkilemezler (bilgi düzeyindedir).
 * style: kaynakçanın baskın biçimi.
 */
export function formatNotes(ref, match, style) {
  const notes = [];
  const raw = ref.raw || '';
  const own = styleOf(ref);
  const isArticle = (match && ARTICLE_TYPES.test(match.type || '')) || (!match && ref.type === 'article');
  if (/\b(doi\s*:\s*10\.|dx\.doi\.org\/|https?:\/\/doi\.org\/doi:)/i.test(raw)) {
    notes.push('DOI "doi:" ya da eski "dx.doi.org" biçiminde yazılmış. APA 7 ve İSNAD 2\'de DOI https://doi.org/... biçiminde verilir.');
  }
  if (match?.doi && !ref.doi && isArticle) {
    notes.push(`Yayının DOI'si var ama künyede yok: https://doi.org/${match.doi}`);
  }
  if (isArticle && !hasVolumeIssue(raw) && (match?.volume || !match)) {
    notes.push(`Cilt ve sayı bilgisi eksik görünüyor${match?.volume ? `. Kayıtta: ${match.volume}${match.issue ? `(${match.issue})` : ''}` : ''}.`);
  }
  if (isArticle && !hasPages(raw) && match?.pages) {
    notes.push(`Sayfa aralığı eksik görünüyor. Kayıtta: ${match.pages}.`);
  }
  if (style === 'apa' && own === 'apa') {
    const authorPart = raw.slice(0, raw.indexOf('('));
    // Yalnız ilk yazar ve "&" sonrasındaki yazar bakılır: diğer virgüllerden sonra bir sonraki yazarın soyadı gelir.
    const given = /^[^,]+,\s*[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}/.test(authorPart.trim()) || /&\s*[^,&]+,\s*[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}/.test(authorPart);
    if (given) {
      notes.push('APA 7\'de yazarların adları baş harfle yazılır (Soyad, A. B.). Künyede adlar açık yazılmış.');
    }
  }
  if (style === 'isnad' && own === 'isnad' && isArticle && !/["“”]/.test(raw)) {
    notes.push('İSNAD 2\'de makale başlığı tırnak içinde yazılır ("Başlık").');
  }
  if (own && style && own !== style) {
    notes.push(`Bu künye ${STYLE_NAMES[own]} biçiminde, kaynakçanın geneli ${STYLE_NAMES[style]} biçiminde.`);
  }
  return notes;
}

// ---- Düzeltilmiş künye ----

export function people(match) {
  if (match.authorsStruct?.length) return match.authorsStruct.filter((a) => a.family);
  return (match.authors || []).map((n) => {
    const p = String(n).trim().split(/\s+/);
    return { family: p.pop() || '', given: p.join(' ') };
  });
}

const initials = (given) =>
  given
    .split(/\s+/)
    .filter(Boolean)
    .map((g) =>
      g
        .split('-')
        .map((x) => (x.replace(/\./g, '').length <= 2 && x === x.toUpperCase() ? x.replace(/\./g, '').split('').map((c) => `${c}.`).join(' ') : `${x[0].toLocaleUpperCase('tr')}.`))
        .join('-'),
    )
    .join(' ');

function apaAuthors(list) {
  const f = list.map((a) => (a.given ? `${a.family}, ${initials(a.given)}` : a.family));
  if (f.length === 1) return f[0];
  if (f.length <= 20) return `${f.slice(0, -1).join(', ')}, & ${f[f.length - 1]}`;
  return `${f.slice(0, 19).join(', ')}, ... ${f[f.length - 1]}`;
}

function isnadAuthors(list) {
  const f = list.map((a) => (a.given ? `${a.family}, ${a.given}` : a.family));
  if (f.length >= 3) return `${f[0]} vd.`;
  return f.join(' - ');
}

const endDot = (s) => (/[.?!]$/.test(s) ? s : `${s}.`);
const dash = (p) => String(p || '').replace(/\s*[-–—]\s*/g, '–');

/**
 * Bulunan kayda göre önerilen künye. Kayıtta eksik bilgi varsa (yayın yeri gibi) yalnız elde olanla kurulur.
 * Dönen: { style, text } ya da null.
 */
export function suggestCitation(match, style, ref = {}) {
  if (!match || !match.title || !style) return null;
  const list = people(match);
  if (!list.length) return null;
  const article = ARTICLE_TYPES.test(match.type || '');
  const book = BOOK_TYPES.test(match.type || '') || (!article && ['Google Books', 'Open Library'].includes(match.source));
  if (!article && !book) return null;
  // Kitaplarda kaynakçadaki yıl korunur: kullanılan baskı kayıttakinden farklı olabilir
  const year = book ? ref.year || match.year : match.year || ref.year;
  if (!year) return null;
  const doi = match.doi ? ` https://doi.org/${match.doi}` : '';
  const publisher = (match.publishers?.[0] || (book ? match.venue : '') || '').replace(/\s+e-?books$/i, '').trim();
  let text;
  if (style === 'apa') {
    if (article) {
      const vol = match.volume ? `, ${match.volume}${match.issue ? `(${match.issue})` : ''}` : '';
      const pages = match.pages ? `, ${dash(match.pages)}` : '';
      text = `${apaAuthors(list)} (${year}). ${endDot(match.title)} ${match.venue || ''}${vol}${pages}.${doi}`;
    } else {
      text = `${apaAuthors(list)} (${year}). ${endDot(match.title)}${publisher ? ` ${endDot(publisher)}` : ''}${doi}`;
    }
  } else {
    if (article) {
      const vol = match.volume ? ` ${match.volume}${match.issue ? `/${match.issue}` : ''}` : '';
      const pages = match.pages ? `, ${String(match.pages).replace(/\s*[–—]\s*/g, '-')}` : '';
      text = `${endDot(isnadAuthors(list))} "${match.title}". ${match.venue || ''}${vol} (${year})${pages}.${doi}`;
    } else {
      text = `${endDot(isnadAuthors(list))} ${endDot(match.title)}${publisher ? ` ${publisher},` : ''} ${year}.${doi}`;
    }
  }
  return { style, text: text.replace(/\s{2,}/g, ' ').replace(/\s+([.,])/g, '$1').trim() };
}

/** Sonuç listesine biçim notlarını ve önerilen künyeyi ekler. */
export function applyFormatChecks(results) {
  const dom = dominantStyle(results.map((r) => r.ref));
  for (const r of results) {
    const usable = r.match && !r.issues.some((i) => ['doi-other', 'mixed'].includes(i.code));
    const notes = formatNotes(r.ref, usable ? r.match : null, dom.style);
    for (const t of notes) r.issues.push({ severity: 'info', code: 'fmt', text: `Biçim: ${t}` });
    const s = usable && r.cmp && r.cmp.titleSim >= 0.8 ? suggestCitation(r.match, dom.style, r.ref) : null;
    if (s) r.suggestion = s;
  }
  return dom;
}
