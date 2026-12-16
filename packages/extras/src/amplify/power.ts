/**
 * extras/amplify/power.ts
 *
 * Pure helpers behind Amplify Prompt's checks and tools. No DOM and no storage, so amplifySelfTest() can pin them:
 *   lintInstructions   vague verbs, no output format, no constraints, no finish line, very short, no files
 *   promptScore        clarity, context and constraints (0-100 each) with the fixes that would raise them
 *   trimToFit          the files to drop to get under a token limit (pinned files stay, least relevant go first)
 *   splitInTwo         two prompts of about equal size, keeping folders together
 *   symbolsOf / sliceText / mentionedSymbols   top-level functions and classes of a file (OpenDevv-Graph parsers), the
 *                      file cut down to some of them, and the symbols an instruction names
 *   colorSegments      the preview split into coloured runs (XML tags, Markdown headings, JSON keys, headers)
 *   lineChanges        lines added and removed between two prompts
 *   costRows           the prompt's input cost on common models (list prices from opendevv/harness/pricing.ts)
 *   connectionBudget   the budget class that fits the connected model
 *   duplicateGroups    selected files with identical contents
 *   reconcile          remembered paths matched against a project read again (kept, moved, missing)
 */
import { parseFile } from '../../../graph/src/parse';
import { MODEL_LABEL, priceOf } from '../../../providers/src/pricing';
import type { XFile } from '../files';
import type { PromptFormat } from './format';

/* ───────────── lint and score ───────────── */

export interface LintIssue {
  id: 'vague' | 'format' | 'constraints' | 'finish' | 'short' | 'files' | 'pronoun';
  text: string;
  /** What the fix button does: append a sentence, run smart select, or ask for acceptance criteria. */
  fix?: { label: string; kind: 'append' | 'smart' | 'criteria'; text?: string };
}

export interface LintContext {
  files: number;
  testCommand: string;
  criteria: string;
}

const VAGUE = ['improve', 'better', 'clean up', 'fix it', 'make it work', 'look at', 'handle', 'deal with', 'enhance', 'optimize', 'optimise', 'tweak'];
const HAS_FORMAT = /\b(return|output|respond|reply|format|show me|list|table|json|diff|patch|full files?|complete files?|code blocks?|markdown|bullets?|checklist|summary)\b/i;
const HAS_CONSTRAINT = /\b(must|should not|shouldn't|don't|do not|without|keep|only|avoid|never|limit|at most|no more than|unchanged|backwards?[- ]compatible|stay)\b/i;
const HAS_CHECK = /\b(tests?|verify|acceptance|done when|expect(ed)?|should pass|criteria)\b/i;

/** Problems in the instructions that usually cost a round trip with the model, each with a fix where one is mechanical. */
export function lintInstructions(text: string, c: LintContext): LintIssue[] {
  const t = String(text || '').trim();
  if (!t) return [];
  const out: LintIssue[] = [];
  const words = t.split(/\s+/).filter(Boolean).length;
  const lower = t.toLowerCase();
  const vague = VAGUE.filter((v) => new RegExp(`\\b${v.replace(/ /g, '\\s+')}\\b`).test(lower)).slice(0, 2);
  for (const v of vague) out.push({ id: 'vague', text: `\u201c${v}\u201d is vague: say what should change and how you will know it worked.` });
  if (/^(it|this|that|they|these)\b/i.test(t)) out.push({ id: 'pronoun', text: `Starts with \u201c${t.split(/\s+/)[0]}\u201d: name the thing you mean.` });
  if (words < 8) out.push({ id: 'short', text: 'Very short: one or two more sentences of context usually save a round trip.' });
  if (!HAS_FORMAT.test(t)) out.push({ id: 'format', text: 'No output format: say what you want back (complete files, a diff, a list).', fix: { label: 'Ask for complete files', kind: 'append', text: 'Return the complete contents of every file you change, each in its own code block.' } });
  if (!HAS_CONSTRAINT.test(t)) out.push({ id: 'constraints', text: 'No constraints: say what must not change.', fix: { label: 'Add a constraint', kind: 'append', text: 'Do not change behaviour outside these files and keep public APIs stable.' } });
  if (!c.testCommand.trim() && !c.criteria.trim() && !HAS_CHECK.test(t)) out.push({ id: 'finish', text: 'No finish line: add a test command or acceptance criteria.', fix: { label: 'Write criteria', kind: 'criteria' } });
  if (c.files === 0) out.push({ id: 'files', text: 'No files selected: the model will guess at your code.', fix: { label: 'Smart select', kind: 'smart' } });
  return out;
}

export interface PromptScore {
  total: number;
  clarity: number;
  context: number;
  constraints: number;
}

/** 0-100 per dimension from the lint result and the prompt's parts; the total is their average. */
export function promptScore(text: string, issues: LintIssue[], o: { files: number; maps: boolean; overBudget: boolean; mentionsFiles: boolean }): PromptScore {
  if (!String(text || '').trim()) return { total: 0, clarity: 0, context: 0, constraints: 0 };
  const has = (id: LintIssue['id']) => issues.filter((i) => i.id === id).length;
  const clarity = Math.max(0, 100 - 20 * has('vague') - 25 * has('short') - 10 * has('pronoun'));
  let context = o.files ? 70 + (o.maps ? 15 : 0) + (o.mentionsFiles ? 15 : 0) : 15;
  if (o.overBudget) context -= 30;
  const constraints = 25 + (has('format') ? 0 : 25) + (has('constraints') ? 0 : 25) + (has('finish') ? 0 : 25);
  const c = Math.max(0, Math.min(100, context));
  return { total: Math.round((clarity + c + constraints) / 3), clarity, context: c, constraints };
}

/* ───────────── budget: trim and split ───────────── */

/**
 * Paths to drop so the files fit `limit` tokens: never pinned files; first the least relevant, then the largest.
 * The result may not be enough when pinned files alone pass the limit (the caller says so).
 */
export function trimToFit(files: { path: string; tokens: number }[], limit: number, o: { pinned: Set<string>; relevance: Map<string, number> }): string[] {
  let total = files.reduce((n, f) => n + f.tokens, 0);
  if (total <= limit) return [];
  const cands = files.filter((f) => !o.pinned.has(f.path)).sort((a, b) => (o.relevance.get(a.path) ?? 0) - (o.relevance.get(b.path) ?? 0) || b.tokens - a.tokens);
  const drop: string[] = [];
  for (const f of cands) {
    if (total <= limit) break;
    drop.push(f.path);
    total -= f.tokens;
  }
  return drop;
}

/** Two groups of about equal size; files of one folder stay together unless a folder alone is over half. */
export function splitInTwo(files: { path: string; tokens: number }[]): [string[], string[]] {
  const total = files.reduce((n, f) => n + f.tokens, 0);
  const groups = new Map<string, { path: string; tokens: number }[]>();
  for (const f of files) {
    const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '.';
    const g = groups.get(dir) || [];
    g.push(f);
    groups.set(dir, g);
  }
  // A folder larger than half the prompt is split file by file.
  const units: { paths: string[]; tokens: number }[] = [];
  for (const g of groups.values()) {
    const t = g.reduce((n, f) => n + f.tokens, 0);
    if (t > total / 2) g.forEach((f) => units.push({ paths: [f.path], tokens: f.tokens }));
    else units.push({ paths: g.map((f) => f.path), tokens: t });
  }
  units.sort((a, b) => b.tokens - a.tokens);
  const a: string[] = [];
  const b: string[] = [];
  let ta = 0;
  let tb = 0;
  for (const u of units) {
    if (ta <= tb) {
      a.push(...u.paths);
      ta += u.tokens;
    } else {
      b.push(...u.paths);
      tb += u.tokens;
    }
  }
  const order = new Map(files.map((f, i) => [f.path, i]));
  const byOrder = (x: string, y: string) => (order.get(x) ?? 0) - (order.get(y) ?? 0);
  return [a.sort(byOrder), b.sort(byOrder)];
}

/* ───────────── symbols: chunking and slicing ───────────── */

export interface FileSymbol {
  name: string;
  kind: string;
  line: number;
  end: number;
}

/** Top-level functions, classes, components and routes of a file, in file order (OpenDevv-Graph's parsers). */
export function symbolsOf(path: string, text: string): FileSymbol[] {
  try {
    return parseFile(path, text)
      .symbols.filter((s) => !s.owner && s.end >= s.line && s.line > 0)
      .map((s) => ({ name: s.name, kind: s.kind, line: s.line, end: s.end }))
      .sort((a, b) => a.line - b.line);
  } catch {
    return [];
  }
}

/** The comment marker for omitted lines in a language ('' when the language has none we can rely on). */
function commentFor(path: string): string {
  if (/\.(py|rb|sh|ya?ml|toml|r|pl)$/i.test(path)) return '# ';
  if (/\.(m?[jt]sx?|java|kt|go|rs|cs|c|cc|cpp|h|hpp|swift|scala|php|dart|zig|css|scss)$/i.test(path)) return '// ';
  if (/\.sql$/i.test(path)) return '-- ';
  return '';
}

/**
 * The file cut down to the chosen symbols: the lines before the first symbol (imports, constants) stay, every chosen
 * symbol stays whole, and each gap becomes one comment line saying how many lines were left out.
 */
export function sliceText(path: string, text: string, keep: FileSymbol[]): string {
  if (!keep.length) return text;
  const lines = text.split('\n');
  const all = symbolsOf(path, text);
  const headEnd = all.length ? all[0].line - 1 : 0;
  const ranges = [{ line: 1, end: headEnd }, ...keep.map((k) => ({ line: k.line, end: k.end }))]
    .filter((r) => r.end >= r.line)
    .sort((a, b) => a.line - b.line);
  const merged: { line: number; end: number }[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.line <= last.end + 1) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  const c = commentFor(path);
  const out: string[] = [];
  let at = 1;
  for (const r of merged) {
    if (r.line > at) out.push(`${c}\u2026 ${r.line - at} line${r.line - at === 1 ? '' : 's'} left out \u2026`);
    out.push(...lines.slice(r.line - 1, r.end));
    at = r.end + 1;
  }
  if (at <= lines.length) out.push(`${c}\u2026 ${lines.length - at + 1} line${lines.length - at + 1 === 1 ? '' : 's'} left out \u2026`);
  return out.join('\n');
}

/** Identifier-like words of a text, lower case. */
const identWords = (s: string) => new Set((String(s || '').match(/[A-Za-z_$][A-Za-z0-9_$]{2,}/g) || []).map((w) => w.toLowerCase()));

/** The symbols an instruction names: exactly (useCart) or by all the words of a compound name (use cart → useCart). */
export function mentionedSymbols(syms: FileSymbol[], instructions: string): FileSymbol[] {
  const exact = identWords(instructions);
  const words = new Set(String(instructions || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1));
  return syms.filter((s) => {
    const n = s.name.toLowerCase();
    if (exact.has(n)) return true;
    const parts = s.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
    return parts.length > 1 && parts.every((p) => words.has(p));
  });
}

/* ───────────── preview colours and changes ───────────── */

export interface Segment {
  t: string;
  c: string;
}

const C = { tag: '#8FB2FF', head: '#FFD166', key: '#7CF2B0', text: '#C9D3E6' };

/** The preview text as coloured runs for the dark prompt panel. Runs of plain text are merged. */
export function colorSegments(text: string, format: PromptFormat): Segment[] {
  const re =
    format === 'xml' ? /<\/?[a-z_]+(?:\s[^>\n]*)?>/g
    : format === 'markdown' ? /^#{1,6} .*$|^`{3,4}.*$/gm
    : format === 'json' || format === 'gemini' ? /"(?:[^"\\\n]|\\.)*"(?=\s*:)/g
    : format === 'compact' ? /^(?:FILES|TASK|REPO)$|^# .*$/gm
    : format === 'plain' ? /^(?:FILE MAP|INSTRUCTIONS|REPO MAP)$|^===== .* =====$/gm
    : /\{\{[^}\n]+\}\}/g;
  const color = format === 'markdown' || format === 'compact' || format === 'plain' ? C.head : format === 'json' || format === 'gemini' ? C.key : C.tag;
  const out: Segment[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ t: text.slice(at, i), c: C.text });
    out.push({ t: m[0], c: color });
    at = i + m[0].length;
    if (out.length > 1200) break; // the preview is capped anyway; keep the DOM small
  }
  if (at < text.length) out.push({ t: text.slice(at), c: C.text });
  return out;
}

/** Lines added and removed between two texts (a multiset comparison, fast on long prompts). */
export function lineChanges(before: string, after: string): { added: number; removed: number } {
  const count = new Map<string, number>();
  for (const l of before.split('\n')) count.set(l, (count.get(l) || 0) + 1);
  let added = 0;
  for (const l of after.split('\n')) {
    const n = count.get(l) || 0;
    if (n > 0) count.set(l, n - 1);
    else added++;
  }
  let removed = 0;
  count.forEach((n) => (removed += n));
  return { added, removed };
}

/* ───────────── cost and the connected model ───────────── */

/** Models the cost row compares (list prices, input side only). */
export const COST_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'gpt-6.2-sol', 'gemini-3.1-pro-preview', 'deepseek-flash'];

/** Input cost of `tokens` on each model in COST_MODELS (and the connected model first when it has a price). */
export function costRows(tokens: number, connected?: string): { id: string; label: string; usd: number; text: string; mine: boolean }[] {
  const ids = [...new Set([...(connected && priceOf(connected) ? [connected] : []), ...COST_MODELS])];
  return ids.map((id) => {
    const p = priceOf(id) || [0, 0];
    const usd = (tokens * p[0]) / 1e6;
    return { id, label: (MODEL_LABEL as Record<string, string>)[id] || id, usd, text: usd === 0 ? '$0' : usd < 0.01 ? '<$0.01' : '$' + usd.toFixed(usd < 1 ? 3 : 2), mine: id === connected };
  });
}

/**
 * The budget class for the connected model, by size class (names change faster than window sizes): local servers
 * 32K, Haiku 4.5 200K, mini and nano models 400K, everything else the 1M frontier class.
 */
export function connectionBudget(model: string, provider: string): string {
  if (/^(ollama|llamacpp|lmstudio)$/.test(provider)) return 'local';
  if (/haiku-4-5/.test(model)) return 'haiku';
  if (/\b(mini|nano)\b|-(mini|nano)/.test(model)) return 'mini';
  return 'frontier';
}

/* ───────────── conflicts and reloads ───────────── */

/** Groups of selected files with identical, non-empty contents. */
export function duplicateGroups(files: XFile[]): string[][] {
  const by = new Map<string, string[]>();
  for (const f of files) {
    if (!f.text.trim()) continue;
    const g = by.get(f.text) || [];
    g.push(f.path);
    by.set(f.text, g);
  }
  return [...by.values()].filter((g) => g.length > 1);
}

/**
 * Remembered paths against the project as it is now: kept when the path exists, moved when exactly one file with the
 * same name exists elsewhere, missing otherwise.
 */
export function reconcile(paths: string[], now: string[]): { keep: string[]; moved: { from: string; to: string }[]; missing: string[] } {
  const have = new Set(now);
  const byName = new Map<string, string[]>();
  for (const p of now) {
    const n = p.slice(p.lastIndexOf('/') + 1);
    byName.set(n, [...(byName.get(n) || []), p]);
  }
  const keep: string[] = [];
  const moved: { from: string; to: string }[] = [];
  const missing: string[] = [];
  for (const p of paths) {
    if (have.has(p)) keep.push(p);
    else {
      const cands = (byName.get(p.slice(p.lastIndexOf('/') + 1)) || []).filter((x) => !paths.includes(x));
      if (cands.length === 1) moved.push({ from: p, to: cands[0] });
      else missing.push(p);
    }
  }
  return { keep, moved, missing };
}
