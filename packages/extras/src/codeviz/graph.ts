/**
 * extras/codeviz/graph.ts
 *
 * Turns per-file facts into a dependency graph and its health metrics, all locally:
 *   resolution  relative imports, tsconfig "paths" and @/ ~/ aliases, Python packages, Java / Kotlin packages and
 *               classes, Go module paths, Rust crate paths; everything else is an external package (or a builtin)
 *   metrics     fan-in, fan-out, instability (Ce / (Ca + Ce)), strongly connected components (Tarjan) for import
 *               cycles, orphans, entry points, longest dependency chain, hotspots
 *   packages    declared dependencies (package.json, requirements.txt, pyproject, pom.xml, go.mod, Cargo.toml) against
 *               what the code imports: unused, undeclared, tooling-only
 */
import type { XFile } from '../files';
import { parseFile, type FileFacts } from './parse';

export interface Edge {
  from: string;
  to: string;
  /** Imported names, when the statement lists them. */
  names: string[];
  typeOnly: boolean;
}

export interface PackageUse {
  name: string;
  kind: 'runtime' | 'dev' | 'imported' | 'builtin';
  users: string[];
  declared: boolean;
  status: 'ok' | 'unused' | 'undeclared' | 'tooling' | 'builtin';
}

export interface FileMetrics {
  fanIn: number;
  fanOut: number;
  instability: number;
  inCycle: boolean;
  orphan: boolean;
  entry: boolean;
  depth: number;
  hotspot: number;
}

export interface Analysis {
  project: string;
  files: FileFacts[];
  byPath: Map<string, FileFacts>;
  edges: Edge[];
  external: { from: string; pkg: string }[];
  packages: PackageUse[];
  metrics: Map<string, FileMetrics>;
  cycles: string[][];
  maxDepth: number;
  ms: number;
}

const NODE_BUILTINS = new Set('assert buffer child_process cluster crypto dgram dns events fs http http2 https module net os path perf_hooks process querystring readline stream string_decoder timers tls tty url util v8 vm worker_threads zlib test'.split(' '));
const PY_STDLIB = new Set('os sys re json math time datetime typing collections itertools functools pathlib logging subprocess asyncio dataclasses enum abc uuid random hashlib base64 io csv sqlite3 unittest argparse shutil tempfile threading contextlib copy decimal statistics string textwrap traceback http urllib socket email inspect pickle glob fnmatch heapq bisect secrets zoneinfo'.split(' '));
const TOOLING = /^(@types\/|typescript$|eslint|prettier|vite$|vitest$|jest$|ts-node$|tsx$|nodemon$|tailwindcss$|postcss$|autoprefixer$|husky$|lint-staged$|@vitejs\/|@testing-library\/|webpack|babel|@babel\/|rollup|esbuild$|turbo$|concurrently$|cross-env$|dotenv-cli$|playwright$|@playwright\/|cypress$|storybook|@storybook\/|sass$|less$|pytest|black$|ruff$|mypy$|flake8$|isort$|coverage$|pre-commit$)/;

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const joinPath = (dir: string, rel: string) => {
  const out = dir ? dir.split('/') : [];
  for (const s of rel.split('/')) {
    if (s === '..') out.pop();
    else if (s !== '.' && s) out.push(s);
  }
  return out.join('/');
};

/** Package name of a JS specifier: "@scope/name/sub" → "@scope/name", "lodash/fp" → "lodash". */
const jsPkg = (spec: string) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]).replace(/^node:/, '');

function declaredDeps(files: XFile[]): { runtime: Set<string>; dev: Set<string> } {
  const runtime = new Set<string>();
  const dev = new Set<string>();
  for (const f of files) {
    const name = f.path.split('/').pop() || '';
    try {
      if (name === 'package.json' && !f.path.includes('node_modules')) {
        const j = JSON.parse(f.text);
        Object.keys(j.dependencies || {}).concat(Object.keys(j.peerDependencies || {})).forEach((d) => runtime.add(d));
        Object.keys(j.devDependencies || {}).forEach((d) => dev.add(d));
      } else if (name === 'requirements.txt') {
        f.text.split('\n').map((l) => l.trim().split(/[<>=!~;[\s]/)[0]).filter((l) => l && !l.startsWith('#') && !l.startsWith('-')).forEach((d) => runtime.add(d.toLowerCase().replace(/-/g, '_')));
      } else if (name === 'pyproject.toml') {
        for (const m of f.text.matchAll(/^\s*"([A-Za-z0-9_.-]+)\s*[<>=~!]?[^"]*"\s*,?\s*$/gm)) runtime.add(m[1].toLowerCase().replace(/-/g, '_'));
      } else if (name === 'go.mod') {
        for (const m of f.text.matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/[\w./-]+)\s+v[\d.]+/gm)) runtime.add(m[1]);
      } else if (name === 'Cargo.toml') {
        const dep = /\[(dev-)?dependencies\]([\s\S]*?)(?=\n\[|$)/g;
        let m: RegExpExecArray | null;
        while ((m = dep.exec(f.text))) for (const l of m[2].split('\n')) { const k = /^\s*([\w-]+)\s*=/.exec(l); if (k) (m[1] ? dev : runtime).add(k[1].replace(/-/g, '_')); }
      } else if (name === 'pom.xml' || /build\.gradle(\.kts)?$/.test(name)) {
        for (const m of f.text.matchAll(/<groupId>([^<]+)<\/groupId>/g)) runtime.add(m[1].split('.').slice(0, 2).join('.'));
        for (const m of f.text.matchAll(/["']([\w.-]+):([\w.-]+):[^"']*["']/g)) runtime.add(m[1].split('.').slice(0, 2).join('.'));
      }
    } catch {
      /* an unreadable manifest only means fewer declared packages */
    }
  }
  return { runtime, dev };
}

function tsconfigPaths(files: XFile[]): [string, string[]][] {
  const out: [string, string[]][] = [];
  for (const f of files.filter((x) => /(^|\/)(tsconfig|jsconfig)(\.\w+)?\.json$/.test(x.path))) {
    try {
      const j = JSON.parse(f.text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/,(\s*[}\]])/g, '$1'));
      const base = joinPath(dirOf(f.path), (j.compilerOptions && j.compilerOptions.baseUrl) || '.');
      for (const [k, v] of Object.entries((j.compilerOptions && j.compilerOptions.paths) || {})) out.push([k.replace(/\*$/, ''), (v as string[]).map((t) => joinPath(base, t.replace(/\*$/, '')))]);
    } catch {
      /* comments or trailing commas we could not strip: ignore aliases */
    }
  }
  return out;
}

export function analyze(project: string, files: XFile[]): Analysis {
  const t0 = performance.now();
  const facts = files.map(parseFile);
  const byPath = new Map(facts.map((f) => [f.path, f]));
  const paths = new Set(files.map((f) => f.path));
  const aliases = tsconfigPaths(files);
  const JS_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx'];
  const tryJs = (base: string) => { for (const e of JS_EXT) if (paths.has(base + e)) return base + e; return null; };
  // Java / Kotlin / C#: fully qualified class names and packages.
  const fq = new Map<string, string>();
  const byPkg = new Map<string, string[]>();
  for (const f of facts) if (f.pkg && (f.lang === 'java' || f.lang === 'cs')) {
    const cls = (f.path.split('/').pop() || '').replace(/\.\w+$/, '');
    fq.set(`${f.pkg}.${cls}`, f.path);
    f.classes.forEach((c) => fq.set(`${f.pkg}.${c}`, f.path));
    byPkg.set(f.pkg, [...(byPkg.get(f.pkg) || []), f.path]);
  }
  const goMod = files.find((f) => /(^|\/)go\.mod$/.test(f.path));
  const goModule = goMod ? (/^module\s+(\S+)/m.exec(goMod.text) || [])[1] || '' : '';

  const edges: Edge[] = [];
  const external: { from: string; pkg: string }[] = [];
  const seen = new Set<string>();
  const addEdge = (from: string, to: string, names: string[], typeOnly: boolean) => {
    if (from === to) return;
    const k = from + '>' + to;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push({ from, to, names, typeOnly });
  };
  for (const f of facts) {
    for (const im of f.imports) {
      const spec = im.spec;
      let targets: string[] = [];
      let pkg = '';
      if (f.lang === 'js') {
        if (spec.startsWith('.')) { const r = tryJs(joinPath(dirOf(f.path), spec)); if (r) targets = [r]; }
        else {
          const al = aliases.find(([k]) => k && spec.startsWith(k));
          if (al) { for (const base of al[1]) { const r = tryJs(joinPath(base, spec.slice(al[0].length))); if (r) { targets = [r]; break; } } }
          else if (/^[@~#]\//.test(spec)) { for (const root of ['src', '', 'app', 'lib']) { const r = tryJs(joinPath(root, spec.slice(2))); if (r) { targets = [r]; break; } } }
          if (!targets.length && !/^[@~#]\//.test(spec)) pkg = jsPkg(spec);
        }
      } else if (f.lang === 'py') {
        const rel = /^(\.+)(.*)$/.exec(spec);
        const parts = rel ? rel[2].split('.').filter(Boolean) : spec.split('.');
        let base = rel ? dirOf(f.path) : '';
        if (rel) for (let i = 1; i < rel[1].length; i++) base = dirOf(base);
        const cands = [joinPath(base, parts.join('/')) + '.py', joinPath(base, parts.join('/')) + '/__init__.py'];
        const hit = cands.find((c) => paths.has(c)) || (!rel ? [...paths].find((p) => p.endsWith('/' + parts.join('/') + '.py') || p.endsWith('/' + parts.join('/') + '/__init__.py')) : undefined);
        if (hit) targets = [hit];
        else if (!rel) pkg = parts[0];
      } else if (f.lang === 'java' || f.lang === 'cs') {
        if (spec.endsWith('.*')) targets = byPkg.get(spec.slice(0, -2)) || [];
        else if (fq.has(spec)) targets = [fq.get(spec) as string];
        else if (byPkg.has(spec)) targets = byPkg.get(spec) || [];
        else pkg = spec.split('.').slice(0, 2).join('.');
      } else if (f.lang === 'go') {
        if (goModule && spec.startsWith(goModule + '/')) { const dir = spec.slice(goModule.length + 1); targets = facts.filter((x) => x.lang === 'go' && dirOf(x.path) === dir && !x.isTest).map((x) => x.path); }
        else pkg = spec.includes('.') ? spec.split('/').slice(0, 3).join('/') : spec;
      } else if (f.lang === 'rust') {
        const segs = spec.split('::');
        if (segs[0] === 'crate' || segs[0] === 'self' || segs[0] === 'super') {
          const root = segs[0] === 'crate' ? 'src' : dirOf(f.path);
          for (let n = segs.length; n > 1 && !targets.length; n--) {
            const p = joinPath(root, segs.slice(1, n).join('/'));
            const hit = [p + '.rs', p + '/mod.rs'].find((c) => paths.has(c));
            if (hit) targets = [hit];
          }
        } else pkg = segs[0];
      }
      targets.filter((x) => x !== f.path).forEach((to) => addEdge(f.path, to, im.names, im.typeOnly));
      if (pkg) external.push({ from: f.path, pkg });
    }
  }

  // Packages: declared vs imported.
  const decl = declaredDeps(files);
  const users = new Map<string, Set<string>>();
  external.forEach((e) => users.set(e.pkg, (users.get(e.pkg) || new Set()).add(e.from)));
  const names = new Set([...decl.runtime, ...decl.dev, ...users.keys()]);
  const packages: PackageUse[] = [...names].map((n) => {
    const u = [...(users.get(n) || [])];
    const builtin = NODE_BUILTINS.has(n) || PY_STDLIB.has(n) || /^(java|javax|kotlin|android|System|Microsoft)\b/.test(n) || (!n.includes('.') && !n.includes('/') && facts.some((f) => f.lang === 'go') && /^(fmt|net|os|io|strings|strconv|time|context|errors|sync|sort|bytes|log|math|encoding|path|bufio|regexp|testing|crypto|database|html|reflect|runtime|unicode|flag|embed)$/.test(n)) || /^(std|core|alloc)$/.test(n);
    const declared = decl.runtime.has(n) || decl.dev.has(n);
    const kind: PackageUse['kind'] = builtin ? 'builtin' : decl.runtime.has(n) ? 'runtime' : decl.dev.has(n) ? 'dev' : 'imported';
    const status: PackageUse['status'] = builtin ? 'builtin' : !declared ? 'undeclared' : u.length ? 'ok' : TOOLING.test(n) || decl.dev.has(n) ? 'tooling' : 'unused';
    return { name: n, kind, users: u, declared, status };
  }).sort((a, b) => b.users.length - a.users.length || a.name.localeCompare(b.name));

  // Metrics.
  const code = facts.filter((f) => f.isCode);
  const out = new Map<string, Set<string>>();
  const inn = new Map<string, Set<string>>();
  code.forEach((f) => { out.set(f.path, new Set()); inn.set(f.path, new Set()); });
  edges.forEach((e) => { out.get(e.from)?.add(e.to); inn.get(e.to)?.add(e.from); });
  const sccs = tarjan(code.map((f) => f.path), (p) => [...(out.get(p) || [])]);
  const cycles = sccs.filter((c) => c.length > 1).sort((a, b) => b.length - a.length);
  const inCycle = new Set(cycles.flat());
  // Longest chain on the condensation (cycles collapse to one step).
  const comp = new Map<string, number>();
  sccs.forEach((c, i) => c.forEach((p) => comp.set(p, i)));
  const memo = new Map<number, number>();
  const depthOf = (ci: number, stack = new Set<number>()): number => {
    if (memo.has(ci)) return memo.get(ci) as number;
    if (stack.has(ci)) return 0;
    stack.add(ci);
    let best = 0;
    for (const p of sccs[ci]) for (const q of out.get(p) || []) { const cj = comp.get(q) as number; if (cj !== ci) best = Math.max(best, 1 + depthOf(cj, stack)); }
    stack.delete(ci);
    memo.set(ci, best);
    return best;
  };
  const metrics = new Map<string, FileMetrics>();
  let maxDepth = 0;
  for (const f of code) {
    const fo = out.get(f.path)?.size || 0;
    const fi = inn.get(f.path)?.size || 0;
    const depth = depthOf(comp.get(f.path) as number);
    maxDepth = Math.max(maxDepth, depth);
    const entryName = /(^|\/)(main|index|app|server|cli|App)\.[a-z]+$|(^|\/)(page|layout|route)\.[jt]sx?$|__main__\.py$|Application\.(java|kt)$/.test(f.path);
    metrics.set(f.path, {
      fanIn: fi, fanOut: fo, instability: fi + fo ? fo / (fi + fo) : 0, inCycle: inCycle.has(f.path),
      orphan: !fi && !fo && !f.isTest && !entryName, entry: !f.isTest && ((!fi && fo > 0) || entryName), depth,
      hotspot: Math.round((fi * 2 + 1) * Math.log2(f.loc + 2) + f.complexity / 4),
    });
  }
  return { project, files: facts, byPath, edges, external, packages, metrics, cycles, maxDepth, ms: Math.round(performance.now() - t0) };
}

/** Tarjan's strongly connected components (iterative, safe for deep graphs). */
export function tarjan(nodes: string[], next: (n: string) => string[]): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const on = new Set<string>();
  const stack: string[] = [];
  const out: string[][] = [];
  for (const root of nodes) {
    if (idx.has(root)) continue;
    const work: { n: string; it: number; succ: string[] }[] = [{ n: root, it: 0, succ: next(root) }];
    idx.set(root, index); low.set(root, index); index++; stack.push(root); on.add(root);
    while (work.length) {
      const top = work[work.length - 1];
      if (top.it < top.succ.length) {
        const w = top.succ[top.it++];
        if (!idx.has(w)) {
          idx.set(w, index); low.set(w, index); index++; stack.push(w); on.add(w);
          work.push({ n: w, it: 0, succ: next(w) });
        } else if (on.has(w)) low.set(top.n, Math.min(low.get(top.n) as number, idx.get(w) as number));
      } else {
        work.pop();
        if (work.length) { const parent = work[work.length - 1].n; low.set(parent, Math.min(low.get(parent) as number, low.get(top.n) as number)); }
        if (low.get(top.n) === idx.get(top.n)) {
          const comp: string[] = [];
          let w: string;
          do { w = stack.pop() as string; on.delete(w); comp.push(w); } while (w !== top.n);
          out.push(comp);
        }
      }
    }
  }
  return out;
}
