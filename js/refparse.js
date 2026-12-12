// Kaynakça metnini tek tek kaynaklara ayırır ve her kaynaktan künye bilgilerini çıkarır.
// APA ve Türkçe dergilerde yaygın yazım biçimleri hedeflenmiştir. Ayrıştırma kusursuz değildir,
// bu yüzden veri tabanı aramasında ham metin de kullanılır.

const UP = 'A-ZÇĞİÖŞÜÂÎÛ';
const LOW = 'a-zçğıöşüâîû';
const YEAR_RE = /\b(1[5-9]\d\d|20\d\d)([a-z])?\b/;
const NUM_START = /^\s*(\[\d{1,3}\]|\d{1,3}[.)]\s|\(\d{1,3}\)\s|[•\-–]\s)/;

/** DOI'yi metinden çıkarır. */
export function extractDoi(s) {
  const m = String(s).match(/\b(10\.\d{4,9}\/[^\s"<>]+)/i);
  if (!m) return null;
  return m[1].replace(/[.,;:)\]]+$/, '').replace(/\)$/, '');
}

/** Kaynakça bölümündeki satırları kaynaklara böler. */
export function splitReferences(text) {
  if (!text) return [];
  let t = String(text).replace(/\r/g, '').replace(/­/g, '');
  // Satır sonu tirelemesini birleştir: "sosyo-\nloji" -> "sosyoloji"
  t = t.replace(/([a-zçğıöşü])-\n([a-zçğıöşü])/g, '$1$2');
  const rawLines = t.split('\n').map((l) => l.replace(/\s+/g, ' ').trim());

  // Boş satırlarla ayrılmış ve çoğu bloğun bir yıl içerdiği durum: bloklar kaynaktır.
  const blocks = t.split(/\n\s*\n/).map((b) => b.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const lines = rawLines.filter(Boolean);
  if (blocks.length >= 3 && blocks.length >= lines.length * 0.6) {
    return blocks.map(stripNumbering).filter(looksLikeRef);
  }

  const refs = [];
  let cur = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!cur) {
      cur = line;
      continue;
    }
    if (isRefStart(line, cur)) {
      refs.push(cur);
      cur = line;
    } else {
      cur += (cur.endsWith('-') && /^[a-zçğıöşü]/.test(line) ? '' : ' ') + line;
    }
  }
  if (cur) refs.push(cur);
  return refs.map(stripNumbering).filter(looksLikeRef);
}

function stripNumbering(s) {
  return s.replace(NUM_START, '').trim();
}

function looksLikeRef(s) {
  return s.length >= 20 && (YEAR_RE.test(s) || /\b(t\.y\.|n\.d\.|tarihsiz)\b/i.test(s) || /10\.\d{4,9}\//.test(s));
}

const AUTHOR_START = new RegExp(
  // "Soyad, A." | "Soyad, Ad" | "SOYAD, A." | "Soyad A." | "von Soyad, A."
  `^(?:(?:van|von|de|der|da|di|du|le|la|el|al)\\s+)?[${UP}][${UP}${LOW}'’\\-]+(?:\\s[${UP}][${UP}${LOW}'’\\-]+)?\\s*,\\s*[${UP}]`,
);
const INSTITUTION_START = new RegExp(`^[${UP}][${UP}${LOW}]+(?:\\s+[${UP}${LOW}]+){0,6}\\s*\\(?(1[5-9]\\d\\d|20\\d\\d|t\\.y\\.|n\\.d\\.)`);

function isRefStart(line, prev) {
  if (NUM_START.test(line)) return true;
  const prevEnded = /[.)\]]$|\d$|\/$/.test(prev) || /https?:\/\/\S+$/.test(prev);
  if (!prevEnded) return false;
  if (AUTHOR_START.test(line)) return true;
  if (INSTITUTION_START.test(line)) return true;
  // "Smith, J. ve diğerleri" gibi durumlar zaten yukarıda. Yıl ilk 120 karakterde ve satır büyük harfle başlıyorsa
  if (new RegExp(`^[${UP}]`).test(line) && YEAR_RE.test(line.slice(0, 120)) && /,/.test(line.slice(0, 60))) return true;
  return false;
}

/** Tek bir kaynağı alanlarına ayırır. */
export function parseReference(raw) {
  const ref = { raw, doi: extractDoi(raw), year: null, yearSuffix: null, authors: [], title: '', container: '', type: 'article', url: null };
  const urlM = raw.match(/https?:\/\/[^\s<>"]+/);
  if (urlM) ref.url = urlM[0].replace(/[.,;)]+$/, '');

  // Yıl: önce parantez içindekini ara, yoksa ilk geçen yıl.
  let yearIdx = -1;
  let yearLen = 0;
  const paren = raw.match(/\(\s*(1[5-9]\d\d|20\d\d)([a-z])?(?:[,/][^)]{0,30})?\s*\)/);
  if (paren) {
    ref.year = Number(paren[1]);
    ref.yearSuffix = paren[2] || null;
    yearIdx = paren.index;
    yearLen = paren[0].length;
  } else {
    const nd = raw.match(/\(?\s*(t\.y\.|n\.d\.|tarihsiz)\s*\)?/i);
    const m = raw.match(YEAR_RE);
    if (m && (!nd || m.index < nd.index)) {
      ref.year = Number(m[1]);
      ref.yearSuffix = m[2] || null;
      yearIdx = m.index;
      yearLen = m[0].length;
    } else if (nd) {
      yearIdx = nd.index;
      yearLen = nd[0].length;
    }
  }

  // Yazarlar yıldan önceki kısımdadır (APA). Yıl çok geride ise ilk cümleyi al.
  const authorPart = yearIdx > 0 && yearIdx < 400 ? raw.slice(0, yearIdx) : raw.split(/\.\s/)[0];
  ref.authors = parseAuthors(authorPart);

  // Başlık: yıldan sonraki ilk cümle.
  let rest = yearIdx >= 0 ? raw.slice(yearIdx + yearLen) : raw.slice(authorPart.length);
  rest = rest.replace(/^[\s.,:)]+/, '');
  const quoted = rest.match(/^["“”«](.+?)["“”»]/);
  if (quoted) {
    ref.title = quoted[1].trim();
    rest = rest.slice(quoted[0].length).replace(/^[\s.,]+/, '');
  } else {
    const end = findSentenceEnd(rest);
    ref.title = rest.slice(0, end).trim().replace(/[.,]$/, '');
    rest = rest.slice(end + 1).trim();
  }
  if (ref.title.length < 3 && yearIdx > 0) {
    // "Yazar, Başlık, Yayınevi, 2010" biçimi
    const parts = raw.slice(0, yearIdx).split(/,\s*/);
    if (parts.length >= 3) ref.title = parts.slice(2).join(', ').replace(/[.,(\s]+$/, '');
  }
  ref.container = rest.split(/[,.](?:\s|$)/)[0].replace(/^(In|İçinde|içinde)\s*:?\s*/i, '').trim();
  ref.type = detectType(raw);
  return ref;
}

function findSentenceEnd(s) {
  // Baş harf kısaltmalarında (A.) ve "vol." gibi kısaltmalarda durmaz.
  const re = /[.?!](?=\s|$)/g;
  let m;
  while ((m = re.exec(s))) {
    const before = s.slice(Math.max(0, m.index - 4), m.index);
    if (/(^|[\s(])[A-ZÇĞİÖŞÜ]$/.test(before)) continue; // tek harf kısaltma
    const lastWord = (s.slice(0, m.index).match(/[\p{L}]+$/u) || [''])[0];
    if (/^(vd|ed|eds|ss|s|vol|no|çev|haz|yay|bkz|vb|etc|pp|der|ark|trans)$/i.test(lastWord)) continue;
    // Parantez içindeyken (ör. "(H. Özel, Çev.)") cümle bitmez
    const open = (s.slice(0, m.index).match(/\(/g) || []).length;
    const close = (s.slice(0, m.index).match(/\)/g) || []).length;
    if (open > close) continue;
    if (m.index < 8) continue;
    return m.index + (m[0] === '.' ? 0 : 1);
  }
  return s.length;
}

const PARTICLE = /^(van|von|de|der|da|di|du|le|la|el|al)$/i;

/** Yazar kısmından soyadlarını çıkarır. */
export function parseAuthors(part) {
  let p = String(part).replace(/\(?\s*(ed|eds|haz|der|çev|ed\.?\s*by)\.?\s*\)?\s*[.,]?\s*$/i, '').trim();
  p = p.replace(/[,.\s]+$/, '');
  if (!p) return [];
  // Kurumsal yazar: virgül yok, birkaç kelime
  if (!/,/.test(p) && !/\b(ve|and|&)\b/.test(p) && p.split(/\s+/).length > 3) return [p];

  const out = [];
  // "Soyad, A. B., Soyad2, C. & Soyad3, D." ya da "Soyad, Ad ve Soyad2, Ad2"
  const chunks = p.split(/\s*(?:&|\bve\b|\band\b|;)\s*/).flatMap((c) => splitCommaAuthors(c));
  for (const c of chunks) {
    const name = c.trim();
    if (!name) continue;
    if (/^(vd|et al|ve ark|diğerleri|others)\.?$/i.test(name)) continue;
    const surname = name.split(',')[0].trim();
    if (!surname) continue;
    const words = surname.split(/\s+/);
    // "Pierre Bourdieu" biçiminde virgülsüz ad: son kelime soyadıdır
    let s = name.includes(',') ? surname : words.length > 1 && !PARTICLE.test(words[0]) ? words[words.length - 1] : surname;
    s = s.replace(/[.]$/, '');
    if (/^[A-ZÇĞİÖŞÜ]\.?$/.test(s)) continue;
    if (s.length > 1) out.push(s);
  }
  return out.slice(0, 20);
}

function splitCommaAuthors(chunk) {
  // "Soyad, A., Soyad2, B." -> ["Soyad, A.", "Soyad2, B."]
  const parts = chunk.split(/,\s*/);
  const res = [];
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i];
    const b = parts[i + 1];
    if (b !== undefined && /^([A-ZÇĞİÖŞÜ]\.\s?-?)+([A-ZÇĞİÖŞÜ]\.?)?$|^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+(\s[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)?(\s[A-ZÇĞİÖŞÜ]\.)?$/.test(b.trim()) && !/\s/.test(a.trim().replace(/^(van|von|de|der|da|di|du|le|la|el|al)\s/i, ''))) {
      res.push(`${a}, ${b}`);
      i++;
    } else {
      res.push(a);
    }
  }
  return res;
}

export function detectType(raw) {
  const r = raw.toLowerCase();
  if (/(yüksek lisans|doktora|sanatta yeterlik|tez(i)?\b|thesis|dissertation|ulusal tez merkezi|tez\.yok)/.test(r)) return 'thesis';
  if (/(\biçinde|\bin:|\bin [a-zçğıöşü]\. |\(eds?\.\)|\(ed\.\)|\(haz\.\)|\(der\.\)|\(ed\.?\)\s*,)/.test(r) && !/\d+\s*\(\d+\)/.test(r)) return 'chapter';
  if (/\d+\s*\(\s*\d+\s*\)\s*[,:]\s*\d+|cilt|vol\.|sayı|issue|journal|dergisi|review|quarterly|bulletin|annals/.test(r)) return 'article';
  if (/(yayın(lar)?ı|yayınevi|yayıncılık|kitabevi|press|publish|books|basım|baskı|edition|matbaa|çev\.|trans\.)/.test(r)) return 'book';
  if (/(erişim|retrieved|accessed|adresinden|from https?:)/.test(r) || (/https?:\/\//.test(r) && !/doi\.org/.test(r))) return 'web';
  if (/(rapor|report|kanun|resmî gazete|resmi gazete|yönetmelik)/.test(r)) return 'report';
  return 'article';
}

/** Kaynakça metnini ayrıştırılmış kaynak listesine çevirir. */
export function parseBibliography(text) {
  return splitReferences(text).map((r, i) => ({ id: i + 1, ...parseReference(r) }));
}

/** Uzun bir metinde (yapıştırılmış DergiPark sayfası ya da PDF) kaynakça bölümünü bulur. */
export function findBibliographySection(text) {
  const t = String(text || '');
  const headRe = /(^|\n)\s*(KAYNAKÇA|Kaynakça|KAYNAKLAR|Kaynaklar|REFERENCES|References|BIBLIOGRAPHY|Bibliography|Yararlanılan Kaynaklar|YARARLANILAN KAYNAKLAR)\s*:?\s*(\n|$)/g;
  let last = null;
  let m;
  while ((m = headRe.exec(t))) last = m;
  if (!last) return null;
  let body = t.slice(last.index + last[0].length);
  const stop = body.search(/\n\s*(Extended (Summary|Abstract)|EXTENDED (SUMMARY|ABSTRACT)|Genişletilmiş Özet|GENİŞLETİLMİŞ ÖZET|Ek(ler)?\s*\d*\s*\n|EK(LER)?\s*\d*\s*\n|Appendix|APPENDIX|Toplam\s+\d+\s+Atıf|Ayrıntılar\s*\n|Kaynak Göster|Atıflar\s*\n|Etik Beyan|Ethical Statement|Çıkar Çatışması|Yazar Katkı)/);
  if (stop > 0) body = body.slice(0, stop);
  return body.trim();
}
