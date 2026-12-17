/** @jsx h */
import { h, react } from '../../../runtime/src/shared/react';

type Camera = { x: number; y: number; k: number };
type Size = { w: number; h: number };
type Props = {
  drawing: Size & { id: string };
  viewport: Size;
  view: Camera;
  onMove: (view: Camera) => void;
};

const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));

/** Invert the canvas transform and clip to the drawing, excluding the prompt dock. */
export function visibleArea(drawing: Size, viewport: Size, view: Camera) {
  const x = clamp(-view.x / view.k, drawing.w);
  const y = clamp(-view.y / view.k, drawing.h);
  const width = clamp((viewport.w - view.x) / view.k, drawing.w) - x;
  const height = clamp((viewport.h - view.y) / view.k, drawing.h) - y;
  return { x, y, width, height };
}

export function Minimap({ drawing, viewport, view, onMove }: Props) {
  const [expanded, setExpanded] = react().useState(null);
  const open = expanded ?? viewport.w >= 640;
  const area = visibleArea(drawing, viewport, view);
  const center = (x: number, y: number) => onMove({
    k: view.k,
    x: viewport.w / 2 - clamp(x, drawing.w) * view.k,
    y: viewport.h / 2 - clamp(y, drawing.h) * view.k,
  });
  const jump = (e: PointerEvent) => {
    const button = e.currentTarget as HTMLButtonElement;
    if (e.type === 'pointerdown') {
      if (e.button !== 0 || !e.isPrimary) return;
      button.setPointerCapture(e.pointerId);
    } else if (!button.hasPointerCapture(e.pointerId)) return;
    // Screen CTM accounts for the space around wide or tall drawings and
    // changes to the size of the canvas during presentation.
    const matrix = button.querySelector('svg')?.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    center(p.x, p.y);
  };
  const move = (e: KeyboardEvent) => {
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    if (!dx && !dy) return;
    e.preventDefault();
    center((viewport.w * (.5 + dx / 5) - view.x) / view.k, (viewport.h * (.5 + dy / 5) - view.y) / view.k);
  };
  return (
    <div style={{ position: 'absolute', top: 54, right: 12, zIndex: 2, background: 'var(--e-card)', border: '1px solid var(--e-line)', borderRadius: 10, boxShadow: 'var(--shadow-card)' }}>
      <button aria-expanded={open} onClick={() => setExpanded(!open)}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: 30, padding: '0 10px', gap: 8, background: 'transparent', color: 'var(--e-text-2)', border: 0, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
        Minimap
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d={open ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'} fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <button aria-label="Navigate diagram" title="Click or drag to navigate. Arrow keys pan, Enter centres the drawing."
          onPointerDown={jump} onPointerMove={jump} onKeyDown={move}
          onClick={(e: MouseEvent) => { if (!e.detail) center(drawing.w / 2, drawing.h / 2); }}
          style={{ display: 'block', width: Math.min(172, viewport.w * .4), height: 114, padding: 7, touchAction: 'none', cursor: 'crosshair', background: 'transparent', border: 0, borderTop: '1px solid var(--e-line)' }}>
          <svg aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${drawing.w} ${drawing.h}`} style={{ display: 'block', pointerEvents: 'none' }}>
            {/* Reuse the actual drawing without duplicating Mermaid IDs or rendering a second source. */}
            <use href={'#' + drawing.id} />
            <rect {...area} fill="var(--e-accent)" fillOpacity=".13" stroke="var(--e-blue-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        </button>
      )}
    </div>
  );
}
