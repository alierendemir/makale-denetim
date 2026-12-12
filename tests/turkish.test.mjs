// Türkçe kaynakça biçimleri (ISNAD, Chicago, APA) ve bölünmüş DOI'ler için testler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBibliography, extractDoi } from '../js/refparse.js';
import { checkReference } from '../js/lookup.js';
import { net } from '../js/util.js';

// Karakaya (2018) kaydı OpenAlex'te doğrulandı (W2943759807). İngilizce başlıklı kayıt
// "öteki dildeki başlık" durumunu sınamak için uydurulmuş bir test kaydıdır.
const WORKS = {
  '10.46595/jad.418134': { title: 'TOPLUMSAL CİNSİYET ALGISI, DİN VE KADIN', year: 2018, authors: [['Handan', 'Karakaya']] },
  '10.9999/test.en': { title: 'Gender perception, religion and women', year: 2018, authors: [['Handan', 'Karakaya']] },
};
const BOOK = { title: 'Toplumsal değişme kuramları ve Türkiye gerçeği', year: 1981, authors: [['Emre', 'Kongar']] };

function json(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
function oa(w, doi) {
  return { id: 'https://openalex.org/W1', doi: doi ? `https://doi.org/${doi}` : null, title: w.title, publication_year: w.year, type: doi ? 'article' : 'book', is_retracted: false, primary_location: { source: { display_name: '' } }, authorships: w.authors.map(([g, f]) => ({ author: { display_name: `${g} ${f}` } })) };
}
async function fetchMock(url) {
  const u = new URL(url);
  if (u.host === 'api.openalex.org') {
    const m = u.pathname.match(/^\/works\/doi:(.+)$/);
    if (m) {
      const d = decodeURIComponent(m[1]);
      return WORKS[d] ? json(oa(WORKS[d], d)) : json({}, 404);
    }
    const q = (u.searchParams.get('search') || '').toLowerCase();
    if (q.includes('toplumsal değişme')) return json({ results: [oa(BOOK)] });
    return json({ results: [] });
  }
  if (u.host === 'api.crossref.org') {
    const m = u.pathname.match(/^\/works\/(.+)$/);
    if (m) {
      const d = decodeURIComponent(m[1]);
      const w = WORKS[d];
      return w ? json({ message: { DOI: d, title: [w.title], author: w.authors.map(([given, family]) => ({ given, family })), issued: { 'date-parts': [[w.year]] }, type: 'journal-article' } }) : json({}, 404);
    }
    return json({ message: { items: [] } });
  }
  return json({}, 404);
}

test('bölünmüş ve boşluklu DOI birleştirilir', () => {
  assert.equal(extractDoi('Dergisi, 23(2). https://doi.org/10.32449/ egetdid.1345814'), '10.32449/egetdid.1345814');
  assert.equal(extractDoi('Dergisi, 68. https://doi.org/10.51290/dpusbe. 838567'), '10.51290/dpusbe.838567');
  assert.equal(extractDoi('DOI: 10. 46595/jad.418134.'), '10.46595/jad.418134');
  assert.equal(extractDoi('doi:10.1016/S0140-6736(97)11096-0.'), '10.1016/S0140-6736(97)11096-0');
  assert.equal(extractDoi('https://doi.org/10.1086/225469 Erişim tarihi: 3 Mart 2020'), '10.1086/225469');
  const refs = parseBibliography('Kaynakça\n\nTekin, F. (2023). Türk dünyası atasözlerinde toplumsal cinsiyet. Türk Dünyası İncelemeleri Dergisi, 23(2), 1-20. https://doi.org/10.32449/\negetdid.1345814\nGöle, N. (1991). Modern mahrem. Metis.\nKongar, E. (2010). Toplumsal değişme kuramları. Remzi Kitabevi.');
  assert.equal(refs.length, 3);
  assert.equal(refs[0].doi, '10.32449/egetdid.1345814');
  assert.ok(!/Kaynakça/.test(refs[0].raw), 'başlık ilk kaynağa karışmamalı');
});

test('ISNAD ve Chicago biçimi ayrıştırılır', () => {
  const refs = parseBibliography(`Kongar, Emre. Toplumsal Değişme Kuramları ve Türkiye Gerçeği. İstanbul: Remzi Kitabevi, 2010.
Karakaya, Handan. “Toplumsal Cinsiyet Algısı, Din ve Kadın”. Journal of Analytic Divinity 2/1 (2018), 41-60. https://doi.org/10.46595/jad.418134
Seçkin Halaç, Duygu - Meşe, Gülgün. “Türkiye’de Kadın Girişimciliği”. Dumlupınar Üniversitesi Sosyal Bilimler Dergisi 68 (2021), 1-20.
Mardin, Şerif. Türk Modernleşmesi. İstanbul: İletişim, 1991.`);
  assert.equal(refs.length, 4);
  assert.deepEqual(refs[0].authors, ['Kongar']);
  assert.equal(refs[0].title, 'Toplumsal Değişme Kuramları ve Türkiye Gerçeği');
  assert.equal(refs[0].type, 'book');
  assert.equal(refs[0].year, 2010);
  assert.equal(refs[1].title, 'Toplumsal Cinsiyet Algısı, Din ve Kadın');
  assert.equal(refs[1].type, 'article');
  assert.equal(refs[2].authors.length, 2);
  assert.equal(refs[2].type, 'article');
  assert.equal(refs[3].title, 'Türk Modernleşmesi');
  assert.equal(refs[3].type, 'book');
});

test('yayınevi adı olan APA kitapları kitap sayılır', () => {
  const refs = parseBibliography(`Göle, N. (1991). Modern mahrem: Medeniyet ve örtünme. Metis.
Bourdieu, P. (2015). Eril tahakküm (B. Yılmaz, Çev.). Bağlam.
Giddens, A. (1991). Modernity and self-identity. Polity Press.
Yılmaz, A. (2019). Kent ve kimlik. Sosyoloji Dergisi, 39(1), 12-30.`);
  assert.deepEqual(refs.map((r) => r.type), ['book', 'book', 'book', 'article']);
});

test('Türkçe kaynaklar için bulunamadı ciddi sayılmaz, kitap baskı yılı uyarı vermez', async () => {
  net.fetchImpl = fetchMock;
  const refs = parseBibliography(`Kongar, E. (2010). Toplumsal değişme kuramları ve Türkiye gerçeği. İstanbul: Remzi Kitabevi.
Yılmaz, A. (2019). Kent ve kimlik üzerine bir inceleme. Sosyoloji Dergisi, 39(1), 12-30.
Karakaya, H. (2018). Toplumsal cinsiyet algısı, din ve kadın. Journal of Analytic Divinity, 2(1), 41-60. https://doi.org/10.9999/test.en
Karakaya, H. (2018). Toplumsal cinsiyet algısı, din ve kadın. Journal of Analytic Divinity, 2(1), 41-60. https://doi.org/10.46595/jad.418134`);
  const res = [];
  for (const r of refs) res.push(await checkReference(r));
  assert.equal(res[0].status, 'ok', JSON.stringify(res[0].issues));
  assert.ok(res[0].issues.some((i) => i.code === 'year-edition'));
  assert.equal(res[1].status, 'unverified');
  assert.ok(res[1].issues.some((i) => i.code === 'notfound-tr'));
  assert.equal(res[2].status, 'warn');
  assert.ok(res[2].issues.some((i) => i.code === 'doi-title'));
  assert.equal(res[3].status, 'ok', JSON.stringify(res[3].issues));
});

test('kısa başlık başka yazarın kitabıyla eşleşmez', async () => {
  const { compare } = await import('../js/lookup.js');
  const [ref] = parseBibliography('Mardin, Şerif. Türk Modernleşmesi. İstanbul: İletişim, 1991.');
  const c = compare(ref, { title: 'Türk Modernleşmesi', year: 2025, authors: ['Remziye Altuner'] });
  assert.equal(c.authorMatch, 0);
  const ok = c.titleSim >= 0.95 && c.yearDiff <= 1;
  assert.equal(ok, false);
});
