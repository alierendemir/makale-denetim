// Kaynakça metnini tek tek kaynaklara ayırır ve her kaynaktan künye bilgilerini çıkarır.
// APA ve Türkçe dergilerde yaygın yazım biçimleri hedeflenmiştir. Ayrıştırma kusursuz değildir,
// bu yüzden veri tabanı aramasında ham metin de kullanılır.

const UP = 'A-ZÇĞİÖŞÜÂÎÛ';
const LOW = 'a-zçğıöşüâîû';
const YEAR_RE = /\b(1[5-9]\d\d|20\d\d)([a-z])?\b/;
const HEADING_START = /^\s*(KAYNAKÇA|Kaynakça|KAYNAKLAR|Kaynaklar|REFERENCES|References|BIBLIOGRAPHY|Bibliography|Yararlanılan Kaynaklar|YARARLANILAN KAYNAKLAR)\s*:?\s*\n/;
const NUM_START = /^\s*(\[\d{1,3}\]|\d{1,3}[.)]\s|\(\d{1,3}\)\s|[•\-–]\s)/;

/** DOI'yi metinden çıkarır. Satır sonunda bölünmüş ya da boşluklu yazılmış DOI'leri birleştirir. */
export function extractDoi(s) {
  const t = String(s)
    .replace(/doi\.org\/\s+/gi, 'doi.org/')
    .replace(/\b10\.\s+(\d{4,9})/g, '10.$1')
    .replace(/\b(10\.\d{4,9})\s*\/\s*/g, '$1/');
  const m = t.match(/\b(10\.\d{4,9}\/[^\s"<>]*)/i);
  if (!m) return null;
  let doi = m[1];
  // "https://doi.org/10.32449/" + alt satırda "egetdid.1345814" gibi bölünmeler
  const cont = t.slice(m.index + m[0].length).match(/^\s+([^\s"<>]+)\s*$/);
  if (cont && /^[\w.\-()/;:]+$/.test(cont[1])) {
    const piece = cont[1];
    const split = /[./\-_:]$/.test(doi) || doi.endsWith('/');
    const looksDoiPart = /^[a-z0-9]/.test(piece) && /[\d.]/.test(piece) && !/^\d{4}\.?$/.test(piece);
    if (split || looksDoiPart) doi += piece;
  }
  doi = doi.replace(/[.,;:\]]+$/, '');
  // Kapanmamış sondaki parantezi at
  if (doi.endsWith(')') && (doi.match(/\(/g) || []).length < (doi.match(/\)/g) || []).length) doi = doi.slice(0, -1);
  if (!/^10\.\d{4,9}\/\S+/.test(doi)) return null;
  return doi;
}

/** Kaynakça bölümündeki satırları kaynaklara böler. */
export function splitReferences(text) {
  if (!text) return [];
  let t = String(text).replace(/\r/g, '').replace(/­/g, '');
  // Baştaki "Kaynakça" başlığını at
  t = t.replace(HEADING_START, '');
  // DOI içinde satır sonuna düşen tireyi koru: "j.soc-\nsci" -> "j.soc-sci"
  t = t.replace(/(10\.\d{4,9}\/\S*-)\n\s*(\S)/g, '$1$2');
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

  // Yıl künyenin sonlarındaysa ISNAD, Chicago ya da MLA biçimidir:
  // "Kongar, Emre. Toplumsal Değişme Kuramları. İstanbul: Remzi Kitabevi, 2010."
  const noUrl = raw.replace(/https?:\/\/\S+/g, '').trim();
  const lead = leadingAuthorEnd(raw);
  const yearLate = yearIdx < 0 || yearIdx > noUrl.length * 0.55 || yearIdx > 120;
  if (lead > 0 && yearLate && !/^\s*\(/.test(raw.slice(lead + 1).trim())) {
    ref.style = 'isnad';
    ref.authors = parseAuthors(raw.slice(0, lead));
    let rest = raw.slice(lead + 1).trim();
    const q = rest.match(/^["“”«‘'](.+?)["“”»’']\s*[.,]?/);
    if (q) {
      ref.title = q[1].trim().replace(/[.,]$/, '');
      rest = rest.slice(q[0].length).trim();
    } else {
      const end = findSentenceEnd(rest);
      ref.title = rest.slice(0, end).trim().replace(/[.,]$/, '');
      rest = rest.slice(end + 1).trim();
    }
    ref.container = rest.split(/\s\d|[,.(](?:\s|$)/)[0].replace(/^(In|İçinde|içinde)\s*:?\s*/i, '').trim();
    ref.type = detectType(raw, ref);
    ref.etal = ETAL.test(raw.slice(0, lead + 1));
    return ref;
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
  ref.type = detectType(raw, ref);
  ref.etal = ETAL.test(authorPart);
  return ref;
}

const ETAL = /(?:^|[\s,])(vd\.|et al\.?|ve ark\.|ve diğerleri)/i;

/**
 * Künyenin başındaki yazar bölümünün bittiği noktayı (nokta) döndürür, bulamazsa -1.
 * "Kongar, Emre." | "Seçkin Halaç, Duygu - Meşe, Gülgün." | "Smith, J. A. ve Jones, K."
 */
export function leadingAuthorEnd(raw) {
  const s = String(raw);
  if (!new RegExp(`^(?:(?:van|von|de|der|da|di|du|le|la|el|al)\\s+)?[${UP}][${LOW}${UP}'’\\-]+(?:\\s[${UP}][${LOW}${UP}'’\\-]+)?\\s*,\\s*[${UP}]`).test(s)) return -1;
  const re = /\.(?=\s+|$)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m.index > 200) return -1;
    const word = (s.slice(0, m.index).match(/[\p{L}]+$/u) || [''])[0];
    const after = s.slice(m.index + 1).trim();
    if (word.length <= 1) {
      // Baş harf: ardından başka baş harf, bağlaç ya da yeni yazar geliyorsa yazarlar sürüyor
      if (/^([\p{Lu}]\.|ve\b|and\b|&|-\s|–\s|,)/u.test(after)) continue;
      if (/^[\p{Lu}][\p{L}'’\-]+\s*,\s*[\p{Lu}]/u.test(after)) continue;
      return m.index;
    }
    if (/^(vd|ark|al)$/i.test(word)) return m.index;
    // "Ed." "Haz." gibi ekler yazar bölümünün parçasıdır
    if (/^(ed|eds|haz|der|çev)$/i.test(word)) continue;
    // Yazar bölümünde yalnızca ad, virgül, tire ve bağlaçlar bulunur
    const part = s.slice(0, m.index);
    if (/\d|[:;"“”(]/.test(part)) return -1;
    return m.index;
  }
  return -1;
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
  p = p.replace(/[,.\s]+$/, '').replace(/\s*,?\s*(vd|et al|ve ark|ve diğerleri)\.?$/i, '').replace(/[,.\s]+$/, '');
  if (!p) return [];
  // Kurumsal yazar: virgül yok, birkaç kelime
  if (!/,/.test(p) && !/\b(ve|and|&)\b/.test(p) && p.split(/\s+/).length > 3) return [p];

  const out = [];
  // "Soyad, A. B., Soyad2, C. & Soyad3, D." ya da "Soyad, Ad ve Soyad2, Ad2"
  const chunks = p.split(/\s*(?:&|\bve\b|\band\b|;|\s[-–]\s)\s*/).flatMap((c) => splitCommaAuthors(c));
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
  // "Seçkin Halaç, Duygu" gibi tek "Soyad, Ad" parçası (ISNAD'da yazarlar " - " ile ayrılır)
  if (parts.length === 2 && /^[\p{Lu}][\p{Ll}'’\-]+(\s[\p{Lu}][\p{Ll}'’\-]+)?(\s[\p{Lu}]\.)?$|^([\p{Lu}]\.\s?-?)+$/u.test(parts[1].trim())) return [chunk];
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

const CITY_PUB = /\b(İstanbul|Istanbul|Ankara|İzmir|Izmir|Bursa|Konya|Eskişehir|Erzurum|Kayseri|Trabzon|Samsun|Adana|Antalya|Diyarbakır|Malatya|Sakarya|Kocaeli|Lefkoşa|Gaziantep|Van|Elazığ|Isparta|Bolu|Denizli|Kahramanmaraş|Sivas|Edirne|Çanakkale|New York|London|Londra|Paris|Oxford|Cambridge|Chicago|Berlin|Boston|Los Angeles|Princeton|Stanford|Thousand Oaks|Malden|Abingdon|Baltimore|Berkeley|Durham|Minneapolis|Bloomington|Frankfurt|Leiden|Amsterdam|Wiesbaden|Basingstoke|Newbury Park|Beverly Hills|Harmondsworth|Middlesex|Westport|Philadelphia|Toronto)\s*:\s*[\p{Lu}]/u;
const PUBLISHERS = 'Metis|İletişim|Iletisim|Remzi|Bağlam|Ayrıntı|İmge|Dost|Nobel|Pegem|Seçkin|Siyasal|Phoenix|Doğu Batı|Yapı Kredi|YKY|Türkiye İş Bankası|İş Bankası|Can|Everest|Alfa|Say|Kabalcı|Anı|Vadi|Ötüken|Timaş|Küre|Dergâh|Dergah|Beta|Literatür|Paradigma|Kırmızı Kedi|Sel|Hece|Ketebe|Belge|Versus|Ütopya|Notos|Orient|Ensar|İnsan|Kapı|Hil|Yordam|Nirengi|Liberte|Doruk|Palme|Akçağ|Lotus|Harmoni|Detay|Ekin|Umuttepe|Atıf|Pinhan|Tekin|Gündoğan|Cem|Kalkedon|Sentez|İthaki|Agora|Otonom|Sümer|Kitap|Pinhan|Türk Tarih Kurumu|TTK|Türk Dil Kurumu|TDK|Diyanet|TDV|İSAM|Routledge|Sage|SAGE|Polity|Verso|Blackwell|Wiley|Wiley-Blackwell|Penguin|Vintage|Basic Books|Free Press|Macmillan|Palgrave|Palgrave Macmillan|Springer|Bloomsbury|Edward Elgar|Allen & Unwin|Doubleday|Harper|HarperCollins|Anchor|Pluto|Zed|I\\. ?B\\. Tauris|Norton|Beacon|Guilford|Brill|Hurst|Penguin Books|Fontana|Basil Blackwell|Allyn & Bacon|Pearson|McGraw-Hill|Prentice Hall|Simon & Schuster|Random House|Knopf|Picador|Granta|Continuum|Ashgate|Rowman & Littlefield|Lexington|Transaction';
const PUB_END = new RegExp(`(?:^|[:.,]\\s*)(?:${PUBLISHERS}|[\\p{Lu}][\\p{L}.&\\- ]{0,40}(?:University Press|Üniversitesi Yayınları|Press))(?:\\s+(?:Yayın\\p{L}*|Kitabevi|Yayınevi|Press|Books|Publishing|Publications|Publishers|Basımevi|Matbaası))?\\s*(?:,\\s*(?:1[5-9]|20)\\d\\d[a-z]?)?\\.?\\s*$`, 'u');

/** Künyede bir yayınevi adı varsa onu döndürür ("Columbia University Press", "İstanbul: İletişim" gibi). */
export function publisherOf(raw) {
  const noUrl = String(raw || '').replace(/https?:\/\/\S+|doi:\s*\S+/gi, '').trim();
  const city = noUrl.match(new RegExp(CITY_PUB.source.replace('\\s*:\\s*[\\p{Lu}]', '\\s*:\\s*([\\p{Lu}][^,.;]{1,60})'), 'u'));
  if (city) return city[2].trim();
  const m = noUrl.match(PUB_END);
  if (!m) return '';
  const pub = m[0].replace(/^[:.,\s]+/, '').replace(/,\s*(?:1[5-9]|20)\d\d[a-z]?\.?\s*$/, '').replace(/\.\s*$/, '').trim();
  // Başlığın sonu yayınevine karışmışsa yalnız son cümleyi al
  return pub.split(/\.\s+/).pop().trim();
}

/** Künyenin türünü tahmin eder: makale, kitap, kitap bölümü, tez, web ya da rapor. */
export function detectType(raw, ref = null) {
  const r = raw.toLowerCase();
  const noUrl = raw.replace(/https?:\/\/\S+|doi:\s*\S+/gi, '').trim();
  if (/(yüksek lisans|doktora|sanatta yeterlik|tez(i)?\b|thesis|dissertation|ulusal tez merkezi|tez\.yok)/.test(r)) return 'thesis';
  // ISNAD/Chicago kitap bölümü: “Bölüm”. Kitap Adı. ed. Ad Soyad. ...
  if (ref?.style === 'isnad' && /[.,]\s*(?:ed|eds|haz|der|yay\. haz)\.\s+\p{Lu}/u.test(raw)) return 'chapter';
  if (/(\biçinde|\bin:|\bin [a-zçğıöşü]\. |\(eds?\.\)|\(ed\.\)|\(haz\.\)|\(der\.\)|\(ed\.?\)\s*,|\bed\. by\b)/.test(r) && !/\d+\s*\(\d+\)\s*[,:]/.test(r)) return 'chapter';
  const journalLike = /\d+\s*[(/]\s*\d+\s*\)?\s*[,:]\s*\d+|\bcilt\b|\bvol\.|\bsayı\b|\bissue\b|journal|dergisi|review|quarterly|bulletin|annals|studies\s*,?\s*\d|\bsosyoloji\s+dergisi/.test(r);
  const bookLike = /(yayın(lar)?ı|yayınevi|yayıncılık|kitabevi|basımevi|press|publish|\bbooks\b|\d+\.\s*bas(ı|k)\w*|edition|matbaa|çev\.|\btrans\.|translated)/.test(r) || CITY_PUB.test(raw) || PUB_END.test(noUrl);
  if (journalLike && !CITY_PUB.test(raw)) return 'article';
  if (bookLike) return 'book';
  if (/(erişim|retrieved|accessed|adresinden|from https?:)/.test(r) || (/https?:\/\//.test(r) && !/doi\.org/.test(r))) return 'web';
  if (/(rapor|report|kanun|resmî gazete|resmi gazete|yönetmelik)/.test(r)) return 'report';
  if (journalLike || /10\.\d{4,9}\//.test(raw)) return 'article';
  // Yıldan sonra cilt, sayı ya da sayfa numarası yoksa büyük olasılıkla kitaptır (APA: "... Başlık. Metis.")
  if (ref && ref.style !== 'isnad' && ref.year) {
    const after = noUrl.slice(noUrl.indexOf(String(ref.year)) + 4);
    if (!/\d/.test(after.replace(/\(\s*\d+\.?\s*(bs|bas\w*|ed)\.?\s*\)/gi, ''))) return 'book';
  }
  if (ref && ref.style === 'isnad' && !/\d+\s*[-–]\s*\d+/.test(noUrl)) return 'book';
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
