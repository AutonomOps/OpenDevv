/** @jsx h */
/**
 * extras/components/Toast.tsx
 *
 * The shared toast of the Extras pages. Any code calls toast('Saved', 'ok' | 'err'); one <OpenDevvToast> per page
 * (mounted at the end of each template) shows the messages at the bottom centre, one at a time, as a polite live
 * region. Errors stay longer. Pages without the host still work: toast() only dispatches an event.
 */
import { h, react } from '../../../runtime/src/shared/react';

export type ToastKind = 'ok' | 'err';
const EVENT = 'opendevv:toast';

/** Shows a short message in the page's shared toast. */
export function toast(text: string, kind: ToastKind = 'ok'): void {
  if (!text) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { text: String(text), kind } }));
}

export function Toast() {
  const R = react();
  const [cur, setCur] = R.useState(null as null | { text: string; kind: ToastKind; id: number });
  R.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let n = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      n++;
      const id = n;
      setCur({ text: d.text, kind: d.kind === 'err' ? 'err' : 'ok', id });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setCur((c: any) => (c && c.id === id ? null : c)), d.kind === 'err' ? 6500 : 3200);
    };
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener(EVENT, on); if (timer) clearTimeout(timer); };
  }, []);
  return (
    <div role="status" aria-live="polite" style={{ position: 'fixed', left: '50%', bottom: 22, transform: 'translateX(-50%)', zIndex: 200, pointerEvents: 'none', maxWidth: 'min(560px, calc(100vw - 24px))' }}>
      {cur ? (
        <div key={cur.id} style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderRadius: 14, background: cur.kind === 'err' ? 'var(--e-red-ink, #B42318)' : 'var(--e-text)', color: 'var(--e-card)', boxShadow: 'var(--shadow-pop)', fontSize: 13, fontWeight: 600, lineHeight: 1.4, animation: 'x-rise .25s both' }}>
          <span style={{ flex: 1 }}>{cur.text}</span>
          <button onClick={() => setCur(null)} aria-label="Dismiss" style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      ) : null}
    </div>
  );
}
