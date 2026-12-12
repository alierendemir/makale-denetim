// Anlam düzeyindeki denetim için Claude'a yapıştırılacak hazır metni oluşturur.
// Uygulama yapay zekâya kendisi bağlanmaz, bu yüzden kullanım ücreti ya da anahtar gerekmez.

const MAX_CHARS = 150000;

export function buildPrompt({ title, abstractTr, abstractEn, body, bibliography, refResults = [], citeReport = null, focus = {} }) {
  const problems = refResults
    .filter((r) => r.status === 'problem' || r.status === 'warn')
    .map((r) => `- [${r.ref.id}] ${r.ref.raw}\n  Otomatik bulgu: ${r.issues.map((i) => i.text).join(' ')}`)
    .join('\n');

  const extra = [];
  if (focus.gender) extra.push('Toplumsal cinsiyet açısından sorunlu ifadeler: kadını ya da mağduru suçlayan, kalıp yargıları doğal gösteren ya da bulguları desteklemediği hâlde genelleyen cümleler.');
  if (focus.sources) extra.push('Kaynaklara yüklenen iddialar: makalede bir yazara ya da esere atfedilen görüşün o eserde gerçekten bulunup bulunmadığı. Eseri bilmiyorsan bunu açıkça söyle, tahmin yürütme.');
  if (focus.abstracts) extra.push('Türkçe öz ile İngilizce özet arasındaki anlam farkları.');
  if (focus.method) extra.push('Yöntem, örneklem, bulgu ve sonuç arasındaki tutarsızlıklar, verinin desteklemediği çıkarımlar.');
  if (focus.ethics) extra.push('Etik kurul izni, aydınlatılmış onam ve veri kaynağı bilgilerinin eksik olup olmadığı.');

  let text = body || '';
  let cut = false;
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    cut = true;
  }

  return `Aşağıdaki akademik makaleyi bir hakem titizliğiyle incelemeni istiyorum. Amacım olası anlam hatalarını ve önemli eksiklikleri bulmak.

Lütfen şu kurallara uy:
1. Her bulguyu makaleden kısa bir alıntıyla ve mümkünse sayfa ya da bölüm adıyla göster.
2. Her bulguyu "kesin hata", "olası sorun" ya da "doğrulanması gerekir" diye etiketle. Emin olmadığın hiçbir şeyi kesin hata olarak sunma.
3. Bir kaynağın içeriğini bilmiyorsan "bu kaynağın içeriğini doğrulayamıyorum" de. Kaynak, yazar ya da bulgu uydurma.
4. Bulguları önem sırasına göre ver ve her biri için düzeltme önerisi yaz.
5. Sonunda makaleye 1 ile 5 arasında bir genel değerlendirme puanı ver (5: önemli sorun yok, 1: ağır sorunlar) ve gerekçesini iki üç cümleyle açıkla. COPE ölçütlerine göre düzeltme (erratum/corrigendum), endişe bildirimi (expression of concern) ya da geri çekme (retraction) gerektirecek bir durum görüyorsan bunu ayrıca belirt, görmüyorsan açıkça "görmüyorum" de.

İncelenecek başlıklar:
- Kavramların yanlış ya da çelişkili kullanımı, iddia ile kanıt arasındaki kopukluklar.
- Kaynaklara yanlış yüklenmiş görüşler, yanlış yıl ya da yanlış yazar.
- Öz, giriş, bulgular ve sonuç arasındaki tutarsızlıklar.
${extra.map((e) => `- ${e}`).join('\n')}

${problems ? `Uygulamanın kaynakça taramasında işaretlediği kaynaklar (veri tabanı karşılaştırmasıyla bulundu, yanılabilir):\n${problems}\n` : ''}${citeReport ? `Metin içi atıf taraması: ${citeReport}\n` : ''}
--- MAKALE BAŞLIĞI ---
${title || '(belirtilmedi)'}

--- TÜRKÇE ÖZ ---
${abstractTr || '(bulunamadı)'}

--- İNGİLİZCE ÖZET ---
${abstractEn || '(bulunamadı)'}

--- MAKALE METNİ${cut ? ' (uzunluk nedeniyle kısaltıldı)' : ''} ---
${text || '(metin eklenmedi)'}

--- KAYNAKÇA ---
${bibliography || '(eklenmedi)'}
`;
}
