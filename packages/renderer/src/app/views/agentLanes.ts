/**
 * opendevv/app/views/agentLanes.ts
 *
 * The Agents tab's lanes: one row per agent that made tool calls in the latest request, in the order each first
 * acted, with a subagent's lane under the agent that started it. Every tool event carries `parent` (the agent itself,
 * or for a subagent's call the agent that started the subagent), so a lane nests only when the two differ. A lane
 * draws its calls oldest first as still glossy tool objects, the newest MAX_CALLS of them, with older calls counted
 * in a "+N" chip; clicking a call opens its row in the transcript.
 */
import { agentMeta } from '../../classic/agents';
import { STATE } from '../constants';
import { toolKind } from '../graph';
import { callState } from '../graphLayout';
import { revealRow, toolFacts, toolState } from '../toolFacts';
import type { ViewCtx } from './ctx';

/** The calls a lane draws; older ones fold into the "+N" chip at its start. */
export const MAX_CALLS = 20;

/** A ring around a call's object for the states that need one; finished calls have none. */
const RING: Record<string, string> = {
  running: '0 0 0 2px var(--accent)',
  failed: '0 0 0 2px var(--crit)',
};

interface Lane {
  agent: string;
  parent: string;
  calls: any[];
}

const plural = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's');

/** The latest request's tool calls as lanes, in display order: each lane, then the lanes it started. */
export function laneOrder(blocks: any[] = []): { lane: Lane; depth: number }[] {
  let from = 0;
  for (let i = blocks.length - 1; i >= 0; i--)
    if (blocks[i] && blocks[i].type === 'user') {
      from = i + 1;
      break;
    }
  const lanes = new Map<string, Lane>();
  const lane = (agent: string, parent: string) => {
    let l = lanes.get(agent);
    if (!l) lanes.set(agent, (l = { agent, parent: '', calls: [] }));
    if (parent && parent !== agent && !l.parent) l.parent = parent;
    return l;
  };
  for (const b of blocks.slice(from)) {
    if (!b || b.type !== 'tool' || toolKind(b.name) === 'todo') continue;
    const agent = String(b.agent || '');
    const parent = b.parent ? String(b.parent) : '';
    // the agent that started a subagent gets its lane first, even before it makes a call of its own
    if (parent && parent !== agent) lane(parent, '');
    lane(agent, parent).calls.push(b);
  }
  const out: { lane: Lane; depth: number }[] = [];
  const seen = new Set<string>();
  const visit = (l: Lane, depth: number) => {
    if (seen.has(l.agent)) return;
    seen.add(l.agent);
    out.push({ lane: l, depth });
    for (const c of lanes.values()) if (c.parent === l.agent) visit(c, depth + 1);
  };
  for (const l of lanes.values()) if (!l.parent || !lanes.has(l.parent)) visit(l, 0);
  for (const l of lanes.values()) visit(l, 0); // a parent loop has no root: show those lanes at the top level
  return out;
}

/**
 * Values for one call: its glossy object in a still pose, a ring by state, and a click that opens its row. A call
 * still marked running once the run is over (`live` false) was cut off by Stop, so it reads stopped, as in the graph.
 */
function callView(st: any, b: any, live: boolean) {
  const f = toolFacts(b);
  const state = callState(b, live);
  const s = (STATE as any)[state === 'rejected' ? 'skipped' : state] || STATE.idle;
  const what = (f.verb + ' ' + f.target).trim();
  const title = state === 'done' ? what : what + ' · ' + s.label;
  return {
    key: b.id,
    obj: f.icon,
    glyph: f.glyph,
    mstate: s.m,
    title,
    ring: RING[state] || 'none',
    onClick: () => {
      revealRow(st, b.id);
      st.changed();
    },
  };
}

/** Agents tab values: `agLanes` (one row per agent), `hasAgLanes` and `agLanesNote` (agents and calls counted). */
export function agentLanesSection(ctx: ViewCtx): void {
  const { st, s, out } = ctx;
  const order = laneOrder((s && s.blocks) || []);
  const live = !!st.running;
  let total = 0;
  out.agLanes = order.map(({ lane: l, depth }) => {
    const n = l.calls.length;
    total += n;
    const failed = l.calls.filter((b) => toolState(b) === 'failed').length;
    const shown = l.calls.slice(-MAX_CALLS);
    const more = n - shown.length;
    const m = agentMeta(l.agent || undefined);
    const sub = [l.parent ? 'from ' + agentMeta(l.parent).label : '', plural(n, 'call'), failed ? failed + ' failed' : '']
      .filter(Boolean)
      .join(' · ');
    return {
      key: l.agent || 'agent',
      label: m.label,
      color: m.color,
      sub,
      indent: Math.min(depth, 3) * 14 + 'px',
      hasMore: more > 0,
      more: '+' + more,
      moreTitle: plural(more, 'earlier call'),
      calls: shown.map((b) => callView(st, b, live)),
    };
  });
  out.hasAgLanes = out.agLanes.length > 0;
  out.agLanesNote = out.hasAgLanes ? plural(out.agLanes.length, 'agent') + ' · ' + plural(total, 'call') : '';
}
