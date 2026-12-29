/**
 * opendevv-graph/resolve.ts
 *
 * Cross-file resolution: turns per-file facts into the repository graph.
 *   1. Folder, file and symbol nodes; CONTAINS, DEFINES, MEMBER_OF.
 *   2. Imports resolved to files (relative paths with extension / index probing, @/ and ~/ aliases, Python dotted
 *      modules, Go and Java packages, C# namespaces, Rust crate paths) → IMPORTS, plus a per-file binding table.
 *   3. Heritage (EXTENDS / IMPLEMENTS), then calls, in tiers of decreasing confidence:
 *        same file 0.95 · imported binding 0.9 · namespace 0.9 · member of an imported/known class 0.85 ·
 *        this-member 0.9 / inherited 0.8 / same-folder mixin 0.7 · unique global name 0.6 · member guess ≤ 0.5 ·
 *        ambiguous candidates 0.35 each (at most three)
 *   4. RENDERS (JSX), HANDLES (routes), TESTS (test file → subject).
 * Barrel files are followed through `export * from` / `export { a } from` up to three hops.
 */
import type { EdgeType, FileFacts, GraphEdge, GraphNode, SymbolFact } from './types';
import { langOf } from './parse';

const JS_PROBE = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'];
/** Method names too common to guess a target from (unless the receiver is `this`). */
const NOISE = new Set(
  'get set push pop shift map filter forEach reduce then catch finally join split replace slice splice find findIndex includes has add delete clear keys values entries toString call apply bind log warn error info debug emit on off once trim toLowerCase toUpperCase indexOf startsWith endsWith match test exec parse stringify assign concat sort reverse some every fill flat flatMap at resolve reject all race preventDefault stopPropagation addEventListener removeEventListener setAttribute getAttribute querySelector querySelectorAll appendChild append remove createElement focus blur click write read close open send next max min abs floor ceil round random now format load save run start stop init update render setState json text append_child len str int float list dict items'.split(' '),
);
const BUILTIN_RECV = new Set('console Math JSON Object Array Promise Number String Date Reflect Symbol Map Set WeakMap URL Intl window document globalThis navigator localStorage sessionStorage performance crypto Buffer process module exports React ReactDOM os sys re json time datetime fmt strings errors log http io path fs util'.split(' '));
const BUILTIN_FN = new Set('setTimeout setInterval clearTimeout clearInterval requestAnimationFrame fetch parseInt parseFloat isNaN encodeURIComponent decodeURIComponent structuredClone queueMicrotask print len range str int float list dict set tuple isinstance getattr setattr hasattr super make append panic println format assert require'.split(' '));

const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const join = (dir: string, rel: string): string => {
  const out = dir ? dir.split('/') : [];
  for (const s of rel.split('/')) {
    if (s === '..') out.pop();
    else if (s && s !== '.') out.push(s);
  }
  return out.join('/');
};
const round2 = (n: number): number => Math.round(n * 100) / 100;

export interface Built {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  /** Calls the resolver could not place (for `check`). */
  unresolved: number;
  ambiguous: number;
}

type Hit = [string, number, string];

export function buildGraph(facts: Map<string, FileFacts>, files: { path: string; size: number }[]): Built {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  let unresolved = 0;
  let ambiguous = 0;
  const edge = (from: string, to: string, type: EdgeType, confidence: number, reason: string): void => {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const k = from + '|' + to + '|' + type;
    const e = edges.get(k);
    if (!e || e.confidence < confidence) edges.set(k, { from, to, type, confidence: round2(confidence), reason });
  };

  /* 1 · nodes */
  const pathSet = new Set(files.map((f) => f.path));
  for (const f of files) {
    const parts = f.path.split('/');
    for (let i = 0; i < parts.length - 1; i++) {
      const id = 'dir:' + parts.slice(0, i + 1).join('/');
      if (!nodes.has(id)) nodes.set(id, { id, kind: 'Folder', name: parts[i], file: '', line: 0, end: 0, exported: false, lang: 'other' });
    }
    nodes.set(f.path, { id: f.path, kind: 'File', name: parts[parts.length - 1], file: f.path, line: 0, end: 0, exported: false, lang: langOf(f.path) });
  }
  type PyScope = { end: number; parent?: PyScope; locals?: Map<string, string> };
  const pyScopes = new Map<string, PyScope>();
  const pyHandlers = new Map<string, string>();
  const topByFile = new Map<string, Map<string, string>>();
  const memberByOwner = new Map<string, Map<string, string>>();
  const globalTop = new Map<string, string[]>();
  const variants = new Set<string>();
  // A variant stands in for its function only when the function itself is not a candidate, so it adds no doubt to a call.
  const candidates = (ids: string[] = []): string[] => {
    const main = variants.size ? ids.filter((id) => !variants.has(id)) : ids;
    return main.length ? main : ids;
  };
  const methodsByName = new Map<string, string[]>();
  const classByName = new Map<string, string[]>();
  const fileDefault = new Map<string, string>();
  const symFacts = new Map<string, { s: SymbolFact; file: string }>();
  const add = <K, V>(m: Map<K, V[]>, k: K, v: V): void => {
    const a = m.get(k);
    if (a) a.push(v);
    else m.set(k, [v]);
  };
  for (const [path, ff] of facts) {
    if (!nodes.has(path)) continue;
    const top = new Map<string, string>();
    topByFile.set(path, top);
    const ownerIds = new Map<string, string>();
    let scope: PyScope | undefined;
    for (const s of ff.symbols) {
      let id = `${path}#${s.name}`;
      for (let k = 2; nodes.has(id); k++) id = `${path}#${s.name}~${k}`;
      nodes.set(id, { id, kind: s.kind, name: s.name, file: path, line: s.line, end: s.end, exported: s.exported, lang: ff.lang, sig: s.sig, doc: s.doc || undefined });
      symFacts.set(id, { s, file: path });
      // parsePy emits definitions in source order with inclusive end lines.
      // A nested def belongs to its enclosing function, never to the module.
      if (ff.lang === 'py' && (s.kind === 'Function' || s.kind === 'Method')) {
        while (scope && scope.end < s.line) scope = scope.parent;
        const parent: PyScope | undefined = scope;
        scope = { end: s.end, parent };
        pyScopes.set(id, scope);
        // parsePy records the decorated def's line, even for handlers local to an app factory.
        if (ff.routes.length) pyHandlers.set(`${path}:${s.line}:${s.name}`, id);
        if (parent && s.kind === 'Function') {
          parent.locals ??= new Map();
          parent.locals.set(s.name, id);
          nodes.get(id)!.exported = false;
          continue;
        }
      }
      if (s.variant) variants.add(id);
      if (s.kind === 'Method' && s.owner) {
        const member = s.name.slice(s.name.lastIndexOf('.') + 1);
        const oid = ownerIds.get(s.owner) || top.get(s.owner) || '';
        if (oid) {
          nodes.get(id)!.owner = oid;
          let mm = memberByOwner.get(oid);
          if (!mm) memberByOwner.set(oid, (mm = new Map()));
          if (!mm.has(member)) mm.set(member, id);
        }
        if (!ff.isTest) add(methodsByName, member, id);
      } else {
        if (!top.has(s.name)) top.set(s.name, id);
        if (s.kind === 'Class' || s.kind === 'Interface' || s.kind === 'Component') ownerIds.set(s.name, id);
        if (!ff.isTest && s.kind !== 'Route') add(globalTop, s.name, id);
        if (s.kind === 'Class' || s.kind === 'Interface' || s.kind === 'Component') add(classByName, s.name, id);
      }
    }
    if (ff.defaultName && top.has(ff.defaultName)) fileDefault.set(path, top.get(ff.defaultName)!);
    for (const r of ff.routes) {
      const id = `${path}#route:${r.method} ${r.path}`;
      if (!nodes.has(id)) nodes.set(id, { id, kind: 'Route', name: `${r.method} ${r.path}`, file: path, line: r.line, end: r.line, exported: true, lang: ff.lang });
    }
  }

  /* methods declared away from their owner (Go receivers in another file of the package, Rust impl blocks) */
  for (const [id, { s, file }] of symFacts) {
    const n = nodes.get(id)!;
    if (s.kind !== 'Method' || !s.owner || n.owner) continue;
    const pool = (classByName.get(s.owner) || []).filter((c) => dirOf(nodes.get(c)!.file) === dirOf(file));
    const oid = topByFile.get(file)?.get(s.owner) || pool[0] || ((classByName.get(s.owner) || []).length === 1 ? classByName.get(s.owner)![0] : '');
    if (!oid) continue;
    n.owner = oid;
    let mm = memberByOwner.get(oid);
    if (!mm) memberByOwner.set(oid, (mm = new Map()));
    const member = s.name.slice(s.name.lastIndexOf('.') + 1);
    if (!mm.has(member)) mm.set(member, id);
  }

  /* structural edges */
  for (const n of nodes.values()) {
    if (n.kind === 'Folder') {
      const parent = dirOf(n.id.slice(4));
      if (parent) edge('dir:' + parent, n.id, 'CONTAINS', 1, 'path');
    } else if (n.kind === 'File') {
      const d = dirOf(n.id);
      if (d) edge('dir:' + d, n.id, 'CONTAINS', 1, 'path');
    } else {
      edge(n.file, n.id, 'DEFINES', 1, 'defined');
      if (n.owner) edge(n.id, n.owner, 'MEMBER_OF', 1, 'member');
    }
  }

  /* 2 · imports */
  const suffix = new Map<string, string[]>(); // 'a/b/c' (no extension) → paths, for package-style lookups
  const dirFiles = new Map<string, string[]>();
  const nsFiles = new Map<string, string[]>();
  for (const p of pathSet) {
    const noExt = p.replace(/\.[^./]+$/, '');
    const segs = noExt.split('/');
    for (let i = 0; i < segs.length; i++) add(suffix, segs.slice(i).join('/'), p);
    add(dirFiles, dirOf(p), p);
  }
  for (const [p, ff] of facts) if (ff.pkg) add(nsFiles, ff.pkg, p);
  const probe = (base: string): string | null => {
    for (const e of JS_PROBE) if (pathSet.has(base + e)) return base + e;
    if (/\.[mc]?js$/.test(base)) {
      const b = base.replace(/\.[mc]?js$/, '');
      for (const e of ['.ts', '.tsx', '.mts', '.cts']) if (pathSet.has(b + e)) return b + e;
    }
    return null;
  };
  /** Lower-cased file name → paths (built on first use by resolveSpec). */
  let byBase: Map<string, string[]> | null = null;
  const resolveSpec = (from: string, spec: string): string[] => {
    const lang = langOf(from);
    if (lang === 'js') {
      let t: string | null = null;
      if (spec.startsWith('.')) t = probe(join(dirOf(from), spec));
      else if (/^[@~]\//.test(spec)) t = probe('src/' + spec.slice(2)) || probe(spec.slice(2)) || probe('app/' + spec.slice(2));
      else if (spec.startsWith('/')) t = probe(spec.slice(1));
      return t ? [t] : [];
    }
    if (lang === 'py') {
      const dots = (/^\.*/.exec(spec) || [''])[0].length;
      const rest = spec.slice(dots).replace(/\./g, '/');
      const cands: string[] = [];
      if (dots) {
        let base = dirOf(from);
        for (let i = 1; i < dots; i++) base = dirOf(base);
        cands.push(join(base, rest));
      } else cands.push(rest, 'src/' + rest);
      for (const c0 of cands) for (const e of ['.py', '/__init__.py']) if (pathSet.has(c0 + e)) return [c0 + e];
      const s = (suffix.get(rest) || []).filter((p) => p.endsWith('.py'));
      return s.length === 1 ? s : [];
    }
    if (lang === 'go') {
      const segs = spec.split('/');
      for (let i = 0; i < segs.length; i++) {
        const fs = (dirFiles.get(segs.slice(i).join('/')) || []).filter((p) => p.endsWith('.go') && !p.endsWith('_test.go'));
        if (fs.length) return fs;
      }
      return [];
    }
    if (lang === 'java' || lang === 'cs') {
      if (lang === 'cs' || spec.endsWith('.*')) {
        const pkg = spec.replace(/\.\*$/, '');
        const byNs = nsFiles.get(pkg) || [];
        if (byNs.length) return byNs.slice(0, 40);
        return (dirFiles.get(pkg.replace(/\./g, '/')) || []).slice(0, 40);
      }
      const s = suffix.get(spec.replace(/\./g, '/')) || [];
      return s.slice(0, 1);
    }
    if (lang === 'rust') {
      const parts = spec.split('::');
      let base = '';
      if (parts[0] === 'crate') {
        base = 'src';
        parts.shift();
      } else if (parts[0] === 'self') {
        base = dirOf(from);
        parts.shift();
      } else if (parts[0] === 'super') {
        base = dirOf(dirOf(from));
        parts.shift();
      } else return [];
      for (let k = parts.length; k >= 0; k--) {
        const p = join(base, parts.slice(0, k).join('/'));
        for (const e of ['.rs', '/mod.rs']) if (pathSet.has(p + e)) return [p + e];
      }
      return [];
    }
    // every other language (PHP, Ruby, C / C++, Objective-C, Swift, Dart, Zig, R, COBOL): a path relative to the file,
    // with the language's usual extensions, else the one file in the repository whose path ends with the spec
    // (C / Objective-C includes from include paths, COBOL copybooks, require_relative); case-insensitive for COBOL
    const EXT: Record<string, string[]> = { php: ['', '.php'], ruby: ['', '.rb'], cpp: ['', '.h', '.hpp'], objc: ['', '.h', '.m'], zig: ['', '.zig'], r: ['', '.R', '.r'], cobol: ['', '.cpy', '.cbl', '.cob'], dart: ['', '.dart'], swift: [''] };
    const exts = EXT[lang];
    if (!exts) return [];
    const rel = spec.startsWith('.') ? join(dirOf(from), spec) : spec.replace(/^\//, '');
    for (const e of exts) if (pathSet.has(rel + e)) return [rel + e];
    const tail = spec.replace(/^(\.\.?\/)+/, '').replace(/^\//, '').toLowerCase();
    if (!tail) return [];
    if (!byBase) {
      byBase = new Map<string, string[]>();
      for (const p of pathSet) {
        const k = (p.split('/').pop() || '').toLowerCase();
        (byBase.get(k) || byBase.set(k, []).get(k)!).push(p);
      }
    }
    for (const e of exts) {
      const want = (tail + e.toLowerCase()).toLowerCase();
      const hits = (byBase.get(want.split('/').pop() || '') || []).filter((p) => p.toLowerCase() === want || p.toLowerCase().endsWith('/' + want));
      if (hits.length === 1) return hits;
    }
    return [];
  };
  interface Bind {
    names: Map<string, { file: string; name: string }>;
    ns: Map<string, string[]>;
  }
  const binds = new Map<string, Bind>();
  const importsOf = new Map<string, Set<string>>();
  for (const [path, ff] of facts) {
    const b: Bind = { names: new Map(), ns: new Map() };
    binds.set(path, b);
    const mine = new Set<string>();
    importsOf.set(path, mine);
    for (const im of ff.imports) {
      const targets = resolveSpec(path, im.spec);
      for (const t of targets) {
        edge(path, t, 'IMPORTS', im.spec.startsWith('.') ? 0.95 : 0.85, ff.lang === 'go' || ff.lang === 'cs' ? 'package' : 'import');
        mine.add(t);
      }
      if (!targets.length) continue;
      if (im.ns) b.ns.set(im.ns, targets);
      for (const nm of im.names) {
        // Python `from pkg import module`: the name may itself be a submodule
        if (ff.lang === 'py') {
          const sub = resolveSpec(path, (im.spec.endsWith('.') ? im.spec : im.spec + '.') + nm.name);
          if (sub.length && !topByFile.get(targets[0])?.has(nm.name)) {
            b.ns.set(nm.alias, sub);
            edge(path, sub[0], 'IMPORTS', 0.9, 'import');
            continue;
          }
        }
        b.names.set(nm.alias, { file: targets[0], name: nm.name });
      }
    }
  }
  const lookupExport = (file: string, name: string, depth = 0): string | null => {
    if (name === 'default') return fileDefault.get(file) || null;
    const id = topByFile.get(file)?.get(name);
    if (id) return id;
    if (depth >= 3) return null;
    for (const re of facts.get(file)?.reexports || []) {
      let want = name;
      if (re.names !== '*') {
        const hit = re.names.find((n) => n === name || n.startsWith(name + '='));
        if (!hit) continue;
        want = hit.includes('=') ? hit.split('=')[1] : hit;
      }
      for (const t of resolveSpec(file, re.spec)) {
        const r = lookupExport(t, want, depth + 1);
        if (r) return r;
      }
    }
    return null;
  };

  /* 3 · heritage */
  const parents = new Map<string, string[]>();
  const resolveType = (file: string, name: string): Hit | null => {
    const same = topByFile.get(file)?.get(name);
    if (same) return [same, 0.95, 'same-file'];
    const im = binds.get(file)?.names.get(name);
    if (im) {
      const t = lookupExport(im.file, im.name);
      if (t) return [t, 0.9, 'import'];
    }
    const g = classByName.get(name) || [];
    if (g.length === 1) return [g[0], 0.6, 'global-unique'];
    return null;
  };
  for (const [id, { s, file }] of symFacts) {
    for (const [list, type] of [
      [s.ext || [], 'EXTENDS'],
      [s.impl || [], 'IMPLEMENTS'],
    ] as [string[], EdgeType][])
      for (const nm of list) {
        const r = resolveType(file, nm);
        if (!r) continue;
        edge(id, r[0], type, r[1], r[2]);
        if (type === 'EXTENDS') add(parents, id, r[0]);
      }
  }

  /* 3 · calls */
  // `this.ws.write()` / `store.notify()`: a receiver named like an owner ('ws' ~ Workspace, 'store' ~ Store) picks it
  const abbrev = (r: string, owner: string): boolean => {
    const a = r.toLowerCase();
    const o = owner.toLowerCase();
    if (a.length < 2 || a[0] !== o[0]) return false;
    if (o.startsWith(a) || a.startsWith(o)) return true;
    let k = 0;
    for (const ch of o) if (ch === a[k]) k++;
    return k === a.length;
  };
  const byReceiver = (recv: string, name: string): Hit[] => {
    const r = recv.split('.').pop() || '';
    if (!r || r === 'this' || r === 'self') return [];
    const cands = candidates((methodsByName.get(name) || []).filter((id) => {
      const o = nodes.get(nodes.get(id)!.owner || '');
      return !!o && abbrev(r, o.name);
    }));
    if (cands.length === 1) return [[cands[0], 0.65, 'receiver-name']];
    if (cands.length > 1 && cands.length <= 3) return cands.map((id): Hit => [id, 0.4, 'ambiguous']);
    return [];
  };
  /** The method `name` of the class `ownerId`: its own, else the nearest inherited one. */
  const ownMember = (ownerId: string | undefined, name: string): Hit | null => {
    if (!ownerId) return null;
    const m = memberByOwner.get(ownerId)?.get(name);
    if (m) return [m, 0.9, 'this-member'];
    const seen = new Set<string>();
    const stack = [...(parents.get(ownerId) || [])];
    while (stack.length) {
      const p = stack.shift() as string;
      if (seen.has(p)) continue;
      seen.add(p);
      const m2 = memberByOwner.get(p)?.get(name);
      if (m2) return [m2, 0.8, 'inherited'];
      stack.push(...(parents.get(p) || []));
    }
    return null;
  };
  const resolveCall = (file: string, ownerId: string | undefined, name: string, recv: string, isNew?: boolean, from?: string): Hit[] => {
    const b = binds.get(file);
    const head = recv.split('.')[0];
    if (!recv) {
      for (let scope = from ? pyScopes.get(from) : undefined; scope; scope = scope.parent) {
        const local = scope.locals?.get(name);
        if (local) return [[local, 0.95, 'same-file']];
      }
      // Java, Kotlin, Scala and C# call a method of the class without a receiver: `check()` means `this.check()`. A method
      // that calls its own name may hand over to a function outside the class, and a name the file imports means the import.
      const own = ownerId && !isNew && /^(java|cs)$/.test(langOf(file)) ? ownMember(ownerId, name) : null;
      if (own && own[0] !== from && !facts.get(file)!.imports.some((im) => im.names.some((n) => n.alias === name))) return [own];
      const same = topByFile.get(file)?.get(name);
      // An `actual` function that calls its own name means a shared overload in another file, when there is one.
      const shared = !!same && symFacts.get(same)!.s.variant === 'actual' && candidates(globalTop.get(name)).some((id) => !variants.has(id));
      if (same && !shared) return [[same, 0.95, 'same-file']];
      const im = b?.names.get(name);
      if (im) {
        const t = lookupExport(im.file, im.name);
        if (t) return [[t, 0.9, 'import']];
      }
      if (langOf(file) === 'go')
        for (const f2 of dirFiles.get(dirOf(file)) || []) {
          const id = topByFile.get(f2)?.get(name);
          if (id) return [[id, 0.85, 'same-package']];
        }
      if (BUILTIN_FN.has(name)) return [];
      const pool = isNew ? classByName.get(name) || [] : candidates(globalTop.get(name));
      if (pool.length === 1) return [[pool[0], 0.6, 'global-unique']];
      if (pool.length > 1 && pool.length <= 3) return pool.map((id): Hit => [id, 0.35, 'ambiguous']);
      return [];
    }
    if (head === 'this' || head === 'self' || head === 'cls') {
      if (recv === head) {
        const own = ownMember(ownerId, name);
        if (own) return [own];
        // mixins: `this.notify()` inside an object of functions mixed into a class elsewhere
        const cands = candidates(methodsByName.get(name));
        const near = cands.filter((id) => dirOf(nodes.get(id)!.file) === dirOf(file));
        const pick = near.length ? near : cands;
        if (pick.length === 1) return [[pick[0], near.length ? 0.7 : 0.55, 'this-mixin']];
        if (pick.length > 1 && pick.length <= 3) return pick.map((id): Hit => [id, 0.35, 'ambiguous']);
        return [];
      }
      const named = byReceiver(recv, name);
      if (named.length) return named;
      if (NOISE.has(name)) return [];
      const cands = candidates(methodsByName.get(name));
      if (cands.length === 1) return [[cands[0], 0.5, 'member-guess']];
      if (cands.length === 2) return cands.map((id): Hit => [id, 0.3, 'ambiguous']);
      return [];
    }
    const nsT = b?.ns.get(recv) || b?.ns.get(head);
    if (nsT)
      for (const f2 of nsT) {
        const t = lookupExport(f2, name);
        if (t) return [[t, 0.9, 'namespace']];
      }
    if (BUILTIN_RECV.has(head) && !b?.names.has(head)) return [];
    const im = b?.names.get(head);
    if (im) {
      const t = lookupExport(im.file, im.name);
      if (t) {
        const m = memberByOwner.get(t)?.get(name);
        if (m) return [[m, 0.85, 'imported-member']];
      }
    }
    const local = topByFile.get(file)?.get(head);
    if (local) {
      const m = memberByOwner.get(local)?.get(name);
      if (m) return [[m, 0.85, 'local-member']];
    }
    if (/^[A-Z]/.test(head))
      for (const cid of classByName.get(head) || []) {
        const m = memberByOwner.get(cid)?.get(name);
        if (m) return [[m, 0.7, 'class-member']];
      }
    const named = byReceiver(recv, name);
    if (named.length) return named;
    if (NOISE.has(name)) return [];
    const cands = candidates(methodsByName.get(name));
    if (cands.length === 1) return [[cands[0], 0.45, 'member-guess']];
    return [];
  };
  const callEdges = (fromId: string, file: string, ownerId: string | undefined, calls: SymbolFact['calls']): void => {
    for (const cf of calls) {
      const hits = resolveCall(file, ownerId, cf.name, cf.recv === '?' ? 'obj' : cf.recv, cf.isNew, fromId);
      if (!hits.length) unresolved++;
      if (hits.length > 1) ambiguous++;
      for (const [to, conf, why] of hits) edge(fromId, to, 'CALLS', conf, cf.isNew ? 'new ' + why : why);
    }
  };
  for (const [id, { s, file }] of symFacts) {
    const n = nodes.get(id)!;
    callEdges(id, file, n.kind === 'Method' ? n.owner : n.kind === 'Class' ? id : undefined, s.calls);
    for (const r of s.renders || []) {
      const hit = resolveType(file, r.split('.').pop() as string) || resolveCall(file, undefined, r, '')[0];
      if (hit) edge(id, hit[0], 'RENDERS', hit[1], hit[2]);
    }
  }
  for (const [path, ff] of facts) callEdges(path, path, undefined, ff.fileCalls);

  /* 4 · routes and tests */
  for (const [path, ff] of facts) {
    for (const r of ff.routes) {
      const rid = `${path}#route:${r.method} ${r.path}`;
      edge(path, rid, 'DEFINES', 1, 'route');
      let target: string | null = null;
      if (r.handler) {
        const parts = r.handler.split('.');
        const name = parts.pop() as string;
        const local = ff.lang === 'py' && !parts.length ? pyHandlers.get(`${path}:${r.line}:${name}`) : undefined;
        target = local ?? resolveCall(path, undefined, name, parts.join('.'))[0]?.[0] ?? null;
      }
      if (!target) {
        const inner = ff.symbols.filter((s) => s.line <= r.line && s.end >= r.line).sort((a, b) => a.end - a.line - (b.end - b.line))[0];
        if (inner) target = topByFile.get(path)?.get(inner.name) || `${path}#${inner.name}`;
      }
      if (target) edge(rid, target, 'HANDLES', r.handler ? 0.9 : 0.8, r.handler ? 'handler' : 'inline');
    }
    if (ff.isTest) {
      for (const t of importsOf.get(path) || []) if (!facts.get(t)?.isTest) edge(path, t, 'TESTS', 0.9, 'imports subject');
      const subject = path.replace(/(\.|_)(test|spec)(?=\.[^.]+$)/, '').replace(/(^|\/)test_/, '$1').replace(/(^|\/)__tests__\//, '$1');
      if (subject !== path) for (const e of JS_PROBE.slice(0, 5)) if (pathSet.has(subject.replace(/\.[^./]+$/, '') + e)) edge(path, subject.replace(/\.[^./]+$/, '') + e, 'TESTS', 0.8, 'naming');
    }
  }
  return { nodes, edges: [...edges.values()], unresolved, ambiguous };
}
