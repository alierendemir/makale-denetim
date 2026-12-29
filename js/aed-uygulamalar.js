/* Ali Eren Demir'in uygulamaları için ortak "Diğer uygulamalarım" ve "Destek ol" bölümü.
   Aynı dosya yedi uygulamanın deposunda da durur. Bir değişiklik yapıldığında yedisine de aynı biçimde kopyalanmalı.
   Kullanım: sayfaya <div data-aed-uygulamalar="bu-uygulamanin-kimligi"></div> koy. Betik bu öğeyi bulup doldurur.
   Tek sayfalık uygulamalarda öğe sonradan eklense de doldurulur.
   İsteğe bağlı nitelikler: data-hitap="siz" (varsayılan "sen"), data-baslik="h3" (varsayılan "h2").
   Hiçbir veri toplamaz, hiçbir yere istek göndermez. */
(function () {
  "use strict";

  /* Destek sayfasının adresi. Kesinleşince yalnızca bu satır değişir. */
  var DESTEK_ADRESI = "https://aedemir.wordpress.com/destek-ol/";
  var BLOG_ADRESI = "https://aedemir.wordpress.com/";
  var KOK = "https://alierendemir.github.io/";

  var UYGULAMALAR = [
    { id: "sosyoloji", ad: "Sosyoloji Cebimde", yol: "sosyoloji/", ikon: "sosyoloji/icons/icon-192.png", aciklama: "Kavramlar, kuramcılar, Türkçe makaleler, testler ve oyunlarla sosyoloji" },
    { id: "turku", ad: "Türkü Defteri", yol: "turku/", ikon: "turku/icons/icon-192.png", aciklama: "Deyiş, nefes ve türkü sözleri, repertuvar ve bağlama akort aleti" },
    { id: "ali-eren-demir", ad: "Ali Eren Demir", yol: "ali-eren-demir/", ikon: "ali-eren-demir/icons/icon-192.png", aciklama: "Yazılarım, şiirlerim, öykülerim ve akademik yayınlarım" },
    { id: "docentlik", ad: "Doçentlik Defteri", yol: "docentlik/", ikon: "docentlik/icons/icon-192.png", aciklama: "ÜAK Tablo 11'e göre doçentlik puanı hesaplama" },
    { id: "makale-denetim", ad: "Makale Denetim", yol: "makale-denetim/", ikon: "makale-denetim/icons/icon-192.png", aciklama: "Kaynakça ve atıf denetimi, DOI ve künye kontrolü" },
    { id: "beden-ve-ruh-atlasi", ad: "Beden ve Ruh Atlası", yol: "beden-ve-ruh-atlasi/", ikon: "beden-ve-ruh-atlasi/img/ikon-192.png", aciklama: "Ruh sağlığı, sağlık ve beden sosyolojisinin eserleri ve kavramları" },
    { id: "optik-okuma", ad: "Optik Okuma", yol: "optik-okuma/", ikon: "optik-okuma/icon-192.png", aciklama: "Telefonla optik cevap formu okuma ve puanlama" }
  ];

  var STIL =
    ".aed-uyg{margin:24px 0;font:inherit;color:inherit}" +
    ".aed-uyg h2,.aed-uyg h3{margin:0 0 12px}" +
    ".aed-uyg-liste{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));margin:0;padding:0;list-style:none}" +
    ".aed-uyg-kart{display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 12px;border:1px solid rgba(128,128,128,.35);border-radius:12px;color:inherit;text-decoration:none;background:rgba(128,128,128,.06)}" +
    ".aed-uyg-kart:hover{background:rgba(128,128,128,.14)}" +
    ".aed-uyg-kart:focus-visible,.aed-uyg-destek a:focus-visible{outline:3px solid currentColor;outline-offset:2px}" +
    ".aed-uyg-simge{flex:0 0 40px;width:40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:700;background:rgba(128,128,128,.18);overflow:hidden}" +
    ".aed-uyg-simge img{width:100%;height:100%;object-fit:cover;display:block}" +
    ".aed-uyg-ad{display:block;font-weight:700;line-height:1.3}" +
    ".aed-uyg-acik{display:block;font-size:.88em;opacity:.8;line-height:1.35;margin-top:2px}" +
    ".aed-uyg-destek{margin-top:16px;padding:14px;border:1px dashed rgba(128,128,128,.5);border-radius:12px}" +
    ".aed-uyg-destek p{margin:0 0 10px;line-height:1.5}" +
    ".aed-uyg-destek a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;border:2px solid currentColor;color:inherit;font-weight:700;text-decoration:none}";

  function kacis(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  function stilEkle() {
    if (document.getElementById("aed-uyg-stil")) return;
    var st = document.createElement("style");
    st.id = "aed-uyg-stil";
    st.textContent = STIL;
    (document.head || document.documentElement).appendChild(st);
  }

  function kart(ad, adres, aciklama, ikon, harf) {
    var simge = ikon
      ? '<span class="aed-uyg-simge" aria-hidden="true"><img src="' + kacis(ikon) + '" alt="" width="40" height="40" loading="lazy" onerror="this.parentNode.textContent=\'' + kacis(harf) + '\'"></span>'
      : '<span class="aed-uyg-simge" aria-hidden="true">' + kacis(harf) + "</span>";
    return '<li><a class="aed-uyg-kart" href="' + kacis(adres) + '" target="_blank" rel="noopener">' + simge +
      '<span><span class="aed-uyg-ad">' + kacis(ad) + '</span><span class="aed-uyg-acik">' + kacis(aciklama) + "</span></span></a></li>";
  }

  function html(mevcut, hitap, baslik) {
    var siz = hitap === "siz";
    var b = baslik === "h3" ? "h3" : "h2";
    var kartlar = UYGULAMALAR.filter(function (u) { return u.id !== mevcut; }).map(function (u) {
      return kart(u.ad, KOK + u.yol, u.aciklama, KOK + u.ikon, u.ad.charAt(0));
    }).join("");
    kartlar += kart("aedemir.wordpress.com", BLOG_ADRESI, "Blogum: yazılar, şiirler, öyküler ve ders notları", "", "W");
    var destekMetni = siz
      ? "Bu uygulamaları ücretsiz ve reklamsız tutuyorum. İşinize yaradıysa destek sayfasından katkıda bulunabilirsiniz."
      : "Bu uygulamaları ücretsiz ve reklamsız tutuyorum. İşine yaradıysa destek sayfasından katkıda bulunabilirsin.";
    return "<" + b + ">Diğer uygulamalarım</" + b + '><ul class="aed-uyg-liste">' + kartlar + "</ul>" +
      '<div class="aed-uyg-destek"><p>' + destekMetni + '</p><a href="' + kacis(DESTEK_ADRESI) + '" target="_blank" rel="noopener">Destek ol</a></div>';
  }

  function doldur(kok) {
    var ogeler = (kok || document).querySelectorAll("[data-aed-uygulamalar]:not([data-aed-hazir])");
    if (!ogeler.length) return;
    stilEkle();
    Array.prototype.forEach.call(ogeler, function (o) {
      o.setAttribute("data-aed-hazir", "");
      o.classList.add("aed-uyg");
      if (!o.getAttribute("aria-label")) o.setAttribute("aria-label", "Diğer uygulamalarım ve destek");
      o.innerHTML = html(o.getAttribute("data-aed-uygulamalar"), o.getAttribute("data-hitap"), o.getAttribute("data-baslik"));
    });
  }

  window.AED_UYGULAMALAR = { liste: UYGULAMALAR, destek: DESTEK_ADRESI, blog: BLOG_ADRESI, doldur: doldur, html: html };

  function basla() {
    doldur();
    if (window.MutationObserver) {
      new MutationObserver(function () { doldur(); }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", basla);
  else basla();
})();
