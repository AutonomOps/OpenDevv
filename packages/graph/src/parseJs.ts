/**
 * opendevv-graph/parseJs.ts
 *
 * JavaScript / TypeScript facts (JSX, and the script blocks of Vue and Svelte files): functions, arrow functions,
 * classes with their methods and heritage, interfaces and type aliases, objects of functions (the mixin pattern
 * OpenDevv itself uses), React components and hooks, imports / re-exports / exports, HTTP routes (Express-style
 * routers, Next.js route handlers and API pages), the URLs a file requests, and every call site attributed to the
 * innermost symbol whose body contains it.
 *
 * Patterns run on blanked text (scan.ts), so comments and strings never produce false definitions or calls.
 */
import type { CallFact, ImportFact, NodeKind, ReexportFact, RouteFact, SymbolFact } from './types';
import { blankC, bodyOpen, docAbove, exprEnd, lineAt, lineOf, lineStarts, matchClose, sigOf, topLevelLines } from './scan';

/** Facts one language parser returns; parse.ts adds the language-independent fields. */
export interface LangFacts {
  symbols: SymbolFact[];
  imports: ImportFact[];
  reexports: ReexportFact[];
  routes: RouteFact[];
  urls: { path: string; line: number }[];
  fileCalls: CallFact[];
  pkg: string;
  defaultName: string;
  exportNames: string[];
}

export const emptyFacts = (): LangFacts => ({ symbols: [], imports: [], reexports: [], routes: [], urls: [], fileCalls: [], pkg: '', defaultName: '', exportNames: [] });

/** A symbol plus its body offsets (a..b) in the blanked text, used to attribute call sites. */
export interface Ranged extends SymbolFact {
  a: number;
  b: number;
}

/** Call-like words that are not calls. */
const KW = new Set('if for while switch catch return function typeof instanceof new await yield super import require export case do else try finally throw delete void in of with this'.split(' '));
/** Member names that are not methods. */
const NOT_MEMBER = new Set('if for while switch catch return function typeof new await yield import export case do else try throw delete void with super this'.split(' '));

/** Attributes call sites to the innermost symbol whose body contains them; the rest become module-level calls. */
export function attribute(ranged: Ranged[], calls: (CallFact & { at: number })[], fileCalls: CallFact[]): void {
  const bySize = [...ranged].sort((x, y) => x.b - x.a - (y.b - y.a));
  const seen = new Map<Ranged | null, Set<string>>();
  for (const c of calls) {
    const s = bySize.find((r) => c.at > r.a && c.at < r.b) || null;
    const key = c.recv + '.' + c.name;
    let set = seen.get(s);
    if (!set) seen.set(s, (set = new Set()));
    if (set.has(key)) continue; // one fact per callee per symbol is enough for the graph
    set.add(key);
    const fact: CallFact = { name: c.name, recv: c.recv, line: c.line };
    if (c.isNew) fact.isNew = true;
    if (s) s.calls.push(fact);
    else fileCalls.push(fact);
  }
}

/** Removes the offsets used only during parsing. */
export const strip = (r: Ranged): SymbolFact => {
  const { a: _a, b: _b, ...s } = r;
  return s;
};

const lastSeg = (s: string): string => s.trim().replace(/<.*$/, '').split('.').pop() || '';
const list = (s?: string): string[] =>
  (s || '')
    .split(',')
    .map((x) => lastSeg(x.replace(/\(.*$/, '')))
    .filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));

/** Normalises a requested URL: drops the origin, query and hash; template holes become :param. */
export const normUrl = (u: string): string =>
  u
    .replace(/^[a-z]+:\/\/[^/]+/i, '')
    .replace(/\$\{[^}]*\}/g, ':param')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '') || '/';

export function parseJs(path: string, src: string): LangFacts {
  const f = emptyFacts();
  const c = blankC(src, { backtick: true, regex: true, templates: true });
  const starts = lineStarts(src);
  const lines = src.split('\n');
  const L = (off: number): number => lineOf(starts, off);
  const jsxFile = /\.m?[jt]sx$/i.test(path);
  const real = (i: number): boolean => c[i] === src[i]; // code, not a comment or string
  const ranged: Ranged[] = [];
  const defAt = new Set<number>(); // offsets of defined names, so definitions are not read as calls

  const fnKind = (name: string, a: number, b: number): NodeKind => {
    if (/^use[A-Z0-9]/.test(name)) return 'Hook';
    if (/^[A-Z]/.test(name) && (jsxFile || /<\/?[A-Za-z][\w.]*[\s>/]|createElement\(/.test(c.slice(a, b)))) return 'Component';
    return 'Function';
  };
  const push = (name: string, kind: NodeKind, at: number, nameAt: number, a: number, b: number, exported: boolean, extra: Partial<SymbolFact> = {}): Ranged => {
    const line = L(at);
    const r: Ranged = { name, kind, line, end: L(Math.max(b, at)), exported, sig: sigOf(lines, L(nameAt)), doc: docAbove(lines, line), calls: [], a, b, ...extra };
    ranged.push(r);
    defAt.add(nameAt);
    return r;
  };
  /** Body after an arrow: a block, or an expression up to its closing bracket or the line end. */
  const arrowBody = (from: number): [number, number] => {
    const arrow = c.indexOf('=>', from);
    if (arrow < 0) return [-1, -1];
    let i = arrow + 2;
    while (i < c.length && /\s/.test(c[i])) i++;
    if (c[i] === '{') return [i, matchClose(c, i)];
    // Ranges exclude their opening delimiter. A concise body can begin with the callee itself.
    return [i - 1, exprEnd(c, i)];
  };

  /* function declarations */
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*(?:<[^>()]*>)?\s*\(/g)) {
    const at = (m.index ?? 0) + m[1].length;
    const name = m[3];
    const nameAt = (m.index ?? 0) + m[0].indexOf(name, m[0].indexOf('function') + 8);
    const close = matchClose(c, (m.index ?? 0) + m[0].length - 1);
    const open = close < 0 ? -1 : bodyOpen(c, close + 1);
    if (open < 0) continue; // TypeScript overload or `declare function`
    const end = matchClose(c, open);
    if (end < 0) continue;
    push(name, fnKind(name, open, end), at, nameAt, open, end, !!m[2]);
    if (m[2] && m[2].includes('default')) f.defaultName = name;
  }

  /* const name = (…) => …, function expressions, memo / forwardRef wrappers */
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]{1,160}?)?=\s*(?:async\s+)?(function\b[^(]*\(|(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=;{]{1,120}?)?=>|(?:React\s*\.\s*)?(?:memo|forwardRef|observer)\s*\()/g)) {
    const at = (m.index ?? 0) + m[1].length;
    const name = m[3];
    const nameAt = (m.index ?? 0) + m[0].indexOf(name, m[1].length);
    const tail = (m.index ?? 0) + m[0].length;
    let open = -1;
    let end = -1;
    if (m[4].startsWith('function')) {
      const close = matchClose(c, tail - 1);
      open = close < 0 ? -1 : bodyOpen(c, close + 1);
      end = open < 0 ? -1 : matchClose(c, open);
    } else if (m[4].endsWith('=>')) [open, end] = arrowBody(tail - 2);
    else {
      // memo(…) / forwardRef(…): the wrapped function's body
      const wrapEnd = matchClose(c, tail - 1);
      const inner = c.indexOf('{', tail);
      if (inner > 0 && wrapEnd > inner) [open, end] = [inner, matchClose(c, inner)];
    }
    if (open < 0 || end < 0) continue;
    push(name, fnKind(name, open, end), at, nameAt, open, end, !!m[2]);
  }

  /* members of a class body or of an object literal of functions */
  const members = (open: number, close: number, owner: string, exported: boolean): number => {
    let n = 0;
    for (const s of topLevelLines(c, open, close)) {
      const text = lineAt(c, s);
      const indent = text.length - text.trimStart().length;
      const mm = /^\s*(?:(?:public|private|protected|static|async|override|readonly|abstract|declare|get|set)\s+)*\*?\s*(#?[A-Za-z_$][\w$]*)\s*\??\s*(?:<[^>()]*>)?\s*\(/.exec(text);
      if (mm && !NOT_MEMBER.has(mm[1])) {
        const close2 = matchClose(c, s + mm[0].length - 1);
        const open2 = close2 < 0 ? -1 : bodyOpen(c, close2 + 1);
        if (open2 < 0 || open2 > close) continue;
        const end2 = matchClose(c, open2);
        if (end2 < 0) continue;
        push(`${owner}.${mm[1]}`, 'Method', s + indent, s + text.indexOf(mm[1], indent), open2, end2, exported, { owner });
        n++;
        continue;
      }
      const pm = /^\s*(?:(?:public|private|protected|static|readonly)\s+)*(#?[A-Za-z_$][\w$]*)\s*\??\s*(?::[^=;]{1,160}?)?(=|:)\s*(?:async\s+)?(function\b[^(]*\(|(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=;{]{1,120}?)?=>)/.exec(text);
      if (pm && !NOT_MEMBER.has(pm[1])) {
        let a = -1;
        let b = -1;
        if (pm[3].startsWith('function')) {
          const close2 = matchClose(c, s + pm[0].length - 1);
          a = close2 < 0 ? -1 : bodyOpen(c, close2 + 1);
          b = a < 0 ? -1 : matchClose(c, a);
        } else [a, b] = arrowBody(s + pm[0].length - 2);
        if (a < 0 || b < 0 || a > close) continue;
        push(`${owner}.${pm[1]}`, 'Method', s + indent, s + text.indexOf(pm[1], indent), a, b, exported, { owner });
        n++;
      }
    }
    return n;
  };

  /* classes */
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)(?:\s*<[^{]*?>)?(?:\s+extends\s+([A-Za-z_$][\w$.]*)(?:\s*<[^{]*?>)?(?:\([^)]*\))?)?(?:\s+implements\s+([^{]+?))?\s*\{/g)) {
    const at = (m.index ?? 0) + m[1].length;
    const name = m[3];
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const react = !!m[4] && /^(React\.)?(Pure)?Component$/.test(m[4]);
    push(name, react ? 'Component' : 'Class', at, (m.index ?? 0) + m[0].indexOf(name, m[0].indexOf('class') + 5), open, end, !!m[2], {
      ext: m[4] && !react ? [lastSeg(m[4])] : [],
      impl: list(m[5]),
    });
    if (m[2] && m[2].includes('default')) f.defaultName = name;
    members(open, end, name, !!m[2]);
  }

  /* interfaces and type aliases */
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+)?interface\s+([A-Za-z_$][\w$]*)(?:\s*<[^{]*?>)?(?:\s+extends\s+([^{]+?))?\s*\{/g)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    push(m[3], 'Interface', (m.index ?? 0) + m[1].length, (m.index ?? 0) + m[0].indexOf(m[3], m[0].indexOf('interface') + 9), open, end, !!m[2], { ext: list(m[4]) });
  }
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^=]*?>)?\s*=(?![=>])/g)) {
    const eq = (m.index ?? 0) + m[0].length;
    const end = exprEnd(c, eq);
    push(m[3], 'Interface', (m.index ?? 0) + m[1].length, (m.index ?? 0) + m[0].indexOf(m[3], m[0].indexOf('type') + 4), eq, end, !!m[2], { sig: `type ${m[3]}` });
  }

  /* objects of functions: `export const storeMethods = { async open() {…}, close: () => … }` */
  for (const m of c.matchAll(/(^|[^\w$.])(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]{1,160}?)?=\s*\{/g)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const end = matchClose(c, open);
    if (end < 0) continue;
    const before = ranged.length;
    if (members(open, end, m[3], !!m[2]) > 0) {
      const box = push(m[3], 'Class', (m.index ?? 0) + m[1].length, (m.index ?? 0) + m[0].indexOf(m[3], m[1].length), open, end, !!m[2], { sig: `${m[3]} = { … } (object of functions)` });
      // keep the container before its members so owners resolve in order
      ranged.splice(ranged.indexOf(box), 1);
      ranged.splice(before, 0, box);
    }
  }

  /* call sites */
  const calls: (CallFact & { at: number })[] = [];
  for (const m of c.matchAll(/(\bnew\s+)?([A-Za-z_$#][\w$]*(?:\s*\??\.\s*[A-Za-z_$#][\w$]*)*)\s*(?:<[^<>()=;]*>)?\s*\(/g)) {
    const start = (m.index ?? 0) + (m[1] ? m[1].length : 0);
    const chain = m[2].replace(/\s+/g, '').replace(/\?\./g, '.');
    const parts = chain.split('.');
    const name = parts.pop() as string;
    let recv = parts.join('.');
    const nameAt = start + m[2].lastIndexOf(name);
    if (defAt.has(nameAt)) continue;
    if (!recv && KW.has(name)) continue;
    if (/\bfunction\s*\*?\s*$/.test(c.slice(Math.max(0, start - 12), start))) continue;
    if (!recv && c[start - 1] === '.') recv = '?'; // `a().b()`: receiver unknown
    calls.push({ name, recv, line: L(nameAt), at: nameAt, isNew: !!m[1] });
  }
  attribute(ranged, calls, f.fileCalls);

  /* components rendered */
  for (const r of ranged) {
    if (r.kind !== 'Component' && !(r.kind === 'Function' && jsxFile)) continue;
    const body = c.slice(r.a, r.b);
    const names = new Set<string>();
    for (const m of body.matchAll(/<([A-Z][\w$]*(?:\.[A-Z][\w$]*)?)(?=[\s/>])/g)) names.add(m[1]);
    for (const m of body.matchAll(/(?:createElement|\bh)\(\s*([A-Z][\w$]*)/g)) names.add(m[1]);
    names.delete(r.name);
    if (names.size) r.renders = [...names].slice(0, 40);
  }

  /* imports, re-exports, exports */
  const clause = (cl: string, spec: string, line: number): ImportFact => {
    const names: { name: string; alias: string }[] = [];
    const ns = (/\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(cl) || [])[1] || '';
    const br = /\{([^}]*)\}/.exec(cl);
    if (br)
      for (const part of br[1].split(',')) {
        const p = part.trim().replace(/^type\s+/, '');
        if (!p) continue;
        const [a, b] = p.split(/\s+as\s+/);
        names.push({ name: a.trim(), alias: (b || a).trim() });
      }
    const def = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(cl);
    if (def && def[1] !== 'type') names.push({ name: 'default', alias: def[1] });
    return { spec, names, ns, line };
  };
  for (const m of src.matchAll(/\bimport\s+(type\s+)?([\w$*{}\s,]+?)\s+from\s*['"]([^'"]+)['"]/g)) if (real(m.index ?? 0)) f.imports.push(clause(m[2], m[3], L(m.index ?? 0)));
  for (const m of src.matchAll(/\bimport\s*\(?\s*['"]([^'"]+)['"]\s*\)?/g)) if (real(m.index ?? 0)) f.imports.push({ spec: m[1], names: [], ns: '', line: L(m.index ?? 0) });
  for (const m of src.matchAll(/(?:\b(?:const|let|var)\s+(?:([A-Za-z_$][\w$]*)|\{([^}]*)\})\s*=\s*)?\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (!real(m.index ?? 0)) continue;
    const names = (m[2] || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const [a, b] = p.split(':').map((x) => x.trim());
        return { name: a, alias: b || a };
      });
    f.imports.push({ spec: m[3], names, ns: m[1] || '', line: L(m.index ?? 0) });
  }
  for (const m of src.matchAll(/\bexport\s+(?:type\s+)?(\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g)) {
    if (!real(m.index ?? 0)) continue;
    const names: string[] | '*' = m[1].startsWith('*')
      ? '*'
      : m[1]
          .slice(1, -1)
          .split(',')
          .map((p) => p.trim().replace(/^type\s+/, ''))
          .filter(Boolean)
          .map((p) => {
            const [a, b] = p.split(/\s+as\s+/).map((x) => x.trim());
            return b ? `${b}=${a}` : a;
          });
    f.reexports.push({ spec: m[2], names });
    f.imports.push({ spec: m[2], names: [], ns: '', line: L(m.index ?? 0) });
  }
  for (const m of c.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    if (/^\s*from/.test(c.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 8))) continue;
    for (const p of m[1].split(',')) {
      const a = p.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '');
      if (a) f.exportNames.push(a);
    }
  }
  const cjs = /\bmodule\.exports\s*=\s*\{([^}]*)\}/.exec(c);
  if (cjs) for (const p of cjs[1].split(',')) f.exportNames.push(p.split(':').pop()!.trim());
  for (const m of c.matchAll(/\b(?:module\.)?exports\.([A-Za-z_$][\w$]*)\s*=/g)) f.exportNames.push(m[1]);
  const dm = /\bexport\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/m.exec(c) || /\bmodule\.exports\s*=\s*([A-Za-z_$][\w$]*)\s*;?\s*$/m.exec(c);
  if (dm && !/^(class|function|async)$/.test(dm[1])) f.defaultName = dm[1];

  /* HTTP routes */
  for (const m of src.matchAll(/\b(?:app|router|server|api|routes?|fastify|r)\s*\.\s*(get|post|put|patch|delete|all|options|head)\s*\(\s*['"`]([^'"`]+)['"`]\s*(?:,([^)]*))?/g)) {
    if (!real(m.index ?? 0)) continue;
    const args = (m[3] || '').trim();
    const inline = !args || /=>|function/.test(args);
    f.routes.push({ method: m[1].toUpperCase(), path: m[2], line: L(m.index ?? 0), handler: inline ? '' : ((/([A-Za-z_$][\w$.]*)\s*$/.exec(args) || [])[1] || '') });
  }
  const appRoute = /(^|\/)app\/(.*?)\/?route\.[jt]sx?$/.exec(path);
  if (appRoute)
    for (const r of ranged)
      if (/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(r.name))
        f.routes.push({ method: r.name, path: '/' + appRoute[2].split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/'), line: r.line, handler: r.name });
  const apiPage = /(^|\/)pages\/api\/(.+?)\.[jt]sx?$/.exec(path);
  if (apiPage) f.routes.push({ method: 'ALL', path: '/api/' + apiPage[2].replace(/(^|\/)index$/, ''), line: 1, handler: f.defaultName || '' });

  /* URLs this file requests */
  const requestPath = (literal: string, plus?: string) =>
    plus && literal.endsWith('/') && !/[?#]/.test(literal)
      ? normUrl(literal).replace(/\/+$/, '') + '/:param'
      : normUrl(literal);
  for (const m of src.matchAll(/\b(?:fetch|axios(?:\s*\.\s*(?:get|post|put|patch|delete))?|\$\s*\.\s*(?:get|post|ajax)|ky(?:\s*\.\s*(?:get|post|put|delete))?)\s*\(\s*['"`]([^'"`]*\/[^'"`]*)['"`]\s*(\+)?/g))
    if (real(m.index ?? 0)) f.urls.push({ path: requestPath(m[1], m[2]), line: L(m.index ?? 0) });
  // API helpers called with a path literal: apiGet('/api/orders/' + id), http.post('/v1/x'), client.request('/a').
  // A concatenated tail becomes one :param segment.
  for (const m of src.matchAll(/\b([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)?)\s*\(\s*['"`](\/[^'"`\s]*)['"`]\s*(\+)?/g)) {
    if (!real(m.index ?? 0) || !/(fetch|api|http|request|client|axios|ky|get|post|put|patch|delete|load|send)/i.test(m[1]) || /^(fetch|axios|ky)$/.test(m[1])) continue;
    if (/\.(get|post|put|patch|delete|all|use|options|head)$/i.test(m[1].replace(/\s/g, '')) && /^(app|router|server|api|routes?|fastify|r)\./.test(m[1].replace(/\s/g, ''))) continue; // a route definition, not a request
    const p = requestPath(m[2], m[3]);
    if (!f.urls.some((u) => u.path === p && u.line === L(m.index ?? 0))) f.urls.push({ path: p, line: L(m.index ?? 0) });
  }

  f.symbols = ranged.map(strip);
  return f;
}
