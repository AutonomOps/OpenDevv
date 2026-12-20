/**
 * extras/amplify/controller.ts
 *
 * AmplifyController: state and actions behind "Extras - Amplify Prompt.dc.html", the context-engineering home of
 * OpenDevv rebuilt for OpenDevv. Pick a project and files (by hand, by filter, by @mention or by smart selection),
 * write instructions, add decorators, then copy or export a prompt sized for the model you will paste it into, or
 * hand it straight to OpenDevv's AI Coding page.
 */
import { ask, connectionLabel, enableTestMode, NotConnectedError } from '../ai';
import { ProjectState } from '../project';
import { HANDOFF } from '../workspace/registry';
import { matchFiles } from '../workspace/workflows';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { copyText, downloadText, loadPrefs, savePrefs, sendToAICoding } from '../state';
import { CONTEXT_BUDGETS, estimateTokens, fmtTokens } from '../tokens';
import { buildPrompt, PROMPT_FORMATS, type PromptFormat } from './format';
import { CHAT_PRODUCTS, DECORATORS, detectIntents } from './library';
import { openIn as openInProduct, openInMenu } from '../studio/openIn';
import { VoiceInput } from '../voice';
import { QuickOpen } from './quickOpen';
import { AmplifyPlus } from './plus';
import { plusView } from './plusView';
import { WorkflowRunner } from './wfRun';
import { splitPatterns } from '../ignore';
import { t } from './strings';
import { bumpStats, projectKey } from './store';
import type { XFile } from '../files';

/** Dark ink on light brand colours (HuggingChat's amber), white on the rest, so the initial always reads. */
function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // White wins when it gives at least as much contrast as near-black (#0A1224, luminance about 0.006).
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.056 ? '#fff' : '#0A1224';
}

interface Prefs {
  format: PromptFormat;
  decorators: string[];
  includeMap: boolean;
  includeFiles: boolean;
  budget: string;
  /** Pinned first, then the most relevant files first (after a smart select). */
  orderByRelevance: boolean;
  /** Adds a tree of the whole project (names only). */
  repoMap: boolean;
  /** Cuts each file down to the functions the instructions name (files naming none stay whole). */
  onlyMentioned: boolean;
  /** Exclude patterns (gitignore syntax, comma or newline separated). */
  exclude: string;
  /** The custom format's wrapper ('' = the default). */
  template: string;
}

const DEFAULT_PREFS: Prefs = { format: 'xml', decorators: [], includeMap: true, includeFiles: true, budget: 'frontier', orderByRelevance: false, repoMap: false, onlyMentioned: false, exclude: '', template: '' };

/** The slice of React the controller needs (refs for hidden inputs). */
type ReactLike = { createRef: () => { current: HTMLInputElement | null } };

export class AmplifyController {
  readonly proj: ProjectState;
  prefs: Prefs;
  instructions = '';
  mention: { query: string; index: number } | null = null;
  busy = false;
  status = '';
  error = '';
  notConnected = false;
  flash = '';
  enhancedFrom = '';
  /** Dictation into the instructions (Web Speech API). */
  readonly voice: VoiceInput;
  /** ⌘K / Ctrl+K file palette with preview. */
  readonly quick: QuickOpen;
  /** Pins, parts, finish line, budget tools, memory (plus.ts). */
  readonly plus: AmplifyPlus;
  /** A workflow handed over by the Workflows page (steps, branches, triggers). */
  readonly wfRun: WorkflowRunner;
  private cache = { key: '', repoMap: '', files: [] as XFile[], text: '', tokens: 0 };

  constructor(private changed: () => void, React: ReactLike) {
    this.voice = new VoiceInput(() => this.changed());
    this.proj = new ProjectState(() => this.changed(), React, 600);
    // Amplify handles big folders: the list renders only visible rows and the search index builds off the page.
    this.proj.limits = { files: 5000, totalBytes: 24_000_000 };
    this.quick = new QuickOpen(this.proj, () => this.changed());
    this.prefs = loadPrefs('amplify', DEFAULT_PREFS);
    this.plus = new AmplifyPlus(this, () => this.changed());
    this.wfRun = new WorkflowRunner(this, () => this.changed());
    this.proj.setExclude(splitPatterns(this.prefs.exclude));
    this.boot();
  }

  /** Re-render the page (for helpers outside this class). */
  changedNow(): void {
    this.changed();
  }

  /** Merges preference changes, saves them and re-renders. */
  setPrefs(p: Partial<Prefs>): void {
    this.prefs = { ...this.prefs, ...p };
    this.savePrefs();
    this.changed();
  }

  /** Back to the default preferences (Settings → Reset). */
  resetPrefs(): void {
    this.prefs = { ...DEFAULT_PREFS };
    this.savePrefs();
    this.changed();
  }

  /** Opens the project handed over by Workspaces (sample or sandbox), then applies a workflow handed over by Workflows. */
  private async boot() {
    const take = (k: string) => {
      try {
        const v = JSON.parse(localStorage.getItem(k) || 'null');
        localStorage.removeItem(k);
        return v && Date.now() - v.at < 10 * 60_000 ? v : null; // stale hand-offs are ignored
      } catch {
        return null;
      }
    };
    // A project handed over by Workspaces (a sandbox, or a remembered folder) is picked up by ProjectState.load.
    await this.proj.load('sample');
    if (!this.proj.project) await this.proj.load('sample');
    const wf = take(HANDOFF.workflow);
    // Steps, stack branches, globs, graph queries, budget and automation: wfRun.ts.
    if (wf) await this.wfRun.start(wf);
    else this.wfRun.checkTriggers();
    this.changed();
  }

  private savePrefs() {
    savePrefs('amplify', this.prefs);
  }

  /** The prompt for some files and instructions with the current format, styles and maps (split parts use it). */
  promptWith(files: XFile[], instructions: string, withFinish: boolean): string {
    const x = this.plus.extras();
    return buildPrompt(
      { files, instructions, decorators: withFinish ? DECORATORS.filter((d) => this.prefs.decorators.includes(d.id)) : [], includeMap: this.prefs.includeMap, includeFiles: this.prefs.includeFiles, projectName: this.proj.project?.name || '', repoMap: x.repoMap, finish: withFinish ? x.finish : '', template: x.template },
      this.prefs.format,
    );
  }

  /** The assembled prompt, memoised on its inputs (rebuilding it for big selections is not free). */
  prompt(): { text: string; tokens: number } {
    const files = this.plus.promptFiles();
    const x = this.plus.extras();
    // Equal-length edits and renames must invalidate the preview. Compare the
    // strings directly so a cache hit never serializes the whole selection.
    const key = JSON.stringify([this.prefs.format, this.prefs.includeMap, this.prefs.includeFiles, this.prefs.decorators,
      this.instructions, this.proj.project?.name, x.finish, x.template]);
    const cached = this.cache;
    if (key !== cached.key || x.repoMap !== cached.repoMap || files.length !== cached.files.length || files.some((f, i) => {
      const prev = cached.files[i];
      return f.path !== prev.path || f.text !== prev.text || f.lang !== prev.lang || f.tokens !== prev.tokens;
    })) {
      const text = this.promptWith(files, this.instructions, true);
      this.cache = { key, repoMap: x.repoMap, files: files.map((f) => ({ ...f })), text, tokens: estimateTokens(text) };
    }
    return { text: this.cache.text, tokens: this.cache.tokens };
  }

  /** A short message in the prompt panel's footer for 1.8 s. */
  toast(text: string) {
    this.flash = text;
    this.changed();
    setTimeout(() => { if (this.flash === text) { this.flash = ''; this.changed(); } }, 1800);
  }

  /** Instructions input: also drives the @mention menu. */
  onInstructions = (e: { target: { value: string; selectionStart: number | null } }) => {
    this.instructions = e.target.value;
    const before = this.instructions.slice(0, e.target.selectionStart ?? this.instructions.length);
    const m = before.match(/@([\w./-]*)$/);
    this.mention = m && this.proj.project ? { query: m[1].toLowerCase(), index: 0 } : null;
    this.changed();
  };

  private mentionMatches() {
    if (!this.mention || !this.proj.project) return [];
    const q = this.mention.query;
    return this.proj.project.files.filter((f) => f.path.toLowerCase().includes(q)).slice(0, 8);
  }

  /** Picks a file from the @mention menu: completes the mention and selects the file. */
  pickMention(path: string) {
    this.instructions = this.instructions.replace(/@([\w./-]*)$/, '@' + path + ' ');
    this.proj.selected.add(path);
    this.mention = null;
    this.changed();
  }

  /** Keys in the instructions: arrows / Enter / Tab / Escape drive the @mention menu; ⌘/Ctrl+Enter copies. */
  onInstructionsKey = (e: KeyboardEvent) => {
    const list = this.mentionMatches();
    if (this.mention && list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.mention.index = (this.mention.index + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
        this.changed();
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.pickMention(list[this.mention.index].path);
        return;
      }
      if (e.key === 'Escape') {
        this.mention = null;
        this.changed();
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      // ⌘/Ctrl+Enter copies the prompt; with Shift it goes straight to AI Coding.
      if (e.shiftKey) sendToAICoding(this.prompt().text);
      else this.copy();
    }
  };

  /** Selects the files most relevant to the instructions; files the user keeps adding by hand rank higher. */
  smartSelect() {
    const q = this.instructions.trim();
    if (!q) return this.toast(t('smart.needText'));
    const n = this.proj.smartPick(q, 8, (path) => this.plus.boostOf(path));
    this.toast(n ? t('smart.done', { n }) : t('smart.none'));
  }

  /** Rewrites the instructions into a precise, testable request (one model call); `qa` adds answered questions. */
  async enhance(qa = '') {
    const draft = this.instructions.trim();
    if (!draft || this.busy) return;
    const project = this.proj.project;
    this.busy = true;
    this.status = t('enhance.status');
    this.error = '';
    this.notConnected = false;
    this.changed();
    try {
      const files = this.proj.files.map((f) => f.path).join(', ');
      const r = await ask({
        system: 'You rewrite rough developer requests into precise prompts for a coding model. Keep the user’s intent and every concrete detail; add the goal, constraints, the files involved, edge cases to handle and clear acceptance criteria as a short checklist. Output only the rewritten request, under 220 words, no preamble.',
        prompt: `Request:\n${draft}${files ? `\n\nSelected files: ${files}` : ''}${qa ? `\n\nAnswers to clarifying questions:\n${qa}` : ''}`,
        maxTokens: 900,
        onRetry: (m) => { this.status = m; this.changed(); },
      });
      if (project !== this.proj.project) return;
      this.enhancedFrom = draft;
      this.instructions = r.text.trim();
      if (this.proj.project) bumpStats(projectKey(this.proj.project), { enhances: 1 });
      this.toast(t('enhance.done'));
    } catch (e) {
      if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.notConnected = true;
      else this.error = String((e && (e as Error).message) || e);
    } finally {
      this.busy = false;
      this.status = '';
      this.changed();
    }
  }

  /** Copies the prompt; a blocked clipboard downloads it instead. Copies are counted and kept in the history. */
  async copy() {
    const { text, tokens } = this.prompt();
    const fmt = PROMPT_FORMATS.find((x) => x.id === this.prefs.format) || PROMPT_FORMATS[0];
    const project = this.proj.project;
    const ok = await copyText(text);
    if (project !== this.proj.project) return;
    this.plus.afterCopy(text, tokens);
    if (ok) return this.toast(t('copy.done', { tokens: fmtTokens(tokens), format: fmt.label }));
    // Clipboard blocked (embedded frames, some browsers): download the prompt instead so nothing is lost.
    downloadText(`prompt-${new Date().toISOString().slice(0, 10)}.${fmt.ext}`, text);
    this.toast(t('copy.blocked'));
  }

  /** Copies the prompt and opens the product; Claude, ChatGPT and Perplexity also get it prefilled when it is short enough. */
  async openIn(id: string) {
    const p = CHAT_PRODUCTS.find((x) => x.id === id);
    if (!p) return;
    this.toast(await openInProduct(id, this.prompt().text));
  }

  /** Every value the page template reads (flat), including AmplifyPlus's (plusView.ts). */
  view() {
    const f = featureById('amplify')!;
    const { text, tokens } = this.prompt();
    const budget = CONTEXT_BUDGETS.find((b) => b.id === this.prefs.budget) || CONTEXT_BUDGETS[0];
    const pct = Math.min(100, (tokens / budget.tokens) * 100);
    const intents = detectIntents(this.instructions);
    const mentions = this.mentionMatches();
    const conn = connectionLabel();
    const toggle = (k: 'includeMap' | 'includeFiles') => () => { this.prefs = { ...this.prefs, [k]: !this.prefs[k] }; this.savePrefs(); this.changed(); };
    return {
      ...this.proj.view(),
      ...this.quick.view(),
      ...plusView(this, this.plus, { text, tokens }),
      ...this.wfRun.view(),
      title: f.label,
      blurb: f.blurb,
      robot: f.robot,
      // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
      heroIcon: f.icon,
      robotColor: objectColor(f.robot),
      prop: f.prop,
      instructions: this.instructions,
      onInstructions: this.onInstructions,
      onInstructionsKey: this.onInstructionsKey,
      mentionOpen: mentions.length > 0,
      mentions: mentions.map((m, i) => ({ key: m.path, path: m.path, tokens: fmtTokens(m.tokens), bg: this.mention && i === this.mention.index ? 'var(--e-blue-soft)' : 'transparent', onClick: () => this.pickMention(m.path) })),
      intents: intents.map((i) => ({ key: i.id, label: i.label, group: i.group, guidance: i.guidance })),
      hasIntents: intents.length > 0,
      voiceSupported: this.voice.supported,
      voiceOn: this.voice.listening,
      voiceLabel: this.voice.listening ? 'Listening… tap to stop' : 'Dictate',
      voiceBg: this.voice.listening ? 'var(--e-red)' : 'var(--e-card)',
      voiceFg: this.voice.listening ? '#fff' : 'var(--e-text-2)',
      voiceInterim: this.voice.interim,
      hasVoiceInterim: !!this.voice.interim,
      voiceError: this.voice.error,
      hasVoiceError: !!this.voice.error,
      onVoice: () => this.voice.toggle((t) => { if (!t) return; this.instructions = (this.instructions.replace(/\s+$/, '') + (this.instructions.trim() ? ' ' : '') + t).trimStart(); this.changed(); }),
      decorators: DECORATORS.map((d) => {
        const on = this.prefs.decorators.includes(d.id);
        return { key: d.id, label: d.label, blurb: d.blurb, title: d.text, on, bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)', onClick: () => { const s = new Set(this.prefs.decorators); s.has(d.id) ? s.delete(d.id) : s.add(d.id); this.prefs = { ...this.prefs, decorators: [...s] }; this.savePrefs(); this.changed(); } };
      }),
      formats: PROMPT_FORMATS.map(({ id, label }) => {
        const on = this.prefs.format === id;
        return { key: id, label, bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none', onClick: () => { this.prefs = { ...this.prefs, format: id }; this.savePrefs(); this.changed(); } };
      }),
      includeMap: this.prefs.includeMap,
      includeFiles: this.prefs.includeFiles,
      mapToggleBg: this.prefs.includeMap ? 'var(--e-accent)' : 'var(--e-line-2)',
      mapToggleX: this.prefs.includeMap ? '16px' : '2px',
      filesToggleBg: this.prefs.includeFiles ? 'var(--e-accent)' : 'var(--e-line-2)',
      filesToggleX: this.prefs.includeFiles ? '16px' : '2px',
      onToggleMap: toggle('includeMap'),
      onToggleFiles: toggle('includeFiles'),
      budgets: CONTEXT_BUDGETS.map((b) => ({ key: b.id, label: b.label, on: b.id === budget.id, bg: b.id === budget.id ? 'var(--e-blue-soft)' : 'transparent', fg: b.id === budget.id ? 'var(--e-blue-ink)' : 'var(--e-text-3)', onClick: () => { this.prefs = { ...this.prefs, budget: b.id }; this.savePrefs(); this.changed(); } })),
      promptTokens: fmtTokens(tokens),
      // Where the tokens go: the selected files by size, as a share of the whole prompt (largest eight).
      ...(() => {
        const sized = this.proj.files.map((x) => ({ path: x.path, t: estimateTokens(x.text) })).sort((a, b) => b.t - a.t);
        const top = sized.slice(0, 8);
        const rest = sized.slice(8).reduce((n, x) => n + x.t, 0);
        return {
          fileShares: top.map((x) => ({ key: x.path, path: x.path, tokens: fmtTokens(x.t), pct: tokens ? Math.round((x.t / tokens) * 100) + '%' : '0%', w: tokens ? Math.max(1.5, (x.t / tokens) * 100) + '%' : '0%' })),
          hasFileShares: top.length > 1 && this.prefs.includeFiles,
          fileSharesRest: rest ? `+ ${sized.length - 8} more files · ${fmtTokens(rest)} tokens` : '',
          hasFileSharesRest: rest > 0,
        };
      })(),
      budgetLabel: `${fmtTokens(tokens)} of ${fmtTokens(budget.tokens)} tokens`,
      budgetPct: pct.toFixed(1) + '%',
      budgetW: Math.max(1.5, pct) + '%',
      budgetColor: pct > 90 ? 'var(--e-red)' : pct > 65 ? 'var(--e-amber)' : 'var(--e-green)',
      overBudget: pct >= 100,
      previewText: text.length > 6000 ? text.slice(0, 6000) + `\n\n… ${fmtTokens(tokens)} tokens in total` : text || 'Select files and write instructions to build the prompt.',
      previewLines: text ? text.split('\n').length.toLocaleString() + ' lines' : '',
      onCopy: () => this.copy(),
      onDownload: () => downloadText(`prompt-${new Date().toISOString().slice(0, 10)}.${(PROMPT_FORMATS.find((x) => x.id === this.prefs.format) || PROMPT_FORMATS[0]).ext}`, text),
      onSendToCoding: () => sendToAICoding(text),
      onSmartSelect: () => this.smartSelect(),
      onEnhance: () => this.enhance(),
      canUndoEnhance: !!this.enhancedFrom,
      onUndoEnhance: () => { this.instructions = this.enhancedFrom; this.enhancedFrom = ''; this.changed(); },
      // the shared Open in menu (studio/openIn.ts): same products and order as every other Extras tool
      chatProducts: openInMenu((id) => this.openIn(id)),
      busy: this.busy,
      idle: !this.busy,
      status: this.status,
      error: this.error,
      hasError: !!this.error,
      notConnected: this.notConnected,
      connLabel: conn || 'No model connected',
      connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
      onTestMode: () => { enableTestMode(); this.notConnected = false; this.changed(); },
      flash: this.flash,
      hasFlash: !!this.flash,
    };
  }
}
