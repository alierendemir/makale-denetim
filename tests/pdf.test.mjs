// Örnek PDF üzerinde metin çıkarma, bölüm bulma ve atıf eşleştirme testi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { extractPages, joinPages, findSections } from '../js/pdftext.js';
import { parseBibliography } from '../js/refparse.js';
import { extractCitations, matchCitations } from '../js/intext.js';
import { compareAbstracts } from '../js/abstracts.js';

pdfjs.GlobalWorkerOptions.workerSrc = fileURLToPath(new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url));

test('örnek makale PDF çözümlemesi', async () => {
  const data = new Uint8Array(await readFile(new URL('./fixtures/ornek-makale.pdf', import.meta.url)));
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = await extractPages(pdf);
  const joined = joinPages(pages);
  const s = findSections(joined.text);

  assert.match(s.abstractTr, /312 kadınla/);
  assert.match(s.abstractEn, /213 women/);
  assert.equal(s.keywordsTr.length, 4);
  assert.equal(s.keywordsEn.length, 3);
  assert.ok(!joined.text.includes('Örnek Sosyoloji Dergisi, Cilt 5'), 'üst bilgi satırı temizlenmeli');

  const refs = parseBibliography(s.bibliography);
  assert.equal(refs.length, 5);

  const ab = compareAbstracts(s.abstractTr, s.abstractEn, s.keywordsTr, s.keywordsEn);
  const abText = ab.findings.map((f) => f.text).join(' | ');
  assert.match(abText, /312/);
  assert.match(abText, /213/);

  const mc = matchCitations(extractCitations(s.body), refs);
  assert.ok(mc.missing.some((m) => m.surname === 'Bourdieu'));
  assert.ok(mc.yearMismatch.some((y) => y.cite.surname === 'Smith'));
  assert.ok(mc.uncited.some((r) => r.authors[0] === 'Wakefield'));
  await pdf.destroy();
});
