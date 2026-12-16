/**
 * askcode/widgets/kit.ts
 *
 * Shared pieces for the code widgets. A code widget is a named view of live OpenDevv-Graph data rendered by the
 * AIMinds visual runtime (visuals/runtime/browser.js, `window.AIMVisual`): `build(ctx)` returns an archetype
 * spec `{ type, voice, title, subtitle, note, data }`, or null when the repository has nothing to show for it.
 * The context carries the graph, the knowledge layer, the nodes the current question is about (`focus`, best
 * first), the question itself and, when there is one, the change set under review.
 */
import type { CodeGraph } from '../../../graph/src/indexer';
import type { GraphNode } from '../../../graph/src/types';
import type { Knowledge } from '../../../graph/src/knowledge';
import type { ChangeInput } from '../../../graph/src/api';
import { godNodes } from '../../../graph/src/analysis';

export interface VisualSpec {
  type: string;
  voice?: string;
  title?: string;
  subtitle?: string;
  note?: string;
  data: any;
}

export interface WCtx {
  g: CodeGraph;
  k: Knowledge | null;
  /** Node ids the question is about, best first. */
  focus: string[];
  q: string;
  repoId: string;
  /** Changes under review (workspace changes or a pull request), when there are any. */
  changes?: ChangeInput[];
  /** Review findings, when CodeHawk or a review answer supplies them. */
  findings?: { severity: string; title: string; file: string; line: number; lane?: string }[];
}

export interface Widget {
  id: string;
  name: string;
  cat: string;
  /** AIMinds archetype the widget renders with. */
  type: string;
  blurb: string;
  build: (c: WCtx) => VisualSpec | null;
}

export interface WidgetCategory {
  id: string;
  name: string;
  blurb: string;
  voice: string;
  icon: string;
}

export const CATEGORIES: WidgetCategory[] = [
  { id: 'arch', name: 'Architecture', blurb: 'Subsystems, layers, hubs and how the code is organised', voice: 'violet', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' },
  { id: 'trace', name: 'Tracing & traversal', blurb: 'Proof paths, call chains, callers and callees', voice: 'azure', icon: 'M4 12h4l3-8 4 16 3-8h2' },
  { id: 'impact', name: 'Impact', blurb: 'Blast radius, risk and what to retest', voice: 'rose', icon: 'M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3' },
  { id: 'quality', name: 'Code health', blurb: 'Hotspots, cycles, orphans and provenance', voice: 'amber', icon: 'M3 20h18M6 16V9M11 16V5M16 16v-6M21 16v-3' },
  { id: 'tests', name: 'Tests', blurb: 'What tests reach, and the gaps', voice: 'lime', icon: 'M9 3h6M10 3v6L5 19a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-10V3' },
  { id: 'review', name: 'Review', blurb: 'Findings, merge confidence and checks', voice: 'sky', icon: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9' },
  { id: 'prs', name: 'Pull requests', blurb: 'Change size, areas, collisions and the merge path', voice: 'violet', icon: 'M6 3v12M18 9v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9c0 4-6 3-12 6' },
  { id: 'sec', name: 'Security', blurb: 'Source to sink flows, attack surface, dependencies', voice: 'rose', icon: 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z' },
  { id: 'docs', name: 'Docs & knowledge', blurb: 'Rationale, TODOs, definitions and doc links', voice: 'azure', icon: 'M4 4h12l4 4v12H4zM8 12h8M8 16h6' },
  { id: 'agent', name: 'Agents & tokens', blurb: 'Graph stats, token savings, lessons and routes', voice: 'sky', icon: 'M12 2a4 4 0 0 1 4 4v2h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2V6a4 4 0 0 1 4-4z' },
];

export const voiceOf = (cat: string): string => CATEGORIES.find((c) => c.id === cat)?.voice || 'azure';

/** The node a widget is about: the first focus id, else the most connected symbol. */
export function focusNode(c: WCtx): GraphNode | null {
  for (const id of c.focus) {
    const n = c.g.nodes.get(id);
    if (n && n.kind !== 'Folder') return n;
  }
  const hub = godNodes(c.g, 1)[0];
  return hub ? c.g.nodes.get(hub.id) || null : null;
}

/** First two distinct focus symbols (for path widgets). */
export function focusPair(c: WCtx): [GraphNode, GraphNode] | null {
  const ns = [...new Set(c.focus)].map((id) => c.g.nodes.get(id)).filter((n): n is GraphNode => !!n && n.kind !== 'Folder' && n.kind !== 'File');
  if (ns.length >= 2) return [ns[0], ns[1]];
  const hubs = godNodes(c.g, 2).map((h) => c.g.nodes.get(h.id)!).filter(Boolean);
  if (ns.length === 1 && hubs[0] && hubs[0].id !== ns[0].id) return [ns[0], hubs[0]];
  return hubs.length === 2 ? [hubs[0], hubs[1]] : null;
}

export const at = (n: GraphNode): string => (n.line ? `${n.file}:${n.line}` : n.kind === 'File' ? n.id : n.file);
export const base = (p: string): string => p.split('/').pop() || p;
export const short = (s: string, n = 28): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const isSym = (n?: GraphNode | null): boolean => !!n && n.kind !== 'File' && n.kind !== 'Folder';
export const pct = (a: number, b: number): number => (b ? Math.round((100 * a) / b) : 0);
export const callers = (g: CodeGraph, id: string): number => (g.inc.get(id) || []).filter((e) => e.type === 'CALLS' || e.type === 'RENDERS').length;
export const symbols = (g: CodeGraph): GraphNode[] => [...g.nodes.values()].filter((n) => isSym(n));
export const isTestFile = (g: CodeGraph, f: string): boolean => !!g.facts.get(f)?.isTest;

/** Symbols some test reaches (tests → file → symbols, plus anything those symbols call within two hops). */
export function testedSet(g: CodeGraph): Set<string> {
  const out = new Set<string>();
  for (const e of g.edges) {
    if (e.type !== 'TESTS') continue;
    const subj = g.nodes.get(e.to);
    if (!subj) continue;
    const file = subj.kind === 'File' ? subj.id : subj.file;
    for (const d of g.out.get(file) || []) if (d.type === 'DEFINES') out.add(d.to);
    if (isSym(subj)) out.add(subj.id);
  }
  // one call hop out of tested code
  for (const id of [...out]) for (const e of g.out.get(id) || []) if (e.type === 'CALLS') out.add(e.to);
  return out;
}

/** Wraps a builder so a thrown error becomes "nothing to show" instead of a broken answer. */
export const safe = (fn: (c: WCtx) => VisualSpec | null) => (c: WCtx): VisualSpec | null => {
  try {
    return fn(c);
  } catch {
    return null;
  }
};
