/**
 * OpenDevv-v0/view/panels.ts
 *
 * View models for the agent graph, the Gantt lanes of model and tool calls, and the context meter.
 */
import { CONTEXT_WINDOW } from '../../../harness/src/models';
import { STATE, agentMeta } from './agents';
import { clock, tok } from './format';

export function graphView(r?: any) {
  if (!r || !r.graph || !r.graph.nodes.length) return [];
  const nodes = r.graph.nodes;
  return nodes.map((n: any, i: any) => {
    const S = (STATE as any)[n.state] || STATE.idle;
    const next = nodes[i + 1];
    const flowing =
      next && (next.state === 'running' || next.state === 'waiting') && (n.state === 'done' || n.state === 'running');
    return {
      key: n.id,
      label: n.label,
      sub: n.sub || S.label,
      orb: S.orb,
      ring: S.ring,
      fg: S.fg,
      running: n.state === 'running',
      waiting: n.state === 'waiting',
      isLast: i === nodes.length - 1,
      hasNext: i < nodes.length - 1,
      line: next ? (next.state === 'idle' ? 'var(--line-2)' : ((STATE as any)[n.state] || STATE.idle).line) : 'transparent',
      flow: flowing ? 1 : 0,
      loop: n.id === 'qa' && r.round > 1 ? 'round ' + r.round : '',
      hasLoop: n.id === 'qa' && r.round > 1,
      border: n.state === 'running' ? 'var(--accent)' : n.state === 'waiting' ? 'var(--warn)' : 'var(--line-2)',
    };
  });
}

export function lanesView(r?: any) {
  if (!r) return { lanes: [], marks: [] };
  const end = r.t1 || Date.now();
  const total = Math.max(1000, end - r.t0);
  const pct = (t?: any) => Math.max(0, Math.min(100, ((t - r.t0) / total) * 100));
  const lanes = Object.values(r.lanes).map((l: any) => {
    const m = agentMeta(l.agent);
    return {
      key: l.agent,
      label: m.label,
      color: m.color,
      bars: l.spans.map((sp: any, i: any) => {
        const a = pct(sp.start);
        const b = pct(sp.end || end);
        return {
          key: i,
          left: a + '%',
          width: Math.max(0.8, b - a) + '%',
          bg: sp.kind === 'wait' ? 'var(--warn-soft)' : m.color,
          op: sp.kind === 'wait' ? 1 : sp.end ? 0.55 : 0.95,
          stripe: !sp.end && sp.kind === 'call' ? 1 : 0,
        };
      }),
      ticks: l.ticks.map((t: any, i: any) => ({
        key: i,
        left: pct(t.at) + '%',
        color:
          t.state === 'failed' || t.state === 'error'
            ? 'var(--crit)'
            : t.state === 'rejected'
              ? 'var(--idle)'
              : /write|edit|delete/.test(t.name)
                ? 'var(--text-1)'
                : 'var(--text-3)',
        h: /write|edit|delete/.test(t.name) ? '14px' : '8px',
        title: t.name,
      })),
      calls: (() => {
        const c = l.spans.filter((x: any) => x.kind === 'call').length;
        return `${c} call${c === 1 ? '' : 's'} · ${l.ticks.length} tool${l.ticks.length === 1 ? '' : 's'}`;
      })(),
    };
  });
  const marks = [0, 25, 50, 75, 100].map((p) => ({ key: p, left: p + '%', label: clock((total * p) / 100) }));
  return { lanes, marks };
}

export function contextView(r?: any) {
  const parts = (r && r.context && r.context.parts) || null;
  const order = [
    ['system', 'System prompt', 'var(--ctx-system)'],
    ['instructions', 'AGENTS.md', 'var(--ctx-skills)'],
    ['tools', 'Tool schemas', 'var(--ctx-tools)'],
    ['history', 'Conversation', 'var(--ctx-history)'],
    ['files', 'Files & tool results', 'var(--ctx-recall)'],
  ];
  if (!parts)
    return { has: false, ring: 'conic-gradient(var(--surface-control) 0 100%)', pct: '0%', label: '—', legend: [] };
  let total = order.reduce((n, [k]: any) => n + Math.max(0, parts[k] || 0), 0);
  const scale = r.context.actual ? r.context.actual / Math.max(1, total) : 1;
  total = r.context.actual || total;
  let acc = 0;
  const segs = [];
  for (const [k, , c] of order) {
    const v = Math.max(0, parts[k] || 0) * scale;
    const a = (acc / CONTEXT_WINDOW) * 100;
    acc += v;
    segs.push(`${c} ${a.toFixed(2)}% ${((acc / CONTEXT_WINDOW) * 100).toFixed(2)}%`);
  }
  segs.push(`var(--surface-control) ${((acc / CONTEXT_WINDOW) * 100).toFixed(2)}% 100%`);
  return {
    has: true,
    ring: `conic-gradient(${segs.join(', ')})`,
    pct: Math.min(100, (total / CONTEXT_WINDOW) * 100).toFixed(1) + '%',
    label: tok(total) + ' / 200k',
    legend: order.map(([k, label, c]: any) => ({
      key: k,
      label,
      color: c,
      value: tok(Math.max(0, parts[k] || 0) * scale),
    })),
  };
}
