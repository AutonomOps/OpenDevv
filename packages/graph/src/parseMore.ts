/**
 * opendevv-graph/parseMore.ts
 *
 * Facts for PHP, Ruby, C / C++, Swift and Dart, the languages OpenDevv-Graph did not parse before (code graph covers
 * them with Tree-sitter grammars). Same approach as parseOther.ts: patterns over text whose comments and strings are
 * blanked (offsets and line numbers stay true), bodies found by bracket matching (Ruby: block keywords counted
 * against `end`), call sites attributed to the innermost enclosing definition by attribute().
 *
 * Coverage: classes / structs / interfaces / traits / mixins with heritage, functions and methods with their owner,
 * imports (use / require / #include / import), Laravel, Rails and Sinatra routes, SwiftUI views and Flutter widgets
 * as components. Not covered: macros, templates' instantiations, Ruby calls written without parentheses.
 */
import type { NodeKind } from './types';
import { attribute, emptyFacts, strip, type LangFacts, type Ranged } from './parseJs';
import { C_KW, scanCalls } from './parseOther';
import { blankC, blankPy, docAbove, lineOf, lineStarts, matchClose, sigOf } from './scan';

/** "public Base, private Mixin<T>" → ["Base", "Mixin"]; namespaces dropped. */
const names = (s?: string): string[] =>
  (s || '')
    .split(',')
    .map((x) => x.replace(/\b(public|private|protected|virtual)\b/g, '').replace(/<[\s\S]*$/, '').trim().split(/\\|::|\./).pop() || '')
    .map((x) => x.trim())
    .filter((x) => /^[A-Za-z_]\w*$/.test(x));

/** `->` and `::` read as dotted receivers by scanCalls (`a->b(` → `a. b(`, `A::b(` → `A .b(`); offsets unchanged. */
const dotted = (c: string): string => c.replace(/->/g, '. ').replace(/::/g, ' .');

/** Innermost class-like range that contains offset `at`. */
const ownerAt = (owners: Ranged[], at: number): Ranged | undefined =>
  owners.filter((o) => at > o.a && at < o.b).sort((x, y) => x.b - x.a - (y.b - y.a))[0];

/**
 * The `{` that opens a body after a parameter list ending at `from`, skipping qualifiers, return types, `throws`,
 * `async` and constructor initialiser lists; -1 when a `;`, `=>` or closing brace comes first (a declaration).
 */
function findBody(c: string, from: number, max = 400): number {
  let depth = 0;
  for (let i = from; i < c.length && i < from + max; i++) {
    const ch = c[i];
    if (ch === '(' || ch === '[' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || (ch === '>' && c[i - 1] !== '-' && c[i - 1] !== '=')) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (ch === '{') return i;
      if (ch === ';' || ch === '}' || (ch === '=' && c[i + 1] === '>')) return -1;
      if (ch === '=' && c[i + 1] !== '=') return -1; // `= default`, `= 0`, assignments
    }
  }
  return -1;
}

/** Candidate definitions: `name(` whose line, up to the name, holds only type-like tokens. */
function* defCandidates(c: string, re: RegExp): Generator<{ at: number; name: string; full: string }> {
  for (const m of c.matchAll(re)) {
    const full = m[1];
    const at = (m.index ?? 0) + m[0].indexOf(full);
    const name = full.split(/::|\./).pop() as string;
    if (C_KW.has(name) || /^(if|for|while|switch|catch|return|sizeof|elif|guard|defer|assert|print|super)$/.test(name)) continue;
    const ls = c.lastIndexOf('\n', at - 1) + 1;
    const before = c.slice(ls, at);
    if (/[=;(),.!?+\-/%|^"']|\breturn\b|\bnew\b|\belse\b/.test(before.replace(/->/g, ''))) continue;
    yield { at, name, full };
  }
}

interface Ctx {
  src: string;
  c: string;
  lines: string[];
  starts: number[];
  L: (o: number) => number;
  ranged: Ranged[];
  owners: Ranged[];
  defAt: Set<number>;
}
const ctxOf = (src: string, c: string): Ctx => {
  const starts = lineStarts(src);
  return { src, c, lines: src.split('\n'), starts, L: (o: number) => lineOf(starts, o), ranged: [], owners: [], defAt: new Set() };
};

/** Adds a class-like definition whose `{` is the last character of the match. */
function addType(x: Ctx, at: number, nameAt: number, name: string, kind: NodeKind, open: number, ext: string[], impl: string[], node = true): Ranged | null {
  const end = matchClose(x.c, open);
  if (end < 0) return null;
  const r: Ranged = { name, kind, line: x.L(at), end: x.L(end), exported: true, ext, impl, sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end };
  x.owners.push(r);
  if (node) {
    x.ranged.push(r);
    x.defAt.add(nameAt);
  }
  return r;
}

/** Adds a function or method with a `{` body; nested definitions (inside another function) are skipped. */
function addFunction(x: Ctx, at: number, name: string, qualOwner: string, paramOpen: number, exported = true): boolean {
  const close = matchClose(x.c, paramOpen);
  if (close < 0) return false;
  const open = findBody(x.c, close + 1);
  if (open < 0) return false;
  if (x.ranged.some((r) => (r.kind === 'Function' || r.kind === 'Method') && at > r.a && at < r.b)) return false;
  const end = matchClose(x.c, open);
  if (end < 0) return false;
  const own = qualOwner || (ownerAt(x.owners, at) || { name: '' }).name;
  x.defAt.add(at);
  x.ranged.push({ name: own ? `${own}.${name}` : name, kind: own ? 'Method' : 'Function', line: x.L(at), end: x.L(end), exported, owner: own || undefined, sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  return true;
}

function finish(x: Ctx, f: LangFacts, calls = true): LangFacts {
  if (calls) attribute(x.ranged, scanCalls(dotted(x.c), x.starts, x.defAt, C_KW), f.fileCalls);
  // C++, Swift, Dart and Ruby call sibling methods without a receiver (`start()` = `this->start()`): give those calls
  // the `this` receiver so the resolver links them to the owner's method instead of guessing by name
  const methods = new Map<string, Set<string>>();
  for (const r of x.ranged) if (r.owner) (methods.get(r.owner) || methods.set(r.owner, new Set()).get(r.owner)!).add(r.name.split('.').pop() as string);
  for (const r of x.ranged) {
    const own = methods.get(r.owner || (r.kind === 'Class' || r.kind === 'Component' ? r.name : ''));
    if (own) for (const call of r.calls) if (!call.recv && own.has(call.name)) call.recv = 'this';
  }
  f.symbols = x.ranged.map(strip);
  return f;
}

/* ═════════════════════════════════════ PHP ═════════════════════════════════════ */

export function parsePhp(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src).replace(/#(?!\[)[^\n]*/g, (m) => ' '.repeat(m.length));
  const x = ctxOf(src, c);
  f.pkg = (/^\s*namespace\s+([\w\\]+)/m.exec(c) || [])[1] || '';
  for (const m of c.matchAll(/\b(class|interface|trait|enum)\s+(\w+)(?:\s*:\s*\w+)?(?:\s+extends\s+([\w\\, ]+?))?(?:\s+implements\s+([\w\\, ]+?))?\s*\{/g)) {
    const at = m.index ?? 0;
    addType(x, at, at + m[0].indexOf(m[2], m[1].length), m[2], m[1] === 'interface' ? 'Interface' : 'Class', at + m[0].length - 1, names(m[3]), names(m[4]));
  }
  for (const m of c.matchAll(/\bfunction\s+&?\s*(\w+)\s*\(/g)) {
    const at = (m.index ?? 0) + m[0].indexOf(m[1], 8);
    const line = x.lines[x.L(at) - 1] || '';
    addFunction(x, at, m[1], '', (m.index ?? 0) + m[0].length - 1, !/\b(private|protected)\b/.test(line));
  }
  for (const m of src.matchAll(/^\s*use\s+([\w\\]+)(?:\s+as\s+(\w+))?\s*;/gm)) {
    const last = m[1].split('\\').pop() as string;
    f.imports.push({ spec: m[1].replace(/\\/g, '/'), names: [{ name: last, alias: m[2] || last }], ns: '', line: x.L(m.index ?? 0) });
  }
  for (const m of src.matchAll(/\b(?:require|include)(?:_once)?\s*\(?\s*(?:__DIR__\s*\.\s*)?['"]([^'"]+\.php)['"]/g))
    if (c[m.index] === m[0][0]) f.imports.push({ spec: /^\.\.?\//.test(m[1]) ? m[1] : './' + m[1].replace(/^\//, ''), names: [], ns: '', line: x.L(m.index) });
  // Laravel: Route::get('/users', [UserController::class, 'index']) or 'UserController@index'
  for (const m of src.matchAll(/Route::(get|post|put|patch|delete|any|match)\s*\(\s*['"]([^'"]*)['"]\s*,\s*(?:\[\s*([\w\\]+)::class\s*,\s*['"](\w+)['"]\s*\]|['"]([\w\\]+)@(\w+)['"])?/g)) {
    if (c[m.index] !== 'R') continue;
    const handler = m[3] ? `${m[3].split('\\').pop()}.${m[4]}` : m[5] ? `${m[5].split('\\').pop()}.${m[6]}` : '';
    f.routes.push({ method: m[1] === 'any' || m[1] === 'match' ? 'ALL' : m[1].toUpperCase(), path: m[2].startsWith('/') ? m[2] : '/' + m[2], line: x.L(m.index ?? 0), handler });
  }
  return finish(x, f);
}

/* ═════════════════════════════════════ Ruby ═════════════════════════════════════ */

export function parseRuby(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankPy(src);
  const x = ctxOf(src, c);
  const cl = c.split('\n');
  const OPEN = /^\s*(?:def|class|module|if|unless|while|until|case|begin|for)\b/;
  const DO = /\bdo\s*(?:\|[^|]*\|)?\s*$/;
  const opens = (t: string): number => {
    if (/^\s*def\b/.test(t)) {
      const m = /^\s*def\s+(?:self\.)?[A-Za-z_]\w*[?!=]?/.exec(t);
      const rest = m ? t.slice(m[0].length).replace(/^\s*\([^)]*\)/, '') : '';
      if (/^\s*=\s*\S/.test(rest)) return 0; // endless def
    }
    return (OPEN.test(t) ? 1 : 0) + (DO.test(t) ? 1 : 0);
  };
  const closes = (t: string): number => (t.match(/(?:^|[\s;])end\b(?!\s*[.(])/g) || []).length;
  const endOf = (i: number): number => {
    let d = 0;
    for (let j = i; j < cl.length; j++) {
      d += opens(cl[j]) - closes(cl[j]);
      if (d <= 0) return j;
    }
    return cl.length - 1;
  };
  const range = (i: number, e: number): [number, number] => [x.starts[i], (x.starts[e] ?? src.length) + (x.lines[e] || '').length];
  for (let i = 0; i < cl.length; i++) {
    const t = cl[i];
    const k = /^\s*(class|module)\s+([A-Z][\w:]*)(?:\s*<\s*([A-Z][\w:]*))?/.exec(t);
    if (k) {
      const e = endOf(i);
      const [a, b] = range(i, e);
      const name = k[2].split('::').pop() as string;
      const r: Ranged = { name, kind: 'Class', line: i + 1, end: e + 1, exported: true, ext: k[3] ? [k[3].split('::').pop() as string] : [], sig: sigOf(x.lines, i + 1), doc: docAbove(x.lines, i + 1), calls: [], a, b };
      x.ranged.push(r);
      x.owners.push(r);
      x.defAt.add(x.starts[i] + t.indexOf(k[2]));
      continue;
    }
    const d = /^\s*def\s+(self\.)?([A-Za-z_]\w*[?!=]?)/.exec(t);
    if (d) {
      const e = opens(t) ? endOf(i) : i;
      const [a, b] = range(i, e);
      const own = ownerAt(x.owners, x.starts[i] + 1);
      x.defAt.add(x.starts[i] + t.indexOf(d[2]));
      x.ranged.push({ name: own ? `${own.name}.${d[2]}` : d[2], kind: own ? 'Method' : 'Function', line: i + 1, end: e + 1, exported: true, owner: own ? own.name : undefined, sig: sigOf(x.lines, i + 1), doc: docAbove(x.lines, i + 1), calls: [], a, b });
    }
  }
  for (const m of src.matchAll(/^\s*require(_relative)?\s*\(?\s*['"]([^'"]+)['"]/gm))
    f.imports.push({ spec: m[1] ? (/^\.\.?\//.test(m[2]) ? m[2] : './' + m[2]) + (/\.rb$/.test(m[2]) ? '' : '.rb') : m[2], names: [], ns: '', line: x.L(m.index ?? 0) });
  // Rails: get '/users', to: 'users#index'   ·   Sinatra: get '/users' do
  const camel = (s: string): string => s.split('/').pop()!.replace(/(^|_)([a-z])/g, (_m, _u, ch: string) => ch.toUpperCase());
  for (const m of src.matchAll(/^\s*(get|post|put|patch|delete)\s+['"]([^'"]+)['"](?:\s*,\s*to:\s*['"]([\w/]+)#(\w+)['"])?/gm))
    f.routes.push({ method: m[1].toUpperCase(), path: m[2].startsWith('/') ? m[2] : '/' + m[2], line: x.L(m.index ?? 0), handler: m[3] ? `${camel(m[3])}Controller.${m[4]}` : '' });
  return finish(x, f);
}

/* ═════════════════════════════════════ C / C++ ═════════════════════════════════════ */

export function parseCpp(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src).replace(/^[ \t]*#[^\n]*/gm, (m) => ' '.repeat(m.length));
  const x = ctxOf(src, c);
  for (const m of c.matchAll(/\b(class|struct|union)\s+(?:[A-Z_][A-Z0-9_]*\s+)?(\w+)\s*(?:final\s*)?(?::\s*([^{;()]+))?\{/g)) {
    const at = m.index ?? 0;
    addType(x, at, at + m[0].lastIndexOf(m[2], m[0].length - 1 - (m[3] || '').length), m[2], 'Class', at + m[0].length - 1, names(m[3]), []);
  }
  for (const d of defCandidates(c, /(~?[A-Za-z_]\w*(?:::~?[A-Za-z_]\w*)*)\s*\(/g)) {
    const parts = d.full.split('::');
    const qual = parts.length > 1 ? parts[parts.length - 2] : '';
    addFunction(x, d.at + d.full.length - d.name.length, d.name, qual, c.indexOf('(', d.at + d.full.length), !/^\s*static\b/.test(x.lines[x.L(d.at) - 1] || ''));
  }
  for (const m of src.matchAll(/^\s*#\s*include\s*([<"])([^>"]+)[>"]/gm))
    f.imports.push({ spec: m[1] === '"' ? (/^\.\.?\//.test(m[2]) ? m[2] : './' + m[2]) : m[2], names: [], ns: '', line: x.L(m.index ?? 0) });
  return finish(x, f);
}

/* ═════════════════════════════════════ Swift ═════════════════════════════════════ */

export function parseSwift(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src);
  const x = ctxOf(src, c);
  for (const m of c.matchAll(/\b(class|struct|enum|protocol|actor|extension)\s+(\w+)(?:<[^>{]*>)?\s*(?::\s*([^{]+?))?\s*(?:where\s+[^{]+)?\{/g)) {
    const at = m.index ?? 0;
    const conf = names(m[3]);
    const kind: NodeKind = m[1] === 'protocol' ? 'Interface' : conf.includes('View') && m[1] === 'struct' ? 'Component' : 'Class';
    // extensions add members to an existing type: they own methods but are not nodes of their own
    addType(x, at, at + m[0].indexOf(m[2], m[1].length), m[2], kind, at + m[0].length - 1, m[1] === 'class' ? conf.slice(0, 1) : [], m[1] === 'class' ? conf.slice(1) : conf, m[1] !== 'extension');
  }
  for (const m of c.matchAll(/\b(func|init)\s*(\w*)\s*(?:<[^>]*>)?\s*\(/g)) {
    const name = m[1] === 'init' ? 'init' : m[2];
    if (!name) continue;
    const at = (m.index ?? 0) + (m[1] === 'init' ? 0 : m[0].indexOf(m[2], 4));
    addFunction(x, at, name, '', (m.index ?? 0) + m[0].length - 1, !/\b(private|fileprivate)\b/.test(x.lines[x.L(at) - 1] || ''));
  }
  for (const m of src.matchAll(/^\s*(?:@testable\s+)?import\s+(?:class\s+|struct\s+|func\s+|enum\s+|protocol\s+)?([\w.]+)/gm)) f.imports.push({ spec: m[1], names: [], ns: m[1].split('.').pop() as string, line: x.L(m.index ?? 0) });
  return finish(x, f);
}

/* ═════════════════════════════════════ Dart ═════════════════════════════════════ */

export function parseDart(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src);
  const x = ctxOf(src, c);
  for (const m of c.matchAll(/\b(?:(?:abstract|base|final|sealed|interface)\s+)*(class|mixin|extension)\s+(\w+)(?:<[^>{]*>)?(?:\s+on\s+[\w<>, ?]+?)?(?:\s+extends\s+([\w<>?]+))?(?:\s+with\s+([\w<>, ?]+?))?(?:\s+implements\s+([\w<>, ?]+?))?\s*\{/g)) {
    const at = m.index ?? 0;
    const ext = names(m[3]);
    const kind: NodeKind = /^(StatelessWidget|StatefulWidget|State|HookWidget|ConsumerWidget|ConsumerStatefulWidget)$/.test(ext[0] || '') ? 'Component' : 'Class';
    addType(x, at, at + m[0].indexOf(m[2], m[0].indexOf(m[1]) + m[1].length), m[2], kind, at + m[0].length - 1, ext, [...names(m[4]), ...names(m[5])], m[1] !== 'extension');
  }
  for (const d of defCandidates(c, /([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*(?:<[^<>()]*>)?\s*\(/g)) {
    const parts = d.full.split('.');
    const qual = parts.length > 1 ? parts[0] : ''; // named constructors: Foo.named(
    addFunction(x, d.at + d.full.length - d.name.length, d.name, qual, c.indexOf('(', d.at + d.full.length), !d.name.startsWith('_'));
  }
  for (const m of src.matchAll(/^[ \t]*(?:import|export|part)\s+(['"])([^'"]+)\1/gm)) {
    const at = m.index + m[0].search(/\S/);
    if (c[at] !== src[at]) continue;
    f.imports.push({ spec: /^(package|dart):/.test(m[2]) || /^\.\.?\//.test(m[2]) ? m[2] : './' + m[2], names: [], ns: '', line: x.L(at) });
  }
  return finish(x, f);
}
