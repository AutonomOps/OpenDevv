/** @jsx h */
/**
 * askcode/view/CodeWidget.tsx
 *
 * The OpenDevv code-widget renderer: draws a widget spec (askcode/widgets: `{ type, voice, title, subtitle, note,
 * data }`) in one of two skins, "light" (the regular skin) or "glossy" (dark teal control room). 31 archetypes:
 * charts.tsx (quantities) and lists.tsx (structures). Mounted as the global `OpenDevvCodeWidget` by dist/opendevv.js
 * and dist/present.js, used by Ask Code answers, the Experts Chat graph panel and the Code widgets gallery.
 *
 * Props: spec, skin ('light' | 'glossy'), bare (no card chrome: the host draws the card), caption (small label over
 * the title, e.g. the widget's name), onCite(file, line) (locations become buttons that light the graph).
 */
import { h } from '../../../runtime/src/shared/react';
import type { Skin, Theme } from './theme';
import { alpha, ensureStyles, theme } from './theme';
import * as C from './charts';
import * as L from './lists';

type Render = (d: any, T: Theme, x?: L.Extra) => any;

const RENDER: Record<string, Render> = {
  donut: C.Donut,
  hbar: C.HBar,
  bar: C.Bars,
  treemap: C.Treemap,
  gauge: C.Gauge,
  rings: C.Rings,
  progress: C.Progress,
  stackcols: C.StackCols,
  scatter: C.Scatter,
  matrix: C.Matrix,
  heatmap: C.Heatmap,
  funnel: C.Funnel,
  stats: C.Stats,
  kpi: C.Kpi,
  scorecard: C.Scorecard,
  tree: L.Tree,
  mindmap: L.Mindmap,
  flow: L.Flow,
  steps: L.Steps,
  timeline: L.Timeline,
  pyramid: L.Pyramid,
  ranking: L.Ranking,
  table: L.Table,
  compare: L.Compare,
  checklist: L.Checklist,
  callout: L.Callout,
  board: L.Board,
  versus: L.Versus,
  definition: L.Definition,
  code: L.Code,
  flashcards: L.Flashcards,
};

/** Archetypes this renderer draws (the AIMinds runtime still draws anything else). */
export const ARCHETYPES = Object.keys(RENDER);
export const canRender = (type: string): boolean => !!RENDER[type];

export interface CodeWidgetProps {
  spec: any;
  skin?: Skin;
  bare?: boolean;
  caption?: string;
  onCite?: (file: string, line: number) => void;
}

export function CodeWidget(p: CodeWidgetProps): any {
  ensureStyles();
  const s = p.spec || {};
  const T = theme(p.skin === 'glossy' ? 'glossy' : 'light', s.voice);
  let body: any;
  try {
    const r = RENDER[s.type];
    body = r ? r(s.data || {}, T, { onCite: p.onCite }) : <Unknown T={T} type={s.type} />;
  } catch (e) {
    body = <Unknown T={T} type={s.type} error={String((e as any)?.message || e)} />;
  }
  const vars = { ['--cw-hover' as any]: T.hover, ['--cw-line2' as any]: T.line2 };
  const chrome = p.bare
    ? { ...vars, color: T.ink, font: `450 13px/1.45 ${T.ui}` }
    : {
        ...vars,
        position: 'relative' as const,
        overflow: 'hidden',
        padding: '16px 16px 14px',
        borderRadius: 20,
        background: T.card,
        boxShadow: T.shadow,
        color: T.ink,
        font: `450 13px/1.45 ${T.ui}`,
      };
  return (
    <section data-skin={T.skin} style={{ ...chrome, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, boxSizing: 'border-box' }}>
      {T.dark && !p.bare ? <span aria-hidden="true" style={{ position: 'absolute', inset: '0 0 auto 0', height: 90, background: `linear-gradient(180deg, ${alpha('#9BF3E8', 0.07)}, transparent)`, pointerEvents: 'none' }} /> : null}
      {T.dark && !p.bare ? <span aria-hidden="true" style={{ position: 'absolute', right: -60, top: -60, width: 180, height: 180, borderRadius: '50%', background: `radial-gradient(closest-side, ${alpha(T.accent, 0.12)}, transparent)`, pointerEvents: 'none' }} /> : null}
      {p.caption || s.title || s.subtitle ? (
        <header style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          {p.caption ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 7, font: `650 10px/1.2 ${T.mono}`, letterSpacing: '.12em', textTransform: 'uppercase', color: T.dark ? T.accent : T.accent }}>
              <span style={{ width: 6, height: 6, borderRadius: 2, background: T.accent, boxShadow: T.dark ? `0 0 8px ${T.accent}` : 'none' }} />
              {p.caption}
            </span>
          ) : null}
          {s.title ? <h3 style={{ margin: 0, font: `${T.dark ? 500 : 650} ${T.dark ? 18 : 16}px/1.25 ${T.display}`, letterSpacing: T.dark ? '.005em' : '-.01em', color: T.ink, overflowWrap: 'anywhere', textWrap: 'balance' as any }}>{s.title}</h3> : null}
          {s.subtitle ? <span style={{ font: `450 12.5px/1.4 ${T.ui}`, color: T.mute }}>{s.subtitle}</span> : null}
        </header>
      ) : null}
      <div style={{ position: 'relative', minWidth: 0 }}>{body}</div>
      {s.note ? (
        <footer style={{ position: 'relative', display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, background: T.dark ? 'rgba(255,255,255,.04)' : T.panel, font: `450 11.5px/1.45 ${T.ui}`, color: T.mute }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ flex: 'none', marginTop: 2 }}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
          <span>{s.note}</span>
        </footer>
      ) : null}
    </section>
  );
}

function Unknown(p: { T: Theme; type: string; error?: string }): any {
  return (
    <div style={{ padding: 18, borderRadius: 14, textAlign: 'center', background: p.T.panel, color: p.T.mute, font: `450 12.5px/1.5 ${p.T.ui}` }}>
      {p.error ? `This widget could not be drawn (${p.error}).` : `No renderer for "${p.type}" yet.`}
    </div>
  );
}
