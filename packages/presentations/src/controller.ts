/**
 * present/controller.ts
 *
 * State and actions behind PresentPanel.dc.html, the right-hand drawer that Ask Code and Experts Chat open for
 * Quick PPT and Quick PDF. It runs each job as a wizard of named steps (shown live in the drawer), keeps the deck and
 * the PDF separately (switching tabs never loses the other), re-themes either one from AIMinds' Theme Gallery, and
 * exports: decks in every AIM_EXPORT slide format plus a direct PDF; summaries straight to a downloaded PDF.
 *
 * Deck wizard: read → outline (model) → graph visuals → design → render.
 * PDF wizard:  read → write (model) → design → layout → capture → build PDF (downloads automatically).
 *
 * view() returns flat values for the template (prefixed by nothing; the panel is its own component).
 */
import { NotConnectedError, connectionLabel, enableTestMode } from '../../extras/src/ai';
import { sourceStats } from './brief';
import { makeDeck, styleDeck, withVisuals } from './deck';
import { autoSel, ensureFonts, pageDesign, promptHint, selNames, themeDeck, type PageDesign } from './design';
import { captureJpegs, download, jpegPdf, sizeLabel, slug } from './pdf';
import { makeSummary, paginate, PAGE } from './summary';
import type { Deck, DesignSel, PageModel, PresentSource, Step, SummaryDoc } from './types';

export type Mode = 'deck' | 'pdf';

const STEPS: Record<Mode, [string, string][]> = {
  deck: [
    ['read', 'Reading the conversation'],
    ['outline', 'Writing the outline'],
    ['visuals', 'Adding graph visuals'],
    ['design', 'Choosing a design'],
    ['render', 'Rendering slides'],
  ],
  pdf: [
    ['read', 'Reading the conversation'],
    ['write', 'Writing the summary'],
    ['design', 'Designing the pages'],
    ['layout', 'Laying out pages'],
    ['capture', 'Capturing pages'],
    ['pdf', 'Building the PDF'],
  ],
};

const tick = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const msg = (e: unknown): string => String((e && (e as Error).message) || e);
const friendly = (m: string): string =>
  /no data for|timed? ?out|timeout/i.test(m) ? 'The model took too long to answer. Try again; long conversations can take a minute in test mode.' : m;

export class PresentController {
  mode: Mode = 'deck';
  src: PresentSource | null = null;
  stepsBy: Record<Mode, Step[]> = { deck: [], pdf: [] };
  running = false;
  error = '';
  notConnected = false;
  // deck
  deck: Deck | null = null;
  /** deck.slides themed with `sel` (AIM_DESIGN.applyDeck), cached so the runtime's memoised visuals stay put. */
  themed: any[] = [];
  cur = 0;
  sel: DesignSel = {};
  /** True once the user picked a design in the gallery; otherwise each new conversation gets its own automatic pick. */
  selManual = false;
  // pdf
  doc: SummaryDoc | null = null;
  pages: PageModel[] = [];
  design: PageDesign | null = null;
  pdf: { blob: Blob; name: string; size: string; key: string } | null = null;
  // shared
  model = '';
  ms = 0;
  cost: number | null = null;
  exporting = '';
  exportOpen = false;
  notice = '';
  picker: '' | 'themes' | 'systems' = '';
  /** The hidden full-size stage (slides at 1280 × 720, pages at 794 × 1123) that exports capture. */
  stageRef: { current: HTMLElement | null } = { current: null };
  private abort: AbortController | null = null;
  private runId = 0;
  private t0 = 0;
  private noticeT: any = 0;

  constructor(private changed: () => void) {}

  get steps(): Step[] {
    return this.stepsBy[this.mode];
  }

  /** Starts (or restarts) a job for `mode` on `src`. */
  start(mode: Mode, src: PresentSource): void {
    this.stop(true);
    const id = ++this.runId;
    this.mode = mode;
    this.src = src;
    this.error = '';
    this.notConnected = false;
    this.exportOpen = false;
    this.picker = '';
    if (mode === 'deck') {
      this.deck = null;
      this.themed = [];
      this.cur = 0;
    } else {
      this.doc = null;
      this.pages = [];
      this.design = null;
      this.pdf = null;
    }
    this.stepsBy[mode] = STEPS[mode].map(([sid, label]) => ({ id: sid, label, detail: '', status: 'todo', ms: 0 }));
    this.abort = new AbortController();
    this.running = true;
    this.changed();
    (mode === 'deck' ? this.runDeck(id) : this.runPdf(id)).catch((e) => this.fail(id, e));
  }

  /** A new conversation: forget both results, then build `mode`. */
  begin(mode: Mode, src: PresentSource): void {
    this.deck = null;
    this.themed = [];
    this.doc = null;
    this.pages = [];
    this.design = null;
    this.pdf = null;
    this.stepsBy = { deck: [], pdf: [] };
    if (!this.selManual) this.sel = {};
    this.start(mode, src);
  }

  /** Shows a tab; builds it the first time. */
  show(mode: Mode): void {
    if (this.running || mode === this.mode) return;
    this.mode = mode;
    this.error = '';
    this.exportOpen = false;
    const has = mode === 'deck' ? !!this.deck : this.pages.length > 0;
    if (!has && this.src) this.start(mode, this.src);
    else this.changed();
  }

  stop(silent = false): void {
    if (this.abort) this.abort.abort();
    this.abort = null;
    if (this.running) {
      this.running = false;
      const s = this.steps.find((x) => x.status === 'run');
      if (s) (s.status = 'todo'), (s.detail = 'Stopped');
      this.runId++;
    }
    if (!silent) this.changed();
  }

  retry(): void {
    if (this.src) this.start(this.mode, this.src);
  }

  useTestMode(): void {
    enableTestMode();
    this.retry();
  }

  /* ───────────── wizard plumbing ───────────── */

  private step(id: string, status: Step['status'], detail?: string): void {
    const s = this.steps.find((x) => x.id === id);
    if (!s) return;
    if (status === 'run' && s.status !== 'run') this.t0 = performance.now();
    if (status !== 'run' && s.status === 'run') s.ms = Math.round(performance.now() - this.t0);
    s.status = status;
    if (detail != null) s.detail = detail;
    this.changed();
  }

  private live(id: number): boolean {
    return id === this.runId && !!this.abort && !this.abort.signal.aborted;
  }

  private fail(id: number, e: unknown): void {
    if (id !== this.runId) return;
    const aborted = !this.abort || this.abort.signal.aborted;
    this.running = false;
    const s = this.steps.find((x) => x.status === 'run');
    if (s) s.status = aborted ? 'todo' : 'error';
    if (e instanceof NotConnectedError || (e && (e as any).notConnected)) {
      this.notConnected = true;
      this.error = 'Connect a model first. OpenDevv uses the same connection as AI Coding.';
    } else if (!aborted) this.error = friendly(msg(e));
    this.changed();
  }

  stageNodes(sel: string): HTMLElement[] {
    const el = this.stageRef.current;
    return el ? ([...el.querySelectorAll(sel)] as HTMLElement[]) : [];
  }

  /** Waits until the stage holds `count` drawn nodes, then for fonts. */
  private async waitFor(sel: string, count: number, timeout = 20000): Promise<boolean> {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const nodes = this.stageNodes(sel);
      if (nodes.length >= count && nodes.every((n) => n.offsetWidth > 10 && n.offsetHeight > 10 && (n.textContent || '').trim().length > 0)) {
        try {
          await (document as any).fonts.ready;
        } catch {
          /* no font loading API */
        }
        await tick(400);
        return true;
      }
      await tick(120);
    }
    return false;
  }

  private sourceLine(): string {
    const s = this.src;
    if (!s) return '';
    return s.kind === 'askcode' ? `Ask Code${s.repo ? ` · ${s.repo}` : ''}` : `Experts Chat · ${s.who || 'Expert'}${s.repo ? ` · ${s.repo}` : ''}`;
  }

  /* ───────────── Quick PPT ───────────── */

  private async runDeck(id: number): Promise<void> {
    const src = this.src!;
    this.step('read', 'run');
    await tick(220);
    this.step('read', 'done', sourceStats(src));
    const sel = this.sel.preset || this.sel.ds ? this.sel : autoSel(src);
    this.step('outline', 'run', `Asking ${connectionLabel() || 'the model'} for 7–10 slides…`);
    const d = await makeDeck(src, { signal: this.abort!.signal, onStatus: (s) => this.step('outline', 'run', s), designHint: promptHint(sel) });
    if (!this.live(id)) return;
    this.model = d.model;
    this.ms = d.ms;
    this.cost = d.cost;
    this.step('outline', 'done', `${d.slides.length} slides · ${d.model}`);
    this.step('visuals', 'run');
    const { deck, added } = withVisuals(styleDeck({ title: d.title, slides: d.slides }, src.title), src.visuals || []);
    this.step('visuals', added ? 'done' : 'skip', added ? `${added} data slide${added > 1 ? 's' : ''} drawn from the code graph` : 'No graph visuals in this conversation');
    this.step('design', 'run');
    await ensureFonts(sel);
    this.sel = sel;
    this.deck = deck;
    this.themed = themeDeck(deck.slides, sel);
    const nm = selNames(sel);
    this.step('design', 'done', `${nm.theme} · ${nm.system}`);
    this.step('render', 'run', `${deck.slides.length} slides at 1280 × 720`);
    const ok = await this.waitFor('[data-slide]', deck.slides.length);
    if (!this.live(id)) return;
    this.step('render', 'done', ok ? `${deck.slides.length} slides ready to present and export` : 'Ready (a few visuals may still be drawing)');
    this.running = false;
    this.changed();
  }

  prev(): void {
    if (this.cur > 0) (this.cur -= 1), this.changed();
  }

  next(): void {
    if (this.deck && this.cur < this.deck.slides.length - 1) (this.cur += 1), this.changed();
  }

  /** Every slide format AIM_EXPORT offers (Google Slides needs a Drive sign-in, so it is left out), plus direct PDF. */
  formats(): { id: string; label: string; ext: string; note: string }[] {
    const X = (window as any).AIM_EXPORT;
    const list: any[] = X && X.formats ? X.formats('slides') : [];
    return [
      { id: 'pdf-direct', label: 'PDF', ext: '.pdf', note: 'downloads directly, one page per slide' },
      ...list.filter((f) => f.id !== 'gslides').map((f) => (f.id === 'pdf' ? { ...f, label: 'PDF via print', note: 'opens the print dialog' } : { id: f.id, label: f.label, ext: f.ext || '', note: f.note || '' })),
    ];
  }

  async exportDeck(fmt: string): Promise<void> {
    if (!this.deck || this.exporting) return;
    const f = this.formats().find((x) => x.id === fmt);
    this.exporting = fmt;
    this.exportOpen = false;
    this.error = '';
    this.changed();
    try {
      if (fmt === 'pdf-direct') {
        const nodes = this.stageNodes('[data-slide]');
        const shots = await captureJpegs(nodes, { w: 1280, h: 720, ratio: 1.5, quality: 0.9 });
        const blob = jpegPdf(shots, 960, 540, this.deck.title);
        const name = `${slug(this.deck.title)}.pdf`;
        download(blob, name);
        this.flash(`Downloaded ${name} · ${sizeLabel(blob.size)}`);
      } else {
        const X = (window as any).AIM_EXPORT;
        if (!X) throw new Error('The export library has not loaded yet. Try again in a moment.');
        await X.run('slides', fmt, { title: this.deck.title, slides: this.deck.slides, specs: this.themed, el: this.stageRef.current });
        this.flash(`${f ? f.label : fmt} ready${f && f.ext ? ` (${f.ext})` : ''}`);
      }
    } catch (e) {
      // an export failure leaves the deck on screen: it is reported in the toast, not as a wizard error
      this.flash(`Export failed: ${friendly(msg(e))}`);
    } finally {
      this.exporting = '';
      this.changed();
    }
  }

  private flash(text: string): void {
    this.notice = text;
    clearTimeout(this.noticeT);
    this.noticeT = setTimeout(() => {
      this.notice = '';
      this.changed();
    }, 4200);
  }

  /* ───────────── Quick PDF ───────────── */

  private coverFor(doc: SummaryDoc): { title: string; eyebrow: string; subtitle: string; brand: string } {
    return { title: doc.title, eyebrow: this.sourceLine(), subtitle: doc.subtitle || doc.audience || '', brand: 'OPENDEVV' };
  }

  private async runPdf(id: number): Promise<void> {
    const src = this.src!;
    this.step('read', 'run');
    await tick(220);
    this.step('read', 'done', sourceStats(src));
    const sel = this.sel.preset || this.sel.ds ? this.sel : autoSel(src);
    this.step('write', 'run', `Asking ${connectionLabel() || 'the model'} for a structured summary…`);
    const doc = await makeSummary(src, { signal: this.abort!.signal, onStatus: (s) => this.step('write', 'run', s), designHint: promptHint(sel) });
    if (!this.live(id)) return;
    this.model = doc.model;
    this.ms = doc.ms;
    this.cost = doc.cost;
    this.step('write', 'done', `${doc.sections.length} sections · ${doc.keyFacts.length} key facts · ${doc.model}`);
    this.step('design', 'run');
    await ensureFonts(sel);
    this.sel = sel;
    this.doc = doc;
    this.design = pageDesign(sel, this.coverFor(doc));
    this.step('design', 'done', `${this.design.name} · ${this.design.system}`);
    this.step('layout', 'run');
    this.pages = paginate(doc, src.visuals || []);
    await tick(120);
    this.step('layout', 'done', `${this.pages.length} A4 pages`);
    await this.buildPdf(id, true);
  }

  private async buildPdf(id: number, auto: boolean): Promise<void> {
    if (!this.doc || !this.design) return;
    this.step('capture', 'run', `Waiting for ${this.pages.length} pages to draw…`);
    await this.waitFor('[data-page]', this.pages.length);
    if (!this.live(id)) return;
    const nodes = this.stageNodes('[data-page]');
    const shots = await captureJpegs(nodes, { w: PAGE.w, h: PAGE.h, ratio: 2, quality: 0.9, bg: this.design.bg, onEach: (i) => this.step('capture', 'run', `Page ${i + 1} of ${nodes.length}`) });
    if (!this.live(id)) return;
    this.step('capture', 'done', `${shots.length} pages captured`);
    this.step('pdf', 'run');
    const blob = jpegPdf(shots, 595.28, 841.89, this.doc.title);
    const name = `${slug(this.doc.title)}-summary.pdf`;
    this.pdf = { blob, name, size: sizeLabel(blob.size), key: this.design.key + JSON.stringify(this.sel) };
    if (auto) download(blob, name);
    this.step('pdf', 'done', `${name} · ${this.pdf.size}${auto ? ' · downloaded' : ''}`);
    this.running = false;
    this.changed();
  }

  /** Downloads the PDF again, or rebuilds it first when the design changed since it was built. */
  downloadPdf(): void {
    if (!this.doc || !this.design || this.running) return;
    const key = this.design.key + JSON.stringify(this.sel);
    if (this.pdf && this.pdf.key === key) {
      download(this.pdf.blob, this.pdf.name);
      this.flash(`Downloaded ${this.pdf.name} · ${this.pdf.size}`);
      return;
    }
    const id = ++this.runId;
    this.abort = new AbortController();
    this.running = true;
    for (const s of this.steps) if (s.id === 'capture' || s.id === 'pdf') (s.status = 'todo'), (s.detail = ''), (s.ms = 0);
    this.changed();
    this.buildPdf(id, true).catch((e) => this.fail(id, e));
  }

  /* ───────────── design ───────────── */

  openPicker(kind: 'themes' | 'systems'): void {
    this.picker = this.picker === kind ? '' : kind;
    this.exportOpen = false;
    this.changed();
  }

  /** A theme or design system picked in the Theme Gallery: re-themes the deck and the pages. */
  setSel(sel: DesignSel): void {
    this.sel = { preset: sel.preset || '', ds: sel.ds || '', anim: sel.anim || '', layout: sel.layout || '' };
    this.selManual = true;
    this.picker = '';
    if (this.deck) this.themed = themeDeck(this.deck.slides, this.sel);
    if (this.doc) this.design = pageDesign(this.sel, this.coverFor(this.doc));
    const nm = selNames(this.sel);
    this.flash(`Design: ${nm.theme}${this.mode === 'pdf' && this.pdf ? ' · download again to get the new look' : ''}`);
    ensureFonts(this.sel).then(() => this.changed());
    this.changed();
  }

  pickerSrc(): string {
    if (!this.picker) return '';
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const q = new URLSearchParams({ embed: '1', mode: this.picker, theme: dark ? 'dark' : 'light' });
    if (this.sel.preset) q.set('preset', this.sel.preset);
    else if (this.sel.ds) q.set('ds', this.sel.ds);
    return `Theme Gallery.dc.html?${q.toString()}`;
  }

  /* ───────────── template values ───────────── */

  view(): Record<string, any> {
    const isDeck = this.mode === 'deck';
    const steps = this.steps;
    const done = steps.filter((s) => s.status === 'done' || s.status === 'skip').length;
    const has = isDeck ? !!this.deck : this.pages.length > 0;
    const names = selNames(this.sel);
    const tab = (on: boolean) => ({ bg: on ? 'var(--e-card, #fff)' : 'transparent', fg: on ? 'var(--e-text, #0F1522)' : 'var(--e-text-3, #5D6778)', shadow: on ? '0 1px 2px rgba(16,24,40,.08), 0 8px 18px -12px rgba(16,24,40,.35)' : 'none', opacity: this.running && !on ? '.5' : '1' });
    const n = this.deck ? this.deck.slides.length : 0;
    const total = this.pages.length;
    const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const meta = `${this.sourceLine()} · ${date}${this.model ? ` · ${this.model}` : ''}`;
    const secs = this.ms ? `${(this.ms / 1000).toFixed(1)} s` : '';
    return {
      isDeck,
      isPdf: !isDeck,
      tabDeck: tab(isDeck),
      tabPdf: tab(!isDeck),
      title: isDeck ? (this.deck ? this.deck.title : 'Quick PPT') : this.doc ? this.doc.title : 'Quick PDF summary',
      sub: this.sourceLine(),
      running: this.running,
      idle: !this.running,
      progress: `${Math.round((100 * done) / Math.max(1, steps.length))}%`,
      wizardTitle: isDeck ? (this.running ? 'Building your deck' : 'Deck') : this.running ? 'Writing your PDF summary' : 'PDF summary',
      showWizard: this.running || !!this.error || !has,
      showResult: has,
      steps: steps.map((s, i) => {
        const run = s.status === 'run';
        const ok = s.status === 'done';
        const err = s.status === 'error';
        const skip = s.status === 'skip';
        return {
          key: s.id,
          n: String(i + 1),
          label: s.label,
          detail: s.detail || (s.status === 'todo' ? 'Waiting' : ''),
          time: s.ms ? `${(s.ms / 1000).toFixed(1)} s` : '',
          isRun: run,
          isDone: ok || skip,
          isTodo: s.status === 'todo',
          isErr: err,
          dotBg: run ? 'var(--e-accent, #2F6FEB)' : ok ? '#16A34A' : err ? '#DC2626' : skip ? 'var(--e-chip, #EEF2F8)' : 'var(--e-chip, #EEF2F8)',
          dotFg: run || ok || err ? '#FFFFFF' : 'var(--e-text-3, #5D6778)',
          labelFg: s.status === 'todo' ? 'var(--e-text-3, #5D6778)' : 'var(--e-text, #0F1522)',
          rowBg: run ? 'var(--e-blue-soft, rgba(47,111,235,.08))' : 'transparent',
        };
      }),
      error: this.error,
      hasError: !!this.error,
      notConnected: this.notConnected,
      notice: this.notice,
      hasNotice: !!this.notice,
      stats: [this.model, secs, this.cost != null ? `$${this.cost.toFixed(4)}` : ''].filter(Boolean).join(' · '),
      // deck
      hasDeck: isDeck && !!this.deck,
      curSpec: this.themed[this.cur] || null,
      slideNo: n ? `${this.cur + 1} / ${n}` : '',
      canPrev: this.cur > 0,
      canNext: this.cur < n - 1,
      slides: this.themed.map((spec, i) => ({
        key: 't' + i,
        n: String(i + 1),
        spec,
        ring: i === this.cur ? '0 0 0 2px var(--e-accent, #2F6FEB)' : '0 0 0 1px var(--e-line, rgba(15,21,34,.1))',
        onClick: () => ((this.cur = i), this.changed()),
      })),
      stageSlides: isDeck ? this.themed.map((spec, i) => ({ key: 's' + i, n: String(i + 1), spec })) : [],
      // pdf
      hasPages: !isDeck && total > 0,
      pages: this.doc && this.design ? this.pages.map((page, i) => ({ key: 'p' + i, n: i + 1, total, page, doc: this.doc, design: this.design, meta })) : [],
      stagePages: !isDeck && this.doc && this.design ? this.pages.map((page, i) => ({ key: 'g' + i, n: i + 1, total, page, doc: this.doc, design: this.design, meta })) : [],
      pdfReady: !!this.pdf,
      pdfLabel: this.pdf ? `${this.pdf.name} · ${this.pdf.size}` : '',
      downloadLabel: this.pdf && this.design && this.pdf.key === this.design.key + JSON.stringify(this.sel) ? 'Download again' : 'Download PDF',
      // design
      themeName: names.theme,
      systemName: names.system,
      pickerOpen: !!this.picker,
      pickerSrc: this.pickerSrc(),
      pickerTitle: this.picker === 'systems' ? 'Design systems · 501' : 'Design themes · 1,001',
      // export
      exportOpen: this.exportOpen,
      exporting: !!this.exporting,
      exportLabel: this.exporting ? `Exporting ${(this.formats().find((f) => f.id === this.exporting) || { label: '' }).label}…` : 'Export',
      formats: this.formats().map((f) => ({ key: f.id, label: f.label, ext: f.ext, note: f.note, onClick: () => this.exportDeck(f.id) })),
      // actions
      onDeck: () => this.show('deck'),
      onPdf: () => this.show('pdf'),
      onRetry: () => this.retry(),
      onStop: () => this.stop(),
      onRegenerate: () => this.retry(),
      onTestMode: () => this.useTestMode(),
      onPrev: () => this.prev(),
      onNext: () => this.next(),
      onThemes: () => this.openPicker('themes'),
      onSystems: () => this.openPicker('systems'),
      onPickerClose: () => ((this.picker = ''), this.changed()),
      onExport: () => ((this.exportOpen = !this.exportOpen), (this.picker = ''), this.changed()),
      onDownloadPdf: () => this.downloadPdf(),
      stageRef: this.stageRef,
    };
  }
}
