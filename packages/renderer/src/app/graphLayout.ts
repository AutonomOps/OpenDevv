/**
 * opendevv/app/graphLayout.ts
 *
 * Tool calls as nodes of the execution graph, laid out under the agent node that made them. Calls run down one column
 * in call order; calls that share a `batch` fan out into side-by-side lanes and join again, and a swarm's `worker:*`
 * agents each get a lane under a worker card. A subagent's calls follow the subagent call that started them (`via`),
 * so parallel subagents run down parallel lanes. A long run of finished calls of one kind folds into a "+N reads" node
 * that expands in place. Connectors are orthogonal with rounded corners and end on the arrowheads the agent edges
 * use; toned pills say what a connector carries ("3 parallel reads", "exit 1", "approved"). The functions here
 * are pure (blocks and the expanded-fold state in, positioned items out), so the layout is unit-tested without a browser.
 */
import { KIND_LABEL, toolKind } from './graph';
import { toolFacts, toolState } from './toolFacts';

/** Compact tool card, fold capsule and spacing, in canvas pixels. */
export const TOOL_W = 208,
  TOOL_H = 56,
  FOLD_W = 176,
  FOLD_H = 30,
  TOOL_GAP = 30,
  AFTER_GAP = 34,
  LANE_GAP = 24,
  MAX_LANES = 4;
/** A run of more than FOLD_AT finished calls of one kind folds, keeping the newest FOLD_KEEP calls visible. */
export const FOLD_AT = 6,
  FOLD_KEEP = 3;

/** "read" / "reads" and so on for a tool kind. */
export const noun = (k: string, n: number) =>
  ((KIND_LABEL as any)[k] || (k === 'mcp' ? ['MCP call', 'MCP calls'] : (KIND_LABEL as any).other))[n === 1 ? 0 : 1];

/**
 * Orthogonal connector from (x1,y1) down to the top of a node at (x2,y2): down to `ym`, across, then down, with
 * rounded corners. It stops 6 px short so the shared chevron arrowhead sits on the node's edge.
 */
export function elbow(x1: number, y1: number, x2: number, y2: number, ym = (y1 + y2) / 2, r = 10) {
  const end = y2 - 6;
  if (Math.abs(x2 - x1) < 0.5) return `M${x1} ${y1} V${end}`;
  const dx = x2 > x1 ? 1 : -1;
  const rr = Math.max(0, Math.min(r, Math.abs(x2 - x1) / 2, ym - y1, end - ym));
  return `M${x1} ${y1} V${ym - rr} Q${x1} ${ym} ${x1 + dx * rr} ${ym} H${x2 - dx * rr} Q${x2} ${ym} ${x2} ${ym + rr} V${end}`;
}

/** Where connectors leave a laid-out item: its bottom centre, keyed by the item for stable edge keys. */
export type Tail = { x: number; y: number; key: string };
const tailOf = (it: any): Tail => ({ x: it.x + it.w / 2, y: it.y + it.h, key: it.key });

/**
 * Edges from every tail into the top centre of `to`. Several tails (lanes joining) meet on one horizontal line just
 * above the target and share one arrowhead. A running target gets the dashed accent edge.
 */
export function joinEdges(tails: Tail[], to: any) {
  const x2 = to.x + to.w / 2,
    y2 = to.y;
  const hot = to.state === 'running';
  const low = Math.max(...tails.map((p) => p.y));
  return tails.map((p, i) => ({
    key: p.key + '>' + to.key,
    d: elbow(p.x, p.y, x2, y2, tails.length > 1 ? (low + y2) / 2 : (p.y + y2) / 2),
    ax: x2,
    ay: y2,
    stroke: hot ? 'var(--e-accent)' : 'var(--e-edge)',
    dash: hot ? '5 5' : '0',
    anim: hot,
    noArrow: i > 0,
    top: Math.min(p.y, y2),
    bottom: y2,
  }));
}

/** A call's display state; one still marked running in a turn that is no longer live was cut off, so it reads stopped. */
export const callState = (b: any, live = true) => {
  const s = toolState(b);
  return s === 'running' && !live ? 'stopped' : s;
};

/** Rough width of a label pill (11 px text, 10 px padding each side), for keeping pills apart. */
const pillW = (text: string) => 22 + String(text).length * 6.2;

/** One entry of a column: a tool call, a fold that stands for several finished calls, or a swarm worker's card. */
export type Entry =
  | { kind: 'tool'; block: any }
  | { kind: 'fold'; key: string; blocks: any[]; open: boolean; tk: string }
  | { kind: 'lane'; agent: string; title: string; sub: string; state: string; calls: any[] };

/**
 * Splits calls into runs of one kind and folds every run with more than FOLD_AT finished calls: the older calls go
 * behind a fold entry (a running call never does), the newest FOLD_KEEP stay. An open fold keeps its entry, so the
 * same node folds the run again, and lists every call after it.
 */
export function foldCalls(calls: any[], turnId: string, expanded: Record<string, boolean> = {}, live = true): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < calls.length; ) {
    const tk = toolKind(calls[i].name);
    let j = i;
    while (j < calls.length && toolKind(calls[j].name) === tk) j++;
    const run = calls.slice(i, j);
    i = j;
    if (run.filter((b) => callState(b, live) !== 'running').length <= FOLD_AT) {
      run.forEach((block) => out.push({ kind: 'tool', block }));
      continue;
    }
    const hidden = run.slice(0, run.length - FOLD_KEEP).filter((b) => callState(b, live) !== 'running');
    const key = `${turnId}:fold:${hidden[0].toolId}`;
    const open = !!expanded[key];
    const gone = new Set(open ? [] : hidden);
    out.push({ kind: 'fold', key, blocks: hidden, open, tk });
    run.forEach((block) => !gone.has(block) && out.push({ kind: 'tool', block }));
  }
  return out;
}

export interface ToolLayoutOpts {
  /** The turn the calls belong to; tool keys start with its id so the inspector finds the turn. */
  turn: any;
  /** The agent node the calls hang under (already positioned). */
  parent: any;
  /** Open folds by key (`eui.expandedGroups`). */
  expanded?: Record<string, boolean>;
  /** The turn's swarm packages by id (`worker:A` runs package `A`), for the worker cards' titles and states. */
  packages?: Record<string, any>;
  /** Whether the turn is running; calls left running by a stopped or failed run draw as stopped. Default true. */
  live?: boolean;
}

/** A run of calls laid out as one column, or as side-by-side lanes that fan out and join again. */
export type Section =
  | { kind: 'seq'; calls: any[] }
  | { kind: 'lanes'; lanes: { id: string; calls: any[]; worker?: string }[]; label: string; tone: string };

/**
 * Splits an agent's calls into sections. Consecutive calls sharing a `batch` become up to MAX_LANES lanes (dealt in
 * turn when there are more calls than lanes). Under the swarm's `workers` node, each `worker:*` agent is a lane.
 */
export function sectionsOf(calls: any[], workers = false): Section[] {
  if (workers) {
    const by = new Map<string, any[]>();
    calls.forEach((b) => {
      const a = String(b.agent || 'worker');
      if (!by.has(a)) by.set(a, []);
      by.get(a)!.push(b);
    });
    if (by.size > 1)
      return [{ kind: 'lanes', lanes: [...by].map(([id, cs]) => ({ id, calls: cs, worker: id })), label: by.size + ' workers in parallel', tone: 'violet' }];
  }
  const out: Section[] = [];
  let seq: any[] = [];
  for (let i = 0; i < calls.length; ) {
    const batch = calls[i].batch;
    let j = i + 1;
    if (batch) while (j < calls.length && calls[j].batch === batch) j++;
    if (j - i < 2) {
      seq.push(calls[i]);
      i = j;
      continue;
    }
    if (seq.length) out.push({ kind: 'seq', calls: seq });
    seq = [];
    const group = calls.slice(i, j);
    const k = Math.min(MAX_LANES, group.length);
    const tk = toolKind(group[0].name);
    const same = group.every((b) => toolKind(b.name) === tk);
    const subagents = group.every((b) => b.name === 'subagent');
    out.push({
      kind: 'lanes',
      lanes: Array.from({ length: k }, (_, li) => ({ id: batch + ':' + li, calls: group.filter((_, gi) => gi % k === li) })),
      label: subagents ? `${group.length} subagents in parallel` : `${group.length} parallel ${same ? noun(tk, group.length) : 'calls'}`,
      tone: subagents ? 'violet' : 'blue',
    });
    i = j;
  }
  if (seq.length) out.push({ kind: 'seq', calls: seq });
  return out;
}

/** Splits off the calls subagents made, by the id of the subagent call that started each (`via`). Calls whose
 * starting call is not among `calls` stay where they are. */
export function subagentCalls(calls: any[]) {
  const ids = new Set(calls.map((b) => b.toolId));
  const inner = new Map<string, any[]>();
  const own = calls.filter((b) => {
    if (!b.via || !ids.has(b.via)) return true;
    if (!inner.has(b.via)) inner.set(b.via, []);
    inner.get(b.via)!.push(b);
    return false;
  });
  return { own, inner };
}

/** The card heading a swarm worker's lane: package title and state when the turn recorded them. */
function laneEntry(agent: string, calls: any[], o: ToolLayoutOpts): Entry {
  const id = agent.replace(/^worker:?/, '') || agent;
  const p = (o.packages || {})[id];
  const st = calls.some((b) => callState(b, o.live !== false) === 'running')
    ? 'running'
    : calls.some((b) => toolState(b) === 'failed')
      ? 'failed'
      : 'done';
  return { kind: 'lane', agent, title: 'Worker ' + id, sub: (p && (p.title || p.name)) || calls.length + ' ' + noun('other', calls.length), state: (p && p.state !== 'idle' && p.state) || st, calls };
}

/** A positioned item for an entry, centred on `cx`. */
function itemFor(e: Entry, o: ToolLayoutOpts, cx: number, y: number) {
  const it: any =
    e.kind === 'fold'
      ? { key: e.key, kind: 'fold', blocks: e.blocks, open: e.open, tk: e.tk, state: 'done', w: FOLD_W, h: FOLD_H }
      : e.kind === 'lane'
        ? { key: `${o.turn.id}:lane:${e.agent}`, kind: 'lane', agent: e.agent, title: e.title, sub: e.sub, state: e.state, calls: e.calls, w: TOOL_W, h: TOOL_H }
        : { key: `${o.turn.id}:tool:${e.block.toolId}`, kind: 'tool', block: e.block, state: callState(e.block, o.live !== false), w: TOOL_W, h: TOOL_H };
  Object.assign(it, { turn: o.turn, parent: o.parent, x: cx - it.w / 2, y });
  return it;
}

/** A toned pill in the gap below or above an item, saying what the connector carries ("exit 1", "approved"). */
function gapLabel(it: any): { text: string; tone: string; below: boolean } | null {
  if (it.kind !== 'tool') return null;
  const f = toolFacts(it.block);
  if (f.state === 'rejected') return { text: 'rejected', tone: 'grey', below: true };
  if (f.exit != null && f.exit !== 0) return { text: 'exit ' + f.exit, tone: 'red', below: true };
  if (it.block.meta && it.block.meta.approved) return { text: 'approved', tone: 'green', below: false };
  return null;
}

/**
 * Lays out an agent's calls under its node, starting at `y`: columns for sequential calls, lanes for batches and swarm
 * workers. Returns the items, their edges and labels, the tails the next graph node joins from, and the cursor below
 * the lowest item.
 */
export function layoutTools(calls: any[], y: number, o: ToolLayoutOpts) {
  const items: any[] = [],
    edges: any[] = [],
    labels: any[] = [];
  const cx = o.parent.x + o.parent.w / 2;
  let tails: Tail[] = [tailOf(o.parent)];
  const live = o.live !== false;
  // a pill that would overlap an earlier one (an "approved" call right under a fan-out pill, or an exit code and an
  // approval in one gap) moves to the right of it instead of hiding
  const pill = (key: string, x: number, y: number, text: string, tone: string) => {
    const w = pillW(text);
    let px = x;
    for (let i = 0; i < labels.length; i++) {
      const l = labels[i];
      const room = (pillW(l.text) + w) / 2;
      if (Math.abs(l.y - y) < 22 && Math.abs(l.x - px) < room + 6) {
        px = l.x + room + 8;
        i = -1; // check every pill again from the new spot; each shift only moves right, so this ends
      }
    }
    labels.push({ key, x: px, y, text, tone });
  };
  // one column of entries centred on `x`, joined from `from`; returns its tails and the cursor below it
  const column = (entries: Entry[], x: number, top: number, from: Tail[]) => {
    let yy = top;
    let lt = from;
    entries.forEach((e) => {
      const it = itemFor(e, o, x, yy);
      edges.push(...joinEdges(lt, it));
      const lab = gapLabel(it);
      const gy = lab && (lab.below ? it.y + it.h + TOOL_GAP / 2 : it.y - TOOL_GAP / 2);
      if (lab) pill('l' + it.key, x, gy, lab.text, lab.tone);
      items.push(it);
      lt = [tailOf(it)];
      yy += it.h + TOOL_GAP;
    });
    return { tails: lt, y: yy };
  };
  // a subagent's calls follow the call that started it, in that call's column or lane
  const { own, inner } = subagentCalls(calls);
  const withInner = (entries: Entry[]) =>
    entries.flatMap((e) => {
      const sub = e.kind === 'tool' ? inner.get(e.block.toolId) : undefined;
      return sub ? [e, ...foldCalls(sub, o.turn.id, o.expanded || {}, live)] : [e];
    });
  sectionsOf(own, o.parent.id === 'workers').forEach((sec) => {
    if (sec.kind === 'seq') {
      const c = column(withInner(foldCalls(sec.calls, o.turn.id, o.expanded || {}, live)), cx, y, tails);
      tails = c.tails;
      y = c.y;
      return;
    }
    const k = sec.lanes.length;
    const x0 = cx - (k * TOOL_W + (k - 1) * LANE_GAP) / 2 + TOOL_W / 2;
    const out: Tail[] = [];
    let low = y;
    // the trunk every lane leaves from carries the section's pill
    const trunk = (Math.max(...tails.map((p) => p.y)) + y) / 2;
    pill('l' + o.turn.id + ':fan:' + sec.lanes[0].id, cx, trunk, sec.label, sec.tone);
    sec.lanes.forEach((lane, li) => {
      const entries = withInner(foldCalls(lane.calls, o.turn.id, o.expanded || {}, live));
      if (lane.worker) entries.unshift(laneEntry(lane.worker, lane.calls, o));
      const c = column(entries, x0 + li * (TOOL_W + LANE_GAP), y, tails);
      out.push(...c.tails);
      low = Math.max(low, c.y);
    });
    tails = out;
    y = low;
  });
  return { items, edges, labels, tails, y: y - TOOL_GAP + AFTER_GAP };
}
