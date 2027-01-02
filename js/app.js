// Arayüz: sekmeler, kaynakça taraması, PDF okuyucu ve çözümleme, istem oluşturma.

import { parseBibliography, findBibliographySection, extractDoi } from './refparse.js';
import { checkReference, searchLinks, settings as lookupSettings, crossrefReferencesOf, orcidName, openAlexByDoi } from './lookup.js';
import { scoreArticle, findDuplicates, LABELS } from './score.js';
import { proxy, isDergiparkUrl, fetchDergiparkHtml, fetchDergiparkPdf, parseDergiparkHtml, guessLang } from './dergipark.js';
import { extractPages, joinPages, findSections } from './pdftext.js';
import { extractCitations, extractFootnotes, matchCitations, numericCitationCheck } from './intext.js';
import { compareAbstracts } from './abstracts.js';
import { applyFormatChecks, STYLE_NAMES } from './format.js';
import { bibliographyStats, statsLines } from './stats.js';
import { collectJournals, lookupJournals, journalLines } from './journals.js';
import { docxToText, isDocx } from './docx.js';
import { textToPdf } from './pdfwrite.js';
import { stqText, STQ_URL } from './stq.js';
import { buildPrompt } from './prompt.js';
import { correctedBibliography, toRis, toBibtex } from './export.js';
import { loadHistory, saveScan, removeScan, clearHistory, bibKey } from './history.js';
import { pool, escapeHtml as h } from './util.js';
import { Viewer } from './viewer.js';

const VERSION = '1.4.0';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const state = {
  article: {},
  dergipark: null,
  results: [],
  dupes: [],
  filter: 'issues',
  pdf: null,
  pdfSections: null,
  pdfPages: null,
  pdfJoined: null,
  citeReport: null,
  abstractReport: null,
  extraFindings: [],
  source: 'refs',
};

// ---------- Genel ----------

function toast(msg, ms = 3000) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

/** Metni panoya kopyalar, başarılı olup olmadığını döndürür. */
async function copyQuiet(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Kopyalandı');
  } catch {
    // Eski tarayıcılar için yedek yol
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    toast(ok ? 'Kopyalandı' : 'Kopyalanamadı, metni seçip elle kopyalayın');
  }
}

function showMsg(el, text, kind = '') {
  el.hidden = !text;
  el.className = `msg ${kind}`;
  el.textContent = text || '';
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const online = () => navigator.onLine !== false;
const OFFLINE_TEXT = 'İnternet bağlantısı yok. Bağlantı gelince yeniden deneyin.';

function switchTab(name, { focus = false } = {}) {
  $$('.tabs [role="tab"]').forEach((b) => {
    const on = b.dataset.tab === name;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  });
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  window.scrollTo({ top: 0 });
  if (name === 'pdf' && state.viewer?.fitMode && state.pdf) $('#vZoom').textContent = `${Math.round(state.viewer.fit() * 100)}%`;
}

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem('md-settings') || '{}');
    const s = raw && typeof raw === 'object' ? raw : {};
    const str = (v) => (typeof v === 'string' ? v : '');
    proxy.url = /^https:\/\//.test(str(s.proxyUrl)) ? s.proxyUrl : '';
    lookupSettings.openalexKey = str(s.oaKey);
    lookupSettings.googleBooksKey = str(s.gbKey);
    $('#proxyUrl').value = proxy.url;
    $('#oaKey').value = lookupSettings.openalexKey;
    $('#gbKey').value = lookupSettings.googleBooksKey;
  } catch {
    /* boş ayar */
  }
}

function saveSettings() {
  const proxyUrl = $('#proxyUrl').value.trim();
  if (proxyUrl && !/^https:\/\//.test(proxyUrl)) {
    $('#settingsMsg').textContent = 'Aracı adresi https:// ile başlamalı.';
    return;
  }
  const oaKey = $('#oaKey').value.trim();
  const gbKey = $('#gbKey').value.trim();
  try {
    localStorage.setItem('md-settings', JSON.stringify({ proxyUrl, oaKey, gbKey }));
  } catch {
    $('#settingsMsg').textContent = 'Ayarlar bu tarayıcıda kaydedilemedi (gizli sekme ya da dolu depolama olabilir).';
    return;
  }
  loadSettings();
  $('#settingsMsg').textContent = 'Kaydedildi.';
  updateDpButtons();
}

// ---------- 1. aşama: makale bilgisini getirme ----------

async function fetchArticle() {
  const btn = $('#fetchBtn');
  if (btn.disabled) return;
  const msg = $('#fetchMsg');
  if (!$('#urlInput').value.trim()) return showMsg(msg, 'Bir DergiPark bağlantısı ya da DOI yazın.', 'bad');
  if (!online()) return showMsg(msg, OFFLINE_TEXT, 'bad');
  btn.disabled = true;
  try {
    await fetchArticleInner(msg);
  } catch (e) {
    showMsg(msg, `Makale bilgisi getirilemedi (${e?.message || e}). Kaynakçayı kopyalayıp aşağıya yapıştırabilirsiniz.`, 'bad');
  } finally {
    btn.disabled = false;
  }
}

async function fetchArticleInner(msg) {
  const v = $('#urlInput').value.trim();
  const doi = extractDoi(v);
  showMsg(msg, 'Getiriliyor…');

  if (isDergiparkUrl(v)) {
    const r = await fetchDergiparkHtml(v);
    if (r.html) {
      const info = parseDergiparkHtml(r.html, v);
      state.dergipark = { ...info, url: v };
      state.article = { title: info.title, authors: info.authors.join(', '), year: info.year, journal: info.journal, doi: info.doi, url: v };
      const refsText = info.references.length ? info.references.join('\n\n') : info.referenceText || '';
      if (refsText) $('#bibInput').value = refsText;
      renderArticleInfo();
      updateDpButtons();
      const n = info.references.length || (refsText ? parseBibliography(refsText).length : 0);
      if (n) return showMsg(msg, `Sayfa okundu, ${n} kaynak bulundu. "Taramayı başlat" ile devam edin.`, 'ok');
      if (info.doi) return tryCrossrefRefs(info.doi, msg);
      return showMsg(msg, 'Sayfa okundu ama kaynakça bulunamadı. Kaynakçayı kopyalayıp yapıştırabilirsiniz.', 'bad');
    }
    const hint = proxy.url
      ? `Sayfa alınamadı (${r.error}). Aracı adresini Ayarlar'dan kontrol edin ya da kaynakçayı yapıştırın.`
      : 'Tarayıcı DergiPark sayfasını doğrudan okuyamadı. Ayarlar\'dan bir aracı adresi ekleyebilir ya da sayfadaki kaynakçayı kopyalayıp aşağıya yapıştırabilirsiniz. Makalenin DOI\'si varsa onu yazmak da işe yarar.';
    return showMsg(msg, hint, 'bad');
  }
  if (doi) return tryCrossrefRefs(doi, msg);
  showMsg(msg, 'Bağlantı DergiPark adresi ya da DOI olarak tanınmadı.', 'bad');
}

async function tryCrossrefRefs(doi, msg) {
  const r = await crossrefReferencesOf(doi);
  if (r.error) return showMsg(msg, `DOI Crossref'te bulunamadı (${r.error}). Kaynakçayı yapıştırabilirsiniz.`, 'bad');
  const rec = r.record;
  if (!rec) return showMsg(msg, 'DOI kaydı okunamadı. Kaynakçayı yapıştırabilirsiniz.', 'bad');
  state.article = { ...state.article, title: rec.title, authors: (rec.authors || []).join(', '), year: rec.year, journal: rec.venue, doi: rec.doi, url: state.article.url || `https://doi.org/${rec.doi}` };
  renderArticleInfo();
  if (r.references.length) {
    $('#bibInput').value = r.references.join('\n\n');
    return showMsg(msg, `Makalenin Crossref kaydındaki ${r.references.length} kaynak getirildi. "Taramayı başlat" ile devam edin.`, 'ok');
  }
  // DergiPark dergileri kaynakçayı Crossref'e yüklemiyor. Kullanıcıya makale sayfasını ve PDF'i gösterelim.
  const oa = await openAlexByDoi(rec.doi);
  const safe = (u) => (u && /^https:\/\//.test(u) ? u : null);
  const page = safe(oa.record?.landingUrl) || `https://doi.org/${rec.doi}`;
  const pdf = safe(oa.record?.pdfUrl);
  showMsg(msg, '');
  msg.hidden = false;
  msg.className = 'msg bad';
  msg.innerHTML = `Makale bulundu ama dergi kaynakçayı Crossref'e yüklememiş (DergiPark dergilerinde bu yaygındır). İki yol var:
    <br>1. <a href="${h(page)}" target="_blank" rel="noopener">Makale sayfasını açın</a>, sayfanın tamamını kopyalayıp aşağıdaki kutuya yapıştırın. Uygulama Kaynakça bölümünü kendisi bulur.
    <br>2. ${pdf ? `<a href="${h(pdf)}" target="_blank" rel="noopener">PDF'i indirin</a>` : 'PDF\'i indirin'} ve 2. aşamada yükleyin. Bu yol kaynakçayla birlikte makalenin tamamını da denetler.`;
}

function renderArticleInfo() {
  const a = state.article;
  const box = $('#articleInfo');
  if (!a.title) {
    box.hidden = true;
    return;
  }
  const dp = state.dergipark;
  box.hidden = false;
  box.innerHTML = `<h3>${h(a.title)}</h3>
  <dl class="kv">
    ${a.authors ? `<dt>Yazarlar</dt><dd>${h(a.authors)}</dd>` : ''}
    ${a.journal ? `<dt>Dergi</dt><dd>${h(a.journal)}</dd>` : ''}
    ${a.year ? `<dt>Yıl</dt><dd>${h(a.year)}</dd>` : ''}
    ${a.doi ? `<dt>DOI</dt><dd><a href="https://doi.org/${h(a.doi)}" target="_blank" rel="noopener">${h(a.doi)}</a></dd>` : ''}
    ${dp?.orcids?.length ? `<dt>ORCID</dt><dd id="orcidList">${dp.orcids.map((o) => `<a href="https://orcid.org/${h(o)}" target="_blank" rel="noopener">${h(o)}</a>`).join(', ')}</dd>` : ''}
  </dl>
  <div id="dpAbstracts"></div>`;
  if (dp?.orcids?.length) checkOrcids(dp);
  if (dp?.abstracts?.length >= 2) {
    const tr = dp.abstracts.find((x) => /^tr/i.test(x.lang)) || dp.abstracts.find((x) => guessLang(x.text) === 'tr');
    const en = dp.abstracts.find((x) => /^en/i.test(x.lang)) || dp.abstracts.find((x) => guessLang(x.text) === 'en');
    if (tr && en) {
      const rep = compareAbstracts(tr.text, en.text, [], []);
      state.abstractReport = rep;
      state.dergipark.abstractTr = tr.text;
      state.dergipark.abstractEn = en.text;
      $('#dpAbstracts').innerHTML = `<div class="analysis-block"><b>Öz ve özet karşılaştırması</b>${renderFindings(rep.findings, 'Sayısal ve terimsel bir fark bulunmadı.')}</div>`;
    }
  }
}

async function checkOrcids(dp) {
  const names = await Promise.all(dp.orcids.map((o) => orcidName(o).catch(() => null)));
  const authors = (state.article.authors || '').toLocaleLowerCase('tr');
  const el = $('#orcidList');
  if (!el) return;
  el.innerHTML = dp.orcids
    .map((o, i) => {
      const n = names[i];
      const sur = n ? n.split(/\s+/).pop().toLocaleLowerCase('tr') : '';
      const okName = n && authors.includes(sur);
      const tag = !n ? '' : okName ? ` <span class="badge b-ok">${h(n)}</span>` : ` <span class="badge b-warn" title="ORCID kaydındaki ad yazar listesinde görünmüyor">${h(n)}?</span>`;
      return `<a href="https://orcid.org/${h(o)}" target="_blank" rel="noopener">${h(o)}</a>${tag}`;
    })
    .join('<br>');
}

function updateDpButtons() {
  $('#pdfFromDp').hidden = !(state.dergipark?.pdfUrl);
}

// ---------- 1. aşama: tarama ----------

function getBibText() {
  const raw = $('#bibInput').value;
  // Uzun sayfa metni yapıştırıldıysa Kaynakça bölümünü bul
  if (raw.length > 3000) {
    const sec = findBibliographySection(raw);
    if (sec && sec.length > 200) return sec;
  }
  return raw;
}

function updateRefCount() {
  const n = parseBibliography(getBibText()).length;
  $('#refCount').textContent = n ? `${n} kaynak algılandı` : '';
}

async function runCheck(refs, { fromPdf = false } = {}) {
  if (!refs.length) {
    toast('Kaynak bulunamadı. Kaynakçayı yapıştırın.');
    return;
  }
  if (!online()) {
    toast(OFFLINE_TEXT, 5000);
    return;
  }
  const btns = [$('#checkBtn'), $('#pdfCheckRefs')];
  const prog = $('#progress');
  btns.forEach((b) => (b.disabled = true));
  try {
    await runCheckInner(refs, fromPdf, prog);
  } catch (e) {
    toast(`Tarama yarıda kaldı: ${e?.message || e}`, 6000);
  } finally {
    prog.hidden = true;
    btns.forEach((b) => (b.disabled = false));
  }
}

async function runCheckInner(refs, fromPdf, prog) {
  // Her taramanın bir kimliği var. Tarama sürerken kayıtlı bir tarama açılır ya da sayfa temizlenirse
  // eski taramadan gelen sonuçlar ekrana yazılmaz.
  const runId = (state.runId = (state.runId || 0) + 1);
  const current = () => runId === state.runId;
  state.source = fromPdf ? 'pdf' : 'refs';
  prog.hidden = false;
  let done = 0;
  const setProg = () => {
    prog.querySelector('.bar').style.width = `${(done / refs.length) * 100}%`;
    prog.querySelector('.ptext').textContent = `${done} / ${refs.length} kaynak denetlendi`;
    prog.setAttribute('aria-valuemax', String(refs.length));
    prog.setAttribute('aria-valuenow', String(done));
    prog.setAttribute('aria-valuetext', `${done} / ${refs.length} kaynak denetlendi`);
  };
  setProg();
  if (fromPdf) switchTab('refs');
  $('#results').hidden = false;
  state.results = new Array(refs.length);
  state.journals = [];
  state.styleInfo = null;
  renderJournals();
  state.stats = bibliographyStats(refs, { articleYear: state.article?.year, articleAuthors: state.article?.authors });
  renderStats();
  state.dupes = findDuplicates(refs);
  const failed = (i, err) => ({ ref: refs[i], status: 'unverified', issues: [{ severity: 'minor', code: 'err', text: `Denetlenemedi: ${err}` }], errors: [err] });
  const results = await pool(refs, 3, (ref) => (current() ? checkReference(ref) : null), (res, i) => {
    if (!current()) return;
    if (!res || res.error || !res.ref) res = failed(i, res?.error || 'yanıt yok');
    state.results[i] = res;
    done++;
    setProg();
    renderResults();
  });
  if (!current()) return;
  state.results = results.map((r, i) => (r && !r.error && r.ref ? r : state.results[i] || failed(i, 'yanıt yok')));
  for (const [a, b] of state.dupes) {
    const r = state.results.find((x) => x.ref.id === b);
    if (r) {
      r.issues.push({ severity: 'minor', code: 'dupe', text: `Kaynakçada ${a} numaralı kaynakla aynı görünüyor.` });
      if (r.status === 'ok') r.status = 'warn';
    }
  }
  state.styleInfo = applyFormatChecks(state.results.filter(Boolean));
  state.journals = collectJournals(state.results.filter(Boolean));
  renderJournals();
  const bibText = fromPdf ? state.pdfSections?.bibliography || getBibText() : getBibText();
  rememberScan(bibText);
  lookupJournals(state.journals, () => current() && renderJournals())
    .then(() => {
      if (!current()) return;
      renderJournals();
      rememberScan(bibText);
    })
    .catch(() => {});
  renderResults();
  const errs = state.results.filter((r) => r.errors?.length).length;
  if (errs) toast(`${errs} kaynakta veri tabanlarından biri yanıt vermedi. Sonuçlar eksik olabilir.`);
}

// ---------- Son taramalar ----------

function rememberScan(bibText) {
  const results = state.results.filter(Boolean);
  if (!results.length) return;
  const sc = scoreArticle(results, state.extraFindings);
  const first = results[0]?.ref?.raw || '';
  saveScan({
    id: `${Date.now()}`,
    date: new Date().toISOString(),
    bibKey: bibKey(bibText),
    title: state.article?.title || `${shorten(first, 70)}`,
    n: results.length,
    score: sc.score,
    counts: sc.counts,
    bibText,
    article: state.article || {},
    results,
    stats: state.stats,
    styleInfo: state.styleInfo,
    journals: state.journals,
    extraFindings: state.extraFindings,
    source: state.source,
  });
  renderHistory();
}

function dateText(d) {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
}

function renderHistory() {
  const list = loadHistory();
  $('#historyCard').hidden = !list.length;
  $('#historyList').innerHTML = list
    .map((x) => {
      const title = String(x.title || 'Adsız tarama');
      const info = [dateText(x.date), `${Number(x.n) || x.results.length} kaynak`, `puan ${Number(x.score) || '–'}`].filter(Boolean).join(' · ');
      return `<li><div><b>${h(title)}</b><br><span class="muted small">${h(info)}</span></div>
      <div class="row"><button type="button" class="secondary small" data-open="${h(x.id)}" aria-label="${h(`Taramayı aç: ${shorten(title, 60)}`)}">Aç</button><button type="button" class="ghost small" data-del="${h(x.id)}" aria-label="${h(`Taramayı sil: ${shorten(title, 60)}`)}">Sil</button></div></li>`;
    })
    .join('');
}

/** Cihazda saklanan bir tarama sonucunu gösterilebilir biçime getirir. Bozuk kayıtlar atlanır. */
function cleanResult(r) {
  if (!r || typeof r !== 'object' || !r.ref || typeof r.ref !== 'object') return null;
  const ref = { ...r.ref, raw: String(r.ref.raw ?? ''), authors: Array.isArray(r.ref.authors) ? r.ref.authors.map(String) : [] };
  const match = r.match && typeof r.match === 'object' ? { ...r.match, authors: Array.isArray(r.match.authors) ? r.match.authors.map(String) : [], title: String(r.match.title ?? '') } : null;
  return {
    ...r,
    ref,
    match,
    status: STATUS[r.status] ? r.status : 'unverified',
    issues: Array.isArray(r.issues) ? r.issues.filter((i) => i && typeof i.text === 'string') : [],
  };
}

function openScan(id) {
  const x = loadHistory().find((e) => e.id === id);
  if (!x) return toast('Tarama bulunamadı');
  const results = x.results.map(cleanResult).filter(Boolean);
  if (!results.length) return toast('Bu kayıtlı tarama okunamadı. Silip yeniden tarayabilirsiniz.', 5000);
  state.runId = (state.runId || 0) + 1;
  state.article = x.article && typeof x.article === 'object' ? x.article : {};
  state.dergipark = null;
  state.results = results;
  state.stats = x.stats;
  state.styleInfo = x.styleInfo && typeof x.styleInfo === 'object' && x.styleInfo.counts ? x.styleInfo : null;
  state.journals = Array.isArray(x.journals) ? x.journals.filter((j) => j && Array.isArray(j.issns) && Array.isArray(j.refs)) : [];
  state.extraFindings = Array.isArray(x.extraFindings) ? x.extraFindings : [];
  state.source = x.source || 'refs';
  state.dupes = [];
  $('#bibInput').value = x.bibText || '';
  updateRefCount();
  renderArticleInfo();
  $('#results').hidden = false;
  renderResults();
  renderStats();
  renderJournals();
  showMsg($('#fixedMsg'), '');
  $('#results').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  toast('Kayıtlı tarama açıldı. Güncel sonuç için Taramayı başlat düğmesine basın.', 5000);
}

// ---------- Dışa aktarma ----------

function exportReady() {
  const results = state.results.filter(Boolean);
  if (!results.length || results.length < state.results.length) {
    toast('Önce taramanın bitmesini bekleyin');
    return null;
  }
  return results;
}

function fixedNote(fx) {
  const parts = [];
  if (fx.suggested) parts.push(`${fx.suggested} künye bulunan kayda göre yeniden yazıldı`);
  if (fx.doiAdded) parts.push(`${fx.doiAdded} künyeye DOI eklendi`);
  if (fx.kept) parts.push(`${fx.kept} künye olduğu gibi kaldı`);
  return `${parts.join(', ')}. Yeniden yazılan künyelerde yayın yeri gibi kayıtta olmayan bilgileri ve başlıkların büyük-küçük harf düzenini kontrol edin.`;
}

function renderFindings(list, empty) {
  if (!list?.length) return `<p class="muted small">${h(empty)}</p>`;
  return `<ul>${list.map((f) => `<li><span class="badge ${sevBadge(f.severity)}">${sevName(f.severity)}</span> ${h(f.text)}${f.ctx ? `<span class="ctx">${h(f.ctx)}</span>` : ''}</li>`).join('')}</ul>`;
}
const sevName = (s) => ({ serious: 'Ciddi', moderate: 'Uyarı', minor: 'Not', info: 'Bilgi' })[s] || s;
const sevBadge = (s) => ({ serious: 'b-problem', moderate: 'b-warn', minor: 'b-unverified', info: 'b-ok' })[s] || '';
const STATUS = { ok: ['Uygun', 'b-ok'], warn: ['Uyarı', 'b-warn'], problem: ['Ciddi sorun', 'b-problem'], unverified: ['Doğrulanamadı', 'b-unverified'] };

function renderResults() {
  const results = state.results.filter(Boolean);
  const sc = scoreArticle(results, state.extraFindings);
  const pending = state.results.length - results.length;
  $('#scoreCard').innerHTML = `
    <div class="big s${sc.score || 3}">${sc.score ?? '–'}</div>
    <div>
      <h3>${pending ? 'Tarama sürüyor…' : h(sc.label)}</h3>
      <div class="muted small">${results.length} kaynak denetlendi${pending ? `, ${pending} bekliyor` : ''}. Puan 5 ile 1 arasındadır, 5 kayda değer sorun olmadığını gösterir.</div>
      <div class="counts">
        <span class="badge b-problem">${sc.counts.problem || 0} ciddi</span>
        <span class="badge b-warn">${sc.counts.warn || 0} uyarı</span>
        <span class="badge b-unverified">${sc.counts.unverified || 0} doğrulanamadı</span>
        <span class="badge b-ok">${sc.counts.ok || 0} uygun</span>
        ${sc.retracted ? `<span class="badge b-problem">${sc.retracted} geri çekilmiş yayına atıf</span>` : ''}
        ${state.extraFindings.length ? `<span class="badge b-unverified">${state.extraFindings.length} PDF bulgusu dahil</span>` : ''}
      </div>
      ${!pending && state.styleInfo?.style ? `<p class="small">${styleLine(state.styleInfo)}</p>` : ''}
      <p class="muted small">Bu otomatik bir ön taramadır. "Bulunamadı" sonucu kaynağın uydurma olduğunu kanıtlamaz, Türkçe yayınlar ve kitaplar veri tabanlarında eksik olabilir.</p>
    </div>`;

  const f = state.filter;
  const shown = results.filter((r) => f === 'all' || (f === 'issues' ? r.status === 'problem' || r.status === 'warn' : r.status === f));
  $('#refList').innerHTML = shown.length
    ? shown.map(renderRef).join('')
    : `<p class="muted">${pending ? 'Sonuçlar geldikçe burada görünecek.' : 'Bu filtrede kaynak yok.'}</p>`;
}

function renderStats() {
  const card = $('#statsCard');
  let lines = [];
  try {
    lines = state.stats ? statsLines(state.stats) : [];
  } catch {
    lines = [];
  }
  card.hidden = !lines.length;
  if (!lines.length) return;
  card.innerHTML = `<h3>Kaynakça istatistikleri</h3><ul class="stats">${lines.map((l) => `<li>${h(l)}</li>`).join('')}</ul>`;
}

function renderJournals() {
  const card = $('#journalsCard');
  const list = state.journals || [];
  card.hidden = !list.length;
  if (!list.length) return;
  const done = list.filter((j) => j.tr || j.doaj).length;
  card.innerHTML = `<h3>Atıf yapılan dergiler</h3>
    <p class="muted small">${list.length} dergi${done < Math.min(list.length, 25) ? `, ${done} tanesi sorgulandı` : ''}. TR Dizin ve DOAJ kayıtları ISSN ile eşleştirilir.</p>
    <ul class="journals">${list.slice(0, 25).map((j) => {
      const lines = j.tr || j.doaj ? journalLines(j) : ['Sorgulanıyor…'];
      const links = [j.tr?.url && { label: j.tr.status === 'yes' ? 'TR Dizin kaydı' : 'TR Dizin\'de ara', url: j.tr.url }, j.doaj?.url && { label: j.doaj.status === 'yes' ? 'DOAJ kaydı' : 'DOAJ\'da ara', url: j.doaj.url }].filter(Boolean);
      return `<li><b>${h(j.name || j.issns[0])}</b> <span class="muted small">ISSN ${h(j.issns.join(', '))} · kaynak ${h(j.refs.join(', '))}</span>
        <ul>${lines.map((l) => `<li>${h(l)}</li>`).join('')}</ul>
        ${links.length ? `<div class="links">${links.map((l) => `<a href="${h(l.url)}" target="_blank" rel="noopener">${h(l.label)}</a>`).join('')}</div>` : ''}</li>`;
    }).join('')}</ul>`;
}

function styleLine(si) {
  const parts = Object.entries(si.counts).filter(([, n]) => n).map(([k, n]) => `${STYLE_NAMES[k]}: ${n}`);
  return si.mixed
    ? `Kaynakça biçimi karışık (${parts.join(', ')}). ${STYLE_NAMES[si.style]} dışındaki künyeler: ${si.minority.join(', ')}.`
    : `Kaynakça biçimi: ${STYLE_NAMES[si.style]} (${parts.join(', ')}).`;
}

function renderRef(r) {
  const [label, cls] = STATUS[r.status] || STATUS.unverified;
  const m = r.match;
  const links = searchLinks(r.ref);
  const mLinks = [];
  if (m?.url) mLinks.push({ label: m.source === 'Semantic Scholar' ? 'Semantic Scholar kaydı' : 'Kayıt', url: m.url });
  if (m?.openalexId) mLinks.push({ label: 'OpenAlex', url: m.openalexId });
  return `<li class="st-${r.status}" value="${r.ref.id}">
    <div><span class="badge ${cls}">${label}</span> <b>${r.ref.id}.</b> <span class="raw">${h(r.ref.raw)}</span></div>
    ${r.issues.length ? `<ul class="issues">${r.issues.map((i) => `<li><span class="badge ${sevBadge(i.severity)}">${sevName(i.severity)}</span> ${h(i.text)}</li>`).join('')}</ul>` : ''}
    <details>
      <summary>Ayrıntılar</summary>
      <dl class="kv">
        <dt>Ayrıştırılan</dt><dd>${h(r.ref.authors.join(', ') || '?')} (${h(r.ref.year || '?')}). ${h(r.ref.title || '?')}</dd>
        <dt>Tür</dt><dd>${h({ article: 'Makale', book: 'Kitap', chapter: 'Kitap bölümü', thesis: 'Tez', web: 'Web kaynağı', report: 'Rapor/mevzuat' }[r.ref.type] || r.ref.type)}</dd>
        ${m ? `<dt>Bulunan kayıt</dt><dd>${h(m.authors.slice(0, 6).join(', '))}${m.authors.length > 6 ? ' vd.' : ''} (${h(m.year || '?')}). ${h(m.title)}. <i>${h(m.venue || '')}</i>${m.doi ? ` DOI: ${h(m.doi)}` : ''}</dd>
        <dt>Kaynak</dt><dd>${h([...new Set(r.sources?.length ? r.sources : [m.source])].join(', '))}</dd>
        <dt>Başlık benzerliği</dt><dd>%${Math.round((r.cmp?.titleSim || 0) * 100)}</dd>` : ''}
        ${m?.orcids?.length ? `<dt>ORCID</dt><dd>${m.orcids.slice(0, 6).map((o) => `<a href="${h(o.orcid.startsWith('http') ? o.orcid : `https://orcid.org/${o.orcid}`)}" target="_blank" rel="noopener">${h(o.name)}</a>`).join(', ')}</dd>` : ''}
        ${r.suggestion ? `<dt>Önerilen künye (${STYLE_NAMES[r.suggestion.style]})</dt><dd><span class="suggest">${h(r.suggestion.text)}</span> <button type="button" class="link-btn" data-cite="${h(r.suggestion.text)}">Kopyala</button><br><span class="muted small">Bulunan kayıttaki bilgilerle kuruldu. Yayın yeri gibi kayıtta olmayan bilgileri ve başlığın büyük-küçük harf düzenini kendiniz tamamlayın.</span></dd>` : ''}
        ${r.errors?.length ? `<dt>Hatalar</dt><dd>${h(r.errors.join(' · '))}</dd>` : ''}
      </dl>
      <div class="links">
        ${[...mLinks, ...(r.extraLinks || []), ...links].map((l) => `<a href="${h(l.url)}" target="_blank" rel="noopener"${l.copy ? ` data-copy="${h(l.copy)}"` : ''}>${h(l.label)}</a>`).join('')}
      </div>
    </details>
  </li>`;
}

function reportText() {
  const results = state.results.filter(Boolean);
  const sc = scoreArticle(results, state.extraFindings);
  const a = state.article;
  const lines = [];
  lines.push('MAKALE DENETİM RAPORU');
  lines.push(`Tarih: ${new Date().toLocaleString('tr-TR')}`);
  if (a.title) lines.push(`Makale: ${a.title}`);
  if (a.authors) lines.push(`Yazarlar: ${a.authors}`);
  if (a.doi) lines.push(`DOI: ${a.doi}`);
  if (a.url) lines.push(`Adres: ${a.url}`);
  lines.push('');
  lines.push(`Puan: ${sc.score ?? '-'} / 5 (${sc.label})`);
  lines.push(`Denetlenen kaynak: ${sc.total}. Ciddi: ${sc.counts.problem || 0}, uyarı: ${sc.counts.warn || 0}, doğrulanamadı: ${sc.counts.unverified || 0}, uygun: ${sc.counts.ok || 0}.`);
  lines.push('Not: Bu otomatik bir ön taramadır. Her bulgu makalenin ve kaynağın aslından kontrol edilmelidir.');
  if (state.styleInfo?.style) lines.push(styleLine(state.styleInfo));
  lines.push('');
  for (const r of results) {
    if (r.status === 'ok') continue;
    lines.push(`[${r.ref.id}] ${STATUS[r.status][0].toLocaleUpperCase('tr')}: ${r.ref.raw}`);
    for (const i of r.issues) lines.push(`   - ${i.text}`);
    if (r.match) lines.push(`   Bulunan kayıt: ${r.match.authors.slice(0, 4).join(', ')} (${r.match.year || '?'}). ${r.match.title}.${r.match.doi ? ` DOI: ${r.match.doi}` : ''}`);
    if (r.suggestion) lines.push(`   Önerilen künye (${STYLE_NAMES[r.suggestion.style]}): ${r.suggestion.text}`);
  }
  let st = [];
  try {
    st = state.stats ? statsLines(state.stats) : [];
  } catch {
    st = [];
  }
  if (st.length) {
    lines.push('');
    lines.push('KAYNAKÇA İSTATİSTİKLERİ');
    st.forEach((l) => lines.push(`   - ${l}`));
  }
  if (state.journals?.some((j) => j.tr || j.doaj)) {
    lines.push('');
    lines.push('ATIF YAPILAN DERGİLER (TR Dizin ve DOAJ)');
    for (const j of state.journals) {
      if (!j.tr && !j.doaj) continue;
      lines.push(`   ${j.name || j.issns[0]} (ISSN ${j.issns.join(', ')}, kaynak ${j.refs.join(', ')})`);
      journalLines(j).forEach((l) => lines.push(`     - ${l}`));
    }
  }
  if (state.abstractReport?.findings?.length) {
    lines.push('');
    lines.push('ÖZ VE ÖZET KARŞILAŞTIRMASI');
    state.abstractReport.findings.forEach((f) => lines.push(`   - ${f.text}`));
  }
  if (state.citeSummary) {
    lines.push('');
    lines.push('METİN İÇİ ATIFLAR');
    state.citeSummary.forEach((l) => lines.push(`   - ${l}`));
  }
  lines.push('');
  lines.push(`Makale Denetim ${VERSION} ile hazırlandı. Veri kaynakları: OpenAlex, Crossref, Semantic Scholar.`);
  return lines.join('\n');
}

// Rapor özeti: paylaşım menüsünde (WhatsApp, e-posta vb.) okunabilir uzunlukta tutulur.
function reportSummary() {
  const results = state.results.filter(Boolean);
  const sc = scoreArticle(results, state.extraFindings);
  const a = state.article;
  const lines = ['Makale Denetim raporu özeti'];
  if (a.title) lines.push(`Makale: ${a.title}`);
  if (a.doi) lines.push(`DOI: ${a.doi}`);
  lines.push(`Puan: ${sc.score ?? '-'} / 5 (${sc.label})`);
  lines.push(`${sc.total} kaynak denetlendi. Ciddi: ${sc.counts.problem || 0}, uyarı: ${sc.counts.warn || 0}, doğrulanamadı: ${sc.counts.unverified || 0}, uygun: ${sc.counts.ok || 0}.`);
  const bad = results.filter((r) => r.status === 'problem' || r.status === 'warn');
  if (bad.length) {
    lines.push('');
    lines.push('Öne çıkan bulgular:');
    for (const r of bad.slice(0, 8)) {
      const first = r.issues.find((i) => i.severity !== 'info') || r.issues[0];
      const t = first ? first.text : '';
      lines.push(`[${r.ref.id}] ${shorten(r.ref.raw, 90)}`);
      if (t) lines.push(`   ${shorten(t, 220)}`);
    }
    if (bad.length > 8) lines.push(`… ve ${bad.length - 8} kaynak daha.`);
  }
  lines.push('');
  lines.push('Bu otomatik bir ön taramadır, bulgular kaynağın aslından kontrol edilmelidir.');
  return lines.join('\n');
}

function shorten(t, n) {
  t = String(t || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

const APP_URL = new URL('./', location.href).href;

// Telefonun kendi paylaşım menüsünü açar, desteklenmiyorsa metni panoya kopyalar.
async function share({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  await copy([text, url].filter(Boolean).join('\n'));
}

function saveFile(data, type, ext, name = 'makale-denetim-raporu') {
  const blob = new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const downloadReport = () => saveFile(reportText(), 'text/plain;charset=utf-8', 'txt');
const downloadPdfReport = () => saveFile(textToPdf(reportText(), { title: 'Makale Denetim raporu', footer: `Makale Denetim ${VERSION}` }), 'application/pdf', 'pdf');

// ---------- 2. aşama: PDF ----------

let pdfjsLib = null;
async function loadPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).toString();
  return pdfjsLib;
}

// Her dosya açılışına bir kimlik verilir. İlki işlenirken ikinci bir dosya seçilirse ilkinin sonucu yazılmaz.
let fileRun = 0;

async function openPdf(data, name) {
  const msg = $('#pdfMsg');
  const run = ++fileRun;
  const current = () => run === fileRun;
  showMsg(msg, 'PDF açılıyor…');
  try {
    const lib = await loadPdfjs();
    const pdf = await lib.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
    if (!current()) {
      pdf.destroy?.();
      return;
    }
    const old = state.pdf;
    state.pdf = pdf;
    state.pdfSections = null;
    state.pdfRefs = null;
    $('#pdfArea .viewer-wrap').hidden = false;
    $('#pdfName').textContent = `${name} · ${pdf.numPages} sayfa`;
    $('#pdfArea').hidden = false;
    if (!state.viewer) {
      state.viewer = new Viewer(lib, $('#viewer'), {
        onPage: (p, total) => {
          $('#vPage').value = p;
          $('#vTotal').textContent = total;
        },
      });
    }
    await state.viewer.open(pdf);
    if (old && old !== pdf) old.destroy?.();
    $('#vTotal').textContent = pdf.numPages;
    $('#vZoom').textContent = `${Math.round(state.viewer.scale * 100)}%`;
    showMsg(msg, 'Metin çıkarılıyor…');
    const pages = await extractPages(pdf, (p, n) => current() && showMsg(msg, `Metin çıkarılıyor… ${p}/${n}`));
    if (!current()) return;
    state.pdfPages = pages;
    state.pdfJoined = joinPages(pages);
    const chars = state.pdfJoined.text.length;
    if (chars < 500) {
      showMsg(msg, 'Bu PDF\'te seçilebilir metin yok ya da çok az (taranmış görüntü olabilir). Okuyabilirsiniz ama çözümleme yapılamaz.', 'bad');
      $('#pdfAnalysis').innerHTML = '';
      return;
    }
    state.pdfSections = findSections(state.pdfJoined.text);
    analyzePdf();
    showMsg(msg, '');
  } catch (e) {
    if (!current()) return;
    const why = e?.name === 'PasswordException' ? 'dosya parola korumalı' : e?.name === 'InvalidPDFException' ? 'dosya bozuk ya da PDF değil' : e?.message || e;
    showMsg(msg, `PDF açılamadı: ${why}. Başka bir dosya seçip yeniden deneyebilirsiniz.`, 'bad');
  }
}

async function openDocx(data, name) {
  const msg = $('#pdfMsg');
  const run = ++fileRun;
  showMsg(msg, 'Word dosyası okunuyor…');
  try {
    const d = await docxToText(data);
    if (run !== fileRun) return;
    state.pdf?.destroy?.();
    state.pdf = null;
    state.pdfRefs = null;
    state.pdfPages = null;
    state.pdfJoined = { text: d.text, lines: d.lines, lineIndex: d.lines.map((_, i) => i + 1), unit: 'paragraf' };
    $('#pdfName').textContent = `${name} · ${d.lines.length} paragraf${d.noteCount ? `, ${d.noteCount} dipnot` : ''}`;
    $('#pdfArea').hidden = false;
    $('#pdfArea .viewer-wrap').hidden = true;
    if (d.text.length < 500) {
      showMsg(msg, 'Belgede çözümlenecek kadar metin bulunamadı.', 'bad');
      $('#pdfAnalysis').innerHTML = '';
      return;
    }
    state.pdfSections = { ...findSections(d.text, { paragraphs: true }), footnotes: d.footnotes };
    analyzePdf();
    showMsg(msg, 'Word belgesi cihazınızda okundu. Sayfa numarası yerine paragraf numarası gösterilir.', 'ok');
  } catch (e) {
    if (run !== fileRun) return;
    showMsg(msg, `Word dosyası açılamadı: ${e?.message || e}`, 'bad');
  }
}

function pageOfOffset(offset) {
  // Gövde metnindeki karakter konumunu sayfa numarasına çevirir
  const { lines, lineIndex } = state.pdfJoined;
  let pos = 0;
  for (let i = 0; i < lines.length; i++) {
    pos += lines[i].length + 1;
    if (pos > offset) return lineIndex[i];
  }
  return lineIndex[lineIndex.length - 1];
}

function analyzePdf() {
  const s = state.pdfSections;
  const out = [];
  state.extraFindings = [];
  state.citeSummary = [];

  // Özetler
  const ab = compareAbstracts(s.abstractTr, s.abstractEn, s.keywordsTr, s.keywordsEn);
  state.abstractReport = ab;
  state.extraFindings.push(...ab.findings.filter((f) => f.severity !== 'minor'));
  out.push(`<div class="analysis-block"><b>Öz ve özet karşılaştırması</b>
    ${s.abstractTr || s.abstractEn ? '' : '<p class="muted small">Öz ya da Abstract başlığı bulunamadı.</p>'}
    ${renderFindings(ab.findings, 'Sayısal ve terimsel bir fark bulunmadı. Anlam farkları için yapay zekâ istemini kullanın.')}
    ${ab.stats ? `<p class="muted small">Türkçe öz ${ab.stats.wTr} kelime, İngilizce özet ${ab.stats.wEn} kelime.</p>` : ''}</div>`);

  // Kaynakça ve atıflar
  const refs = parseBibliography(s.bibliography);
  state.pdfRefs = refs;
  const footnotes = extractFootnotes(s.footnotes ? `${s.body}\n${s.footnotes}` : s.body);
  const cites = [...extractCitations(s.body), ...footnotes];
  const numeric = numericCitationCheck(s.body, refs.length);
  const findings = [];
  if (!refs.length) {
    findings.push({ severity: 'minor', text: 'Dosyada Kaynakça bölümü bulunamadı.' });
  } else if (numeric && cites.length < 5 && footnotes.length < 3) {
    if (numeric.beyond) findings.push({ severity: 'moderate', text: `Metinde [${numeric.beyond}] numaralı atıf var ama kaynakçada ${refs.length} kaynak bulunuyor.` });
    state.citeSummary.push('Numaralı atıf biçimi kullanılıyor, yazar-yıl eşleştirmesi yapılmadı.');
  } else {
    const mc = matchCitations(cites, refs);
    const where = (c) => (c.footnote ? `${c.footnote}. dipnot` : state.pdfJoined.unit ? `${pageOfOffset(c.offset)}. ${state.pdfJoined.unit}` : `s. ${pageOfOffset(c.offset)}`);
    for (const m of mc.missing) {
      const ex = m.examples[0];
      const label = m.year ? `${m.surname}, ${m.year}` : m.surname;
      findings.push({ severity: 'moderate', text: `Metinde "${label}" atfı var (${m.count} kez, ilk geçtiği yer ${where(ex)}) ama kaynakçada karşılığı yok.`, ctx: `…${ex.context}…` });
    }
    for (const a of mc.authorForm) {
      findings.push({ severity: 'minor', text: `${a.ref.id}. kaynağa yapılan atıfta yazar adları eksik ya da fazla: ${a.text} (${where(a.cite)}${a.count > 1 ? `, ${a.count} kez` : ''}).`, ctx: a.cite.context ? `…${a.cite.context}…` : '' });
    }
    for (const l of mc.sameYear) {
      findings.push({ severity: 'minor', text: `Kaynakçada ${l[0].authors[0]} adına ${l[0].year} yılına ait ${l.length} eser var (${l.map((r) => `${r.id}. kaynak`).join(', ')}). Metinde ayırt edilebilmeleri için yıllara a, b eki konmalıdır.` });
    }
    for (const y of mc.yearMismatch) {
      findings.push({ severity: 'moderate', text: `"${y.cite.surname}" metinde ${y.cite.year} yılıyla anılıyor, kaynakçada ${y.refYears.join(', ') || 'yılsız'} olarak geçiyor (${where(y.cite)}).`, ctx: `…${y.cite.context}…` });
    }
    for (const u of mc.uncited) {
      findings.push({ severity: 'minor', text: `Kaynakçadaki ${u.id}. kaynak (${u.authors[0]}, ${u.year || 't.y.'}) metinde atıf olarak bulunamadı.` });
    }
    state.citeSummary.push(`${mc.total} atıf bulundu${footnotes.length ? ` (${footnotes.length} tanesi dipnotta)` : ''}, ${mc.matched} tanesi kaynakçayla eşleşti.`);
    if (mc.authorForm.length) state.citeSummary.push(`Yazar adı biçimi tutarsız atıf: ${mc.authorForm.length}`);
    if (mc.missing.length) state.citeSummary.push(`Kaynakçada karşılığı olmayan atıf: ${mc.missing.map((m) => (m.year ? `${m.surname} ${m.year}` : m.surname)).join('; ')}`);
    if (mc.yearMismatch.length) state.citeSummary.push(`Yıl tutarsızlığı: ${mc.yearMismatch.map((y) => `${y.cite.surname} ${y.cite.year}`).join('; ')}`);
    if (mc.uncited.length) state.citeSummary.push(`Metinde atıf yapılmayan kaynak sayısı: ${mc.uncited.length}`);
  }
  state.extraFindings.push(...findings.filter((f) => f.severity !== 'minor'));
  out.push(`<div class="analysis-block"><b>Metin içi atıflar ve kaynakça</b>
    <p class="muted small">${refs.length} kaynak, ${cites.length - footnotes.length} metin içi atıf${footnotes.length ? ` ve ${footnotes.length} dipnot` : ''} bulundu. Otomatik eşleştirme yanılabilir, özellikle "aktaran" atıflarında ve kurum adlarında.</p>
    ${renderFindings(findings, 'Atıflar ile kaynakça uyumlu görünüyor.')}</div>`);

  const missing = [];
  if (!/(etik kurul|ethics committee|etik onay|ethical approval|etik beyan)/i.test(state.pdfJoined.text)) missing.push('Etik kurul onayı ya da etik beyan ifadesi bulunamadı (araştırma insan katılımcı içeriyorsa gerekebilir).');
  if (!/(çıkar çatışması|conflict of interest|competing interest)/i.test(state.pdfJoined.text)) missing.push('Çıkar çatışması beyanı bulunamadı.');
  if (missing.length) out.push(`<div class="analysis-block"><b>Beyanlar</b><ul>${missing.map((m) => `<li>${h(m)}</li>`).join('')}</ul></div>`);

  $('#pdfAnalysis').innerHTML = out.join('');
  if (!state.article.title) {
    const firstLines = state.pdfJoined.lines.slice(0, 15).filter((l) => l.length > 25 && !/(dergi|journal|cilt|vol|issn|doi|http|geliş|kabul)/i.test(l));
    if (firstLines[0]) state.article.title = firstLines[0];
  }
  const doi = extractDoi(state.pdfJoined.lines.slice(0, 60).join(' '));
  if (doi && !state.article.doi) state.article.doi = doi;
}

async function openDpPdf() {
  const url = state.dergipark?.pdfUrl;
  if (!url) return;
  if (!online()) return showMsg($('#pdfMsg'), OFFLINE_TEXT, 'bad');
  showMsg($('#pdfMsg'), 'PDF indiriliyor…');
  const r = await fetchDergiparkPdf(url);
  if (r.data) return openPdf(r.data, 'DergiPark PDF');
  showMsg($('#pdfMsg'), `PDF indirilemedi (${r.error}). PDF'i DergiPark'tan indirip "PDF seç" ile açabilirsiniz.`, 'bad');
}

// ---------- Yapay zekâ istemi ----------

function makePrompt() {
  const s = state.pdfSections;
  const dp = state.dergipark;
  if (!s && !state.results.length && !dp) {
    showMsg($('#promptMsg'), 'Önce PDF yükleyin ya da kaynakça taraması yapın.', 'bad');
    return;
  }
  const p = buildPrompt({
    title: state.article.title,
    abstractTr: s?.abstractTr || dp?.abstractTr || '',
    abstractEn: s?.abstractEn || dp?.abstractEn || '',
    body: s?.body || '',
    bibliography: s?.bibliography || $('#bibInput').value,
    refResults: state.results.filter(Boolean),
    citeReport: state.citeSummary?.join(' ') || null,
    focus: { gender: $('#fGender').checked, sources: $('#fSources').checked, abstracts: $('#fAbstracts').checked, method: $('#fMethod').checked, ethics: $('#fEthics').checked },
  });
  $('#promptOut').value = p;
  $('#copyPrompt').disabled = false;
  showMsg($('#promptMsg'), s ? `İstem hazır (${Math.round(p.length / 1000)} bin karakter). Kopyalayıp Claude'a yapıştırın.` : 'PDF yüklenmediği için istem yalnız künye, özet ve kaynakça içeriyor. Makale metnini de incelemek için 2. aşamada PDF yükleyin.', s ? 'ok' : '');
}

// ---------- Olaylar ----------

function bind() {
  const tabs = $$('.tabs [role="tab"]');
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
    // Sekmeler arasında sağ-sol ok, Home ve End tuşlarıyla geçilir
    b.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      switchTab(tabs[(to + tabs.length) % tabs.length].dataset.tab, { focus: true });
    });
  });
  $('#fetchBtn').addEventListener('click', fetchArticle);
  $('#urlInput').addEventListener('keydown', (e) => e.key === 'Enter' && fetchArticle());
  $('#bibInput').addEventListener('input', () => {
    clearTimeout(bind.t);
    bind.t = setTimeout(updateRefCount, 300);
  });
  $('#checkBtn').addEventListener('click', () => {
    const txt = getBibText();
    // PDF bulguları yalnız aynı makalenin kaynakçası taranırken puana katılır
    if (!state.pdfSections || txt.trim() !== state.pdfSections.bibliography.trim()) state.extraFindings = [];
    runCheck(parseBibliography(txt));
  });
  $('#stqBtn').addEventListener('click', () => {
    const refs = parseBibliography(getBibText());
    if (!refs.length) return toast('Önce kaynakçayı yapıştırın');
    if (refs.length > 1000) return toast('Crossref bir seferde en çok 1000 kaynak eşleştirir');
    // Kopyalama sayfa odaktayken başlar, sekme de tıklamanın hemen ardından açılır (yoksa engellenir)
    const copied = copyQuiet(stqText(refs));
    window.open(STQ_URL, '_blank', 'noopener');
    copied.then((ok) => showMsg($('#stqMsg'), ok
      ? `${refs.length} kaynak numaralı ve her biri tek satırda olacak biçimde panoya kopyalandı. Yeni sekmede açılan Crossref sayfasındaki kutuya yapıştırıp Submit düğmesine basın. Crossref her kaynağın yanına bulduğu DOI'yi yazar.`
      : 'Kaynakça panoya kopyalanamadı. Kaynakçayı kendiniz kopyalayıp yeni sekmede açılan Crossref sayfasına yapıştırın.', ok ? 'ok' : 'bad'));
  });
  $('#clearBtn').addEventListener('click', () => {
    // Süren bir tarama varsa sonuçları artık ekrana yazılmaz
    state.runId = (state.runId || 0) + 1;
    $('#progress').hidden = true;
    [$('#checkBtn'), $('#pdfCheckRefs')].forEach((b) => (b.disabled = false));
    $('#bibInput').value = '';
    $('#urlInput').value = '';
    state.results = [];
    state.journals = [];
    state.stats = null;
    state.article = {};
    state.dergipark = null;
    $('#results').hidden = true;
    $('#articleInfo').hidden = true;
    showMsg($('#fetchMsg'), '');
    showMsg($('#stqMsg'), '');
    showMsg($('#fixedMsg'), '');
    updateRefCount();
    updateDpButtons();
    $('#bibInput').focus();
  });
  $('#filters').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.filter = b.dataset.f;
    $$('#filters .chip').forEach((c) => c.classList.toggle('active', c === b));
    renderResults();
  });
  $('#refList').addEventListener('click', (e) => {
    const ct = e.target.closest('[data-cite]');
    if (ct) {
      copy(ct.dataset.cite);
      toast('Önerilen künye kopyalandı');
      return;
    }
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      copy(cp.dataset.copy);
      toast('Tez başlığı kopyalandı, YÖK Tez arama sayfasına yapıştırın');
    }
  });
  $('#copyReport').addEventListener('click', () => copy(reportText()));
  $('#shareReport').addEventListener('click', () => share({ title: 'Makale Denetim raporu', text: reportSummary(), url: APP_URL }));
  $('#downloadReport').addEventListener('click', downloadReport);
  $('#pdfReport').addEventListener('click', downloadPdfReport);
  $('#copyFixed').addEventListener('click', async () => {
    const results = exportReady();
    if (!results) return;
    const fx = correctedBibliography(results);
    const ok = await copyQuiet(fx.text);
    showMsg($('#fixedMsg'), ok ? `Düzeltilmiş kaynakça kopyalandı: ${fixedNote(fx)}` : 'Kopyalanamadı. İndir düğmesini kullanın.', ok ? 'ok' : 'bad');
  });
  $('#downloadFixed').addEventListener('click', () => {
    const results = exportReady();
    if (!results) return;
    const fx = correctedBibliography(results);
    saveFile(fx.text, 'text/plain;charset=utf-8', 'txt', 'duzeltilmis-kaynakca');
    showMsg($('#fixedMsg'), `Düzeltilmiş kaynakça indirildi: ${fixedNote(fx)}`, 'ok');
  });
  $('#downloadRis').addEventListener('click', () => {
    const results = exportReady();
    if (results) saveFile(toRis(results), 'application/x-research-info-systems;charset=utf-8', 'ris', 'kaynakca');
  });
  $('#downloadBib').addEventListener('click', () => {
    const results = exportReady();
    if (results) saveFile(toBibtex(results), 'application/x-bibtex;charset=utf-8', 'bib', 'kaynakca');
  });
  $('#historyList').addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) return openScan(o.dataset.open);
    const d = e.target.closest('[data-del]');
    if (d) {
      removeScan(d.dataset.del);
      renderHistory();
    }
  });
  $('#clearHistory').addEventListener('click', () => {
    if (!window.confirm('Bu cihazdaki bütün kayıtlı taramalar silinsin mi?')) return;
    clearHistory();
    renderHistory();
  });
  $('#printReport').addEventListener('click', () => {
    $$('#refList details').forEach((d) => (d.open = true));
    window.print();
  });

  // Dosya seçme düğmesi klavyeyle de çalışır, gizli dosya kutusunu açar
  $('#pdfPick').addEventListener('click', () => $('#pdfFile').click());
  $('#pdfFile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    let buf;
    try {
      buf = await f.arrayBuffer();
    } catch {
      showMsg($('#pdfMsg'), 'Dosya okunamadı. Yeniden seçmeyi deneyin.', 'bad');
      return;
    } finally {
      e.target.value = '';
    }
    if (isDocx(f)) openDocx(buf, f.name);
    else openPdf(buf, f.name);
  });
  $('#pdfFromDp').addEventListener('click', () => {
    switchTab('pdf');
    openDpPdf();
  });
  $('#pdfCheckRefs').addEventListener('click', () => {
    if (!state.pdfRefs?.length) return toast('Dosyada kaynakça bulunamadı');
    $('#bibInput').value = state.pdfSections.bibliography;
    updateRefCount();
    analyzePdf();
    runCheck(state.pdfRefs, { fromPdf: true });
  });
  $('#pdfToAi').addEventListener('click', () => {
    switchTab('ai');
    makePrompt();
  });
  $('#vPrev').addEventListener('click', () => state.viewer?.goTo((state.viewer.current || 1) - 1));
  $('#vNext').addEventListener('click', () => state.viewer?.goTo((state.viewer.current || 1) + 1));
  $('#vPage').addEventListener('change', (e) => state.viewer?.goTo(Number(e.target.value)));
  const zoomTo = (fn) => state.viewer && state.pdf && ($('#vZoom').textContent = `${Math.round(fn(state.viewer) * 100)}%`);
  $('#vIn').addEventListener('click', () => zoomTo((v) => v.zoom(1.2)));
  $('#vOut').addEventListener('click', () => zoomTo((v) => v.zoom(1 / 1.2)));
  $('#vFit').addEventListener('click', () => zoomTo((v) => v.fit()));
  $('#vSearch').addEventListener('input', (e) => {
    clearTimeout(bind.s);
    bind.s = setTimeout(() => searchPdf(e.target.value), 250);
  });
  $('#vSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchPdf(e.target.value, true);
  });
  window.addEventListener('resize', () => {
    clearTimeout(bind.r);
    bind.r = setTimeout(() => {
      if (state.viewer?.fitMode && state.pdf && $('#tab-pdf').classList.contains('active')) $('#vZoom').textContent = `${Math.round(state.viewer.fit() * 100)}%`;
    }, 300);
  });

  $('#buildPrompt').addEventListener('click', makePrompt);
  $('#copyPrompt').addEventListener('click', () => copy($('#promptOut').value));

  $('#saveSettings').addEventListener('click', saveSettings);
}

const searchState = { q: '', hits: [], i: -1 };
function searchPdf(q, next = false) {
  if (!state.viewer || !state.pdfPages) return;
  q = q.trim();
  if (q !== searchState.q) {
    searchState.q = q;
    const needle = q.toLocaleLowerCase('tr');
    searchState.hits = q.length > 1 ? state.pdfPages.filter((p) => p.lines.join(' ').toLocaleLowerCase('tr').includes(needle)).map((p) => p.num) : [];
    searchState.i = -1;
    state.viewer.setQuery(q);
  }
  $('#vHits').textContent = q.length > 1 ? `${searchState.hits.length} sayfa` : '';
  if (searchState.hits.length && (next || searchState.i === -1)) {
    searchState.i = (searchState.i + 1) % searchState.hits.length;
    state.viewer.goTo(searchState.hits[searchState.i]);
  }
}

// ---------- Kurulum ----------

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $('#installBtn').hidden = false;
});
$('#shareApp').addEventListener('click', () => share({ title: 'Makale Denetim', text: 'Makale kaynakçalarını ücretsiz denetleyen uygulama, üyelik gerektirmez.', url: APP_URL }));
$('#installBtn').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  const ev = deferredPrompt;
  deferredPrompt = null;
  $('#installBtn').hidden = true;
  try {
    ev.prompt();
    await ev.userChoice;
  } catch {
    /* pencere açılamadı, tarayıcı menüsünden kurulabilir */
  }
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  $('#installBtn').hidden = true;
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

$('#version').textContent = `Sürüm ${VERSION}. iPhone'da Safari'de Paylaş > Ana Ekrana Ekle, Android'de Chrome menüsünden Uygulamayı yükle ile kurulur.`;
loadSettings();
bind();
updateRefCount();
renderHistory();

// Test ve hata ayıklama için
window.__md = { state, runCheck, parseBibliography, openPdf, LABELS };

// Altbilgideki "Diğer uygulamalarım" bölümünü js/aed-uygulamalar.js doldurur.
