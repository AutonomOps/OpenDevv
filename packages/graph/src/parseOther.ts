/**
 * opendevv-graph/parseOther.ts
 *
 * Facts for Python, Go, Java / Kotlin / Scala, C# and Rust: definitions with body ranges, methods with their owner,
 * heritage, imports, routes and call sites. Same approach as parseJs.ts: patterns on blanked text, bodies found by
 * bracket matching (indentation for Python), calls attributed to the innermost enclosing symbol.
 */
import type { CallFact, NodeKind } from './types';
import { attribute, emptyFacts, normUrl, strip, type LangFacts, type Ranged } from './parseJs';
import { blankC, blankPy, blankRanges, bodyOpen, continuedPy, docAbove, lineAt, lineOf, lineStarts, matchClose, sigOf, topLevelLines } from './scan';

const PY_KW = new Set('if elif else for while with def class return lambda not and or in is assert yield except raise del global nonlocal import from as print try finally pass await async super'.split(' '));
export const C_KW = new Set('if for while switch catch return new throw else case do try finally sizeof typeof await yield func go defer select fn match impl where unsafe move ref as in synchronized using lock foreach base this super when'.split(' '));
// Arduino defines loop() as a normal function. Only Rust treats loop as a control keyword.
const RUST_KW = new Set([...C_KW, 'loop']);
const GO_KW = new Set([...C_KW, 'import']);
const KT_KW = new Set([...C_KW, 'fun', 'suspend']);

/** Collects `recv.name(` call sites from blanked text. `sep` splits receiver chains ('.' or '.' and '::'). */
export function scanCalls(c: string, starts: number[], defAt: Set<number>, kw: Set<string>, rust = false): (CallFact & { at: number })[] {
  const out: (CallFact & { at: number })[] = [];
  const re = rust ? /([A-Za-z_]\w*(?:\s*(?:::|\.)\s*[A-Za-z_]\w*)*)\s*(?:::<[^>]*>)?\s*\(/g : /(\bnew\s+)?([A-Za-z_]\w*(?:\s*\??\.\s*[A-Za-z_]\w*)*)\s*(?:<[^<>()=;]*>)?\s*\(/g;
  for (const m of c.matchAll(re)) {
    const chainRaw = rust ? m[1] : m[2];
    const isNew = !rust && !!m[1];
    const start = (m.index ?? 0) + (isNew ? m[1].length : 0);
    const parts = chainRaw.replace(/\s+/g, '').replace(/\?\./g, '.').split(/::|\./);
    const name = parts.pop() as string;
    let recv = parts.join('.');
    const nameAt = start + chainRaw.lastIndexOf(name);
    if (defAt.has(nameAt) || (!recv && kw.has(name))) continue;
    if (c[nameAt + name.length] === '!') continue; // Rust macro
    if (!recv && c[start - 1] === '.') recv = '?';
    out.push({ name, recv, line: lineOf(starts, nameAt), at: nameAt, isNew });
  }
  return out;
}

/* ═════════════════════════════════════ Python ═════════════════════════════════════ */

export function parsePy(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const strings: [number, number][] = [];
  const c = blankPy(src, { strings });
  const cl = c.split('\n');
  const lines = src.split('\n');
  const starts = lineStarts(src);
  const continued = continuedPy(cl, starts, strings);
  const indent = (s: string): number => s.length - s.trimStart().length;
  interface Head { i: number; ind: number; kind: 'def' | 'class'; name: string; bases: string; decos: string[]; colon: number; end: number }
  const heads: Head[] = [];
  for (let i = 0; i < cl.length; i++) {
    const m = /^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\)?)?/.exec(cl[i]);
    if (!m) continue;
    // Find the suite delimiter outside parameter annotations, defaults and generic bounds.
    let colon = starts[i] + m[1].length;
    while (colon < c.length && c[colon] !== ':' && c[colon] !== '\n') {
      if ('([{'.includes(c[colon])) {
        const close = matchClose(c, colon);
        if (close < 0) break;
        colon = close;
      }
      colon++;
    }
    if (c[colon] !== ':') continue;
    const decos: string[] = [];
    for (let k = i - 1; k >= 0 && /^\s*@/.test(lines[k]); k--) decos.push(lines[k].trim());
    heads.push({ i, ind: m[1].length, kind: m[2] as 'def' | 'class', name: m[3], bases: m[4] || '', decos, colon, end: lineOf(starts, colon) - 1 });
  }
  // A block ends before the next statement indented at or above its header (after the header's own colon line). A line
  // that continues a statement, such as the closing quotes of a dedented SQL string, belongs to it at any indentation.
  for (const h of heads) {
    const k = h.end;
    if (lineAt(c, h.colon + 1).trim()) {
      while (continued[h.end + 1]) h.end++; // A one-line suite ends with the statement on its header line.
      continue;
    }
    let end = k;
    for (let j = k + 1; j < cl.length; j++) {
      if (!cl[j].trim()) continue;
      if (!continued[j] && indent(cl[j]) <= h.ind) break;
      end = j;
    }
    h.end = end;
  }
  const ranged: Ranged[] = [];
  const defAt = new Set<number>();
  for (const h of heads) {
    const owner = [...heads].reverse().find((o) => o.kind === 'class' && o.i < h.i && o.end >= h.i && o.ind < h.ind);
    const parentDef = heads.find((o) => o.kind === 'def' && o.i < h.i && o.end >= h.i && o.ind < h.ind);
    const isMethod = h.kind === 'def' && !!owner && (!parentDef || parentDef.ind < owner.ind);
    const kind: NodeKind = h.kind === 'class' ? 'Class' : isMethod ? 'Method' : 'Function';
    const name = isMethod ? `${owner!.name}.${h.name}` : h.name;
    const nameAt = starts[h.i] + cl[h.i].indexOf(h.name, cl[h.i].indexOf(h.kind, h.ind) + h.kind.length);
    defAt.add(nameAt);
    const doc = (() => {
      const next = lineOf(starts, h.colon);
      const nx = next <= h.end ? lines[next].trim() : '';
      const m = /^[rRbBuU]?("""|''')\s*(.*?)\s*("""|''')?$/.exec(nx);
      return m && m[2] ? m[2].slice(0, 120) : docAbove(lines, h.i + 1);
    })();
    ranged.push({
      name,
      kind,
      line: h.i + 1,
      end: h.end + 1,
      exported: !h.name.startsWith('_') || /^__\w+__$/.test(h.name),
      owner: isMethod ? owner!.name : undefined,
      ext: h.kind === 'class' ? h.bases.split(',').map((b) => b.trim().split('[')[0].split('.').pop() || '').filter((b) => /^[A-Za-z_]\w*$/.test(b) && b !== 'object' && !b.includes('=')) : undefined,
      sig: sigOf(lines, h.i + 1).replace(/:\s*$/, ''),
      doc,
      calls: [],
      a: h.colon,
      b: h.end + 1 < starts.length ? starts[h.end + 1] - 1 : c.length,
    });
    for (const d of h.decos) {
      const r = /^@\s*(\w+)\.(get|post|put|delete|patch|route|api_route|websocket)\s*\(\s*['"]([^'"]+)['"](.*)$/.exec(d);
      if (!r) continue;
      const methods = /methods\s*=\s*\[([^\]]*)\]/.exec(r[4]);
      const method = r[2] === 'route' || r[2] === 'api_route' ? (methods ? methods[1].replace(/['"\s]/g, '').split(',')[0] : 'GET') : r[2];
      f.routes.push({ method: method.toUpperCase(), path: r[3], line: h.i + 1, handler: h.name });
    }
  }
  // Calls are read from a copy that keeps f-string fields as code, so `f"{retrieve()}"` calls retrieve. Definitions,
  // blocks and imports keep reading `c`, where a whole string is blank and a field never passes for structure.
  attribute(ranged, scanCalls(blankPy(src, { fields: true }), starts, defAt, PY_KW), f.fileCalls);
  // imports (parenthesised lists may span lines)
  for (let i = 0; i < cl.length; i++) {
    const t = cl[i];
    const fm = /^\s*from\s+(\.*[\w.]*)\s+import\s+(.*)$/.exec(t);
    if (fm) {
      let rest = fm[2];
      if (rest.includes('(') && !rest.includes(')')) {
        for (let k = i + 1; k < cl.length && k < i + 60; k++) {
          rest += ' ' + cl[k];
          if (cl[k].includes(')')) break;
        }
      }
      const names = rest
        .replace(/[()\\]/g, ' ')
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p && p !== '*')
        .map((p) => {
          const [a, b] = p.split(/\s+as\s+/).map((x) => x.trim());
          return { name: a, alias: b || a };
        });
      f.imports.push({ spec: fm[1], names, ns: '', line: i + 1 });
      continue;
    }
    const im = /^\s*import\s+(.+)$/.exec(t);
    if (im)
      for (const p of im[1].split(',')) {
        const [a, b] = p.trim().split(/\s+as\s+/).map((x) => x.trim());
        if (a) f.imports.push({ spec: a, names: [], ns: b || a, line: i + 1 });
      }
  }
  f.symbols = ranged.map(strip);
  return f;
}

/* ═════════════════════════════════════ Go ═════════════════════════════════════ */

export function parseGo(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src, { backtick: true });
  const starts = lineStarts(src);
  const lines = src.split('\n');
  const L = (o: number): number => lineOf(starts, o);
  const ranged: Ranged[] = [];
  const defAt = new Set<number>();
  f.pkg = (/^\s*package\s+(\w+)/m.exec(c) || [])[1] || '';
  for (const m of c.matchAll(/^func\s+(?:\(\s*(?:\w+\s+)?\*?\s*(\w+)(?:\[[^\]]*\])?\s*\)\s*)?(\w+)\s*(?:\[[^\]]*\])?\s*\(/gm)) {
    const at = m.index ?? 0;
    const close = matchClose(c, at + m[0].length - 1);
    const open = close < 0 ? -1 : bodyOpen(c, close + 1);
    if (open < 0) continue;
    const end = matchClose(c, open);
    const name = m[1] ? `${m[1]}.${m[2]}` : m[2];
    const nameAt = at + m[0].lastIndexOf(m[2]);
    defAt.add(nameAt);
    ranged.push({ name, kind: m[1] ? 'Method' : 'Function', line: L(at), end: L(end), exported: /^[A-Z]/.test(m[2]), owner: m[1] || undefined, sig: sigOf(lines, L(at)), doc: docAbove(lines, L(at)), calls: [], a: open, b: end });
  }
  for (const m of c.matchAll(/^type\s+(\w+)(?:\[[^\]]*\])?\s+(struct|interface)\s*\{/gm)) {
    const at = m.index ?? 0;
    const open = at + m[0].length - 1;
    const end = matchClose(c, open);
    const embeds: string[] = [];
    for (const s of topLevelLines(c, open, end)) {
      const t = lineAt(c, s).trim();
      if (/^\*?[A-Z]\w*(\.\w+)?$/.test(t)) embeds.push(t.replace(/^\*/, '').split('.').pop() as string);
    }
    defAt.add(at + m[0].indexOf(m[1]));
    ranged.push({ name: m[1], kind: m[2] === 'struct' ? 'Class' : 'Interface', line: L(at), end: L(end), exported: /^[A-Z]/.test(m[1]), ext: embeds, sig: sigOf(lines, L(at)), doc: docAbove(lines, L(at)), calls: [], a: open, b: end });
  }
  attribute(ranged, scanCalls(c, starts, defAt, GO_KW), f.fileCalls);
  const imp = (alias: string, spec: string, off: number): void => {
    f.imports.push({ spec, names: [], ns: alias && alias !== '_' && alias !== '.' ? alias : spec.split('/').pop() || spec, line: L(off) });
  };
  for (const m of src.matchAll(/^[ \t]*import\s+(?:(\w+|\.|_)\s+)?"([^"]+)"/gm)) if (c[(m.index ?? 0) + m[0].indexOf('import')] === 'i') imp(m[1] || '', m[2], m.index ?? 0);
  for (const m of src.matchAll(/^[ \t]*import\s*\(([\s\S]*?)\)/gm)) {
    if (c[(m.index ?? 0) + m[0].indexOf('import')] !== 'i') continue;
    let off = (m.index ?? 0) + m[0].indexOf('(') + 1;
    for (const ln of m[1].split('\n')) {
      const x = /^\s*(?:(\w+|\.|_)\s+)?"([^"]+)"/.exec(ln);
      if (x && c[off + ln.indexOf('"')] === '"') imp(x[1] || '', x[2], off);
      off += ln.length + 1;
    }
  }
  for (const m of src.matchAll(/\.\s*(HandleFunc|Handle|GET|POST|PUT|DELETE|PATCH|Get|Post|Put|Delete|Patch)\s*\(\s*"([^"]+)"\s*,\s*([\w.]+)/g)) {
    if (c[m.index] !== '.') continue;
    const verb = /^(HandleFunc|Handle)$/.test(m[1]) ? 'ALL' : m[1].toUpperCase();
    f.routes.push({ method: verb, path: m[2], line: L(m.index ?? 0), handler: m[3] });
  }
  for (const m of src.matchAll(/http\.(?:Get|Post|NewRequest)\s*\([^"]*"([^"]*\/[^"]*)"/g))
    if (c[m.index] === 'h') f.urls.push({ path: normUrl(m[1]), line: L(m.index) });
  f.symbols = ranged.map(strip);
  return f;
}

/* ═════════════════════════════════════ Java / Kotlin / Scala / C# ═════════════════════════════════════ */

/** The `{` of an unnamed companion object, read from just after `object`, or -1 when it has no body. */
function companionBody(c: string, from: number): number {
  for (let i = from; i < c.length; i++) {
    if (c[i] === '{') return i;
    if (c[i] === '}' || c[i] === ';') return -1;
    if (c[i] === '(') {
      const close = matchClose(c, i); // the arguments of a supertype may hold a lambda
      if (close < 0) return -1;
      i = close;
    } else if (c[i] === '\n' && !/[:,]\s*$/.test(c.slice(from, i)) && !/^\s*[{:,]/.test(c.slice(i, i + 200))) return -1;
  }
  return -1;
}

/** A line that ends like this goes on: an operator, an opening keyword, an annotation, or an infix call. */
const KT_OPEN_END = /(?:[=,.*/%<:&|]|(?<!\+)\+|(?<!-)-|->|(?<![\w.])(?:else|in|is|as\??|by|return|throw|try|do)|(?<![\w@])@[\w.:]+|[\w)\]}"'`]\s+(?:to|and|or|xor|shl|shr|ushr|until|downTo|step))$/;
/** A line that starts like this belongs to the expression above it. */
const KT_CARRIES_ON = /^(?:\?\.|\.|\?:|&&|\|\||>|(?:else|catch|finally|as)\b)/;
/** Parentheses after these are followed by the rest of the expression, on the next line too. `.catch(…)` is a plain call. */
const KT_HEAD = /(?:(?<![\w.])(?:if|when|while|catch)\s*|(?<![\w@])@[\w.:]+)$/;
/** A declaration, which no expression runs into. An anonymous `fun(` or `object :` is an expression. */
const KT_DECL = /^(?:@[\w.:]+(?:\((?:[^()]|\([^()]*\))*\))?\s*)*(?:(?:public|private|protected|internal|override|open|suspend|inline|operator|abstract|final|tailrec|infix|external|actual|expect|data|sealed|enum|annotation|inner|value|lateinit|const|companion)\s+)*(?:fun\s+[\w<`]|va[lr]\s|class\s|interface\s|object\s+\w|typealias\s|import\s|package\s|constructor\b|init\s*\{)/;

/** End offset of the Kotlin expression body that starts at `from`. `strings` holds the contents of multi-line strings. */
function ktExprEnd(c: string, from: number, strings: Map<number, number>): number {
  let tail = from; // just past the last character of the expression so far
  let head = -1; // the `)` of an `if (…)`, whose branch is still to come
  for (let i = from; i < c.length; i++) {
    const ch = c[i];
    const text = strings.get(i);
    if (text !== undefined && text > i) i = text - 1;
    else if (ch === '\n') {
      const next = c.slice(i).search(/\S/);
      if (next < 0) return tail;
      const after = c.slice(i + next, i + next + 1000);
      const goesOn = tail === from || tail === head + 1 || KT_OPEN_END.test(c.slice(Math.max(from, tail - 60), tail));
      if (KT_DECL.test(after) || !(goesOn || KT_CARRIES_ON.test(after))) return tail;
      i += next - 1;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      const close = matchClose(c, i);
      if (close < 0) return i + lineAt(c, i).length; // still being typed
      if (ch === '(' && KT_HEAD.test(c.slice(Math.max(from, i - 60), i))) head = close;
      i = close;
      tail = close + 1;
    } else if (ch === ')' || ch === ']' || ch === '}') return tail;
    else if (ch !== ' ' && ch !== '\t' && ch !== '\r') tail = i + 1;
  }
  return tail;
}

/** The start of a Kotlin function declaration, up to and including `fun`. */
const KT_FUN = /^\s*(?:@[\w.:]+(?:\([^)]*\))?\s*)*(?:(?:public|private|protected|internal|override|open|suspend|inline|operator|abstract|final|tailrec|infix|external|actual|expect)\s+)*fun(?![\w`])/;

/** The name and the `(` of a Kotlin function, read from just after `fun`. Type parameters and a receiver type, such as
 *  `<T : Any> Map<String, T?>.` or `(() -> T).`, may come first. */
function ktHeader(c: string, from: number): { at: number; to: number; paren: number; extension: boolean } | null {
  let name: { at: number; to: number } | null = null;
  let extension = false;
  for (let i = from; i < c.length && i < from + 1000; ) {
    const ch = c[i];
    const word = /^[A-Za-z_]\w*/.exec(c.slice(i, i + 200));
    if (word || ch === '`') {
      if (name) return null; // two words in a row: `fun interface`, or a header still being typed
      const at = word ? i : i + 1;
      const to = word ? i + word[0].length : c.indexOf('`', at);
      if (to <= at || c.slice(at, to).includes('\n')) return null;
      name = { at, to };
      i = word ? to : to + 1;
    } else if (ch === '(') {
      if (name) return { ...name, paren: i, extension };
      const close = matchClose(c.slice(i, from + 1000), 0);
      if (close < 0) return null;
      i += close + 1;
    } else if (ch === '<') {
      let depth = 0;
      for (; i < c.length && i < from + 1000; i++) {
        if (/[{};]/.test(c[i])) return null;
        if (c[i] === '<') depth++;
        else if (c[i] === '>' && c[i - 1] !== '-' && --depth === 0) break;
      }
      i++;
      name = null;
    } else if (/[.?&]/.test(ch)) {
      extension = true;
      name = null;
      i++;
    } else if (/\s/.test(ch)) i++;
    else return null;
  }
  return null;
}

/** Whether `text`, what stands between a Kotlin parameter list and a body, is only a return type and constraints. A line
 *  that starts something else means the function has no body, as in an interface or an `expect` declaration. */
const ktSignature = (text: string): boolean =>
  /^\s*(?:$|:|where\b)/.test(text) &&
  [...text.matchAll(/\n\s*(?=\S)/g)].every((m) => /[:,<(&.]\s*$|->\s*$/.test(text.slice(0, m.index)) || /^(?:[:,>)&.]|->|where\b)/.test(text.slice(m.index + m[0].length)));

export function parseJvm(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const kt = /\.(kt|kts)$/i.test(path);
  const scala = /\.scala$/i.test(path);
  const cs = /\.cs$/i.test(path);
  // Calls are read from a copy that keeps Kotlin's `${ … }` holes as code, so `"${load()}"` calls load. Definitions and
  // blocks read `c`, where a whole string is blank and a hole's braces never pass for a body.
  const strings: [number, number][] = [];
  const code = blankC(src, kt ? { kotlin: true, strings } : { backtick: false });
  const c = kt ? blankRanges(code, strings) : code;
  const multiline = new Map(strings.filter(([a, b]) => src.slice(a, b).includes('\n')));
  const starts = lineStarts(src);
  const lines = src.split('\n');
  const L = (o: number): number => lineOf(starts, o);
  const ranged: Ranged[] = [];
  const defAt = new Set<number>();
  f.pkg = ((cs ? /\bnamespace\s+([\w.]+)/ : /^\s*package\s+([\w.]+)/m).exec(c) || [])[1] || '';
  const methodRe = scala
    ? /^\s*(?:(?:private|protected|override|final|implicit|inline)\s+)*def\s+([A-Za-z_]\w*)(?:\[[^\]]+\])?\s*\(/
    : kt
    ? KT_FUN
    : /^\s*(?:@[\w.]+(?:\([^)]*\))?\s*|\[[^\]]*\]\s*)*(?:(?:public|private|protected|internal|static|final|abstract|override|virtual|async|synchronized|native|sealed|partial|new|extern|unsafe|default|readonly)\s+)*(?:<[^>]+>\s+)?([\w.<>[\],?]+)\s+([A-Za-z_]\w*)\s*\(/;
  const classes: { name: string; open: number; end: number }[] = [];
  // A companion object without a name is not a type of its own, so the scan for types must not take the next word for one.
  const types = kt ? c.replace(/\bcompanion\s+object\b(?![ \t]+[A-Za-z_])/g, (m) => ' '.repeat(m.length)) : c;
  for (const m of types.matchAll(/(^|[^\w.])(class|interface|enum(?:\s+class)?|record|object|struct|trait)\s+([A-Za-z_]\w*)(?:\s*<[^{(]*?>)?([^{;]*)\{/g)) {
    if (m[2] === 'object' && !kt && !scala) continue;
    if (m[2] === 'trait' && !scala) continue;
    const at = (m.index ?? 0) + m[1].length;
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const her = m[4] || '';
    let ext: string[] = [];
    let impl: string[] = [];
    const strip2 = (s: string): string[] => s.split(',').map((x) => x.replace(/\(.*$/, '').replace(/<.*$/, '').trim().split('.').pop() || '').filter((x) => /^[A-Za-z_]\w*$/.test(x));
    if (/\bextends\b|\bimplements\b/.test(her)) {
      ext = strip2((/extends\s+(.+?)(?=\s+implements\b|$)/.exec(her) || [])[1] || '');
      impl = strip2((/implements\s+(.+)$/.exec(her) || [])[1] || '');
    } else if (her.includes(':')) {
      const all = strip2(her.slice(her.indexOf(':') + 1).replace(/\bwhere\b.*$/, ''));
      if (kt) {
        const parts = her.slice(her.indexOf(':') + 1).split(',');
        parts.forEach((p, i) => (p.includes('(') ? ext : impl).push(all[i]));
        ext = ext.filter(Boolean);
        impl = impl.filter(Boolean);
      } else
        all.forEach((n, i) => {
          if (/^I[A-Z]/.test(n) || i > 0) impl.push(n);
          else ext.push(n);
        });
    }
    defAt.add((m.index ?? 0) + m[0].indexOf(m[3], m[1].length + m[2].length));
    ranged.push({ name: m[3], kind: m[2] === 'interface' || m[2] === 'trait' ? 'Interface' : 'Class', line: L(at), end: L(end), exported: !/\bprivate\b/.test(lineAt(c, starts[L(at) - 1])), ext, impl, sig: sigOf(lines, L(at)), doc: docAbove(lines, L(at)), calls: [], a: open, b: end });
    classes.push({ name: m[3], open, end });
  }
  // Its functions are called on the class around it (`Order.create()`), so they belong to that class.
  if (kt)
    for (const m of c.matchAll(/\bcompanion\s+object\b(?=\s*[:{])/g)) {
      const open = companionBody(c, m.index + m[0].length);
      const end = open < 0 ? -1 : matchClose(c, open);
      const outer = classes.filter((k) => k.open < m.index && m.index < k.end).sort((x, y) => y.open - x.open)[0];
      if (end >= 0 && outer) classes.push({ name: outer.name, open, end });
    }
  const addMethod = (owner: string, s: number, text: string, name: string, head?: { at: number; paren: number }): void => {
    const nameAt = head ? head.at : s + Math.max(0, text.search(new RegExp('\\b' + name + '(?:\\[[^\\]]+\\])?\\s*\\(')));
    const paren = head ? head.paren : c.indexOf('(', nameAt);
    const close = matchClose(c, paren);
    if (close < 0) return;
    defAt.add(nameAt);
    let open = bodyOpen(c, close + 1);
    // A bodyless declaration must not borrow a later method's block or become a call.
    if (open >= 0 && (kt || scala) && /\b(?:fun|def)\s+|}/.test(c.slice(close + 1, open))) return;
    if (open >= 0 && kt && !ktSignature(c.slice(close + 1, open))) return;
    let end = open < 0 ? -1 : matchClose(c, open);
    if (open < 0 && (kt || scala || cs)) {
      // Scope the expression marker to this signature, never to an assignment in the next method.
      const tail = kt ? c.slice(close + 1, close + 401) : lineAt(c, close + 1);
      const expression = (cs ? /^\s*=>/ : kt ? /^[^;={}]*=(?![=>])/ : /^\s*(?::[^;={}]*)?=(?![=>])/).exec(tail);
      if (expression && (!kt || ktSignature(expression[0].slice(0, -1)))) {
        open = close + expression[0].length;
        const block = /^\s*\{/.exec(c.slice(open + 1, open + 401));
        if (kt) end = ktExprEnd(c, open + 1, multiline);
        else if (block) {
          open += block[0].length;
          end = matchClose(c, open);
        } else end = close + 1 + tail.length;
      }
    }
    if (open < 0 || end < 0) return;
    ranged.push({ name: owner ? `${owner}.${name}` : name, kind: owner ? 'Method' : 'Function', line: L(s), end: L(end), exported: !/\bprivate\b/.test(text), owner: owner || undefined, sig: sigOf(lines, L(s)), doc: docAbove(lines, L(s)), calls: [], a: open, b: end });
  };
  const plain = new Set<string>();
  const extensions: Ranged[] = [];
  // A name in backticks is taken from the source. `.` and `#` separate the parts of a symbol id, so they are replaced.
  const addKotlin = (owner: string, s: number, text: string, from: number): void => {
    const head = ktHeader(c, from);
    if (!head) return;
    const count = ranged.length;
    addMethod(owner, s, text, src.slice(head.at, head.to).replace(/[.#]/g, '_'), head);
    if (ranged.length === count) return;
    const added = ranged[count];
    if (head.extension) extensions.push(added);
    else plain.add(added.name);
    if (/\bactual\b/.test(c.slice(s, from))) added.variant = 'actual';
  };
  for (const k of classes)
    for (const s of topLevelLines(c, k.open, k.end)) {
      const text = lineAt(c, s);
      const m = methodRe.exec(text);
      if (!m) continue;
      if (kt) {
        addKotlin(k.name, s, text, s + m[0].length);
        continue;
      }
      const name = scala ? m[1] : m[2];
      if (!scala && /^(return|new|throw|else|case|await|yield|using|var|val)$/.test(m[1])) continue;
      if (C_KW.has(name)) continue;
      addMethod(k.name, s, text, name);
    }
  if (kt || scala)
    for (const s of [0, ...[...c.matchAll(/\n/g)].map((m) => (m.index ?? 0) + 1)]) {
      if (classes.some((k) => s > k.open && s < k.end)) continue;
      const text = lineAt(c, s);
      const m = methodRe.exec(text);
      if (m && kt) addKotlin('', s, text, s + m[0].length);
      else if (m) addMethod('', s, text, m[1]);
    }
  for (const e of extensions) if (plain.has(e.name)) e.variant ??= 'extension';
  attribute(ranged, scanCalls(code, starts, defAt, kt ? KT_KW : C_KW), f.fileCalls);
  const impRe = cs ? /^[ \t]*using\s+(?:static\s+)?([\w.]+)\s*;/gm : kt || scala ? /^[ \t]*import\s+(\w+(?:\.(?!_\b)\w+)*)(\.[*_])?/gm : /^[ \t]*import\s+(?:static\s+)?([\w.]+?)(\.\*)?\s*;/gm;
  for (const m of c.matchAll(impRe)) {
    const spec = m[1];
    const star = !!m[2] || cs;
    const last = spec.split('.').pop() || spec;
    f.imports.push({ spec: star ? spec + '.*' : spec, names: star ? [] : [{ name: last, alias: last }], ns: '', line: L(m.index ?? 0) });
  }
  // Spring / ASP.NET routes: the annotation sits right above the handler method
  for (const m of src.matchAll(/@(Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?"([^"]*)"|\[Http(Get|Post|Put|Delete|Patch)\(\s*"([^"]*)"\s*\)\]/g)) {
    if (c[m.index] !== m[0][0]) continue;
    const line = L(m.index ?? 0);
    const handler = ranged.find((r) => r.kind === 'Method' && r.line > line && r.line <= line + 4);
    f.routes.push({ method: (m[1] || m[3] || 'ALL').replace('Request', 'ALL').toUpperCase(), path: m[2] ?? m[4] ?? '', line, handler: handler ? handler.name.split('.').pop() || '' : '' });
  }
  f.symbols = ranged.map(strip);
  return f;
}

/* ═════════════════════════════════════ Rust ═════════════════════════════════════ */

export function parseRust(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src, { single: false });
  const starts = lineStarts(src);
  const lines = src.split('\n');
  const L = (o: number): number => lineOf(starts, o);
  const ranged: Ranged[] = [];
  const defAt = new Set<number>();
  const impls: { type: string; trait: string; open: number; end: number }[] = [];
  for (const m of c.matchAll(/^[ \t]*impl(?:\s*<[^{]*?>)?\s+(?:([\w:]+)(?:\s*<[^{]*?>)?\s+for\s+)?([\w:]+)(?:\s*<[^{]*?>)?[^{;]*\{/gm)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    impls.push({ type: m[2].split('::').pop() || m[2], trait: m[1] ? m[1].split('::').pop() || '' : '', open, end: matchClose(c, open) });
  }
  for (const m of c.matchAll(/^[ \t]*(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|union)\s+([A-Za-z_]\w*)/gm)) {
    const at = m.index ?? 0;
    const open = bodyOpen(c, at + m[0].length);
    const end = open < 0 ? at + m[0].length : matchClose(c, open);
    defAt.add(at + m[0].lastIndexOf(m[2]));
    const traitsFor = impls.filter((i) => i.type === m[2] && i.trait).map((i) => i.trait);
    ranged.push({ name: m[2], kind: m[1] === 'trait' ? 'Interface' : 'Class', line: L(at), end: L(end), exported: /\bpub\b/.test(m[0]), impl: traitsFor, sig: sigOf(lines, L(at)), doc: docAbove(lines, L(at)), calls: [], a: open < 0 ? at : open, b: end });
  }
  for (const m of c.matchAll(/^[ \t]*(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"]*"\s+)?fn\s+([A-Za-z_]\w*)/gm)) {
    const at = m.index ?? 0;
    const paren = c.indexOf('(', at + m[0].length);
    const close = paren < 0 ? -1 : matchClose(c, paren);
    const open = close < 0 ? -1 : bodyOpen(c, close + 1, 600);
    if (open < 0) continue;
    const end = matchClose(c, open);
    const im = impls.find((i) => at > i.open && at < i.end);
    defAt.add(at + m[0].lastIndexOf(m[1]));
    ranged.push({ name: im ? `${im.type}.${m[1]}` : m[1], kind: im ? 'Method' : 'Function', line: L(at), end: L(end), exported: /\bpub\b/.test(m[0]), owner: im ? im.type : undefined, sig: sigOf(lines, L(at)), doc: docAbove(lines, L(at)), calls: [], a: open, b: end });
  }
  attribute(ranged, scanCalls(c, starts, defAt, RUST_KW, true), f.fileCalls);
  for (const m of c.matchAll(/^[ \t]*(?:pub\s+)?use\s+([^;]+);/gm)) {
    const u = m[1].replace(/\s*::\s*/g, '::').replace(/\s+/g, ' ').trim();
    const alias = (n: string): { name: string; alias: string } => {
      const [a, b] = n.trim().split(/\s+as\s+/);
      const name = a.split('::').pop() || a;
      return { name, alias: (b || name).trim() };
    };
    const br = /^(.*?)::\{(.*)\}$/.exec(u);
    if (br) f.imports.push({ spec: br[1], names: br[2].split(',').filter((n) => n.trim() && n.trim() !== 'self').map(alias), ns: '', line: L(m.index ?? 0) });
    else {
      const parts = u.split('::');
      const last = parts.pop() || '';
      f.imports.push({ spec: parts.join('::'), names: last === '*' ? [] : [alias(last)], ns: '', line: L(m.index ?? 0) });
    }
  }
  for (const m of c.matchAll(/^[ \t]*(?:pub\s+)?mod\s+(\w+)\s*;/gm)) f.imports.push({ spec: 'self::' + m[1], names: [], ns: m[1], line: L(m.index ?? 0) });
  f.symbols = ranged.map(strip);
  return f;
}
