// PDF'ten satır satır metin çıkarır ve makalenin bölümlerini (öz, abstract, gövde, kaynakça) bulur.
// pdf.js belgesi (PDFDocumentProxy) alır, tarayıcıda ve Node'da çalışır.

import { findBibliographySection } from './refparse.js';

/** Sayfaların metnini satırlara ayırarak çıkarır. */
export async function extractPages(pdf, onProgress) {
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    pages.push({ num: p, lines: itemsToLines(tc.items) });
    onProgress?.(p, pdf.numPages);
  }
  return pages;
}

function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!('str' in it)) continue;
    const y = Math.round(it.transform[5]);
    const x = it.transform[4];
    const h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.35));
    if (!row) {
      row = { y, h, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, str: it.str, w: it.width || 0 });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((r) => {
      r.parts.sort((a, b) => a.x - b.x);
      let s = '';
      let lastEnd = null;
      for (const part of r.parts) {
        if (lastEnd !== null && part.x - lastEnd > 1.5 && !s.endsWith(' ') && !part.str.startsWith(' ')) s += ' ';
        s += part.str;
        lastEnd = part.x + part.w;
      }
      return s.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}

/** Sayfa numaralarını, tekrar eden üst/alt bilgi satırlarını temizleyip tek metin oluşturur. */
export function joinPages(pages) {
  // Yalnız sayfanın ilk ve son iki satırı üst/alt bilgi adayı sayılır.
  // Bu satırlar sayfaların önemli bir kısmında tekrar ediyorsa atılır (dergi adı, yazar adı, sayfa numarası).
  const edge = (lines, i) => i < 2 || i >= lines.length - 2;
  const keyOf = (l) => l.replace(/\d+/g, '#');
  const freq = new Map();
  for (const p of pages) {
    const seen = new Set();
    p.lines.forEach((l, i) => {
      if (!edge(p.lines, i)) return;
      const k = keyOf(l);
      if (seen.has(k)) return;
      seen.add(k);
      freq.set(k, (freq.get(k) || 0) + 1);
    });
  }
  const minRepeat = Math.max(3, Math.ceil(pages.length * 0.4));
  const lineIndex = []; // her satırın sayfa numarası
  const out = [];
  for (const p of pages) {
    p.lines.forEach((l, i) => {
      if (edge(p.lines, i) && pages.length >= 4 && (freq.get(keyOf(l)) || 0) >= minRepeat && l.length < 160) return;
      if (/^\d{1,4}$/.test(l)) return; // yalnız sayfa numarası
      out.push(l);
      lineIndex.push(p.num);
    });
  }
  return { text: out.join('\n'), lines: out, lineIndex };
}

/** Satır sonu tirelemesini birleştirir. */
export function dehyphenate(text) {
  return text.replace(/([a-zçğıöşü])-\n([a-zçğıöşü])/g, '$1$2');
}

function between(text, startRe, endRe, maxLen = 4000) {
  const s = text.search(startRe);
  if (s < 0) return '';
  const afterHead = text.slice(s).replace(startRe, '');
  const e = afterHead.search(endRe);
  return (e >= 0 ? afterHead.slice(0, e) : afterHead.slice(0, maxLen)).trim();
}

/** Makalenin bölümlerini bulur. */
export function findSections(text, { paragraphs = false } = {}) {
  const t = paragraphs ? text : dehyphenate(text);
  // PDF'te anahtar kelimeler bir sonraki satıra taşabilir, Word paragraflarında taşmaz.
  const more = paragraphs ? '' : '(\\n[^\\n]{0,80})?';
  const abstractTr = between(t, /(^|\n)\s*(ÖZ|Öz|ÖZET|Özet)\s*[:.]?\s*(\n|\s)/, /\n\s*(Anahtar (Kelimeler|Sözcükler)|ANAHTAR (KELİMELER|SÖZCÜKLER))/);
  const abstractEn = between(t, /(^|\n)\s*(ABSTRACT|Abstract)\s*[:.]?\s*(\n|\s)/, /\n\s*(Key ?words|KEY ?WORDS|Keywords|KEYWORDS)/);
  const kwTr = (t.match(new RegExp(`(Anahtar (Kelimeler|Sözcükler)|ANAHTAR (KELİMELER|SÖZCÜKLER))\\s*:?\\s*([^\\n]+${more})`)) || [])[4] || '';
  const kwEn = (t.match(new RegExp(`(Key ?words|KEY ?WORDS)\\s*:?\\s*([^\\n]+${more})`)) || [])[2] || '';
  const bibliography = findBibliographySection(t) || '';
  let body = t;
  const bibHead = t.search(/\n\s*(KAYNAKÇA|Kaynakça|KAYNAKLAR|Kaynaklar|REFERENCES|References|BIBLIOGRAPHY|Bibliography|Yararlanılan Kaynaklar)\s*:?\s*\n(?![\s\S]*\n\s*(KAYNAKÇA|Kaynakça|KAYNAKLAR|Kaynaklar|REFERENCES|References)\s*:?\s*\n)/);
  if (bibHead > 0) body = t.slice(0, bibHead);
  return {
    abstractTr: oneLine(abstractTr),
    abstractEn: oneLine(abstractEn),
    keywordsTr: splitKw(kwTr),
    keywordsEn: splitKw(kwEn),
    body,
    bibliography,
  };
}

const oneLine = (s) => s.replace(/\s*\n\s*/g, ' ').trim();
const splitKw = (s) =>
  oneLine(s)
    .replace(/\.$/, '')
    .split(/[,;]/)
    .map((k) => k.trim())
    .filter((k) => k && k.length < 60);
