/**
 * opendevv-graph/refactor.ts
 *
 * Renaming a symbol everywhere, safely. rename() in api.ts lists where the graph sees the symbol (definition, calls,
 * renders, heritage, imports) with a confidence per site; this module turns that into exact line edits, writes them
 * and can take them back.
 *
 *   planRename   1. graph edits: each site rename() reports, edited with replaceWord (whole words only, never inside
 *                   strings or comments, but inside template / f-string / #{} / \( ) interpolations, which are code);
 *                2. text edits (lower confidence): other whole-word references in the files that define or import
 *                   the symbol, which the graph does not model as calls (type annotations, export lists, shorthand
 *                   properties, re-exports). A method only gets text edits inside its own class;
 *                3. mentions: other files that contain the name but have no relation to the symbol are listed, not
 *                   edited (dynamic dispatch, string keys, configuration);
 *                4. refusals: an invalid or reserved name, a name that already exists in a touched file (a
 *                   definition or an import), or a class that already has a member with the new name.
 *   applyRename  checks every planned line against the files first and writes nothing when one changed since the
 *                preview (status 'stale'); then writes file by file and, when a write fails, restores the files it
 *                already wrote (status 'failed', with the failed and unattempted files). Returns undo entries.
 *   undoRename   restores the files of an applied rename, skipping any file edited again since.
 *
 * It reads lines, not a syntax tree: a statement split across lines is handled line by line and strings that span
 * lines are not tracked. The summary always says what was not checked.
 */
import type { CodeGraph } from './indexer';
import type { GraphNode } from './types';
import { findSymbols, rename } from './api';

export interface RenameEdit {
  file: string;
  line: number;
  kind: string;
  confidence: number;
  /** 'graph': a site the graph resolved; 'text': a whole-word reference in a related file. */
  source: 'graph' | 'text';
  before: string;
  after: string;
}
export interface RenamePlan {
  ok: boolean;
  error: string;
  symbol: string;
  symbolName: string;
  from: string;
  to: string;
  edits: RenameEdit[];
  skipped: { file: string; line: number; why: string }[];
  /** Files that mention the old name without a relation to the symbol (not edited). */
  mentions: { file: string; line: number }[];
  files: string[];
}
export interface FileIO {
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
}
export interface UndoEntry {
  file: string;
  before: string;
  after: string;
}
export interface RenameApplied {
  status: 'applied' | 'stale' | 'failed';
  written: string[];
  lines: number;
  stale: { file: string; line: number }[];
  failed: string[];
  unattempted: string[];
  error: string;
  undo: UndoEntry[];
}

/* ───────────── language modes ───────────── */

interface Mode {
  slash: boolean; // // and /* */ comments
  hash: boolean; // # comments
  backtick: boolean; // `…` strings (JS templates, Go raw strings)
  charQuote: boolean; // '…' is a one-character literal (Rust lifetimes are code)
  dollarIdent: boolean; // "$name" interpolates an identifier (Kotlin, Dart, Groovy)
  dollarBrace: boolean; // "${expr}" in double quotes (Kotlin, Dart, Groovy, PHP, shell)
  hashBrace: boolean; // "#{expr}" in double quotes (Ruby, Crystal, CoffeeScript, Elixir)
  fString: boolean; // f"…{expr}…" (Python) and $"…{expr}…" (C#)
  swift: boolean; // "\(expr)"
  template: boolean; // `…${expr}…` (JavaScript and TypeScript)
  php: boolean; // #[Attribute] is code
  jsx: boolean; // text between JSX tags is prose
}
const EXT = (p: string): string => (p.match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || '';
export function modeOf(path: string): Mode {
  const e = EXT(path);
  const js = /^(m?[jt]sx?|cjs|mts|cts|vue|svelte|astro)$/.test(e);
  const hashLang = /^(py|pyi|rb|sh|bash|zsh|r|pl|pm|ya?ml|toml|ex|exs|cr|nim|coffee|ps1|jl|tcl)$/.test(e);
  return {
    slash: !hashLang || e === 'php',
    hash: hashLang || e === 'php',
    backtick: js || e === 'go',
    charQuote: /^(rs|c|h|cc|cpp|cxx|hpp|hh|java|cs|go|kt|kts|scala|zig|m|mm|swift)$/.test(e),
    dollarIdent: /^(kt|kts|dart|groovy|gradle)$/.test(e),
    dollarBrace: /^(kt|kts|dart|groovy|gradle|php|sh|bash|zsh)$/.test(e),
    hashBrace: /^(rb|cr|coffee|ex|exs)$/.test(e),
    fString: /^(py|pyi|cs)$/.test(e),
    swift: e === 'swift',
    template: js,
    php: e === 'php',
    jsx: /^(jsx|tsx|astro|vue|svelte)$/.test(e),
  };
}

/** State carried between lines of one file (block comments). */
export interface ScanState {
  block: boolean;
}

/**
 * Replaces whole-word occurrences of `from` on one line, in code only. `member` also renames after a dot
 * (obj.name); without it a dot before the name means someone else's property and is left alone. `::` is always
 * allowed (Rust and C++ paths, PHP statics).
 */
export function replaceWord(line: string, from: string, to: string, member: boolean, mode: Mode | string = '', st: ScanState = { block: false }): { text: string; count: number } {
  const m = typeof mode === 'string' ? modeOf(mode || 'x.ts') : mode;
  let out = '';
  let count = 0;
  const n = line.length;
  /** Whole-word match of `from` at i in code? */
  const hit = (i: number): boolean => {
    if (!line.startsWith(from, i)) return false;
    const prev = i > 0 ? line[i - 1] : '';
    const next = line[i + from.length] || '';
    if (/[\w$]/.test(prev) || /[\w$]/.test(next)) return false;
    if (prev === '.' && !member && !(line[i - 2] === '.' && line[i - 3] === '.')) return false; // spread ...name is fine
    // JSX text: after a tag's ">" and before the next "<", with no code in between (<p>call name now</p>)
    if (m.jsx) {
      // text runs from a tag's ">" (or the "}" of an expression container) to the next "<" or "{"
      const gt = line.lastIndexOf('>', i);
      const cb = line.lastIndexOf('}', i);
      const start = Math.max(gt, cb);
      const rest = line.slice(i + from.length);
      const stop = rest.search(/[<{]/);
      // expression containers in attributes ({() => x}) may hold > characters: blank them before testing for a tag
      let head = line.slice(0, gt + 1);
      for (let k = 0; k < 3; k++) head = head.replace(/\{[^{}]*\}/g, '{}');
      const tagBefore = start === gt && gt >= 0 && /<\/?[A-Za-z][\w.:-]*(\s[^<>]*)?\/?>$/.test(head);
      if (start >= 0 && stop >= 0 && (tagBefore || start === cb) && !/[{}()=;]/.test(line.slice(start + 1, i)) && !/[()=;}]/.test(rest.slice(0, stop)) && (tagBefore || /<\/?[A-Za-z]/.test(line.slice(0, start)))) return false;
    }
    return true;
  };
  /** JavaScript shorthand property ({ name } or { a, name }): keep the key, rename the value. */
  const shorthand = (i: number): boolean => {
    if (!m.template || /^\s*import\b/.test(line) || /^\s*export\s+(type\s+)?\{/.test(line) || /\brequire\s*\(/.test(line)) return false;
    const b = line.slice(0, i).trimEnd();
    const a = line.slice(i + from.length).trimStart();
    return (b.endsWith('{') || b.endsWith(',')) && (a.startsWith(',') || a.startsWith('}')) && !b.endsWith('...');
  };
  const put = (i: number): void => {
    out += shorthand(i) ? `${from}: ${to}` : to;
    count++;
  };
  /** Code from i until the matching closer; returns the index after the closer. Renames inside. */
  const code = (i: number, close: string, open: string): number => {
    let depth = 1;
    while (i < n) {
      const ch = line[i];
      if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        out += ch;
        return i + 1;
      }
      if (hit(i)) {
        out += to;
        count++;
        i += from.length;
        continue;
      }
      out += ch;
      i++;
    }
    return i;
  };
  let i = 0;
  while (i < n) {
    if (st.block) {
      const end = line.indexOf('*/', i);
      if (end < 0) {
        out += line.slice(i);
        return { text: out, count };
      }
      out += line.slice(i, end + 2);
      i = end + 2;
      st.block = false;
      continue;
    }
    const ch = line[i];
    if (m.slash && ch === '/' && line[i + 1] === '/') return { text: out + line.slice(i), count };
    if (m.slash && ch === '/' && line[i + 1] === '*') {
      st.block = true;
      out += '/*';
      i += 2;
      continue;
    }
    if (m.hash && ch === '#' && !(m.hashBrace && line[i + 1] === '{') && !(m.php && line[i + 1] === '[')) return { text: out + line.slice(i), count };
    // a one-character literal ('a', '\n'); anything else after ' is code in these languages (Rust lifetimes)
    if (ch === "'" && m.charQuote) {
      const lit = /^'(\\.|[^\\'])'/.exec(line.slice(i));
      if (lit) {
        out += lit[0];
        i += lit[0].length;
      } else {
        out += ch;
        i++;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || (ch === '`' && m.backtick)) {
      const triple = (ch === '"' || ch === "'") && line.startsWith(ch.repeat(3), i);
      const q = triple ? ch.repeat(3) : ch;
      const pre = line.slice(Math.max(0, i - 2), i);
      const fstr = m.fString && /(^|[^\w])([fF][rR]?|[rR][fF]|\$@?|@\$)$/.test(pre);
      const tmpl = ch === '`' && m.template; // JS templates interpolate; Go raw strings do not (and have no escapes)
      out += q;
      i += q.length;
      while (i < n) {
        const c = line[i];
        if (c === '\\' && !(ch === '`' && !tmpl)) {
          if (m.swift && line[i + 1] === '(') {
            out += '\\(';
            i = code(i + 2, ')', '(');
            continue;
          }
          out += line.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (line.startsWith(q, i)) {
          out += q;
          i += q.length;
          break;
        }
        if (ch === '`' && tmpl && c === '$' && line[i + 1] === '{') {
          out += '${';
          i = code(i + 2, '}', '{');
          continue;
        }
        if (ch === '"' && m.hashBrace && c === '#' && line[i + 1] === '{') {
          out += '#{';
          i = code(i + 2, '}', '{');
          continue;
        }
        if (ch === '"' && m.dollarBrace && c === '$' && line[i + 1] === '{') {
          out += '${';
          i = code(i + 2, '}', '{');
          continue;
        }
        if (ch === '"' && m.dollarIdent && c === '$' && line.startsWith(from, i + 1) && !/[\w$]/.test(line[i + 1 + from.length] || '')) {
          out += '$' + to;
          count++;
          i += 1 + from.length;
          continue;
        }
        if (fstr && c === '{') {
          if (line[i + 1] === '{') {
            out += '{{';
            i += 2;
            continue;
          }
          out += '{';
          i = code(i + 1, '}', '{');
          continue;
        }
        out += c;
        i++;
      }
      continue;
    }
    if (hit(i)) {
      put(i);
      i += from.length;
      continue;
    }
    out += ch;
    i++;
  }
  return { text: out, count };
}

/* ───────────── names ───────────── */

const IDENT = /^[A-Za-z_$][\w$]*$/;
/** Keywords of the indexed languages: a new name may not be one of them (any language, to stay simple and safe). */
const RESERVED = new Set(
  (
    'break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await implements package protected interface private public ' +
    'def lambda pass None True False self async from as elif except global nonlocal not or and is raise del assert ' +
    'func go chan defer fallthrough goto map range select struct type ' +
    'abstract boolean byte char double final float int long native short synchronized throws transient volatile strictfp ' +
    'fn impl let mut pub use mod crate trait where loop match move ref unsafe dyn ' +
    'begin end elsif unless until redo retry yield_self nil then ensure rescue module undef alias ' +
    'echo print require include namespace callable insteadof list array'
  ).split(' '),
);

/** Is `to` an acceptable new name? '' when it is, the reason otherwise. */
export function badName(to: string, from: string): string {
  if (!to) return 'Type a new name.';
  if (!IDENT.test(to)) return `"${to}" is not a valid name: letters, digits, _ and $, not starting with a digit.`;
  if (RESERVED.has(to)) return `"${to}" is a reserved word.`;
  if (to === from) return 'That is already its name.';
  return '';
}

/* ───────────── plan ───────────── */

/** The class a method belongs to (same file, enclosing lines), or null. */
function classOf(g: CodeGraph, n: GraphNode): GraphNode | null {
  const owner = n.name.includes('.') ? n.name.split('.')[0] : '';
  let best: GraphNode | null = null;
  for (const e of g.inc.get(n.id) || []) {
    const c = g.nodes.get(e.from);
    if (c && (c.kind === 'Class' || c.kind === 'Interface') && c.file === n.file) best = c;
  }
  if (best) return best;
  for (const c of g.nodes.values())
    if ((c.kind === 'Class' || c.kind === 'Interface') && c.file === n.file && (c.name === owner || (c.line <= n.line && (c.end || 0) >= (n.end || n.line)))) return c;
  return null;
}

/**
 * Exact line edits for renaming `symbol` to `to` (nothing is written). `texts` (the knowledge layer's file texts)
 * lets the plan list mentions in unrelated files without reading them all again.
 */
export async function planRename(
  g: CodeGraph,
  read: (p: string) => Promise<string>,
  symbol: string,
  to: string,
  o: { minConfidence?: number; textPass?: boolean; texts?: Map<string, string> } | number = {},
): Promise<RenamePlan> {
  const opts = typeof o === 'number' ? { minConfidence: o } : o;
  const floor = opts.minConfidence ?? 0.6;
  const n = findSymbols(g, symbol, 1)[0];
  const fail = (error: string, from = ''): RenamePlan => ({ ok: false, error, symbol: n ? n.id : symbol, symbolName: n ? n.name : symbol, from, to, edits: [], skipped: [], mentions: [], files: [] });
  if (!n || n.kind === 'File' || n.kind === 'Folder' || n.kind === 'Route') return fail(`No renameable symbol matches "${symbol}".`);
  const from = n.name.split('.').pop() as string;
  to = String(to || '').trim();
  const bad = badName(to, from);
  if (bad) return fail(bad, from);
  const member = n.kind === 'Method' || n.name.includes('.');
  const cls = member ? classOf(g, n) : null;

  const texts = new Map<string, string[] | null>();
  const linesOf = async (f: string): Promise<string[] | null> => {
    if (!texts.has(f)) texts.set(f, await read(f).then((t) => t.split('\n'), () => null));
    return texts.get(f)!;
  };
  const edits: RenameEdit[] = [];
  const skipped: RenamePlan['skipped'] = [];
  const at = new Set<string>();

  // 1. graph edits
  for (const e of rename(g, { symbol: n.id, newName: to }).data.edits) {
    if (e.confidence < floor) {
      skipped.push({ file: e.file, line: e.line, why: `only ${Math.round(e.confidence * 100)}% sure it refers to ${n.name}` });
      continue;
    }
    const ls = await linesOf(e.file);
    const before = ls ? ls[e.line - 1] : undefined;
    if (before == null) {
      skipped.push({ file: e.file, line: e.line, why: 'the file or line could not be read' });
      continue;
    }
    const r = replaceWord(before, from, to, member || e.kind === 'import', e.file);
    if (!r.count) {
      skipped.push({ file: e.file, line: e.line, why: before.includes('.' + from) ? 'reached through another object: check it by hand' : 'the name is not on that line' });
      continue;
    }
    at.add(`${e.file}:${e.line}`);
    edits.push({ file: e.file, line: e.line, kind: e.kind, confidence: e.confidence, source: 'graph', before, after: r.text });
  }

  // 2. text edits in related files: the defining file and the files that import it (a method: its own class only)
  if (opts.textPass !== false) {
    const related = member ? [n.file] : [n.file, ...(g.inc.get(n.file) || []).filter((e) => e.type === 'IMPORTS').map((e) => e.from)];
    const jsxText = new RegExp(`>[^<{}()=]*(^|[^\\w$])${from.replace(/\$/g, '\\$')}(?![\\w$])[^<{}()=]*<`);
    for (const f of [...new Set(related)].slice(0, 200)) {
      const ls = await linesOf(f);
      if (!ls) continue;
      const lo = cls ? cls.line : 1;
      const hi = cls ? cls.end || ls.length : ls.length;
      const st: ScanState = { block: false };
      for (let i = 0; i < ls.length && edits.length < 1500; i++) {
        const ln = i + 1;
        const r = replaceWord(ls[i], from, to, member, f, st);
        if (!r.count || at.has(`${f}:${ln}`) || ln < lo || ln > hi) continue;
        // JSX text between tags (<p>…name…</p>) is prose, not a reference
        if (jsxText.test(ls[i])) continue;
        at.add(`${f}:${ln}`);
        edits.push({ file: f, line: ln, kind: f === n.file ? 'reference' : 'imported use', confidence: f === n.file ? 0.8 : 0.7, source: 'text', before: ls[i], after: r.text });
      }
    }
  }

  // 3. mentions in unrelated files (reported, not edited)
  const mentions: RenamePlan['mentions'] = [];
  if (opts.texts) {
    const word = new RegExp(`(^|[^\\w$])${from.replace(/[$]/g, '\\$')}(?![\\w$])`);
    const touched = new Set(edits.map((e) => e.file));
    for (const [f, t] of opts.texts) {
      if (touched.has(f) || mentions.length >= 60 || !t.includes(from)) continue;
      const i = t.split('\n').findIndex((l) => word.test(l));
      if (i >= 0) mentions.push({ file: f, line: i + 1 });
    }
  }

  // 4. clashes in every touched file
  const files = [...new Set(edits.map((e) => e.file))].sort();
  for (const f of files) {
    const ff = g.facts.get(f);
    if (!ff) continue;
    const owner = n.name.includes('.') ? n.name.split('.')[0] : '';
    const clash = ff.symbols.find((s) => (member ? s.name === `${owner}.${to}` : s.name === to));
    if (clash) return fail(`${f} already defines ${clash.name} (line ${clash.line}).`, from);
    const imp = !member && ff.imports.find((im) => im.names.some((x) => x.name === to || (x as any).alias === to));
    if (imp) return fail(`${f} already imports a name ${to} (line ${imp.line}).`, from);
  }
  edits.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
  return {
    ok: edits.length > 0,
    error: edits.length ? '' : 'Nothing to rename with enough confidence.',
    symbol: n.id,
    symbolName: n.name,
    from,
    to,
    edits,
    skipped,
    mentions,
    files,
  };
}

/* ───────────── apply and undo ───────────── */

/** Writes a plan: all lines are checked first (nothing is written when one changed), failed writes are rolled back. */
export async function applyRename(plan: RenamePlan, io: FileIO, signal?: AbortSignal): Promise<RenameApplied> {
  const res: RenameApplied = { status: 'applied', written: [], lines: 0, stale: [], failed: [], unattempted: [], error: '', undo: [] };
  if (!plan.ok) return { ...res, status: 'failed', error: plan.error };
  // phase 1: read and check every file
  const next = new Map<string, { before: string; after: string; lines: number }>();
  for (const file of plan.files) {
    let text: string;
    try {
      signal?.throwIfAborted();
      text = await io.read(file);
    } catch (e) {
      return { ...res, status: 'failed', failed: [file], unattempted: plan.files.filter((f) => f !== file), error: `Could not read ${file}: ${String((e as Error)?.message || e)}` };
    }
    const ls = text.split('\n');
    let lines = 0;
    for (const e of plan.edits) {
      if (e.file !== file) continue;
      if (ls[e.line - 1] !== e.before) {
        res.stale.push({ file, line: e.line });
        continue;
      }
      ls[e.line - 1] = e.after;
      lines++;
    }
    next.set(file, { before: text, after: ls.join('\n'), lines });
  }
  if (res.stale.length) return { ...res, status: 'stale', error: `${res.stale.length} line(s) changed since the preview. Preview again.` };
  // phase 2: write in order; on failure restore what was written
  const done: string[] = [];
  for (const file of plan.files) {
    const f = next.get(file)!;
    if (!f.lines) continue;
    try {
      // Abort forward progress, but still allow rollback of completed files.
      signal?.throwIfAborted();
      await io.write(file, f.after);
      done.push(file);
      res.lines += f.lines;
    } catch (e) {
      for (const w of done) await io.write(w, next.get(w)!.before).catch(() => {});
      const i = plan.files.indexOf(file);
      return { ...res, status: 'failed', written: [], lines: 0, failed: [file], unattempted: plan.files.slice(i + 1), error: `Could not write ${file}: ${String((e as Error)?.message || e)}. Files already written were restored.` };
    }
  }
  res.written = done;
  res.undo = done.map((file) => ({ file, before: next.get(file)!.before, after: next.get(file)!.after }));
  return res;
}

/** Restores the files of an applied rename; a file edited again since is left alone and reported. */
export async function undoRename(undo: UndoEntry[], io: FileIO): Promise<{ restored: string[]; skipped: string[] }> {
  const restored: string[] = [];
  const skipped: string[] = [];
  for (const u of undo) {
    const now = await io.read(u.file).catch(() => null);
    if (now !== u.after) {
      skipped.push(u.file);
      continue;
    }
    await io.write(u.file, u.before);
    restored.push(u.file);
  }
  return { restored, skipped };
}

/* ───────────── text ───────────── */

/** One summary for people and agents. */
export function renameText(plan: RenamePlan, applied?: RenameApplied): string {
  if (!plan.ok) return `Rename refused: ${plan.error}`;
  const g = plan.edits.filter((e) => e.source === 'graph').length;
  const t = plan.edits.length - g;
  const span = `${plan.edits.length} edit${plan.edits.length === 1 ? '' : 's'} in ${plan.files.length} file${plan.files.length === 1 ? '' : 's'} (${g} from the graph, ${t} text references in related files)`;
  let head: string;
  if (!applied) head = `Rename ${plan.symbolName} → ${plan.to}: ${span}. Plan only, nothing written.`;
  else if (applied.status === 'applied') head = `Renamed ${plan.symbolName} → ${plan.to}: ${applied.lines} line${applied.lines === 1 ? '' : 's'} in ${applied.written.length} file${applied.written.length === 1 ? '' : 's'}.`;
  else if (applied.status === 'stale') head = `Rename not applied: ${applied.error} Lines: ${applied.stale.slice(0, 8).map((s) => `${s.file}:${s.line}`).join(', ')}.`;
  else head = `Rename failed: ${applied.error}${applied.unattempted.length ? ` Not attempted: ${applied.unattempted.length} file(s).` : ''}`;
  const rows = plan.edits.slice(0, 30).map((e) => `  ${e.file}:${e.line} ${e.kind}${e.source === 'text' ? ' (text)' : ''}: ${e.after.trim().slice(0, 120)}`);
  const more = plan.edits.length > 30 ? [`  … ${plan.edits.length - 30} more`] : [];
  const skip = plan.skipped.length ? [`Left for you to check (${plan.skipped.length}):`, ...plan.skipped.slice(0, 12).map((s) => `  ${s.file}:${s.line} (${s.why})`)] : [];
  const ment = plan.mentions.length ? [`Also mentioned, not changed (${plan.mentions.length} file${plan.mentions.length === 1 ? '' : 's'} with no relation to the symbol): ${plan.mentions.slice(0, 8).map((m) => `${m.file}:${m.line}`).join(', ')}`] : [];
  return [head, ...rows, ...more, ...skip, ...ment, 'Strings, comments, docs and configuration are not changed; dynamic uses (obj[name], reflection) are not seen.'].join('\n');
}
