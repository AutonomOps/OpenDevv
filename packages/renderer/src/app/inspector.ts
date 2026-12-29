/**
 * opendevv/app/inspector.ts
 *
 * The node inspector and the hover card: robot, status, timings, model, tool activity, files and brief; for a tool
 * call, the command it ran and a diffstat of what it changed.
 */
import { ROBOT, ROLE_SUB, STATE, truncate, usd } from './constants';
import { I } from '../classic/icons';
import { KIND_ROW, agentNode, fmtMs, nodeGlyph, toolKind } from './graph';
import { noun } from './graphLayout';
import { factChips, toolFacts, toolFailed } from './toolFacts';
import { commandLine, diffSummary } from './toolDetail';
import { MEMORY_KINDS } from '../../../harness/src/context/memory';
import type { Turn } from '../../../protocol/src/domain';
import * as H from '../../../harness/src/context';

function turnSpend(turn?: Turn) {
  if (!turn?.usage) return '—';
  const { usage, runUsage } = turn;
  if (usage.unpriced || runUsage?.unpriced) return 'Unpriced';
  const total = usage.cost + (runUsage?.cost || 0);
  return total > 0 ? 'Est. ' + usd(total) : '—';
}

/** One line of an inspector's tool list: name, main argument, duration and a state colour (rejected reads grey). */
const toolLine = (b: any, i: any) => ({
  key: b.id || i,
  name: b.name,
  arg: truncate(
    b.input && (b.input.path || b.input.command || b.input.query || b.input.url || JSON.stringify(b.input)),
    40,
  ),
  ms: b.ms ? (b.ms < 1000 ? b.ms + 'ms' : (b.ms / 1000).toFixed(1) + 's') : '',
  color: b.state === 'running' ? 'var(--e-accent)' : b.state === 'done' ? 'var(--e-green)' : toolFailed(b.state) ? 'var(--e-red)' : 'var(--e-text-4)',
  mcp: toolKind(b.name) === 'mcp',
});

/**
 * Inspector values for a tool call, a "+N" fold or a swarm worker's lane: what ran, its facts and output, and the
 * calls behind a fold or in a lane. Same shape as the agent inspector, so the hover card and the panel render it.
 */
function toolInspector(st?: any, n?: any, close?: any, empty?: any) {
  const agentRole = (n.parent && ((ROLE_SUB as any)[n.parent.id] || n.parent.title)) || 'Agent';
  if (n.kind !== 'tool') {
    const calls = n.kind === 'fold' ? n.blocks : n.calls;
    const S = (STATE as any)[n.state] || STATE.done;
    const title = n.kind === 'fold' ? `${calls.length} ${noun(n.tk, calls.length)}` : n.title;
    return {
      ...empty,
      has: true,
      hasObj: true,
      obj: n.kind === 'lane' ? 'bot-worker' : 'u-tool-call',
      // flat stand-in where WebGL cannot draw the object: a worker is an agent (as its lane card), a fold its tool calls
      glyph: n.kind === 'lane' ? I.person : I.bolt,
      mstate: S.m,
      title,
      sub: n.kind === 'lane' ? n.sub : 'Folded finished calls',
      role: n.kind === 'lane' ? `A swarm worker's calls, run in parallel with the other workers.` : `Finished calls by ${agentRole}, folded to keep the graph short.`,
      stateLabel: S.label,
      stateFg: S.fg,
      stateBg: S.bg,
      headBg: n.kind === 'lane' ? 'var(--e-violet-soft)' : 'var(--e-card-2)',
      stats: [
        { k: 'Calls', v: String(calls.length) },
        { k: 'Duration', v: fmtMs(calls.reduce((a: number, b: any) => a + (b.ms || 0), 0)) || '—' },
      ],
      rows: [{ k: 'Agent', v: n.kind === 'lane' ? n.agent : agentRole }],
      hasTools: calls.length > 0,
      toolCount: calls.length + ' tool calls',
      tools: calls.slice(-14).map(toolLine),
      onClose: close,
      onChanges: () => st.openDock('changes'),
      onTerminal: () => st.openDock('terminal'),
    };
  }
  const b = n.block;
  const f = toolFacts(b);
  const state = n.state || f.state; // a call left running by a finished turn reads stopped
  const S = (STATE as any)[state === 'rejected' ? 'skipped' : state] || STATE.idle;
  const input = b.input || {};
  const rows = [{ k: 'Tool', v: b.name }];
  if (input.command) rows.push({ k: 'Command', v: truncate(String(input.command), 160) });
  if (input.path) rows.push({ k: 'Path', v: String(input.path) });
  if (input.query || input.pattern) rows.push({ k: 'Query', v: truncate(String(input.query || input.pattern), 120) });
  factChips(f).forEach((c) => rows.push({ k: { exit: 'Exit code', range: 'Lines', matches: 'Matches', mcp: 'MCP' }[c.key] || c.key, v: c.text }));
  if (f.add != null) rows.push({ k: 'Changes', v: `+${f.add} −${f.del || 0}${b.diff && b.diff.path ? ' · ' + b.diff.path : ''}` });
  if (b.batch) rows.push({ k: 'Batch', v: String(b.batch) });
  const out = String(b.output || '');
  const path = input.path || (b.diff && b.diff.path);
  // the hover card's command line and diffstat; the diffstat leaves out a file the file chip below already names
  const cmd = commandLine(b);
  const ds = diffSummary(b, f);
  const short = path ? String(path).split('/').slice(-2).join('/') : '';
  return {
    ...empty,
    has: true,
    hasObj: true,
    obj: f.icon,
    glyph: f.glyph, // the call's transcript icon, as its graph node shows where WebGL cannot draw the glossy one
    mstate: S.m,
    title: (f.verb + ' ' + f.target).trim(),
    sub: f.detail,
    role: `A tool call by ${agentRole}.`,
    stateLabel: f.exit ? 'Exit ' + f.exit : S.label,
    stateFg: S.fg,
    stateBg: S.bg,
    headBg: toolFailed(b.state) ? 'var(--e-red-soft)' : 'var(--e-blue-soft)',
    stats: [
      { k: 'Status', v: S.label },
      { k: 'Duration', v: f.ms || (state === 'running' ? 'running' : '—') },
      { k: 'Agent', v: agentRole },
      { k: 'Kind', v: noun(f.kind, 1) },
    ],
    rows,
    hasNow: state === 'running',
    now: truncate((f.verb + ' ' + f.target).trim(), 120),
    hasPeek: !!out,
    peek: truncate(out, 240),
    hasCmd: !!cmd,
    cmd: truncate(cmd, 240),
    hasDiffSum: !!ds,
    diffAdd: ds ? ds.add : '',
    diffDel: ds ? ds.del : '',
    diffWhere: ds && ds.where !== short ? ds.where : '',
    diffBars: ds ? ds.bars : [],
    files: path
      ? [{ key: path, path: short, full: path, edited: f.kind === 'edit', bg: f.kind === 'edit' ? 'var(--e-green-soft)' : 'var(--e-chip)', fg: f.kind === 'edit' ? 'var(--e-green-ink)' : 'var(--e-text-2)', onClick: () => { st.openFile(path); st.openDock('files'); } }]
      : [],
    hasFiles: !!path,
    onClose: close,
  };
}

/** Everything known about one graph node, shared by the hover card and the inspector. Every value comes from a recorded
 * event: harness steps, the engine's node events, or the tool blocks the node's agent produced in that turn. */
export function inspector(st?: any, s?: any, gm?: any, key = st.eui.sel) {
  const n = gm.nodes.find((x: any) => x.key === key);
  if (!n) return { has: false };
  const t = n.turn || (s.turns || []).find((x: any) => n.key.startsWith(x.id + ':'));
  const S = (STATE as any)[n.state] || STATE.idle;
  const rows = [];
  const close = () => {
    st.eui.sel = null;
    st.changed();
  };
  const empty = {
    tools: [],
    skills: [],
    mems: [],
    kinds: [],
    files: [],
    hasBrief: false,
    hasSkills: false,
    hasMems: false,
    hasTools: false,
    hasKinds: false,
    hasFiles: false,
    hasNow: false,
    hasPeek: false,
    hasCmd: false,
    hasDiffSum: false,
    diffBars: [],
  };
  if (n.kind === 'tool' || n.kind === 'fold' || n.kind === 'lane') return toolInspector(st, n, close, empty);
  if (n.kind === 'pill') {
    const tt = (s.turns || []).find((x: any) => n.key.startsWith(x.id + ':'));
    const stats = [
      { k: 'Strategy', v: tt && tt.strategy ? tt.strategy[0].toUpperCase() + tt.strategy.slice(1) : '—' },
      { k: 'Mode', v: tt && tt.mode ? tt.mode[0].toUpperCase() + tt.mode.slice(1) : '—' },
      { k: 'Duration', v: (tt && fmtMs(tt.ms)) || (tt && tt.status === 'running' ? 'running' : '—') },
      { k: 'Spend', v: turnSpend(tt) },
    ];
    return {
      ...empty,
      has: true,
      hasObj: false,
      title: n.title,
      sub: n.sub,
      role: n.key.endsWith(':end')
        ? 'Where this turn ended, with the evaluator verdict when there was one.'
        : 'The request exactly as you sent it. Everything below it ran for this turn.',
      obj: '',
      stateLabel: n.key.endsWith(':end') ? n.title : 'Request',
      stateFg: 'var(--e-text-2)',
      stateBg: 'var(--e-chip)',
      headBg: 'var(--e-card-2)',
      stats,
      rows: [{ k: 'Request', v: (tt && tt.text) || n.sub }],
      hasPeek: !!(tt && tt.text),
      peek: truncate(tt && tt.text, 220),
      onClose: close,
    };
  }
  rows.push({ k: 'Agent', v: (ROLE_SUB as any)[n.id] || n.title }, { k: 'Status', v: S.label });
  if (n.ms) rows.push({ k: 'Duration', v: (n.ms / 1000).toFixed(1) + 's' });
  if (t && t.model)
    rows.push({
      k: 'Model',
      v:
        ((H.MODEL_LABEL as any)[t.model] || t.model) +
        (t.fallback ? ` (asked for ${(H.MODEL_LABEL as any)[t.fallback] || t.fallback})` : ''),
    });
  if (n.id === 'enhance' && t.usage && (t.usage.in || t.usage.out))
    rows.push({
      k: 'Tokens',
      v: `${t.usage.estimated ? '≈ ' : ''}${t.usage.in.toLocaleString()} in · ${t.usage.out.toLocaleString()} out · ${t.usage.unpriced ? 'Unpriced' : t.usage.cost ? 'Est. ' + usd(t.usage.cost) : '—'}`,
    });
  const tools = [];
  let cur = null;
  if (!n.harness)
    for (const b of s.blocks) {
      if (b.type === 'user') {
        cur = b.cpId;
        continue;
      }
      if (
        cur === (t && t.cpId) &&
        b.type === 'tool' &&
        (agentNode(b.agent, t.strategy) || agentNode(b.parent, t.strategy) || 'agent') === n.id &&
        toolKind(b.name) !== 'todo'
      )
        tools.push(b);
    }
  const brief = n.id === 'enhance' && t.brief;
  const workflow = n.id === 'workflow' && t.workflow;
  const method = n.id === 'method' && t.method;
  const section = t?.prepared?.[n.id];
  const included = section?.text.length ?? 0;
  const shortened = section && included < section.originalLength;
  // tool activity: counts per kind (bars) and the files this agent touched, edits first
  const kc: Record<string, any> = {};
  tools.forEach((b) => {
    const k = toolKind(b.name);
    kc[k] = (kc[k] || 0) + 1;
  });
  const kmax = Math.max(1, ...Object.values(kc));
  const kinds = Object.entries(kc)
    .filter(([k]: any) => (KIND_ROW as any)[k])
    .sort((a, b) => b[1] - a[1])
    .map(([k, c]: any) => ({
      key: k,
      label: (KIND_ROW as any)[k][0],
      color: (KIND_ROW as any)[k][1],
      n: String(c),
      pct: Math.round((c / kmax) * 100) + '%',
    }));
  const fmap = new Map();
  tools.forEach((b) => {
    const p = b.input && b.input.path;
    if (!p) return;
    const ed = toolKind(b.name) === 'edit';
    if (!fmap.has(p) || ed) fmap.set(p, ed);
  });
  const files = [...fmap.entries()]
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 8)
    .map(([p, ed]: any) => ({
      key: p,
      path: p.split('/').slice(-2).join('/'),
      full: p,
      edited: ed,
      bg: ed ? 'var(--e-green-soft)' : 'var(--e-chip)',
      fg: ed ? 'var(--e-green-ink)' : 'var(--e-text-2)',
      onClick: () => {
        st.openFile(p);
        st.openDock('files');
      },
    }));
  const lastTool = tools[tools.length - 1];
  // engine nodes carry no duration of their own: use the span of the agent's recorded tool calls
  const spanMs =
    !n.ms && tools.length && tools[0].at && lastTool.at
      ? Math.max(0, lastTool.at + (lastTool.ms || 0) - tools[0].at)
      : 0;
  const nMs = n.ms || spanMs;
  const now =
    n.state === 'running' && lastTool
      ? `${lastTool.name.replace(/^mcp__/, 'MCP ')} ${truncate(lastTool.input && (lastTool.input.path || lastTool.input.command || lastTool.input.query || ''), 60)}`
      : n.sub;
  const stats = [
    { k: 'Status', v: S.label },
    { k: 'Duration', v: fmtMs(nMs) || (n.state === 'running' ? 'running' : '—') },
    { k: 'Model', v: t && t.model ? (H.MODEL_LABEL as any)[t.model] || t.model : '—' },
    {
      k: n.harness ? 'Preparation' : 'Tool calls',
      v: n.harness
        ? n.id === 'skills'
          ? (t.skills || []).length + ' skills'
          : n.id === 'memory'
            ? (t.memories || []).length + ' memories'
            : n.id === 'enhance' ? 'Model request' : 'Local lookup'
        : String(tools.length),
    },
  ];
  const peek = brief
    ? truncate(brief.enhanced, 240)
    : n.id === 'skills' && t.skills.length
      ? t.skills.map((k: any) => k.name).join(' · ')
      : n.id === 'memory' && t.memories.length
        ? truncate(t.memories.map((m: any) => m.text).join(' · '), 220)
        : n.id === 'graph' && t && t.graphLookup
          ? truncate(t.graphLookup.files.map((f: any) => f.path).join(' · '), 240)
          : workflow ? workflow.name : method ? method.name : '';
  return {
    ...empty,
    has: true,
    preparationId: n.harness ? n.id : undefined,
    hasSection: !!section,
    sectionText: section?.text || '',
    sectionLabel: shortened
      ? `Shortened · ${included.toLocaleString()} of ${section.originalLength.toLocaleString()} characters`
      : `Included · ${included.toLocaleString()} characters`,
    omitted: n.harness && n.id !== 'enhance' && !!t.prepared && !section,
    omittedReason: n.sub,
    hasMethod: !!method,
    methodName: method?.name,
    methodWhy: method ? (method.pinned ? 'Pinned in Settings' : `Matched · ${method.why}`) : '',
    methodText: method?.instructions,
    methodBasis: method?.basis,
    methodUrl: method?.url,
    hasWorkflow: !!workflow,
    workflowName: workflow?.name,
    workflowSource: workflow?.source === 'saved' ? 'Trusted in this workspace' : 'Built-in guide',
    workflowWhy: workflow ? workflow.why.join(', ') : '',
    workflowText: workflow?.instructions,
    hasObj: true,
    title: n.title,
    sub: n.sub,
    role: (ROLE_SUB as any)[n.id] || n.sub || '',
    obj: (ROBOT as any)[n.id] || 'bot-worker',
    glyph: nodeGlyph(n.id), // the step's flat glyph, as its graph node shows where WebGL cannot draw the robot
    mstate: S.m,
    stateLabel: S.label,
    stateFg: S.fg,
    stateBg: S.bg,
    rows: n.harness ? rows.filter(row => row.k === 'Tokens') : rows,
    onClose: close,
    headBg: 'var(--e-blue-soft)',
    /* OpenDevv-Graph lookup step: what it found and a way back into the overlay */
    isGraph: n.id === 'graph' && !!(t && t.graphLookup),
    graphFiles: n.id === 'graph' && t && t.graphLookup ? t.graphLookup.files.slice(0, 8).map((f: any) => ({ key: f.path, path: f.path, why: f.why })) : [],
    graphSyms: n.id === 'graph' && t && t.graphLookup ? t.graphLookup.symbols.slice(0, 8).map((x: any) => ({ key: x.id, name: x.name, kind: x.kind, where: `${x.file.split('/').pop()}:${x.line}` })) : [],
    graphNote: n.id === 'graph' && t && t.graphLookup ? `${t.graphLookup.lit.length} nodes lit in ${t.graphLookup.ms} ms · ${t.graphLookup.processes.length} flows · terms: ${t.graphLookup.terms.slice(0, 8).join(' ')}` : '',
    onOpenGraph: () => st.openGraph && st.openGraph(t ? t.id : null, 'lookup'),
    stats,
    kinds,
    hasKinds: kinds.length > 0,
    files,
    hasFiles: files.length > 0,
    now: truncate(now, 120),
    hasNow: !!now && n.state === 'running',
    peek,
    hasPeek: !!peek,
    onChanges: () => st.openDock('changes'),
    onTerminal: () => st.openDock('terminal'),
    hasTools: tools.length > 0,
    toolCount: tools.length + ' tool calls',
    tools: tools.slice(-14).map(toolLine),
    hasBrief: !!brief,
    brief: brief
      ? {
          title: brief.title,
          goal: brief.goal,
          enhanced: brief.enhanced,
          acceptance: (brief.acceptance || []).map((a: any, i: any) => ({ key: i, text: a })),
          stack: brief.stack || '',
          hasStack: !!brief.stack,
          fallback: !!brief.fallback,
        }
      : {},
    hasSkills: n.id === 'skills' && t.skills.length > 0,
    skills:
      n.id === 'skills'
        ? t.skills.map((k: any) => ({
            key: k.id,
            name: k.name,
            owner: k.owner,
            desc: truncate(k.desc, 130),
            url: k.url,
            category: k.category,
            why: (k.why || []).join(', ') || 'preferred skill',
            loaded: t.prepared ? (section ? 'Local playbook' : 'Omitted') : 'Recorded skill',
          }))
        : [],
    hasMems: n.id === 'memory' && t.memories.length > 0,
    mems:
      n.id === 'memory'
        ? t.memories.map((m: any) => ({ key: m.id, kind: (H.MEMORY_KINDS as any)[m.kind] || m.kind, text: m.text }))
        : [],
  };
}

/** Hover card: the inspector's data, placed beside the hovered node in canvas coordinates (right, else left, else below). */
export function hoverCard(st?: any, s?: any, gm?: any, n?: any, g?: any) {
  const d = inspector(st, s, gm, n.key);
  if (!d.has) return { has: false };
  const W = 316;
  const nx = n.x * g.z + g.x0,
    ny = n.y * g.z + g.y0,
    nw = n.w * g.z,
    nh = n.h * g.z;
  let left, top;
  if (nx + nw + 14 + W <= g.box.width - 8) {
    left = nx + nw + 14;
    top = ny - 8;
  } else if (nx - 14 - W >= 8) {
    left = nx - 14 - W;
    top = ny - 8;
  } else {
    left = Math.max(8, Math.min(g.box.width - W - 8, nx + nw / 2 - W / 2));
    top = ny + nh + 10;
  }
  return { ...d, left: left + 'px', top: Math.max(6, top) + 'px', width: W + 'px' };
}
