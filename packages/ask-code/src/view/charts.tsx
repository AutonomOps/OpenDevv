/** @jsx h */
/**
 * askcode/view/charts.tsx
 *
 * Quantitative archetypes of the code-widget renderer: donut, hbar, bar, treemap, gauge, rings, progress, stackcols,
 * scatter, matrix, heatmap, funnel, stats, kpi and scorecard. Each takes the spec's `data` and a Theme and returns
 * markup; nothing here keeps state. Shapes are drawn with SVG paths whose `pathLength` is 1, so one keyframe
 * (cw-draw) can draw any arc in on mount.
 */
import { h } from '../../../runtime/src/shared/react';
import type { Theme } from './theme';
import { alpha, delay, num, shade, tone, val } from './theme';
import { Badge, Bar, Big, Label, Orb, inset } from './atoms';

const sum = (xs: number[]): number => xs.reduce((s, x) => s + (isFinite(x) ? x : 0), 0);
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number): string => {
  const p = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};
const drawStyle = (i: number, extra: Record<string, any> = {}): Record<string, any> => ({ ['--cw-len' as any]: 1, ...delay(i, 90, 80), ...extra });

/* ───────────── donut ───────────── */
export function Donut(d: any, T: Theme): any {
  const items = (d.items || []).filter((x: any) => val(x.value) > 0).slice(0, 7);
  const total = sum(items.map((x: any) => val(x.value))) || 1;
  const R = 54;
  const gap = items.length > 1 ? 0.035 : 0;
  let a = -Math.PI / 2;
  const arcs = items.map((x: any, i: number) => {
    const span = (val(x.value) / total) * Math.PI * 2;
    const seg = { d: arcPath(70, 70, R, a + gap / 2, a + Math.max(gap / 2 + 0.01, span - gap / 2)), c: T.series[i % T.series.length] };
    a += span;
    return seg;
  });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px 22px' }}>
      <div style={{ position: 'relative', width: 140, height: 140, flex: 'none' }}>
        <svg viewBox="0 0 140 140" width="140" height="140" style={{ overflow: 'visible' }}>
          <circle cx="70" cy="70" r={R} fill="none" stroke={T.track} strokeWidth="16" />
          {T.dark ? <circle cx="70" cy="70" r={R + 12} fill="none" stroke={alpha(T.accent, 0.12)} strokeWidth="1" strokeDasharray="2 4" /> : null}
          {arcs.map((s: any, i: number) => (
            <path key={i} className="cw-draw" d={s.d} pathLength={1} strokeDasharray="1 1" fill="none" stroke={s.c} strokeWidth="16" strokeLinecap="butt" style={drawStyle(i, T.dark ? { filter: `drop-shadow(0 0 5px ${alpha(s.c, 0.55)})` } : {})} />
          ))}
        </svg>
        <div style={{ position: 'absolute', inset: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', textAlign: 'center', background: T.dark ? 'radial-gradient(circle at 40% 30%, rgba(255,255,255,.08), rgba(0,0,0,.25))' : 'transparent' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
            <Big T={T} v={d.center ? d.center.value : num(total)} size={26} />
            <span style={{ font: `500 10.5px/1.1 ${T.mono}`, color: T.mute, letterSpacing: '.06em', textTransform: 'uppercase' }}>{d.center ? d.center.label : 'total'}</span>
          </div>
        </div>
      </div>
      <div style={{ flex: '1 1 150px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {items.map((x: any, i: number) => (
          <div key={i} className="cw-row cw-in" style={{ ...delay(i), display: 'flex', alignItems: 'center', gap: 9, padding: '5px 8px', borderRadius: 9 }}>
            <Orb T={T} c={T.series[i % T.series.length]} size={10} />
            <span style={{ flex: 1, minWidth: 0, display: 'flex' }}><Label T={T} text={String(x.label)} size={12.5} /></span>
            <span style={{ font: `600 12.5px/1 ${T.ui}`, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{num(val(x.value))}</span>
            <span style={{ width: 36, textAlign: 'right', font: `500 11px/1 ${T.mono}`, color: T.faint }}>{Math.round((val(x.value) / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── horizontal bars ───────────── */
export function HBar(d: any, T: Theme): any {
  const items = (d.items || []).slice(0, 8);
  const max = Math.max(1, ...items.map((x: any) => val(x.value) || 0));
  const top = T.dark ? T.gold : T.accent;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {items.map((x: any, i: number) => (
        <div key={i} className="cw-row cw-in" style={{ ...delay(i), display: 'grid', gridTemplateColumns: 'minmax(0, 42%) minmax(0, 1fr) 40px', alignItems: 'center', gap: 12, padding: '6px 8px', borderRadius: 9, background: i === 0 ? alpha(top, T.dark ? 0.08 : 0.05) : 'transparent', boxShadow: i === 0 && T.dark ? `inset 0 0 0 1px ${alpha(top, 0.3)}` : 'none' }}>
          <span style={{ display: 'flex', minWidth: 0 }}><Label T={T} text={String(x.label)} size={12.5} strong={i === 0} /></span>
          <Bar T={T} frac={(val(x.value) || 0) / max} c={i === 0 ? top : T.dark ? T.accent : shade(T.accent, 0.25)} h={i === 0 ? 10 : 8} i={i} />
          <span style={{ textAlign: 'right', font: `${i === 0 ? 650 : 550} 12.5px/1 ${T.ui}`, color: i === 0 ? (T.dark ? top : T.ink) : T.ink2, fontVariantNumeric: 'tabular-nums' }}>{num(val(x.value))}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── vertical bars ───────────── */
export function Bars(d: any, T: Theme): any {
  const labels: string[] = d.labels || [];
  const values: number[] = (d.values || []).map(val);
  const max = Math.max(1, ...values);
  const hi = values.indexOf(Math.max(...values));
  return (
    <div style={{ ...inset(T, { padding: '14px 12px 8px' }) }}>
      <div style={{ height: 150, display: 'flex', alignItems: 'flex-end', gap: 8, borderBottom: `1px solid ${T.line2}`, padding: '0 4px' }}>
        {values.map((v, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 5 }}>
            <span className="cw-fade" style={{ ...delay(i), font: `600 11px/1 ${T.ui}`, color: i === hi ? T.ink : T.mute, fontVariantNumeric: 'tabular-nums' }}>{num(v)}{d.unit || ''}</span>
            <span className="cw-gy" style={{ ...delay(i), width: '100%', maxWidth: 34, height: `${Math.max(3, (v / max) * 82)}%`, borderRadius: '7px 7px 2px 2px', background: i === hi ? `linear-gradient(180deg, ${shade(T.dark ? T.gold : T.accent, 0.25)}, ${T.dark ? T.gold : T.accent})` : `linear-gradient(180deg, ${alpha(T.accent, T.dark ? 0.55 : 0.4)}, ${alpha(T.accent, T.dark ? 0.25 : 0.18)})`, boxShadow: i === hi && T.dark ? `0 0 14px ${alpha(T.gold, 0.5)}` : 'none' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '7px 4px 0' }}>
        {labels.map((l, i) => (
          <span key={i} style={{ flex: 1, minWidth: 0, textAlign: 'center', font: `500 10.5px/1.2 ${T.mono}`, color: T.faint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l}</span>
        ))}
      </div>
    </div>
  );
}

/* ───────────── treemap ───────────── */
interface Tile { label: string; value: number; x: number; y: number; w: number; h: number; i: number }
function layout(items: { label: string; value: number; i: number }[], x: number, y: number, w: number, h: number, out: Tile[]): void {
  if (!items.length) return;
  if (items.length === 1) {
    out.push({ ...items[0], x, y, w, h });
    return;
  }
  const total = sum(items.map((t) => t.value)) || 1;
  let acc = 0;
  let k = 0;
  while (k < items.length - 1 && acc + items[k].value <= total / 2) acc += items[k++].value;
  k = Math.max(1, Math.min(items.length - 1, k || 1));
  const a = items.slice(0, k);
  const f = sum(a.map((t) => t.value)) / total;
  if (w >= h) {
    layout(a, x, y, w * f, h, out);
    layout(items.slice(k), x + w * f, y, w * (1 - f), h, out);
  } else {
    layout(a, x, y, w, h * f, out);
    layout(items.slice(k), x, y + h * f, w, h * (1 - f), out);
  }
}
export function Treemap(d: any, T: Theme): any {
  const items = (d.items || []).map((x: any, i: number) => ({ label: String(x.label), value: Math.max(0.0001, val(x.value) || 0), i })).sort((a: any, b: any) => b.value - a.value).slice(0, 12);
  const tiles: Tile[] = [];
  layout(items, 0, 0, 200, 110, tiles);
  return (
    <div style={{ position: 'relative', height: 220, borderRadius: 14, overflow: 'hidden' }}>
      {tiles.map((t, i) => {
        const c = T.series[t.i % T.series.length];
        const big = t.w * t.h > 1500;
        return (
          <div key={i} className="cw-in cw-lift" title={`${t.label}: ${num(t.value)}`} style={{ ...delay(i, 40), position: 'absolute', left: `calc(${(t.x / 200) * 100}% + 2px)`, top: `calc(${(t.y / 110) * 100}% + 2px)`, width: `calc(${(t.w / 200) * 100}% - 4px)`, height: `calc(${(t.h / 110) * 100}% - 4px)`, borderRadius: 11, padding: '8px 10px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', overflow: 'hidden', background: T.dark ? `linear-gradient(160deg, ${alpha(c, 0.34)}, ${alpha(c, 0.08)} 70%)` : `linear-gradient(160deg, ${alpha(c, 0.2)}, ${alpha(c, 0.07)})`, boxShadow: T.dark ? `inset 0 1px 0 ${alpha('#ffffff', 0.12)}, inset 0 0 0 1px ${alpha(c, 0.38)}` : `inset 0 0 0 1px ${alpha(c, 0.22)}` }}>
            <span style={{ font: `600 ${big ? 12.5 : 11}px/1.25 ${T.ui}`, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: big ? 2 : 1, WebkitBoxOrient: 'vertical' as any }}>{t.label}</span>
            {t.h > 18 ? <span style={{ font: `${T.dark ? 500 : 650} ${big ? 22 : 15}px/1 ${T.dark ? T.cond : T.display}`, color: T.dark ? shade(c, 0.3) : shade(c, -0.25), fontVariantNumeric: 'tabular-nums' }}>{num(t.value)}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── gauge ───────────── */
export function Gauge(d: any, T: Theme): any {
  const min = val(d.min) || 0;
  const max = val(d.max) || 100;
  const v = val(d.value) || 0;
  const f = Math.max(0, Math.min(1, (v - min) / (max - min || 1)));
  const c = d.display && /HIGH|MEDIUM|LOW|CRITICAL/i.test(String(d.display)) ? tone(T, String(d.display)) : f >= 0.7 ? T.good : f >= 0.4 ? T.warn : T.bad;
  const ticks = Array.from({ length: 21 }, (_, i) => i);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ position: 'relative', width: '100%', maxWidth: 280 }}>
        <svg viewBox="0 0 220 128" width="100%" style={{ display: 'block', overflow: 'visible' }}>
          <path d={arcPath(110, 112, 86, Math.PI, 2 * Math.PI)} fill="none" stroke={T.track} strokeWidth="14" strokeLinecap="round" />
          <path className="cw-draw" d={arcPath(110, 112, 86, Math.PI, Math.PI + Math.max(0.02, f) * Math.PI)} pathLength={1} strokeDasharray="1 1" fill="none" stroke={c} strokeWidth="14" strokeLinecap="round" style={drawStyle(0, T.dark ? { filter: `drop-shadow(0 0 7px ${alpha(c, 0.6)})` } : {})} />
          {ticks.map((i) => {
            const a = Math.PI + (i / 20) * Math.PI;
            const r0 = i % 5 === 0 ? 64 : 68;
            return <line key={i} x1={110 + r0 * Math.cos(a)} y1={112 + r0 * Math.sin(a)} x2={110 + 72 * Math.cos(a)} y2={112 + 72 * Math.sin(a)} stroke={i / 20 <= f ? alpha(c, 0.9) : T.line2} strokeWidth={i % 5 === 0 ? 1.6 : 1} />;
          })}
          <g className="cw-needle" style={{ transformOrigin: '110px 112px', transform: `rotate(${-90 + f * 180}deg)` }}>
            <path d="M 110 50 L 113.5 112 L 106.5 112 Z" fill={T.dark ? T.accent2 : T.ink} opacity="0.92" />
          </g>
          <circle cx="110" cy="112" r="8" fill={T.dark ? '#0B2224' : '#fff'} stroke={T.dark ? T.accent : T.ink} strokeWidth="2" />
        </svg>
      </div>
      <div style={{ marginTop: -4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <Big T={T} v={d.display ?? num(v)} size={30} c={c} />
        {d.label ? <span style={{ font: `450 12.5px/1.4 ${T.ui}`, color: T.mute, textAlign: 'center' }}>{d.label}</span> : null}
      </div>
    </div>
  );
}

/* ───────────── rings ───────────── */
export function Rings(d: any, T: Theme): any {
  const items = (d.items || []).slice(0, 4);
  const pctOf = (x: any) => {
    const m = val(x.max ?? x.target ?? x.total);
    const v = val(x.value);
    return Math.max(0, Math.min(1, m > 0 ? v / m : v / 100));
  };
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px 22px' }}>
      <svg viewBox="0 0 150 150" width="150" height="150" style={{ flex: 'none', overflow: 'visible' }}>
        {items.map((x: any, i: number) => {
          const r = 62 - i * 15;
          const c = T.series[i % T.series.length];
          return (
            <g key={i}>
              <circle cx="75" cy="75" r={r} fill="none" stroke={T.track} strokeWidth="10" />
              <path className="cw-draw" d={arcPath(75, 75, r, -Math.PI / 2, -Math.PI / 2 + Math.max(0.01, pctOf(x)) * Math.PI * 1.999)} pathLength={1} strokeDasharray="1 1" fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" style={drawStyle(i, T.dark ? { filter: `drop-shadow(0 0 5px ${alpha(c, 0.6)})` } : {})} />
            </g>
          );
        })}
      </svg>
      <div style={{ flex: '1 1 140px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((x: any, i: number) => (
          <div key={i} className="cw-in" style={{ ...delay(i), display: 'flex', alignItems: 'center', gap: 10 }}>
            <Orb T={T} c={T.series[i % T.series.length]} size={11} ring />
            <span style={{ flex: 1, minWidth: 0, font: `500 13px/1.3 ${T.ui}`, color: T.ink2 }}>{x.label}</span>
            <Big T={T} v={`${Math.round(pctOf(x) * 100)}%`} size={18} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── progress ───────────── */
export function Progress(d: any, T: Theme): any {
  const v = val(d.value) || 0;
  const tg = Math.max(1, val(d.target) || 100);
  const f = Math.max(0, Math.min(1, v / tg));
  const c = f >= 0.8 ? T.good : f >= 0.5 ? T.warn : T.bad;
  return (
    <div style={{ ...inset(T, { padding: '16px 16px 14px', display: 'flex', flexDirection: 'column', gap: 14 }) }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <Big T={T} v={`${Math.round(f * 100)}%`} size={38} c={T.dark ? c : T.ink} />
        <span style={{ font: `500 13px/1 ${T.ui}`, color: T.mute, fontVariantNumeric: 'tabular-nums' }}>{num(v)} of {num(tg)}{d.unit ? ' ' + d.unit : ''}</span>
      </div>
      <div style={{ position: 'relative', paddingBottom: 18 }}>
        <Bar T={T} frac={f} c={c} h={12} />
        {(d.milestones || []).map((m: any, i: number) => {
          const x = Math.max(0, Math.min(1, val(m.at) / tg));
          return (
            <div key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: -3, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
              <span style={{ width: 2, height: 18, borderRadius: 2, background: T.dark ? alpha('#fff', 0.5) : T.ink2, opacity: 0.6 }} />
              <span style={{ font: `600 10px/1 ${T.mono}`, color: T.mute }}>{m.label}</span>
            </div>
          );
        })}
      </div>
      {d.label ? <span style={{ font: `450 12.5px/1.45 ${T.ui}`, color: T.mute }}>{d.label}</span> : null}
    </div>
  );
}

/* ───────────── stacked columns ───────────── */
export function StackCols(d: any, T: Theme): any {
  const labels: string[] = d.labels || [];
  const series: { name: string; values: number[] }[] = d.series || [];
  const totals = labels.map((_, i) => sum(series.map((s) => val(s.values[i]) || 0)));
  const max = Math.max(1, ...totals);
  const cs = [T.dark ? T.accent : T.good, T.dark ? alpha('#ffffff', 0.18) : '#D7DEE8', T.gold, T.info];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {series.map((s, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, font: `500 12px/1 ${T.ui}`, color: T.ink2 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: cs[i % cs.length] }} />
            {s.name}
          </span>
        ))}
      </div>
      <div style={{ height: 160, display: 'flex', alignItems: 'flex-end', gap: 10, borderBottom: `1px solid ${T.line2}`, padding: '0 4px' }}>
        {labels.map((l, i) => (
          <div key={i} title={`${l}: ${series.map((s) => `${s.name} ${s.values[i]}`).join(', ')}`} className="cw-gy" style={{ ...delay(i), flex: 1, minWidth: 0, maxWidth: 46, height: `${(totals[i] / max) * 100}%`, display: 'flex', flexDirection: 'column-reverse', borderRadius: '7px 7px 2px 2px', overflow: 'hidden', boxShadow: T.dark ? `0 0 12px ${alpha(T.accent, 0.18)}` : 'none' }}>
            {series.map((s, k) => (
              <span key={k} style={{ height: `${totals[i] ? ((val(s.values[i]) || 0) / totals[i]) * 100 : 0}%`, background: cs[k % cs.length] }} />
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, padding: '0 4px' }}>
        {labels.map((l, i) => (
          <span key={i} style={{ flex: 1, minWidth: 0, maxWidth: 46, textAlign: 'center', font: `500 10px/1.2 ${T.mono}`, color: T.faint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l}</span>
        ))}
      </div>
    </div>
  );
}

/* ───────────── scatter ───────────── */
export function Scatter(d: any, T: Theme): any {
  const pts = (d.points || []).slice(0, 40);
  const xs = pts.map((p: any) => val(p.x) || 0);
  const ys = pts.map((p: any) => val(p.y) || 0);
  const mx = Math.max(1, ...xs);
  const my = Math.max(1, ...ys);
  const W = 320;
  const H = 180;
  const P = { l: 30, r: 12, t: 12, b: 26 };
  const X = (v: number) => P.l + (v / mx) * (W - P.l - P.r);
  const Y = (v: number) => H - P.b - (v / my) * (H - P.t - P.b);
  const labelled = new Set(pts.map((p: any, i: number) => ({ i, s: (val(p.x) / mx) * 0.6 + (val(p.y) / my) * 0.4 })).sort((a: any, b: any) => b.s - a.s).slice(0, 4).map((x: any) => x.i));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1={P.l} x2={W - P.r} y1={Y(my * g)} y2={Y(my * g)} stroke={T.line} strokeDasharray="3 4" />
      ))}
      <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} stroke={T.line2} />
      <line x1={P.l} x2={P.l} y1={P.t} y2={H - P.b} stroke={T.line2} />
      <text x={W - P.r} y={H - 6} textAnchor="end" fill={T.faint} style={{ font: `600 9.5px ${T.mono}`, letterSpacing: '.08em', textTransform: 'uppercase' }}>{d.xLabel || 'x'} →</text>
      <text x={6} y={P.t + 4} fill={T.faint} style={{ font: `600 9.5px ${T.mono}`, letterSpacing: '.08em', textTransform: 'uppercase' }} transform={`rotate(-90 6 ${P.t + 4})`} textAnchor="end">{d.yLabel || 'y'} →</text>
      {pts.map((p: any, i: number) => {
        const c = p.highlight ? (T.dark ? T.gold : T.accent) : T.dark ? T.accent : shade(T.accent, 0.2);
        const r = p.highlight ? 7 : 5;
        return (
          <g key={i} className="cw-hot cw-fade" style={delay(i, 30)}>
            <title>{`${p.label || ''} · ${d.xLabel || 'x'} ${p.x} · ${d.yLabel || 'y'} ${p.y}`}</title>
            {T.dark ? <circle cx={X(xs[i])} cy={Y(ys[i])} r={r + 5} fill={alpha(c, 0.14)} /> : null}
            <circle className="cw-dot" cx={X(xs[i])} cy={Y(ys[i])} r={r} fill={T.dark ? c : alpha(c, 0.85)} stroke={T.dark ? shade(c, 0.4) : '#fff'} strokeWidth="1.5" />
            {labelled.has(i) ? <text x={X(xs[i]) + r + 4} y={Y(ys[i]) + 3.5} fill={T.ink2} style={{ font: `500 10px ${T.mono}` }}>{p.label}</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

/* ───────────── 2×2 matrix ───────────── */
export function Matrix(d: any, T: Theme): any {
  const q: string[] = d.quadrants || ['', '', '', ''];
  const items = (d.items || []).slice(0, 14);
  const corner = (i: number): Record<string, any> => ({ position: 'absolute', [i < 2 ? 'top' : 'bottom']: 8, [i % 2 ? 'right' : 'left']: 10, font: `650 10px/1 ${T.mono}`, letterSpacing: '.1em', textTransform: 'uppercase', color: T.faint });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ position: 'relative', height: 210, borderRadius: 14, overflow: 'hidden', background: T.panel, boxShadow: `inset 0 0 0 1px ${T.line}` }}>
        <span style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: T.line2 }} />
        <span style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: T.line2 }} />
        <span style={{ position: 'absolute', left: '50%', top: 0, width: '50%', height: '50%', background: alpha(T.dark ? T.gold : T.accent, T.dark ? 0.07 : 0.05) }} />
        {q.slice(0, 4).map((s, i) => (
          <span key={i} style={corner(i)}>{s}</span>
        ))}
        {items.map((it: any, i: number) => {
          const x = Math.max(0.04, Math.min(0.96, val(it.x) || 0));
          const y = Math.max(0.06, Math.min(0.94, val(it.y) || 0));
          const hot = x > 0.5 && y > 0.5;
          const c = hot ? (T.dark ? T.gold : T.accent) : T.dark ? T.accent : T.info;
          return (
            <div key={i} className="cw-in" title={`${it.label}`} style={{ ...delay(i, 35), position: 'absolute', left: `${x * 100}%`, top: `${(1 - y) * 100}%`, transform: 'translate(-50%, -50%)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Orb T={T} c={c} size={hot ? 12 : 9} ring={hot} />
              <span style={{ font: `500 10.5px/1 ${T.mono}`, color: T.ink2, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', textShadow: T.dark ? '0 1px 3px rgba(0,0,0,.6)' : '0 1px 0 #fff' }}>{it.label}</span>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', font: `600 10px/1 ${T.mono}`, color: T.faint, letterSpacing: '.08em', textTransform: 'uppercase' }}>
        <span>↑ {d.y}</span>
        <span>{d.x} →</span>
      </div>
    </div>
  );
}

/* ───────────── heatmap ───────────── */
export function Heatmap(d: any, T: Theme): any {
  const rows: string[] = d.rows || [];
  const cols: string[] = d.cols || [];
  const vals: number[][] = (d.values || []).map((r: any[]) => (r || []).map(val));
  const max = Math.max(1e-9, ...vals.flat().filter((x) => isFinite(x)));
  const scale = max <= 1 ? 1 : max;
  const c = T.dark ? T.accent : T.good;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `minmax(70px, 1.2fr) repeat(${cols.length}, minmax(0, 1fr))`, gap: 4, alignItems: 'center' }}>
        <span />
        {cols.map((cl, i) => (
          <span key={i} style={{ textAlign: 'center', font: `600 10px/1.1 ${T.mono}`, color: T.faint, letterSpacing: '.04em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cl}</span>
        ))}
        {rows.map((r, ri) => [
          <span key={'r' + ri} style={{ font: `500 12px/1.2 ${T.ui}`, color: T.ink2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r}</span>,
          ...cols.map((_, ci) => {
            const v = vals[ri] && isFinite(vals[ri][ci]) ? vals[ri][ci] / scale : 0;
            return (
              <span key={ri + ':' + ci} className="cw-fade" title={`${r} · ${cols[ci]}: ${Math.round(v * 100)}%`} style={{ ...delay(ri * cols.length + ci, 18), height: 30, borderRadius: 7, display: 'grid', placeItems: 'center', background: v > 0 ? alpha(c, 0.1 + v * 0.75) : T.track, boxShadow: T.dark && v > 0.6 ? `0 0 12px ${alpha(c, 0.35)}` : 'none', font: `600 10.5px/1 ${T.mono}`, color: v > 0.55 ? (T.dark ? '#062022' : '#fff') : T.mute }}>
                {Math.round(v * 100)}
              </span>
            );
          }),
        ])}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, font: `500 10.5px/1 ${T.mono}`, color: T.faint }}>
        <span>{(d.legend || [])[0] || 'low'}</span>
        <span style={{ flex: 1, maxWidth: 160, height: 6, borderRadius: 6, background: `linear-gradient(90deg, ${alpha(c, 0.1)}, ${c})` }} />
        <span>{(d.legend || [])[1] || 'high'}</span>
      </div>
    </div>
  );
}

/* ───────────── funnel ───────────── */
export function Funnel(d: any, T: Theme): any {
  const items = (d.items || []).slice(0, 6);
  const max = Math.max(1, ...items.map((x: any) => val(x.value) || 0));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      {items.map((x: any, i: number) => {
        const f = (val(x.value) || 0) / max;
        const c = T.series[i % T.series.length];
        const prev = i ? val(items[i - 1].value) : 0;
        return (
          <div key={i} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            {i ? <span style={{ font: `500 10px/1 ${T.mono}`, color: T.faint }}>↓ {prev ? Math.round(((val(x.value) || 0) / prev) * 100) : 0}%</span> : null}
            <div className="cw-in" style={{ ...delay(i, 70), width: `${Math.max(28, f * 100)}%`, minHeight: 34, borderRadius: 10, padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: T.dark ? `linear-gradient(90deg, ${alpha(c, 0.12)}, ${alpha(c, 0.34)}, ${alpha(c, 0.12)})` : `linear-gradient(90deg, ${alpha(c, 0.1)}, ${alpha(c, 0.22)}, ${alpha(c, 0.1)})`, boxShadow: `inset 0 0 0 1px ${alpha(c, T.dark ? 0.4 : 0.25)}` }}>
              <span style={{ font: `550 12.5px/1.2 ${T.ui}`, color: T.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.label}</span>
              <span style={{ font: `650 14px/1 ${T.dark ? T.cond : T.display}`, color: T.dark ? shade(c, 0.3) : shade(c, -0.25), fontVariantNumeric: 'tabular-nums' }}>{num(val(x.value))}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── stat tiles ───────────── */
export function Stats(d: any, T: Theme): any {
  const items = (d.items || []).slice(0, 6);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))', gap: 8 }}>
      {items.map((x: any, i: number) => {
        const numeric = isFinite(val(x.value)) && /^[+\-]?[\d.,]+[%k]?$/i.test(String(x.value).trim());
        const c = numeric ? T.series[i % T.series.length] : tone(T, String(x.value));
        return (
          <div key={i} className="cw-in cw-lift" style={{ ...delay(i, 60), position: 'relative', overflow: 'hidden', padding: '14px 14px 12px', borderRadius: 14, background: T.dark ? `linear-gradient(160deg, ${alpha(c, 0.14)}, rgba(255,255,255,.02) 65%)` : T.panel, boxShadow: T.dark ? `inset 0 1px 0 rgba(255,255,255,.08), inset 0 0 0 1px ${alpha(c, 0.25)}` : `inset 0 0 0 1px ${T.line}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ position: 'absolute', left: 14, right: 14, top: 0, height: 2, borderRadius: 2, background: `linear-gradient(90deg, ${c}, transparent)`, opacity: 0.9 }} />
            <span style={{ font: `600 10.5px/1.25 ${T.mono}`, color: T.mute, letterSpacing: '.06em', textTransform: 'uppercase' }}>{x.label}</span>
            {numeric ? <Big T={T} v={x.value} size={28} c={T.dark ? shade(c, 0.25) : T.ink} /> : <span><Badge T={T} text={String(x.value)} c={c} /></span>}
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── KPI ───────────── */
export function Kpi(d: any, T: Theme): any {
  const c = T.dark ? T.accent : T.accent;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', ...inset(T, { padding: '22px 20px', display: 'flex', flexDirection: 'column', gap: 12 }) }}>
      <span aria-hidden="true" style={{ position: 'absolute', right: -40, top: -40, width: 180, height: 180, borderRadius: '50%', background: `repeating-radial-gradient(circle, ${alpha(c, 0.14)} 0 1px, transparent 1px 16px)` }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', position: 'relative' }}>
        <Big T={T} v={d.value} size={54} c={T.dark ? T.accent2 : T.ink} />
        {d.delta ? <Badge T={T} text={String(d.delta)} c={tone(T, String(d.delta))} /> : null}
      </div>
      {d.label ? <span style={{ position: 'relative', font: `450 13px/1.5 ${T.ui}`, color: T.mute, maxWidth: 360 }}>{d.label}</span> : null}
    </div>
  );
}

/* ───────────── scorecard ───────────── */
export function Scorecard(d: any, T: Theme): any {
  const max = Math.max(1, Math.min(10, val(d.max) || 10));
  const items = (d.items || []).slice(0, 7);
  const avg = items.length ? sum(items.map((x: any) => val(x.score) || 0)) / items.length : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <Big T={T} v={(Math.round(avg * 10) / 10).toString()} size={32} c={avg / max >= 0.7 ? T.good : avg / max >= 0.4 ? T.warn : T.bad} />
        <span style={{ font: `500 12px/1 ${T.mono}`, color: T.faint }}>/ {max} average</span>
      </div>
      {items.map((x: any, i: number) => {
        const s = Math.max(0, Math.min(max, val(x.score) || 0));
        const c = s / max >= 0.7 ? T.good : s / max >= 0.4 ? T.warn : T.bad;
        return (
          <div key={i} className="cw-in" style={{ ...delay(i), display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto 28px', alignItems: 'center', gap: 10 }}>
            <span style={{ font: `500 12.5px/1.3 ${T.ui}`, color: T.ink2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.label}</span>
            <span style={{ display: 'flex', gap: 3 }}>
              {Array.from({ length: max }, (_, k) => (
                <span key={k} style={{ width: 9, height: 14, borderRadius: 3, background: k < Math.round(s) ? `linear-gradient(180deg, ${shade(c, 0.3)}, ${c})` : T.track, boxShadow: k < Math.round(s) && T.dark ? `0 0 6px ${alpha(c, 0.5)}` : 'none' }} />
              ))}
            </span>
            <span style={{ textAlign: 'right', font: `650 12.5px/1 ${T.ui}`, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{num(s)}</span>
          </div>
        );
      })}
    </div>
  );
}
