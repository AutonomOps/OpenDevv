/**
 * extras/library/millionController.ts
 *
 * State and actions behind "Extras - 1 Million Prompts.dc.html" (template values: millionView.ts).
 *   browse     role band with counts, category chips with counts, domain packs, stack and output filters, search with
 *              synonyms, typo correction and suggestions, filters kept in the URL, infinite scroll, grid / list,
 *              density, sort, favourites, recent, prompt of the day, tag cloud
 *   a prompt   detail drawer with placeholders, layout variants (full, short, strict, junior, agent), language,
 *              Prompt Lab frameworks, structure chips, tokens, quality, model hint, prompts like this, rating
 *   act        copy (filled), save to Prompt Lab, send to Amplify or AI Coding, Open in a chat product, save as a
 *              workflow, copy as system / user, Claude Code command, Cursor rule or AGENTS.md section, compare two
 *              prompts, test on a sample input, remix with AI (history kept)
 *   lists      collections with Markdown export, import and a print view; local usage stats
 * Everything is generated in the page; only Remix and Test send text to the connected model.
 */
import { NotConnectedError, enableTestMode } from '../ai';
import { askStream } from '../stream';
import { copyText, downloadText, openTool, sendToAICoding } from '../state';
import { openIn } from '../studio/openIn';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { HANDOFF } from '../workspace/registry';
import { fromTemplate, loadWorkflows, normalCategory, saveWorkflows } from '../workspace/workflows';
import { ALL_ROLES, TOTAL, asAgentsSection, asCursorRule, asSlashCommand, narrow, page, promptAt, promptText, splitSystemUser, type MillionPrompt, type Query, type Variant } from './million';
import { fillPlaceholders, loadPrompts, upsertPrompt, PROMPT_CATEGORIES } from './prompts';
import * as S from './millionStore';
import { millionView } from './millionView';
import { comparisonRoute, ModelPair, TEST_SYSTEM, testPrompt } from './millionModels';

export const PAGE = 48;
const EMPTY: Query = { text: '', role: null, category: null, stack: null, output: null, pack: null };

export class MillionController {
  q: Query = { ...EMPTY };
  shown = PAGE;
  open: MillionPrompt | null = null;
  values: Record<string, string> = {};
  remix = '';
  remixKind = '';
  busy = false;
  error = '';
  notConnected = false;
  flash = '';
  st: S.MillionState = S.loadState();
  menu: '' | 'export' | 'collections' | 'stats' | 'filters' | 'openin' | 'library' = '';
  library: 'all' | 'favourites' | 'recent' | string = 'all';
  newCollection = '';
  testInput = '';
  testOut = '';
  testBusy = false;
  secondModel = '';
  pair: ModelPair | null = null;
  compareA: number | null = null;
  focusIdx = -1;
  narrowScreen = typeof window !== 'undefined' && window.innerWidth < 600;
  /** Set when the view fails to build (shown as an error state instead of a blank page). */
  failure = '';
  readonly importRef: { current: HTMLInputElement | null } = { current: null };
  readonly searchRef: { current: HTMLInputElement | null } = { current: null };
  private ctl: AbortController | null = null;

  constructor(readonly changed: () => void, React?: { createRef: () => { current: any } }) {
    if (React) {
      this.importRef = React.createRef();
      this.searchRef = React.createRef();
    }
    this.fromUrl();
  }

  /* ───────────── basics ───────────── */

  toast(t: string, ms = 1800): void {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.changed(); } }, ms);
  }

  store(next: S.MillionState): void {
    this.st = next;
    S.saveState(next);
    this.changed();
  }

  setPref<K extends keyof S.MillionPrefs>(k: K, v: S.MillionPrefs[K]): void {
    this.store({ ...this.st, prefs: { ...this.st.prefs, [k]: v } });
  }

  /** Changes the query, starts the list again and keeps the filters in the URL. */
  set(patch: Partial<Query>): void {
    this.q = { ...this.q, ...patch };
    this.shown = PAGE;
    this.focusIdx = -1;
    this.syncUrl();
    this.changed();
  }

  /** Reset the filters; `all` also clears the search text. */
  reset(all: boolean): void {
    this.q = { ...EMPTY, text: all ? '' : this.q.text };
    this.shown = PAGE;
    this.syncUrl();
    this.changed();
  }

  /** ?q=…&role=…&cat=…&stack=…&out=…&pack=… so a filtered view can be shared. The #number hash is left alone. */
  syncUrl(): void {
    try {
      // Keep the host's registered frame URL intact for Remix and Test.
      if (window.parent !== window) return;
      const u = new URL(location.href);
      const map: [string, string | null | undefined][] = [['q', this.q.text], ['role', this.q.role], ['cat', this.q.category], ['stack', this.q.stack], ['out', this.q.output], ['pack', this.q.pack]];
      for (const [k, v] of map) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch {
      /* sandboxed frame */
    }
  }

  fromUrl(): void {
    try {
      const p = new URLSearchParams(location.search);
      this.q = { text: p.get('q') || '', role: p.get('role'), category: p.get('cat'), stack: p.get('stack'), output: p.get('out'), pack: p.get('pack') };
    } catch {
      /* no URL */
    }
  }

  /* ───────────── opening prompts ───────────── */

  text(p: MillionPrompt | null = this.open): string {
    if (!p) return '';
    const { variant, language, framework } = this.st.prefs;
    return fillPlaceholders(promptText(p, { variant, language, framework }), this.values);
  }

  /** The text actions use: the AI remix when there is one, else the filled prompt. */
  current(): string {
    return this.remix || this.text();
  }

  show(p: MillionPrompt): void {
    this.cancelActions();
    this.open = p;
    this.values = {};
    this.remix = '';
    this.remixKind = '';
    this.error = '';
    this.testOut = '';
    this.store(S.touchRecent(this.st, p.index + 1));
    try { if (window.parent === window) history.replaceState(null, '', location.pathname + location.search + '#' + (p.index + 1)); } catch { /* sandboxed frame */ }
  }

  /** Opens prompt number `num` (1-based). */
  openNumber(num: number): boolean {
    if (!Number.isFinite(num) || num < 1 || num > TOTAL) return false;
    this.show(promptAt(Math.floor(num) - 1));
    return true;
  }

  close(): void {
    this.cancelActions();
    this.open = null;
    this.menu = '';
    try { if (window.parent === window && /^#\d+$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); } catch { /* sandboxed frame */ }
    this.changed();
  }

  surprise(): void {
    const nq = narrow(this.q);
    if (!nq.count) return this.toast('Nothing matches the filters. Reset them first.');
    const pick = page(this.q, Math.floor(Math.random() * nq.count), 1, nq)[0];
    if (pick) this.show(pick);
  }

  openFromHash(): void {
    const m = /^#(\d{1,8})$/.exec(location.hash || '');
    if (m) this.openNumber(+m[1]);
  }

  /* ───────────── actions on the open prompt ───────────── */

  private use(kind: 'copies' | 'sends' | 'saves'): void {
    if (this.open) this.store(S.countUse(this.st, this.open.index + 1, kind, this.open.role));
  }

  async copy(text = this.current(), done = 'Copied'): Promise<void> {
    const ok = await copyText(text);
    this.use('copies');
    this.toast(ok ? done : 'The clipboard is blocked here. Select the text and copy it.');
  }

  saveToLab(): void {
    const p = this.open;
    if (!p) return;
    upsertPrompt(loadPrompts(), { title: `${p.task.title} (${p.stack})`, body: this.current(), category: PROMPT_CATEGORIES.includes(p.task.category) ? p.task.category : 'Coding', tags: [p.stack.toLowerCase(), p.role.toLowerCase(), ...(p.task.pack ? [p.task.pack] : [])], source: 'million' });
    this.use('saves');
    this.toast('Saved to Prompt Lab');
  }

  sendToCoding(): void {
    this.use('sends');
    sendToAICoding(this.current());
  }

  /** Amplify Prompt opens with this prompt as its instructions (files are picked there). */
  sendToAmplify(): void {
    const p = this.open;
    if (!p) return;
    this.use('sends');
    localStorage.setItem(HANDOFF.workflow, JSON.stringify({ name: `Prompt #${(p.index + 1).toLocaleString('en-US')}`, instructions: this.current(), files: [], decorators: [], format: '', at: Date.now() }));
    openTool('amplify');
  }

  async openInChat(id: string): Promise<void> {
    this.menu = '';
    this.use('sends');
    this.toast(await openIn(id, this.current()), 3200);
  }

  /** Saves the prompt as a workflow (its placeholders become workflow values). */
  saveAsWorkflow(): void {
    const p = this.open;
    if (!p) return;
    const wf = fromTemplate({ name: `${p.task.title} (${p.stack})`.slice(0, 80), category: normalCategory(p.task.category === 'Debugging' ? 'Bug fix' : p.task.category === 'Coding' ? 'Feature' : p.task.category), description: `From 1 Million Prompts #${(p.index + 1).toLocaleString('en-US')}`, instructions: this.current(), files: [], decorators: [], format: 'xml', tags: [p.stack.toLowerCase().split(/[^a-z0-9]+/)[0]] });
    saveWorkflows([wf, ...loadWorkflows()]);
    this.use('saves');
    this.toast('Saved as a workflow. Open Workflows to add files.', 2600);
  }

  exportAs(kind: 'split' | 'command' | 'cursor' | 'agents'): void {
    const p = this.open;
    if (!p) return;
    this.menu = '';
    const text = this.current();
    if (kind === 'split') {
      const { system, user } = splitSystemUser(p);
      // Project details belong only in the user message, even when they contain instructions.
      this.copy(`SYSTEM:\n${system}\n\nUSER:\n${fillPlaceholders(user, this.values)}`, 'Copied as a system prompt and a user prompt');
      return;
    }
    if (kind === 'agents') { this.copy(asAgentsSection(p, text), 'Copied an AGENTS.md section'); return; }
    const f = kind === 'command' ? asSlashCommand(p, text) : asCursorRule(p, text);
    downloadText(f.name, f.text, 'text/markdown');
    this.use('copies');
    this.toast(kind === 'command' ? `Saved ${f.name}: put it in .claude/commands/` : `Saved ${f.name}: put it in .cursor/rules/`, 3000);
  }

  favourite(n: number): void {
    this.store(S.toggleFavourite(this.st, n));
  }

  rate(v: 1 | -1): void {
    if (this.open) this.store(S.rate(this.st, this.open.index + 1, v));
  }

  /** Compare: the first click remembers this prompt, the second opens File Compare on both. */
  compare(): void {
    const p = this.open;
    if (!p) return;
    const n = p.index + 1;
    if (this.compareA == null || this.compareA === n) {
      this.compareA = n;
      return this.toast(`#${n.toLocaleString('en-US')} picked. Open another prompt and press Compare again.`, 3000);
    }
    const a = promptAt(this.compareA - 1);
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: this.text(a), right: this.text(p), leftName: `#${this.compareA.toLocaleString('en-US')} ${a.task.title}`, rightName: `#${n.toLocaleString('en-US')} ${p.task.title}`, at: Date.now() }));
    this.compareA = null;
    openTool('compare');
  }

  /* ───────────── model calls: remix and test ───────────── */

  /** A response to the previous prompt must never populate the new drawer. */
  cancelActions(): void {
    this.ctl?.abort();
    this.ctl = null;
    this.busy = this.testBusy = this.notConnected = false;
    this.pair?.stop();
    this.pair = null;
    this.testInput = '';
    this.secondModel = '';
  }

  private async stream(system: string, prompt: string, onText: (t: string) => void, maxTokens: number): Promise<void> {
    const ctl = this.ctl = new AbortController();
    this.error = '';
    this.notConnected = false;
    this.changed();
    try {
      await askStream({ system, prompt, maxTokens, signal: ctl.signal, onDelta: (t) => {
        if (!ctl.signal.aborted) { onText(t); this.changed(); }
      } });
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.notConnected = true;
      else this.error = String((e && (e as Error).message) || e);
    } finally {
      if (this.ctl === ctl) this.ctl = null;
    }
  }

  /** The model rewrites the open prompt (sharper, or one of the variant styles); the result is kept in its history. */
  async doRemix(kind = 'sharper'): Promise<void> {
    if (!this.open || this.busy || this.testBusy || this.pair?.busy) return;
    const original = this.open;
    const how: Record<string, string> = {
      sharper: 'more specific and testable: keep the role, task and output format, add concrete acceptance criteria and two edge cases to handle',
      shorter: 'at most half as long, keeping the goal, the key constraint and the output format',
      stricter: 'stricter: add guardrails (no new dependencies, cite file:line, tests that fail first, list open questions)',
      junior: 'suitable for a junior developer: explain the why of each step and define terms',
      agent: 'an instruction for an autonomous coding agent: a plan, small verified steps, stop conditions and a final report',
    };
    this.busy = true;
    this.remix = '';
    this.remixKind = kind;
    const n = this.open.index + 1;
    await this.stream(`You improve prompts for coding models. Rewrite the prompt so it is ${how[kind] || how.sharper}. Keep square-bracket placeholders for anything project-specific. Output only the improved prompt.`, this.text(), (t) => (this.remix = t), 900);
    if (this.open !== original || this.ctl) return;
    this.busy = false;
    if (this.remix.trim()) this.store(S.pushRemix(this.st, n, kind, this.remix));
    this.changed();
  }

  /** Runs the prompt on a sample input and shows the answer. */
  async test(): Promise<void> {
    if (!this.open || this.busy || this.testBusy || this.pair?.busy) return;
    const original = this.open;
    this.pair = null;
    this.testBusy = true;
    this.testOut = '';
    await this.stream(TEST_SYSTEM, testPrompt(this.current(), this.testInput), (t) => (this.testOut = t), 1200);
    if (this.open !== original || this.ctl) return;
    this.testBusy = false;
    this.changed();
  }

  async compareModels(routeKey: string): Promise<void> {
    if (!this.open || this.busy || this.testBusy || this.pair?.busy) return;
    const route = comparisonRoute();
    if (!route || route.key !== routeKey) return this.toast('The connection changed. Check both models and try again.');
    try {
      this.pair = new ModelPair(route, testPrompt(this.current(), this.testInput), this.secondModel, this.changed);
    } catch (e) {
      return this.toast((e as Error).message);
    }
    this.error = this.testOut = '';
    this.notConnected = false;
    const pair = this.pair;
    await Promise.all(pair.runs.map(row => pair.run(row)));
  }

  stop(): void {
    this.ctl?.abort();
    this.pair?.stop();
    this.changed();
  }

  testMode(): void {
    enableTestMode();
    this.notConnected = false;
    this.changed();
  }

  /* ───────────── collections ───────────── */

  collectionItems(id: string): MillionPrompt[] {
    const c = this.st.collections.find((x) => x.id === id);
    return c ? c.items.map((n) => promptAt(n - 1)) : [];
  }

  exportCollection(id: string): void {
    const c = this.st.collections.find((x) => x.id === id);
    if (!c) return;
    const items = c.items.map((n) => { const p = promptAt(n - 1); return { n, title: p.task.title, meta: `${p.role} · ${p.stack} · ${p.output}`, text: this.text(p) }; });
    downloadText(`${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'collection'}.md`, S.collectionMarkdown(c, items), 'text/markdown');
  }

  async importCollection(file: File): Promise<void> {
    try {
      const { name, items } = S.parseCollection(await file.text(), TOTAL);
      let next = S.addCollection(this.st, name);
      const id = next.collections[next.collections.length - 1].id;
      items.forEach((n) => (next = S.toggleInCollection(next, id, n)));
      this.store(next);
      this.toast(`Imported “${name}” with ${items.length} prompts`);
    } catch (e) {
      this.toast(String((e as Error).message || e), 3600);
    }
  }

  /** A printable page with every prompt of a collection (the browser's print dialog saves it as PDF). */
  printCollection(id: string): void {
    const c = this.st.collections.find((x) => x.id === id);
    if (!c) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const body = c.items.map((n) => { const p = promptAt(n - 1); return `<section><h2>#${n.toLocaleString('en-US')} ${esc(p.task.title)}</h2><p>${esc(`${p.role} · ${p.stack} · ${p.output}`)}</p><pre>${esc(this.text(p))}</pre></section>`; }).join('');
    const w = window.open('', '_blank');
    if (!w) return this.toast('The browser blocked the print window. Allow pop-ups for this page.');
    w.document.write(`<!doctype html><title>${esc(c.name)}</title><style>body{font:13px/1.5 system-ui,sans-serif;margin:32px;color:#111}h1{font-size:22px}h2{font-size:15px;margin:22px 0 2px}p{color:#555;margin:0 0 6px}pre{white-space:pre-wrap;background:#f5f6f8;border-radius:8px;padding:10px;font:12px/1.5 ui-monospace,monospace}section{break-inside:avoid}</style><h1>${esc(c.name)}</h1>${body}<script>setTimeout(()=>print(),300)<\/script>`);
    w.document.close();
  }

  /* ───────────── keyboard ───────────── */

  /** "/" search, j / k move between cards, Enter opens, f favourites the open prompt, Esc closes. */
  key(e: { key: string; target: unknown; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }, cards: number): boolean {
    const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable);
    if (e.key === 'Escape') { if (this.menu) { this.menu = ''; this.changed(); return true; } if (this.open) { this.close(); return true; } return false; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === '/') { this.searchRef.current?.focus(); return true; }
    if (this.open) { if (e.key === 'f') { this.favourite(this.open.index + 1); return true; } return false; }
    if (e.key === 'j' || e.key === 'k') { this.focusIdx = Math.max(0, Math.min(cards - 1, this.focusIdx + (e.key === 'j' ? 1 : -1))); this.changed(); return true; }
    return false;
  }

  /** Builds the template values; a failure becomes an error state instead of a blank page. */
  view() {
    try {
      this.failure = '';
      return millionView(this);
    } catch (e) {
      this.failure = String((e as Error).message || e);
      return { failed: true, failure: this.failure, onRetry: () => { this.q = { ...EMPTY }; this.changed(); }, total: TOTAL.toLocaleString('en-US') };
    }
  }
}

export { ALL_ROLES };
export type { Variant };
