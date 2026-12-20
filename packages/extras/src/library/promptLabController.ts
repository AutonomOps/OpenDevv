/**
 * extras/library/promptLabController.ts
 *
 * State behind "Extras - Prompt Lab.dc.html", three tabs:
 *   My Prompts         the library (search, categories, favourites, editor drawer, test run, import / export JSON)
 *   Expert Network     the Experts Chat specialists drawn as a network linked by the domains they share
 *   Framework Builder  RTF, CO-STAR, RISEN and five more frameworks: fill the fields (or let the model fill them
 *                      from a one-line goal), add reasoning rules, preview, test, save to My Prompts
 */
import { askJSON, connectionLabel, enableTestMode, NotConnectedError } from '../ai';
import { askStream } from '../stream';
import { EXPERTS } from '../studio/create';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { copyText, downloadText, sendToAICoding, syncUrlTab } from '../state';
import { ADDONS, FRAMEWORKS, compose } from './frameworks';
import { PROMPT_CATEGORIES, exportPrompts, importPrompts, loadPrompts, removePrompt, savePrompts, upsertPrompt, type SavedPrompt } from './prompts';
import { LabPlus, labPlusView } from './labPlusState';
import { withVersion } from './labPlus';

export type LabTab = 'my-prompts' | 'expert-network' | 'framework-builder';
interface Draft { id?: string; title: string; body: string; category: string; tags: string }

const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };

export class PromptLabController {
  tab: LabTab;
  prompts: SavedPrompt[] = loadPrompts();
  search = '';
  cat: string | null = null;
  favOnly = false;
  draft: Draft | null = null;
  fw = FRAMEWORKS[0].id;
  fwValues: Record<string, Record<string, string>> = {};
  addons: string[] = ['ask'];
  goal = '';
  expert = EXPERTS[0].id;
  hoverExpert: string | null = null;
  testOut = '';
  testFor: 'draft' | 'framework' | null = null;
  busy = false;
  error = '';
  notConnected = false;
  flash = '';
  /** The last deleted prompt and its position, for Undo while the toast shows. */
  private undoDelete: { p: SavedPrompt; index: number } | null = null;
  readonly importRef: { current: HTMLInputElement | null };
  private ctl: AbortController | null = null;

  /** Round-16 features: tests, versions, experts, builder extras (labPlusState.ts). */
  readonly plus: LabPlus;

  constructor(private changed: () => void, React: any, initialTab?: string) {
    this.tab = (['my-prompts', 'expert-network', 'framework-builder'] as LabTab[]).includes(initialTab as LabTab) ? (initialTab as LabTab) : 'my-prompts';
    this.importRef = React.createRef();
    this.plus = new LabPlus(this, React);
  }

  /** A short message (LabPlus uses it). */
  say(t: string): void {
    this.toast(t, 2600);
  }

  /** Re-render (LabPlus uses it). */
  refresh(): void {
    this.changed();
  }

  /** Keyboard: "/" search, "n" new prompt, "e" edits the first card (My Prompts). Returns true when handled. */
  key(e: { key: string; target: unknown; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): boolean {
    const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return false;
    if (e.metaKey || e.ctrlKey || e.altKey || this.tab !== 'my-prompts') return false;
    if (e.key === 'Escape' && this.draft) { this.draft = null; this.changed(); return true; }
    if (this.draft) return false;
    if (e.key === '/') { const el = document.querySelector('input[aria-label="Search prompts"]') as HTMLInputElement | null; if (el) el.focus(); return true; }
    if (e.key === 'n') { this.draft = { title: '', body: '', category: this.cat || 'Coding', tags: '' }; this.changed(); return true; }
    if (e.key === 'e' && this.prompts[0]) { const p = this.prompts[0]; this.draft = { id: p.id, title: p.title, body: p.body, category: p.category, tags: p.tags.join(', ') }; this.changed(); return true; }
    return false;
  }

  private toast(t: string, ms = 1800) {
    this.flash = t;
    this.changed();
    setTimeout(() => { if (this.flash === t) { this.flash = ''; this.undoDelete = null; this.changed(); } }, ms);
  }

  private bump(id: string) {
    this.prompts = this.prompts.map((p) => (p.id === id ? { ...p, uses: p.uses + 1 } : p));
    savePrompts(this.prompts);
  }

  private fail(e: unknown) {
    if (e instanceof NotConnectedError || (e && (e as any).notConnected)) this.notConnected = true;
    else if (!this.ctl?.signal.aborted) this.error = String((e && (e as Error).message) || e);
  }

  /** Streams a test answer for a prompt body into the drawer or the builder preview. */
  async test(body: string, target: 'draft' | 'framework') {
    if (!body.trim() || this.busy) return;
    this.busy = true;
    this.testFor = target;
    this.testOut = '';
    this.error = '';
    this.notConnected = false;
    this.ctl = new AbortController();
    this.changed();
    try {
      await askStream({ system: 'You are a capable assistant. Follow the user prompt exactly. Where it contains square-bracket placeholders, make reasonable example assumptions and say which.', prompt: body, maxTokens: 1500, signal: this.ctl.signal, onDelta: (t) => { this.testOut = t; this.changed(); } });
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.ctl = null;
      this.changed();
    }
  }

  /** Fills the current framework's fields from the one-line goal (one JSON call). */
  async aiFill() {
    const fw = FRAMEWORKS.find((x) => x.id === this.fw)!;
    if (!this.goal.trim() || this.busy) return;
    this.busy = true;
    this.testFor = null;
    this.error = '';
    this.notConnected = false;
    this.changed();
    try {
      const shape = '{' + fw.fields.map((x) => `"${x.key}": "${x.hint}"`).join(', ') + '}';
      const r = await askJSON<Record<string, string>>({ system: `You fill in the ${fw.name} prompt framework (${fw.expansion}) for the user's goal. Be specific and concrete; one to three sentences per field.`, prompt: `Goal: ${this.goal}`, shape, maxTokens: 900 });
      this.fwValues = { ...this.fwValues, [fw.id]: Object.fromEntries(fw.fields.map((x) => [x.key, String((r.data || {})[x.key] || '')])) };
      this.toast(`Filled ${fw.name} from your goal`);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  private networkView() {
    // The experts sit on a ring around "You". The focused expert (hovered, else selected) fans its domains out on an
    // outer ring next to it; showing every domain at once (40+) would bury the experts.
    const all = new Set<string>();
    const byExpert = EXPERTS.map((x) => {
      const ds = x.blurb.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
      ds.forEach((d) => all.add(d));
      return { x, ds };
    });
    // Offset by π/12 so no expert sits exactly on the horizontal axis, where side neighbours would stack vertically.
    const angle = (i: number) => (i / byExpert.length) * Math.PI * 2 - Math.PI / 2 + Math.PI / 12;
    const at = (a: number, rx: number, ry: number) => ({ left: 50 + rx * Math.cos(a), top: 50 + ry * Math.sin(a) });
    const focus = this.hoverExpert || this.expert;
    const fi = Math.max(0, byExpert.findIndex((b) => b.x.id === focus));
    const fds = byExpert[fi].ds;
    // Experts at the top and bottom fan their domains sideways (lots of room); side experts fan them vertically,
    // where a narrower spread keeps the outer chips clear of the neighbouring experts.
    const spread = Math.abs(Math.sin(angle(fi))) > 0.7 ? 0.3 : 0.22;
    const domainPos = fds.map((d, j) => ({ d, ...at(angle(fi) + (j - (fds.length - 1) / 2) * spread, 50, 50) }));
    // rx 38% / ry 37% of the node area keeps every name label clear of its neighbours' tiles (labels sit under tiles,
    // so side neighbours need about 86px of vertical separation; the area is 620px tall minus insets).
    const expertPos = byExpert.map((_, i) => at(angle(i), 38, 37));
    const edges = [
      ...expertPos.map((p, i) => ({ key: 'you>' + byExpert[i].x.id, x1: 50, y1: 50, x2: p.left, y2: p.top, hot: false })),
      ...domainPos.map((p) => ({ key: focus + '>' + p.d, x1: expertPos[fi].left, y1: expertPos[fi].top, x2: p.left, y2: p.top, hot: true })),
    ];
    const sel = EXPERTS.find((x) => x.id === this.expert)!;
    return {
      netEdges: edges,
      // robotColor (netExperts, selExpert): the colour of an expert's flat stand-in (BOT_GLYPH in the page) where its robot cannot be drawn.
      netExperts: byExpert.map(({ x }, i) => {
        const on = x.id === this.expert;
        return { key: x.id, label: x.label, robot: x.robot, robotColor: objectColor(x.robot), left: expertPos[i].left + '%', top: expertPos[i].top + '%', on, ring: on ? '0 0 0 3px var(--e-accent), 0 16px 30px -14px rgba(23,69,224,.7)' : x.id === focus ? '0 0 0 2px #8FB2FF' : 'var(--e-node-shadow)', onClick: () => { this.expert = x.id; this.changed(); }, onEnter: () => { this.hoverExpert = x.id; this.changed(); }, onLeave: () => { this.hoverExpert = null; this.changed(); } };
      }),
      netDomains: domainPos.map((p) => ({ key: p.d, label: p.d, left: p.left + '%', top: p.top + '%', bg: 'var(--e-accent)', fg: '#fff', border: 'var(--e-accent)' })),
      netStats: `${EXPERTS.length} experts · ${all.size} domains · hover an expert to see what they cover`,
      selExpert: { label: sel.label, blurb: sel.blurb, robot: sel.robot, robotColor: objectColor(sel.robot), chatUrl: `Extras - Experts Chat.dc.html?expert=${encodeURIComponent(sel.id)}`, starters: sel.starters.map((s, i) => ({ key: i, text: s, onSave: () => { this.prompts = upsertPrompt(this.prompts, { title: s, body: `${sel.system}\n\n${s}`, category: 'Product', tags: [sel.label.toLowerCase()], source: 'lab' }); this.toast('Saved to My Prompts'); } })) },
    };
  }

  view() {
    const q = this.search.trim().toLowerCase();
    const x = this.plus;
    const list = this.prompts.filter((p) => !x.folder || (p.folder || '') === x.folder).filter((p) => (!this.cat || p.category === this.cat) && (!this.favOnly || p.favorite) && (!q || `${p.title} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q)));
    if (x.sort === 'uses') list.sort((a, b) => b.uses - a.uses || b.updatedAt - a.updatedAt);
    else if (x.sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title));
    else list.sort((a, b) => b.updatedAt - a.updatedAt);
    const fw = FRAMEWORKS.find((x) => x.id === this.fw)!;
    const values = this.fwValues[fw.id] || {};
    const composed = compose(fw, values, this.addons);
    const d = this.draft;
    const conn = connectionLabel();
    const tab = (id: LabTab, label: string) => ({ key: id, label, on: this.tab === id, bg: this.tab === id ? 'var(--e-card)' : 'transparent', fg: this.tab === id ? 'var(--e-text)' : 'var(--e-text-3)', shadow: this.tab === id ? 'var(--shadow-card)' : 'none', onClick: () => { this.tab = id; syncUrlTab(id); this.changed(); } });
    return {
      tabs: [tab('my-prompts', 'My Prompts'), tab('expert-network', 'Expert Network'), tab('framework-builder', 'Framework Builder')],
      isPrompts: this.tab === 'my-prompts',
      isNetwork: this.tab === 'expert-network',
      isBuilder: this.tab === 'framework-builder',
      // My Prompts
      search: this.search,
      onSearch: (e: any) => { this.search = e.target.value; this.changed(); },
      cats: [null, ...PROMPT_CATEGORIES].map((c) => { const on = this.cat === c; return { key: c || 'all', label: c || 'All', count: c ? this.prompts.filter((p) => p.category === c).length : this.prompts.length, bg: on ? 'var(--e-text)' : 'transparent', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', onClick: () => { this.cat = c; this.changed(); } }; }),
      favOnly: this.favOnly,
      favBg: this.favOnly ? 'var(--e-amber-soft)' : 'var(--e-card)',
      onFavOnly: () => { this.favOnly = !this.favOnly; this.changed(); },
      libStats: `${this.prompts.length} prompts · ${this.prompts.filter((p) => p.favorite).length} favourites · ${this.prompts.reduce((n, p) => n + p.uses, 0)} uses`,
      cards: list.map((p, i) => ({
        key: p.id, title: p.title, full: p.body, body: p.body.length > 220 ? p.body.slice(0, 218) + '…' : p.body, category: p.category, tags: p.tags.slice(0, 3).map((t) => ({ key: t, label: t })),
        selecting: x.selecting, picked: x.picked.has(p.id), onPick: (e: any) => { e && e.stopPropagation && e.stopPropagation(); if (x.picked.has(p.id)) x.picked.delete(p.id); else x.picked.add(p.id); this.changed(); },
        hasTests: !!(p.tests && p.tests.length), testsBadge: p.tests && p.tests.length ? `${p.tests.length} tests` : '', folder: p.folder || '', hasFolder: !!p.folder,
        star: p.favorite ? '★' : '☆', starFg: p.favorite ? 'var(--e-amber)' : 'var(--e-text-4)', meta: `${p.uses} uses · ${ago(p.updatedAt)}`, delay: Math.min(i, 12) * 25 + 'ms',
        onOpen: () => { this.draft = { id: p.id, title: p.title, body: p.body, category: p.category, tags: p.tags.join(', ') }; this.testOut = ''; this.changed(); },
        onStar: (e: any) => { e && e.stopPropagation && e.stopPropagation(); this.prompts = upsertPrompt(this.prompts, { ...p, favorite: !p.favorite }); this.changed(); },
        onCopy: async (e: any) => { e && e.stopPropagation && e.stopPropagation(); this.bump(p.id); this.toast((await copyText(p.body)) ? 'Copied' : 'Clipboard blocked'); },
      })),
      hasCards: list.length > 0,
      noCards: list.length === 0,
      onNew: () => { this.draft = { title: '', body: '', category: this.cat || 'Coding', tags: '' }; this.testOut = ''; this.changed(); },
      importRef: this.importRef,
      onImportClick: () => this.importRef.current && this.importRef.current.click(),
      onImportFile: async (e: any) => { const f = e.target.files && e.target.files[0]; if (!f) return; try { const r = importPrompts(this.prompts, await f.text()); this.prompts = r.list; this.toast(`Imported ${r.added} prompts`); } catch { this.toast('That file is not a prompt export'); } e.target.value = ''; this.changed(); },
      onExport: () => downloadText(`opendevv-prompts-${new Date().toISOString().slice(0, 10)}.json`, exportPrompts(this.prompts), 'application/json'),
      // drawer
      hasDraft: !!d,
      draftTitle: d ? d.title : '', draftBody: d ? d.body : '', draftCat: d ? d.category : '', draftTags: d ? d.tags : '',
      draftIsNew: !!d && !d.id, draftExists: !!d && !!d.id,
      draftCats: PROMPT_CATEGORIES.map((c) => ({ key: c, label: c })),
      onDraftTitle: (e: any) => { if (this.draft) this.draft.title = e.target.value; this.changed(); },
      onDraftBody: (e: any) => { if (this.draft) this.draft.body = e.target.value; this.changed(); },
      onDraftCat: (e: any) => { if (this.draft) this.draft.category = e.target.value; this.changed(); },
      onDraftTags: (e: any) => { if (this.draft) this.draft.tags = e.target.value; this.changed(); },
      onDraftSave: () => { if (!d || !d.title.trim() || !d.body.trim()) return this.toast('Add a title and a prompt first'); const before = d.id ? this.prompts.find((x) => x.id === d.id) : undefined; this.prompts = upsertPrompt(this.prompts, { id: d.id, title: d.title.trim(), body: d.body, category: d.category, tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean) }); if (before) { this.prompts = this.prompts.map((x) => (x.id === before.id ? withVersion(before, x) : x)); savePrompts(this.prompts); } this.draft = null; this.toast(before && before.body !== d.body ? 'Saved (the previous text is kept as a version)' : 'Saved'); },
      onDraftDelete: () => {
        if (!d || !d.id) return;
        const index = this.prompts.findIndex((x) => x.id === d.id);
        if (index >= 0) this.undoDelete = { p: this.prompts[index], index };
        this.prompts = removePrompt(this.prompts, d.id);
        this.draft = null;
        this.toast(`Deleted “${d.title || 'prompt'}”`, 6000);
      },
      onDraftDuplicate: () => { if (d) { this.prompts = upsertPrompt(this.prompts, { title: d.title + ' (copy)', body: d.body, category: d.category, tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean) }); this.toast('Duplicated'); } },
      onDraftClose: () => { this.ctl?.abort(); this.draft = null; this.changed(); },
      onDraftTest: () => { if (d) { if (d.id) this.bump(d.id); this.test(d.body, 'draft'); } },
      onDraftSend: () => d && sendToAICoding(d.body),
      draftTesting: this.testFor === 'draft',
      // network
      ...this.networkView(),
      ...labPlusView(this, this.plus),
      // builder
      // The band robot's flat stand-in where the page cannot draw it (Mascot's children): Prompt Lab's icon in its robot's colour.
      heroIcon: featureById('promptlab')?.icon || '',
      robotColor: objectColor('bot-prompt-enhancer'),
      fwCards: FRAMEWORKS.map((x) => { const on = x.id === fw.id; return { key: x.id, name: x.name, expansion: x.expansion, bestFor: x.bestFor, on, bg: on ? '#FFFFFF' : 'rgba(255,255,255,.09)', fg: on ? '#0A1224' : '#FFFFFF', border: on ? '#FFFFFF' : 'rgba(255,255,255,.2)', subFg: on ? '#455064' : 'rgba(255,255,255,.72)', shadow: on ? '0 16px 30px -16px rgba(0,0,0,.55)' : 'none', onClick: () => { this.fw = x.id; this.testOut = ''; this.changed(); } }; }),
      activeKey: fw.id,
      fwName: fw.name, fwExpansion: fw.expansion, fwBestFor: fw.bestFor,
      fwFields: fw.fields.map((x, i) => ({ key: x.key, letter: x.label.charAt(0), num: String(i + 1).padStart(2, '0'), label: x.label, hint: x.hint, placeholder: x.placeholder, value: values[x.key] || '', rows: x.long ? 4 : 2, filled: !!(values[x.key] || '').trim(), dot: (values[x.key] || '').trim() ? 'var(--e-green)' : 'var(--e-line-2)', onInput: (e: any) => { this.fwValues = { ...this.fwValues, [fw.id]: { ...values, [x.key]: e.target.value } }; this.changed(); } })),
      fwFilled: `${fw.fields.filter((x) => (values[x.key] || '').trim()).length}/${fw.fields.length} filled`,
      addonChips: ADDONS.map((a) => { const on = this.addons.includes(a.id); return { key: a.id, label: a.label, bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)', onClick: () => { this.addons = on ? this.addons.filter((x) => x !== a.id) : [...this.addons, a.id]; this.changed(); } }; }),
      goal: this.goal,
      onGoal: (e: any) => { this.goal = e.target.value; this.changed(); },
      onAiFill: () => this.aiFill(),
      composed: composed || 'Fill in the fields; the prompt builds itself here.',
      hasComposed: !!composed,
      onFwCopy: async () => this.toast((await copyText(composed)) ? 'Copied' : 'Clipboard blocked'),
      onFwSave: () => { if (!composed) return; this.prompts = upsertPrompt(this.prompts, { title: `${fw.name}: ${(values[fw.fields[1] ? fw.fields[1].key : fw.fields[0].key] || this.goal || 'untitled').slice(0, 60)}`, body: composed, category: 'Coding', tags: [fw.name.toLowerCase()], source: 'framework' }); this.toast('Saved to My Prompts'); },
      onFwTest: () => this.test(composed, 'framework'),
      onFwSend: () => composed && sendToAICoding(composed),
      onFwClear: () => { this.fwValues = { ...this.fwValues, [fw.id]: {} }; this.testOut = ''; this.changed(); },
      fwTesting: this.testFor === 'framework',
      // shared
      testOut: this.testOut,
      hasTestOut: !!this.testOut,
      busy: this.busy, idle: !this.busy,
      onStop: () => this.ctl?.abort(),
      error: this.error, hasError: !!this.error,
      notConnected: this.notConnected,
      onTestMode: () => { enableTestMode(); this.notConnected = false; this.changed(); },
      connLabel: conn || 'No model connected',
      connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
      flash: this.flash, hasFlash: !!this.flash,
      canUndo: !!this.undoDelete && !!this.flash,
      onUndo: () => {
        const u = this.undoDelete;
        if (!u) return;
        const next = this.prompts.slice();
        next.splice(Math.min(u.index, next.length), 0, u.p);
        this.prompts = next;
        savePrompts(next);
        this.undoDelete = null;
        this.toast('Restored');
      },
    };
  }
}
