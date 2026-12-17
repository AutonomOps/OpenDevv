/** @jsx h */
/**
 * extras/components/CodeGraph.tsx
 *
 * <OpenDevvCodeGraph data="{{ graph }}" selected="…" on-select="{{ fn }}" />: CodeViz's interactive graph on a dark
 * canvas. Positions come precomputed (codeviz/layout.ts); this component draws and handles interaction:
 *   - drag to pan, Ctrl/⌘ + wheel to zoom at the pointer, zoom / fit / full-screen buttons, fit on new data
 *   - hover a node: it and its direct neighbours light up, everything else dims
 *   - click a node to select it (click the background to clear); `focus` dims nodes more than N hops away
 *   - onReady({ svg, fit }) hands the page an SVG serialiser for export
 * Rendering is plain SVG with inline attributes, so the exported file looks exactly like the canvas.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { presenting, togglePresentation } from './presentCanvas';
import type { GEdge, GNode, GraphData } from '../codeviz/views';

export interface CodeGraphProps {
  data?: GraphData;
  selected?: string;
  /** Dim nodes more than this many hops from the selection (0 = off). */
  focus?: number;
  onSelect?: (id: string | null) => void;
  onReady?: (api: { svg: () => string; fit: () => void }) => void;
  emptyText?: string;
}

const BG = '#0A1222';
const PAD = 40;

function edgePath(a: GNode, b: GNode): string {
  const ay = a.y + a.h / 2;
  const by = b.y + b.h / 2;
  if (b.x > a.x + a.w - 4) {
    // Target to the right: leave from the right side, enter on the left.
    const x1 = a.x + a.w;
    const x2 = b.x;
    const dx = Math.max(36, (x2 - x1) / 2);
    return `M${x1},${ay} C${x1 + dx},${ay} ${x2 - dx},${by} ${x2},${by}`;
  }
  if (b.x + b.w < a.x + 4) {
    // Target to the left: leave from the left side, enter on the right.
    const x1 = a.x;
    const x2 = b.x + b.w;
    const dx = Math.max(36, (x1 - x2) / 2);
    return `M${x1},${ay} C${x1 - dx},${ay} ${x2 + dx},${by} ${x2},${by}`;
  }
  // Overlapping columns: connect vertically, bottom to top (or top to bottom).
  const ax = a.x + a.w / 2;
  const bx = b.x + b.w / 2;
  if (b.y >= a.y + a.h) return `M${ax},${a.y + a.h} C${ax},${a.y + a.h + 30} ${bx},${b.y - 30} ${bx},${b.y}`;
  if (b.y + b.h <= a.y) return `M${ax},${a.y} C${ax},${a.y - 30} ${bx},${b.y + b.h + 30} ${bx},${b.y + b.h}`;
  const yb = Math.max(a.y + a.h, b.y + b.h) + 28;
  return `M${a.x + a.w},${ay} C${a.x + a.w + 60},${ay} ${a.x + a.w + 60},${yb} ${(ax + bx) / 2},${yb} S${b.x - 60},${by} ${b.x},${by}`;
}

export function CodeGraph(p: CodeGraphProps) {
  const R = react();
  const frame = R.useRef(null) as { current: HTMLDivElement | null };
  const svgRef = R.useRef(null) as { current: SVGSVGElement | null };
  const [view, setView] = R.useState({ x: 0, y: 0, k: 1 });
  const viewRef = R.useRef(view);
  viewRef.current = view;
  const [hover, setHover] = R.useState('');
  const [full, setFull] = R.useState(false);
  const drag = R.useRef(null) as { current: { x: number; y: number; vx: number; vy: number; moved: boolean } | null };
  const data: GraphData = p.data || { key: '', nodes: [], edges: [], width: 0, height: 0, note: '' };
  const byId = R.useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data]);
  const adj = R.useMemo(() => {
    const m = new Map<string, Set<string>>();
    data.nodes.forEach((n) => m.set(n.id, new Set()));
    data.edges.forEach((e) => { m.get(e.from)?.add(e.to); m.get(e.to)?.add(e.from); });
    return m;
  }, [data]);

  const fit = R.useCallback(() => {
    const f = frame.current;
    if (!f || !data.width) return;
    const fw = f.clientWidth;
    const fh = f.clientHeight;
    const k = Math.max(0.12, Math.min((fw - PAD * 2) / Math.max(1, data.width), (fh - PAD * 2) / Math.max(1, data.height), 1.25));
    setView({ k, x: (fw - data.width * k) / 2, y: (fh - data.height * k) / 2 });
  }, [data]);

  R.useEffect(() => { fit(); }, [data.key]);

  /** Distance in hops from the selection, for focus mode. */
  const hops = R.useMemo(() => {
    const out = new Map<string, number>();
    if (!p.selected || !adj.has(p.selected)) return out;
    out.set(p.selected, 0);
    const q = [p.selected];
    while (q.length) {
      const n = q.shift() as string;
      for (const m of adj.get(n) || []) if (!out.has(m)) { out.set(m, (out.get(n) as number) + 1); q.push(m); }
    }
    return out;
  }, [p.selected, adj]);

  const svgText = R.useCallback(() => {
    const el = svgRef.current;
    if (!el) return '';
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(Math.round(data.width + PAD * 2)));
    clone.setAttribute('height', String(Math.round(data.height + PAD * 2)));
    clone.setAttribute('viewBox', `${-PAD} ${-PAD} ${Math.round(data.width + PAD * 2)} ${Math.round(data.height + PAD * 2)}`);
    const g = clone.querySelector('[data-stage]');
    if (g) g.removeAttribute('transform');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', String(-PAD)); bg.setAttribute('y', String(-PAD)); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', BG);
    clone.insertBefore(bg, clone.firstChild);
    return new XMLSerializer().serializeToString(clone);
  }, [data]);

  R.useEffect(() => { p.onReady?.({ svg: svgText, fit }); }, [svgText, fit]);

  R.useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) && !presenting(f.parentElement)) return;
      e.preventDefault();
      const r = f.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const v = viewRef.current;
      if (!(e.ctrlKey || e.metaKey)) { setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }); return; }
      const k = Math.max(0.12, Math.min(3, v.k * Math.exp(-e.deltaY * 0.0022)));
      setView({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
    };
    f.addEventListener('wheel', onWheel, { passive: false });
    const canvas = f.parentElement;
    const onFs = () => { setFull(presenting(canvas)); setTimeout(fit, 60); };
    canvas?.addEventListener('toggle', onFs);
    document.addEventListener('fullscreenchange', onFs);
    return () => { f.removeEventListener('wheel', onWheel); document.removeEventListener('fullscreenchange', onFs); canvas?.removeEventListener('toggle', onFs); };
  }, [fit]);

  const zoomBy = (factor: number) => {
    const f = frame.current;
    if (!f) return;
    const v = viewRef.current;
    const cx = f.clientWidth / 2;
    const cy = f.clientHeight / 2;
    const k = Math.max(0.12, Math.min(3, v.k * factor));
    setView({ k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k });
  };
  const toggleFull = () => {
    const wrap = frame.current?.parentElement;
    if (wrap) void togglePresentation(wrap);
  };
  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('button,[data-node]')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    setView({ ...viewRef.current, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) p.onSelect?.(null);
  };

  const lit = hover ? new Set([hover, ...(adj.get(hover) || [])]) : null;
  const nodeOpacity = (n: GNode) => {
    if (lit) return lit.has(n.id) ? 1 : 0.16;
    if (p.focus && p.selected && hops.size) { const d = hops.get(n.id); return d == null || d > p.focus ? 0.14 : 1; }
    return n.muted ? 0.22 : 1;
  };
  const edgeOn = (e: GEdge) => (hover ? e.from === hover || e.to === hover : p.selected ? e.from === p.selected || e.to === p.selected : false);
  const btn = { minWidth: 30, height: 30, padding: '0 8px', borderRadius: 9, border: '1px solid rgba(255,255,255,.14)', background: 'rgba(15,23,42,.82)', color: '#E6ECF7', cursor: 'pointer', fontSize: 13, fontWeight: 600, display: 'grid', placeItems: 'center', backdropFilter: 'blur(6px)' };

  return (
    <div data-presentation-canvas="" style={{ position: 'relative', height: '100%', minHeight: 320, background: BG, backgroundImage: 'radial-gradient(circle, rgba(140,180,255,.13) 1px, transparent 1.3px)', backgroundSize: '22px 22px' }}>
      <div ref={frame} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }} style={{ position: 'absolute', inset: 0, overflow: 'hidden', cursor: 'grab', touchAction: 'none' }}>
        <svg ref={svgRef} width="100%" height="100%" style={{ display: 'block', fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif' }}>
          <defs>
            <marker id="cg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#5B6B8C" /></marker>
            <marker id="cg-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#8CB4FF" /></marker>
            <marker id="cg-arrow-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#FF6B6B" /></marker>
          </defs>
          <g data-stage="" transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {data.edges.map((e) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const on = edgeOn(e);
              const red = e.color === '#FF6B6B';
              const dim = (lit && !on) || (!lit && p.focus && p.selected && hops.size && !on && ((hops.get(e.from) ?? 99) > p.focus || (hops.get(e.to) ?? 99) > p.focus));
              const d = edgePath(a, b);
              return (
                <g key={e.id} opacity={dim ? 0.1 : 1}>
                  <path d={d} fill="none" stroke={on ? '#8CB4FF' : e.color || '#3B4A68'} strokeWidth={on || red ? 2 : 1.3} strokeDasharray={e.dashed ? '5 4' : undefined} markerEnd={`url(#${red ? 'cg-arrow-red' : on ? 'cg-arrow-on' : 'cg-arrow'})`} />
                  {e.label ? <text x={(a.x + a.w / 2 + b.x + b.w / 2) / 2} y={(a.y + a.h / 2 + b.y + b.h / 2) / 2 - 6} fill="#93A0B8" fontSize="11" textAnchor="middle">{e.label}</text> : null}
                </g>
              );
            })}
            {data.nodes.map((n) => {
              const sel = n.id === p.selected;
              const op = nodeOpacity(n);
              const badgeW = n.badges.map((b) => b.text.length * 5.6 + 12);
              return (
                <g key={n.id} data-node="" transform={`translate(${n.x},${n.y})`} opacity={op} style={{ cursor: 'pointer', transition: 'opacity .15s', outline: 'none' }}
                  // Keyboard: every node is a tab stop; Enter or Space selects it, like a click. Focus lights it like hover.
                  tabIndex={0} role="button" aria-pressed={sel} aria-label={`${n.label}. ${n.sub}`}
                  onFocus={() => setHover(n.id)} onBlur={() => setHover('')}
                  onKeyDown={(ev: KeyboardEvent) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); p.onSelect?.(sel ? null : n.id); } }}
                  onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover('')} onClick={(ev: MouseEvent) => { ev.stopPropagation(); p.onSelect?.(sel ? null : n.id); }}>
                  {sel ? <rect x={-4} y={-4} width={n.w + 8} height={n.h + 8} rx={13} fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.5" /> : null}
                  <rect width={n.w} height={n.h} rx={10} fill={sel ? '#16223D' : '#111B30'} stroke={sel || hover === n.id ? n.color : 'rgba(148,163,184,.22)'} strokeWidth={sel ? 1.6 : 1} />
                  <rect x={0} y={0} width={4} height={n.h} rx={2} fill={n.color} />
                  <text x={13} y={n.h > 44 ? 20 : 17} fill="#E6ECF7" fontSize="12.5" fontWeight="600">{n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label}</text>
                  <text x={13} y={n.h > 44 ? 38 : 31} fill="#8FA1C2" fontSize="10.5">{n.sub.length > 40 ? n.sub.slice(0, 39) + '…' : n.sub}</text>
                  {n.badges.map((b, i) => {
                    const x = n.w - badgeW.slice(i).reduce((s, w) => s + w + 4, 0);
                    return (
                      <g key={b.text} transform={`translate(${x},${-8})`}>
                        <rect width={badgeW[i]} height={15} rx={7.5} fill={BG} stroke={b.color} strokeWidth="1" />
                        <text x={badgeW[i] / 2} y={10.8} fill={b.color} fontSize="9.5" fontWeight="600" textAnchor="middle">{b.text}</text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {!data.nodes.length ? (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', color: '#93A0B8', fontSize: 13, textAlign: 'center', padding: 24 }}>{p.emptyText || data.note || 'Nothing to draw yet.'}</div>
      ) : null}
      <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 2, display: 'flex', gap: 6 }}>
        <button aria-label="Zoom out" title="Zoom out" style={btn} onClick={() => zoomBy(1 / 1.2)}>−</button>
        <button aria-label="Fit to canvas" title="Fit" style={{ ...btn, fontSize: 11.5 }} onClick={fit}>{Math.round(view.k * 100)}%</button>
        <button aria-label="Zoom in" title="Zoom in" style={btn} onClick={() => zoomBy(1.2)}>+</button>
        <button aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} style={btn} onClick={toggleFull}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
        </button>
      </div>
      <div style={{ position: 'absolute', left: 14, bottom: 12, fontSize: 11, color: '#6F7E9C', pointerEvents: 'none' }}>Drag to pan · Ctrl/⌘ + scroll to zoom · click a node for details</div>
    </div>
  );
}
