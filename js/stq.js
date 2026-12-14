// Crossref Simple Text Query: yapıştırılan kaynakçayı Crossref'in kendi eşleştiricisiyle DOI'lere bağlar.
// Sayfa tarayıcıdan arka planda okunamadığı için kaynakça yeni sekmede Crossref'e gönderilir.

export const STQ_URL = 'https://apps.crossref.org/simpleTextQuery';

/** Kaynakları Crossref'in istediği biçime getirir: numaralı, her kaynak tek satırda. */
export function stqText(refs) {
  return refs.map((r, i) => `${i + 1}. ${String(r.raw || '').replace(/\s+/g, ' ').trim()}`).join('\n');
}

/** Kaynakçayı yeni sekmede Simple Text Query'ye gönderir. */
export function openStq(text, doc = document) {
  const form = doc.createElement('form');
  form.method = 'post';
  form.action = STQ_URL;
  form.target = '_blank';
  form.acceptCharset = 'UTF-8';
  form.hidden = true;
  for (const [name, value] of [['freetext', text], ['command', 'Submit']]) {
    const el = doc.createElement('textarea');
    el.name = name;
    el.value = value;
    form.appendChild(el);
  }
  doc.body.appendChild(form);
  form.submit();
  form.remove();
}
