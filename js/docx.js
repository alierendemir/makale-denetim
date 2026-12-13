// Word (.docx) dosyasından metin ve dipnotları çıkarır. Dosya cihazdan dışarı gönderilmez.
// .docx bir zip arşividir: word/document.xml gövdeyi, word/footnotes.xml ve word/endnotes.xml notları taşır.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Bu tarayıcı Word dosyasını açamıyor. Tarayıcıyı güncelleyin ya da belgeyi PDF olarak kaydedip yükleyin.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Zip arşivindeki istenen dosyaları açar. */
export async function unzip(buf, wanted) {
  const b = new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Dosya bir Word (.docx) belgesi gibi görünmüyor.');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const dec = new TextDecoder();
  const out = new Map();
  for (let n = 0; n < count && u32(b, p) === 0x02014b50; n++) {
    const method = u16(b, p + 10);
    const size = u32(b, p + 20);
    const nameLen = u16(b, p + 28);
    const skip = nameLen + u16(b, p + 30) + u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + skip;
    if (!wanted.includes(name)) continue;
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const raw = b.subarray(start, start + size);
    if (method === 0) out.set(name, dec.decode(raw));
    else if (method === 8) out.set(name, dec.decode(await inflateRaw(raw)));
    else throw new Error('Desteklenmeyen sıkıştırma yöntemi.');
  }
  return out;
}

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decodeXml = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()]);

/** Bir XML parçasındaki paragrafları düz metin satırlarına çevirir. onRef dipnot işaretlerini sırayla bildirir. */
function paragraphs(xml, onRef) {
  // Uyumluluk için iki kez yazılan içeriğin yedeği atılır, silinmiş metin zaten w:delText içindedir.
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const lines = [];
  const paraRe = /<w:p[\s>][\s\S]*?<\/w:p>/g;
  const tokRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>|<w:(footnote|endnote)Reference\b[^>]*w:id="(-?\d+)"[^>]*\/>/g;
  let m;
  while ((m = paraRe.exec(xml))) {
    let s = '';
    let t;
    tokRe.lastIndex = 0;
    while ((t = tokRe.exec(m[0]))) {
      if (t[1] !== undefined) s += decodeXml(t[1]);
      else if (t[2]) s += ' ';
      else if (onRef) onRef(t[3], t[4]);
    }
    lines.push(s.replace(/\s+/g, ' ').trim());
  }
  return lines;
}

function notes(xml, kind, numbering) {
  if (!xml) return [];
  const out = [];
  const re = new RegExp(`<w:${kind}\\b([^>]*)>([\\s\\S]*?)<\\/w:${kind}>`, 'g');
  let m;
  while ((m = re.exec(xml))) {
    if (/w:type="(separator|continuationSeparator|continuationNotice)"/.test(m[1])) continue;
    const id = (m[1].match(/w:id="(-?\d+)"/) || [])[1];
    const text = paragraphs(m[2]).filter(Boolean).join(' ');
    if (text) out.push({ num: numbering.get(id) ?? Number(id), text });
  }
  return out.sort((a, b) => a.num - b.num);
}

/** .docx içeriğini { text, lines, footnotes } olarak döndürür. */
export async function docxToText(buf) {
  const files = await unzip(buf, ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml']);
  const doc = files.get('word/document.xml');
  if (!doc) throw new Error('Belgede metin bölümü (word/document.xml) bulunamadı.');
  const num = { footnote: new Map(), endnote: new Map() };
  const lines = paragraphs(doc, (kind, id) => {
    const map = num[kind];
    if (!map.has(id)) map.set(id, map.size + 1);
  }).filter(Boolean);
  const fn = [...notes(files.get('word/footnotes.xml'), 'footnote', num.footnote), ...notes(files.get('word/endnotes.xml'), 'endnote', num.endnote)];
  return {
    text: lines.join('\n'),
    lines,
    footnotes: fn.map((f) => `${f.num} ${f.text}`).join('\n'),
    noteCount: fn.length,
  };
}

/** Dosyanın Word belgesi olup olmadığını adından ya da türünden anlar. */
export const isDocx = (file) => /\.docx$/i.test(file?.name || '') || file?.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
