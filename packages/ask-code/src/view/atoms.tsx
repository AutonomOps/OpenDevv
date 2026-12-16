/** @jsx h */
/**
 * askcode/view/atoms.tsx
 *
 * Small pieces every code-widget archetype is built from: orbs (glossy spheres or soft dots), smart labels that
 * recognise files (folder dimmed, name strong, :line in the accent), HTTP routes (method badge) and symbols
 * (monospace), severity badges, battery meters, animated bars and section captions.
 */
import { h } from '../../../runtime/src/shared/react';
import type { Theme } from './theme';
import { alpha, delay, labelKind, shade, sphere, tone } from './theme';

const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const, minWidth: 0 };

/** A glossy sphere (glossy skin) or a soft lit dot (light skin). */
export function Orb(p: { T: Theme; c: string; size?: number; ring?: boolean; glow?: boolean }): any {
  const s = p.size || 10;
  const c = p.c;
  const shadow = p.T.dark
    ? [`0 1px 2px rgba(0,0,0,.55)`, p.glow !== false ? `0 0 ${Math.round(s * 0.9)}px ${alpha(c, 0.5)}` : '', p.ring ? `0 0 0 ${Math.max(2, s / 5)}px ${alpha(c, 0.16)}` : ''].filter(Boolean).join(', ')
    : p.ring
      ? `0 0 0 ${Math.max(2, s / 5)}px ${alpha(c, 0.14)}`
      : 'none';
  return <span aria-hidden="true" style={{ width: s, height: s, flex: 'none', display: 'inline-block', borderRadius: '50%', background: p.T.dark ? sphere(c) : `radial-gradient(circle at 34% 30%, ${shade(c, 0.55)} 0%, ${c} 62%, ${shade(c, -0.12)} 100%)`, boxShadow: shadow }} />;
}

/** A label that knows what it is: file path, route, symbol or plain text. */
export function Label(p: { T: Theme; text: string; strong?: boolean; size?: number; wrap?: boolean; color?: string }): any {
  const T = p.T;
  const t = String(p.text ?? '');
  const size = p.size || 13;
  const box: any = p.wrap ? { minWidth: 0, overflowWrap: 'anywhere' } : ELLIPSIS;
  const k = labelKind(t);
  if (k === 'file' || k === 'path') {
    const m = /^(.*?)(:\d+(?:-\d+)?)?$/.exec(t) || ['', t, ''];
    const parts = m[1].split('/');
    const name = parts.pop() || '';
    const dir = parts.length ? parts.join('/') + '/' : '';
    return (
      <span title={t} style={{ ...box, display: 'inline-block', font: `${p.strong ? 600 : 500} ${size - 0.5}px/1.35 ${T.mono}`, color: p.color || T.ink, letterSpacing: '-.01em' }}>
        {dir ? <span style={{ color: T.faint, fontWeight: 400 }}>{dir}</span> : null}
        {name}
        {m[2] ? <span style={{ color: T.accent, fontWeight: 500 }}>{m[2]}</span> : null}
      </span>
    );
  }
  if (k === 'route') {
    const [method, ...rest] = t.split(/\s+/);
    const c = /GET/.test(method) ? T.info : /POST|PUT|PATCH/.test(method) ? T.good : /DELETE/.test(method) ? T.bad : T.accent;
    return (
      <span title={t} style={{ ...ELLIPSIS, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={{ flex: 'none', padding: '2px 5px', borderRadius: 5, background: alpha(c, T.dark ? 0.18 : 0.12), color: T.dark ? shade(c, 0.25) : shade(c, -0.18), font: `700 ${size - 3.5}px/1.2 ${T.mono}`, letterSpacing: '.04em' }}>{method}</span>
        <span style={{ ...ELLIPSIS, font: `500 ${size - 0.5}px/1.35 ${T.mono}`, color: p.color || T.ink }}>{rest.join(' ')}</span>
      </span>
    );
  }
  if (k === 'symbol')
    return (
      <span title={t} style={{ ...box, display: 'inline-block', font: `${p.strong ? 600 : 500} ${size - 0.5}px/1.35 ${T.mono}`, color: p.color || T.ink, letterSpacing: '-.01em' }}>
        {t}
      </span>
    );
  return (
    <span title={t} style={{ ...box, display: 'inline-block', font: `${p.strong ? 600 : 450} ${size}px/1.4 ${T.ui}`, color: p.color || T.ink }}>
      {t}
    </span>
  );
}

/** A small pill for a severity, status or tag; the colour follows the word unless given. */
export function Badge(p: { T: Theme; text: string; c?: string; solid?: boolean }): any {
  const T = p.T;
  const c = p.c || tone(T, p.text);
  return (
    <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, height: 20, padding: '0 8px', borderRadius: 999, background: p.solid ? c : alpha(c, T.dark ? 0.16 : 0.11), color: p.solid ? '#fff' : T.dark ? shade(c, 0.2) : shade(c, -0.2), font: `650 10.5px/1 ${T.mono}`, letterSpacing: '.05em', textTransform: 'uppercase', boxShadow: T.dark ? `inset 0 0 0 1px ${alpha(c, 0.28)}` : 'none', whiteSpace: 'nowrap' }}>
      {p.text}
    </span>
  );
}

/** Three-cell battery (the glossy skin's risk meter); level 0..3, colour by level unless given. */
export function Battery(p: { T: Theme; level: number; c?: string }): any {
  const T = p.T;
  const lv = Math.max(0, Math.min(3, Math.round(p.level)));
  const c = p.c || (lv >= 3 ? T.good : lv === 2 ? T.warn : T.bad);
  return (
    <span aria-label={`${lv} of 3`} style={{ flex: 'none', display: 'inline-flex', gap: 2, padding: 2, borderRadius: 5, background: T.dark ? 'rgba(0,0,0,.35)' : T.tile, boxShadow: `inset 0 0 0 1px ${alpha(c, 0.35)}` }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ width: 8, height: 7, borderRadius: 2, background: i < lv ? `linear-gradient(180deg, ${shade(c, 0.35)}, ${c})` : 'transparent', boxShadow: i < lv && T.dark ? `0 0 6px ${alpha(c, 0.6)}` : 'none' }} />
      ))}
    </span>
  );
}

/** An animated horizontal bar (0..1). */
export function Bar(p: { T: Theme; frac: number; c?: string; h?: number; i?: number; track?: boolean }): any {
  const T = p.T;
  const c = p.c || T.accent;
  const f = Math.max(0, Math.min(1, isFinite(p.frac) ? p.frac : 0));
  const hh = p.h || 8;
  return (
    <span style={{ position: 'relative', display: 'block', flex: 1, minWidth: 24, height: hh, borderRadius: hh, background: p.track === false ? 'transparent' : T.track, overflow: 'hidden' }}>
      <span className="cw-gx" style={{ ...delay(p.i || 0), position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.max(f > 0 ? 3 : 0, f * 100)}%`, borderRadius: hh, background: `linear-gradient(90deg, ${shade(c, T.dark ? -0.15 : 0.3)}, ${c})`, boxShadow: T.dark ? `0 0 10px ${alpha(c, 0.45)}, inset 0 1px 0 rgba(255,255,255,.35)` : 'inset 0 1px 0 rgba(255,255,255,.35)' }} />
    </span>
  );
}

/** A small uppercase caption. */
export function Cap(p: { T: Theme; text: string; right?: any }): any {
  const T = p.T;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, font: `600 10.5px/1.2 ${T.mono}`, letterSpacing: '.1em', textTransform: 'uppercase', color: T.faint }}>
      <span style={{ flex: 1, minWidth: 0 }}>{p.text}</span>
      {p.right || null}
    </div>
  );
}

/** A big tabular number. */
export function Big(p: { T: Theme; v: any; size?: number; c?: string; unit?: string }): any {
  const T = p.T;
  return (
    <span style={{ font: `${T.dark ? 500 : 650} ${p.size || 30}px/1 ${T.dark ? T.cond : T.display}`, fontVariantNumeric: 'tabular-nums', letterSpacing: T.dark ? '0' : '-.02em', color: p.c || T.ink, textShadow: T.dark ? `0 0 18px ${alpha(p.c && p.c.startsWith('#') ? p.c : '#47DCCB', 0.25)}` : 'none' }}>
      {p.v}
      {p.unit ? <span style={{ fontSize: '0.5em', marginLeft: 3, color: T.mute, fontWeight: 500 }}>{p.unit}</span> : null}
    </span>
  );
}

/** The inset surface most archetypes sit on. */
export const inset = (T: Theme, extra: Record<string, any> = {}): Record<string, any> => ({ borderRadius: 14, background: T.panel, boxShadow: `inset 0 0 0 1px ${T.line}`, ...extra });
