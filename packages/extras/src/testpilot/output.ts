/**
 * extras/testpilot/output.ts
 *
 * Splits TestPilot's answer into its parts while it is still streaming in:
 *   ## Plan                              a Markdown table of test cases
 *   ### FILE: <path> · <specialist id>   followed by one fenced code block: a test file
 *   ## Notes                             how to run them, packages to add, limits
 * A file whose closing fence has not arrived is returned with done = false, so the page can show the file being
 * written and which specialist is writing it. When the model ignores the format but still writes fenced blocks
 * with a path comment on their first line, those blocks become files too.
 * A revision (Refine, Cover the missed ones, Write the missing files) returns only the files it changes;
 * mergeResults() folds them into the previous result by path.
 */
import type { AgentId, GenFile, GenResult } from './types';

const AGENTS = new Set<string>(['unit', 'integration', 'e2e', 'performance', 'security', 'a11y', 'visual', 'mutation', 'contract', 'property']);
const HEAD = /^#{2,4}\s*FILE:\s*(.+?)\s*$/gm;

/** "tests/a.test.ts · unit" → path and specialist (the separator may be ·, •, | or an em dash, with spaces). */
function splitHead(s: string): { path: string; agent: AgentId | '' } {
  const [p, a] = s.split(/\s+[·•|—]\s+/);
  const path = (p || '').replace(/[`*"]/g, '').trim();
  const agent = (a || '').replace(/[`*()]/g, '').trim().toLowerCase();
  return { path, agent: AGENTS.has(agent) ? (agent as AgentId) : '' };
}

/** The first fenced block of `body`: its language, its code so far, and whether it closed. */
function fenceOf(body: string): { fence: string; code: string; done: boolean } | null {
  const open = /```([\w+#.-]*)[^\n]*\n/.exec(body);
  if (!open) return null;
  const rest = body.slice(open.index + open[0].length);
  const close = /(^|\n)```[ \t]*(\n|$)/.exec(rest);
  return { fence: open[1] || '', code: close ? rest.slice(0, close.index) : rest.replace(/\n`{1,2}$/, ''), done: !!close };
}

export function parseOutput(raw: string, final: boolean): GenResult {
  const text = raw.replace(/\r\n/g, '\n');
  const heads: { idx: number; end: number; head: string }[] = [];
  for (const m of text.matchAll(HEAD)) heads.push({ idx: m.index || 0, end: (m.index || 0) + m[0].length, head: m[1] });
  const notesAt = (() => {
    const all = [...text.matchAll(/^#{2,3}\s*Notes\b.*$/gim)];
    const last = all.length ? all[all.length - 1] : null;
    return last && (!heads.length || (last.index || 0) > heads[heads.length - 1].idx) ? last.index || -1 : -1;
  })();
  const files: GenFile[] = [];
  heads.forEach((h, i) => {
    const stop = i + 1 < heads.length ? heads[i + 1].idx : notesAt > h.idx ? notesAt : text.length;
    const { path, agent } = splitHead(h.head);
    const f = fenceOf(text.slice(h.end, stop));
    if (path) files.push({ path, agent, fence: f ? f.fence : '', code: f ? f.code : '', done: !!(f && f.done) });
  });
  // Fallback: fenced blocks that start with a path comment ("// tests/cart.test.ts", "# tests/test_cart.py").
  if (!heads.length) {
    for (const m of text.matchAll(/```([\w+#.-]*)[^\n]*\n(?:\/\/|#|--)\s*([\w./@-]+\.[a-z]{1,5})\s*\n([\s\S]*?)(\n```|$)/g)) {
      files.push({ path: m[2], agent: '', fence: m[1] || '', code: m[3], done: m[4] === '\n```' });
    }
  }
  const planEnd = heads.length ? heads[0].idx : notesAt >= 0 ? notesAt : text.length;
  const plan = text.slice(0, planEnd).replace(/^#{1,3}\s*Plan\s*\n/im, '').trim();
  const notes = notesAt >= 0 ? text.slice(notesAt).replace(/^#{2,3}\s*Notes[^\n]*\n?/i, '').trim() : '';
  return { plan: heads.length || /\|/.test(plan) ? plan : '', files, notes, truncated: final && files.some((f) => !f.done) };
}

/** Folds a revision into the previous result: changed files replace theirs, new ones are added. With `append` (the
 *  next batch of one run) the plan rows and notes of both are kept; otherwise the newer plan and notes win. */
export function mergeResults(prev: GenResult, next: GenResult, append = false): GenResult {
  const files = prev.files.map((f) => next.files.find((n) => n.path === f.path) || f);
  for (const n of next.files) if (!prev.files.some((f) => f.path === n.path)) files.push(n);
  if (!append) return { plan: next.plan || prev.plan, files, notes: next.notes || prev.notes, truncated: next.truncated };
  const rows = next.plan.split('\n').filter((l) => /^\s*\|/.test(l) && !/^\s*\|\s*target\s*\|/i.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l));
  const plan = !prev.plan ? next.plan : rows.length ? `${prev.plan.replace(/\s+$/, '')}\n${rows.join('\n')}` : prev.plan;
  const seen = new Set(prev.notes.split('\n').map((l) => l.trim()));
  const extra = next.notes.split('\n').filter((l) => l.trim() && !seen.has(l.trim()) && !(prev.notes && /^-\s*Run:/i.test(l.trim())));
  return { plan, files, notes: [prev.notes, ...extra].filter(Boolean).join('\n'), truncated: next.truncated };
}

/** A result back in the answer format: used as the assistant turn of a revision, and for "Copy all". */
export function renderResult(r: GenResult): string {
  return [
    r.plan ? `## Plan\n${r.plan}` : '',
    ...r.files.map((f) => `### FILE: ${f.path}${f.agent ? ' · ' + f.agent : ''}\n\`\`\`${f.fence}\n${f.code.replace(/\n+$/, '')}\n\`\`\``),
    r.notes ? `## Notes\n${r.notes}` : '',
  ].filter(Boolean).join('\n\n');
}

/** Test cases listed in the plan table (rows after the header and the separator). */
export function planRows(plan: string): { target: string; name: string; kind: string }[] {
  return plan.split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
    .filter((c) => c.length >= 2 && !/^-+$/.test(c[0].replace(/:/g, '')) && !/^target$/i.test(c[0]))
    .map((c) => ({ target: c[0].replace(/`/g, ''), name: c[1], kind: (c[2] || '').toLowerCase() }));
}
