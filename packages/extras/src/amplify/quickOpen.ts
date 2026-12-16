/**
 * extras/amplify/quickOpen.ts
 *
 * Quick open for Amplify Prompt (⌘K / Ctrl+K): a Spotlight-style palette over the project's files. Typing ranks
 * paths with a subsequence match that favours file-name hits, consecutive characters and short paths; the arrow
 * keys move, the right pane previews the highlighted file (first 400 lines), Enter adds or removes the file from the
 * prompt, ⌘/Ctrl+Enter adds it and closes, Escape closes.
 */
import type { XFile } from '../files';
import type { ProjectState } from '../project';
import { fmtTokens } from '../tokens';

/** Fuzzy score of `q` against `path` (0 = no match). */
export function fuzzyScore(q: string, path: string): number {
  if (!q) return 1;
  const p = path.toLowerCase();
  const name = p.slice(p.lastIndexOf('/') + 1);
  const s = q.toLowerCase().replace(/\s+/g, '');
  if (name.includes(s)) return 1000 - name.length + (name.startsWith(s) ? 200 : 0);
  if (p.includes(s)) return 600 - p.length / 4;
  let score = 0;
  let pi = 0;
  let run = 0;
  for (const ch of s) {
    const at = p.indexOf(ch, pi);
    if (at < 0) return 0;
    run = at === pi ? run + 1 : 0;
    score += 10 + run * 6 + (at > p.lastIndexOf('/') ? 4 : 0);
    pi = at + 1;
  }
  return score - p.length / 8;
}

export class QuickOpen {
  open = false;
  query = '';
  index = 0;

  constructor(private proj: ProjectState, private changed: () => void) {}

  results(): XFile[] {
    const files = this.proj.project ? this.proj.project.files : [];
    if (!this.query.trim()) return files.slice(0, 60);
    return files
      .map((f) => ({ f, s: fuzzyScore(this.query.trim(), f.path) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 60)
      .map((x) => x.f);
  }

  show(): void {
    this.open = true;
    this.query = '';
    this.index = 0;
    this.changed();
  }

  close(): void {
    this.open = false;
    this.changed();
  }

  toggle(path: string): void {
    this.proj.toggle(path);
  }

  onKey = (e: KeyboardEvent): void => {
    const list = this.results();
    if (e.key === 'ArrowDown') { e.preventDefault(); this.index = Math.min(list.length - 1, this.index + 1); this.changed(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.index = Math.max(0, this.index - 1); this.changed(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    else if (e.key === 'Enter' && list[this.index]) {
      e.preventDefault();
      const f = list[this.index];
      if (e.metaKey || e.ctrlKey) { if (!this.proj.selected.has(f.path)) this.proj.toggle(f.path); this.close(); }
      else this.toggle(f.path);
    }
  };

  view() {
    const list = this.open ? this.results() : [];
    const cur = list[Math.min(this.index, Math.max(0, list.length - 1))];
    const lines = cur ? cur.text.split('\n') : [];
    return {
      qoOpen: this.open,
      qoQuery: this.query,
      onQoQuery: (e: { target: { value: string } }) => { this.query = e.target.value; this.index = 0; this.changed(); },
      onQoKey: this.onKey,
      onQoClose: () => this.close(),
      onQuickOpen: () => this.show(),
      qoCount: list.length ? `${list.length} file${list.length === 1 ? '' : 's'}` : 'No matches',
      qoRows: list.map((f, i) => {
        const slash = f.path.lastIndexOf('/');
        const on = this.proj.selected.has(f.path);
        return {
          key: f.path, name: f.path.slice(slash + 1), dir: slash > 0 ? f.path.slice(0, slash) : '', tokens: fmtTokens(f.tokens),
          bg: i === this.index ? 'var(--e-blue-soft)' : 'transparent', mark: on ? '✓' : '', markBg: on ? 'var(--e-accent)' : 'transparent', markBorder: on ? 'var(--e-accent)' : 'var(--e-line-2)',
          onClick: () => { this.index = i; this.changed(); },
          onDouble: () => this.toggle(f.path),
        };
      }),
      qoHasPreview: !!cur,
      qoPreviewPath: cur ? cur.path : '',
      qoPreviewMeta: cur ? `${lines.length.toLocaleString()} lines · ${fmtTokens(cur.tokens)} tokens${this.proj.selected.has(cur.path) ? ' · in the prompt' : ''}` : '',
      qoPreviewCode: cur ? lines.slice(0, 400).join('\n') + (lines.length > 400 ? `\n… ${lines.length - 400} more lines` : '') : '',
      qoPreviewLang: cur ? cur.path : '',
      qoActionLabel: cur && this.proj.selected.has(cur.path) ? 'Remove from prompt' : 'Add to prompt',
      onQoAction: () => { if (cur) this.toggle(cur.path); },
    };
  }
}
