/**
 * extras/amplify/related.ts
 *
 * Related-file suggestions for Amplify Prompt from OpenDevv-Graph: for the selected files, the files they import, the
 * files that import them, their tests, and the files their functions call into (resolved calls only). The project is
 * indexed in the page (the same indexer the OpenDevv app uses) through a small in-memory workspace.
 */
import { ensureGraph, type WorkspaceLike } from '../../../graph/src/indexer';
import type { XProject } from '../files';

export interface Related {
  path: string;
  /** Short reason shown on the chip ("tests cart.ts", "imported by App.tsx"). */
  why: string;
  kind: 'test' | 'imports' | 'imported-by' | 'calls';
  score: number;
}

const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** A read-only workspace over a project already in memory, so the graph indexer can read it. */
export function projectWorkspace(p: XProject): WorkspaceLike {
  const byPath = new Map(p.files.map((f) => [f.path, f]));
  return {
    id: `amplify:${p.kind}:${p.name}:${p.files.length}`,
    name: p.name,
    kind: 'local',
    list: () => p.files.map((f) => ({ path: f.path, size: f.size })),
    has: (x) => byPath.has(x),
    read: async (x) => (byPath.get(x) || { text: '' }).text,
  };
}

/** Files related to `selected` that are not selected yet, best first (tests, then imports, then callers). */
export async function relatedFiles(p: XProject, selected: string[], limit = 8): Promise<Related[]> {
  if (!selected.length) return [];
  const g = await ensureGraph(projectWorkspace(p));
  const sel = new Set(selected);
  const best = new Map<string, Related>();
  const add = (path: string, why: string, kind: Related['kind'], score: number) => {
    if (!path || sel.has(path) || !g.nodes.has(path)) return;
    const had = best.get(path);
    if (!had || had.score < score) best.set(path, { path, why, kind, score });
  };
  for (const file of selected) {
    for (const e of g.out.get(file) || []) {
      if (e.type === 'IMPORTS') add(e.to, `imported by ${base(file)}`, 'imports', 2 + e.confidence);
      if (e.type === 'DEFINES') {
        // Calls from this file's functions into other files (resolved with fair confidence only).
        for (const c of g.out.get(e.to) || []) {
          if (c.type !== 'CALLS' || c.confidence < 0.6) continue;
          const target = g.nodes.get(c.to);
          if (target && target.file && target.file !== file) add(target.file, `${base(file)} calls ${target.name}`, 'calls', 1 + c.confidence);
        }
      }
    }
    for (const e of g.inc.get(file) || []) {
      if (e.type === 'TESTS') add(e.from, `tests ${base(file)}`, 'test', 4);
      if (e.type === 'IMPORTS') add(e.from, `imports ${base(file)}`, 'imported-by', 1.5 + e.confidence / 2);
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, limit);
}
