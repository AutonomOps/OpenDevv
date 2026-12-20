/**
 * extras/studio/controller.ts
 *
 * StudioController: state and actions behind ExtrasStudio.dc.html. One instance per page; the Design Component
 * calls view() on every render and binds the template to the returned values.
 *
 * Flow: pick options and (optionally) files → run an action → one model call through the shared gateway (ai.ts) →
 * the Markdown answer is shown, saved to history, and can be copied, downloaded or sent to AI Coding.
 * Chat-mode tools (Experts Chat) keep a conversation per expert instead of a single answer.
 */
import { toast } from '../components/Toast';
import { connectionLabel, enableTestMode, NotConnectedError } from '../ai';
import { askStream } from '../stream';
import { ProjectState } from '../project';
import { sampleProject } from '../files';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { scanSignals, type Signal } from '../signals';
import { ago, clearHistory, copyText, downloadText, isEmbedded, loadHistory, loadPrefs, pushHistory, saveHistory, savePrefs, sendToAICoding, type HistoryEntry } from '../state';
import { sha256 } from '../compare/analysis';
import { findingDraft, reportFindings } from './remediation';
import { STUDIOS } from './index';
import { VoiceInput } from '../voice';
import { Suite, splitSuite, type SuiteReader } from './suite';
import type { StudioConfig, StudioFile, StudioPersona } from './types';
import { describeFindings, detectLanguage, scanText } from './guard';

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  at: number;
}
interface Output {
  text: string;
  model: string;
  ms: number;
  cost: number | null;
  action: string;
  at: number;
  /** What produced this version ("Answer", "Shorter", "Your change", "Complete suite"). */
  label?: string;
  /** The input it answered; a run on a different input starts a fresh version list. */
  input?: string;
  /** The options it was written with (Translate shows only after the language option changes). */
  opts?: Record<string, string>;
  /** Project recorded in the Document Library for this version, independent of the current picker. */
  project?: string;
  reader?: SuiteReader;
  /** Only complete analyses carry live file references. Never restored from history. */
  findings?: ReturnType<typeof reportFindings>;
}
interface Saved {
  input: string;
  opts: Record<string, string>;
  action: string;
  output: string;
  files: string[];
  /** The project the run was made in (Workspaces name); the Document Library groups by it. */
  project?: string;
}

export class StudioController {
  readonly cfg: StudioConfig;
  readonly proj: ProjectState;
  input = '';
  opts: Record<string, string>;
  persona: string;
  chats: Record<string, ChatTurn[]> = {};
  output: Output | null = null;
  busy = false;
  status = '';
  error = '';
  notConnected = false;
  copied = false;
  /** The action the Run button performs (tools whose key choice is the action itself, like CodeWhisper). */
  action = '';
  // Filtering follows the active dashboard, including presets and restored runs.
  // Keep this view choice out of saved preferences and model instructions.
  filterByStack = false;
  history: HistoryEntry<Saved>[];
  signals: Signal[] = [];
  private signalKey = '';
  private ctl: AbortController | null = null;
  /**
   * Extra system-prompt context per chat question, set by Experts Chat when the code graph is attached
   * (window.OpenDevvPresent.GraphAttach.context). Returning null adds nothing.
   */
  contextHook: ((question: string) => { text: string } | null | Promise<{ text: string } | null>) | null = null;
  /** Every answer for the current input, oldest first: the first run, then each refinement (at most 12). */
  versions: Output[] = [];
  /** Index into `versions` of the answer on screen. */
  vIndex = -1;
  /** A change request typed under the answer ("shorter, and mention the budget"). */
  ask = '';
  /** Short status line under the answer (copied, opened in Claude, …); clears itself after a few seconds. */
  toast = '';
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** Dictation into the input, for tools with `voice` (null otherwise). */
  readonly voice: VoiceInput | null;
  /** Blueprint's Complete suite pipeline (empty for other tools). */
  readonly suite: Suite;
  /** Template picker (What's on Your Mind): open state, picked template and its field values. */
  tplOpen = false;
  tplId = '';
  tplValues: Record<string, string> = {};
  /** What the last run sent to the model (shown on request under the answer). */
  lastSent: { system: string; prompt: string } | null = null;
  showSent = false;
  /** The action of the last run, for Retry after an error. */
  lastAction = '';
  /** Polite screen-reader announcement ("Answer ready"), read by an aria-live region on the page. */
  liveMsg = '';
  /** Filter for the Recent strip, and the two-click guard of "Clear all". */
  historyQuery = '';
  clearArmed = false;
  /** Secrets found in the input: the run waits until the user chooses "Send anyway" (guard.ts, extra.ts). */
  guard: { msg: string; action: string } | null = null;
  /** Selected range of the code input; a non-empty selection focuses the answer on those lines. */
  selection = { start: 0, end: 0 };

  /** Round 16g workshop hooks (plus3.ts): chosen suite documents, parallel writing, resume, extra system / prompt text. */
  suitePick: string[] | null = null;
  suiteParallel = false;
  suiteResume = false;
  onSuiteSave: ((input: string, docs: { id: string; label: string; status: string; text: string }[]) => void) | null = null;
  systemExtras: (() => string) | null = null;
  promptExtras: ((files: StudioFile[]) => string) | null = null;
  projectName(): string { const p = this.proj.project as unknown as { name?: string } | null; return (p && p.name) || ''; }
  extraSystem(): string { try { return this.systemExtras ? this.systemExtras() : ''; } catch { return ''; } }
  extraPrompt(files: StudioFile[]): string { try { return this.promptExtras ? this.promptExtras(files) : ''; } catch { return ''; } }
  /** The suite, for workshop actions (refine one document, section rewrites). */
  get studioCfg() { return this.cfg; }
  /** Adds a finished answer as a version (workshop: section rewrites, applied comments). */
  addVersion(text: string, label: string) { this.pushVersion({ text, model: '', ms: 0, cost: null, action: this.lastAction || 'edit', at: Date.now(), label, input: this.input.trim() }); this.changed(); }

  constructor(readonly featureId: string, private changed: () => void, React: any) {
    const cfg = STUDIOS[featureId];
    if (!cfg) throw new Error('Unknown Studio tool: ' + featureId);
    this.cfg = cfg;
    this.proj = new ProjectState(() => this.changed(), React);
    const defaults = Object.fromEntries(cfg.options.map((o) => [o.id, o.default]));
    const prefs = loadPrefs(featureId, { opts: defaults, persona: cfg.personas ? cfg.personas[0].id : '' });
    this.opts = { ...defaults, ...prefs.opts };
    this.persona = prefs.persona;
    this.history = loadHistory<Saved>(featureId);
    // The draft typed before the last reload or closed tab comes back (single-answer tools; chats start empty).
    if (cfg.mode !== 'chat') {
      try {
        this.input = localStorage.getItem(`opendevv.extras.${featureId}.draft`) || '';
      } catch {
        /* storage blocked */
      }
    }
    this.voice = cfg.voice ? new VoiceInput(() => this.changed()) : null;
    this.suite = new Suite(() => {
      // A new run owns a fresh document list. Only the displayed version receives edits.
      const out = this.output;
      if (out?.reader?.docs === this.suite.docs && this.suite.docs.length && !this.suite.running) {
        out.reader.active = this.suite.active;
        out.text = this.suite.combined();
      }
      this.changed();
    });
    // Code tools open on the sample project with every file attached, so the local checks show real findings at once.
    if (cfg.useFiles && (cfg.signals || cfg.docHealth)) this.proj.load('sample', true);
  }

  private save() {
    savePrefs(this.featureId, { opts: this.opts, persona: this.persona });
  }

  get personaObj(): StudioPersona | undefined {
    return (this.cfg.personas || []).find((p) => p.id === this.persona);
  }

  setAction(id: string) {
    this.action = id;
    this.changed();
  }

  setOpt(id: string, value: string) {
    this.opts = { ...this.opts, [id]: value };
    this.save();
    this.changed();
  }

  useExample(i: number) {
    const ex = this.cfg.examples[i];
    if (!ex) return;
    this.input = ex.text;
    this.saveDraft();
    if (ex.options) this.opts = { ...this.opts, ...ex.options };
    this.save();
    // Code-input tools (CodeWhisper): the example is the code itself, so attaching project files would only add noise.
    if (this.cfg.codeInput) {
      /* nothing to attach */
    } else if (this.cfg.useFiles && !this.proj.project) {
      this.proj.setProject(sampleProject(), false);
      this.proj.smartPick(ex.text || this.cfg.id, 6);
    } else if (this.cfg.useFiles && this.proj.project && !this.proj.selected.size) this.proj.smartPick(ex.text || this.cfg.id, 6);
    this.changed();
  }

  /** Runs an action (or sends a chat message). `force` skips the secret check after the user confirmed. */
  async run(action: string, force = false) {
    if (this.busy || this.suite.running) return;
    const cfg = this.cfg;
    // A user can prepare another analysis while this answer streams.
    const opts = { ...this.opts };
    const project = this.projectName();
    const attached = this.proj.files;
    const files = attached.map((f) => ({ path: f.path, text: f.text }));
    const text = this.input.trim();
    if (!text && !files.length) {
      this.error = cfg.useFiles ? 'Type something or attach files first.' : 'Type something first.';
      this.changed();
      return;
    }
    // Secrets never leave the page by accident: a run whose input looks like it holds a key waits for "Send anyway".
    // (Chat pages have no banner for it, so Experts Chat is not held back.)
    if (!force && cfg.mode !== 'chat') {
      const secrets = scanText([text, ...files.map((f) => f.text)].join('\n')).filter((f) => f.kind === 'secret');
      if (secrets.length) {
        this.guard = { msg: `The input contains ${describeFindings(secrets)}. Remove it before sending, or send anyway.`, action };
        this.changed();
        return;
      }
    }
    this.guard = null;
    // Blueprint's Complete suite writes every document in turn instead of one answer.
    if (cfg.suite && cfg.mode !== 'chat' && this.opts[cfg.suite.option] === cfg.suite.value) return this.runSuite(text, files);
    this.busy = true;
    this.error = '';
    this.notConnected = false;
    this.status = 'Thinking…';
    this.lastAction = action;
    this.liveMsg = '';
    this.ctl = new AbortController();
    const chat = cfg.mode === 'chat';
    const turns = chat ? (this.chats[this.persona] ||= []) : [];
    if (chat) {
      turns.push({ role: 'user', text: text + (files.length ? `\n\n_Attached: ${files.map((f) => f.path).join(', ')}_` : ''), at: Date.now() });
      this.input = '';
    }
    this.changed();
    try {
      // Experts Chat with the code graph attached: OpenDevv-Graph evidence for this question joins the system prompt.
      const extra = chat && this.contextHook ? await Promise.resolve(this.contextHook(text)).catch(() => null) : null;
      // Code tools tell the prompt which language the code looks like, so improvements follow its idioms.
      const runOpts = cfg.codeInput ? { ...opts, _lang: detectLanguage(text) } : opts;
      const system = cfg.system(runOpts, action, this.personaObj) + (extra && extra.text ? `\n\n${extra.text}` : '') + this.extraSystem();
      // A selection in the code input focuses the answer on those lines; the whole input stays as context.
      const focus = cfg.codeInput && this.selection.end > this.selection.start ? this.input.slice(this.selection.start, this.selection.end) : '';
      const sentPrompt = cfg.prompt(text, files, runOpts, action) + this.extraPrompt(files) + (focus.trim() && focus.trim() !== text ? `\n\nFocus the answer on this part of the code; the rest is context:\n\`\`\`\n${focus}\n\`\`\`` : '');
      this.lastSent = { system, prompt: sentPrompt };
      // Answers stream in: chat turns grow in place, single-answer tools fill the output panel as text arrives.
      const live: ChatTurn | null = chat ? { role: 'assistant', text: '', at: Date.now() } : null;
      if (live) turns.push(live);
      let painted = 0;
      const r = await askStream({
        model: (() => { try { return localStorage.getItem(`opendevv.extras.${this.featureId}.model`) || undefined; } catch { return undefined; } })(),
        onDelta: (t) => {
          if (live) live.text = t;
          else this.output = { text: t, model: '', ms: 0, cost: null, action, at: Date.now(), opts };
          this.status = 'Writing…';
          // Repaint at most every 40 ms so long answers stay smooth.
          const now = performance.now();
          if (now - painted > 40) { painted = now; this.changed(); }
        },
        system,
        prompt: sentPrompt,
        history: chat ? turns.slice(0, -2).slice(-12).map((t) => ({ role: t.role, content: t.text })) : undefined,
        maxTokens: cfg.maxTokens || 4096,
        signal: this.ctl.signal,
        onRetry: (m) => {
          this.status = m;
          this.changed();
        },
      });
      if (live) live.text = r.text;
      else {
        const findings = cfg.id === 'insights' ? reportFindings(r.text, attached) : undefined;
        this.pushVersion({ text: r.text, model: r.model, ms: r.ms, cost: r.cost, action, at: Date.now(), label: 'Answer', input: text, opts, project, findings });
      }
      this.liveMsg = `${cfg.outputTitle} ready.`;
      this.history = pushHistory<Saved>(this.featureId, text || files.map((f) => f.path).join(', ') || action, { input: text, opts, action, output: r.text, files: files.map((f) => f.path), project });
    } catch (e) {
      if (e instanceof NotConnectedError || (e && (e as any).notConnected)) this.notConnected = true;
      else if (!this.ctl.signal.aborted) this.error = String((e && (e as Error).message) || e);
      if (chat && turns.length && turns[turns.length - 1].role === 'assistant' && !turns[turns.length - 1].text) turns.pop();
      if (chat && turns.length && turns[turns.length - 1].role === 'user') this.input = turns.pop()!.text.replace(/\n\n_Attached:[\s\S]*$/, '');
      // A stopped or failed single answer keeps what streamed as its own version, so nothing the user saw is lost.
      if (!chat && this.output && this.output.text.trim() && !this.versions.includes(this.output)) this.pushVersion({ ...this.output, label: this.ctl.signal.aborted ? 'Stopped early' : 'Incomplete', input: text });
    } finally {
      this.busy = false;
      this.status = '';
      this.ctl = null;
      this.changed();
    }
  }

  stop() {
    this.ctl?.abort();
    this.suite.stop();
  }

  /** Re-renders the page; for view helpers (power.ts) that change controller fields directly. */
  changedNow() {
    this.changed();
  }

  /** Shows a short status line under the answer for a few seconds. */
  flash(msg: string) {
    toast(msg); // the shared toast of the Extras pages (components/Toast.tsx)
    this.toast = msg;
    this.changed();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toast = ''; this.changed(); }, 3600);
  }

  /** Adds an answer as the newest version and shows it. An answer to a different input starts a fresh list. */
  private pushVersion(o: Output) {
    const last = this.versions[this.versions.length - 1];
    if (last && (last.input || '') !== (o.input || '')) this.versions = [];
    this.versions = [...this.versions, o].slice(-12);
    this.vIndex = this.versions.length - 1;
    this.output = o;
    if (o.action === 'suite' && !o.reader) this.loadReader(o);
    else if (o.action !== 'suite' && this.suite.docs.length) this.suite.clear();
  }

  /** History and whole-suite revisions have only Markdown. Recover the configured IDs for document actions. */
  private loadReader(out: Output) {
    const choices = this.cfg.options.find((o) => o.id === this.cfg.suite?.option)?.choices;
    const docs = splitSuite(out.text);
    for (const d of docs) d.id = choices?.find((c) => c.label === d.label)?.id || d.id;
    // Selecting a tab regenerates the shared Markdown. Only enable tabs when
    // the parse preserves every byte and each document is uniquely selectable.
    const markdown = docs.map((d) => `# ${d.label}\n\n${d.text}`).join('\n\n---\n\n');
    const unique = new Set(docs.map((d) => d.id)).size === docs.length;
    this.suite.load(unique && markdown === out.text ? docs : []);
    out.reader = this.suite.reader;
  }

  /** Shows an earlier (or later) version of the answer. */
  showVersion(i: number) {
    const v = this.versions[i];
    if (!v || this.busy || this.suite.running) return;
    this.vIndex = i;
    this.output = v;
    if (v.reader || this.suite.docs.length) this.suite.showReader(v.reader);
    else this.changed();
  }

  /** Makes `text` (one of the Three versions) the current answer, so refinements and exports use it. */
  adopt(text: string, label: string) {
    const cur = this.output;
    if (!cur || this.busy || this.suite.running) return;
    this.pushVersion({ ...cur, reader: undefined, findings: undefined, text, label, action: 'transform', at: Date.now() });
    this.changed();
  }

  /**
   * Revises the answer on screen with an instruction ("Shorter", or a typed change request). The revision streams in
   * and becomes a new version; stopping keeps what streamed, an error goes back to the answer being revised.
   */
  async refine(instruction: string, label: string) {
    const prev = this.output;
    if (this.busy || this.suite.running || !prev || !prev.text.trim() || !instruction.trim() || this.cfg.mode === 'chat') return;
    const cfg = this.cfg;
    const opts = { ...this.opts };
    const project = this.projectName();
    const attached = this.proj.files;
    const files = attached.map((f) => ({ path: f.path, text: f.text }));
    const input = prev.input ?? this.input.trim();
    const ctl = (this.ctl = new AbortController());
    this.busy = true;
    this.error = '';
    this.notConnected = false;
    this.status = `Revising: ${label}…`;
    this.changed();
    let painted = 0;
    try {
      const r = await askStream({
        model: (() => { try { return localStorage.getItem(`opendevv.extras.${this.featureId}.model`) || undefined; } catch { return undefined; } })(),
        system: cfg.system(cfg.codeInput ? { ...opts, _lang: detectLanguage(input) } : opts, prev.action) + '\n\nYou are revising an answer you already gave. Apply the change request, keep everything else that was right, and return the complete revised answer in the same format, with no preamble about what changed.',
        prompt: `${cfg.prompt(input, files, opts, prev.action)}\n\n<previous_answer>\n${prev.text}\n</previous_answer>\n\nChange request: ${instruction.trim()}`,
        maxTokens: cfg.maxTokens || 4096,
        signal: ctl.signal,
        onDelta: (t) => {
          this.output = { ...prev, opts, project: undefined, reader: undefined, findings: undefined, text: t, model: '', ms: 0, cost: null, at: Date.now(), label };
          this.status = 'Writing…';
          const now = performance.now();
          if (now - painted > 40) { painted = now; this.changed(); }
        },
        onRetry: (m) => {
          this.status = m;
          this.changed();
        },
      });
      const findings = cfg.id === 'insights' ? reportFindings(r.text, attached) : undefined;
      this.pushVersion({ text: r.text, model: r.model, ms: r.ms, cost: r.cost, action: prev.action, at: Date.now(), label, input, opts, project, findings });
      this.liveMsg = `${label}: revision ready.`;
      this.ask = '';
      this.history = pushHistory<Saved>(this.featureId, `${label}: ${input || prev.action}`, { input, opts, action: prev.action, output: r.text, files: files.map((f) => f.path), project });
    } catch (e) {
      if (e instanceof NotConnectedError || (e && (e as any).notConnected)) this.notConnected = true;
      else if (!ctl.signal.aborted) this.error = String((e && (e as Error).message) || e);
      if (ctl.signal.aborted && this.output && this.output !== prev && this.output.text.trim()) this.pushVersion({ ...this.output, label: label + ' (stopped)', input });
      else this.output = prev;
    } finally {
      this.busy = false;
      this.status = '';
      this.ctl = null;
      this.changed();
    }
  }

  /** Blueprint's Complete suite: every document type in turn, PRD first (see suite.ts). */
  private async runSuite(text: string, files: StudioFile[]) {
    const cfg = this.cfg;
    const opts = { ...this.opts };
    const project = this.projectName();
    const s = cfg.suite!;
    const opt = cfg.options.find((o) => o.id === s.option);
    // "Choose documents" in the workshop narrows the set; the first chosen one is written first and given to the rest.
    const pick = this.suitePick && this.suitePick.length ? this.suitePick : null;
    const steps = s.steps.filter((id) => !pick || pick.includes(id)).map((id) => ({ id, label: ((opt && opt.choices.find((c) => c.id === id)) || { label: id }).label }));
    this.busy = true;
    this.error = '';
    this.notConnected = false;
    this.status = 'Writing the suite…';
    this.changed();
    try {
      // Company profile, context-aware facts and an edited outline reach every document through the wrapped prompts.
      const wrapped = { ...cfg, system: (o: Record<string, string>, a: string) => cfg.system(o, a) + this.extraSystem(), prompt: (t: string, f: StudioFile[], o: Record<string, string>, a: string) => cfg.prompt(t, f, o, a) + this.extraPrompt(f) };
      const resume = this.suiteResume;
      this.suiteResume = false;
      const combined = await this.suite.run(wrapped as typeof cfg, text, files, opts, s.option, steps, { parallel: this.suiteParallel, resume, onSave: (docs) => { if (this.onSuiteSave) this.onSuiteSave(text, docs); } });
      if (combined.trim()) {
        this.pushVersion({ text: combined, model: '', ms: Date.now() - this.suite.startedAt, cost: null, action: 'suite', at: Date.now(), label: 'Complete suite', input: text, opts, project, reader: this.suite.reader });
        this.history = pushHistory<Saved>(this.featureId, `Suite: ${text || 'blueprint'}`, { input: text, opts, action: 'suite', output: combined, files: files.map((f) => f.path), project });
      }
    } catch (e) {
      if (e instanceof NotConnectedError || (e && (e as any).notConnected)) this.notConnected = true;
      else this.error = String((e && (e as Error).message) || e);
    } finally {
      this.busy = false;
      this.status = '';
      this.changed();
    }
  }

  /** Saves the input as this tool's draft (single-answer tools only; an empty input removes the draft). */
  saveDraft() {
    if (this.cfg.mode === 'chat') return;
    const key = `opendevv.extras.${this.featureId}.draft`;
    try {
      if (this.input) localStorage.setItem(key, this.input.slice(0, 200_000));
      else localStorage.removeItem(key);
    } catch {
      /* storage full or blocked: the draft lasts for this visit */
    }
  }

  /** Runs the last action again (offered next to an error). */
  retry() {
    if (this.lastAction && !this.busy) this.run(this.lastAction);
  }

  /** Removes one saved run from Recent. */
  deleteHistory(id: string) {
    this.history = saveHistory<Saved>(this.featureId, this.history.filter((h) => h.id !== id));
    this.changed();
  }

  /** "Clear all": the first click arms it for four seconds, the second clears every saved run of this tool. */
  clearAllHistory() {
    if (!this.clearArmed) {
      this.clearArmed = true;
      this.changed();
      setTimeout(() => { if (this.clearArmed) { this.clearArmed = false; this.changed(); } }, 4000);
      return;
    }
    this.clearArmed = false;
    clearHistory(this.featureId);
    this.history = [];
    this.historyQuery = '';
    this.flash('Recent runs cleared.');
  }

  /** Replaces the input with the clipboard text; browsers that block reading get a clear message instead. */
  async pasteClipboard() {
    try {
      const t = await navigator.clipboard.readText();
      if (!t) return this.flash('The clipboard is empty.');
      this.input = t;
      this.saveDraft();
      this.flash(`Pasted ${t.length.toLocaleString('en-US')} characters.`);
    } catch {
      this.flash('The browser blocked reading the clipboard. Paste with ⌘V or Ctrl+V instead.');
    }
  }

  /**
   * Reads a file dropped on the input. Code tools replace the input with it; writing tools append it below what is
   * there. Files over 2 MB and binary files are refused with a message.
   */
  async dropFile(file: File) {
    if (file.size > 2_000_000) return this.flash(`${file.name} is over 2 MB. Attach it from a project instead.`);
    const text = await file.text();
    if (text.slice(0, 4096).includes('\u0000')) return this.flash(`${file.name} looks like a binary file, so it was not added.`);
    this.input = this.cfg.codeInput || !this.input.trim() ? text : this.input.replace(/\s+$/, '') + '\n\n' + text;
    this.saveDraft();
    this.flash(`Added ${file.name}.`);
  }

  toggleVoice() {
    if (!this.voice) return;
    this.voice.toggle((t) => {
      if (!t) return;
      this.input = (this.input.replace(/\s+$/, '') + (this.input.trim() ? ' ' : '') + t).trimStart();
      this.saveDraft();
      this.changed();
    });
  }

  toggleTemplates() {
    this.tplOpen = !this.tplOpen;
    if (this.tplOpen && !this.tplId && this.cfg.templates && this.cfg.templates[0]) this.tplId = this.cfg.templates[0].id;
    this.changed();
  }

  pickTemplate(id: string) {
    if (id !== this.tplId) this.tplValues = {};
    this.tplId = id;
    this.changed();
  }

  /** Puts the picked template into the input with the filled-in fields (empty fields stay as [Placeholders]). */
  applyTemplate() {
    const t = (this.cfg.templates || []).find((x) => x.id === this.tplId);
    if (!t) return;
    this.input = t.text.replace(/\[([^\]\n]{1,60})\]/g, (all, name: string) => (this.tplValues[name] && this.tplValues[name].trim() ? this.tplValues[name].trim() : all));
    this.saveDraft();
    if (t.options) this.opts = { ...this.opts, ...t.options };
    this.save();
    this.tplOpen = false;
    this.changed();
  }

  restore(id: string) {
    const h = this.history.find((x) => x.id === id);
    if (!h || this.busy || this.suite.running) return;
    this.input = h.data.input;
    this.saveDraft();
    this.opts = { ...this.opts, ...h.data.opts };
    this.output = { text: h.data.output, model: '', ms: 0, cost: null, action: h.data.action, at: h.at, label: 'From Recent', input: h.data.input, project: h.data.project };
    this.versions = [this.output];
    this.vIndex = 0;
    if (h.data.action === 'suite') this.loadReader(this.output);
    else this.suite.clear();
    this.changed();
  }

  currentText(): string {
    if (this.cfg.mode === 'chat') return (this.chats[this.persona] || []).map((t) => `**${t.role === 'user' ? 'You' : this.personaObj?.label || 'Expert'}:** ${t.text}`).join('\n\n');
    return this.output ? this.output.text : '';
  }

  view() {
    const cfg = this.cfg;
    const f = featureById(cfg.id)!;
    const files = this.proj.files;
    // Static signals are recomputed only when the selection changes.
    const key = cfg.signals ? files.map((x) => x.path).join('|') : '';
    if (key !== this.signalKey) {
      this.signalKey = key;
      this.signals = cfg.signals ? scanSignals(files) : [];
    }
    const sevColor = { high: 'var(--e-red)', medium: 'var(--e-amber)', low: 'var(--e-text-4)' };
    const chat = cfg.mode === 'chat';
    const turns = this.chats[this.persona] || [];
    const conn = connectionLabel();
    const report = this.output;
    const targets = !this.busy && report?.findings?.length && isEmbedded() ? report.findings : [];
    const fixes = targets.flatMap((finding, key) => {
      const file = finding.file.deref();
      if (!file || !files.some(f => f === file)) return [];
      return [{
        key, issue: finding.issue, location: `${finding.path}:${finding.line}`,
        onClick: async () => {
          const digest = await sha256(new TextEncoder().encode(file.text).buffer);
          if (this.output !== report || this.busy || !this.proj.files.some(f => f === file) || !isEmbedded()) return;
          window.parent.postMessage({
            type: 'opendevv:compose', text: findingDraft(finding), insight: { path: finding.path, digest },
          }, location.origin);
        },
      }];
    });
    return {
      ...this.proj.view(),
      title: f.label,
      blurb: f.blurb,
      robot: f.robot,
      // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
      heroIcon: f.icon,
      robotColor: objectColor(f.robot),
      prop: f.prop,
      isChat: chat,
      notChat: !chat,
      useFiles: cfg.useFiles,
      inputLabel: chat && this.personaObj ? `Ask the ${this.personaObj.label}` : cfg.inputLabel,
      placeholder: cfg.placeholder,
      input: this.input,
      inputFont: cfg.codeInput ? 'var(--font-mono)' : 'inherit',
      inputSize: cfg.codeInput ? '12.5px' : '14px',
      onInput: (e: any) => {
        this.input = e.target.value;
        this.saveDraft();
        this.changed();
      },
      onInputKey: (e: KeyboardEvent) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (chat && !e.shiftKey))) {
          e.preventDefault();
          this.run(cfg.actions[0].id);
        }
      },
      options: cfg.options.map((o) => ({
        key: o.id,
        label: o.label,
        isSelect: o.choices.length > 9,
        isChips: o.choices.length <= 9,
        value: this.opts[o.id],
        hint: (o.choices.find((c) => c.id === this.opts[o.id]) || { hint: '' }).hint || '',
        onSelect: (e: any) => this.setOpt(o.id, e.target.value),
        choices: o.choices.map((c) => {
          const on = this.opts[o.id] === c.id;
          return { key: c.id, label: c.label, on, bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)', border: on ? 'var(--e-text)' : 'var(--e-line)', onClick: () => this.setOpt(o.id, c.id) };
        }),
      })),
      actions: cfg.actions.map((a, i) => ({
        key: a.id,
        label: a.label,
        primary: i === 0,
        secondary: i > 0,
        onClick: () => this.run(a.id),
      })),
      examples: cfg.examples.map((ex, i) => ({ key: i, label: ex.label, onClick: () => this.useExample(i) })),
      hasExamples: cfg.examples.length > 0 && !chat,
      // robotColor (personas, persona): the colour of a persona's flat stand-in (BOT_GLYPH in the page) where its robot cannot be drawn.
      personas: (cfg.personas || []).map((p) => {
        const on = p.id === this.persona;
        return { key: p.id, label: p.label, blurb: p.blurb, robot: p.robot, robotColor: objectColor(p.robot), on, ring: on ? '0 0 0 2px var(--e-accent)' : 'none', bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', onClick: () => { this.persona = p.id; this.save(); this.changed(); } };
      }),
      persona: this.personaObj ? { label: this.personaObj.label, blurb: this.personaObj.blurb, robot: this.personaObj.robot, robotColor: objectColor(this.personaObj.robot) } : { label: '', blurb: '', robot: 'bot-reasoner', robotColor: objectColor('bot-reasoner') },
      starters: (this.personaObj?.starters || []).map((s, i) => ({ key: i, text: s, onClick: () => { this.input = s; this.changed(); } })),
      turns: turns.map((t, i) => ({ key: i, isUser: t.role === 'user', isBot: t.role === 'assistant', text: t.text })),
      hasTurns: turns.length > 0,
      noTurns: chat && !turns.length,
      onClearChat: () => { this.chats[this.persona] = []; this.changed(); },
      busy: this.busy,
      idle: !this.busy,
      status: this.status,
      onStop: () => this.stop(),
      error: this.error,
      hasError: !!this.error,
      notConnected: this.notConnected,
      connLabel: conn || 'No model connected',
      connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',
      onTestMode: () => { enableTestMode(); this.notConnected = false; this.changed(); },
      hasOutput: !!this.output && !chat,
      noOutput: !this.output && !chat && !this.busy,
      outputTitle: cfg.outputTitle,
      outputText: this.output ? this.output.text : '',
      outputMeta: this.output ? [this.output.model, this.output.ms ? (this.output.ms / 1000).toFixed(1) + 's' : '', this.output.cost != null ? '$' + this.output.cost.toFixed(4) : '', ago(this.output.at)].filter(Boolean).join(' \u00b7 ') : '',
      copyLabel: this.copied ? 'Copied' : 'Copy',
      onCopy: async () => { this.copied = await copyText(this.currentText()); this.changed(); setTimeout(() => { this.copied = false; this.changed(); }, 1500); },
      onDownload: () => downloadText(`${cfg.id}-${new Date().toISOString().slice(0, 10)}.md`, this.currentText(), 'text/markdown'),
      onSendToCoding: () => sendToAICoding(this.currentText()),
      hasFixes: fixes.length > 0,
      fixes,
      history: this.history.slice(0, 12).map((h) => ({ key: h.id, title: h.title, when: ago(h.at), onClick: () => this.restore(h.id) })),
      hasHistory: this.history.length > 0 && !chat,
      signals: this.signals.map((s) => ({ key: s.id, label: s.label, count: s.hits.length, color: sevColor[s.severity], where: s.hits.slice(0, 2).map((h) => `${h.path}:${h.line}`).join(', ') })),
      hasSignals: this.signals.length > 0,
      signalsTotal: this.signals.reduce((n, s) => n + s.hits.length, 0),
    };
  }
}
