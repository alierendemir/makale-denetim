// Kitapların Google Books ve Open Library'de doğrulanması için testler.
// Kayıtlar sahte yanıtlardır, yalnız API yanıt biçimini taklit eder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBibliography } from '../js/refparse.js';
import { checkReference, extractIsbn, searchLinks, gbState } from '../js/lookup.js';
import { net } from '../js/util.js';

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const gbItem = (id, title, authors, date, isbn) => ({
  id,
  volumeInfo: { title, authors, publishedDate: date, publisher: 'Yayınevi', industryIdentifiers: isbn ? [{ type: 'ISBN_13', identifier: isbn }] : [] },
});

// Crossref kayıtları: Poetics makalesi (OpenAlex W1992680037 ile doğrulandı: Poetics 12(4-5), 311-356, 1983)
// ve aynı adı taşıyan bir kitap incelemesi (British Journal of Sociology, 1994).
const POETICS = { DOI: '10.1016/0304-422x(83)90012-8', title: ['The field of cultural production, or: The economic world reversed'], author: [{ given: 'Pierre', family: 'Bourdieu' }], issued: { 'date-parts': [[1983]] }, 'container-title': ['Poetics'], volume: '12', issue: '4-5', page: '311-356', type: 'journal-article' };
const BJS_REVIEW = { DOI: '10.2307/591665', title: ['The Field of Cultural Production'], author: [{ given: 'Gordon', family: 'Fyfe' }, { given: 'Pierre', family: 'Bourdieu' }], issued: { 'date-parts': [[1994]] }, 'container-title': ['British Journal of Sociology'], type: 'journal-article' };

let gbLimited = false;
const calls = [];
async function fetchMock(url) {
  const u = new URL(url);
  calls.push(u.host);
  if (u.host === 'api.crossref.org') {
    const q = (u.searchParams.get('query.bibliographic') || '').toLowerCase();
    if (q.includes('field of cultural production')) return json({ message: { items: [POETICS, BJS_REVIEW] } });
    return json({ message: { items: [] } });
  }
  if (u.host === 'api.openalex.org') return json({ results: [] });
  if (u.host === 'api.semanticscholar.org') return json({}, 404);
  if (u.host === 'www.googleapis.com') {
    if (gbLimited) return json({ error: { code: 429 } }, 429);
    const q = u.searchParams.get('q');
    if (q.includes('isbn:9789750501234')) return json({ items: [gbItem('g1', 'Modern Mahrem', ['Nilüfer Göle'], '2011-05', '9789750501234')] });
    if (/intitle:Türk Modernleşmesi/.test(q)) {
      return json({ items: [gbItem('g2', 'Türk Modernleşmesi', ['Remziye Altuner'], '2025'), gbItem('g3', 'Türk modernleşmesi: makaleler 4', ['Şerif Mardin'], '1991')] });
    }
    if (/intitle:Toplumsal Değişme Kuramları/.test(q)) return json({ items: [gbItem('g4', 'Toplumsal değişme kuramları ve Türkiye gerçeği', ['Emre Kongar'], '2006')] });
    if (/intitle:Sosyolojide yeni yaklaşımlar/.test(q)) return json({ items: [gbItem('g5', 'Sosyolojide Yeni Yaklaşımlar', ['Ayşe Kaya'], '2018')] });
    return json({ totalItems: 0 });
  }
  if (u.host === 'openlibrary.org') {
    const t = u.searchParams.get('title') || '';
    // Open Library'nin 12 Aralık 2026'da bu sorguya verdiği yanıt
    if (/^The field of cultural production$/i.test(t)) {
      return json({ docs: [
        { key: '/works/OL527976W', title: 'The field of cultural production', author_name: ['Pierre Bourdieu'], first_publish_year: 1993, publish_year: [1993], publisher: ['Polity Press', 'Columbia University Press'] },
        { key: '/works/OL527921W', title: 'The Field of Cultural Production: Essays on Art and Criticism (European Perspectives: a Series in Social Philosophy & Cultural Criticism)', author_name: ['Pierre Bourdieu'], first_publish_year: 1997, publish_year: [1997], publisher: ['Columbia University Press'] },
      ] });
    }
    if (/Eril tahakküm/i.test(t)) return json({ docs: [{ key: '/works/OL1W', title: 'Eril tahakküm', author_name: ['Pierre Bourdieu'], first_publish_year: 1998, publish_year: [1998, 2014, 2015] }] });
    return json({ docs: [] });
  }
  return json({}, 404);
}

test('ISBN künyeden okunur', () => {
  assert.equal(extractIsbn('Göle, N. (2011). Modern mahrem. Metis. ISBN: 978-975-0501-23-4'), '9789750501234');
  assert.equal(extractIsbn('ISBN 975-05-0123-X'), '975050123X');
  assert.equal(extractIsbn('Kitap. ISBN 12345'), null);
});

test('Türkçe kitaplar Google Books ve Open Library ile doğrulanır', async () => {
  net.fetchImpl = fetchMock;
  gbLimited = false;
  const refs = parseBibliography(`Kongar, Emre. Toplumsal Değişme Kuramları ve Türkiye Gerçeği. İstanbul: Remzi Kitabevi, 2010.
Mardin, Şerif. Türk Modernleşmesi. İstanbul: İletişim, 1991.
Göle, N. (2011). Modern mahrem. Metis. ISBN: 978-975-0501-23-4`);
  const [kongar, mardin, gole] = await Promise.all(refs.map(checkReference));
  assert.equal(kongar.status, 'ok');
  assert.equal(kongar.match.source, 'Google Books');
  assert.ok(kongar.issues.some((i) => i.code === 'year-edition'), 'baskı yılı farkı not olarak düşülür');
  assert.equal(mardin.status, 'ok');
  assert.deepEqual(mardin.match.authors, ['Şerif Mardin'], 'aynı adlı başka yazarın kitabı seçilmez');
  assert.equal(gole.status, 'ok');
  assert.equal(gole.match.title, 'Modern Mahrem');
});

test('Google Books sınırı dolunca Open Library kullanılır', async () => {
  net.fetchImpl = fetchMock;
  gbLimited = true;
  const [ref] = parseBibliography('Bourdieu, P. (2015). Eril tahakküm (B. Yılmaz, Çev.). Bağlam.');
  const r = await checkReference(ref);
  assert.equal(r.status, 'ok');
  assert.equal(r.match.source, 'Open Library');
  assert.equal(r.match.year, 2015, 'künyedeki yıla en yakın baskı alınır');
  gbLimited = false;
  gbState.blocked = false;
});

test('kitap bölümünde bölümün yer aldığı kitap aranır', async () => {
  net.fetchImpl = fetchMock;
  const [ref] = parseBibliography('Demir, A. (2018). Kentte kimlik. A. Kaya (Ed.), Sosyolojide yeni yaklaşımlar içinde (ss. 45-67). Ankara: Siyasal Kitabevi.');
  assert.equal(ref.type, 'chapter');
  const r = await checkReference(ref);
  assert.equal(r.match?.title, 'Sosyolojide Yeni Yaklaşımlar', 'kitap bulunmalı');
  assert.equal(r.status, 'ok');
  assert.ok(r.issues.some((i) => i.code === 'chapter-book'));
});

test('kitaplar için Kitapyurdu bağlantısı verilir', () => {
  const [ref] = parseBibliography('Mardin, Şerif. Türk Modernleşmesi. İstanbul: İletişim, 1991.');
  const links = searchLinks(ref);
  const k = links.find((l) => l.label === 'Kitapyurdu');
  assert.ok(k && k.url.startsWith('https://www.kitapyurdu.com/'));
});

test('alt başlığı olmayan kitap kaydı ana başlıkla eşleşir, bilgi notları puanı düşürmez', async () => {
  const { compare } = await import('../js/lookup.js');
  const { scoreArticle } = await import('../js/score.js');
  const [ref] = parseBibliography('Göle, N. (1991). Modern mahrem: Medeniyet ve örtünme. Metis.');
  const c = compare(ref, { title: 'Modern mahrem', authors: ['Nilüfer Göle'], year: 1992 });
  assert.ok(c.titleSim >= 0.8, `benzerlik ${c.titleSim}`);
  const results = Array.from({ length: 12 }, (_, i) => ({
    status: i < 2 ? 'unverified' : 'ok',
    issues: i < 2 ? [{ severity: 'minor', code: 'book' }] : [{ severity: 'minor', code: 'year-edition' }],
  }));
  assert.equal(scoreArticle(results).score, 5);
});

test('makale başlığı kitap yayınevi ile verilmişse karışık künye uyarısı çıkar', async () => {
  net.fetchImpl = fetchMock;
  gbState.blocked = false;
  const [ref] = parseBibliography('Bourdieu, P. (1983). The field of cultural production, or the economic world reversed. Columbia University Press.');
  const r = await checkReference(ref);
  const mixed = r.issues.find((i) => i.code === 'mixed');
  assert.ok(mixed, JSON.stringify(r.issues));
  assert.equal(r.status, 'warn');
  assert.match(mixed.text, /Poetics 12\(4-5\), 311-356/);
  assert.match(mixed.text, /Columbia University Press/);
  assert.match(mixed.text, /1993/);
  assert.match(mixed.text, /Künyedeki 1983 yılı makalenin yılı/);
  assert.equal(r.extraLinks?.[0]?.url, 'https://openlibrary.org/works/OL527976W');
});

test('doğru kitap künyesi aynı adlı kitap incelemesiyle karıştırılmaz', async () => {
  net.fetchImpl = fetchMock;
  const [ref] = parseBibliography('Bourdieu, P. (1993). The field of cultural production: Essays on art and literature. Columbia University Press.');
  const r = await checkReference(ref);
  assert.ok(!r.issues.some((i) => i.code === 'mixed'), JSON.stringify(r.issues));
  assert.equal(r.match.source, 'Open Library');
  assert.equal(r.status, 'ok');
});

test('derleme kitaptaki yeniden basım bölümü yıl hatası sayılmaz', async () => {
  net.fetchImpl = fetchMock;
  const [ref] = parseBibliography('Bourdieu, P. (1993). The field of cultural production, or: The economic world reversed. In R. Johnson (Ed.), The field of cultural production: Essays on art and literature (pp. 29-73). Columbia University Press.');
  assert.equal(ref.type, 'chapter');
  const r = await checkReference(ref);
  assert.ok(!r.issues.some((i) => i.code === 'year' || i.code === 'mixed'), JSON.stringify(r.issues));
  assert.equal(r.status, 'ok');
});
