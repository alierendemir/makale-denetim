# Makale Denetim

Akademik makalelerde kaynakça ve içerik denetimi yapan, ücretsiz ve üyelik istemeyen bir web uygulaması. Telefonda (Android, iPhone) ve bilgisayarda tarayıcıda çalışır, ana ekrana uygulama gibi eklenebilir. Tek gereksinimi internet bağlantısıdır.

Uygulama bir ön tarama aracıdır. Bulduğu her sorun "olası sorun" olarak sunulur ve makalenin kendisinden, kaynağın aslından kontrol edilmelidir.

## Neler yapar?

### 1. aşama: Kaynakça taraması

- DergiPark makale bağlantısı, makalenin DOI'si ya da yapıştırılan kaynakça ile çalışır. DergiPark sayfasının tamamı kopyalanıp yapıştırılırsa Kaynakça bölümünü kendisi bulur.
- APA, ISNAD ve Chicago biçimlerini tanır. Satır sonunda bölünmüş ya da boşluklu yazılmış DOI'leri birleştirir. Crossref ve OpenAlex'te bulunamayan DOI'ler DataCite'ta da aranır.
- Her kaynağı **OpenAlex**, **Crossref** ve **Semantic Scholar**'da arar. DOI varsa DOI'yi çözer, yoksa künyeyle arar.
- Kitapları **Google Books** ve **Open Library**'de arar. ISBN varsa onunla, yoksa başlık ve yazarla arar. Kitap bölümlerinde bölümün yer aldığı kitabı arar. Kitapyurdu'nun açık bir arayüzü olmadığı için onun için arama bağlantısı verir.
- **Karışık künyeleri** yakalar. Dergi makalesi olarak kayıtlı bir başlık künyede yayınevi ile verilmişse uyarır, makale kaydını ve aynı metni içeren derleme kitabı kaynaklarıyla gösterir. Örnek: Bourdieu'nun 1983 tarihli Poetics makalesinin Columbia University Press künyesiyle verilmesi.
- **Düzeltilmiş kaynakça**: önerilen künyesi olan kaynaklar öneriyle yazılır, DOI'si bulunup künyede yazılmayanların sonuna DOI eklenir, öteki künyeler olduğu gibi kalır. Tek düğmeyle kopyalanır ya da indirilir.
- **RIS ve BibTeX** dosyası indirir. Zotero, Mendeley ve EndNote bu dosyaları içe aktarır. Bulunan kayıtlar kayıttaki bilgilerle, bulunamayanlar künyeden ayrıştırılan bilgilerle yazılır, özgün künye not alanında durur.
- **Son taramalar** cihazın tarayıcısında saklanır (en çok 10 tarama). Kayıtlı bir tarama yeniden tarama yapmadan açılır, tek tek ya da toptan silinebilir. Bu kayıtlar hiçbir yere gönderilmez.
- **Paylaş** tuşları telefonun kendi paylaşım menüsünü açar. Üstteki tuş uygulamanın bağlantısını, sonuç ekranındaki tuş rapor özetini paylaşır. Paylaşım menüsü olmayan tarayıcıda metin panoya kopyalanır.
- Başlığı, yazarları ve yılı bulunan kayıtla karşılaştırır. Şunları işaretler:
  - hiçbir veri tabanında bulunamayan kaynaklar (künye hatası ya da uydurma kaynak olasılığı),
  - başka bir yayına ait ya da çözülemeyen DOI'ler,
  - yanlış yıl, uyuşmayan yazar adları, farklı yazılmış başlıklar,
  - **geri çekilmiş (retracted)**, kaygı bildirimi almış ve düzeltme almış yayınlara yapılan atıflar (Crossref'teki yayıncı bildirimleri ve Retraction Watch verisi, tarih ve bildirim bağlantısıyla),
  - gelecek yıla tarihlenmiş ve mükerrer kaynaklar.
- Tezler için YÖK Ulusal Tez Merkezi, her kaynak için Google Akademik ve DergiPark arama bağlantısı verir.
- Bulunan kayıtlarda yazarların ORCID bağlantılarını gösterir. DergiPark sayfasındaki ORCID'lerin kime ait olduğunu ORCID'in açık arayüzünden kontrol eder.
- Makaleye **1 ile 5 arasında puan** verir. 5 kayda değer sorun olmadığını, 1 ağır sorunları gösterir.
- Raporu paylaşma, kopyalama, PDF ya da metin olarak indirme ve yazdırma seçenekleri vardır.

### 2. aşama: PDF ya da Word incelemesi

- Sade bir PDF okuyucu: sayfa geçişi, yakınlaştırma, genişliğe sığdırma, metin seçme ve metinde arama.
- PDF cihazdan dışarı gönderilmez, metin tarayıcıda çıkarılır.
- **Türkçe öz ile İngilizce özeti** karşılaştırır: sayılar (örneklem büyüklüğü, yüzdeler, yıllar), yöntem terimleri, kısaltmalar, uzunluk ve anahtar kelime sayısı.
- **Word (.docx) dosyası** okur: gövde metni, dipnotlar ve sonnotlar ayrı ayrı çıkarılır ve PDF ile aynı çözümlemeden geçer.
- **Raporu PDF olarak indirir**: rapor dış kitaplık kullanmadan, Türkçe harfleriyle cihazda oluşturulur.
- **Crossref'te eşleştir** düğmesi kaynakçayı Crossref'in istediği biçimde panoya kopyalar ve Simple Text Query sayfasını açar. Yapıştırıp gönderince Crossref her kaynağın DOI'sini gösterir.
- **Kaynakça istatistikleri** çıkarır: son beş ve son on yılın payı, ortanca yıl, kendine atıf, Türkçe ve yabancı dil dağılımı, kaynak türleri.
- **Biçim denetimi** yapar: kaynakçanın APA 7 ya da İSNAD 2 biçiminde olup olmadığını, iki biçimin karışıp karışmadığını, eksik cilt, sayı, sayfa ve DOI bilgisini gösterir, bulunan kayda göre düzeltilmiş künye önerir.
- **Atıf yapılan dergileri** ISSN ile TR Dizin ve DOAJ kayıtlarında arar. TR Dizin'de derginin dizinlendiği ve reddedildiği yılları, atıf yapılan yılın kapsama girip girmediğini gösterir. Kayda ulaşılamazsa "doğrulanamadı" yazar ve arama bağlantısı verir. Tarayıcı bu sitelere doğrudan ulaşamazsa ayarlardaki aracı (proxy/worker.js) kullanılır.
- **Metin içi atıfları** (Yazar, Yıl) ve **İSNAD dipnotlarını** kaynakçayla eşleştirir: kaynakçada karşılığı olmayan atıfları, yılı tutmayan atıfları, metinde hiç anılmayan kaynakları, yazar adlarının eksik ya da fazla yazıldığı atıfları ve aynı yazarın aynı yıla ait eserlerinde a, b eki eksikliğini sayfa ya da dipnot numarasıyla gösterir.
- Etik kurul ve çıkar çatışması beyanlarının bulunup bulunmadığına bakar.
- PDF'teki kaynakçayı 1. aşamadaki veri tabanı taramasından geçirir ve bulguları puana katar.

### Yapay zekâ metni

"Bu yazar bundan bahsetmiyor", "öz ile özet farklı anlam taşıyor" ya da "metin kadını suçlu gösteriyor" gibi tespitler metni anlamayı gerektirir. Uygulama bu iş için makale metnini, özetleri ve kaynakça bulgularını içeren hazır bir istem hazırlar. Kopyala düğmesiyle alıp Claude'a yapıştırırsınız. Uygulama ek ücret ya da anahtar istemez.

## Sınırlar

- **Consensus, Elicit ve scite** ücretli API anahtarı istediği için uygulamaya bağlanmamıştır.
- **YÖK Tez**'in açık bir sorgu arayüzü yoktur. Uygulama tez başlığını kopyalar ve arama sayfasını açar.
- **Kitaplar** veri tabanlarında sıkça eksiktir ve içerikleri çoğunlukla açık değildir. Google Books anahtarsız sorguları şu sıralar kabul etmiyor (Aralık 2026'da Google'ın anahtarsız günlük sınırı sıfır görünüyordu), bu durumda kitaplar Open Library'de aranır. Ayarlar'a ücretsiz bir Books API anahtarı eklenince Google Books da kullanılır. Bu yüzden bulunamayan kitaplar ağır sorun sayılmaz, "kitapta bu yok" gibi bir sonuç kesin hüküm olarak verilmez.
- **Türkçe dergiler** uluslararası veri tabanlarında eksik olabilir. Bu yüzden bulunamayan Türkçe kaynaklar "doğrulanamadı" olarak gösterilir ve puanı düşürmez. Bu kaynakları DergiPark ve Google Akademik bağlantılarından kontrol edin.
- **Kitapların** başka baskısı ya da çevirisi kullanıldığında yıl farkı yalnızca not olarak gösterilir.
- **OpenAlex** anahtarsız kullanımda günde yaklaşık yüz başlık aramasına izin verir (DOI sorguları bu sınıra girmez). Ayarlar'a ücretsiz bir anahtar eklenebilir. Crossref ve Semantic Scholar anahtarsız çalışır, Semantic Scholar yoğun saatlerde yavaş yanıt verebilir.
- **Taranmış (görüntü) PDF'lerde** seçilebilir metin olmadığı için çözümleme yapılamaz.

## Telefona ve bilgisayara kurulum

Uygulama yayına alındıktan sonra adresini tarayıcıda açın:

- **iPhone / iPad:** Safari'de Paylaş düğmesi > Ana Ekrana Ekle.
- **Android:** Chrome menüsü > Uygulamayı yükle (ya da Ana ekrana ekle).
- **Bilgisayar:** Chrome ya da Edge adres çubuğundaki yükle simgesi. Kurmadan tarayıcıda da kullanılabilir.

## Yayına alma

Uygulama yalnız durağan dosyalardan oluşur, sunucu ya da veri tabanı gerektirmez. Seçenekler:

1. **GitHub Pages:** Depo ayarlarında Pages > Source: "Deploy from a branch", dal `main`, klasör `/ (root)`. Ücretsiz GitHub hesaplarında Pages yalnız **herkese açık** depolarda çalışır, depo gizli kalacaksa GitHub Pro gerekir.
2. **Cloudflare Pages:** Ücretsizdir ve gizli GitHub depolarından da yayın yapabilir. Cloudflare panelinde Workers & Pages > Create > Pages > Connect to Git ile depoyu seçin, derleme komutunu boş, çıktı klasörünü `/` bırakın.
3. **Netlify** gibi başka bir durağan site barındırıcısı da kullanılabilir.

## DergiPark aracısı (isteğe bağlı)

Tarayıcılar güvenlik nedeniyle başka bir sitenin sayfasını, o site izin vermedikçe okuyamaz (CORS). DergiPark bu izni vermediği için bağlantıdan doğrudan okuma çoğunlukla çalışmaz. Aracı kurmadan da kaynakçayı yapıştırarak ya da PDF'i yükleyerek her şey kullanılabilir. Bağlantı ve PDF indirme düğmelerinin de çalışmasını isterseniz:

1. Ücretsiz bir Cloudflare hesabıyla panelde **Workers & Pages > Create > Create Worker** adımlarını izleyin, bir ad verin ve **Deploy** deyin.
2. **Edit code** ile açılan düzenleyicideki kodu silin, bu depodaki `proxy/worker.js` dosyasının içeriğini yapıştırın ve yeniden **Deploy** deyin.
3. Worker'ın adresini (ör. `https://makale-araci.kullaniciadi.workers.dev`) uygulamada **Ayarlar > DergiPark aracı adresi** alanına yazıp kaydedin.

Aracı yalnız `dergipark.org.tr` adreslerini getirir, başka siteleri getirmez. İsterseniz `ALLOWED_ORIGINS` listesine kendi uygulama adresinizi yazarak yalnız uygulamanızdan gelen istekleri kabul ettirebilirsiniz.

## Gizlilik

Üyelik, çerez ve reklam yoktur. Kaç kişinin kullandığını görmek için uygulama her açılışta GoatCounter'a kimlik içermeyen anonim bir sayım gönderir (`js/aed-sayac.js`), taramalar ve dosyalar bu sayıma girmez. PDF dosyası cihazda kalır. Taramada yalnız kaynakların künyeleri OpenAlex, Crossref, Semantic Scholar, Google Books, Open Library ve gerekirse ORCID'e gönderilir. Ayarlar yalnız kullanılan cihazın tarayıcısında saklanır.

## Geliştirme

Derleme adımı yoktur. Yerel olarak denemek için depo klasöründe bir durağan sunucu çalıştırın:

```
npx serve .
```

Testler (Node 20 ve üstü):

```
npm test
```

Testler kaynakça ayrıştırmayı, veri tabanı karşılaştırmasını (gerçek künyelere dayanan sahte yanıtlarla), puanlamayı, metin içi atıf eşleştirmesini, öz karşılaştırmasını ve örnek bir PDF'in çözümlenmesini kapsar.

### Dosyalar

| Dosya | Görevi |
|---|---|
| `index.html`, `css/app.css`, `js/app.js` | Arayüz |
| `js/refparse.js` | Kaynakçayı kaynaklara ayırma, künye alanlarını çıkarma |
| `js/lookup.js` | OpenAlex, Crossref, Semantic Scholar, DataCite, Google Books, Open Library ve ORCID sorguları, karşılaştırma |
| `js/aed-uygulamalar.js` | Altbilgideki "Diğer uygulamalarım" listesi (Ali Eren Demir'in uygulamalarında ortak dosya) |
| `js/aed-sayac.js` | GoatCounter'a anonim açılış sayımı (uygulamalarda ortak dosya) |
| `sw.js` | Çevrimdışı önbellek. Bir dosya değiştiğinde `CACHE` adındaki sürümü artırın |
| `js/score.js` | 1-5 puanlama |
| `js/dergipark.js` | DergiPark sayfasını okuma |
| `js/pdftext.js`, `js/viewer.js` | PDF metni ve okuyucu |
| `js/intext.js` | Metin içi atıf eşleştirmesi |
| `js/journals.js` | TR Dizin ve DOAJ dergi kayıtları |
| `js/stats.js` | Kaynakça istatistikleri |
| `js/stq.js` | Crossref Simple Text Query biçimi |
| `js/export.js` | Düzeltilmiş kaynakça, RIS ve BibTeX |
| `js/history.js` | Cihazda saklanan son taramalar |
| `js/docx.js` | Word (.docx) dosyasından metin ve dipnot çıkarma |
| `js/pdfwrite.js` | Raporun PDF dosyası olarak yazılması |
| `js/format.js` | APA 7 ve İSNAD 2 biçim denetimi, düzeltilmiş künye önerisi |
| `js/abstracts.js` | Öz ve özet karşılaştırması |
| `js/prompt.js` | Yapay zekâ istemi |
| `proxy/worker.js` | İsteğe bağlı DergiPark aracısı |
| `vendor/pdfjs/` | Mozilla pdf.js 4.10.38 (Apache 2.0 lisansı) |

Veri kaynakları: [OpenAlex](https://openalex.org) (CC0), [Crossref REST API](https://api.crossref.org), [Semantic Scholar API](https://www.semanticscholar.org/product/api), [ORCID Public API](https://pub.orcid.org), [Google Books API](https://developers.google.com/books), [Open Library](https://openlibrary.org/developers/api).
