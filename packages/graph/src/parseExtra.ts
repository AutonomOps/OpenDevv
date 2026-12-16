/**
 * opendevv-graph/parseExtra.ts
 *
 * Facts for Objective-C, Zig, R and COBOL, the remaining languages code graph registers providers for. Same approach as
 * parseMore.ts: patterns over text whose comments and strings are blanked (offsets and line numbers stay true), bodies
 * found by bracket matching (COBOL: paragraph to the next paragraph), and call sites attributed to the innermost
 * enclosing definition.
 *
 *   Objective-C  @interface / @protocol (heritage and adopted protocols), @implementation methods named by their first
 *                selector part (`Owner.charge` for `- (void)charge:(Order *)o token:(id)t`), message sends
 *                `[recv selector:…]` as calls (`self` → this), C functions, #import / @import
 *   Zig          `fn` / `pub fn`, container types (`const Name = struct {…}`, union, enum, opaque) owning their fns,
 *                `@import("x.zig")` bound to its const, calls with dotted receivers
 *   R            `name <- function(…)`, R6Class / setRefClass classes with their methods and `inherit`, S4 setClass
 *                (contains) and setMethod, library / require / source, `obj$method()` and `pkg::fn()` calls
 *   COBOL        PROGRAM-ID as the program node, SECTIONs and paragraphs of the PROCEDURE DIVISION as its methods,
 *                PERFORM (… THRU …) and CALL 'PROG' as calls, COPY books as imports; fixed and free format
 * Not covered: Objective-C blocks as symbols, Zig comptime generics, R S3 dispatch, COBOL data-division structure.
 */
import type { CallFact } from './types';
import { attribute, emptyFacts, strip, type LangFacts, type Ranged } from './parseJs';
import { C_KW, scanCalls } from './parseOther';
import { blankC, blankPy, docAbove, lineOf, lineStarts, matchClose, sigOf } from './scan';

type Call = CallFact & { at: number };

const listNames = (s?: string): string[] =>
  (s || '')
    .split(',')
    .map((x) => x.replace(/["'\s]/g, '').split(/::|\./).pop() || '')
    .filter((x) => /^[A-Za-z_]\w*$/.test(x));

interface X {
  src: string;
  c: string;
  lines: string[];
  starts: number[];
  L: (o: number) => number;
  ranged: Ranged[];
  defAt: Set<number>;
}
const ctx = (src: string, c: string): X => {
  const starts = lineStarts(src);
  return { src, c, lines: src.split('\n'), starts, L: (o) => lineOf(starts, o), ranged: [], defAt: new Set() };
};
const ownerAt = (x: X, at: number, kinds = /Class|Interface/): Ranged | undefined =>
  x.ranged.filter((r) => kinds.test(r.kind) && at > r.a && at < r.b).sort((p, q) => p.b - p.a - (q.b - q.a))[0];

function done(x: X, f: LangFacts, calls: Call[]): LangFacts {
  attribute(x.ranged, calls, f.fileCalls);
  f.symbols = x.ranged.map(strip);
  return f;
}

/* ═════════════════════════════════════ Objective-C ═════════════════════════════════════ */

export function parseObjc(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src);
  const x = ctx(src, c);
  const endOf = (at: number): number => {
    const e = c.indexOf('@end', at);
    return e < 0 ? c.length : e;
  };
  // declarations: @interface Name : Super <Protocols>, @protocol Name <Protocols> (categories and extensions skipped)
  for (const m of c.matchAll(/@(interface|protocol)\s+(\w+)\s*(\(\s*\w*\s*\))?\s*(?::\s*(\w+))?\s*(?:<([^>]*)>)?/g)) {
    if (m[3]) continue;
    const at = m.index ?? 0;
    if (m[1] === 'protocol' && /^\s*;/.test(c.slice(at + m[0].length, at + m[0].length + 3))) continue; // forward declaration
    const b = endOf(at);
    x.ranged.push({ name: m[2], kind: m[1] === 'protocol' ? 'Interface' : 'Class', line: x.L(at), end: x.L(b), exported: true, ext: m[4] ? [m[4]] : [], impl: listNames(m[5]), sig: (x.lines[x.L(at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(at)), calls: [], a: at, b });
    x.defAt.add(at + m[0].indexOf(m[2], 3));
  }
  // implementations own the methods; a class implemented here without an @interface in this file becomes a node
  const impls: { name: string; a: number; b: number }[] = [];
  for (const m of c.matchAll(/@implementation\s+(\w+)(?:\s*\(\s*\w*\s*\))?/g)) {
    const at = m.index ?? 0;
    const b = endOf(at);
    impls.push({ name: m[1], a: at, b });
    if (!x.ranged.some((r) => r.name === m[1] && r.kind === 'Class')) {
      x.ranged.push({ name: m[1], kind: 'Class', line: x.L(at), end: x.L(b), exported: true, ext: [], impl: [], sig: (x.lines[x.L(at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(at)), calls: [], a: at, b });
      x.defAt.add(at + m[0].indexOf(m[1], 15));
    }
  }
  // methods: "- (type)first:(T)a second:(T)b {" inside an @implementation
  for (const m of c.matchAll(/^[ \t]*([-+])\s*\([^)]*\)\s*([A-Za-z_]\w*)([^{;]*)\{/gm)) {
    const at = (m.index ?? 0) + m[0].indexOf(m[2]);
    const impl = impls.find((i) => at > i.a && at < i.b);
    if (!impl) continue;
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const parts = [m[2], ...[...m[3].matchAll(/([A-Za-z_]\w*)\s*:/g)].map((p) => p[1])];
    x.defAt.add(at);
    x.ranged.push({ name: `${impl.name}.${m[2]}`, kind: 'Method', line: x.L(at), end: x.L(end), exported: true, owner: impl.name, sig: `${m[1]} ${parts.length > 1 || /:/.test(m[3]) ? parts.join(':') + ':' : m[2]}`, doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  }
  // C functions at the top level: "static int add(int a, int b) {"
  for (const m of c.matchAll(/^(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w\s*]*?\b([A-Za-z_]\w*)\s*\(([^;{)]*)\)\s*\{/gm)) {
    if (C_KW.has(m[1]) || /^(if|for|while|switch|return)$/.test(m[1])) continue;
    const at = (m.index ?? 0) + m[0].lastIndexOf(m[1], m[0].indexOf('('));
    if (x.ranged.some((r) => at > r.a && at < r.b)) continue;
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    x.defAt.add(at);
    x.ranged.push({ name: m[1], kind: 'Function', line: x.L(at), end: x.L(end), exported: !/^\s*static\b/.test(m[0]), sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  }
  // imports
  for (const m of src.matchAll(/^\s*#(?:import|include)\s+"([^"]+)"/gm)) f.imports.push({ spec: /^\.\.?\//.test(m[1]) ? m[1] : './' + m[1], names: [], ns: '', line: x.L(m.index ?? 0) });
  for (const m of src.matchAll(/^\s*@import\s+([\w.]+)\s*;/gm)) f.imports.push({ spec: m[1], names: [], ns: '', line: x.L(m.index ?? 0) });
  // calls: message sends and C calls
  const calls: Call[] = scanCalls(c, x.starts, x.defAt, C_KW) as Call[];
  for (const m of c.matchAll(/\[\s*([A-Za-z_][\w.]*)\s+([A-Za-z_]\w*)\s*[:\]]/g)) {
    const recv = m[1] === 'self' ? 'this' : m[1] === 'super' ? 'super' : m[1];
    calls.push({ name: m[2], recv, line: x.L(m.index ?? 0), at: m.index ?? 0 });
  }
  return done(x, f, calls);
}

/* ═════════════════════════════════════ Zig ═════════════════════════════════════ */

const ZIG_KW = new Set([...C_KW, 'fn', 'pub', 'try', 'catch', 'orelse', 'comptime', 'defer', 'errdefer', 'test', 'import', 'as', 'intCast', 'floatCast', 'ptrCast', 'alignCast', 'truncate', 'field', 'typeInfo', 'TypeOf', 'sizeOf', 'panic', 'embedFile', 'compileError', 'memcpy', 'memset', 'min', 'max', 'tagName', 'errorName', 'This', 'unreachable', 'anytype', 'error', 'struct', 'union', 'enum', 'opaque']);

export function parseZig(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src);
  const x = ctx(src, c);
  // container types own the functions declared inside them
  for (const m of c.matchAll(/\b(pub\s+)?const\s+([A-Za-z_]\w*)\s*=\s*(?:extern\s+|packed\s+)?(struct|union|enum|opaque)\b[^{;]*\{/g)) {
    const at = m.index ?? 0;
    const open = at + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    x.defAt.add(at + m[0].indexOf(m[2], 5));
    x.ranged.push({ name: m[2], kind: m[3] === 'opaque' ? 'Interface' : 'Class', line: x.L(at), end: x.L(end), exported: !!m[1], ext: [], impl: [], sig: (x.lines[x.L(at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  }
  for (const m of c.matchAll(/\b(pub\s+)?(?:export\s+|inline\s+)*fn\s+([A-Za-z_]\w*)\s*\(/g)) {
    const at = (m.index ?? 0) + m[0].lastIndexOf(m[2]);
    const close = matchClose(c, (m.index ?? 0) + m[0].length - 1);
    if (close < 0) continue;
    let open = -1;
    for (let i = close + 1, depth = 0; i < c.length && i < close + 300; i++) {
      const ch = c[i];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (depth === 0 && ch === ';') break; // extern declaration
      else if (depth === 0 && ch === '{') {
        open = i;
        break;
      }
    }
    if (open < 0) continue;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const own = ownerAt(x, at);
    x.defAt.add(at);
    x.ranged.push({ name: own ? `${own.name}.${m[2]}` : m[2], kind: own ? 'Method' : 'Function', line: x.L(at), end: x.L(end), exported: !!m[1], owner: own ? own.name : undefined, sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  }
  for (const m of src.matchAll(/\bconst\s+([A-Za-z_]\w*)\s*=\s*@import\(\s*"([^"]+)"\s*\)/g)) {
    if (c[m.index] !== 'c') continue;
    const spec = /\.zig$/.test(m[2]) ? (/^\.\.?\//.test(m[2]) ? m[2] : './' + m[2]) : m[2];
    f.imports.push({ spec, names: [], ns: m[1], line: x.L(m.index ?? 0) });
  }
  const calls = scanCalls(c.replace(/@(\w)/g, ' $1'), x.starts, x.defAt, ZIG_KW) as Call[];
  return done(x, f, calls.filter((k) => !/^@/.test(k.name)));
}

/* ═════════════════════════════════════ R ═════════════════════════════════════ */

const R_KW = new Set(['if', 'else', 'for', 'while', 'repeat', 'function', 'return', 'switch', 'next', 'break', 'invisible', 'c', 'list', 'library', 'require', 'source', 'stop', 'print', 'paste', 'paste0', 'cat', 'length', 'is.null', 'R6Class', 'setRefClass', 'setClass', 'setGeneric', 'setMethod', 'new', 'tryCatch', 'lapply', 'sapply', 'vapply', 'Map', 'do.call', 'match.arg', 'stopifnot', 'message', 'warning']);

export function parseR(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankPy(src);
  const x = ctx(src, c);
  const body = (from: number): [number, number] => {
    // after "function(...)": a braced body, or one expression to the end of the line
    const close = matchClose(c, from);
    if (close < 0) return [-1, -1];
    const rest = c.slice(close + 1, close + 200);
    const k = rest.search(/\S/);
    if (k >= 0 && rest[k] === '{') {
      const open = close + 1 + k;
      return [open, matchClose(c, open)];
    }
    const eol = c.indexOf('\n', close);
    return [close, eol < 0 ? c.length : eol];
  };
  // classes: R6Class / setRefClass (with inherit) and S4 setClass (with contains)
  for (const m of c.matchAll(/\b([A-Za-z_.][\w.]*)\s*(?:<-|=)\s*(?:R6::)?(R6Class|setRefClass)\s*\(/g)) {
    const at = m.index ?? 0;
    const open = at + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const inner = src.slice(open, end);
    const inherit = (/\binherit\s*=\s*([A-Za-z_.][\w.]*)/.exec(inner) || [])[1];
    x.defAt.add(at);
    x.ranged.push({ name: m[1], kind: 'Class', line: x.L(at), end: x.L(end), exported: true, ext: inherit ? [inherit] : [], impl: [], sig: (x.lines[x.L(at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(at)), calls: [], a: open, b: end });
  }
  for (const m of src.matchAll(/\bsetClass\s*\(\s*["']([\w.]+)["']([^)]*)/g)) {
    if (c[m.index] !== 's') continue;
    const at = m.index ?? 0;
    const contains = (/contains\s*=\s*(?:c\()?\s*["']([\w.]+)["']/.exec(m[2]) || [])[1];
    x.ranged.push({ name: m[1], kind: 'Class', line: x.L(at), end: x.L(at), exported: true, ext: contains ? [contains] : [], impl: [], sig: (x.lines[x.L(at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(at)), calls: [], a: at, b: at });
  }
  // functions and methods: "name <- function(", "name = function(" (inside a class: a method)
  for (const m of c.matchAll(/(^|[\s,(])([A-Za-z_.][\w.]*)\s*(<-|<<-|=)\s*function\s*\(/g)) {
    const at = (m.index ?? 0) + m[1].length;
    const [a, b] = body((m.index ?? 0) + m[0].length - 1);
    if (a < 0 || b < 0) continue;
    const own = ownerAt(x, at, /Class/);
    if (!own && x.ranged.some((r) => /Function|Method/.test(r.kind) && at > r.a && at < r.b)) continue; // local helper
    x.defAt.add(at);
    x.ranged.push({ name: own ? `${own.name}.${m[2]}` : m[2], kind: own ? 'Method' : 'Function', line: x.L(at), end: x.L(b), exported: !m[2].startsWith('.'), owner: own ? own.name : undefined, sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a, b });
  }
  // S4 methods: setMethod("name", "Class", function(...) {...})
  for (const m of c.matchAll(/\bsetMethod\s*\(/g)) {
    const raw = src.slice(m.index ?? 0, (m.index ?? 0) + 200);
    const mm = /setMethod\s*\(\s*["']([\w.]+)["']\s*,\s*(?:signature\s*\()?\s*["']([\w.]+)["']/.exec(raw);
    const fAt = c.indexOf('function', m.index ?? 0);
    if (!mm || fAt < 0 || fAt - (m.index ?? 0) > 200) continue;
    const [a, b] = body(c.indexOf('(', fAt));
    if (a < 0 || b < 0) continue;
    const at = m.index ?? 0;
    x.defAt.add(at);
    x.ranged.push({ name: `${mm[2]}.${mm[1]}`, kind: 'Method', line: x.L(at), end: x.L(b), exported: true, owner: mm[2], sig: sigOf(x.lines, x.L(at)), doc: docAbove(x.lines, x.L(at)), calls: [], a, b });
  }
  for (const m of src.matchAll(/\b(?:library|require|requireNamespace)\s*\(\s*["']?([\w.]+)["']?/g))
    if (c[m.index] === m[0][0]) f.imports.push({ spec: m[1], names: [], ns: m[1], line: x.L(m.index) });
  for (const m of src.matchAll(/\bsource\s*\(\s*["']([^"']+\.[Rr])["']/g))
    if (c[m.index] === 's') f.imports.push({ spec: /^\.\.?\//.test(m[1]) ? m[1] : './' + m[1], names: [], ns: '', line: x.L(m.index) });
  // obj$method( → obj.method( and pkg::fn( → pkg .fn( (offsets unchanged)
  const calls = scanCalls(c.replace(/\$/g, '.').replace(/:::?/g, (s) => ' '.repeat(s.length - 1) + '.'), x.starts, x.defAt, R_KW) as Call[];
  for (const k of calls) if (k.recv === 'self' || k.recv === 'private' || k.recv === 'super') k.recv = k.recv === 'super' ? 'super' : 'this';
  return done(x, f, calls);
}

/* ═════════════════════════════════════ COBOL ═════════════════════════════════════ */

const COBOL_VERBS = /^(EXIT|END|STOP|GOBACK|CONTINUE|ELSE|END-IF|END-PERFORM|END-EVALUATE|END-READ|END-CALL)$/;

/** Blanks sequence areas (columns 1-6), comment lines (column 7 `*` or `/`) and `*>` comments, keeping offsets. */
function blankCobol(src: string): string {
  const fixed = src.split('\n').some((l) => /^\d{6}[ *\/-]/.test(l));
  return src
    .split('\n')
    .map((l) => {
      let s = l;
      if (fixed && s.length >= 7) {
        if (/[*\/]/.test(s[6])) return ' '.repeat(s.length);
        s = ' '.repeat(6) + s.slice(6);
        if (s.length > 72) s = s.slice(0, 72) + ' '.repeat(s.length - 72);
      } else if (/^\s*\*>/.test(s)) return ' '.repeat(s.length);
      s = s.replace(/\*>.*$/, (m) => ' '.repeat(m.length));
      return s.replace(/(["'])(?:(?!\1).)*\1/g, (m) => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + m[m.length - 1]);
    })
    .join('\n');
}

export function parseCobol(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankCobol(src).toUpperCase();
  const x = ctx(src, c);
  const prog = /\bPROGRAM-ID\.\s*([A-Z0-9][A-Z0-9-]*)/.exec(c);
  const progName = prog ? prog[1] : (path.split('/').pop() || 'PROGRAM').replace(/\.\w+$/, '').toUpperCase();
  const proc = c.search(/\bPROCEDURE\s+DIVISION\b/);
  const pAt = prog ? prog.index : 0;
  const program: Ranged = { name: progName, kind: 'Class', line: x.L(pAt), end: x.lines.length, exported: true, ext: [], impl: [], sig: `PROGRAM-ID. ${progName}`, doc: docAbove(x.lines, x.L(pAt)), calls: [], a: pAt, b: c.length };
  x.ranged.push(program);
  if (prog) x.defAt.add(prog.index + prog[0].indexOf(prog[1]));
  if (proc >= 0) {
    // headers: "NAME SECTION." or a paragraph name alone on its line in area A
    const heads: { name: string; at: number }[] = [];
    for (const m of c.slice(proc).matchAll(/^[ \t]{0,11}([A-Z0-9][A-Z0-9-]*)(?:\s+SECTION)?\s*\.\s*$/gm)) {
      if (COBOL_VERBS.test(m[1]) || /DIVISION/.test(m[0])) continue;
      heads.push({ name: m[1], at: proc + (m.index ?? 0) + m[0].indexOf(m[1]) });
    }
    heads.forEach((hd, i) => {
      const b = i + 1 < heads.length ? heads[i + 1].at - 1 : c.length;
      x.defAt.add(hd.at);
      x.ranged.push({ name: `${progName}.${hd.name}`, kind: 'Method', line: x.L(hd.at), end: x.L(b), exported: true, owner: progName, sig: (x.lines[x.L(hd.at) - 1] || '').trim(), doc: docAbove(x.lines, x.L(hd.at)), calls: [], a: hd.at, b });
    });
  }
  const calls: Call[] = [];
  for (const m of c.matchAll(/\bPERFORM\s+([A-Z0-9][A-Z0-9-]*)(?:\s+(?:THRU|THROUGH)\s+([A-Z0-9][A-Z0-9-]*))?/g)) {
    if (/^(UNTIL|VARYING|WITH|TEST|\d+)$/.test(m[1])) continue;
    calls.push({ name: m[1], recv: 'this', line: x.L(m.index ?? 0), at: m.index ?? 0 });
    if (m[2]) calls.push({ name: m[2], recv: 'this', line: x.L(m.index ?? 0), at: m.index ?? 0 });
  }
  for (const m of src.matchAll(/\bCALL\s+["']([A-Z0-9][A-Z0-9-]*)["']/gi))
    if (c[m.index] === 'C') calls.push({ name: m[1].toUpperCase(), recv: '', line: x.L(m.index), at: m.index });
  for (const m of c.matchAll(/\bCOPY\s+([A-Z0-9][A-Z0-9-]*)/g)) f.imports.push({ spec: './' + m[1].toLowerCase() + '.cpy', names: [], ns: '', line: x.L(m.index ?? 0) });
  return done(x, f, calls);
}
