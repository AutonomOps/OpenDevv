/**
 * present/graphAttach.ts
 *
 * "Attach code graph" for Experts Chat. When it is on, every question is first answered by OpenDevv-Graph: the
 * evidence pack Ask Code uses (src/askcode/retrieve.ts: ranked symbols, files, proof path, snippets with path:line)
 * is appended to the expert's system prompt, and the nodes it rests on light up in the graph panel.
 *
 * Which graph: the one the OpenDevv app around this page built most recently (Experts Chat runs in OpenDevv's Extras
 * frame, same origin, so window.parent.OpenDevvModules.graph is reachable), i.e. the project last opened in OpenDevv.
 * Standalone, or when OpenDevv has no graph yet, it indexes the project picked in the composer (sample, folder or
 * OpenDevv sandbox) right here.
 */
import { ensureGraph, allGraphs, type CodeGraph, type WorkspaceLike } from '../../graph/src/indexer';
import { ensureKnowledge, type Knowledge } from '../../graph/src/knowledge';
import { buildScene, type Scene } from '../../graph/src/layout';
import { retrieve } from '../../ask-code/src/retrieve';
import type { NodeKind } from '../../graph/src/types';

const KINDS: NodeKind[] = ['File', 'Class', 'Interface', 'Component', 'Function', 'Method', 'Hook', 'Route'];
const msg = (e: unknown): string => String((e && (e as Error).message) || e);

export class GraphAttach {
  g: CodeGraph | null = null;
  k: Knowledge | null = null;
  name = '';
  origin: '' | 'host' | 'project' = '';
  status: 'off' | 'indexing' | 'ready' | 'error' = 'off';
  error = '';
  lit: string[] = [];
  litQ = '';
  sel: string | null = null;

  constructor(private changed: () => void) {}

  /** The most recently built graph of the OpenDevv app around this page (or of this page). */
  hostGraph(): CodeGraph | null {
    try {
      const P = window.parent && window.parent !== window ? (window.parent as any).OpenDevvModules : null;
      const theirs: any[] = P && P.graph && typeof P.graph.allGraphs === 'function' ? P.graph.allGraphs() : [];
      const all = [...theirs, ...allGraphs()].filter((g: any) => g && g.status === 'ready' && g.nodes && g.nodes.size);
      all.sort((a: any, b: any) => (b.builtAt || 0) - (a.builtAt || 0));
      return (all[0] as CodeGraph) || null;
    } catch {
      return null; // a cross-origin parent: fall back to the project
    }
  }

  get on(): boolean {
    return this.status !== 'off';
  }

  /** Turns the graph on: the host's graph when there is one, else an index of `project`. */
  async attach(project: { name: string; files: { path: string; text: string }[] } | null): Promise<void> {
    this.status = 'indexing';
    this.error = '';
    this.changed();
    try {
      const host = this.hostGraph();
      if (host) {
        this.g = host;
        this.k = null;
        this.name = host.repoName;
        this.origin = 'host';
      } else {
        if (!project || !project.files.length) throw new Error('No project to graph yet: open the sample, a folder or your OpenDevv sandbox in "Attach files" first.');
        const map = new Map(project.files.map((f) => [f.path, f.text] as [string, string]));
        const ws: WorkspaceLike = {
          id: 'experts:' + project.name,
          name: project.name,
          kind: 'experts',
          list: () => [...map].map(([path, t]) => ({ path, size: t.length })),
          has: (p: string) => map.has(p),
          read: async (p: string) => map.get(p) ?? '',
        } as WorkspaceLike;
        this.g = await ensureGraph(ws, { force: true });
        this.k = await ensureKnowledge(this.g, (p) => ws.read(p)).catch(() => null);
        this.name = project.name;
        this.origin = 'project';
      }
      this.status = 'ready';
    } catch (e) {
      this.status = 'error';
      this.error = msg(e);
    }
    this.changed();
  }

  detach(): void {
    this.status = 'off';
    this.lit = [];
    this.litQ = '';
    this.sel = null;
    this.changed();
  }

  /** Evidence for a question (appended to the expert's system prompt); lights the nodes it rests on. */
  context(q: string): { text: string; lit: string[] } | null {
    if (this.status !== 'ready' || !this.g) return null;
    try {
      const pack = retrieve(this.g, this.k, q, this.g.repoId);
      this.lit = pack.lit;
      this.litQ = q;
      this.changed();
      return {
        text: `CODE GRAPH ATTACHED. Ground the answer in this evidence from OpenDevv-Graph for the repository "${this.name}": cite files as path:line, prefer the cited code over general advice, and say plainly when the evidence does not cover part of the question.\n${pack.text}`,
        lit: pack.lit,
      };
    } catch {
      return null;
    }
  }

  scene(): Scene | null {
    return this.g && this.status === 'ready' ? buildScene(this.g, this.lit.length ? 'lookup' : 'full', this.lit, KINDS, 'cluster', 900) : null;
  }

  /** "zustand · 212 files · 1,480 symbols" */
  label(): string {
    if (this.status === 'indexing') return 'Indexing the project…';
    if (this.status === 'error') return this.error;
    if (!this.g) return '';
    const s = this.g.stats;
    return `${this.name} · ${s.files.toLocaleString()} files · ${s.symbols.toLocaleString()} symbols${this.origin === 'host' ? ' · from OpenDevv' : ''}`;
  }
}
