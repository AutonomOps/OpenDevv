/**
 * opendevv/app/graph.ts
 *
 * The execution graph model: one lane per turn with the memory, enhance and skills steps followed by the agent nodes
 * of the chosen strategy, laid out to the canvas width, plus the per-node view values.
 */
import { PAGES, PREPARATION_STEPS, PROP, ROBOT, ROLE_SUB, STATE, truncate } from './constants';
import { I } from '../classic/icons';
import { joinEdges, layoutTools, type Tail } from './graphLayout';
import { toolNodeView } from './toolFacts';
import { toolVersion } from '../store/events';

/* ═════════════════════════════════════════════════════════════ view model ═════════════════════════════════════════════════════════════ */
export const toolKind = (name?: any) => {
  const n = String(name || '');
  // MCP tools reach the model as mcp__<server>__<tool> (harness/src/mcp/records.ts toolNames); nothing else is MCP
  if (n.startsWith('mcp__')) return 'mcp';
  if (/^(read_file|list_files|search|grep|glob|find|tree|git_status|git_diff|git_log|view_image)/.test(n)) return 'read';
  if (/^(write_file|edit_file|multi_edit|notebook_edit|create_file|delete_file|apply_patch|replace|move_file)/.test(n)) return 'edit';
  if (/preview/.test(n)) return 'preview';
  if (/command|shell|exec|^job_/.test(n)) return 'cmd';
  if (/^graph_/.test(n)) return 'graph';
  if (/todo/.test(n)) return 'todo';
  if (n === 'ask_user') return 'ask';
  if (n === 'subagent') return 'subagent';
  return 'other';
};

export const KIND_LABEL = {
  read: ['read', 'reads'],
  edit: ['edit', 'edits'],
  preview: ['preview check', 'preview checks'],
  cmd: ['command', 'commands'],
  other: ['tool call', 'tool calls'],
  graph: ['graph lookup', 'graph lookups'],
  ask: ['question', 'questions'],
  subagent: ['subagent', 'subagents'],
};

/** Graph glyph shared by the OpenDevv-Graph step chips and graph tool chips. */
export const GRAPH_ICON = 'M6 7a2 2 0 1 0 0-.1M18 7a2 2 0 1 0 0-.1M12 19a2 2 0 1 0 0-.1M7.6 8.4l3.4 8.8M16.4 8.4 13 17.2M8 7h8';

/** A page's icon in the main navigation (PAGES). */
export const pageIcon = (id: string): string => PAGES.find((p) => p.id === id)?.icon || '';
/**
 * Flat glyphs for a node's robot (by node id, like ROBOT) and for its prop (by object id, like PROP): Mascot draws them
 * in place of the 3D objects where WebGL cannot draw those (software WebGL, no WebGL). The skills and memory steps take
 * their page's icon, the graph step the graph glyph; a node without its own glyph shows a person, an agent.
 */
const NODE_GLYPH: Record<string, string> = {
  enhance: I.chat,
  method: I.map,
  skills: pageIcon('skills'),
  workflow: I.list,
  memory: pageIcon('memory'),
  graph: GRAPH_ICON,
  impact: I.shield,
  explore: I.search,
  plan: I.map,
  approval: I.person,
  agent: I.code,
  verify: I.check,
  contract: I.file,
  build: I.code,
  qa: I.check,
  ship: I.ship,
  lead: I.users,
  workers: I.layers,
  integrate: I.branch,
  start: I.bolt,
  end: I.check,
  done: I.check, // a run's last node: the graph draws it as the end pill, the harness strip as a step
};
const PROP_GLYPH: Record<string, string> = { 'u-wand': I.spark, 'u-skill-card': I.layers, 'u-memory-crystal': I.clock, 'u-radar': I.search, 'u-trace': I.pulse, 'u-todo-list': I.list };
/**
 * The flat glyph of a step's robot, by node id: the same wherever the step shows its robot (its graph node, the hover
 * card and inspector, the harness strip, the activity stream's preparation chips).
 */
export const nodeGlyph = (id: string): string => NODE_GLYPH[id] || I.person;

export const agentNode = (agent?: any, strategy?: any) =>
  (({
    builder: 'agent',
    planner: strategy === 'plan' ? 'explore' : 'plan',
    generator: 'build',
    evaluator: 'qa',
    lead: 'lead',
    integrator: 'integrate',
  }) as any)[agent] || (String(agent).startsWith('worker') ? 'workers' : null);

/**
 * Lay out every turn of the session top to bottom (Dipa-style vertical flow). With `tools` on, each agent's tool calls
 * become nodes under it (app/graphLayout.ts); otherwise they stay grouped chips to the right of the agent.
 */
export function graphModel(st?: any, s?: any, opts: { tools?: boolean } = {}) {
  // sessions recorded before turn history existed: rebuild one turn from the last run so the graph is never blank
  const legacy =
    (!s.turns || !s.turns.length) && s.run
      ? [
          {
            id: 't_legacy',
            cpId: s.run.cpId,
            text: (s.blocks.find((b: any) => b.type === 'user') || {}).text || s.title,
            steps: {},
            skills: [],
            memories: [],
            graph: s.run.graph.nodes,
            status: s.status,
            strategy: s.run.strategy,
            ms: s.run.t1 ? s.run.t1 - s.run.t0 : 0,
            usage: { in: 0, out: 0 },
          },
        ]
      : null;
  const turns = legacy || s.turns || [];
  const run = s.run;
  const NW = 330,
    X0 = -NW / 2,
    GAP = 34,
    PILL = 38,
    NH = 102; // node cards carry an 80px robot tile
  const nodes: any[] = [];
  const edges: any[] = [];
  const chips: any[] = [];
  const labels: any[] = [];
  const links: any[] = [];
  const off = st.eui.offsets;
  const at = (k?: any, x?: any, y?: any) => {
    const o = off[k];
    return o ? [x + o.dx, y + o.dy] : [x, y];
  };
  // tool blocks per turn, keyed by node id
  const perTurn = new Map();
  const pkgs = new Map(); // the swarm's packages block per turn, for the worker lanes
  let cur = null;
  for (const b of s.blocks) {
    if (b.type === 'user') {
      cur = turns.find((t: any) => t.cpId === b.cpId) || null;
      continue;
    }
    if (cur && b.type === 'packages') pkgs.set(cur.id, b);
    if (!cur || b.type !== 'tool') continue;
    const k = toolKind(b.name);
    if (k === 'todo') continue;
    // a subagent's calls go under the agent that started it (its `parent`)
    const nid = agentNode(b.agent, cur.strategy) || agentNode(b.parent, cur.strategy) || 'agent';
    const m = perTurn.get(cur.id) || {};
    (m[nid] = m[nid] || []).push(b);
    perTurn.set(cur.id, m);
  }
  let y = 0;
  let active: any = null;
  let focus: any = null; // the running tool node, which follow-live keeps in view
  turns.forEach((t: any, ti: any) => {
    const live = st.running && run && run.cpId === t.cpId && ti === turns.length - 1;
    const seq = [];
    seq.push({
      key: t.id + ':start',
      kind: 'pill',
      tone: ti ? 'blue' : 'green',
      title: ti ? 'Follow-up' : 'Start point',
      sub: truncate(t.text, 54),
      icon: ti ? 'M3 12h13M12 7l5 5-5 5' : 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
    });
    PREPARATION_STEPS.forEach((id) => {
      const stp = t.steps[id];
      if (stp)
        seq.push({
          key: t.id + ':' + id,
          kind: 'node',
          id,
          turn: t,
          title: { memory: 'Memory recall', enhance: 'Prompt enhanced', graph: 'OpenDevv-Graph lookup', method: 'Method picked', skills: 'Skills picked', workflow: 'Workflow lookup' }[id],
          sub: stp.sub || '',
          state: stp.state,
          ms: stp.ms,
          harness: true,
        });
    });
    const gnodes = live ? run.graph.nodes : t.graph || [];
    gnodes
      .filter((n: any) => n.id !== 'input' && n.id !== 'done')
      .forEach((n: any) =>
        seq.push({
          key: t.id + ':' + n.id,
          kind: 'node',
          id: n.id,
          turn: t,
          title: n.label,
          sub: n.sub || (ROLE_SUB as any)[n.id] || '',
          state: n.state || 'idle',
        }),
      );
    const fin = !live && t.status !== 'running';
    if (fin)
      seq.push({
        key: t.id + ':end',
        kind: 'pill',
        tone:
          t.status === 'failed'
            ? 'red'
            : t.status === 'stopped'
              ? 'grey'
              : t.verdict === 'FAIL' || t.status === 'attention'
                ? 'amber'
                : 'green',
        title:
          t.status === 'failed'
            ? 'Failed'
            : t.status === 'stopped'
              ? 'Stopped'
              : t.status === 'waiting'
                ? 'Plan ready'
                : 'Complete',
        sub: [t.verdict ? 'Evaluator ' + t.verdict : '', t.ms ? Math.round(t.ms / 1000) + 's' : '']
          .filter(Boolean)
          .join(' · '),
        icon: t.status === 'failed' ? 'M18 6 6 18M6 6l12 12' : 'M20 6 9 17l-5-5',
      });
    if (ti > 0) y += 26;
    let prev: any = null;
    let tails: Tail[] | null = null; // where the previous agent's tool nodes end
    const toolMap = perTurn.get(t.id) || {};
    seq.forEach((n) => {
      const h = n.kind === 'pill' ? PILL : NH;
      const w = n.kind === 'pill' ? 232 : NW;
      const [x, yy] = at(n.key, -w / 2, y);
      (n as any).x = x;
      (n as any).y = yy;
      (n as any).w = w;
      (n as any).h = h;
      y += h + GAP;
      if (prev && tails) {
        edges.push(...joinEdges(tails, n));
        tails = null;
      } else if (prev) {
        const x1 = prev.x + prev.w / 2,
          y1 = prev.y + prev.h,
          x2 = (n as any).x + (n as any).w / 2,
          y2 = (n as any).y;
        const my = (y1 + y2) / 2;
        const hot = (n as any).state === 'running';
        edges.push({
          key: prev.key + '>' + n.key,
          d: `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2 - 6}`,
          ax: x2,
          ay: y2,
          stroke: hot ? 'var(--e-accent)' : 'var(--e-edge)',
          dash: hot ? '5 5' : '0',
          anim: hot,
        });
        const lab =
          (n as any).id === 'enhance' && (n as any).turn.brief
            ? 'brief'
            : (n as any).id === 'skills' && (n as any).turn.skills.length
              ? (n as any).turn.skills.length + ' skills'
              : (n as any).id === 'memory' && (n as any).turn.memories.length
                ? (n as any).turn.memories.length + ' memories'
                : (n as any).id === 'graph' && (n as any).turn.graphLookup
                  ? 'repo graph'
                  : prev.id === 'graph'
                    ? 'graph context'
                    : prev.id === 'skills'
                      ? 'context'
                      : '';
        if (lab) labels.push({ key: 'l' + n.key, x: (x1 + x2) / 2, y: my, text: lab });
      }
      if ((n as any).state === 'running') active = n;
      if ((n as any).id === 'skills' && (n as any).turn.skills.length)
        (n as any).turn.skills.slice(0, 4).forEach((sk: any, i: any) =>
          chips.push({
            key: n.key + ':sk' + i,
            x: (n as any).x + (n as any).w + 26,
            y: (n as any).y - 6 + i * 23,
            text: sk.name,
            tone: 'blue',
            icon: 'M12 3l2.4 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.6-.7z',
            parent: n,
          }),
        );
      if ((n as any).id === 'graph' && (n as any).turn.graphLookup)
        ((n as any).turn.graphLookup.files || []).slice(0, 4).forEach((f: any, i: any) =>
          chips.push({
            key: n.key + ':gf' + i,
            x: (n as any).x + (n as any).w + 26,
            y: (n as any).y - 6 + i * 23,
            text: String(f.path).split('/').pop(),
            tone: 'blue',
            icon: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
            parent: n,
          }),
        );
      if ((n as any).id === 'memory' && (n as any).turn.memories.length)
        (n as any).turn.memories.slice(0, 3).forEach((m: any, i: any) =>
          chips.push({
            key: n.key + ':m' + i,
            x: (n as any).x + (n as any).w + 26,
            y: (n as any).y + i * 25,
            text: truncate(m.text, 34),
            tone: 'green',
            icon: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z',
            parent: n,
          }),
        );
      if (!opts.tools && n.kind === 'node' && !(n as any).harness) {
        const list = toolMap[(n as any).id] || [];
        const groups: Record<string, any> = {};
        list.forEach((b: any) => {
          const k = toolKind(b.name);
          const g = k === 'mcp' ? 'mcp:' + b.name : k;
          const G = (groups[g] = groups[g] || { k, n: 0, run: 0, fail: 0, add: 0, del: 0, name: b.name });
          G.n++;
          if (b.state === 'running') G.run++;
          if (b.state === 'failed' || b.state === 'error') G.fail++;
          if (b.diff) {
            /* stats come from the block */
          }
        });
        Object.values(groups)
          .slice(0, 4)
          .forEach((g, i) =>
            chips.push({
              key: n.key + ':t' + i,
              x: (n as any).x + (n as any).w + 26,
              y: (n as any).y - 4 + i * 24,
              text:
                g.k === 'mcp'
                  ? `${g.name.replace(/^mcp_*/, '').replace(/__/g, ' · ')} (MCP)`
                  : `${g.n} ${(KIND_LABEL as any)[g.k][g.n === 1 ? 0 : 1]}`,
              tone: g.fail ? 'red' : g.run ? 'blue' : g.k === 'mcp' ? 'violet' : g.k === 'graph' ? 'blue' : 'grey',
              icon: ({
                read: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z',
                edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
                preview: 'M2 5h20v12H2zM8 21h8',
                cmd: 'M4 17l6-5-6-5M12 19h8',
                mcp: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
                other: 'M12 8v8M8 12h8',
                graph: GRAPH_ICON,
                ask: 'M4 5h16v11h-9l-5 4v-4H4z',
                subagent: 'M4 6v12M4 12h12M12 7l5 5-5 5',
              } as any)[g.k],
              running: !!g.run,
              parent: n,
              tool: true,
            }),
          );
      }
      nodes.push(n);
      prev = n;
      const calls = opts.tools && n.kind === 'node' && !(n as any).harness ? toolMap[(n as any).id] || [] : [];
      if (calls.length) {
        const packages = Object.fromEntries(((pkgs.get(t.id) || {}).packages || []).map((p: any) => [p.id, p]));
        const tl = layoutTools(calls, y, { turn: t, parent: n, expanded: st.eui.expandedGroups, packages, live });
        nodes.push(...tl.items);
        edges.push(...tl.edges);
        labels.push(...tl.labels);
        // only the live turn can have a running call; follow-live keeps it in view
        tl.items.forEach((it: any) => {
          if (live && it.state === 'running') focus = it;
        });
        tails = tl.tails;
        y = tl.y;
      }
    });
    // Only draw links for guidance included in the active agent request.
    if (live && active && !active.harness) {
      seq
        .filter((n: any) => n.harness && (t.prepared ? !!t.prepared[n.id] : n.id !== 'enhance'))
        .forEach((src) => {
          const x1 = (src as any).x,
            y1 = (src as any).y + (src as any).h / 2,
            x2: any = active.x,
            y2: any = active.y + active.h / 2;
          const bend = Math.min(x1, x2) - 70;
          links.push({
            key: src.key + '~' + active.key,
            d: `M${x1} ${y1} C${bend} ${y1} ${bend} ${y2} ${x2 - 4} ${y2}`,
            stroke: (src as any).id === 'memory' ? 'var(--e-green)' : 'var(--e-accent)',
          });
        });
    }
  });
  chips.forEach((c) => {
    const x1 = c.parent.x + c.parent.w,
      y1 = c.parent.y + c.parent.h / 2;
    edges.push({
      key: 'c' + c.key,
      d: `M${x1} ${y1} C${x1 + 14} ${y1} ${c.x - 14} ${c.y + 11} ${c.x} ${c.y + 11}`,
      stroke: 'var(--e-edge-soft)',
      dash: '2 4',
      anim: false,
      chip: true,
    });
  });
  const xs: any = nodes.flatMap((n) => [n.x, n.x + n.w]).concat(chips.map((c) => c.x + 190));
  const minX = Math.min(-160, ...(xs.length ? xs : [0]));
  const maxX = Math.max(160, ...(xs.length ? xs : [0]));
  return {
    nodes,
    edges,
    chips,
    labels,
    links,
    active,
    focus,
    bounds: { minX: minX - 80, maxX, minY: -20, maxY: Math.max(y, 100) },
  };
}

/**
 * What graphModel reads, as one string: turn and step states, the live run's nodes, the block count, the reducer's
 * tool version (tool events patch blocks in place), open folds and the options. Cheap next to the layout itself.
 */
const graphSig = (st?: any, s?: any, opts: { tools?: boolean } = {}) => {
  const run = s.run;
  return JSON.stringify([
    !!opts.tools,
    !!st.running,
    s.blocks.length,
    s.updatedAt,
    toolVersion(s),
    s.title,
    s.status,
    run ? [run.cpId, run.strategy, ((run.graph && run.graph.nodes) || []).map((n: any) => [n.id, n.label, n.state, n.sub])] : 0,
    (s.turns || []).map((t: any) => [
      t.id,
      t.cpId,
      t.status,
      t.verdict,
      t.ms,
      t.strategy,
      Object.entries(t.steps || {}).map(([k, x]: any) => [k, x.state, x.sub, x.ms]),
      (t.graph || []).map((n: any) => [n.id, n.label, n.state, n.sub]),
      (t.skills || []).length,
      (t.memories || []).length,
      !!t.brief,
      t.graphLookup ? (t.graphLookup.files || []).length : -1,
      t.prepared ? Object.keys(t.prepared) : 0,
    ]),
    st.eui.offsets,
    st.eui.expandedGroups || 0,
  ]);
};
const graphMemo = new WeakMap<object, { sig: string; gm: any }>();

/** graphModel, reused while nothing it reads has changed (the 1 s running tick and hover renders hit this). */
export function cachedGraphModel(st?: any, s?: any, opts: { tools?: boolean } = {}) {
  const sig = graphSig(st, s, opts);
  const hit = graphMemo.get(s);
  if (hit && hit.sig === sig) return hit.gm;
  const gm = graphModel(st, s, opts);
  graphMemo.set(s, { sig, gm });
  return gm;
}

export function nodeView(st?: any, n?: any) {
  if (n.kind === 'tool' || n.kind === 'fold' || n.kind === 'lane') return toolNodeView(st, n);
  const S = (STATE as any)[n.state] || STATE.idle;
  const sel = st.eui.sel === n.key;
  const filt = st.eui.gFilter;
  const dim =
    filt !== 'all' && ((filt === 'agents' && n.harness) || (filt === 'context' && !n.harness && n.kind === 'node'));
  const run = n.state === 'running';
  // Robots animate from the moment their node appears until it is processed, then settle into a pose;
  // hovering a finished node plays it again. Only the turn that is running can still have unprocessed nodes.
  const processed = ['done', 'failed', 'skipped', 'stopped', 'warn'].includes(n.state);
  const live = !!(st.running && n.turn && n.turn.status === 'running');
  const hovered = st.eui.hover === n.key;
  const ring =
    n.state === 'running'
      ? '0 0 0 2px var(--e-accent), 0 10px 24px -10px var(--e-accent)'
      : n.state === 'waiting'
        ? '0 0 0 2px var(--e-amber)'
        : n.state === 'failed'
          ? '0 0 0 2px var(--e-red)'
          : 'inset 0 0 0 1px var(--e-node-line)';
  return {
    key: n.key,
    isPill: n.kind === 'pill',
    isNode: n.kind === 'node',
    onClick: (ev?: any) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      st.selectNode(n.key);
    },
    onEnter: () => st.hoverNode(n.key),
    onLeave: () => st.hoverNode(null),
    left: n.x + 'px',
    top: n.y + 'px',
    width: n.w + 'px',
    height: n.h + 'px',
    title: n.title,
    sub: n.sub,
    obj: n.kind === 'pill' ? '' : (ROBOT as any)[n.id] || 'bot-worker',
    prop: (PROP as any)[n.id] || '',
    hasProp: !!(PROP as any)[n.id],
    glyph: nodeGlyph(n.id),
    propGlyph: PROP_GLYPH[(PROP as any)[n.id]] || '',
    mstate: S.m,
    mplay: hovered || (live && !processed),
    tileRing: ring,
    stateLabel: S.label,
    stateFg: S.fg,
    stateBg: S.bg,
    time: n.ms ? (n.ms < 1000 ? n.ms + 'ms' : (n.ms / 1000).toFixed(1) + 's') : '',
    hasTime: !!n.ms,
    border: sel
      ? 'var(--e-accent)'
      : run
        ? 'var(--e-accent)'
        : n.state === 'waiting'
          ? 'var(--e-amber)'
          : n.state === 'failed'
            ? 'var(--e-red)'
            : 'var(--e-node-line)',
    shadow: run
      ? '0 0 0 4px var(--e-blue-soft), var(--e-node-shadow)'
      : sel
        ? '0 0 0 3px var(--e-blue-soft), var(--e-node-shadow)'
        : 'var(--e-node-shadow)',
    tileBg: n.harness ? 'var(--e-blue-soft)' : 'radial-gradient(circle at 50% 32%, var(--e-card) 0%, var(--e-blue-soft) 74%)',
    opacity: dim ? 0.35 : 1,
    running: run,
    pillBg:
      ({
        green: 'var(--e-green)',
        blue: 'var(--e-accent)',
        red: 'var(--e-red)',
        amber: 'var(--e-amber)',
        grey: 'var(--e-text-3)',
      } as any)[n.tone] || 'var(--e-green)',
    icon: n.icon || '',
  };
}

export const KIND_ROW = {
  read: ['Reads', 'var(--e-accent)'],
  edit: ['Edits', 'var(--e-green)'],
  cmd: ['Commands', 'var(--e-amber)'],
  preview: ['Preview checks', 'var(--e-violet)'],
  mcp: ['MCP calls', 'var(--e-hot)'],
  ask: ['Questions', 'var(--e-blue)'],
  subagent: ['Subagents', 'var(--e-violet)'],
  other: ['Other', 'var(--e-text-4)'],
};

export const fmtMs = (ms?: any) =>
  !ms
    ? ''
    : ms < 1000
      ? ms + 'ms'
      : ms < 60000
        ? (ms / 1000).toFixed(1) + 's'
        : Math.floor(ms / 60000) + 'm ' + Math.round((ms % 60000) / 1000) + 's';
