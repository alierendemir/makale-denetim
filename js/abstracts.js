// Türkçe öz ile İngilizce özeti yapay zekâ kullanmadan karşılaştırır.
// Sayılar, yöntem terimleri, kısaltmalar, uzunluk ve anahtar kelime sayısı denetlenir.
// Anlam düzeyindeki farklar için "Yapay zekâ metni" bölümü kullanılmalıdır.

const METHOD_PAIRS = [
  ['nitel', /\bnitel\b|niteliksel/i, /qualitative/i],
  ['nicel', /\bnicel\b|niceliksel/i, /quantitative/i],
  ['karma yöntem', /karma (yöntem|desen)/i, /mixed[- ]method/i],
  ['anket', /anket/i, /survey|questionnaire/i],
  ['görüşme', /görüşme|mülakat/i, /interview/i],
  ['odak grup', /odak grup/i, /focus group/i],
  ['katılımcı gözlem', /gözlem/i, /observation/i],
  ['etnografi', /etnograf/i, /ethnograph/i],
  ['içerik analizi', /içerik analiz/i, /content analys/i],
  ['söylem analizi', /söylem analiz/i, /discourse analys/i],
  ['tematik analiz', /tematik analiz/i, /thematic analys/i],
  ['regresyon', /regresyon/i, /regression/i],
  ['örneklem', /örneklem/i, /sample|sampling/i],
  ['vaka çalışması', /vaka (çalışma|analiz)|örnek olay/i, /case stud/i],
  ['literatür taraması', /(literatür|alanyazın) tara|sistematik derleme/i, /literature review|systematic review/i],
  ['bibliyometrik', /bibliyometri/i, /bibliometric/i],
  ['deney', /deney(sel)?\b/i, /experiment/i],
  ['ölçek', /ölçe[kğ]/i, /scale/i],
  ['kadın', /kadın/i, /wom[ae]n|female/i],
  ['erkek', /erkek/i, /\bm[ae]n\b|male/i],
  ['çocuk', /çocuk/i, /child/i],
  ['göç', /göç/i, /migra|immigra/i],
  ['şiddet', /şiddet/i, /violence/i],
];

/** Metindeki anlamlı sayıları (yüzdeler, örneklem büyüklükleri, yıllar) bulur. */
export function numbersIn(text) {
  const out = new Set();
  const t = String(text)
    .replace(/%\s*(\d+(?:[.,]\d+)?)/g, ' $1% ')
    .replace(/(\d)\s+(\d{3})\b/g, '$1$2');
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)*)\s*(%|yüzde)?/g)) {
    let n = m[1];
    // Binlik ayırıcıları sadeleştir: 1.234 / 1,234 -> 1234 ; ondalıklar 12,5 -> 12.5
    if (/^\d{1,3}([.,]\d{3})+$/.test(n)) n = n.replace(/[.,]/g, '');
    else n = n.replace(',', '.');
    if (n.length < 2 && !m[2]) continue; // tek haneli sayılar çok gürültülü
    out.add(n + (m[2] ? '%' : ''));
  }
  // "yüzde 45" ve "45%" aynı kabul edilsin
  return out;
}

const WORD_NUMS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', twelve: '12', twenty: '20', bir: '1', iki: '2', üç: '3', dört: '4', beş: '5', altı: '6', yedi: '7', sekiz: '8', dokuz: '9', on: '10', yirmi: '20' };

function acronyms(text) {
  return new Set((String(text).match(/\b[A-ZÇĞİÖŞÜ]{2,8}\b/g) || []).filter((a) => !/^(VE|AND|THE|OF|IN|ÖZ|ABSTRACT)$/.test(a)));
}

/** Öz karşılaştırması. Dönen bulgular { severity, text } listesidir. */
export function compareAbstracts(tr, en, kwTr = [], kwEn = []) {
  const findings = [];
  if (!tr || !en) {
    if (tr && !en) findings.push({ severity: 'minor', text: 'İngilizce özet bulunamadı. Dergi İngilizce özet istiyorsa eksiktir.' });
    if (en && !tr) findings.push({ severity: 'minor', text: 'Türkçe öz bulunamadı.' });
    return { findings, stats: null };
  }
  const wTr = tr.split(/\s+/).length;
  const wEn = en.split(/\s+/).length;
  const ratio = wEn / wTr;
  if (ratio < 0.75) findings.push({ severity: 'moderate', text: `İngilizce özet Türkçe özden belirgin biçimde kısa (${wEn} / ${wTr} kelime). Bazı bilgiler çeviride atlanmış olabilir.` });
  if (ratio > 2.3) findings.push({ severity: 'moderate', text: `İngilizce özet Türkçe özden belirgin biçimde uzun (${wEn} / ${wTr} kelime). Türkçe özde eksik bilgi olabilir.` });

  const nTr = numbersIn(tr);
  const nEn = numbersIn(en);
  for (const [w, d] of Object.entries(WORD_NUMS)) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(en) && d.length > 1) nEn.add(d);
    if (new RegExp(`(^|\\s)${w}(\\s|$)`, 'i').test(tr) && d.length > 1) nTr.add(d);
  }
  const onlyTr = [...nTr].filter((n) => !nEn.has(n) && !nEn.has(n.replace('%', '')) && !nEn.has(`${n}%`));
  const onlyEn = [...nEn].filter((n) => !nTr.has(n) && !nTr.has(n.replace('%', '')) && !nTr.has(`${n}%`));
  if (onlyTr.length) findings.push({ severity: 'moderate', text: `Yalnız Türkçe özde geçen sayılar: ${onlyTr.join(', ')}. İngilizce özde karşılığı yok ya da farklı yazılmış.` });
  if (onlyEn.length) findings.push({ severity: 'moderate', text: `Yalnız İngilizce özde geçen sayılar: ${onlyEn.join(', ')}. Türkçe özde karşılığı yok ya da farklı yazılmış.` });

  for (const [name, reTr, reEn] of METHOD_PAIRS) {
    const a = reTr.test(tr);
    const b = reEn.test(en);
    if (a && !b) findings.push({ severity: 'minor', text: `"${name}" Türkçe özde geçiyor, İngilizce özde karşılığı görünmüyor.` });
    if (!a && b) findings.push({ severity: 'minor', text: `"${name}" kavramının İngilizce karşılığı İngilizce özde geçiyor, Türkçe özde görünmüyor.` });
  }

  const aTr = acronyms(tr);
  const aEn = acronyms(en);
  const onlyAcrTr = [...aTr].filter((a) => !aEn.has(a));
  const onlyAcrEn = [...aEn].filter((a) => !aTr.has(a));
  if (onlyAcrTr.length || onlyAcrEn.length) {
    findings.push({ severity: 'minor', text: `Kısaltmalar farklı: ${[onlyAcrTr.length ? `Türkçede ${onlyAcrTr.join(', ')}` : '', onlyAcrEn.length ? `İngilizcede ${onlyAcrEn.join(', ')}` : ''].filter(Boolean).join(', ')}. Çeviri kaynaklı olabilir, kontrol edin.` });
  }

  if (kwTr.length && kwEn.length && kwTr.length !== kwEn.length) {
    findings.push({ severity: 'minor', text: `Anahtar kelime sayıları farklı: Türkçede ${kwTr.length}, İngilizcede ${kwEn.length}.` });
  }
  return { findings, stats: { wTr, wEn, ratio } };
}
