// Sade PDF okuyucu: sayfaları ihtiyaç oldukça çizer, metin seçilebilir, yakınlaştırma ve arama vardır.

export class Viewer {
  constructor(pdfjsLib, el, { onPage } = {}) {
    this.lib = pdfjsLib;
    this.el = el;
    this.onPage = onPage;
    this.pdf = null;
    this.scale = 1;
    this.fitMode = true;
    this.pages = [];
    this.query = '';
    this.observer = null;
    // Kaydırma dinleyicisi bir kez eklenir. Her yeni PDF'te yeniden eklenmez.
    this.el.addEventListener('scroll', () => this.reportPage(), { passive: true });
  }

  async open(pdf) {
    this.pdf = pdf;
    this.el.innerHTML = '';
    this.pages = [];
    const first = await pdf.getPage(1);
    this.baseViewport = first.getViewport({ scale: 1 });
    this.scale = this.fitScale();
    for (let i = 1; i <= pdf.numPages; i++) {
      const div = document.createElement('div');
      div.className = 'page';
      div.dataset.page = String(i);
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i);
      div.appendChild(num);
      this.el.appendChild(div);
      this.pages.push({ div, rendered: 0, task: null });
    }
    this.layout();
    this.observe();
  }

  fitScale() {
    const w = this.el.clientWidth - 20;
    return Math.max(0.3, Math.min(3, w / this.baseViewport.width));
  }

  layout() {
    const w = this.baseViewport.width * this.scale;
    const h = this.baseViewport.height * this.scale;
    for (const p of this.pages) {
      p.div.style.width = `${Math.floor(w)}px`;
      p.div.style.height = `${Math.floor(h)}px`;
      p.div.style.setProperty('--scale-factor', String(this.scale));
      p.rendered = 0;
    }
    this.renderVisible();
  }

  observe() {
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number(e.target.dataset.page) - 1;
          if (e.isIntersecting) this.renderSafe(i);
        }
        this.reportPage();
      },
      { root: this.el, rootMargin: '600px 0px' },
    );
    this.pages.forEach((p) => this.observer.observe(p.div));
  }

  /** Bir sayfa çizilemezse okuyucu durmaz, sayfa sonra yeniden denenebilir. */
  renderSafe(i) {
    this.render(i).catch(() => {
      const p = this.pages[i];
      if (p) p.rendered = 0;
    });
  }

  renderVisible() {
    const top = this.el.scrollTop;
    const bottom = top + this.el.clientHeight;
    this.pages.forEach((p, i) => {
      const t = p.div.offsetTop;
      if (t + p.div.offsetHeight > top - 600 && t < bottom + 600) this.renderSafe(i);
    });
  }

  async render(i) {
    const p = this.pages[i];
    if (!p || p.rendered === this.scale) return;
    const scale = this.scale;
    const pdf = this.pdf;
    p.rendered = scale;
    const page = await pdf.getPage(i + 1);
    if (pdf !== this.pdf) return;
    const viewport = page.getViewport({ scale });
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    const ctx = canvas.getContext('2d');
    try {
      p.task?.cancel?.();
      p.task = page.render({ canvasContext: ctx, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null });
      await p.task.promise;
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return;
      throw e;
    }
    if (this.scale !== scale) return;
    const textDiv = document.createElement('div');
    textDiv.className = 'textLayer';
    const num = p.div.querySelector('.num');
    p.div.replaceChildren(canvas, textDiv, num);
    try {
      const tl = new this.lib.TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport });
      await tl.render();
      if (this.query) this.highlight(textDiv, this.query);
    } catch {
      /* metin katmanı olmadan da okunabilir */
    }
  }

  reportPage() {
    const mid = this.el.scrollTop + this.el.clientHeight / 3;
    let cur = 1;
    for (const p of this.pages) {
      if (p.div.offsetTop <= mid) cur = Number(p.div.dataset.page);
      else break;
    }
    if (cur !== this.current) {
      this.current = cur;
      this.onPage?.(cur, this.pages.length);
    }
  }

  goTo(n) {
    const p = this.pages[Math.max(0, Math.min(this.pages.length - 1, n - 1))];
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (p) this.el.scrollTo({ top: p.div.offsetTop - 6, behavior: still ? 'auto' : 'smooth' });
  }

  zoom(factor) {
    const cur = this.current || 1;
    this.fitMode = false;
    this.scale = Math.max(0.3, Math.min(4, this.scale * factor));
    this.layout();
    this.goTo(cur);
    return this.scale;
  }

  fit() {
    const cur = this.current || 1;
    this.fitMode = true;
    this.scale = this.fitScale();
    this.layout();
    this.goTo(cur);
    return this.scale;
  }

  setQuery(q) {
    this.query = q.trim();
    for (const p of this.pages) {
      const tl = p.div.querySelector('.textLayer');
      if (tl) this.highlight(tl, this.query);
    }
  }

  highlight(textDiv, q) {
    const needle = q.toLocaleLowerCase('tr');
    for (const span of textDiv.querySelectorAll('span')) {
      span.classList.toggle('hit', !!needle && needle.length > 1 && span.textContent.toLocaleLowerCase('tr').includes(needle));
    }
  }
}
