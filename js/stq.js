// Crossref Simple Text Query: yapıştırılan kaynakçayı Crossref'in kendi eşleştiricisiyle DOI'lere bağlar.
// Crossref'in formu her oturum için ayrı bir anahtar istediği için kaynakça başka bir siteden doğrudan
// gönderilemiyor. Uygulama kaynakçayı Crossref'in istediği biçimde panoya kopyalar ve sayfayı yeni sekmede açar.

export const STQ_URL = 'https://apps.crossref.org/simpleTextQuery';

/** Kaynakları Crossref'in istediği biçime getirir: numaralı, her kaynak tek satırda. */
export function stqText(refs) {
  return refs.map((r, i) => `${i + 1}. ${String(r.raw || '').replace(/\s+/g, ' ').trim()}`).join('\n');
}
