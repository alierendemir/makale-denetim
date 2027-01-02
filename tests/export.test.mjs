import test from 'node:test';
import assert from 'node:assert/strict';
import { correctedBibliography, toRis, toBibtex } from '../js/export.js';
import { loadHistory, saveScan, removeScan, clearHistory, bibKey, HISTORY_MAX } from '../js/history.js';
import { parseReference } from '../js/refparse.js';

const ref = (raw, id) => ({ ...parseReference(raw), id });
const gran = {
  ref: ref('Granovetter, M. S. (1973). The strength of weak ties. American Journal of Sociology, 78(6), 1360-1380.', 1),
  status: 'ok',
  issues: [],
  cmp: { titleSim: 1 },
  match: { source: 'Crossref', title: 'The Strength of Weak Ties', year: 1973, authors: ['Mark S. Granovetter'], authorsStruct: [{ given: 'Mark S.', family: 'Granovetter' }], doi: '10.1086/225469', venue: 'American Journal of Sociology', type: 'journal-article', volume: '78', issue: '6', pages: '1360-1380' },
};
const withSuggestion = { ...gran, suggestion: { style: 'apa', text: 'Granovetter, M. S. (1973). The Strength of Weak Ties. American Journal of Sociology, 78(6), 1360–1380. https://doi.org/10.1086/225469' } };
const kongar = { ref: ref('Kongar, E. (1999). 21. yüzyılda Türkiye. Remzi Kitabevi.', 2), status: 'unverified', issues: [], match: null };
const wrongDoi = { ...gran, ref: ref('Smith, J. (2000). Başka bir makale. Dergi, 1(1), 1-2.', 3), cmp: { titleSim: 0.3 } };

test('düzeltilmiş kaynakça: öneri, DOI ekleme ve olduğu gibi bırakma', () => {
  const fx = correctedBibliography([withSuggestion, gran, kongar, wrongDoi]);
  const lines = fx.text.split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /1360–1380\. https:\/\/doi\.org\/10\.1086\/225469$/);
  assert.match(lines[1], /1360-1380\. https:\/\/doi\.org\/10\.1086\/225469$/);
  assert.equal(lines[2], kongar.ref.raw);
  assert.equal(lines[3], wrongDoi.ref.raw, 'başlığı tutmayan kaydın DOI\'si eklenmez');
  assert.deepEqual([fx.suggested, fx.doiAdded, fx.kept], [1, 1, 2]);
});

test('RIS: makale kayıttan, bulunamayan kitap künyeden', () => {
  const ris = toRis([gran, kongar]);
  assert.match(ris, /TY {2}- JOUR\r\nAU {2}- Granovetter, Mark S\.\r\nTI {2}- The Strength of Weak Ties\r\nPY {2}- 1973/);
  assert.match(ris, /JO {2}- American Journal of Sociology/);
  assert.match(ris, /SP {2}- 1360\r\nEP {2}- 1380/);
  assert.match(ris, /DO {2}- 10\.1086\/225469/);
  assert.match(ris, /TY {2}- BOOK\r\nAU {2}- Kongar\r\nTI {2}- 21\. yüzyılda Türkiye\r\nPY {2}- 1999/);
  assert.equal((ris.match(/ER {2}- /g) || []).length, 2);
});

test('BibTeX: anahtarlar, kaçış ve çakışan anahtarlar', () => {
  const bib = toBibtex([gran, gran, kongar]);
  assert.match(bib, /@article\{granovetter1973,/);
  assert.match(bib, /@article\{granovetter1973a,/);
  assert.match(bib, /@book\{kongar1999,/);
  assert.match(bib, /pages = \{1360--1380\}/);
  assert.match(bib, /title = \{\{The Strength of Weak Ties\}\}/);
  assert.equal(toBibtex([{ ...kongar, ref: { ...kongar.ref, title: 'A & B %50' } }]).includes('A \\& B \\%50'), true);
});

test('son taramalar: ekleme, aynı kaynakçayı yenileme, sınır, silme', () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  clearHistory();
  for (let i = 0; i < HISTORY_MAX + 3; i++) saveScan({ id: `id${i}`, bibKey: bibKey(`kaynakça ${i}`), results: [] });
  assert.equal(loadHistory().length, HISTORY_MAX);
  assert.equal(loadHistory()[0].id, `id${HISTORY_MAX + 2}`);
  saveScan({ id: 'yeni', bibKey: bibKey('kaynakça 5'), results: [] });
  const list = loadHistory();
  assert.equal(list[0].id, 'yeni');
  assert.equal(list.filter((x) => x.bibKey === bibKey('kaynakça 5')).length, 1);
  removeScan('yeni');
  assert.equal(loadHistory().some((x) => x.id === 'yeni'), false);
  assert.equal(bibKey('a  b'), bibKey('a b'));
  delete globalThis.localStorage;
});

test('kitap önerisi düzeltilmiş kaynakçaya girmez, önerideki yıl kaynakçadan alınır', async () => {
  const { suggestCitation } = await import('../js/format.js');
  const m = { source: 'OpenAlex', title: '21. yüzyılda Türkiye', year: 2000, authors: ['Emre Kongar'], venue: 'Remzi Kitabevi eBooks', type: 'book' };
  const s = suggestCitation(m, 'apa', kongar.ref);
  assert.equal(s.text, 'Kongar, E. (1999). 21. yüzyılda Türkiye. Remzi Kitabevi.');
  const fx = correctedBibliography([{ ...kongar, match: m, cmp: { titleSim: 0.95 }, suggestion: s }]);
  assert.equal(fx.text, kongar.ref.raw);
});

test('son taramalar: tek kalan tarama da silinir, bozuk kayıt listeyi bozmaz', () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  clearHistory();
  saveScan({ id: 'tek', bibKey: bibKey('tek kaynakça'), results: [] });
  assert.equal(loadHistory().length, 1);
  removeScan('tek');
  assert.equal(loadHistory().length, 0);
  mem.set('md-history', '{bozuk');
  assert.deepEqual(loadHistory(), []);
  mem.set('md-history', JSON.stringify([null, 'x', { id: 'a' }, { id: 'b', results: [] }]));
  assert.deepEqual(loadHistory().map((x) => x.id), ['b']);
  delete globalThis.localStorage;
});
