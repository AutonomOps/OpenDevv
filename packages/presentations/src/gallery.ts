/**
 * present/gallery.ts
 *
 * The "Code widgets" tab of the Design Library: all 100 OpenDevv code widgets (src/askcode/widgets), drawn from a real
 * graph. The rich sample repository "helios-commerce" (present/galleryRepo.ts: Express API, services, Postgres,
 * a worker, MCP tools, a React storefront, tests, ADRs) is indexed once; the payment charge and order creation are
 * the focus, and its pull request #214 with CodeHawk's findings gives the review and pull-request widgets a real
 * change to show. Each widget's spec is drawn by the OpenDevv code-widget renderer (askcode/view).
 */
import { ensureGraph, type CodeGraph, type WorkspaceLike } from '../../graph/src/indexer';
import { buildScene, type Scene } from '../../graph/src/layout';
import type { NodeKind } from '../../graph/src/types';
import { ensureKnowledge } from '../../graph/src/knowledge';
import { godNodes } from '../../graph/src/analysis';
import { WIDGETS, CATEGORIES, renderWidget, type WCtx } from '../../ask-code/src/widgets';
import { GALLERY_FINDINGS, GALLERY_REPO_NAME, galleryChange, galleryFiles } from './galleryRepo';

export interface GalleryItem {
  id: string;
  name: string;
  cat: string;
  catName: string;
  type: string;
  blurb: string;
  spec: any | null;
}

export interface Gallery {
  repo: string;
  stats: string;
  /** Review findings on the sample pull request. */
  findings: number;
  categories: { id: string; name: string; blurb: string; voice: string; icon: string; count: number }[];
  items: GalleryItem[];
}

/** The preferred focus: the payment charge and order creation, then whatever the graph says is central. */
const FOCUS = ['src/services/payments.ts#PaymentService.charge', 'src/services/orders.ts#createOrder'];

let cache: Promise<Gallery> | null = null;
let graphP: Promise<CodeGraph> | null = null;

/** The sample repository's graph (indexed once per page; shared by the gallery and graph previews). */
export function galleryGraph(): Promise<CodeGraph> {
  if (graphP) return graphP;
  const files = galleryFiles();
  const map = new Map(files.map((f) => [f.path, f.text] as [string, string]));
  const ws = {
    id: 'gallery:' + GALLERY_REPO_NAME,
    name: GALLERY_REPO_NAME,
    kind: 'gallery',
    list: () => [...map].map(([path, t]) => ({ path, size: t.length })),
    has: (x: string) => map.has(x),
    read: async (x: string) => map.get(x) ?? '',
  } as WorkspaceLike;
  graphP = ensureGraph(ws);
  graphP.catch(() => (graphP = null));
  return graphP;
}

/** A drawable scene of the sample repository with the payment flow lit (graph previews, demos). */
export async function galleryScene(mode: 'full' | 'lookup' = 'full'): Promise<{ scene: Scene; lit: string[]; repo: string }> {
  const g = await galleryGraph();
  const lit = [...new Set([...FOCUS, ...(g.processes.find((p) => p.steps.includes(FOCUS[0]))?.steps || [])])].filter((id) => g.nodes.has(id));
  const kinds: NodeKind[] = ['Folder', 'File', 'Class', 'Interface', 'Component', 'Function', 'Method', 'Hook', 'Route'];
  return { scene: buildScene(g, mode, lit, kinds, 'cluster'), lit, repo: GALLERY_REPO_NAME };
}

/** Builds the gallery once per page. */
export function codeWidgetGallery(): Promise<Gallery> {
  if (cache) return cache;
  cache = (async () => {
    const files = galleryFiles();
    const g = await galleryGraph();
    const ws = { read: async (x: string) => (files.find((f) => f.path === x) || { text: '' }).text };
    const k = await ensureKnowledge(g, (x) => ws.read(x)).catch(() => null);
    // focus: the symbols most code depends on (so impact widgets have dependents to show), then the hubs
    const dependents = (id: string): number => (g.inc.get(id) || []).filter((e) => e.type === 'CALLS' || e.type === 'RENDERS' || e.type === 'IMPORTS' || e.type === 'EXTENDS').length;
    const ranked = [...g.nodes.values()]
      .filter((n) => n.kind !== 'File' && n.kind !== 'Folder' && !(g.facts.get(n.file) || ({} as any)).isTest)
      .map((n) => ({ id: n.id, d: dependents(n.id) }))
      .sort((a, b) => b.d - a.d)
      .map((x) => x.id);
    const focus = [...new Set([...FOCUS.filter((id) => g.nodes.has(id)), ...ranked.slice(0, 2), ...godNodes(g, 4).map((x) => x.id)])];
    const changes = galleryChange();
    const items: GalleryItem[] = WIDGETS.map((w) => {
      const c: WCtx = { g, k, focus, q: w.name, repoId: g.repoId, changes, findings: GALLERY_FINDINGS };
      let spec: any = null;
      try {
        spec = renderWidget(w.id, c);
      } catch {
        spec = null;
      }
      return { id: w.id, name: w.name, cat: w.cat, catName: (CATEGORIES.find((x) => x.id === w.cat) || { name: w.cat }).name, type: w.type, blurb: w.blurb, spec };
    });
    return {
      repo: GALLERY_REPO_NAME,
      findings: GALLERY_FINDINGS.length,
      stats: `${g.stats.files} files · ${g.stats.symbols} symbols · ${g.stats.edges} relations · ${g.communities.length} subsystems`,
      categories: CATEGORIES.map((c) => ({ ...c, count: items.filter((x) => x.cat === c.id).length })),
      items,
    };
  })();
  cache.catch(() => (cache = null));
  return cache;
}
