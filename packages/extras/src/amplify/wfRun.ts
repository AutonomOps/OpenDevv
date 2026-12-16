/**
 * extras/amplify/wfRun.ts
 *
 * Amplify Prompt's side of Workflows:
 *   - a hand-off from the Workflows page: the prompt for this project's stack (branches), files by path, folder, glob
 *     and OpenDevv-Graph query, paths the project lacks (listed, the rest continues), the model budget, the automation
 *     level (semi copies the prompt, full sends it to AI Coding), and follow-up steps run one after another;
 *   - "on open" triggers: workflows that offer themselves when this project opens.
 */
import { copyText, openTool, sendToAICoding } from '../state';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { loadWorkflows, saveWorkflows } from '../workspace/workflows';
import { graphFiles, onOpenWorkflows, pickBranch, resolveFiles, stacksOf } from '../workspace/workflowTools';
import type { AmplifyController } from './controller';
import { PROMPT_FORMATS, type PromptFormat } from './format';
import { CONTEXT_BUDGETS } from '../tokens';

export interface HandoffStep {
  title: string;
  text: string;
}

/** The hand-off written by the Workflows page (older pages only wrote name, instructions, files, decorators, format). */
export interface WorkflowHandoff {
  id?: string;
  name: string;
  instructions: string;
  files?: string[];
  decorators?: string[];
  format?: string;
  steps?: HandoffStep[];
  branches?: { stack: string; text: string }[];
  graph?: string;
  automation?: 'manual' | 'semi' | 'full';
  budget?: string;
}

export class WorkflowRunner {
  /** The running multi-step workflow, or null. */
  run: { name: string; steps: HandoffStep[]; index: number; branch: string } | null = null;
  missing: string[] = [];
  suggest: { id: string; name: string }[] = [];

  constructor(private c: AmplifyController, private changed: () => void) {}

  /** Applies a hand-off to the loaded project. */
  async start(h: WorkflowHandoff): Promise<void> {
    const c = this.c;
    const p = c.proj.project;
    const paths = p ? p.files.map((f) => f.path) : [];
    const branches = (Array.isArray(h.branches) ? h.branches : []).map((b, i) => ({ id: String(i), stack: String(b.stack || ''), instructions: String(b.text || '') }));
    const br = pickBranch({ branches }, stacksOf(p));
    c.instructions = String((br ? br.instructions : h.instructions) || '');
    const format = PROMPT_FORMATS.some((x) => x.id === h.format) ? (h.format as PromptFormat) : c.prefs.format;
    const budget = h.budget && CONTEXT_BUDGETS.some((b) => b.id === h.budget) ? h.budget : c.prefs.budget;
    c.setPrefs({ decorators: Array.isArray(h.decorators) ? h.decorators : [], format, budget });
    const r = resolveFiles(paths, Array.isArray(h.files) ? h.files : []);
    let sel = r.matched;
    let graphNote = '';
    if (p && h.graph && h.graph.trim()) {
      try {
        const g = await graphFiles(p, h.graph);
        sel = [...new Set([...sel, ...g.files])];
        graphNote = g.note;
      } catch {
        graphNote = 'OpenDevv-Graph could not index this project.';
      }
    }
    c.proj.selected = new Set(sel);
    this.missing = r.missing;
    const steps = Array.isArray(h.steps) ? h.steps.filter((s) => s && String(s.text || '').trim()) : [];
    this.run = steps.length ? { name: h.name, steps: [{ title: 'Main prompt', text: c.instructions }, ...steps], index: 0, branch: br ? br.stack : '' } : null;
    const extra = [br ? `prompt for ${br.stack}` : '', r.missing.length ? `${r.missing.length} path${r.missing.length === 1 ? '' : 's'} not found` : '', graphNote].filter(Boolean).join(' · ');
    c.toast(`Applied workflow "${h.name}"${extra ? ' · ' + extra : ''}`);
    this.changed();
    if (h.automation === 'semi') {
      const ok = await copyText(c.prompt().text).catch(() => false);
      c.toast(ok ? 'Workflow applied and the prompt copied' : 'Workflow applied. Press Copy to copy the prompt (the clipboard needs a click here).');
    } else if (h.automation === 'full') {
      sendToAICoding(c.prompt().text);
    }
  }

  /** Workflows with an "on open" trigger for this project (shown as a suggestion; nothing runs by itself). */
  checkTriggers(): void {
    const p = this.c.proj.project;
    if (!p || this.run) return;
    this.suggest = onOpenWorkflows(loadWorkflows(), p.name).slice(0, 3).map((w) => ({ id: w.id, name: w.name }));
  }

  go(delta: number): void {
    const r = this.run;
    if (!r) return;
    const i = Math.max(0, Math.min(r.steps.length - 1, r.index + delta));
    if (i === r.index) return;
    // Keep edits to the current step when moving on.
    r.steps[r.index] = { ...r.steps[r.index], text: this.c.instructions };
    r.index = i;
    this.c.instructions = r.steps[i].text;
    this.c.toast(`Step ${i + 1} of ${r.steps.length}: ${r.steps[i].title || 'next prompt'}`);
    this.changed();
  }

  view() {
    const r = this.run;
    const step = r ? r.steps[r.index] : null;
    return {
      wfRunOn: !!r,
      wfRunName: r ? r.name : '',
      wfRunStep: r && step ? `Step ${r.index + 1} of ${r.steps.length} · ${step.title || 'Prompt'}${r.branch && r.index === 0 ? ' · ' + r.branch : ''}` : '',
      wfRunDots: r ? r.steps.map((s, i) => ({ key: String(i), bg: i < r.index ? 'var(--e-green)' : i === r.index ? 'var(--e-accent)' : 'var(--e-line-2)', label: s.title || `Step ${i + 1}` })) : [],
      wfRunHasNext: !!r && r.index < r.steps.length - 1,
      wfRunHasPrev: !!r && r.index > 0,
      onWfRunNext: () => this.go(1),
      onWfRunPrev: () => this.go(-1),
      onWfRunSend: () => sendToAICoding(this.c.prompt().text),
      onWfRunClose: () => { this.run = null; this.changed(); },
      wfMissingOn: this.missing.length > 0,
      wfMissingText: this.missing.length ? `Not in this project, skipped: ${this.missing.slice(0, 6).join(', ')}${this.missing.length > 6 ? ` and ${this.missing.length - 6} more` : ''}` : '',
      onWfMissingClose: () => { this.missing = []; this.changed(); },
      wfSuggestOn: this.suggest.length > 0,
      wfSuggest: this.suggest.map((s) => ({ key: s.id, name: s.name, onApply: () => { this.suggest = []; this.c.plus.applyWorkflow(s.id); this.changed(); } })),
      onWfSuggestClose: () => { this.suggest = []; this.changed(); },
      canCompareClipboard: this.c.proj.files.length > 0,
      onCompareClipboard: () => this.compareClipboard(),
    };
  }

  /** File Compare on the first selected file (left) and the clipboard (right), e.g. a model's answer. */
  async compareClipboard(): Promise<void> {
    const f = this.c.proj.files[0];
    if (!f) return this.c.toast('Select a file first.');
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return this.c.toast('The browser blocked reading the clipboard. Paste into File Compare instead.');
    }
    if (!text.trim()) return this.c.toast('The clipboard is empty.');
    // A fenced answer: compare only the code inside the first fence.
    const fence = /```[\w-]*\n([\s\S]*?)```/.exec(text);
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: f.text, right: fence ? fence[1].replace(/\n$/, '') : text, leftName: f.path, rightName: 'Clipboard', at: Date.now() }));
    openTool('compare');
  }
}

/** Counts a use for a workflow applied from Amplify's own menu (the Workflows page counts its own). */
export function countUse(id: string): void {
  const list = loadWorkflows();
  saveWorkflows(list.map((w) => (w.id === id ? { ...w, uses: w.uses + 1, lastUsed: Date.now() } : w)));
}
