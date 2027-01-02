// DergiPark makale sayfasını okur. Tarayıcılar başka sitelerden sayfa çekmeyi (CORS) çoğunlukla
// engellediği için sayfa isteğe bağlı bir aracı sunucu (proxy/worker.js) üzerinden alınır.
// Aracı yoksa kullanıcı sayfa metnini ya da kaynakçayı yapıştırabilir.

import { findBibliographySection } from './refparse.js';

export const proxy = { url: '' };

export function isDergiparkUrl(u) {
  try {
    const x = new URL(u);
    return /(^|\.)dergipark\.org\.tr$/.test(x.hostname);
  } catch {
    return false;
  }
}

/** Yanıt vermeyen sunucuda sonsuza dek beklenmesin diye istek belli bir süre sonra kesilir. */
async function fetchWithTimeout(url, opts = {}, ms = 25000) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    return await fetch(url, ctrl ? { ...opts, signal: ctrl.signal } : opts);
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('zaman aşımı');
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function viaProxy(target) {
  if (!proxy.url) return null;
  const base = proxy.url.replace(/\/+$/, '');
  return `${base}/?url=${encodeURIComponent(target)}`;
}

/** DergiPark sayfasını getirir. Önce doğrudan, olmazsa aracı üzerinden dener. */
export async function fetchDergiparkHtml(url) {
  const tries = [];
  const p = viaProxy(url);
  if (p) tries.push(p);
  tries.push(url);
  let lastErr = '';
  for (const u of tries) {
    try {
      const res = await fetchWithTimeout(u, { headers: { Accept: 'text/html' } });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const html = await res.text();
      if (html.length > 500) return { html };
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  return { error: lastErr || 'Sayfa alınamadı' };
}

/** PDF dosyasını aracı üzerinden indirir. */
export async function fetchDergiparkPdf(pdfUrl) {
  const tries = [];
  const p = viaProxy(pdfUrl);
  if (p) tries.push(p);
  tries.push(pdfUrl);
  let lastErr = '';
  for (const u of tries) {
    try {
      const res = await fetchWithTimeout(u, {}, 90000);
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 5));
      if (String.fromCharCode(...head) === '%PDF-') return { data: buf };
      lastErr = 'İndirilen dosya PDF değil';
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  return { error: lastErr };
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** Makale sayfasının HTML'inden künye, özetler, kaynakça ve PDF bağlantısını çıkarır. */
export function parseDergiparkHtml(html, pageUrl = 'https://dergipark.org.tr/') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const metas = (name) =>
    [...doc.querySelectorAll(`meta[name="${name}"], meta[property="${name}"]`)].map((m) => clean(m.getAttribute('content'))).filter(Boolean);
  const meta = (name) => metas(name)[0] || '';

  const info = {
    title: meta('citation_title') || meta('DC.Title') || clean(doc.querySelector('h1, h3.article-title')?.textContent),
    authors: metas('citation_author'),
    doi: meta('citation_doi') || meta('DC.Identifier.DOI') || null,
    journal: meta('citation_journal_title'),
    year: (meta('citation_publication_date') || meta('citation_date') || '').match(/\d{4}/)?.[0] || null,
    pdfUrl: null,
    abstracts: [],
    keywords: metas('citation_keywords'),
    orcids: [],
    references: [],
  };

  // PDF bağlantısı
  const pdfMeta = meta('citation_pdf_url');
  const pdfA = [...doc.querySelectorAll('a[href*="/download/article-file/"]')][0];
  const pdfHref = pdfMeta || pdfA?.getAttribute('href');
  if (pdfHref) info.pdfUrl = new URL(pdfHref, pageUrl).toString();

  // ORCID bağlantıları
  info.orcids = [...new Set([...doc.querySelectorAll('a[href*="orcid.org/"]')].map((a) => a.getAttribute('href').match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0]).filter(Boolean))];

  // Özetler: önce sayfadaki özet blokları, yoksa meta etiketleri
  const absBlocks = [...doc.querySelectorAll('.article-abstract, [class*="abstract"]')]
    .map((el) => ({ lang: el.closest('[lang]')?.getAttribute('lang') || el.getAttribute('lang') || '', text: clean(el.textContent) }))
    .filter((a) => a.text.length > 80);
  if (absBlocks.length) info.abstracts = dedupeAbstracts(absBlocks);
  else {
    const metaAbs = [...doc.querySelectorAll('meta[name="DC.Description"], meta[name="citation_abstract"], meta[name="description"]')]
      .map((m) => ({ lang: m.getAttribute('xml:lang') || m.getAttribute('lang') || '', text: clean(m.getAttribute('content')) }))
      .filter((a) => a.text.length > 80);
    info.abstracts = dedupeAbstracts(metaAbs);
  }

  // Kaynakça: Google Akademik meta etiketleri
  let refs = metas('citation_reference').map((r) => r.replace(/citation_[a-z_]+=/g, '').replace(/;\s*/g, ' ').trim());
  // Kaynakça bloğu
  if (!refs.length) {
    const containers = ['.article-citations', '#article-citations', '.references', '#references', '.article-references'];
    for (const sel of containers) {
      const box = doc.querySelector(sel);
      if (box) {
        const items = box.querySelectorAll('li').length ? box.querySelectorAll('li') : box.querySelectorAll('p');
        refs = [...items].map((x) => clean(x.textContent)).filter((s) => s.length > 15);
        if (refs.length) break;
      }
    }
  }
  // Başlığı "Kaynakça" olan bölümün altındaki liste
  if (!refs.length) {
    const heads = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6,strong,b,div,span')].filter((h) => /^(kaynakça|references|kaynaklar|bibliography)$/i.test(clean(h.textContent)));
    for (const h of heads) {
      let el = h.nextElementSibling || h.parentElement?.nextElementSibling;
      let guard = 0;
      while (el && guard++ < 5 && !refs.length) {
        refs = [...el.querySelectorAll('li')].map((x) => clean(x.textContent)).filter((s) => s.length > 15);
        if (!refs.length && el.tagName === 'P') refs = [clean(el.textContent)];
        el = el.nextElementSibling;
      }
      if (refs.length) break;
    }
  }
  // Son çare: sayfa metninde "Kaynakça" başlığını ara
  if (!refs.length) {
    const sec = findBibliographySection(doc.body?.innerText || doc.body?.textContent || '');
    if (sec) info.referenceText = sec;
  }
  info.references = refs;
  return info;
}

function dedupeAbstracts(list) {
  const seen = new Set();
  const out = [];
  for (const a of list) {
    const k = a.text.slice(0, 60);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ lang: a.lang || guessLang(a.text), text: a.text });
  }
  return out;
}

export function guessLang(text) {
  const t = ` ${String(text).toLowerCase()} `;
  const tr = (t.match(/[çğıöşü]|\s(ve|bir|bu|ile|olarak|için|çalışmada)\s/g) || []).length;
  const en = (t.match(/\s(the|and|of|this|study|with|that|is|are)\s/g) || []).length;
  return tr > en ? 'tr' : 'en';
}
