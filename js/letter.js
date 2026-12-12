// Dergi editörüne yazılacak endişe mektubu taslağı ve COPE ölçütleri.
// Uygulama e-posta göndermez. Metni yalnızca hazırlar, gönderim kararı ve gönderimin kendisi kullanıcıya aittir.

export const COPE_SOURCES = [
  {
    text: 'COPE Council (2019). COPE Retraction guidelines, Version 2.',
    url: 'https://doi.org/10.24318/cope.2019.1.4',
  },
  {
    text: 'Wager, E., Barbour, V., Yentis, S. ve Kleinert, S. (2009). Retractions: Guidance from the Committee on Publication Ethics (COPE). Croatian Medical Journal, 50(6), 532-535.',
    url: 'https://doi.org/10.3325/cmj.2009.50.532',
  },
  {
    text: 'COPE (2015). How to respond to whistle blowers when concerns are raised directly (akış şeması).',
    url: 'https://doi.org/10.24318/cope.2019.2.25',
  },
];

export const CRITERIA = {
  retraction: {
    title: 'Geri çekme (retraction)',
    note: 'COPE 2019 Geri Çekme Kılavuzu\'na göre editörler şu durumlarda geri çekmeyi değerlendirmelidir:',
    items: [
      'Bulguların güvenilmez olduğuna dair açık kanıt varsa (veri uydurma, çarpıtma gibi suistimal ya da hesaplama, deney hatası gibi dürüst hata nedeniyle).',
      'Bulgular daha önce başka bir yerde uygun atıf, izin ya da gerekçe olmadan yayımlanmışsa (mükerrer yayın).',
      'İntihal varsa.',
      'Etik olmayan bir araştırma raporlanıyorsa.',
      'Telif hakkı ihlali ya da başka ciddi bir hukuki sorun varsa.',
      'Makale manipüle edilmiş bir hakemlik süreciyle yayımlanmışsa.',
      'Yazarlar yorumu ya da önerileri belirgin biçimde etkileyecek önemli bir çıkar çatışmasını beyan etmemişse.',
    ],
  },
  correction: {
    title: 'Düzeltme (erratum / corrigendum)',
    note: 'COPE rehberine (Wager vd., 2009) göre düzeltme şu durumlarda uygundur:',
    items: [
      'Genel olarak güvenilir bir yayının küçük bir bölümü, özellikle dürüst bir hata nedeniyle yanıltıcıysa (yanlış yıl, yanlış künye, hatalı tablo değeri, özetler arası tutarsızlık gibi).',
      'Yazar listesi hatalıysa (hak eden bir yazar eklenmemiş ya da yazarlık ölçütlerini karşılamayan biri eklenmişse).',
    ],
  },
  concern: {
    title: 'Endişe bildirimi (expression of concern)',
    note: 'COPE rehberine (Wager vd., 2009) göre editörler şu durumlarda endişe bildirimi yayımlamayı düşünebilir:',
    items: [
      'Araştırma ya da yayın suistimaline ilişkin kanıtlar kesin değilse.',
      'Bulguların güvenilmez olduğuna dair kanıt varsa ama yazarların kurumu inceleme yapmıyorsa.',
      'Yürütülen ya da yürütülecek incelemenin adil, tarafsız ya da sonuç verici olmadığına inanılıyorsa.',
      'İnceleme sürüyor ama karar uzun süre çıkmayacaksa.',
    ],
  },
};

export const ANON_NOTE =
  'COPE\'nin bildirimlere yanıt akış şemasına göre endişeler açık kimlikle ya da kimlik belirtmeden iletilebilir ve editörlerin kimliğini gizlemek isteyen kişiyi ortaya çıkarmaya çalışmaması gerekir. Editörler ancak somut ve ayrıntılı kanıt içeren bildirimleri inceleyebilir, belirsiz iddiaları ise geri çevirebilir. Bu nedenle her bulguyu sayfa, satır ya da kaynak numarasıyla belirtmeniz önemlidir.';

/** Mektup taslağı oluşturur. kind: 'correction' | 'concern' | 'retraction' */
export function buildLetter({ kind = 'correction', lang = 'tr', article = {}, findings = [], anonymous = true, senderName = '' }) {
  const list = findings.length ? findings.map((f, i) => `${i + 1}. ${f}`).join('\n') : '1. [Bulguyu sayfa ve satır numarasıyla yazın]';
  const ref = [article.authors, article.year && `(${article.year})`, article.title && `"${article.title}"`, article.journal, article.doi && `DOI: ${article.doi}`, article.url].filter(Boolean).join(', ');

  if (lang === 'en') {
    const ask = {
      correction: 'I would be grateful if you could assess whether a correction (erratum/corrigendum) is warranted.',
      concern: 'I would be grateful if you could assess these concerns and consider whether an expression of concern is warranted while the matter is examined.',
      retraction: 'I would be grateful if you could assess these concerns in line with the COPE Retraction Guidelines and consider whether further editorial action is warranted.',
    }[kind];
    return `Subject: Possible issues in a published article: ${article.title || '[article title]'}

Dear Editor,

I am writing to draw your attention to possible issues in the following article published in your journal:
${ref || '[authors, year, title, volume/issue, DOI]'}

While reading the article, I noted the points below. I have tried to check each of them, but some may have an explanation I am not aware of, so I present them as matters for your assessment.

${list}

${ask} I am happy to provide further details if needed.

${anonymous ? 'For personal reasons I prefer not to disclose my identity. I would appreciate it if this message were handled in line with COPE guidance on concerns raised by whistle blowers.' : 'Kind regards,'}
${anonymous ? '' : senderName || '[Name, affiliation]'}
`.trim();
  }

  const istek = {
    correction: 'Bu noktaların bir düzeltme (erratum/corrigendum) gerektirip gerektirmediğini değerlendirmenizi rica ederim.',
    concern: 'Bu endişeleri değerlendirmenizi ve inceleme sürerken bir endişe bildirimi (expression of concern) gerekip gerekmediğini göz önünde bulundurmanızı rica ederim.',
    retraction: 'Bu endişeleri COPE Geri Çekme Kılavuzu çerçevesinde değerlendirmenizi ve gerekli görürseniz editoryal işlem başlatmanızı rica ederim.',
  }[kind];
  return `Konu: Yayımlanmış bir makalede olası sorunlar: ${article.title || '[makale başlığı]'}

Sayın Editör,

Derginizde yayımlanan aşağıdaki makalede fark ettiğim bazı olası sorunları dikkatinize sunmak istiyorum:
${ref || '[yazarlar, yıl, başlık, cilt/sayı, DOI]'}

Makaleyi okurken aşağıdaki noktaları not ettim. Her birini kontrol etmeye çalıştım, ancak bazılarının bilmediğim bir açıklaması olabilir. Bu yüzden onları değerlendirmenize sunulan konular olarak iletiyorum.

${list}

${istek} Gerekirse ek bilgi sağlayabilirim.

${anonymous ? 'Kişisel nedenlerle kimliğimi belirtmemeyi tercih ediyorum. Bildirimin COPE\'nin bu tür bildirimlere ilişkin önerileri doğrultusunda ele alınmasını rica ederim.' : 'Saygılarımla,'}
${anonymous ? '' : senderName || '[Ad Soyad, kurum]'}
`.trim();
}
