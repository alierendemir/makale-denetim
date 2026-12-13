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
