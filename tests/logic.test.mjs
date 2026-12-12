// Çalıştırmak için: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBibliography, findBibliographySection } from '../js/refparse.js';
import { checkReference } from '../js/lookup.js';
import { scoreArticle, findDuplicates } from '../js/score.js';
import { extractCitations, matchCitations } from '../js/intext.js';
import { compareAbstracts } from '../js/abstracts.js';
import { buildLetter } from '../js/letter.js';
import { buildPrompt } from '../js/prompt.js';
import { net, titleSim } from '../js/util.js';
import { mockFetch } from './fixtures/mockapi.mjs';

net.fetchImpl = mockFetch;

const BIB = `Arık, E. ve Akboğa, S. (2017). Sosyoloji alanındaki Türkiye adresli bilimsel yayınların incelemesi. İnsan ve Toplum Bilimleri Araştırmaları Dergisi, 6(2), 1-20.
Akyuz, N. (2009). The history of the sociology of religion in Turkey. Social Compass, 56(1), 47-58. https://doi.org/10.1177/0037768608100341
Granovetter, M. S. (1973). The strength of weak ties. American Journal of
Sociology, 78(6), 1360-1380. https://doi.org/10.1086/225469
Granovetter, M. (1983). The strength of weak ties. American Journal of Sociology, 78(6), 1360-1380.
Wakefield, A. J., Murch, S. H. ve Anthony, A. (1998). Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children. The Lancet, 351(9103), 637-641. https://doi.org/10.1016/S0140-6736(97)11096-0
Smith, J. (2019). Gender and labor among invisible imaginary workers in Ankara. Journal of Imaginary Studies, 12(3), 44-60.
Yılmaz, A. (2015). Kentte kadın emeği (Yayımlanmamış yüksek lisans tezi). Ankara Üniversitesi, Ankara.
Giddens, A. (2008). Sosyoloji (H. Özel ve C. Güzel, Çev.). Kırmızı Yayınları.
Demir, B. (2031). Gelecekten bir makale. Sosyoloji Dergisi, 1(1), 1-2.`;

test('kaynakça satırlara doğru ayrılır', () => {
  const refs = parseBibliography(BIB);
  assert.equal(refs.length, 9);
  assert.equal(refs[2].year, 1973);
  assert.match(refs[2].title, /strength of weak ties/i);
  assert.deepEqual(refs[0].authors, ['Arık', 'Akboğa']);
  assert.equal(refs[6].type, 'thesis');
  assert.equal(refs[7].type, 'book');
  assert.equal(refs[4].doi, '10.1016/S0140-6736(97)11096-0');
});

test('sayfa metninden Kaynakça bölümü bulunur', () => {
  const page = `Başlık\nÖz\nBir şeyler.\nKaynakça\n${BIB}\nToplam 12 Atıf\nAyrıntılar`;
  const sec = findBibliographySection(page);
  assert.ok(sec.startsWith('Arık'));
  assert.ok(!sec.includes('Toplam 12'));
});

test('veri tabanı kontrolleri', async () => {
  const refs = parseBibliography(BIB);
  const res = [];
  for (const r of refs) res.push(await checkReference(r));
  const by = (i) => res[i];

  // Türkçe makale başlıkla bulunur
  assert.equal(by(0).status, 'ok', JSON.stringify(by(0).issues));
  // DOI başka bir yayına ait
  assert.equal(by(1).status, 'problem');
  assert.ok(by(1).issues.some((i) => i.code === 'doi-other'));
  // Doğru künye
  assert.equal(by(2).status, 'ok', JSON.stringify(by(2).issues));
  // Yıl yanlış (1983 yerine 1973)
  assert.equal(by(3).status, 'warn');
  assert.ok(by(3).issues.some((i) => i.code === 'year'));
  // Geri çekilmiş yayın
  assert.ok(by(4).issues.some((i) => i.code === 'retracted'));
  // Bulunamayan makale
  assert.equal(by(5).status, 'problem');
  assert.ok(by(5).issues.some((i) => i.code === 'notfound'));
  // Tez ve kitap ağır sorun sayılmaz
  assert.equal(by(6).status, 'unverified');
  assert.equal(by(7).status, 'unverified');
  // Gelecek yıl
  assert.ok(by(8).issues.some((i) => i.code === 'future'));

  const sc = scoreArticle(res);
  assert.ok(sc.score >= 1 && sc.score <= 3, `puan ${sc.score}`);
  assert.equal(sc.retracted, 1);
});

test('temiz kaynakça 5 puan alır', () => {
  const ok = Array.from({ length: 20 }, (_, i) => ({ ref: { id: i }, status: 'ok', issues: [] }));
  assert.equal(scoreArticle(ok).score, 5);
  const bad = ok.map((r, i) => (i < 10 ? { ...r, status: 'problem', issues: [{ severity: 'serious' }] } : r));
  assert.equal(scoreArticle(bad).score, 1);
});

test('mükerrer kaynak bulunur', () => {
  const refs = parseBibliography(`${BIB}\nGranovetter, M. S. (1973). The strength of weak ties. American Journal of Sociology, 78(6), 1360-1380. https://doi.org/10.1086/225469`);
  assert.ok(findDuplicates(refs).length >= 1);
});

test('metin içi atıflar kaynakçayla eşleşir', () => {
  const refs = parseBibliography(BIB);
  const body = `Zayıf bağlar ağların uzak kesimlerine ulaşır (Granovetter, 1973: 1362). Arık ve Akboğa (2017) yayınları incelemiştir.
  Bourdieu (1986) sermaye türlerini ayırır. Giddens'a (2008) göre toplum değişir. Benzer bulgular vardır (Smith, 2018; Tablo 2, 2019).`;
  const cites = extractCitations(body);
  const mc = matchCitations(cites, refs);
  assert.ok(mc.missing.some((m) => m.surname === 'Bourdieu'));
  assert.ok(mc.yearMismatch.some((y) => y.cite.surname === 'Smith'));
  assert.ok(!mc.missing.some((m) => /Tablo/.test(m.surname)));
  assert.ok(mc.uncited.some((r) => r.authors[0] === 'Wakefield'));
  assert.ok(mc.matched >= 3);
});

test('öz ve özet karşılaştırması sayı farkını yakalar', () => {
  const tr = 'Bu çalışmada 1900-2016 yılları arasında yayımlanan 491 sosyoloji yayını incelenmiştir. Yayınların yüzde 98\'i İngilizcedir. Nicel içerik analizi kullanılmıştır.';
  const en = 'This study examines 419 sociology publications published between 1900 and 2016. About 98% are in English.';
  const { findings } = compareAbstracts(tr, en, ['sosyoloji', 'bibliyometri'], ['sociology']);
  const txt = findings.map((f) => f.text).join(' | ');
  assert.match(txt, /491/);
  assert.match(txt, /419/);
  assert.match(txt, /içerik analizi/);
  assert.match(txt, /Anahtar kelime/);
  assert.doesNotMatch(txt, /98/);
});

test('mektup ve istem oluşturulur, gönderim içermez', () => {
  const l = buildLetter({ kind: 'concern', findings: ['Kaynak 2 yanlış DOI taşıyor.'], article: { title: 'Örnek', doi: '10.1/x' } });
  assert.match(l, /Sayın Editör/);
  assert.match(l, /Kaynak 2/);
  const en = buildLetter({ kind: 'retraction', lang: 'en', anonymous: false, senderName: 'Dr. X' });
  assert.match(en, /Dear Editor/);
  assert.match(en, /Dr\. X/);
  const p = buildPrompt({ title: 'T', body: 'metin', focus: { gender: true } });
  assert.match(p, /mağduru suçlayan/);
});

test('başlık benzerliği Türkçe karakterlere duyarsızdır', () => {
  assert.ok(titleSim('Kentte kadın emeği', 'KENTTE KADIN EMEĞİ') > 0.95);
  assert.ok(titleSim('The strength of weak ties', 'Islam and the Turkish Cypriots') < 0.2);
});
