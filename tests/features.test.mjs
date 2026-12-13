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
