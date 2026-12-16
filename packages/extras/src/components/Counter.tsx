/**
 * extras/components/Counter.tsx
 *
 * A number that counts to its new value (about 0.5 s, ease-out) when the value changes, formatted with thousands
 * separators. With reduced motion it jumps straight to the value. Mounted as OpenDevvCounter.
 */
import { h, react } from '../../../runtime/src/shared/react';

export function Counter(props: { value?: number; style?: Record<string, string | number> }) {
  const R = react();
  const target = Math.max(0, Math.round(Number(props.value) || 0));
  const [shown, setShown] = R.useState(target);
  const from = R.useRef(target);
  R.useEffect(() => {
    let reduce = false;
    try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* old browsers */ }
    const start = from.current;
    if (reduce || start === target) { from.current = target; setShown(target); return undefined; }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 520);
      const v = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3)));
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // A hidden tab never paints: land on the value anyway.
    const done = setTimeout(() => { from.current = target; setShown(target); }, 900);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [target]);
  return h('span', { style: props.style, 'aria-hidden': 'true' }, shown.toLocaleString('en-US'));
}
