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
 *
 * Children are the fallback: when the object can never be drawn on the page (no WebGL, or software WebGL on a
 * decorative page), they take the canvas's place until the object changes, centred in a box of the canvas's size that
 * keeps its data-obj. Without children the canvas stays, empty; an unknown id or a failed build keeps it too.
 *
 *   <x-import component-from-global-scope="OpenDevvMascot" obj="{{ b.obj }}" play="{{ false }}"><svg>…</svg></x-import>
 */
import { h, react } from '../../../runtime/src/shared/react';
import { attach, detach, update, refreshAll, debugState, neverDrawn, type MascotProps, type MascotRecord } from './scheduler';

export function Mascot(props: MascotProps) {
  const R = react();
  const ref = R.useRef(null) as { current: HTMLCanvasElement | null };
  const rec = R.useRef(null) as { current: MascotRecord | null };
  // The object the scheduler reported it can never draw on this page; its fallback shows while props.obj is still that
  // object. Without children the props reach the scheduler unchanged. Null until a report: it equals no obj, not even "".
  const [failed, setFailed] = R.useState(null as string | null);
  const own: MascotProps =
    props.children == null
      ? props
      : {
          ...props,
          onError: (id: string, message: string) => {
            if (neverDrawn(message)) setFailed(id);
            if (props.onError) props.onError(id, message);
          },
        };
  const fallback = props.children != null && failed !== null && failed === props.obj;
  // After every render: (re)attach if the canvas element changed, then apply props (no-op when unchanged). While the
  // fallback shows there is no canvas: the record is released.
  R.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) {
      if (rec.current) detach(rec.current);
      rec.current = null;
      return;
    }
    if (!rec.current || rec.current.canvas !== canvas) {
      if (rec.current) detach(rec.current);
      rec.current = attach(canvas, own);
    }
    update(rec.current, own);
  });
  // On unmount: release the canvas and its renderer view.
  R.useEffect(
    () => () => {
      if (rec.current) detach(rec.current);
      rec.current = null;
    },
    [],
  );
  if (fallback) {
    // A box of the canvas's size with the children centred in it. Children are passed as arguments, so the page's need
    // no keys.
    const kids = ([] as unknown[]).concat(props.children);
    const style = { width: '100%', height: '100%', ...(props.style || {}), display: 'grid', placeItems: 'center' };
    return h('span', { 'data-obj': props.obj, 'data-fallback': '', 'aria-hidden': 'true', style }, ...kids);
  }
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
