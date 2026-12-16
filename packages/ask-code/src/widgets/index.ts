/**
 * askcode/widgets/index.ts: the 100 code widgets (10 categories × 10), lookup, rendering and the compact
 * catalogue the model sees.
 */
import { CATALOG_A } from './catalogA';
import { CATALOG_B, mergeConfidence } from './catalogB';
import { CATEGORIES } from './kit';
import type { VisualSpec, WCtx, Widget } from './kit';

export type { VisualSpec, WCtx, Widget, WidgetCategory } from './kit';
export { CATEGORIES, mergeConfidence };

export const WIDGETS: Widget[] = [...CATALOG_A, ...CATALOG_B];
const BY_ID = new Map(WIDGETS.map((x) => [x.id, x]));

export const widgetById = (id: string): Widget | undefined => BY_ID.get(id) || WIDGETS.find((x) => x.id.endsWith('.' + id));

/** Builds a widget's spec for a context; null when the repository has nothing to show for it. */
export function renderWidget(id: string, c: WCtx): VisualSpec | null {
  const wdg = widgetById(id);
  return wdg ? wdg.build(c) : null;
}

/** One line per widget for the model: `id: name (archetype) — when to use`. */
export function widgetCatalogText(): string {
  return CATEGORIES.map((cat) => `${cat.name}:\n${WIDGETS.filter((x) => x.cat === cat.id).map((x) => `  ${x.id}: ${x.blurb}`).join('\n')}`).join('\n');
}

/** A sensible widget for a question when the model did not pick one. */
export function defaultWidgetFor(q: string): string {
  const s = q.toLowerCase();
  if (/break|impact|change|refactor|rename|risk|blast/.test(s)) return 'impact.blast-stats';
  if (/path|connect|between|how does .* (reach|get to|call)|trace|flow|request/.test(s)) return 'trace.proof-path';
  if (/test|coverage/.test(s)) return 'tests.tests-for';
  if (/secur|inject|xss|taint|secret|vuln/.test(s)) return 'sec.taint-table';
  if (/review|pr\b|pull request|merge|diff/.test(s)) return 'review.merge-confidence';
  if (/doc|why|todo|decision|adr/.test(s)) return 'docs.rationale';
  if (/hot|complex|smell|quality|cycle|orphan|dead code|unused/.test(s)) return 'quality.health';
  if (/token|cost|context/.test(s)) return 'agent.token-kpi';
  if (/architect|structure|overview|subsystem|module|layer|organi[sz]ed/.test(s)) return 'arch.subsystems';
  if (/who calls|callers|used/.test(s)) return 'trace.callers-tree';
  return 'docs.definition';
}
