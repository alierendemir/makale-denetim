// Kaynakça istatistikleri: güncellik, kendine atıf, dil ve tür dağılımı.
import { isTurkish } from './lookup.js';

const TYPE_NAMES = { article: 'makale', book: 'kitap', chapter: 'kitap bölümü', thesis: 'tez', web: 'web kaynağı', report: 'rapor/mevzuat' };

const low = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFC').trim();

/** "Ali Eren Demir, Kemal Yılmaz" gibi bir yazar dizisinden soyadlarını çıkarır. */
export function surnames(authors) {
  const list = Array.isArray(authors) ? authors : String(authors || '').split(/\s*(?:,|;|&| ve | and )\s*/);
  return [...new Set(list.map((n) => {
    n = String(n).trim();
    if (!n) return '';
    if (n.includes(',')) return low(n.split(',')[0]);
    return low(n.split(/\s+/).pop());
  }).filter((s) => s.length > 1))];
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/**
 * refs: ayrıştırılmış kaynaklar. opts.articleYear: makalenin yılı (yoksa bu yıl),
 * opts.articleAuthors: makale yazarları (dizi ya da virgülle ayrılmış metin).
 */
export function bibliographyStats(refs, { articleYear = null, articleAuthors = '', now = new Date().getFullYear() } = {}) {
  const base = Number(articleYear) || now;
  const years = refs.map((r) => Number(r.year)).filter((y) => y > 1400 && y <= now + 1);
  const recent = years.filter((y) => y >= base - 4).length;
  const decade = years.filter((y) => y >= base - 9).length;
  const old = years.filter((y) => y < base - 19).length;
  const own = surnames(articleAuthors);
  const self = own.length ? refs.filter((r) => (r.authors || []).some((a) => own.includes(low(a)))).map((r) => r.id) : null;
  const tr = refs.filter((r) => isTurkish(r)).length;
  const types = {};
  for (const r of refs) types[r.type] = (types[r.type] || 0) + 1;
  return {
    total: refs.length,
    base,
    baseFromArticle: !!Number(articleYear),
    withYear: years.length,
    noYear: refs.length - years.length,
    recent,
    decade,
    old,
    median: median(years),
    min: years.length ? Math.min(...years) : null,
    max: years.length ? Math.max(...years) : null,
    self,
    turkish: tr,
    foreign: refs.length - tr,
    types,
  };
}

const pct = (n, d) => (d ? `%${Math.round((n / d) * 100)}` : '%0');

/** İstatistikleri okunur Türkçe satırlara çevirir. */
export function statsLines(s) {
  if (!s || !s.total) return [];
  const lines = [];
  const ref = s.baseFromArticle ? `makalenin yılı ${s.base}` : `bu yıl ${s.base}`;
  if (s.withYear) {
    lines.push(`Son beş yıl (${s.base - 4}–${s.base}, ${ref} esas alındı): ${s.recent} kaynak, yılı belli kaynakların ${pct(s.recent, s.withYear)} kadarı.`);
    lines.push(`Son on yıl: ${s.decade} kaynak (${pct(s.decade, s.withYear)}). Yirmi yıldan eski: ${s.old} kaynak (${pct(s.old, s.withYear)}).`);
    lines.push(`Yayın yılları ${s.min}–${s.max} arasında, ortanca yıl ${s.median}.`);
  }
  if (s.noYear) lines.push(`Yılı okunamayan kaynak: ${s.noYear}.`);
  if (s.self === null) lines.push('Kendine atıf: makalenin yazarları bilinmediği için hesaplanmadı. DergiPark adresi, PDF ya da Word dosyasıyla tarandığında hesaplanır.');
  else lines.push(s.self.length ? `Kendine atıf: ${s.self.length} kaynak (${pct(s.self.length, s.total)}), kaynak no ${s.self.join(', ')}. Soyadı eşleşmesine dayanır, aynı soyadlı başka yazarlar da sayılmış olabilir.` : 'Kendine atıf: makale yazarlarının soyadlarıyla eşleşen kaynak bulunmadı.');
  lines.push(`Dil: ${s.turkish} Türkçe (${pct(s.turkish, s.total)}), ${s.foreign} yabancı dilde (${pct(s.foreign, s.total)}). Başlık ve yayın yerindeki sözcüklere göre kestirilir.`);
  const t = Object.entries(s.types).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${TYPE_NAMES[k] || k}`);
  lines.push(`Tür: ${t.join(', ')}.`);
  return lines;
}
