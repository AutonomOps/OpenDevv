/**
 * extras/library/labPlusState.ts
 *
 * LabPlus: Prompt Lab state for the round-16 features (helpers in labPlus.ts) and labPlusView(), the extra template
 * values merged into PromptLabController.view(). Acts on the prompt open in the drawer (draft.id).
 */
import { estimateTokens } from '../tokens';
import { askStream } from '../stream';
import { OPEN_IN, openIn, openInMenu } from '../studio/openIn';
import { loadState as loadMillion } from './millionStore';
import { promptAt, promptText } from './million';
import { FRAMEWORKS, compose } from './frameworks';
import { PROMPT_CATEGORIES, fillPlaceholders, placeholders, upsertPrompt, type SavedPrompt } from './prompts';
import * as L from './labPlus';
import type { PromptLabController } from './promptLabController';

type Ev = { target: { value: string } };
const seg = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const chip = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)' });

export class LabPlus {
  sort: 'recent' | 'uses' | 'name' = 'recent';
  folder: string | null = null;
  selecting = false;
  picked = new Set<string>();
  values: Record<string, string> = {};
  newInput = '';
  newExpect = '';
  running = false;
  progress = '';
  abModel = '';
  abInput = '';
  ab: { a: string; b: string; am: string; bm: string; busy: boolean } | null = null;
  improve = '';
  improveBusy = false;
  expertQuery = '';
  expertDomain: string | null = null;
  zoom = 1;
  custom: { label: string; blurb: string; system: string; domain: string } | null = null;
  editSystem: string | null = null;
  fwB = '';
  incoming = L.readShare(typeof location !== 'undefined' ? location.hash : '');
  menu: '' | 'export' | 'openin' = '';
  team = '';
  author = '';
  readonly mdRef: { current: HTMLInputElement | null };
  private abort: AbortController | null = null;

  constructor(private c: PromptLabController, React: { createRef: () => { current: any } }) {
    this.mdRef = React.createRef();
    // Older prompts get the new fields (nothing is dropped).
    const m = L.migratePrompts(c.prompts);
    if (m.changed) { c.prompts = m.list; L.saveGuarded(m.list); }
  }

  saved(): SavedPrompt | undefined {
    const d = this.c.draft;
    return d && d.id ? this.c.prompts.find((p) => p.id === d.id) : undefined;
  }

  /** Writes one prompt's fields and saves (trimming history when storage is full). */
  update(id: string, patch: Partial<SavedPrompt>): void {
    this.c.prompts = this.c.prompts.map((p) => (p.id === id ? { ...p, ...patch } : p));
    const r = L.saveGuarded(this.c.prompts);
    if (r !== 'saved') this.c.say(r === 'trimmed' ? 'Storage is nearly full: older runs and versions were trimmed.' : 'Storage is full. Export your prompts and delete some.');
    this.c.refresh();
  }

  /* ───────────── tests ───────────── */

  addTest(): void {
    const p = this.saved();
    if (!p || !this.newExpect.trim()) return;
    this.update(p.id, { tests: [...(p.tests || []), { id: L.uid(), input: this.newInput.trim(), expect: this.newExpect.trim() }] });
    this.newInput = '';
    this.newExpect = '';
  }

  /** Runs every test case on the connected model; the judge scores each answer (4 or 5 of 5 passes). */
  async runTests(): Promise<void> {
    const p = this.saved();
    if (!p || !(p.tests || []).length || this.running) return;
    this.running = true;
    this.abort = new AbortController();
    const body = fillPlaceholders(p.body, this.values);
    const runs = [...(p.runs || [])];
    try {
      for (const [i, t] of (p.tests || []).entries()) {
        this.progress = `Running test ${i + 1} of ${(p.tests || []).length}…`;
        this.c.refresh();
        const out = await L.runOnce(body, t.input, p.route || '', this.abort.signal);
        const j = await L.judge(body, t.input, out.text, t.expect, this.abort.signal);
        runs.unshift({ at: Date.now(), model: out.model, input: t.input, output: out.text, score: j.score, pass: j.pass, version: p.updatedAt });
      }
      this.update(p.id, { runs: runs.slice(0, 20) });
      this.progress = '';
    } catch (e) {
      this.progress = e instanceof L.NotConnectedError ? 'Connect a model (or test mode) to run tests.' : 'Stopped: ' + String((e as Error).message || e);
    } finally {
      this.running = false;
      this.abort = null;
      this.c.refresh();
    }
  }

  /** The same input on the connected model and a second model, side by side. */
  async runAB(): Promise<void> {
    const p = this.saved();
    const body = fillPlaceholders(p ? p.body : (this.c.draft || { body: '' }).body, this.values);
    if (!body.trim()) return;
    this.ab = { a: '', b: '', am: '', bm: '', busy: true };
    this.c.refresh();
    const run = async (model: string, side: 'a' | 'b') => {
      try { const r = await L.runOnce(body, this.abInput, model); if (this.ab) { this.ab[side] = r.text; this.ab[side === 'a' ? 'am' : 'bm'] = `${r.model} · ${(r.ms / 1000).toFixed(1)}s${r.cost != null ? ` · $${r.cost.toFixed(4)}` : ''}`; } }
      catch (e) { if (this.ab) this.ab[side] = 'Error: ' + String((e as Error).message || e); }
      this.c.refresh();
    };
    await Promise.all([run('', 'a'), run(this.abModel, 'b')]);
    if (this.ab) this.ab.busy = false;
    this.c.refresh();
  }

  /** Suggestions from the failed tests' answers (streamed). */
  async suggest(): Promise<void> {
    const p = this.saved();
    const failed = (p && p.runs ? p.runs : []).filter((r) => r.pass === false).slice(0, 5);
    if (!p || !failed.length || this.improveBusy) return;
    this.improveBusy = true;
    this.improve = '';
    try {
      await askStream({ system: 'You improve prompts. Given a prompt and answers that failed their tests, propose 3 to 5 concrete edits to the prompt (quote the new wording). End with the full improved prompt in one fenced block.', prompt: `PROMPT:\n${p.body}\n\nFAILED CASES:\n${failed.map((r, i) => `${i + 1}. input: ${r.input}\nanswer: ${r.output.slice(0, 800)}`).join('\n\n')}\n\nEXPECTED:\n${(p.tests || []).map((t) => t.expect).join('\n')}`, maxTokens: 1500, onDelta: (t) => { this.improve = t; this.c.refresh(); } });
    } catch (e) {
      this.improve = e instanceof L.NotConnectedError ? 'Connect a model to get suggestions.' : 'Error: ' + String((e as Error).message || e);
    } finally {
      this.improveBusy = false;
      this.c.refresh();
    }
  }

  stop(): void {
    this.abort?.abort();
  }

  /* ───────────── library ───────────── */

  /** Imports Markdown prompt files (front matter optional). */
  async importMarkdown(files: FileList): Promise<void> {
    let n = 0;
    for (const file of Array.from(files)) {
      const m = L.fromMarkdown(file.name, await file.text());
      if (!m.body) continue;
      this.c.prompts = upsertPrompt(this.c.prompts, { title: m.title, body: m.body, category: PROMPT_CATEGORIES.includes(m.category) ? m.category : 'Coding', tags: m.tags, source: 'import' });
      if (m.author) this.c.prompts = this.c.prompts.map((p, i) => (i === 0 ? { ...p, author: m.author } : p));
      n++;
    }
    L.saveGuarded(this.c.prompts);
    this.c.say(n ? `Imported ${n} Markdown prompt${n === 1 ? '' : 's'}` : 'No prompts found in those files.');
  }

  /** Favourites and collections from 1 Million Prompts become My Prompts. */
  importFromMillion(): void {
    const st = loadMillion();
    const nums = [...new Set([...st.favourites, ...st.collections.flatMap((c) => c.items)])];
    if (!nums.length) return this.c.say('Star prompts or make a collection in 1 Million Prompts first.');
    let added = 0;
    for (const n of nums.slice(0, 200)) {
      const p = promptAt(n - 1);
      const title = `${p.task.title} (${p.stack})`;
      if (this.c.prompts.some((x) => x.title === title)) continue;
      this.c.prompts = upsertPrompt(this.c.prompts, { title, body: promptText(p), category: PROMPT_CATEGORIES.includes(p.task.category) ? p.task.category : 'Coding', tags: [p.stack.toLowerCase()], source: 'million' });
      added++;
    }
    L.saveGuarded(this.c.prompts);
    this.c.say(added ? `Imported ${added} prompts from 1 Million Prompts` : 'Those prompts are already in My Prompts.');
  }

  acceptShare(): void {
    const s = this.incoming;
    if (!s) return;
    this.c.prompts = upsertPrompt(this.c.prompts, { title: s.title, body: s.body, category: PROMPT_CATEGORIES.includes(s.category) ? s.category : 'Coding', tags: s.tags, source: 'import' });
    if (s.author) this.c.prompts = this.c.prompts.map((p, i) => (i === 0 ? { ...p, author: s.author } : p));
    L.saveGuarded(this.c.prompts);
    this.incoming = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandboxed */ }
    this.c.say('Added the shared prompt');
  }

  selection(): SavedPrompt[] {
    return this.selecting && this.picked.size ? this.c.prompts.filter((p) => this.picked.has(p.id)) : this.c.prompts;
  }
}

/** Template values for LabPlus (merged into the controller's view). */
export function labPlusView(c: PromptLabController, x: LabPlus) {
  const refresh = () => c.refresh();
  const p = x.saved();
  const d = c.draft;
  const body = d ? d.body : '';
  const vars = placeholders(body);
  const lint = d ? L.lintPrompt(body) : [];
  const tokens = estimateTokens(fillPlaceholders(body, x.values));
  const runs = p ? p.runs || [] : [];
  const tests = p ? p.tests || [] : [];
  const lastByTest = tests.map((t) => runs.find((r) => r.input === t.input));
  const passed = lastByTest.filter((r) => r && r.pass).length;
  const trend = p ? L.qualityTrend(p) : [];
  const experts = L.allExperts();
  const eq = x.expertQuery.trim().toLowerCase();
  const domains = [...new Set(experts.map((e) => e.domain))];
  const shownExperts = experts.filter((e) => (!x.expertDomain || e.domain === x.expertDomain) && (!eq || `${e.label} ${e.blurb}`.toLowerCase().includes(eq)));
  const fwA = FRAMEWORKS.find((f) => f.id === c.fw) || FRAMEWORKS[0];
  const fwB = FRAMEWORKS.find((f) => f.id === x.fwB);
  const valsA = c.fwValues[fwA.id] || {};
  const missing = fwA.fields.filter((f) => !(valsA[f.key] || '').trim()).map((f) => f.label);
  const folders = [...new Set(c.prompts.map((q) => q.folder || '').filter(Boolean))];
  return {
    /* library tools */
    sorts: (['recent', 'uses', 'name'] as const).map((s) => ({ key: s, label: s === 'recent' ? 'Recent' : s === 'uses' ? 'Most used' : 'A–Z', pressed: x.sort === s, ...seg(x.sort === s), onClick: () => { x.sort = s; refresh(); } })),
    folders: [{ id: null as string | null, label: 'All folders' }, ...folders.map((f) => ({ id: f as string | null, label: f }))].map((f) => ({ key: f.id || 'all', label: f.label, pressed: x.folder === f.id, ...chip(x.folder === f.id), onClick: () => { x.folder = f.id; refresh(); } })),
    hasFolders: folders.length > 0,
    selecting: x.selecting,
    onSelectMode: () => { x.selecting = !x.selecting; x.picked.clear(); refresh(); },
    pickedLine: `${x.picked.size} selected`,
    labMenuExport: x.menu === 'export',
    onLabExportMenu: () => { x.menu = x.menu === 'export' ? '' : 'export'; refresh(); },
    onExportZip: () => { x.menu = ''; L.exportZip(x.selection()); },
    onExportJsonSel: () => { x.menu = ''; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'opendevv.prompts', version: 2, exportedAt: new Date().toISOString(), prompts: x.selection() }, null, 2)], { type: 'application/json' })); a.download = 'prompt-lab.json'; a.click(); },
    team: x.team, onTeam: (e: Ev) => { x.team = e.target.value; refresh(); },
    author: x.author, onAuthor: (e: Ev) => { x.author = e.target.value; refresh(); },
    onExportBundle: () => { x.menu = ''; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([L.teamBundle(x.selection(), x.team, x.author)], { type: 'application/json' })); a.download = `${(x.team || 'team').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-prompts.json`; a.click(); },
    mdRef: x.mdRef,
    onImportMdClick: () => x.mdRef.current?.click(),
    onImportMd: async (e: { target: { files: FileList | null; value: string } }) => { if (e.target.files && e.target.files.length) await x.importMarkdown(e.target.files); e.target.value = ''; },
    onImportMillion: () => x.importFromMillion(),
    hasIncoming: !!x.incoming, incomingTitle: x.incoming ? x.incoming.title : '', onAcceptShare: () => x.acceptShare(), onDismissShare: () => { x.incoming = null; refresh(); },
    /* drawer extras */
    hasSaved: !!p,
    vars: vars.map((k) => ({ key: k, label: k, value: x.values[k] || '', onInput: (e: Ev) => { x.values = { ...x.values, [k]: e.target.value }; refresh(); } })),
    hasVars: vars.length > 0,
    lint: lint.map((i) => ({ key: i.id, text: i.text })), hasLint: lint.length > 0, lintOk: !!d && lint.length === 0,
    tokenLine: `~${tokens.toLocaleString('en-US')} tokens`,
    costs: L.costTable(tokens).map((r) => ({ key: r.model, label: r.label, cost: r.cost })),
    notes: p ? p.notes || '' : '', onNotes: (e: Ev) => p && x.update(p.id, { notes: e.target.value }),
    pAuthor: p ? p.author || '' : '', onPAuthor: (e: Ev) => p && x.update(p.id, { author: e.target.value }),
    route: p ? p.route || '' : '', onRoute: (e: Ev) => p && x.update(p.id, { route: e.target.value }),
    format: p ? p.format || '' : '', onFormat: (e: Ev) => p && x.update(p.id, { format: e.target.value }),
    example: p ? p.example || '' : '', onExample: (e: Ev) => p && x.update(p.id, { example: e.target.value }),
    pFolder: p ? p.folder || '' : '', onPFolder: (e: Ev) => p && x.update(p.id, { folder: e.target.value }),
    versions: p ? (p.versions || []).map((v, i) => ({ key: String(v.at) + i, when: new Date(v.at).toLocaleString(), first: v.body.split('\n')[0].slice(0, 80), best: p.best === v.at, bestLabel: p.best === v.at ? '★ Best' : 'Mark best', onBest: () => x.update(p.id, { best: p.best === v.at ? 0 : v.at }), onDiff: () => L.compareVersions(p, v.body, v.at), onRestore: () => { x.update(p.id, { body: v.body, updatedAt: Date.now(), versions: [{ at: p.updatedAt, body: p.body, note: 'before restore' }, ...(p.versions || [])].slice(0, 20) }); if (c.draft) c.draft = { ...c.draft, body: v.body }; refresh(); } })) : [],
    hasVersions: !!p && (p.versions || []).length > 0,
    currentBest: !!p && !p.best,
    tests: tests.map((t, i) => { const r = lastByTest[i]; return { key: t.id, input: t.input || '(no input)', expect: t.expect, verdict: r ? (r.pass ? `Pass ${r.score}/5` : `Fail ${r.score}/5`) : 'Not run', fg: r ? (r.pass ? 'var(--e-green-ink)' : 'var(--e-red-ink)') : 'var(--e-text-3)', onRemove: () => p && x.update(p.id, { tests: tests.filter((y) => y.id !== t.id) }) }; }),
    hasTests: tests.length > 0,
    testsLine: tests.length ? `${passed} of ${tests.length} passed in the last run` : 'Add a test case: an input and the traits a good answer has.',
    newInput: x.newInput, onNewInput: (e: Ev) => { x.newInput = e.target.value; refresh(); },
    newExpect: x.newExpect, onNewExpect: (e: Ev) => { x.newExpect = e.target.value; refresh(); },
    onAddTest: () => x.addTest(),
    onRunTests: () => x.runTests(), running: x.running, progress: x.progress, hasProgress: !!x.progress, onStopTests: () => x.stop(),
    runs: runs.slice(0, 10).map((r, i) => ({ key: String(r.at) + i, when: new Date(r.at).toLocaleString(), model: r.model, verdict: r.pass == null ? '' : r.pass ? `pass ${r.score}/5` : `fail ${r.score}/5`, fg: r.pass ? 'var(--e-green-ink)' : 'var(--e-red-ink)', out: r.output.slice(0, 600) })),
    hasRuns: runs.length > 0,
    trend: trend.map((t) => ({ key: String(t.version), label: new Date(t.version).toLocaleDateString(), avg: String(t.avg), h: Math.max(4, Math.round((t.avg / 5) * 48)) + 'px' })),
    hasTrend: trend.length > 0,
    abResults: [trend.length ? null : null].filter(Boolean),
    canSuggest: runs.some((r) => r.pass === false), onSuggest: () => x.suggest(), improve: x.improve, hasImprove: !!x.improve || x.improveBusy,
    abModel: x.abModel, onAbModel: (e: Ev) => { x.abModel = e.target.value; refresh(); },
    abInput: x.abInput, onAbInput: (e: Ev) => { x.abInput = e.target.value; refresh(); },
    onRunAB: () => x.runAB(), hasAB: !!x.ab, abA: x.ab ? x.ab.a || '…' : '', abB: x.ab ? x.ab.b || '…' : '', abAm: x.ab ? x.ab.am : '', abBm: x.ab ? x.ab.bm : '',
    onShare: async () => { if (p) { const ok = await L.copyText(L.shareLink(p)); c.say(ok ? 'Share link copied' : 'The clipboard is blocked here.'); } },
    onCopySplit: async () => { const sp = L.splitPrompt(fillPlaceholders(body, x.values)); const ok = await L.copyText(`SYSTEM:\n${sp.system}\n\nUSER:\n${sp.user}`); c.say(ok ? 'Copied as system + user' : 'The clipboard is blocked here.'); },
    onToAmplify: () => p && L.promptToAmplify(p, x.values),
    onToCoding: () => L.sendToAICoding(fillPlaceholders(body, x.values)),
    labOpenIn: x.menu === 'openin', onLabOpenIn: () => { x.menu = x.menu === 'openin' ? '' : 'openin'; refresh(); },
    openTargets: openInMenu(async (id) => { x.menu = ''; c.say(await openIn(id, fillPlaceholders(body, x.values))); }),
    /* experts */
    expertQuery: x.expertQuery, onExpertQuery: (e: Ev) => { x.expertQuery = e.target.value; refresh(); },
    expertDomains: [{ id: null as string | null, label: 'All' }, ...domains.map((dm) => ({ id: dm as string | null, label: dm }))].map((dm) => ({ key: dm.id || 'all', label: dm.label, pressed: x.expertDomain === dm.id, ...chip(x.expertDomain === dm.id), onClick: () => { x.expertDomain = dm.id; refresh(); } })),
    expertList: shownExperts.map((e) => ({ key: e.id, label: e.label, blurb: e.blurb, domain: e.domain, custom: e.custom, starters: e.starters.map((s, i) => ({ key: String(i), text: s })), onPick: () => { if (!e.custom) { c.expert = e.id; refresh(); } }, onEdit: () => { x.editSystem = e.system; c.expert = e.id; refresh(); } })),
    expertCount: `${shownExperts.length} of ${experts.length} experts`,
    zoom: x.zoom, zoomPct: Math.round(x.zoom * 100) + '%', graphScale: `scale(${x.zoom})`,
    onZoomIn: () => { x.zoom = Math.min(1.8, x.zoom + 0.2); refresh(); }, onZoomOut: () => { x.zoom = Math.max(0.6, x.zoom - 0.2); refresh(); }, onZoomFit: () => { x.zoom = 1; refresh(); },
    customOpen: !!x.custom, onCustomNew: () => { x.custom = { label: '', blurb: '', system: 'You are …', domain: 'Other' }; refresh(); },
    cLabel: x.custom ? x.custom.label : '', onCLabel: (e: Ev) => { if (x.custom) { x.custom.label = e.target.value; refresh(); } },
    cBlurb: x.custom ? x.custom.blurb : '', onCBlurb: (e: Ev) => { if (x.custom) { x.custom.blurb = e.target.value; refresh(); } },
    cSystem: x.custom ? x.custom.system : '', onCSystem: (e: Ev) => { if (x.custom) { x.custom.system = e.target.value; refresh(); } },
    onCustomSave: () => { const cu = x.custom; if (!cu || !cu.label.trim()) return; const st = L.loadCustomExperts(); st.custom.push({ id: 'custom-' + L.uid(), label: cu.label.trim(), blurb: cu.blurb.trim(), system: cu.system.trim(), domain: L.domainOf({ label: cu.label, blurb: cu.blurb }), starters: L.startersFor({ label: cu.label, blurb: cu.blurb || cu.label }) }); L.saveCustomExperts(st); x.custom = null; c.say('Expert added'); },
    onCustomCancel: () => { x.custom = null; refresh(); },
    editOpen: x.editSystem != null, editSystem: x.editSystem || '', onEditSystem: (e: Ev) => { x.editSystem = e.target.value; refresh(); },
    onEditSave: () => { const st = L.loadCustomExperts(); st.edits[c.expert] = x.editSystem || ''; L.saveCustomExperts(st); x.editSystem = null; c.say('System prompt saved for this expert'); },
    onEditCancel: () => { x.editSystem = null; refresh(); },
    onExportExperts: () => L.exportExperts(),
    /* framework builder */
    whenToUse: L.WHEN_TO_USE[fwA.id] || fwA.bestFor,
    fwMissing: missing.length ? `Still empty: ${missing.join(', ')}` : '', hasFwMissing: missing.length > 0,
    fwBOptions: FRAMEWORKS.filter((f) => f.id !== fwA.id).map((f) => ({ key: f.id, label: f.name })),
    fwBValue: x.fwB, onFwB: (e: Ev) => { x.fwB = e.target.value; refresh(); },
    hasFwB: !!fwB,
    fwBName: fwB ? fwB.name : '',
    fwBText: fwB ? compose(fwB, Object.fromEntries(fwB.fields.map((f) => [f.key, valsA[f.key] || (c.fwValues[fwB.id] || {})[f.key] || mapField(f.key, valsA)]))) : '',
    fwATokens: `~${estimateTokens(compose(fwA, valsA, c.addons)).toLocaleString('en-US')} tokens`,
  };
}

/** Carries values between frameworks with different field names (goal ↔ task ↔ objective …). */
function mapField(key: string, from: Record<string, string>): string {
  const groups = [['role', 'capacity'], ['task', 'instructions', 'action', 'objective', 'statement', 'goal', 'mission'], ['context', 'insight', 'before'], ['format', 'response', 'expectation', 'output', 'verdict', 'report'], ['steps', 'plan', 'bridge'], ['narrowing', 'constraints', 'stop'], ['end', 'checks', 'after']];
  const g = groups.find((x) => x.includes(key));
  if (!g) return '';
  for (const k of g) if ((from[k] || '').trim()) return from[k];
  return '';
}
