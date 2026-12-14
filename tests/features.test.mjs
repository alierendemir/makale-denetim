import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFootnotes, extractCitations, matchCitations } from '../js/intext.js';
import { parseBibliography, parseReference } from '../js/refparse.js';

// İSNAD 2 örnekleri: Sakarya Üniversitesi SBE İsnad dipnotlu atıf rehberindeki kalıplar
const body = `Giriş metni burada uzun bir paragraf olarak sürer.
1 Afet İnan, Piri Reis'in Hayatı ve Eserleri (Ankara: Türk Tarih Kurumu, 2018), 22.
2 Adem Çiftci, "İslam Ceza Hukukunda Suça Teşebbüsten Vazgeçme", Cumhuriyet İlahiyat Dergisi 19/1 (Haziran 2015), 23.
3 İnan, Piri Reis'in Hayatı ve Eserleri, 34.
4 Mehmet Kalaycı, "Reflection of Tension", Ilahiyat Studies 9/2 (2018), 250.
5 a.g.e., 12.
6 Şerif Mardin, Türk Modernleşmesi (İstanbul: İletişim Yayınları, 1990), 45.
7 Hasan Yok, Olmayan Kitap (Ankara: X, 2001), 3.
Metin sürüyor (Arık, 2017) ve Arık ve Akboğa (2017) diyor, Smith vd. (2019) ise.`;
const bib = `İnan, Afet. Piri Reis'in Hayatı ve Eserleri. Ankara: Türk Tarih Kurumu, 2. Basım, 2018.
Çiftci, Adem. "İslam Ceza Hukukunda Suça Teşebbüsten Vazgeçme". Cumhuriyet İlahiyat Dergisi 19/1 (Haziran 2015), 23-46.
Kalaycı, Mehmet - Eren, Muhammet Emin. "Reflection of Tension". Ilahiyat Studies 9/2 (2018), 249-290.
Mardin, Şerif. Türk Modernleşmesi. İstanbul: İletişim Yayınları, 1991.
Arık, H., & Akboğa, S. (2017). Başlık. Dergi, 3(2), 1-20.
Smith, J., & Doe, K. (2019). Title. Journal, 1(1), 1-2.
Ayten, Ali vd. "Dini Başa Çıkma". Dinbilimleri Akademik Araştırma Dergisi 12/2 (2012), 45-79.`;

test('İSNAD dipnotları okunur, a.g.e. atlanır', () => {
  const fn = extractFootnotes(body);
  assert.deepEqual(fn.map((f) => Number(f.footnote)), [1, 2, 3, 4, 6, 7]);
  const inan = fn.filter((f) => f.surname === 'İnan');
  assert.equal(inan.length, 2);
  assert.equal(inan[1].short, true);
  assert.equal(fn.find((f) => f.surname === 'Çiftci').year, '2015');
});

test('"vd." yazar sayılmaz', () => {
  const r = parseReference('Ayten, Ali vd. "Dini Başa Çıkma". Dinbilimleri Akademik Araştırma Dergisi 12/2 (2012), 45-79.');
  assert.deepEqual(r.authors, ['Ayten']);
  assert.equal(r.etal, true);
});

test('eksik kaynak, yıl uyuşmazlığı ve yazar biçimi bulunur', () => {
  const refs = parseBibliography(bib);
  const mc = matchCitations([...extractFootnotes(body), ...extractCitations(body)], refs);
  assert.deepEqual(mc.missing.map((m) => m.surname), ['Yok']);
  assert.deepEqual(mc.yearMismatch.map((y) => [y.cite.surname, y.cite.year]), [['Mardin', '1990']]);
  const af = mc.authorForm.map((a) => `${a.ref.authors[0]}: ${a.text}`);
  assert.ok(af.some((t) => t.startsWith('Kalaycı') && t.includes('iki yazar')));
  assert.ok(af.some((t) => t.startsWith('Arık') && t.includes('iki yazar')));
  assert.ok(af.some((t) => t.startsWith('Smith') && t.includes('vd.')));
  assert.deepEqual(mc.uncited.map((u) => u.authors[0]), ['Ayten']);
});

test('aynı yazarın aynı yıla ait eserleri a, b ekiyle ayrılmalı', () => {
  const refs = parseBibliography(`Bourdieu, P. (1986). The forms of capital. In Handbook (pp. 241-258). Greenwood.
Bourdieu, P. (1986). L'illusion biographique. Actes de la recherche en sciences sociales, 62, 69-72.
Giddens, A. (1991a). Modernity and self-identity. Polity.
Giddens, A. (1991b). The consequences of modernity. Polity.`);
  const mc = matchCitations(extractCitations('(Bourdieu, 1986) ve (Giddens, 1991a; Giddens, 1991b)'), refs);
  assert.equal(mc.sameYear.length, 1);
  assert.equal(mc.sameYear[0][0].authors[0], 'Bourdieu');
});

test('sayıyla başlayan sıradan satırlar dipnot sayılmaz', () => {
  const fn = extractFootnotes(`2 numaralı tabloda 15 katılımcının yanıtları yer alıyor.
3 Ocak tarihinde yapılan görüşmeler sürdü.
12 Katılımcıların çoğu kadındır.`);
  assert.equal(fn.length, 0);
});

// ---- Geri çekme ve düzeltme bildirimleri (Crossref "updated-by") ----
import { checkReference, updateIssues } from '../js/lookup.js';
import { scoreArticle } from '../js/score.js';
import { net } from '../js/util.js';

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
// Yanıt biçimi Crossref'in 10.1016/S0140-6736(97)11096-0 kaydından alındı (13 Aralık 2026). Tarihler sadeleştirildi.
const WAKEFIELD = {
  DOI: '10.1016/s0140-6736(97)11096-0',
  title: ['RETRACTED: Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children'],
  author: [{ given: 'AJ', family: 'Wakefield' }, { given: 'SH', family: 'Murch' }, { given: 'A', family: 'Anthony' }],
  issued: { 'date-parts': [[1998, 2]] },
  'container-title': ['The Lancet'],
  ISSN: ['0140-6736'],
  volume: '351', issue: '9103', page: '637-641',
  type: 'journal-article',
  'updated-by': [
    { DOI: '10.1016/s0140-6736(04)15715-2', type: 'correction', label: 'Correction', source: 'publisher', updated: { 'date-parts': [[2004, 3, 6]] } },
    { DOI: '10.1016/s0140-6736(10)60175-4', type: 'retraction', label: 'Retraction', source: 'retraction-watch', updated: { 'date-parts': [[2010, 2, 6]] } },
  ],
};
let crCalls = [];
async function crMock(url) {
  const u = new URL(url);
  if (u.host === 'api.crossref.org') {
    crCalls.push(u.pathname);
    if (u.pathname.startsWith('/works/10.')) return json({ message: WAKEFIELD });
    const q = (u.searchParams.get('query.bibliographic') || '').toLowerCase();
    // Arama yanıtında "select" yüzünden updated-by alanı gelmez
    if (q.includes('ileal')) { const { 'updated-by': _u, ...rest } = WAKEFIELD; return json({ message: { items: [rest] } }); }
    return json({ message: { items: [] } });
  }
  if (u.host === 'api.openalex.org') return json({}, 404);
  return json({}, 404);
}

test('updated-by bildirimleri okunur bulgulara dönüşür', () => {
  const ups = [
    { type: 'correction', doi: '10.1/c', source: 'publisher', date: [2004, 3, 6] },
    { type: 'retraction', doi: '10.1/r', source: 'retraction-watch', date: [2010, 2, 6] },
    { type: 'retraction', doi: '10.1/r', source: 'retraction-watch', date: [2010, 2, 6] },
  ];
  const out = updateIssues(ups);
  assert.equal(out.length, 2);
  assert.equal(out[0].code, 'retracted');
  assert.match(out[0].text, /6 Şubat 2010/);
  assert.match(out[0].text, /Retraction Watch/);
  assert.equal(out[1].code, 'corrected');
  assert.equal(updateIssues([{ type: 'expression_of_concern', doi: '10.1/e', date: [2020] }])[0].severity, 'moderate');
});

test('DOI ile verilen geri çekilmiş yayın işaretlenir, bildirim bağlantısı eklenir', async () => {
  net.fetchImpl = crMock;
  const [ref] = parseBibliography('Wakefield, A. J., Murch, S. H., & Anthony, A. (1998). Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children. The Lancet, 351(9103), 637-641. https://doi.org/10.1016/S0140-6736(97)11096-0');
  const r = await checkReference(ref);
  assert.equal(r.status, 'problem');
  assert.ok(r.issues.some((i) => i.code === 'retracted' && /Retraction Watch/.test(i.text)));
  assert.ok(r.issues.some((i) => i.code === 'corrected'));
  assert.ok(r.extraLinks.some((l) => l.url === 'https://doi.org/10.1016/s0140-6736(10)60175-4'));
  assert.ok(scoreArticle([r]).score <= 4);
});

test('DOI olmadan bulunan yayının geri çekilmesi de görülür', async () => {
  net.fetchImpl = crMock;
  crCalls = [];
  const [ref] = parseBibliography('Wakefield, A. J., Murch, S. H., & Anthony, A. (1998). Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children. The Lancet, 351(9103), 637-641.');
  const r = await checkReference(ref);
  assert.ok(crCalls.some((p) => p.startsWith('/works/10.')));
  assert.ok(r.issues.some((i) => i.code === 'retracted'));
  assert.deepEqual(r.match.issns, ['0140-6736']);
});

test('yalnız düzeltme almış yayın puanı düşürmez', () => {
  const r = { status: 'ok', issues: [{ severity: 'info', code: 'corrected', text: '' }] };
  assert.equal(scoreArticle(Array(10).fill(r)).score, 5);
});

// ---- APA 7 ve İSNAD 2 biçim denetimi ----
import { styleOf, dominantStyle, formatNotes, suggestCitation } from '../js/format.js';

test('künye biçimi tanınır, karışık kaynakça bulunur', () => {
  const refs = parseBibliography(`Arık, H., & Akboğa, S. (2017). Başlık. Dergi, 3(2), 1-20.
Smith, J., & Doe, K. (2019). Title. Journal, 1(1), 1-2.
Bourdieu, P. (1984). Distinction. Harvard University Press.
Giddens, A. (1991). Modernity and self-identity. Polity.
İnan, Afet. Piri Reis'in Hayatı ve Eserleri. Ankara: Türk Tarih Kurumu, 2. Basım, 2018.
Çiftci, Adem. "İslam Ceza Hukukunda Suça Teşebbüsten Vazgeçme". Cumhuriyet İlahiyat Dergisi 19/1 (Haziran 2015), 23-46.`);
  assert.equal(styleOf(refs[0]), 'apa');
  assert.equal(styleOf(refs[4]), 'isnad');
  assert.equal(styleOf(refs[5]), 'isnad');
  const d = dominantStyle(refs);
  assert.equal(d.style, 'apa');
  assert.equal(d.mixed, true);
  assert.deepEqual(d.minority, [5, 6]);
});

test('biçim notları: doi:, eksik DOI, açık ad, tırnaksız İSNAD başlığı', () => {
  const [a] = parseBibliography('Bourdieu, Pierre (1983). The field of cultural production. Poetics, 12(4-5), 311-356. doi:10.1016/0304-422X(83)90012-8');
  const n = formatNotes(a, { type: 'journal-article', doi: '10.1016/0304-422x(83)90012-8', volume: '12', issue: '4-5', pages: '311-356' }, 'apa');
  assert.ok(n.some((t) => t.includes('https://doi.org')));
  assert.ok(n.some((t) => t.includes('baş harfle')));
  const [b] = parseBibliography('Wakefield, A. J., Murch, S. H., & Anthony, A. (1998). Ileal-lymphoid-nodular hyperplasia. The Lancet.');
  const nb = formatNotes(b, { type: 'journal-article', doi: '10.1016/s0140-6736(97)11096-0', volume: '351', issue: '9103', pages: '637-641' }, 'apa');
  assert.ok(nb.some((t) => t.includes('DOI\'si var')));
  assert.ok(nb.some((t) => t.includes('351(9103)')));
  assert.ok(nb.some((t) => t.includes('637-641')));
  const [c] = parseBibliography('Çiftci, Adem. İslam Ceza Hukukunda Suça Teşebbüsten Vazgeçme. Cumhuriyet İlahiyat Dergisi 19/1 (Haziran 2015), 23-46.');
  assert.ok(formatNotes(c, { type: 'journal-article' }, 'isnad').some((t) => t.includes('tırnak')));
});

test('düzeltilmiş künye APA 7 ve İSNAD 2 kalıplarına uyar', () => {
  // Kayıt bilgileri Crossref 10.1016/0304-422X(83)90012-8 ile aynıdır
  const poetics = { source: 'Crossref', type: 'journal-article', title: 'The field of cultural production, or: The economic world reversed', year: 1983, authorsStruct: [{ given: 'Pierre', family: 'Bourdieu' }], venue: 'Poetics', volume: '12', issue: '4-5', pages: '311-356', doi: '10.1016/0304-422x(83)90012-8' };
  assert.equal(suggestCitation(poetics, 'apa').text, 'Bourdieu, P. (1983). The field of cultural production, or: The economic world reversed. Poetics, 12(4-5), 311–356. https://doi.org/10.1016/0304-422x(83)90012-8');
  assert.equal(suggestCitation(poetics, 'isnad').text, 'Bourdieu, Pierre. "The field of cultural production, or: The economic world reversed". Poetics 12/4-5 (1983), 311-356. https://doi.org/10.1016/0304-422x(83)90012-8');
  const three = { ...poetics, authorsStruct: [{ given: 'Andrew J.', family: 'Wakefield' }, { given: 'Simon H.', family: 'Murch' }, { given: 'Andrew', family: 'Anthony' }] };
  assert.match(suggestCitation(three, 'apa').text, /^Wakefield, A\. J\., Murch, S\. H\., & Anthony, A\. \(1983\)/);
  assert.match(suggestCitation(three, 'isnad').text, /^Wakefield, Andrew J\. vd\. "/);
  const two = { ...poetics, authorsStruct: [{ given: 'Mehmet', family: 'Kalaycı' }, { given: 'Muhammet Emin', family: 'Eren' }] };
  assert.match(suggestCitation(two, 'isnad').text, /^Kalaycı, Mehmet - Eren, Muhammet Emin\. "/);
  const book = { source: 'Open Library', type: 'book', title: 'The field of cultural production', year: 1993, authors: ['Pierre Bourdieu'], publishers: ['Columbia University Press'] };
  assert.equal(suggestCitation(book, 'apa').text, 'Bourdieu, P. (1993). The field of cultural production. Columbia University Press.');
  assert.equal(suggestCitation(book, 'isnad').text, 'Bourdieu, Pierre. The field of cultural production. Columbia University Press, 1993.');
});

// ---- Dergiler: TR Dizin ve DOAJ ----
import { collectJournals, parseTrDizin, lookupJournals, journalLines } from '../js/journals.js';

// TR Dizin yanıt biçimi: 13 Aralık 2026'da "Toplum ve Bilim" aramasında dönen Eğitim Bilim Toplum kaydı
// (ISSN 1303-9202, dizinlendiği yıllar 2010-2019, ret yılları 2020-2023 ve 2025), kısaltılmış.
const EBT = { _source: { id: 726, title: 'Eğitim Bilim Toplum', issn: '1303-9202', eissn: null, isActive: true,
  journalYear: [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019].map((year) => ({ year })),
  rejectYearList: [2020, 2021, 2022, 2023, 2025].map((year) => ({ year })) } };
const OTHER = { _source: { id: 1, title: 'Başka Dergi', issn: '1111-2222', journalYear: [{ year: 2015 }] } };

test('TR Dizin sonucu ISSN ile süzülür, yıllar okunur', () => {
  assert.equal(parseTrDizin({ hits: { hits: [OTHER] } }, ['1303-9202']), null);
  const t = parseTrDizin({ hits: { hits: [OTHER, EBT] } }, ['1303-9202']);
  assert.equal(t.status, 'yes');
  assert.equal(t.url, 'https://search.trdizin.gov.tr/tr/dergi/detay/726');
  assert.deepEqual(t.rejected, [2020, 2021, 2022, 2023, 2025]);
  const j = { name: 'Eğitim Bilim Toplum', issns: ['1303-9202'], refs: [3], years: [2011, 2021], tr: t, doaj: { status: 'no' } };
  const lines = journalLines(j);
  assert.match(lines[0], /2010–2019/);
  assert.match(lines[0], /2020–2023, 2025/);
  assert.match(lines[0], /2021 yılı dizin kapsamı dışında/);
});

test('dergiler toplanır, ulaşılamayan kayıt doğrulanamadı olarak gösterilir', async () => {
  const results = [
    { ref: { id: 1, year: 1998 }, issues: [], match: { type: 'journal-article', venue: 'The Lancet', issns: ['0140-6736', '1474-547X'], year: 1998 } },
    { ref: { id: 2, year: 2001 }, issues: [], match: { type: 'journal-article', venue: 'The Lancet', issns: ['0140-6736'], year: 2001 } },
    { ref: { id: 3, year: 2014 }, issues: [], match: { type: 'journal-article', venue: 'Eğitim Bilim Toplum', issns: ['1303-9202'], year: 2014 } },
    { ref: { id: 4 }, issues: [], match: { type: 'book', venue: 'Polity' } },
  ];
  const list = collectJournals(results);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].refs, [1, 2]);
  net.fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.host === 'search.trdizin.gov.tr') {
      if (/Eğitim Bilim Toplum/.test(u.searchParams.get('q'))) return json({ hits: { hits: [EBT] } });
      return json({ hits: { hits: [] } });
    }
    if (u.host === 'doaj.org') throw new TypeError('Failed to fetch');
    return json({}, 404);
  };
  await lookupJournals(list);
  assert.equal(list[0].tr.status, 'no');
  assert.equal(list[0].doaj.status, 'unknown');
  assert.ok(journalLines(list[0]).some((l) => l.includes('doğrulanamadı')));
  assert.equal(list[1].tr.status, 'yes');
  assert.ok(journalLines(list[1])[0].includes('Atıf yapılan yıllar kapsamda'));
});

import { bibliographyStats, statsLines, surnames } from '../js/stats.js';

test('kaynakça istatistikleri', () => {
  const refs = parseBibliography(`Bourdieu, P. (1983). The field of cultural production. Poetics, 12(4-5), 311-356.
Kongar, Emre. Toplumsal Değişme Kuramları ve Türkiye Gerçeği. İstanbul: Remzi Kitabevi, 1999.
Demir, A. E., & Yılmaz, K. (2021). Gençlik ve aidiyet üzerine bir deneme. Sosyoloji Dergisi, 3(2), 1-10.
Demir, A. E. (2023). Dijital kuşaklar. Ankara: Siyasal Kitabevi.
Putnam, R. D. (2000). Bowling alone. New York: Simon & Schuster.`);
  assert.deepEqual(surnames('Ali Eren Demir, Kemal Yılmaz'), ['demir', 'yılmaz']);
  const s = bibliographyStats(refs, { articleYear: 2024, articleAuthors: 'Ali Eren Demir' });
  assert.equal(s.recent, 2);
  assert.equal(s.decade, 2);
  assert.equal(s.old, 3);
  assert.equal(s.median, 2000);
  assert.deepEqual(s.self, [3, 4]);
  assert.equal(s.turkish, 3);
  assert.equal(s.types.book, 3);
  const lines = statsLines(s);
  assert.match(lines[0], /Son beş yıl \(2020–2024, makalenin yılı 2024 esas alındı\): 2 kaynak, yılı belli kaynakların %40 kadarı/);
  assert.match(lines.join('\n'), /Kendine atıf: 2 kaynak \(%40\), kaynak no 3, 4/);
  const s2 = bibliographyStats(refs, { now: 2026 });
  assert.equal(s2.self, null);
  assert.match(statsLines(s2).join('\n'), /bu yıl 2026 esas alındı/);
});

import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { docxToText, unzip } from '../js/docx.js';
import { findSections } from '../js/pdftext.js';
import { textToPdf, wrapLine, textWidth, codeOf } from '../js/pdfwrite.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));

test('Word dosyasından gövde ve dipnotlar okunur (pandoc ile üretilmiş İSNAD belgesi)', async () => {
  const d = await docxToText(fixture('isnad-dipnot.docx'));
  assert.equal(d.noteCount, 4);
  assert.match(d.footnotes, /^1 Emre Kongar, Toplumsal Değişme Kuramları/);
  const s = { ...findSections(d.text, { paragraphs: true }), footnotes: d.footnotes };
  assert.deepEqual(s.keywordsTr, ['toplumsal değişme', 'modernleşme', 'Türkiye']);
  const refs = parseBibliography(s.bibliography);
  assert.deepEqual(refs.map((r) => r.authors[0]), ['Kongar', 'Bourdieu', 'Mardin']);
  const fn = extractFootnotes(`${s.body}\n${s.footnotes}`);
  const mc = matchCitations([...extractCitations(s.body), ...fn], refs);
  assert.deepEqual(mc.missing.map((m) => m.surname), ['Giddens']);
  assert.deepEqual(mc.uncited.map((u) => u.id), [3]);
});

test('LibreOffice ile kaydedilmiş APA belgesi ve "ve arkadaşları" atfı', async () => {
  const d = await docxToText(fixture('apa-libreoffice.docx'));
  const s = findSections(d.text, { paragraphs: true });
  const refs = parseBibliography(s.bibliography);
  assert.equal(refs.length, 5);
  const mc = matchCitations(extractCitations(s.body), refs);
  assert.deepEqual(mc.missing.map((m) => m.surname), ['Smith']);
  assert.deepEqual(mc.uncited, []);
});

test('zip okuyucu sıkıştırılmamış ve sıkıştırılmış girdileri açar, dipnot numarası sıraya göre verilir', async () => {
  const files = {
    'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>A &amp; B</w:t></w:r><w:r><w:footnoteReference w:id="7"/></w:r><w:r><w:tab/><w:t xml:space="preserve">C </w:t></w:r><w:del><w:r><w:delText>silindi</w:delText></w:r></w:del></w:p><w:p><w:pPr/><w:r><w:t>İkinci</w:t></w:r><w:r><w:footnoteReference w:id="3"/></w:r></w:p></w:body></w:document>',
    'word/footnotes.xml': '<w:footnotes><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="3"><w:p><w:r><w:t>Ayten, Din, 12.</w:t></w:r></w:p></w:footnote><w:footnote w:id="7"><w:p><w:r><w:t>Mardin, Toplum, 5.</w:t></w:r></w:p></w:footnote></w:footnotes>',
  };
  const parts = [];
  const central = [];
  let off = 0;
  Object.entries(files).forEach(([name, xml], i) => {
    const raw = Buffer.from(xml);
    const data = i ? deflateRawSync(raw) : raw;
    const nm = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(i ? 8 : 0, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(i ? 8 : 0, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, data);
    central.push(ch, nm);
    off += 30 + nm.length + data.length;
  });
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  const zip = Buffer.concat([...parts, cd, end]);
  assert.equal((await unzip(zip, ['word/document.xml'])).size, 1);
  const d = await docxToText(zip);
  assert.deepEqual(d.lines, ['A & B C', 'İkinci']);
  assert.equal(d.footnotes, '1 Mardin, Toplum, 5.\n2 Ayten, Din, 12.');
  await assert.rejects(docxToText(Buffer.from('PDF değil')), /Word/);
});

test('PDF rapor: Türkçe harfler kodlanır, satırlar sayfaya sığar, dosya yapısı geçerlidir', () => {
  assert.deepEqual([...'ĞİŞğışçÇöÖüÜ–'].map(codeOf), [208, 221, 222, 240, 253, 254, 231, 199, 246, 214, 252, 220, 150]);
  const long = `[5] CİDDİ SORUN: ${'Wakefield, A. J., Murch, S. H., Anthony, A. '.repeat(4)} https://doi.org/10.1016/S0140-6736(97)11096-0${'x'.repeat(120)}`;
  const parts = wrapLine(long, 495, 10);
  assert.ok(parts.length > 2);
  for (const p of parts) assert.ok(textWidth(p, 10) <= 495, p);
  assert.ok(parts.slice(1).every((p) => p.startsWith('  ')));
  const text = `MAKALE DENETİM RAPORU\n${Array.from({ length: 120 }, (_, i) => `   - Satır ${i}: Işık (ölçüm) \\ ğüşiöç`).join('\n')}`;
  const pdf = Buffer.from(textToPdf(text, { title: 'Rapor', footer: 'Makale Denetim' })).toString('latin1');
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/Count 3 /);
  assert.match(pdf, /\/Differences \[208 \/Gbreve/);
  assert.match(pdf, /\(   - Sat\\375r 0: I\\376\\375k \\\(\\366l\\347\\374m\\\) \\\\ \\360\\374\\376i\\366\\347\) Tj/);
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const offs = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  offs.forEach((o, i) => assert.equal(pdf.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
});

test('APA ad denetimi yalnız gerçekten açık yazılmış adları yakalar', () => {
  const wake = parseReference('Wakefield, A. J., Murch, S. H., Anthony, A., Linnell, J., Casson, D. M., Malik, M., ... Walker-Smith, J. A. (1998). Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children. The Lancet, 351(9103), 637-641.', 1);
  assert.ok(!formatNotes(wake, null, 'apa').some((n) => /açık yazılmış/.test(n)));
  const full = parseReference('Bourdieu, Pierre (1983). The field of cultural production. Poetics, 12(4-5), 311-356.', 2);
  assert.ok(formatNotes(full, null, 'apa').some((n) => /açık yazılmış/.test(n)));
  const second = parseReference('Demir, A. E., & Yılmaz, Kemal (2021). Bir deneme. Sosyoloji Dergisi, 3(2), 1-10.', 3);
  assert.ok(formatNotes(second, null, 'apa').some((n) => /açık yazılmış/.test(n)));
});

import { stqText } from '../js/stq.js';

test('Simple Text Query metni numaralı ve kaynak başına tek satırdır', () => {
  const refs = parseBibliography(`Bourdieu, P. (1983). The field of cultural production, or: The economic world reversed.
Poetics, 12(4-5), 311-356.
Granovetter, M. S. (1973). The strength of weak ties. American Journal of Sociology, 78(6), 1360-1380.`);
  assert.equal(stqText(refs), '1. Bourdieu, P. (1983). The field of cultural production, or: The economic world reversed. Poetics, 12(4-5), 311-356.\n2. Granovetter, M. S. (1973). The strength of weak ties. American Journal of Sociology, 78(6), 1360-1380.');
});
