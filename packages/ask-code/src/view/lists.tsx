/** @jsx h */
/**
 * askcode/view/lists.tsx
 *
 * Structural archetypes of the code-widget renderer: tree, mindmap, flow, steps, timeline, pyramid, ranking, table,
 * compare, checklist, callout, board, versus, definition, code and flashcards. Locations (`file:line`) become chips
 * that light the node on the graph when the host passes `onCite`.
 */
import { h, react } from '../../../runtime/src/shared/react';
import type { Theme } from './theme';
import { alpha, delay, kindColor, labelKind, num, shade, tone, val } from './theme';
import { Badge, Bar, Big, Label, Orb, inset } from './atoms';

export interface Extra {
  onCite?: (file: string, line: number) => void;
}

const LOC = /^([\w@.\-/]+\.[A-Za-z0-9]{1,6}):(\d+)/;

/** A location chip; clickable when the host can show it on the graph. */
export function Loc(p: { T: Theme; text: string; x?: Extra; size?: number }): any {
  const m = LOC.exec(String(p.text || ''));
  const inner = <Label T={p.T} text={p.text} size={p.size || 12} />;
  if (!m || !p.x || !p.x.onCite) return inner;
  return (
    <button type="button" className="cw-btn" onClick={() => p.x!.onCite!(m[1], Number(m[2]))} title="Show on the graph" style={{ border: 0, padding: '2px 6px', margin: '-2px -6px', borderRadius: 6, background: 'transparent', cursor: 'pointer', display: 'inline-flex', minWidth: 0, maxWidth: '100%' }}>
      {inner}
    </button>
  );
}

/* ───────────── tree (horizontal) ───────────── */
export function Tree(d: any, T: Theme): any {
  const root = d.root || { label: '' };
  const kids = (d.children || []).slice(0, 6);
  const line = T.dark ? alpha(T.accent, 0.45) : T.line2;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, max-content) 22px minmax(0, 1fr)', alignItems: 'center' }}>
      <div className="cw-in" style={{ padding: '12px 14px', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 180, background: T.dark ? `radial-gradient(120% 140% at 20% 0%, ${alpha(T.gold, 0.22)}, rgba(255,255,255,.03))` : `linear-gradient(160deg, ${T.accent}, ${shade(T.accent, -0.25)})`, boxShadow: T.dark ? `inset 0 0 0 1px ${alpha(T.gold, 0.45)}, 0 0 24px ${alpha(T.gold, 0.15)}` : `0 12px 24px -14px ${alpha(T.accent, 0.8)}` }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {T.dark ? <Orb T={T} c={T.gold} size={14} ring /> : null}
          <Label T={T} text={String(root.label)} strong size={13.5} color={T.dark ? T.ink : '#fff'} />
        </span>
        {root.sub ? <span style={{ font: `500 11px/1.3 ${T.mono}`, color: T.dark ? T.mute : 'rgba(255,255,255,.78)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{root.sub}</span> : null}
      </div>
      <span style={{ height: 2, background: line }} />
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {kids.map((k: any, i: number) => {
          const label = typeof k === 'string' ? k : k.label;
          const sub: any[] = typeof k === 'string' ? [] : (k.children || []).slice(0, 4);
          const c = T.series[(i + 1) % T.series.length];
          return (
            <div key={i} style={{ position: 'relative', paddingLeft: 20, paddingBottom: i < kids.length - 1 ? 8 : 0 }}>
              <span style={{ position: 'absolute', left: 0, top: i === 0 ? '50%' : 0, bottom: i === kids.length - 1 ? '50%' : 0, width: 2, background: kids.length > 1 ? line : 'transparent' }} />
              <span style={{ position: 'absolute', left: 0, top: i < kids.length - 1 ? 'calc(50% - 5px)' : '50%', width: 18, height: 2, background: line }} />
              <div className="cw-in cw-lift" style={{ ...delay(i, 60), padding: '9px 12px', borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 7, background: T.dark ? 'rgba(255,255,255,.045)' : '#fff', boxShadow: T.dark ? `inset 0 0 0 1px ${T.line}, inset 3px 0 0 ${alpha(c, 0.8)}` : `inset 0 0 0 1px ${T.line}, inset 3px 0 0 ${c}, 0 6px 14px -12px rgba(20,40,80,.4)` }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <Orb T={T} c={c} size={9} />
                  <Label T={T} text={String(label)} strong size={12.5} />
                </span>
                {sub.length ? (
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {sub.map((s: any, j: number) => (
                      <span key={j} style={{ maxWidth: '100%', padding: '3px 7px', borderRadius: 7, background: T.dark ? 'rgba(255,255,255,.05)' : T.tile, display: 'inline-flex', minWidth: 0 }}>
                        <Label T={T} text={String(typeof s === 'string' ? s : s.label)} size={11} color={T.ink2} />
                      </span>
                    ))}
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── mind map ───────────── */
export function Mindmap(d: any, T: Theme): any {
  const br = (d.branches || []).slice(0, 6);
  const right = br.slice(0, Math.ceil(br.length / 2));
  const left = br.slice(Math.ceil(br.length / 2));
  const col = (side: any[], isLeft: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      {side.map((b: any, i: number) => {
        const c = T.series[(i * 2 + (isLeft ? 1 : 0)) % T.series.length];
        return (
          <div key={i} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: isLeft ? 'flex-end' : 'flex-start', padding: '5px 0' }}>
            <div className="cw-in" style={{ ...delay(i, 70), maxWidth: '100%', padding: '8px 10px', borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 5, alignItems: isLeft ? 'flex-end' : 'flex-start', background: T.dark ? alpha(c, 0.1) : alpha(c, 0.07), boxShadow: `inset 0 0 0 1px ${alpha(c, T.dark ? 0.35 : 0.22)}` }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%', flexDirection: isLeft ? 'row-reverse' : 'row' }}>
                <Orb T={T} c={c} size={9} />
                <Label T={T} text={String(b.label)} strong size={12} />
              </span>
              {(b.items || []).slice(0, 3).map((t: string, j: number) => (
                <span key={j} style={{ maxWidth: '100%', display: 'flex' }}>
                  <Label T={T} text={String(t)} size={10.5} color={T.mute} />
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
  const ys = (n: number) => Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 100);
  return (
    <div style={{ position: 'relative', minHeight: Math.max(right.length, left.length, 2) * 74 }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        {ys(right.length).map((y, i) => (
          <path key={'r' + i} d={`M 50 50 C 58 50, 56 ${y}, 64.3 ${y}`} fill="none" stroke={T.dark ? alpha(T.gold, 0.55) : T.line2} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        ))}
        {ys(left.length).map((y, i) => (
          <path key={'l' + i} d={`M 50 50 C 42 50, 44 ${y}, 35.7 ${y}`} fill="none" stroke={T.dark ? alpha(T.accent, 0.55) : T.line2} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, .8fr) minmax(0, 1fr)', alignItems: 'stretch', minHeight: 'inherit' }}>
        {col(left, true)}
        <div style={{ display: 'grid', placeItems: 'center', padding: 6 }}>
          <div className="cw-in" style={{ padding: '12px 12px', borderRadius: 999, textAlign: 'center', maxWidth: '100%', background: T.dark ? `radial-gradient(circle at 35% 25%, ${alpha('#ffffff', 0.25)}, ${alpha(T.gold, 0.35)} 45%, ${alpha(T.gold, 0.12)})` : `linear-gradient(160deg, ${T.accent}, ${shade(T.accent, -0.25)})`, boxShadow: T.dark ? `0 0 28px ${alpha(T.gold, 0.35)}, inset 0 0 0 1px ${alpha(T.gold, 0.6)}` : `0 12px 26px -14px ${alpha(T.accent, 0.9)}`, font: `650 12.5px/1.2 ${T.ui}`, color: T.dark ? T.ink : '#fff', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.center}</div>
        </div>
        {col(right, false)}
      </div>
    </div>
  );
}

/* ───────────── flow (vertical rail) ───────────── */
export function Flow(d: any, T: Theme): any {
  const nodes = (d.nodes || []).slice(0, 9);
  const head = T.dark ? T.gold : T.accent;
  return (
    <div style={{ position: 'relative', paddingLeft: 34 }}>
      <span style={{ position: 'absolute', left: 14, top: 16, bottom: 16, width: 2, borderRadius: 2, background: T.dark ? `linear-gradient(180deg, ${T.gold}, ${T.accent} 60%, ${alpha(T.accent, 0.3)})` : `linear-gradient(180deg, ${head}, ${alpha(head, 0.25)})`, boxShadow: T.dark ? `0 0 10px ${alpha(T.gold, 0.45)}` : 'none' }} />
      <span className="cw-travel" style={{ position: 'absolute', left: 10, width: 10, height: 26, borderRadius: 10, background: `radial-gradient(closest-side, ${T.dark ? '#FFF6D8' : '#fff'}, ${alpha(head, 0.8)} 55%, transparent)`, filter: T.dark ? `drop-shadow(0 0 8px ${T.gold})` : 'none' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {nodes.map((n: any, i: number) => {
          const first = i === 0;
          const last = i === nodes.length - 1 && nodes.length > 1;
          const c = first ? head : last ? (T.dark ? '#F07AA8' : T.good) : T.dark ? T.accent : shade(T.accent, 0.15);
          return (
            <div key={i} className="cw-in" style={{ ...delay(i, 70), position: 'relative' }}>
              <span style={{ position: 'absolute', left: -27, top: '50%', transform: 'translateY(-50%)' }}>
                <Orb T={T} c={c} size={first || last ? 16 : 12} ring={first || last} />
              </span>
              <div className="cw-row" style={{ padding: '8px 12px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 10, background: first ? alpha(c, T.dark ? 0.12 : 0.07) : T.dark ? 'rgba(255,255,255,.035)' : T.panel, boxShadow: `inset 0 0 0 1px ${first ? alpha(c, 0.4) : T.line}` }}>
                <span style={{ font: `600 10px/1 ${T.mono}`, color: T.faint, width: 16 }}>{String(i + 1).padStart(2, '0')}</span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex' }}>
                  <Label T={T} text={String(n.label)} strong={first || last} size={13} />
                </span>
                {n.note ? <span style={{ flex: '0 1 auto', minWidth: 0, maxWidth: '48%', display: 'flex', justifyContent: 'flex-end' }}><Label T={T} text={String(n.note)} size={11} color={T.mute} /></span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── numbered steps ───────────── */
export function Steps(d: any, T: Theme, x?: Extra): any {
  const items = (d.items || []).slice(0, 8);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((it: any, i: number) => (
        <div key={i} className="cw-in cw-row" style={{ ...delay(i, 60), display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 12, background: T.dark ? 'rgba(255,255,255,.03)' : 'transparent' }}>
          <span style={{ width: 34, height: 34, borderRadius: 11, display: 'grid', placeItems: 'center', font: `${T.dark ? 500 : 700} 15px/1 ${T.dark ? T.cond : T.display}`, color: i === 0 ? (T.dark ? '#0A1F21' : '#fff') : T.ink, background: i === 0 ? (T.dark ? `linear-gradient(160deg, ${shade(T.gold, 0.3)}, ${T.gold})` : T.accent) : T.dark ? 'rgba(255,255,255,.06)' : T.tile, boxShadow: i === 0 && T.dark ? `0 0 16px ${alpha(T.gold, 0.4)}` : 'none' }}>{i + 1}</span>
          <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Label T={T} text={String(it.title)} strong size={13} />
            {it.text ? <span style={{ display: 'flex', minWidth: 0 }}><Loc T={T} text={String(it.text)} x={x} size={11.5} /></span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── timeline ───────────── */
export function Timeline(d: any, T: Theme, x?: Extra): any {
  const items = (d.items || []).slice(0, 8);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(54px, max-content) 18px minmax(0, 1fr)', columnGap: 10 }}>
      {items.map((it: any, i: number) => [
        <span key={'w' + i} className="cw-in" style={{ ...delay(i), alignSelf: 'start', marginTop: 2, justifySelf: 'end', padding: '3px 8px', borderRadius: 7, font: `600 10.5px/1.2 ${T.mono}`, letterSpacing: '.04em', color: i === 0 ? (T.dark ? T.gold : T.accent) : T.mute, background: i === 0 ? alpha(T.dark ? T.gold : T.accent, 0.12) : T.dark ? 'rgba(255,255,255,.05)' : T.tile, whiteSpace: 'nowrap' }}>{it.when}</span>,
        <span key={'d' + i} style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
          <span style={{ position: 'absolute', top: 0, bottom: 0, width: 2, background: i === items.length - 1 ? `linear-gradient(180deg, ${T.line2}, transparent)` : T.line2 }} />
          <span style={{ position: 'relative', marginTop: 5 }}><Orb T={T} c={i === 0 ? (T.dark ? T.gold : T.accent) : T.dark ? T.accent : T.info} size={11} ring={i === 0} /></span>
        </span>,
        <div key={'t' + i} className="cw-in" style={{ ...delay(i), paddingBottom: 14, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <Label T={T} text={String(it.title)} strong size={13} wrap />
          {it.text ? <span style={{ display: 'flex', minWidth: 0, font: `450 12px/1.45 ${T.ui}`, color: T.mute }}>{LOC.test(String(it.text)) ? <Loc T={T} text={String(it.text)} x={x} size={11.5} /> : String(it.text)}</span> : null}
        </div>,
      ])}
    </div>
  );
}

/* ───────────── pyramid ───────────── */
export function Pyramid(d: any, T: Theme): any {
  const lv = (d.levels || []).slice(0, 6);
  const n = Math.max(1, lv.length);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
      {lv.map((l: any, i: number) => {
        const w = 46 + (n > 1 ? (i / (n - 1)) * 54 : 54);
        const c = T.series[i % T.series.length];
        return (
          <div key={i} className="cw-in" style={{ ...delay(i, 80), width: `${w}%`, minHeight: 46, padding: '7px 16px', clipPath: 'polygon(5% 0, 95% 0, 100% 100%, 0 100%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: 2, background: T.dark ? `linear-gradient(180deg, ${alpha(c, 0.4)}, ${alpha(c, 0.14)})` : `linear-gradient(180deg, ${alpha(c, 0.24)}, ${alpha(c, 0.1)})` }}>
            <span style={{ font: `650 12.5px/1.2 ${T.ui}`, color: T.ink }}>{l.label}</span>
            {l.text ? <span style={{ font: `450 11px/1.3 ${T.ui}`, color: T.dark ? T.ink2 : T.mute, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{l.text}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── ranking ───────────── */
const MEDALS = ['#E9C27B', '#C9D3DC', '#D99A6C'];
export function Ranking(d: any, T: Theme): any {
  const items = (d.items || []).slice(0, 8);
  const max = Math.max(1e-9, ...items.map((x: any) => val(x.score) || 0));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {items.map((it: any, i: number) => (
        <div key={i} className="cw-in cw-row" style={{ ...delay(i), display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) minmax(60px, 28%) 40px', alignItems: 'center', gap: 10, padding: '7px 8px', borderRadius: 10 }}>
          <span style={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', font: `700 11.5px/1 ${T.ui}`, color: i < 3 ? '#2A1E05' : T.mute, background: i < 3 ? `radial-gradient(circle at 35% 30%, #FFFFFF, ${MEDALS[i]} 45%, ${shade(MEDALS[i], -0.35)})` : T.dark ? 'rgba(255,255,255,.06)' : T.tile, boxShadow: i < 3 && T.dark ? `0 0 12px ${alpha(MEDALS[i], 0.45)}` : 'none' }}>{i + 1}</span>
          <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Label T={T} text={String(it.label)} strong={i === 0} size={13} />
            {it.note ? <span style={{ display: 'flex', minWidth: 0 }}><Label T={T} text={String(it.note)} size={11} color={T.mute} /></span> : null}
          </span>
          <Bar T={T} frac={(val(it.score) || 0) / max} c={i === 0 ? (T.dark ? T.gold : T.accent) : T.dark ? T.accent : shade(T.accent, 0.3)} h={6} i={i} />
          <span style={{ textAlign: 'right', font: `650 12.5px/1 ${T.ui}`, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{num(val(it.score))}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── table ───────────── */
function cell(T: Theme, v: any, i: number, x?: Extra): any {
  const s = String(v ?? '');
  if (!s || s === '—') return <span style={{ color: T.faint }}>—</span>;
  if (/^(critical|high|major|medium|minor|low|nit|blocker|pass|fail|ok|yes|no)$/i.test(s)) return <Badge T={T} text={s} />;
  if (LOC.test(s)) return <Loc T={T} text={s} x={x} size={12} />;
  const k = labelKind(s);
  if (k === 'file' || k === 'route' || k === 'path' || (k === 'symbol' && i === 0)) return <Label T={T} text={s} size={12.5} strong={i === 0} />;
  return <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', font: `${i === 0 ? 600 : 450} 12.5px/1.35 ${T.ui}`, color: i === 0 ? T.ink : T.ink2 }} title={s}>{s}</span>;
}
export function Table(d: any, T: Theme, x?: Extra): any {
  const cols: string[] = d.columns || [];
  const rows: any[][] = (d.rows || []).slice(0, 12);
  const numeric = cols.map((_, ci) => rows.length > 0 && rows.every((r) => /^[+\-]?[\d.,]+\s*(%|k|ms|s)?$/.test(String(r[ci] ?? '').trim())));
  return (
    <div className="cw-scroll" style={{ overflowX: 'auto', borderRadius: 12, boxShadow: `inset 0 0 0 1px ${T.line}`, ['--cw-line2' as any]: T.line2 }}>
      <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'auto' }}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} style={{ position: 'sticky', top: 0, padding: '9px 12px', textAlign: numeric[i] ? 'right' : 'left', font: `650 10px/1.2 ${T.mono}`, letterSpacing: '.09em', textTransform: 'uppercase', color: T.faint, background: T.dark ? 'rgba(255,255,255,.04)' : T.panel, borderBottom: `1px solid ${T.line}`, whiteSpace: 'nowrap' }}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="cw-row cw-fade" style={delay(ri, 35)}>
              {cols.map((_, ci) => (
                <td key={ci} style={{ padding: '8px 12px', maxWidth: ci === 0 ? 220 : 180, textAlign: numeric[ci] ? 'right' : 'left', borderBottom: ri < rows.length - 1 ? `1px solid ${T.line}` : 0, fontVariantNumeric: 'tabular-nums', font: numeric[ci] ? `600 12.5px/1.3 ${T.ui}` : undefined, color: numeric[ci] ? T.ink : undefined }}>
                  {numeric[ci] ? String(r[ci]) : cell(T, r[ci], ci, x)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────── compare ───────────── */
export function Compare(d: any, T: Theme): any {
  const cols: string[] = (d.columns || []).slice(1);
  const rows: any[][] = d.rows || [];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `minmax(72px, .8fr) repeat(${cols.length}, minmax(0, 1fr))`, gap: 6 }}>
      <span />
      {cols.map((c, i) => (
        <div key={i} className="cw-in" style={{ ...delay(i, 70), padding: '10px 8px', borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, textAlign: 'center', background: T.dark ? alpha(T.series[i % T.series.length], 0.1) : alpha(T.series[i % T.series.length], 0.07), boxShadow: `inset 0 0 0 1px ${alpha(T.series[i % T.series.length], T.dark ? 0.35 : 0.2)}` }}>
          <Orb T={T} c={T.series[i % T.series.length]} size={16} ring />
          <span style={{ font: `600 11.5px/1.25 ${T.ui}`, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{c}</span>
        </div>
      ))}
      {rows.map((r, ri) => {
        const nums = r.slice(1).map(val);
        const best = Math.max(...nums.filter((v) => isFinite(v)));
        return [
          <span key={'l' + ri} style={{ alignSelf: 'center', font: `600 10.5px/1.2 ${T.mono}`, letterSpacing: '.06em', textTransform: 'uppercase', color: T.mute }}>{r[0]}</span>,
          ...r.slice(1).map((v, ci) => {
            const top = isFinite(nums[ci]) && nums[ci] === best && nums.filter((x) => x === best).length === 1;
            return (
              <span key={ri + ':' + ci} style={{ padding: '8px 6px', borderRadius: 9, textAlign: 'center', font: `${top ? 700 : 500} 14px/1 ${T.dark ? T.cond : T.display}`, fontVariantNumeric: 'tabular-nums', color: top ? (T.dark ? T.gold : T.accent) : T.ink2, background: T.dark ? 'rgba(255,255,255,.03)' : T.panel }}>{String(v)}</span>
            );
          }),
        ];
      })}
    </div>
  );
}

/* ───────────── checklist ───────────── */
export function Checklist(d: any, T: Theme, x?: Extra): any {
  const items = (d.items || []).slice(0, 10);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {items.map((it: any, i: number) => {
        const st = it.done === true || it.ok === true || it.checked === true ? 'done' : it.done === false || it.ok === false || /fail/i.test(String(it.state || '')) ? 'fail' : 'todo';
        const c = st === 'done' ? T.good : st === 'fail' ? T.bad : T.dark ? T.accent : T.info;
        const text = String(it.text ?? it.label ?? '');
        return (
          <div key={i} className="cw-in cw-row" style={{ ...delay(i), display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 10, background: T.dark ? 'rgba(255,255,255,.03)' : 'transparent' }}>
            <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 7, display: 'grid', placeItems: 'center', background: st === 'todo' ? 'transparent' : alpha(c, T.dark ? 0.2 : 0.12), boxShadow: `inset 0 0 0 1.5px ${alpha(c, st === 'todo' ? 0.55 : 0.4)}` }}>
              {st === 'done' ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
              ) : st === 'fail' ? (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="3.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              ) : (
                <span style={{ width: 6, height: 6, borderRadius: 2, background: alpha(c, 0.7) }} />
              )}
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex' }}>{LOC.test(text) ? <Loc T={T} text={text} x={x} size={12.5} /> : <Label T={T} text={text} size={12.5} />}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── callouts ───────────── */
const kindTone = (T: Theme, k: string): string => {
  const s = String(k || '').toUpperCase();
  if (/FIXME|HACK|XXX|FIX FIRST|CRITICAL|RISK|BREAK/.test(s)) return T.bad;
  if (/TODO|PERF|WARN|CHECK|STALE/.test(s)) return T.warn;
  if (/ADR|RFC|DECISION/.test(s)) return T.gold;
  if (/WHY|RATIONALE/.test(s)) return T.dark ? '#A68BFA' : '#7457F0';
  if (/SAFETY|OK|PASS|DONE/.test(s)) return T.good;
  if (/NONE|NO |LIMIT/.test(s)) return T.mute;
  return T.dark ? T.accent : T.info;
};
export function Callout(d: any, T: Theme, x?: Extra): any {
  const items = (d.items || []).slice(0, 6);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {items.map((it: any, i: number) => {
        const c = kindTone(T, it.k);
        const raw = String(it.t ?? it.text ?? '');
        const m = /\(([\w@.\-/]+\.[A-Za-z0-9]{1,6}:\d+)\)\s*$/.exec(raw);
        const body = m ? raw.slice(0, m.index).trim() : raw;
        return (
          <div key={i} className="cw-in" style={{ ...delay(i, 70), position: 'relative', overflow: 'hidden', padding: '11px 14px 12px 30px', borderRadius: 14, background: T.dark ? `linear-gradient(100deg, ${alpha(c, 0.16)}, rgba(255,255,255,.03) 55%)` : `linear-gradient(100deg, ${alpha(c, 0.08)}, ${T.panel} 60%)`, boxShadow: `inset 0 0 0 1px ${alpha(c, T.dark ? 0.25 : 0.16)}` }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 11, top: 10, bottom: 10, width: 7, borderTop: `2px solid ${c}`, borderLeft: `2px solid ${c}`, borderBottom: `2px solid ${c}`, borderRadius: '3px 0 0 3px', boxShadow: T.dark ? `-2px 0 8px ${alpha(c, 0.4)}` : 'none' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span style={{ flex: 1, minWidth: 0, font: `650 13px/1.3 ${T.ui}`, color: T.ink }}>{it.k}</span>
              {m ? <span style={{ flex: '0 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 4 }}><Loc T={T} text={m[1]} x={x} size={11} /><span style={{ color: c, font: `600 12px/1 ${T.ui}` }}>↗</span></span> : null}
            </div>
            <div style={{ marginTop: 4, font: `450 12.5px/1.5 ${T.ui}`, color: T.dark ? T.ink2 : T.mute, overflowWrap: 'anywhere' }}>{body}</div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── board ───────────── */
export function Board(d: any, T: Theme): any {
  const cols = (d.columns || []).slice(0, 5);
  return (
    <div className="cw-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, ['--cw-line2' as any]: T.line2 }}>
      {cols.map((c: any, i: number) => (
        <div key={i} className="cw-in" style={{ ...delay(i, 70), flex: '1 0 170px', minWidth: 0, ...inset(T, { padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '2px 4px 4px' }}>
            <Orb T={T} c={T.series[i % T.series.length]} size={9} />
            <span style={{ flex: 1, minWidth: 0, font: `650 12px/1.2 ${T.ui}`, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</span>
            <span style={{ font: `600 10.5px/1 ${T.mono}`, color: T.faint }}>{(c.cards || []).length}</span>
          </div>
          {(c.cards || []).slice(0, 4).map((k: any, j: number) => (
            <div key={j} className="cw-lift" style={{ padding: '8px 9px', borderRadius: 10, background: T.dark ? 'rgba(255,255,255,.05)' : '#fff', boxShadow: T.dark ? `inset 0 0 0 1px ${T.line}` : `0 1px 2px rgba(20,32,60,.06), inset 0 0 0 1px ${T.line}`, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <span style={{ font: `500 12px/1.4 ${T.ui}`, color: T.ink2 }}>{k.title}</span>
              {k.tag ? <span><Badge T={T} text={String(k.tag)} /></span> : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ───────────── versus ───────────── */
export function Versus(d: any, T: Theme): any {
  const side = (s: any, c: string, i: number) => (
    <div className="cw-in" style={{ ...delay(i, 90), flex: 1, minWidth: 0, padding: '14px 14px 12px', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 8, background: T.dark ? alpha(c, 0.1) : alpha(c, 0.06), boxShadow: `inset 0 0 0 1px ${alpha(c, T.dark ? 0.35 : 0.2)}` }}>
      <span style={{ font: `650 10px/1 ${T.mono}`, letterSpacing: '.1em', textTransform: 'uppercase', color: c }}>{s.tag}</span>
      <span style={{ font: `650 16px/1.2 ${T.ui}`, color: T.ink }}>{s.name}</span>
      {(s.points || []).slice(0, 4).map((p: string, j: number) => (
        <span key={j} style={{ display: 'flex', gap: 7, font: `450 12px/1.4 ${T.ui}`, color: T.ink2 }}>
          <span style={{ color: c }}>•</span>
          {p}
        </span>
      ))}
    </div>
  );
  const a = T.dark ? T.accent : T.accent;
  const b = T.dark ? T.gold : T.warn;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, position: 'relative' }}>
        {side(d.a || {}, a, 0)}
        <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', font: `800 11px/1 ${T.ui}`, color: T.dark ? '#0B2224' : '#fff', background: T.dark ? `radial-gradient(circle at 35% 30%, #fff, ${T.gold} 50%, ${shade(T.gold, -0.4)})` : T.ink, boxShadow: T.dark ? `0 0 18px ${alpha(T.gold, 0.5)}` : '0 6px 14px -6px rgba(0,0,0,.5)', zIndex: 1 }}>VS</span>
        {side(d.b || {}, b, 1)}
      </div>
      {d.verdict ? <div className="cw-in" style={{ ...delay(2, 90), padding: '10px 14px', borderRadius: 12, font: `550 13px/1.45 ${T.ui}`, color: T.ink, background: T.dark ? 'rgba(255,255,255,.05)' : T.panel, boxShadow: `inset 0 0 0 1px ${T.line2}` }}>{d.verdict}</div> : null}
    </div>
  );
}

/* ───────────── definition ───────────── */
export function Definition(d: any, T: Theme, x?: Extra): any {
  const kind = String(d.kind || '');
  const m = /^(\w[\w ]*?)\s*·\s*(.+)$/.exec(kind);
  const k = m ? m[1] : kind;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Orb T={T} c={kindColor(T, k)} size={16} ring />
        <span style={{ font: `650 21px/1.15 ${T.mono}`, color: T.ink, letterSpacing: '-.02em', overflowWrap: 'anywhere' }}>{d.term}</span>
        <Badge T={T} text={k} c={kindColor(T, k)} />
      </div>
      {m ? <span style={{ display: 'flex' }}><Loc T={T} text={m[2]} x={x} size={12} /></span> : null}
      <p style={{ margin: 0, font: `450 14px/1.6 ${T.ui}`, color: T.ink2, textWrap: 'pretty' as any }}>{d.meaning}</p>
      {d.example ? <pre style={{ margin: 0, ...inset(T, { padding: '10px 12px' }), font: `500 12px/1.5 ${T.mono}`, color: T.dark ? T.accent2 : T.ink, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{d.example}</pre> : null}
      {(d.related || []).length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span style={{ font: `600 10px/1 ${T.mono}`, letterSpacing: '.08em', textTransform: 'uppercase', color: T.faint }}>Called by</span>
          {(d.related || []).slice(0, 6).map((r: string, i: number) => (
            <span key={i} style={{ padding: '3px 8px', borderRadius: 8, background: T.dark ? 'rgba(255,255,255,.06)' : T.tile, display: 'inline-flex', maxWidth: '100%' }}><Label T={T} text={String(r)} size={11.5} /></span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ───────────── code ───────────── */
const KW = /^(import|export|from|const|let|var|function|return|if|else|for|while|of|in|new|class|extends|implements|async|await|try|catch|finally|throw|type|interface|public|private|protected|static|def|self|None|True|False|null|undefined|true|false|this|fn|pub|impl|struct|enum|match|func|package|go|defer)$/;
function tokens(line: string, T: Theme): any[] {
  const out: any[] = [];
  const re = /(\/\/.*$|#.*$|\/\*.*?\*\/|'(?:\\.|[^'])*'|"(?:\\.|[^"])*"|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  const c = { com: T.faint, str: T.dark ? '#E9C27B' : '#B25E09', num: T.dark ? '#F07AA8' : '#C2185B', kw: T.dark ? '#A68BFA' : '#6D3FD8', fn: T.dark ? '#47DCCB' : '#0B7A8A' };
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const t = m[0];
    const next = line.slice(m.index + t.length);
    const color = /^(\/\/|#|\/\*)/.test(t) ? c.com : /^['"`]/.test(t) ? c.str : /^\d/.test(t) ? c.num : KW.test(t) ? c.kw : /^\s*\(/.test(next) ? c.fn : '';
    out.push(color ? <span key={k++} style={{ color, fontStyle: color === c.com ? 'italic' : 'normal' }}>{t}</span> : t);
    last = m.index + t.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}
export function Code(d: any, T: Theme, x?: Extra): any {
  const loc = /:(\d+)/.exec(String(d.file || ''));
  const start = loc ? Number(loc[1]) : 1;
  const lines = String(d.code || '').replace(/\t/g, '  ').split('\n').slice(0, 22);
  const notes = new Map<number, string>((d.notes || []).map((n: any) => [Number(n.line) || 1, String(n.text)] as [number, string]));
  return (
    <div style={{ borderRadius: 14, overflow: 'hidden', background: T.dark ? 'rgba(2,14,16,.55)' : '#0F1726', boxShadow: `inset 0 0 0 1px ${T.dark ? T.line2 : 'rgba(255,255,255,.06)'}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,.07)', background: 'rgba(255,255,255,.03)' }}>
        <span style={{ display: 'flex', gap: 5 }}>{['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <span key={c} style={{ width: 9, height: 9, borderRadius: '50%', background: c, opacity: 0.85 }} />)}</span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}><Loc T={{ ...T, ink: '#E6EDF7', faint: '#7D8BA3', accent: T.dark ? T.accent : '#7FAAFF' }} text={String(d.file || '')} x={x} size={11.5} /></span>
        <span style={{ font: `650 10px/1 ${T.mono}`, letterSpacing: '.08em', textTransform: 'uppercase', color: '#7D8BA3' }}>{d.lang}</span>
      </div>
      <div className="cw-scroll" style={{ overflowX: 'auto', padding: '8px 0', ['--cw-line2' as any]: 'rgba(255,255,255,.15)' }}>
        {lines.map((ln, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '44px auto', alignItems: 'baseline', background: notes.has(i + 1) ? alpha(T.dark ? T.gold : '#7FAAFF', 0.1) : 'transparent' }}>
            <span style={{ textAlign: 'right', paddingRight: 12, font: `500 11px/1.65 ${T.mono}`, color: '#56627A', userSelect: 'none' }}>{start + i}</span>
            <span style={{ font: `500 12px/1.65 ${T.mono}`, color: '#D8E1EE', whiteSpace: 'pre', paddingRight: 14 }}>
              {tokens(ln, { ...T, dark: true })}
              {notes.has(i + 1) ? <span style={{ marginLeft: 12, padding: '1px 7px', borderRadius: 6, font: `600 10.5px/1.6 ${T.ui}`, color: T.dark ? '#0B2224' : '#0F1726', background: T.dark ? T.gold : '#7FAAFF' }}>{notes.get(i + 1)}</span> : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── flashcards (stateful) ───────────── */
function FlashcardsView(p: { d: any; T: Theme }): any {
  const R = react();
  const cards = (p.d.cards || []).slice(0, 12);
  const [i, setI] = R.useState(0);
  const [flip, setFlip] = R.useState(false);
  const T = p.T;
  if (!cards.length) return null;
  const c = cards[i % cards.length];
  const go = (k: number) => {
    setFlip(false);
    setI((x: number) => (x + k + cards.length) % cards.length);
  };
  const face = (back: boolean): Record<string, any> => ({ position: 'absolute', inset: 0, borderRadius: 16, padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : 'none', background: back ? (T.dark ? 'linear-gradient(160deg, rgba(71,220,203,.16), rgba(255,255,255,.03))' : T.panel) : T.dark ? `radial-gradient(120% 120% at 10% 0%, ${alpha(T.gold, 0.2)}, rgba(255,255,255,.03))` : `linear-gradient(160deg, ${T.accent}, ${shade(T.accent, -0.28)})`, boxShadow: T.dark ? `inset 0 0 0 1px ${back ? T.line2 : alpha(T.gold, 0.4)}` : back ? `inset 0 0 0 1px ${T.line}` : `0 18px 30px -20px ${alpha(T.accent, 0.9)}` });
  const btn = { width: 30, height: 30, border: 0, borderRadius: 10, cursor: 'pointer', display: 'grid', placeItems: 'center', background: T.dark ? 'rgba(255,255,255,.07)' : T.tile, color: T.ink, font: `600 14px/1 ${T.ui}` };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div role="button" tabIndex={0} aria-label="Flip the card" onClick={() => setFlip(!flip)} onKeyDown={(e: any) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFlip(!flip))} style={{ position: 'relative', height: 160, perspective: 900, cursor: 'pointer' }}>
        <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transition: 'transform .6s cubic-bezier(.2,.8,.2,1)', transform: flip ? 'rotateY(180deg)' : 'none' }}>
          <div style={face(false)}>
            <span style={{ font: `650 10px/1 ${T.mono}`, letterSpacing: '.1em', textTransform: 'uppercase', color: T.dark ? T.gold : 'rgba(255,255,255,.75)' }}>Term {i + 1} of {cards.length}</span>
            <span style={{ font: `650 22px/1.2 ${T.mono}`, color: T.dark ? T.ink : '#fff', overflowWrap: 'anywhere' }}>{c.front}</span>
            <span style={{ font: `500 11.5px/1 ${T.ui}`, color: T.dark ? T.mute : 'rgba(255,255,255,.7)' }}>Click to flip</span>
          </div>
          <div style={face(true)}>
            <span style={{ font: `650 10px/1 ${T.mono}`, letterSpacing: '.1em', textTransform: 'uppercase', color: T.faint }}>{c.front}</span>
            <span style={{ font: `450 14px/1.55 ${T.ui}`, color: T.ink, overflowWrap: 'anywhere' }}>{c.back}</span>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="cw-btn" aria-label="Previous card" onClick={() => go(-1)} style={btn}>‹</button>
        <span style={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 5 }}>
          {cards.map((_: any, k: number) => (
            <span key={k} style={{ width: k === i ? 18 : 6, height: 6, borderRadius: 6, background: k === i ? (T.dark ? T.gold : T.accent) : T.line2, transition: 'width .2s ease' }} />
          ))}
        </span>
        <button type="button" className="cw-btn" aria-label="Next card" onClick={() => go(1)} style={btn}>›</button>
      </div>
    </div>
  );
}
export const Flashcards = (d: any, T: Theme): any => <FlashcardsView d={d} T={T} />;
