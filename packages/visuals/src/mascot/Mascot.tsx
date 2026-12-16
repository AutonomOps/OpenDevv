/** @jsx h */
/**
 * opendevv/mascot/Mascot.tsx
 *
 * <OpenDevvMascot>: draws one glossy 3D object (a robot, a utility asset or one of the 300 WinCode objects) into a
 * canvas. Pages mount it from the global scope:
 *
 *   <x-import component-from-global-scope="OpenDevvMascot" obj="bot-planner" state="running" play="{{ n.mplay }}">
 *
 * The canvas is registered with the shared scheduler (scheduler.ts), which owns every frame; this component only
 * attaches, forwards prop changes and detaches. See MascotProps for the props.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { attach, detach, update, refreshAll, debugState, type MascotProps, type MascotRecord } from './scheduler';

export function Mascot(props: MascotProps) {
  const R = react();
  const ref = R.useRef(null) as { current: HTMLCanvasElement | null };
  const rec = R.useRef(null) as { current: MascotRecord | null };
  // After every render: (re)attach if the canvas element changed, then apply props (no-op when unchanged).
  R.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (!rec.current || rec.current.canvas !== canvas) {
      if (rec.current) detach(rec.current);
      rec.current = attach(canvas, props);
    }
    update(rec.current, props);
  });
  // On unmount: release the canvas and its renderer view.
  R.useEffect(
    () => () => {
      if (rec.current) detach(rec.current);
      rec.current = null;
    },
    [],
  );
  return (
    <canvas
      ref={ref}
      data-obj={props.obj}
      aria-hidden="true"
      style={{ width: '100%', height: '100%', display: 'block', ...(props.style || {}) }}
    />
  );
}

/** Redraw every mascot on the page. */
Mascot.refresh = refreshAll;
/** Scheduler state, for support and automated checks. */
Mascot._debug = debugState;
