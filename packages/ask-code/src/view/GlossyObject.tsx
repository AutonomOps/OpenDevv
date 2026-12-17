/** @jsx h */
/**
 * askcode/view/GlossyObject.tsx
 *
 * One glossy 3D object (assets/3d/opendevv-gl-glossy.js, drawn by the explainer-gl kit, window.X3G) in a canvas:
 * plays its performance once when it appears, then keeps its idle motion. Mounted as the global
 * `OpenDevvGlossyObject` (Ask Code's glossy empty state). Renders nothing until the kit has loaded.
 *
 * Props: object (a "gx-" id), size (px, default 160), loop (replay the performance every few seconds).
 */
import { h, react } from '../../../runtime/src/shared/react';

export function GlossyObject(p: { object: string; size?: number; loop?: boolean }): any {
  const R = react();
  const ref = R.useRef(null);
  R.useEffect(() => {
    let raf = 0;
    let wait = 0;
    let view: any = null;
    const t0 = performance.now();
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (): void => {
      const X = (window as any).X3G;
      const c = ref.current as HTMLCanvasElement | null;
      if (!c) return;
      if (!X || !X.render || !X.defs || !X.defs[p.object]) {
        wait = window.setTimeout(frame, 200);
        return;
      }
      try {
        if (!view) view = X.view(p.object);
        if (!view) {
          // The engine starts on first use and builds nothing until it is ready; it never is when WebGL failed.
          if (!X.failed) wait = window.setTimeout(frame, 200);
          return;
        }
        const dur = (X.defs[p.object].dur || 2.6) * 1000;
        const age = performance.now() - t0;
        const cycle = p.loop ? age % (dur + 4000) : age;
        X.render(view, c, still ? 0 : age / 1000, still ? 0 : Math.min(1, cycle / dur));
      } catch {
        return; // a broken object draws nothing rather than throwing into the page
      }
      if (!document.hidden && !still) raf = requestAnimationFrame(frame);
      else wait = window.setTimeout(frame, 500);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(wait);
    };
  }, [p.object, p.loop]);
  const s = p.size || 160;
  return <canvas ref={ref} aria-hidden="true" style={{ width: s + 'px', height: s + 'px', display: 'block' }} />;
}
