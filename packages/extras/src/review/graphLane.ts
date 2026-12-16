/**
 * extras/review/graphLane.ts
 *
 * CodeHawk's graph lane: reviews a change against the code graph so it sees what the change reaches beyond the
 * diff (the knowledge graph / Greptile idea, built on OpenDevv-Graph). Runs locally, no model, in a second or two:
 *
 *   codebase     the code after the change: the patched sample, the picked project, the PR's head commit
 *                (GitHub tree + raw files, token for private repos) or, for a pasted diff, only its new side
 *   changed      symbols whose lines the diff touches (hunk line numbers → symbol spans)
 *   beyond diff  callers, importers, renderers and subclasses of changed symbols in files the change does not
 *                touch, with provenance tags and path:line
 *   breaking     changed exported signatures that still have callers outside the change
 *   tests        test files the change reaches; changed symbols no test reaches
 *   stale docs   Markdown sections that mention changed code and were not edited
 *   security     taint-lite source → sink flows inside changed files
 *   cross-repo   other repositories indexed in OpenDevv that import this one's package (when embedded)
 *   confidence   merge confidence 1–5 with its reasons, and an honest "not checked" list
 * Findings come back as ordinary CodeHawk findings with source 'graph'.
 */
import { reviewChange } from '../../../graph/src/review';
import { CodeGraph, ensureGraph, type WorkspaceLike } from '../../../graph/src/indexer';
import { ensureKnowledge, staleDocs, affected, type Knowledge } from '../../../graph/src/knowledge';
import { impact } from '../../../graph/src/api';
import { tagOf } from '../../../graph/src/provenance';
import { dataFlow } from '../../../graph/src/dataflow';
import { contractBreaks, contractsOf, loadRegistry, repoKey } from '../../../graph/src/contracts';
import { langOf } from '../../../graph/src/parse';
import type { DFile, Finding, Severity } from './diff';
import { pinRevision } from './github';

/** The old text of a changed file, rebuilt from its new text and the diff's hunks (null for added files). */
export function beforeOf(f: DFile, after: string | null): string | null {
  if (f.status === 'added') return null;
  const oldSide = (): string => f.hunks.flatMap((h) => h.lines.filter((l) => l.kind !== '+').map((l) => l.text)).join('\n');
  if (after == null) return oldSide() || null;
  const A = after.split('\n');
  const out: string[] = [];
  let ai = 0;
  for (const h of f.hunks) {
    const first = h.lines.find((l) => l.newNo != null);
    if (!first || first.newNo == null) continue;
    while (ai < first.newNo - 1 && ai < A.length) out.push(A[ai++]);
    for (const l of h.lines) {
      if (l.kind === ' ') {
        out.push(l.text);
        ai++;
      } else if (l.kind === '-') out.push(l.text);
      else ai++;
    }
  }
  while (ai < A.length) out.push(A[ai++]);
  return out.join('\n');
}

export interface GraphLane {
  /** What the hosted review (GitHub Action or webhook service, review.ts) would post for this change. */
  hosted?: { markdown: string; summary: string; state: 'success' | 'failure'; comments: number; findings: number };
  ok: boolean;
  repo: string;
  stats: string;
  changed: { id: string; name: string; at: string }[];
  beyond: { id: string; name: string; at: string; depth: number; tag: string; via: string }[];
  tests: string[];
  untested: string[];
  stale: { title: string; at: string }[];
  crossRepo: { repo: string; file: string; names: string[] }[];
  findings: Finding[];
  confidence: number;
  reasons: string[];
  notChecked: string[];
  partial: boolean;
  ms: number;
  error: string;
}

const CODE = /\.(m?[jt]sx?|cjs|py|go|java|kt|kts|cs|rs|vue|svelte)$/i;
const DOCS = /\.(md|mdx|markdown)$/i;
const MANIFEST = /(^|\/)(package\.json|requirements[\w-]*\.txt|pyproject\.toml|go\.mod|Cargo\.toml)$/;

function memoryWorkspace(id: string, name: string, files: { path: string; text: string }[]): WorkspaceLike {
  const map = new Map(files.map((f) => [f.path, f.text]));
  return { id, name, kind: 'review', list: () => [...map].map(([path, t]) => ({ path, size: t.length })), has: (p) => map.has(p), read: async (p) => map.get(p) ?? '' };
}

/**
 * Code, docs and manifests of a GitHub commit (public: raw.githubusercontent.com; private: the API with a token).
 * `want` replaces the default file filter (Amplify Prompt loads every text file, not only code and docs).
 */
export async function loadCommitFiles(owner: string, repo: string, sha: string, token: string, cap = 450, want?: (path: string) => boolean): Promise<{ files: { path: string; text: string }[]; truncated: boolean }> {
  sha = await pinRevision(owner, repo, sha, token);
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', ...(token ? { authorization: 'Bearer ' + token } : {}) };
  const tr = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${sha}?recursive=1`, { redirect: token ? 'error' : 'follow', headers });
  if (!tr.ok) throw new Error(tr.status === 404 ? 'GitHub returned 404 for the repository tree: for a private repository add a token with Contents: read.' : `GitHub tree request failed (${tr.status}).`);
  const tree = await tr.json();
  if (tree?.truncated !== false || !Array.isArray(tree.tree)) throw new Error('GitHub returned an incomplete repository tree.');
  const wanted = tree.tree.filter((t: any) => t.type === 'blob' && (t.mode === '100644' || t.mode === '100755')
    && t.size < 300_000 && (want ? want(t.path) : CODE.test(t.path) || DOCS.test(t.path) || MANIFEST.test(t.path))
    && !/(^|\/)(node_modules|dist|build|vendor|\.git)\//.test(t.path));
  const pick = wanted.slice(0, cap);
  const out: { path: string; text: string }[] = [];
  let i = 0;
  const worker = async (): Promise<void> => {
    while (i < pick.length) {
      const t = pick[i++];
      try {
        const url = token ? `https://api.github.com/repos/${owner}/${repo}/contents/${t.path.split('/').map(encodeURIComponent).join('/')}?ref=${sha}` : `https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${t.path.split('/').map(encodeURIComponent).join('/')}`;
        const r = await fetch(url, { redirect: token ? 'error' : 'follow', headers: token ? { ...headers, accept: 'application/vnd.github.raw' } : {} });
        if (r.ok) out.push({ path: t.path, text: await r.text() });
      } catch {
        /* one unreadable file does not stop the lane */
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { files: out, truncated: wanted.length > out.length };
}

/** The new side of a diff, as partial files (pasted diffs carry no full files). */
export function newSideOf(files: DFile[]): { path: string; text: string }[] {
  return files
    .filter((f) => f.status !== 'removed')
    .map((f) => {
      const lines: string[] = [];
      for (const h of f.hunks) for (const l of h.lines) if (l.kind !== '-' && l.newNo) lines[l.newNo - 1] = l.text;
      return { path: f.path, text: Array.from(lines, (x) => x ?? '').join('\n') };
    });
}

/** Changed symbols: those whose span contains an added line, or whose file lost lines inside their span. */
function changedSymbols(g: CodeGraph, files: DFile[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    const touched = new Set<number>();
    for (const h of f.hunks) {
      let lastNew = 0;
      for (const l of h.lines) {
        if (l.newNo) lastNew = l.newNo;
        if (l.kind === '+' && l.newNo) touched.add(l.newNo);
        if (l.kind === '-') touched.add(Math.max(1, lastNew));
      }
    }
    for (const e of g.out.get(f.path) || []) {
      if (e.type !== 'DEFINES') continue;
      const n = g.nodes.get(e.to);
      if (!n || !n.line) continue;
      for (const ln of touched)
        if (ln >= n.line && ln <= (n.end || n.line)) {
          out.add(n.id);
          break;
        }
    }
  }
  // keep the innermost symbols (a changed method, not also its whole class)
  return [...out].filter((id) => ![...out].some((o) => o !== id && g.nodes.get(o)?.owner === id));
}

const at = (g: CodeGraph, id: string): string => {
  const n = g.nodes.get(id);
  return n ? (n.line ? `${n.file}:${n.line}` : n.kind === 'File' ? n.id : n.file) : id;
};

export async function runGraphLane(o: {
  key: string;
  name: string;
  files: DFile[];
  codebase: { path: string; text: string }[];
  partial: boolean;
  learnedWrong?: (title: string) => boolean;
  hostGraphs?: () => CodeGraph[];
}): Promise<GraphLane> {
  const t0 = performance.now();
  const empty = (error: string): GraphLane => ({ ok: false, repo: o.name, stats: '', changed: [], beyond: [], tests: [], untested: [], stale: [], crossRepo: [], findings: [], confidence: 0, reasons: [], notChecked: [], partial: o.partial, ms: 0, error });
  if (!o.codebase.length) return empty('No code to build a graph from.');
  const ws = memoryWorkspace('review:' + o.key, o.name, o.codebase);
  let g: CodeGraph;
  let k: Knowledge;
  try {
    g = await ensureGraph(ws, { force: true });
    k = await ensureKnowledge(g, (p) => ws.read(p));
  } catch (e) {
    return empty(String((e as Error).message || e));
  }
  const diffPaths = new Set(o.files.map((f) => f.path));
  const changed = changedSymbols(g, o.files);
  const findings: Finding[] = [];
  const beyond: GraphLane['beyond'] = [];
  const add = (f: Omit<Finding, 'id' | 'source'>): void => {
    if (o.learnedWrong && o.learnedWrong(f.title)) return;
    findings.push({ ...f, id: `G:${f.file}:${f.line}:${findings.length}`, source: 'graph' as any });
  };
  const testsAll = new Set<string>();
  const untested: string[] = [];
  for (const id of changed.slice(0, 40)) {
    const n = g.nodes.get(id)!;
    const r = impact(g, { target: id, maxDepth: 3 }).data;
    const outside: GraphLane['beyond'] = [];
    for (const lvl of r.byDepth)
      for (const rid of lvl.ids) {
        const rn = g.nodes.get(rid);
        const file = rn ? (rn.kind === 'File' ? rn.id : rn.file) : rid;
        if (!rn || diffPaths.has(file) || g.facts.get(file)?.isTest) continue;
        const e = (g.out.get(rid) || []).find((x) => x.to === id) || (g.inc.get(id) || []).find((x) => x.from === rid);
        outside.push({ id: rid, name: rn.name, at: at(g, rid), depth: lvl.depth, tag: e ? tagOf(e).tag : 'INFERRED', via: n.name });
      }
    beyond.push(...outside);
    const tests = affected(g, [id]).tests;
    tests.forEach((t) => testsAll.add(t));
    const d1 = outside.filter((x) => x.depth === 1);
    // breaking-change candidate: an exported symbol whose declaration line changed, still used outside the diff
    const declChanged = o.files.some((f) => f.path === n.file && f.hunks.some((h) => h.lines.some((l) => l.kind === '+' && l.newNo === n.line)));
    if (n.exported && declChanged && d1.length)
      add({ file: n.file, line: n.line, severity: d1.length >= 3 ? 'major' : 'minor', category: 'graph: breaking change', title: `${n.name}'s signature changed and ${d1.length} caller${d1.length > 1 ? 's' : ''} outside this change still use it`, body: `Check that these still compile and behave the same:\n${d1.slice(0, 8).map((x) => `- ${x.name} \`${x.at}\` [${x.tag}]`).join('\n')}${d1.length > 8 ? `\n- …and ${d1.length - 8} more` : ''}` });
    else if (d1.length >= 2)
      add({ file: n.file, line: n.line, severity: 'minor', category: 'graph: beyond the diff', title: `${n.name} changed; ${d1.length} places outside this change depend on it`, body: `Not part of the diff, but they call or import ${n.name}:\n${d1.slice(0, 8).map((x) => `- ${x.name} \`${x.at}\` [${x.tag}]`).join('\n')}` });
    if (!tests.length && !g.facts.get(n.file)?.isTest && n.kind !== 'Interface') untested.push(id);
  }
  if (untested.length)
    add({ file: g.nodes.get(untested[0])!.file, line: g.nodes.get(untested[0])!.line, severity: untested.length > 3 ? 'major' : 'minor', category: 'graph: tests', title: `No test reaches ${untested.length} changed symbol${untested.length > 1 ? 's' : ''}`, body: `OpenDevv-Graph found no test file that reaches:\n${untested.slice(0, 10).map((id) => `- ${g.nodes.get(id)!.name} \`${at(g, id)}\``).join('\n')}\n\nAdd a test before merging, or explain why one is not needed.` });
  const stale = staleDocs(g, k, changed, [...diffPaths], [...diffPaths]);
  for (const s of stale.slice(0, 6))
    add({ file: s.section.file, line: s.section.line, severity: 'minor', category: 'graph: stale docs', title: `"${s.section.title}" mentions changed code`, body: `This section was not edited but mentions ${s.hits.map((h) => '`' + (g.nodes.get(h.target)?.name || h.target) + '`').join(', ')}, which this change touches. Update it in the same pull request.` });
  // statement-level flows (dataflow.ts): the whole chain from input to sink, across calls
  for (const f of dataFlow(g, k, { files: [...diffPaths], max: 16 }).slice(0, 6)) {
    const sink = f.steps[f.steps.length - 1];
    add({ file: sink.file, line: sink.line, severity: f.severity === 'high' ? 'critical' : 'major', category: 'graph: data flow', title: `Untrusted input reaches ${f.rule.split(' → ').pop()}`, body: `${f.rule} in ${f.symbolName}, statement by statement:\n${f.steps.map((s, i) => `${i + 1}. ${s.file}:${s.line} ${s.note}: \`${s.text.replace(/`/g, "'")}\``).join('\n')}` } as any);
  }
  // contracts other repositories consume (registry of every repository opened in OpenDevv)
  try {
    for (const b of contractBreaks(loadRegistry(), repoKey(o.name || g.repoName), contractsOf(g, k)).slice(0, 6))
      add({ file: b.file || [...diffPaths][0] || '', line: b.line || 1, severity: 'critical', category: 'graph: cross-repo contract', title: `${b.key}: ${b.why}`, body: `Consumed by ${b.consumers.slice(0, 6).map((c) => `${c.repo} ${c.file}:${c.line}`).join(', ')}.` } as any);
  } catch {
    /* registry unavailable */
  }
  // other repositories in this OpenDevv session that import this package and use a changed export
  const crossRepo: GraphLane['crossRepo'] = [];
  const pub = k.publishes;
  const names = new Set(changed.map((id) => g.nodes.get(id)!).filter((n) => n.exported).map((n) => n.name.split('.').pop()!));
  if (pub.length && names.size && o.hostGraphs)
    for (const hg of o.hostGraphs()) {
      if (hg.repoName === o.name) continue;
      for (const ff of hg.facts.values())
        for (const im of ff.imports) {
          const root = im.spec.startsWith('@') ? im.spec.split('/').slice(0, 2).join('/') : im.spec.split('/')[0];
          if (!pub.includes(root)) continue;
          const used = im.names.map((x) => x.name).filter((x) => names.has(x));
          if (used.length) crossRepo.push({ repo: hg.repoName, file: ff.path, names: used });
        }
    }
  if (crossRepo.length)
    add({ file: [...diffPaths][0] || '', line: 1, severity: 'major', category: 'graph: cross-repo', title: `${crossRepo.length} file${crossRepo.length > 1 ? 's' : ''} in other repositories import changed exports`, body: crossRepo.slice(0, 8).map((c) => `- ${c.repo}: \`${c.file}\` uses ${c.names.join(', ')}`).join('\n') });
  const notChecked = ['Tests were not run: test reach is a static estimate from imports and calls.', 'No formal proof of behaviour.'];
  if (o.partial) notChecked.push('Some repository files were unavailable. The graph may omit callers and tests.');
  const unknown = o.files.filter((f) => CODE.test(f.path) && langOf(f.path) === 'other').map((f) => f.path);
  if (unknown.length) notChecked.push(`No parser for ${unknown.slice(0, 4).join(', ')}.`);
  if (g.stats.skipped) notChecked.push(`${g.stats.skipped} files were skipped (binary or over 400 KB).`);
  if (k.partial) notChecked.push('Some files were over the text budget and were not scanned for security or docs.');
  const reasons: string[] = [];
  let s = 5;
  const sev = (x: Severity) => findings.filter((f) => f.severity === x).length;
  if (sev('critical')) (s -= 2), reasons.push(`${sev('critical')} critical graph finding${sev('critical') > 1 ? 's' : ''}`);
  if (sev('major')) (s -= 1), reasons.push(`${sev('major')} major graph finding${sev('major') > 1 ? 's' : ''}`);
  const reach1 = beyond.filter((b) => b.depth === 1).length;
  if (reach1 > 8) (s -= 1), reasons.push(`${reach1} direct dependents outside the change`);
  if (untested.length && untested.length >= changed.length / 2) (s -= 1), reasons.push('Most changed symbols have no test');
  if (!reasons.length) reasons.push('The graph found nothing that argues against merging');
  // the hosted review of the same change (src/opendevv-graph/review.ts), shown in CodeHawk → Hosted review
  let hosted: GraphLane['hosted'];
  try {
    const text = new Map(o.codebase.map((f) => [f.path, f.text]));
    const changes = o.files.map((f) => {
      const after = f.status === 'removed' ? null : text.get(f.path) ?? null;
      return { path: f.path, status: f.status === 'removed' ? 'deleted' : f.status, before: beforeOf(f, after), after };
    });
    const r = reviewChange(g, k, { changes: changes as any, registry: loadRegistry(), title: o.name });
    hosted = { markdown: r.markdown, summary: r.summary, state: r.state, comments: r.comments.length, findings: r.findings.length };
  } catch (e) {
    console.warn('[codehawk] hosted review preview', e);
  }
  return {
    ok: true,
    hosted,
    repo: o.name,
    stats: `${g.stats.files} files · ${g.stats.symbols} symbols · ${g.stats.edges} relations`,
    changed: changed.map((id) => ({ id, name: g.nodes.get(id)!.name, at: at(g, id) })),
    beyond: beyond.sort((a, b) => a.depth - b.depth).slice(0, 60),
    tests: [...testsAll].sort(),
    untested: untested.map((id) => g.nodes.get(id)!.name),
    stale: stale.map((x) => ({ title: x.section.title, at: `${x.section.file}:${x.section.line}` })),
    crossRepo,
    findings,
    confidence: Math.max(1, Math.min(5, s)),
    reasons,
    notChecked,
    partial: o.partial,
    ms: Math.round(performance.now() - t0),
    error: '',
  };
}
