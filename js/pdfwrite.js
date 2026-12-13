// Denetim raporunu, dış kitaplık kullanmadan, Türkçe harfleri destekleyen bir PDF dosyasına yazar.
// Yazı tipi her PDF okuyucuda bulunan Helvetica'dır. Ğ, İ, Ş, ğ, ı, ş harfleri kodlama tablosuna eklenir.

const DIFF = { Ğ: 208, İ: 221, Ş: 222, ğ: 240, ı: 253, ş: 254 };
const DIFF_NAMES = '/Differences [208 /Gbreve 221 /Idotaccent 222 /Scedilla 240 /gbreve 253 /dotlessi 254 /scedilla]';
// Windows-1252'de 128-159 aralığına düşen karakterler
const CP1252 = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
const REPLACED = new Set([208, 221, 222, 240, 253, 254]);

/** Bir karakteri yazı tipindeki kod numarasına çevirir, karşılığı yoksa soru işareti döner. */
export function codeOf(ch) {
  if (DIFF[ch]) return DIFF[ch];
  if (CP1252[ch]) return CP1252[ch];
  const c = ch.codePointAt(0);
  if (c === 9) return 32;
  if (c >= 32 && c < 127) return c;
  if (c >= 160 && c < 256 && !REPLACED.has(c)) return c;
  return 63;
}

// Helvetica karakter genişlikleri (1000 birimde), ASCII 32-126
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BASE = { Ç: 'C', ç: 'c', Ö: 'O', ö: 'o', Ü: 'U', ü: 'u', Ğ: 'G', ğ: 'g', Ş: 'S', ş: 's', İ: 'I', ı: 'i', Â: 'A', â: 'a', Î: 'I', î: 'i', Û: 'U', û: 'u', é: 'e', è: 'e', á: 'a', à: 'a', ä: 'a', ë: 'e', ï: 'i', ó: 'o', ú: 'u', ñ: 'n', É: 'E', Á: 'A' };
const WIDE = { '—': 1000, '…': 1000, '–': 556, '•': 350, '‘': 222, '’': 222, '“': 333, '”': 333, '€': 556, '™': 1000 };

function charWidth(ch) {
  const b = BASE[ch] || ch;
  const c = b.codePointAt(0);
  if (c >= 32 && c <= 126) return ch === 'ı' ? 278 : W[c - 32];
  return WIDE[ch] || 556;
}

export function textWidth(s, size, bold = false) {
  let w = 0;
  for (const ch of s) w += charWidth(ch);
  return (w * size * (bold ? 1.08 : 1)) / 1000;
}

/** Satırı verilen genişliğe sığacak parçalara böler, baştaki girintiyi devam satırlarında korur. */
export function wrapLine(line, max, size, bold = false) {
  const indent = (line.match(/^\s*/) || [''])[0];
  const cont = `${indent}  `;
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const out = [];
  let cur = indent;
  const fits = (s) => textWidth(s, size, bold) <= max;
  for (let w of words) {
    const lead = cur.trim() ? `${cur} ` : cur;
    if (fits(lead + w)) {
      cur = lead + w;
      continue;
    }
    if (cur.trim()) out.push(cur);
    cur = out.length ? cont : indent;
    // Bağlantı gibi tek parça uzun sözcükleri harf harf böl
    while (!fits(cur + w)) {
      let i = 1;
      while (i < w.length && fits(cur + w.slice(0, i + 1))) i++;
      out.push(cur + w.slice(0, i));
      w = w.slice(i);
      cur = cont;
    }
    cur += w;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function pdfString(s) {
  let out = '(';
  for (const ch of s) {
    const c = codeOf(ch);
    if (c === 40 || c === 41 || c === 92) out += `\\${String.fromCharCode(c)}`;
    else if (c < 32 || c > 126) out += `\\${c.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(c);
  }
  return `${out})`;
}

const isHeading = (l) => l.trim().length > 3 && l.trim() === l.trim().toLocaleUpperCase('tr') && /\p{Lu}{3}/u.test(l) && !/^\s/.test(l);

/** Düz metin raporu A4 sayfalı bir PDF'e çevirir ve baytlarını döndürür. */
export function textToPdf(text, { title = 'Rapor', footer = '' } = {}) {
  const PW = 595.28;
  const PH = 841.89;
  const M = 50;
  const maxW = PW - 2 * M;
  const size = 10;
  const lead = 13.5;
  const pages = [[]];
  let y = PH - M;
  const put = (s, sz, bold) => {
    if (y - sz < M + 20) {
      pages.push([]);
      y = PH - M;
    }
    pages[pages.length - 1].push({ s, y, sz, bold });
    y -= sz === size ? lead : sz * 1.45;
  };
  String(text).split('\n').forEach((line, i) => {
    if (!line.trim()) {
      y -= lead * 0.5;
      return;
    }
    const head = isHeading(line);
    const sz = i === 0 && head ? 15 : size;
    if (head && i > 0) y -= 3;
    for (const part of wrapLine(line, maxW, sz, head)) put(part, sz, head);
  });

  const objs = [];
  const add = (body) => objs.push(body) && objs.length;
  const catalog = add('');
  const pagesId = add('');
  const enc = add(`<< /Type /Encoding /BaseEncoding /WinAnsiEncoding ${DIFF_NAMES} >>`);
  const f1 = add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding ${enc} 0 R >>`);
  const f2 = add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding ${enc} 0 R >>`);
  const kids = [];
  pages.forEach((lines, n) => {
    let c = '';
    for (const l of lines) c += `BT /${l.bold ? 'F2' : 'F1'} ${l.sz} Tf ${M} ${l.y.toFixed(2)} Td ${pdfString(l.s)} Tj ET\n`;
    const foot = `${footer}${footer ? ' · ' : ''}${n + 1} / ${pages.length}`;
    c += `0.45 g BT /F1 8 Tf ${M} ${M - 10} Td ${pdfString(foot)} Tj ET\n`;
    const content = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(title)} /Producer (Makale Denetim) >>`);

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
