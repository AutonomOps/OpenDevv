/**
 * opendevv-graph/knowledge.ts
 *
 * The knowledge layer on top of the code graph, built from the same repository files after indexing:
 *   rationale     NOTE / WHY / HACK / TODO / FIXME / SAFETY / PERF comments and ADR / RFC references, linked to the
 *                 symbol they sit in (knowledge graph rationale nodes)
 *   sections      Markdown headings with the code they mention (inline code spans and file paths resolved to
 *                 symbols and files), which powers the stale-docs check in reviews
 *   packages      dependencies declared in package.json, requirements.txt, pyproject.toml, go.mod and Cargo.toml,
 *                 with the files that import each one
 *   texts         the file texts (bounded), shared with the security scan
 * Plus graph walks that need no text: `affected` (what a change reaches, tests included) and `testsFor`.
 * Original implementation; behaviour modelled on knowledge graph rationale extraction, markdown_resolution,
 * manifest_ingest and affected.
 */
import type { CodeGraph } from './indexer';
import type { GraphNode } from './types';
import { findSymbols } from './api';

export interface Rationale {
  file: string;
  line: number;
  kind: string;
  text: string;
  /** Enclosing symbol id, when the comment sits inside one. */
  symbol: string;
}
export interface DocMention {
  target: string;
  line: number;
  text: string;
}
export interface DocSection {
  id: string;
  file: string;
  line: number;
  title: string;
  level: number;
  mentions: DocMention[];
}
export interface Pkg {
  name: string;
  version: string;
  manifest: string;
  dev: boolean;
  users: string[];
}
export interface Knowledge {
  version: number;
  builtAt: number;
  rationale: Rationale[];
  sections: DocSection[];
  packages: Pkg[];
  /** Package name this repository publishes (package.json "name", go.mod module, Cargo [package] name). */
  publishes: string[];
  texts: Map<string, string>;
  bytes: number;
  partial: boolean;
  ms: number;
}

const KB = new WeakMap<CodeGraph, { value: Knowledge; retry: boolean }>();
const BUSY = new WeakMap<CodeGraph, { version: number; run: Promise<Knowledge> }>();
const TEXT_CAP = 14 * 1024 * 1024;
const FILE_CAP = 300 * 1024;
const MARKER = /(?:\/\/|#|\/\*+|\*|--|<!--)\s*(NOTE|WHY|HACK|TODO|FIXME|SAFETY|PERF|XXX)\b[:(\s-]+(.{3,180})/;
const ADR = /\b(ADR[- ]?\d{1,4}|RFC[- ]?\d{2,5})\b/;
const MANIFESTS = /(^|\/)(package\.json|requirements(-[\w]+)?\.txt|pyproject\.toml|go\.mod|Cargo\.toml)$/;

export function knowledgeOf(g: CodeGraph | null): Knowledge | null {
  if (!g) return null;
  const k = KB.get(g)?.value;
  return k && k.version === g.version ? k : null;
}

/** Builds (or returns) the knowledge layer for the graph's current version. `read` reads one repository file. */
export function ensureKnowledge(g: CodeGraph, read: (p: string) => Promise<string>): Promise<Knowledge> {
  // Synchronous consumers can still inspect the readable subset. A new
  // request retries failed reads, but never retries a size cap alone.
  const have = KB.get(g);
  if (have && !have.retry && have.value.version === g.version) return Promise.resolve(have.value);
  const busy = BUSY.get(g);
  const version = g.version;
  if (busy?.version === version) return busy.run;
  const run: Promise<Knowledge> = build(g, read).finally(() => {
    // A newer index may already be reading the replacement files.
    if (BUSY.get(g)?.run === run) BUSY.delete(g);
  });
  BUSY.set(g, { version, run });
  return run;
}

async function build(g: CodeGraph, read: (p: string) => Promise<string>): Promise<Knowledge> {
  const t0 = performance.now();
  const version = g.version;
  const texts = new Map<string, string>();
  let bytes = 0;
  let partial = false;
  let retry = false;
  const wanted = g.files.filter((f) => f.size <= FILE_CAP && (g.facts.has(f.path) || /\.(md|mdx|markdown)$/i.test(f.path) || MANIFESTS.test(f.path)));
  for (let i = 0; i < wanted.length; i++) {
    if (version !== g.version) throw new Error('Graph changed while reading files');
    const f = wanted[i];
    if (bytes + f.size > TEXT_CAP) {
      partial = true;
      break;
    }
    try {
      const t = await read(f.path);
      texts.set(f.path, t);
      bytes += t.length;
    } catch {
      partial = true;
      retry = true;
    }
    if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0));
  }
  // Never resolve old text against a newer symbol table or publish that mix.
  if (version !== g.version) throw new Error('Graph changed while reading files');
  const symbolAt = (file: string, line: number): string => {
    let best: GraphNode | null = null;
    for (const n of g.nodes.values()) if (n.file === file && n.line && n.line <= line && n.end >= line && (!best || n.line >= best.line)) best = n;
    return best ? best.id : file;
  };
  const rationale: Rationale[] = [];
  const sections: DocSection[] = [];
  const pkgs = new Map<string, Pkg>();
  const publishes: string[] = [];
  for (const [path, text] of texts) {
    const lines = text.split('\n');
    if (g.facts.has(path)) {
      lines.forEach((ln, i) => {
        const m = ln.match(MARKER);
        const adr = ln.match(ADR);
        if (m) rationale.push({ file: path, line: i + 1, kind: m[1] === 'XXX' ? 'HACK' : m[1], text: m[2].replace(/\*\/\s*$/, '').trim(), symbol: '' });
        else if (adr && /\/\/|#|\*/.test(ln)) rationale.push({ file: path, line: i + 1, kind: adr[1].startsWith('ADR') ? 'ADR' : 'RFC', text: ln.replace(/^\s*(\/\/|#|\*+|\/\*+)\s*/, '').trim().slice(0, 180), symbol: '' });
      });
    } else if (/\.(md|mdx|markdown)$/i.test(path)) {
      let cur: DocSection | null = null;
      let fence = false;
      lines.forEach((ln, i) => {
        if (/^\s*```/.test(ln)) fence = !fence;
        const h = !fence && ln.match(/^(#{1,4})\s+(.+)/);
        if (h || !cur) {
          cur = { id: `${path}#L${i + 1}`, file: path, line: i + 1, title: h ? h[2].trim() : path, level: h ? h[1].length : 0, mentions: [] };
          sections.push(cur);
          if (h) return;
        }
        const spans = [...ln.matchAll(/`([^`\n]{2,80})`/g)].map((m) => m[1]);
        const paths = ln.match(/\b[\w./-]+\.(ts|tsx|js|jsx|py|go|rs|java|kt|cs)\b/g) || [];
        for (const raw of [...spans, ...paths]) {
          const w = raw.replace(/\(.*$/, '').trim();
          if (!/^[A-Za-z_$][\w$./#-]*$/.test(w) || w.length < 3) continue;
          const hit = g.nodes.has(w) ? g.nodes.get(w)! : findSymbols(g, w, 1)[0];
          if (hit && hit.kind !== 'Folder' && (hit.name === w || hit.id === w || hit.name.endsWith('.' + w) || hit.id.endsWith(w))) cur!.mentions.push({ target: hit.id, line: i + 1, text: ln.trim().slice(0, 160) });
        }
      });
    } else if (MANIFESTS.test(path)) readManifest(path, text, pkgs, publishes);
  }
  for (const r of rationale) r.symbol = symbolAt(r.file, r.line);
  // package users: bare import specifiers mapped to their package root
  const root = (spec: string): string => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);
  for (const ff of g.facts.values())
    for (const im of ff.imports) {
      if (/^[./~@]\/|^\.|^\//.test(im.spec) || im.spec.startsWith('@/')) continue;
      const p = pkgs.get(root(im.spec)) || pkgs.get(im.spec.split('.')[0]);
      if (p && !p.users.includes(ff.path)) p.users.push(ff.path);
    }
  const k: Knowledge = { version, builtAt: Date.now(), rationale, sections: sections.filter((s) => s.mentions.length || s.level), packages: [...pkgs.values()].sort((a, b) => b.users.length - a.users.length || a.name.localeCompare(b.name)), publishes, texts, bytes, partial, ms: Math.round(performance.now() - t0) };
  KB.set(g, { value: k, retry });
  return k;
}

function readManifest(path: string, text: string, pkgs: Map<string, Pkg>, publishes: string[]): void {
  const add = (name: string, version: string, dev: boolean): void => {
    if (name && !pkgs.has(name)) pkgs.set(name, { name, version, manifest: path, dev, users: [] });
  };
  if (/package\.json$/.test(path)) {
    try {
      const j = JSON.parse(text);
      if (j.name) publishes.push(j.name);
      for (const [n, v] of Object.entries(j.dependencies || {})) add(n, String(v), false);
      for (const [n, v] of Object.entries(j.devDependencies || {})) add(n, String(v), true);
      for (const [n, v] of Object.entries(j.peerDependencies || {})) add(n, String(v), false);
    } catch {
      /* invalid JSON */
    }
  } else if (/requirements/.test(path)) {
    for (const ln of text.split('\n')) {
      const m = ln.trim().match(/^([A-Za-z0-9_.-]+)\s*([<>=!~].*)?$/);
      if (m && !ln.trim().startsWith('#')) add(m[1].toLowerCase(), (m[2] || '').trim(), false);
    }
  } else if (/pyproject\.toml$/.test(path)) {
    const name = text.match(/^\s*name\s*=\s*["']([^"']+)/m);
    if (name) publishes.push(name[1]);
    for (const m of text.matchAll(/["']([A-Za-z0-9_.-]+)\s*([<>=!~][^"']*)?["']/g)) if (/dependencies/.test(text.slice(Math.max(0, m.index! - 400), m.index))) add(m[1].toLowerCase(), (m[2] || '').trim(), false);
  } else if (/go\.mod$/.test(path)) {
    const mod = text.match(/^module\s+(\S+)/m);
    if (mod) publishes.push(mod[1]);
    for (const m of text.matchAll(/^\s*([\w./-]+\.[\w./-]+)\s+(v[\w.+-]+)/gm)) add(m[1], m[2], false);
  } else if (/Cargo\.toml$/.test(path)) {
    const name = text.match(/\[package\][^[]*?name\s*=\s*"([^"]+)"/);
    if (name) publishes.push(name[1]);
    const deps = text.split(/\n\[/).filter((s) => /^(dev-)?dependencies\]/.test(s.replace(/^\[/, '')));
    for (const d of deps) for (const m of d.matchAll(/^([\w-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)")/gm)) add(m[1], m[2] || m[3] || '', /^dev-/.test(d));
  }
}

/* ───────────── what a change reaches ───────────── */

const REACH = ['CALLS', 'IMPORTS', 'RENDERS', 'EXTENDS', 'IMPLEMENTS', 'HANDLES', 'TESTS'];

export interface Affected {
  symbols: string[];
  files: string[];
  tests: string[];
  text: string;
}

/** Everything that depends on the targets (reverse walk), split into code and tests. knowledge graph `affected`. */
export function affected(g: CodeGraph, targets: string[], o: { depth?: number } = {}): Affected {
  const start = new Set<string>();
  for (const t of targets) {
    const n = g.nodes.has(t) ? g.nodes.get(t)! : findSymbols(g, t, 1)[0];
    if (!n) continue;
    start.add(n.id);
    if (n.kind === 'File') for (const e of g.out.get(n.id) || []) if (e.type === 'DEFINES') start.add(e.to);
  }
  const depth = Math.min(6, o.depth || 4);
  const seen = new Set(start);
  let frontier = [...start];
  for (let d = 0; d < depth && frontier.length; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      const n = g.nodes.get(id);
      const ins = [...(g.inc.get(id) || [])];
      // a symbol is also reached through its file's importers
      if (n && n.kind !== 'File' && n.file) ins.push(...(g.inc.get(n.file) || []).filter((e) => e.type === 'IMPORTS'));
      for (const e of ins) if (REACH.includes(e.type) && !seen.has(e.from)) {
        seen.add(e.from);
        next.push(e.from);
      }
    }
    frontier = next.slice(0, 3000);
  }
  const files = new Set<string>();
  const tests = new Set<string>();
  const symbols: string[] = [];
  for (const id of seen) {
    if (start.has(id)) continue;
    const n = g.nodes.get(id);
    if (!n) continue;
    const f = n.kind === 'File' ? n.id : n.file;
    if (g.facts.get(f)?.isTest) tests.add(f);
    else {
      files.add(f);
      if (n.kind !== 'File') symbols.push(id);
    }
  }
  const T = [...tests].sort();
  const F = [...files].sort();
  const text = [`Affected by ${targets.join(', ')}: ${symbols.length} symbols in ${F.length} files, ${T.length} test files`, ...F.slice(0, 30).map((f) => `  - ${f}`), T.length ? 'Tests to run:' : 'No test reaches these targets.', ...T.slice(0, 20).map((t) => `  - ${t}`)].join('\n');
  return { symbols, files: F, tests: T, text };
}

/** Test files that reach a symbol or file (directly or through what it calls into). */
export function testsFor(g: CodeGraph, name: string): { tests: string[]; text: string } {
  const r = affected(g, [name], { depth: 5 });
  return { tests: r.tests, text: r.tests.length ? `Tests for ${name}:\n${r.tests.map((t) => '  - ' + t).join('\n')}` : `No test reaches ${name}.` };
}

/** Markdown sections that mention changed symbols or files and were not edited themselves (stale-docs check). */
export function staleDocs(g: CodeGraph, k: Knowledge, changedIds: string[], changedFiles: string[], editedDocs: string[] = []): { section: DocSection; hits: DocMention[] }[] {
  const changed = new Set([...changedIds, ...changedFiles]);
  const edited = new Set(editedDocs);
  const out: { section: DocSection; hits: DocMention[] }[] = [];
  for (const s of k.sections) {
    if (edited.has(s.file)) continue;
    const hits = s.mentions.filter((m) => changed.has(m.target) || changed.has(g.nodes.get(m.target)?.file || ''));
    if (hits.length) out.push({ section: s, hits });
  }
  return out;
}
