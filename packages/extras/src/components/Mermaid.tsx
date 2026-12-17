/** @jsx h */
/**
 * extras/components/Mermaid.tsx
 *
 * <OpenDevvMermaid code="flowchart LR; A-->B" />: renders a Mermaid diagram on an infinite-feeling canvas.
 *   - Mermaid loads locally the first time a diagram is shown, then is reused.
 *   - Themed with OpenDevv colours ("base" theme + variables) for light and dark; `theme` can force one.
 *   - Drag to pan, Ctrl/⌘ + wheel to zoom at the pointer, buttons for zoom, fit and fullscreen.
 *   - `live`: for diagrams that are still streaming. Every render re-fits and errors are ignored, so the last good
 *     drawing stays on screen while a half-written line arrives.
 *   - Syntax errors (when not live) show the message instead of a blank canvas.
 *   - onRendered(svg) hands the SVG to the page for SVG / PNG export.
 * Renders are serialised through one queue because mermaid.initialize() is global.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { Minimap } from '../flowiq/minimap';
import { presenting, togglePresentation } from './presentCanvas';

const MERMAID_URL = '/vendor/mermaid.js';
let loading: Promise<any> | null = null;

/** Loads Mermaid once per page. */
export function loadMermaid(): Promise<any> {
  const w = window as any;
  if (w.mermaid) return Promise.resolve(w.mermaid);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = MERMAID_URL;
      s.async = true;
      s.onload = () => resolve(w.mermaid);
      s.onerror = () => {
        loading = null;
        reject(new Error('Could not load the diagram renderer.'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

const FONT = 'Geist, ui-sans-serif, system-ui, sans-serif';
const VARS = {
  light: {
    background: '#FFFFFF', primaryColor: '#EEF3FF', primaryTextColor: '#0B1220', primaryBorderColor: '#2F6BFF', secondaryColor: '#F3F0FF', tertiaryColor: '#F8FAFC',
    lineColor: '#7A8394', textColor: '#1F2937', mainBkg: '#EEF3FF', nodeBorder: '#2F6BFF', clusterBkg: '#F8FAFC', clusterBorder: '#CBD2DD', edgeLabelBackground: '#FFFFFF',
    noteBkgColor: '#FFF4DB', noteBorderColor: '#F59E0B', noteTextColor: '#5B3A06', actorBkg: '#EEF3FF', actorBorder: '#2F6BFF', actorTextColor: '#0B1220', signalColor: '#334155',
    signalTextColor: '#0B1220', labelBoxBkgColor: '#EEF3FF', labelTextColor: '#0B1220', attributeBackgroundColorOdd: '#FFFFFF', attributeBackgroundColorEven: '#F5F8FF', fontFamily: FONT, fontSize: '14px',
  },
  dark: {
    darkMode: true, background: '#0B1220', primaryColor: '#16213A', primaryTextColor: '#E6ECF7', primaryBorderColor: '#4C84FF', secondaryColor: '#221A3D', tertiaryColor: '#111827',
    lineColor: '#8FA1C2', textColor: '#E6ECF7', mainBkg: '#16213A', nodeBorder: '#4C84FF', clusterBkg: '#0F172A', clusterBorder: '#334155', edgeLabelBackground: '#0B1220',
    noteBkgColor: '#2A2414', noteTextColor: '#F5E6C4', noteBorderColor: '#B45309', actorBkg: '#16213A', actorBorder: '#4C84FF', actorTextColor: '#E6ECF7', signalColor: '#CBD5E1',
    signalTextColor: '#E6ECF7', labelBoxBkgColor: '#16213A', labelTextColor: '#E6ECF7', attributeBackgroundColorOdd: '#0F172A', attributeBackgroundColorEven: '#131C30', fontFamily: FONT, fontSize: '14px',
  },
};

let seq = 0;
let configuredFor = '';
let chain: Promise<unknown> = Promise.resolve();

async function doRender(code: string, forced?: 'light' | 'dark'): Promise<string> {
  const mermaid = await loadMermaid();
  const theme = forced || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  if (configuredFor !== theme) {
    mermaid.initialize({
      startOnLoad: false, theme: 'base', themeVariables: VARS[theme], securityLevel: 'strict', suppressErrorRendering: true, fontFamily: FONT,
      flowchart: { curve: 'basis', htmlLabels: false, padding: 14 }, htmlLabels: false, er: { useMaxWidth: false }, sequence: { useMaxWidth: false, mirrorActors: false }, class: { useMaxWidth: false }, state: { useMaxWidth: false },
    });
    configuredFor = theme;
  }
  const id = 'opendevv-mmd-' + ++seq;
  try {
    const { svg } = await mermaid.render(id, String(code || '').trim());
    return svg;
  } finally {
    // Mermaid leaves its scratch element behind when a render fails.
    document.getElementById('d' + id)?.remove();
  }
}

/** Renders Mermaid source to an SVG string. `theme` forces light or dark; otherwise the page theme is used. */
export function renderMermaid(code: string, theme?: 'light' | 'dark'): Promise<string> {
  const run = chain.then(() => doRender(code, theme), () => doRender(code, theme));
  chain = run.catch(() => undefined);
  return run;
}

export interface MermaidProps {
  code?: string;
  onRendered?: (svg: string) => void;
  minHeight?: number;
  /** The source is still streaming: keep the last good drawing, re-fit on every update, never show errors. */
  live?: boolean;
  theme?: 'auto' | 'light' | 'dark';
  /** Hide the zoom / fit / fullscreen buttons. */
  toolbar?: boolean;
  /** Show a navigable overview of the active drawing. */
  minimap?: boolean;
  /** Pixels at the bottom covered by an overlay (a prompt dock); fitting keeps the diagram above them. */
  padBottom?: number;
}

export function Mermaid(props: MermaidProps) {
  const R = react();
  const frame = R.useRef(null) as { current: HTMLDivElement | null };
  const host = R.useRef(null) as { current: HTMLDivElement | null };
  const size = R.useRef({ w: 0, h: 0, id: '' });
  const drag = R.useRef(null) as { current: { x: number; y: number; vx: number; vy: number } | null };
  const [state, setState] = R.useState({ busy: false, error: '' });
  const [view, setView] = R.useState({ x: 0, y: 0, k: 1 });
  const viewRef = R.useRef(view);
  viewRef.current = view;
  const [full, setFull] = R.useState(false);

  const fit = R.useCallback(() => {
    const f = frame.current;
    const { w, h } = size.current;
    if (!f || !w || !h) return;
    const fw = f.clientWidth;
    const fh = Math.max(120, f.clientHeight - (props.padBottom || 0));
    const whole = Math.min((fw - 56) / w, (fh - 56) / h, 1.6);
    // Tall diagrams (sequences, big schemas) would shrink to unreadable: fit the width instead, top-aligned, and
    // let the user drag down.
    if (whole < 0.5 && (fw - 56) / w > whole * 1.4) {
      const k = Math.max(0.15, Math.min((fw - 56) / w, 1.1));
      setView({ k, x: (fw - w * k) / 2, y: 64 });
      return;
    }
    const k = Math.max(0.15, whole);
    setView({ k, x: (fw - w * k) / 2, y: (fh - h * k) / 2 });
  }, [props.padBottom]);

  R.useEffect(() => {
    let alive = true;
    const code = String(props.code || '').trim();
    if (!code) {
      if (host.current) host.current.innerHTML = '';
      size.current = { w: 0, h: 0, id: '' };
      setState({ busy: false, error: '' });
      return;
    }
    setState((s: { busy: boolean; error: string }) => ({ busy: true, error: props.live ? '' : s.error }));
    const theme = props.theme === 'dark' || props.theme === 'light' ? props.theme : undefined;
    renderMermaid(code, theme).then(
      (svg) => {
        if (!alive || !host.current) return;
        host.current.innerHTML = svg; // Mermaid output with securityLevel 'strict' (labels are sanitised)
        const el = host.current.querySelector('svg');
        if (el) {
          const vb = el.viewBox && el.viewBox.baseVal;
          const w = vb && vb.width ? vb.width : el.getBoundingClientRect().width || 600;
          const hh = vb && vb.height ? vb.height : el.getBoundingClientRect().height || 400;
          el.setAttribute('width', String(w));
          el.setAttribute('height', String(hh));
          el.style.maxWidth = 'none';
          el.style.display = 'block';
          size.current = { w, h: hh, id: el.id };
        }
        setState({ busy: false, error: '' });
        fit();
        props.onRendered?.(svg);
      },
      (e) => {
        if (!alive) return;
        if (props.live) { setState((s: { busy: boolean; error: string }) => ({ ...s, busy: false })); return; }
        if (host.current) host.current.innerHTML = '';
        size.current = { w: 0, h: 0, id: '' };
        setState({ busy: false, error: String((e && e.message) || e).split('\n').slice(0, 5).join('\n') });
      },
    );
    return () => { alive = false; };
  }, [props.code, props.theme, props.live]);

  // Ctrl/⌘ + wheel zooms at the pointer. Registered by hand: React's wheel listener is passive.
  R.useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = f.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const v = viewRef.current;
      const k = Math.max(0.15, Math.min(4, v.k * Math.exp(-e.deltaY * 0.0022)));
      setView({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
    };
    f.addEventListener('wheel', onWheel, { passive: false });
    const canvas = f.parentElement;
    const onFs = () => { setFull(presenting(canvas)); setTimeout(fit, 60); };
    canvas?.addEventListener('toggle', onFs);
    document.addEventListener('fullscreenchange', onFs);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null;
    ro?.observe(f);
    return () => { f.removeEventListener('wheel', onWheel); document.removeEventListener('fullscreenchange', onFs); canvas?.removeEventListener('toggle', onFs); ro?.disconnect(); };
  }, []);

  const zoomBy = (factor: number) => {
    const f = frame.current;
    if (!f) return;
    const v = viewRef.current;
    const cx = f.clientWidth / 2;
    const cy = f.clientHeight / 2;
    const k = Math.max(0.15, Math.min(4, v.k * factor));
    setView({ k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k });
  };
  const toggleFull = () => {
    const wrap = frame.current?.parentElement;
    if (wrap) void togglePresentation(wrap);
  };
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setView({ ...viewRef.current, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
  };
  const onUp = () => { drag.current = null; };

  const dark = props.theme === 'dark';
  const btn = { minWidth: 30, height: 30, padding: '0 8px', borderRadius: 9, border: dark ? '1px solid rgba(255,255,255,.14)' : '1px solid var(--e-line)', background: dark ? 'rgba(15,23,42,.8)' : 'var(--e-card)', color: dark ? '#E6ECF7' : 'var(--e-text-2)', cursor: 'pointer', fontSize: 13, fontWeight: 600, display: 'grid', placeItems: 'center', backdropFilter: 'blur(6px)' };
  return (
    <div data-presentation-canvas="" style={{ position: 'relative', height: '100%', minHeight: props.minHeight || 260, background: full ? (dark ? '#0A1222' : 'var(--e-card-2)') : 'transparent' }}>
      <div ref={frame} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ position: 'absolute', inset: 0, overflow: 'hidden', cursor: drag.current ? 'grabbing' : 'grab', touchAction: 'none' }}>
        <div ref={host} style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transition: drag.current ? 'none' : 'transform .12s ease-out', willChange: 'transform' }} />
      </div>
      {props.toolbar !== false && (
        <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 2, display: 'flex', gap: 6 }}>
          <button aria-label="Zoom out" title="Zoom out" style={btn} onClick={() => zoomBy(1 / 1.2)}>−</button>
          <button aria-label="Fit to canvas" title="Fit (and reset)" style={{ ...btn, fontSize: 11.5 }} onClick={fit}>{Math.round(view.k * 100)}%</button>
          <button aria-label="Zoom in" title="Zoom in" style={btn} onClick={() => zoomBy(1.2)}>+</button>
          <button aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} style={btn} onClick={toggleFull}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
          </button>
        </div>
      )}
      {props.minimap && size.current.id && frame.current && (
        <Minimap drawing={size.current} view={view} onMove={setView}
          viewport={{ w: frame.current.clientWidth, h: frame.current.clientHeight - (full ? 0 : props.padBottom || 0) }} />
      )}
      {state.busy && !props.live && <div style={{ position: 'absolute', left: 16, bottom: 14, fontSize: 12, color: dark ? '#93A0B8' : 'var(--e-text-3)' }}>Rendering…</div>}
      {state.error && !props.live && (
        <div role="alert" style={{ position: 'absolute', left: 16, right: 16, top: 54, bottom: 16, borderRadius: 12, border: '1px solid var(--e-red-soft)', background: 'var(--e-card)', padding: 14, overflow: 'auto' }}>
          <div style={{ fontSize: 13, fontWeight: 650, color: 'var(--e-red-ink)' }}>The diagram has a syntax error</div>
          <pre style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--e-text-2)' }}>{state.error}</pre>
          <div style={{ fontSize: 12.5, color: 'var(--e-text-3)', marginTop: 8 }}>Edit the source or press Fix with AI.</div>
        </div>
      )}
    </div>
  );
}
