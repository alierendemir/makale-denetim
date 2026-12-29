/* Ali Eren Demir'in uygulamaları için ortak açılış sayacı (GoatCounter).
   Aynı dosya dokuz uygulamanın deposunda da durur. Bir değişiklik yapıldığında hepsine aynı biçimde kopyalanmalı.
   Kullanım: <script src="aed-sayac.js" data-uygulama="docentlik" data-ad="Doçentlik Defteri" defer></script>
   Panel: https://alierendemir.goatcounter.com (tek panelde bütün uygulamalar, her biri kendi yoluyla).

   Sayfa her açıldığında bir kez gönderilenler:
   - açılış: sayfanın yolu (örneğin /docentlik/), uygulamanın adı, gelinen site (örneğin x.com) ve ekran boyutu
   - kurulu/<uygulama>: uygulama ana ekrana eklenmiş simgesinden açıldıysa ayrı bir olay
   - yukleme/<uygulama>: tarayıcının "Uygulamayı yükle" penceresiyle kurulduğu anda ayrı bir olay
   Gönderilmeyenler: çerez, kullanıcı ya da cihaz kimliği, uygulamadaki kayıtlar, sayfadaki # sonrası adres.
   Bu dosya localStorage, sessionStorage, IndexedDB ve çerezlere hiç dokunmaz.
   Yalnızca alierendemir.github.io adresinde çalışır. Yerel denemelerde ve önizlemelerde istek göndermez. */
(function () {
  "use strict";

  var ADRES = "https://alierendemir.goatcounter.com/count";
  var ALAN = "alierendemir.github.io";

  try {
    if (location.hostname !== ALAN) return;

    var betik = document.currentScript;
    var kimlik = (betik && betik.getAttribute("data-uygulama")) || location.pathname.split("/")[1] || "bilinmeyen";
    var ad = (betik && betik.getAttribute("data-ad")) || document.title || kimlik;

    var robot = (function () {
      if (window.callPhantom || window._phantom || window.phantom) return 150;
      if (window.__nightmare) return 151;
      if (document.__selenium_unwrapped || document.__webdriver_evaluate || document.__driver_evaluate) return 152;
      if (navigator.webdriver) return 153;
      return 0;
    })();

    var anaEkran = (function () {
      if (navigator.standalone === true) return true;
      if (!window.matchMedia) return false;
      return ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].some(function (k) {
        return window.matchMedia("(display-mode: " + k + ")").matches;
      });
    })();

    var gonder = function (alanlar) {
      var p = [];
      for (var k in alanlar) {
        if (alanlar[k] !== "" && alanlar[k] !== null && alanlar[k] !== undefined && alanlar[k] !== false) {
          p.push(encodeURIComponent(k) + "=" + encodeURIComponent(alanlar[k]));
        }
      }
      p.push("rnd=" + Math.random().toString(36).slice(2, 7));
      var url = ADRES + "?" + p.join("&");
      try {
        if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
      } catch (e) {}
      if (window.fetch) {
        fetch(url, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true }).catch(function () {});
      }
    };

    var yol = location.pathname.replace(/index\.html?$/, "") || "/";
    var gelinen = "";
    try {
      if (document.referrer && new URL(document.referrer).hostname !== ALAN) gelinen = document.referrer;
    } catch (e) {}
    var ekran = window.screen ? [screen.width, screen.height, window.devicePixelRatio || 1].join(",") : "";

    var say = function () {
      gonder({ p: yol, t: ad, r: gelinen, s: ekran, b: robot });
      if (anaEkran) gonder({ p: "kurulu/" + kimlik, t: ad + " · ana ekrandan açılış", e: true, b: robot });
    };

    if (document.visibilityState === "prerender" || document.prerendering) {
      var bekle = function () {
        if (document.visibilityState === "prerender" || document.prerendering) return;
        document.removeEventListener("visibilitychange", bekle);
        document.removeEventListener("prerenderingchange", bekle);
        say();
      };
      document.addEventListener("visibilitychange", bekle);
      document.addEventListener("prerenderingchange", bekle);
    } else {
      say();
    }

    window.addEventListener("appinstalled", function () {
      gonder({ p: "yukleme/" + kimlik, t: ad + " · uygulama yüklendi", e: true, b: robot });
    });
  } catch (e) {}
})();
