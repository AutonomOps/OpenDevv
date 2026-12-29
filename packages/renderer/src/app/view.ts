/**
 * opendevv/app/view.ts
 *
 * buildOpenDevvView(store): every value the OpenDevv template binds to, on top of the OpenDevv-v0 view.
 */
import { buildView } from '../classic/buildView';
import { DOCK, PAGES, PREPARATION_STEPS, PROP, ROBOT, STATE, truncate, WB_TABS } from './constants';
import { GRAPH_ICON, cachedGraphModel, fmtMs, nodeGlyph, nodeView, pageIcon, toolKind } from './graph';
import { I } from '../classic/icons';
import { BOT_GLYPH, objectColor } from '../../../runtime/src/shared/flat3d';
import { hoverCard, inspector } from './inspector';
import { toolRows } from './toolFacts';
import { MEMORY_KINDS } from '../../../harness/src/context/memory';
import { fmtUsd } from '../../../harness/src/context/savings';
import { PROVIDERS, providerById } from '../../../providers/src/providers';
import { fetchOriginalSkill, matchSkills } from '../../../harness/src/context/skills';
import { skillDocView } from './skillDoc';
import { extrasView } from './extras';
import * as H from '../../../harness/src/context';

import { testsSection } from './views/tests';
import { assetsSection } from './views/assets';
import { skillsSection } from './views/skills';
import { mcpCatalogSection } from './views/mcpCatalog';
import { liveChip, liveSummary } from './views/mcpCatalogModel';
import { memorySection } from './views/memory';
import { connectSection } from './views/connect';
import { harnessStripSection } from './views/harnessStrip';
import { graphOverlaySection } from './views/graphOverlay';
import { strategySection } from './views/strategies';
import { verifySettingsSection } from './views/verifySettings';
import { askCodeSection } from './views/askcode';
import { layoutSection, previewRect, shellGeometry } from './views/layout';
import { approvalCards } from './views/approvals';
import { transcriptSection } from './views/transcript';
import { agentLanesSection } from './views/agentLanes';
import type { ViewCtx } from './views/ctx';

/**
 * Flat stand-ins for the page's fixed 3D objects, which Mascot draws where WebGL cannot draw them (shared/flat3d.ts):
 * the OpenDevv-Graph radar takes the graph glyph, the library heroes their page's icon, the QA robot the bot glyph in
 * its collection colour (read on every render, as the kit scripts that publish it may still be loading on the first).
 */
export const flatObjects = () => ({
  graph: GRAPH_ICON,
  skills: pageIcon('skills'),
  memory: pageIcon('memory'),
  mcp: pageIcon('mcp'),
  bot: BOT_GLYPH,
  qaColor: objectColor('bot-qa-engineer'),
});

export function buildOpenDevvView(st?: any) {
  const v = buildView(st);
  const s = st.session;
  const e = st.eui;
  const R = st.React;
  const page = e.page;
  const dark = st.resolvedTheme() === 'dark';
  // Rail buttons. Settings is pinned to the bottom of the rail, under the light/dark switch.
  const railItem = (p: { id: string; label: string; icon: string }) => ({
    key: p.id,
    label: p.label,
    icon: p.icon,
    onClick: () => st.goE(p.id),
    on: page === p.id,
    bg: page === p.id ? 'var(--e-rail-on)' : 'transparent',
    fg: page === p.id ? 'var(--e-accent)' : 'var(--e-text-3)',
    shadow: page === p.id ? 'var(--e-rail-on-shadow)' : 'none',
  });
  const settingsPage = PAGES.find((p) => p.id === 'settings');
  const out: Record<string, any> = Object.assign(v, {
    isDark: dark,
    onTheme: (ev?: any) => st.toggleTheme(ev),
    // sun in dark mode (switches to light), moon in light mode
    themeIcon: dark ? 'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    themeLabel: dark ? 'Switch to light theme' : 'Switch to dark theme',
    rail: PAGES.filter((p) => p.id !== 'settings').map(railItem),
    railSettings: settingsPage ? railItem(settingsPage) : { key: 'settings', label: 'Settings', icon: '', onClick: () => st.goE('settings'), bg: 'transparent', fg: 'var(--e-text-3)', shadow: 'none' },
    pgHome: page === 'home',
    pgCodeE: page === 'code',
    pgAssets: page === 'assets',
    pgSkills: page === 'skills',
    pgMemory: page === 'memory',
    pgSettingsE: page === 'settings',
    pgMcpE: page === 'mcp',
    pageTitle: (PAGES.find((p) => p.id === page) || PAGES[1]).label,
    projectsOpen: e.projectsOpen,
    toggleProjects: () => st.toggleExplorer(),
    projChevron: e.projectsOpen ? 'rotate(90deg)' : 'none',
    // the explorer's placement (pj*) and the rail width come from views/layout.ts, after extrasView
    homeMascot: window.innerHeight < 700 ? '84px' : '150px',
    // OpenDevv's mascot (home, empty graph, Extras hub): the Orchestrator unless the 3D Studio picked another asset
    // (the kit scripts may still be loading on the first render, so the id is checked by its shape, not against X3G.defs)
    appMascotObj: (() => { try { const id = localStorage.getItem('opendevv.mascot.app') || ''; return /^(bot|u|gx)-[a-z0-9-]+$/.test(id) ? id : 'bot-orchestrator'; } catch { return 'bot-orchestrator'; } })(),
    flat: flatObjects(), // what the fixed 3D objects show where WebGL cannot draw them
    homeTall: window.innerHeight >= 700, // short windows: smaller mascot, no intro paragraph, so the hero fits above the pinned composer
    previewOpacity: 1,
    previewEvents: 'auto',
  });
  connectSection({ st, s, e, v, out, page, dark, R });
  const rs = st.runSettings();
  /* kpis */
  const turns = (s && s.turns) || [];
  const last = turns[turns.length - 1];
  const allNodes = turns
    .flatMap((t: any) => (t === last && st.running && s.run ? s.run.graph.nodes : t.graph || []))
    .filter((n: any) => n.id !== 'input' && n.id !== 'done');
  const toolsN = s ? s.blocks.filter((b: any) => b.type === 'tool').length : 0;
  const mcpN = s ? s.blocks.filter((b: any) => b.type === 'tool' && toolKind(b.name) === 'mcp').length : 0;
  const u = s ? s.usage : { in: 0, out: 0, cost: 0 };
  const hasUsage = u.in + u.out > 0;
  const priced = hasUsage && !u.unpriced && Number.isFinite(u.cost) && u.cost > 0;
  out.showKpis = (typeof window !== 'undefined' ? window.innerHeight : 900) >= 760;
  out.kpis = [
    {
      key: 'a',
      label: 'Agents',
      value: String(allNodes.length),
      unit: '',
      delta: allNodes.filter((n: any) => n.state === 'running').length
        ? allNodes.filter((n: any) => n.state === 'running').length + ' active'
        : 'idle',
      dFg: 'var(--e-blue-ink)',
      dBg: 'var(--e-blue-soft)',
      sub: `${turns.length} turn${turns.length === 1 ? '' : 's'} in this session`,
      obj: 'bot-orchestrator',
      // each card's flat glyph, drawn in its delta chip's colour where WebGL cannot draw the card's object
      glyph: BOT_GLYPH,
    },
    {
      key: 't',
      label: 'Tool calls',
      value: String(toolsN),
      unit: '',
      // connected MCP servers and their tools in this workspace; the session's MCP calls as the secondary line
      delta: liveChip(liveSummary(st.mcp, st.mcpLive, st.ws && st.ws.id)),
      dFg: 'var(--e-violet-ink)',
      dBg: 'var(--e-violet-soft)',
      sub: mcpN ? `${mcpN} MCP ${mcpN === 1 ? 'call' : 'calls'} in this session` : 'reads, edits, checks and commands',
      obj: 'u-tool-call',
      glyph: I.bolt,
    },
    {
      key: 'f',
      label: 'Files changed',
      value: String((v.changes || []).length),
      unit: '',
      delta: v.hasChanges ? 'unshipped' : 'clean',
      dFg: v.hasChanges ? 'var(--e-amber-ink)' : 'var(--e-green-ink)',
      dBg: v.hasChanges ? 'var(--e-amber-soft)' : 'var(--e-green-soft)',
      sub: st.ws ? st.ws.name : '',
      obj: 'u-braces',
      glyph: I.diff,
    },
    {
      key: 's',
      label: 'Spend',
      value: priced ? fmtUsd(u.cost) : '—',
      unit: '',
      delta: priced ? 'estimate' : hasUsage ? 'unpriced' : 'no usage',
      dFg: 'var(--e-blue-ink)',
      dBg: 'var(--e-blue-soft)',
      sub: hasUsage ? (u.estimated ? 'Estimated' : 'Reported') + ' tokens · ' + (u.in + u.out).toLocaleString() : 'Completed runs',
      obj: 'u-token-coins',
      glyph: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', // a dollar sign (Lucide), as the landing page's coins
    },
  ];
  /* graph: one fixed fit-to-width layout scaled to the canvas; the canvas scrolls vertically, and sideways only when
     tool lanes are wider than the canvas at the smallest scale */
  const el = st.liveGraphEl();
  const box = el ? { width: el.clientWidth, height: el.clientHeight } : { width: 720, height: 560 };
  // narrow canvas: side chips would force the column below a readable scale, so drop them (hover and the inspector list every call)
  const narrowG = box.width < 520;
  // tool calls are graph nodes unless the "Compact graph" setting keeps them as chips; a narrow canvas behaves as before
  const compactG = !!(st.es && st.es.compactGraph);
  // a shallow copy: the trimming below must not reach the memoised model
  const gm: Record<string, any> = s
    ? { ...cachedGraphModel(st, s, { tools: !compactG && !narrowG }) }
    : { nodes: [], edges: [], chips: [], labels: [], links: [], bounds: { minX: -200, maxX: 200, minY: 0, maxY: 100 } };
  if (narrowG) {
    gm.chips = [];
    gm.edges = gm.edges.filter((x: any) => !x.chip);
  }
  const xs = gm.nodes
    .flatMap((n: any) => [n.x, n.x + n.w])
    .concat(gm.chips.map((c: any) => c.x + Math.min(210, 30 + String(c.text).length * 6.4)));
  if (gm.links.length && gm.nodes.length) xs.push(Math.min(...gm.nodes.map((n: any) => n.x)) - 74);
  const minX = xs.length ? Math.min(...xs) : -160,
    maxX = xs.length ? Math.max(...xs) : 160;
  const minY = -14,
    maxY = gm.bounds.maxY;
  const PADX = 22,
    PADT = 26,
    PADB = 92;
  const z = Math.max(0.72, Math.min(1.3, (box.width - PADX * 2) / Math.max(1, maxX - minX)));
  const x0 = Math.max(PADX, (box.width - (maxX - minX) * z) / 2) - minX * z,
    y0 = PADT - minY * z;
  e.zoom = z;
  e.gY0 = y0;
  out.gRef = st.gRefCb;
  out.gTransform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px) scale(${z.toFixed(4)})`;
  out.gStageH = Math.max(box.height, (maxY - minY) * z + PADT + PADB) + 'px';
  // lanes wider than the canvas at the smallest scale scroll sideways; everything else keeps the fixed fit
  const wideG = !narrowG && (maxX - minX) * z + PADX * 2 > box.width + 1;
  out.gOverflowX = wideG ? 'auto' : 'hidden';
  out.gStageW = wideG ? Math.ceil((maxX - minX) * z + PADX * 2) + 'px' : '100%';
  out.onCompactGraph = () => st.setE('compactGraph', !compactG);
  out.compactPressed = compactG;
  out.compactBg = compactG ? 'var(--e-blue-soft)' : 'transparent';
  out.compactFg = compactG ? 'var(--e-blue-ink)' : 'var(--e-text-2)';
  // follow live: bring the running tool call (else the running, else the newest node) to ~38 % of the canvas height,
  // once per change of the active node
  const fNode = gm.focus || gm.active || gm.nodes[gm.nodes.length - 1];
  const fKey = fNode ? fNode.key + '#' + gm.nodes.length : '';
  if (e.follow && fNode && el && fKey !== st.lastFollowKey) {
    st.lastFollowKey = fKey;
    const top = Math.max(0, fNode.y * z + y0 - box.height * 0.38);
    const smooth = !!st.followedOnce;
    st.followedOnce = true;
    requestAnimationFrame(() => {
      const g = st.liveGraphEl();
      if (g) g.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    });
  }
  out.onGScroll = () => st.onGScroll();
  // dragging the canvas's scrollbar pauses follow-live like the wheel does: a press on the scroller itself, not on the
  // stage it holds (the stage fills the whole scroll area, so only the scrollbar is left to press)
  out.onGBar = (ev?: any) => {
    if (ev && ev.target === ev.currentTarget) st.onGScroll();
  };
  out.onFollow = () => st.followLive();
  out.followBg = e.follow ? 'var(--e-accent)' : 'var(--e-card)';
  out.followFg = e.follow ? 'var(--e-on-accent)' : 'var(--e-text-2)';
  out.followLabel = e.follow ? 'Following live' : 'Follow live';
  // windowed rendering: a long graph mounts only what lies within a screen of the visible part of the canvas, so
  // hundreds of tool nodes do not each keep a card and a 3D canvas mounted; the stage keeps its full height
  const WINDOW_AT = 80;
  const windowed = gm.nodes.length > WINDOW_AT && !!el;
  const winH = box.height / z;
  const winTop = el ? (el.scrollTop - y0) / z : 0;
  const inView = (a: number, b: number) => !windowed || (b >= winTop - winH && a <= winTop + 2 * winH);
  // re-render when the scroll crosses a half-screen band, not on every scroll event
  out.onGPos = () => {
    if (!windowed) return;
    const g = st.liveGraphEl();
    const band = g ? Math.round(g.scrollTop / Math.max(1, box.height / 2)) : 0;
    if (band !== e.gBand) {
      e.gBand = band;
      st.changed();
    }
  };
  const hv = e.hover && !e.sel && gm.nodes.find((n: any) => n.key === e.hover);
  out.hov = hv && s ? hoverCard(st, s, gm, hv, { z, x0, y0, box }) : { has: false };
  out.gNodes = gm.nodes.filter((n: any) => inView(n.y, n.y + n.h)).map((n: any) => nodeView(st, n));
  const vEdges = gm.edges.filter((x: any) => x.chip || inView(x.top ?? x.ay - 160, x.bottom ?? x.ay));
  out.gEdges = vEdges.map((x: any) => ({
    key: x.key,
    d: x.d,
    stroke: x.stroke,
    dash: x.dash,
    width: x.chip ? 1.2 : 1.6,
    animCss: x.anim ? 'opendevv-dash 0.9s linear infinite' : 'none',
  }));
  out.gArrows = vEdges
    .filter((x: any) => !x.chip && !x.noArrow)
    .map((x: any) => ({
      key: 'a' + x.key,
      d: `M${x.ax - 4.5} ${x.ay - 7} L${x.ax} ${x.ay - 1} L${x.ax + 4.5} ${x.ay - 7}`,
      stroke: x.stroke,
    }));
  out.gLinks = gm.links;
  out.hasLinks = gm.links.length > 0;
  out.gChips = gm.chips.filter((c: any) => inView(c.y, c.y + 22)).map((c: any) => ({
    key: c.key,
    left: c.x + 'px',
    top: c.y + 'px',
    text: c.text,
    icon: c.icon,
    onClick: () => st.selectNode(c.parent.key),
    onEnter: () => st.hoverNode(c.parent.key),
    onLeave: () => st.hoverNode(null),
    bg: ({
      violet: 'var(--e-violet-soft)',
      green: 'var(--e-green-soft)',
      blue: 'var(--e-blue-soft)',
      red: 'var(--e-red-soft)',
      grey: 'var(--e-card)',
    } as any)[c.tone],
    fg: ({
      violet: 'var(--e-violet-ink)',
      green: 'var(--e-green-ink)',
      blue: 'var(--e-blue-ink)',
      red: 'var(--e-red-ink)',
      grey: 'var(--e-text-2)',
    } as any)[c.tone],
    running: !!c.running,
  }));
  // label pills: neutral on agent edges, toned on tool connectors ("3 parallel reads", "exit 1", "approved")
  const tone: Record<string, string[]> = {
    grey: ['var(--e-card)', 'var(--e-text-2)', 'var(--e-line)'],
    blue: ['var(--e-blue-soft)', 'var(--e-blue-ink)', 'transparent'],
    violet: ['var(--e-violet-soft)', 'var(--e-violet-ink)', 'transparent'],
    green: ['var(--e-green-soft)', 'var(--e-green-ink)', 'transparent'],
    red: ['var(--e-red-soft)', 'var(--e-red-ink)', 'transparent'],
  };
  out.gLabels = gm.labels.filter((l: any) => inView(l.y - 11, l.y + 11)).map((l: any) => {
    const [bg, fg, line] = tone[l.tone] || tone.grey;
    return { key: l.key, left: l.x + 'px', top: l.y + 'px', text: l.text, bg, fg, line };
  });
  out.gEmpty = gm.nodes.length === 0;
  out.gHas = gm.nodes.length > 0;
  // tool groups are the agents' tool chips (compact graph); with tool nodes the pill counts the calls, folded ones too
  const toolGroups = gm.chips.filter((c: any) => c.tool).length;
  const toolCalls = gm.nodes.reduce((a: number, n: any) => a + (n.kind === 'tool' ? 1 : n.kind === 'fold' && !n.open ? n.blocks.length : 0), 0);
  out.gSummary = gm.nodes.length
    ? `${gm.nodes.filter((n: any) => n.kind === 'node').length} steps · ${
        toolCalls
          ? toolCalls + (toolCalls === 1 ? ' tool call' : ' tool calls')
          : toolGroups
            ? toolGroups + (toolGroups === 1 ? ' tool group' : ' tool groups')
            : 'hover a step for details'
      }`
    : '';
  out.gFilters = [
    ['all', 'All'],
    ['agents', 'Agents'],
    ['context', 'Harness'],
  ].map(([id, label]: any) => ({
    key: id,
    label,
    bg: e.gFilter === id ? 'var(--e-card)' : 'transparent',
    fg: e.gFilter === id ? 'var(--e-text)' : 'var(--e-text-3)',
    shadow: e.gFilter === id ? 'var(--e-node-shadow)' : 'none',
    onClick: () => {
      e.gFilter = id;
      st.changed();
    },
  }));
  out.gRunning = st.running;
  out.gGlow = R.createElement('div', {
    key: 'glow',
    'aria-hidden': 'true',
    style: {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '160%',
      aspectRatio: '1',
      transform: 'translate(-50%,-50%)',
      background:
        'conic-gradient(from 0deg, transparent 0 62%, var(--e-hot) 72%, #FF9A62 80%, var(--e-hot) 88%, transparent 96%)',
      animation: st.running ? 'opendevv-spin 3.2s linear infinite' : 'none',
      opacity: st.running ? 1 : 0,
      transition: 'opacity .4s',
    },
  });
  out.insp = s ? inspector(st, s, gm) : { has: false };
  /* the pre-step card inside the activity stream */
  if (s)
    s.blocks.forEach((raw: any, i: any) => {
      if (raw.type !== 'pre') return;
      const t = (s.turns || []).find((x: any) => x.id === raw.turnId);
      const vb = v.blocks[i];
      if (!t || !vb) return;
      const ex = st.ui.expanded[raw.id] !== false;
      Object.assign(vb, {
        isPre: true,
        preOpen: ex,
        onTogglePre: () => {
          st.ui.expanded[raw.id] = !ex;
          st.changed();
        },
        preChevron: ex ? 'rotate(180deg)' : 'none',
        preSteps: PREPARATION_STEPS
          .filter((id) => t.steps[id])
          .map((id) => {
            const x = t.steps[id];
            const S = (STATE as any)[x.state] || STATE.idle;
            return {
              key: id,
              label: { memory: 'Memory', enhance: 'Enhance', graph: 'Graph', method: 'Method', skills: 'Skills', workflow: 'Workflow' }[id],
              onInspect: () => st.selectNode(t.id + ':' + id),
              active: e.sel === t.id + ':' + id,
              sub: x.sub || '',
              fg: S.fg,
              bg: S.bg,
              state: S.label,
              running: x.state === 'running',
              obj: (PROP as any)[id],
              glyph: nodeGlyph(id), // drawn where WebGL cannot draw the prop: the step's glyph, as on its graph node
              mstate: x.state === 'running' ? 'running' : 'idle',
            };
          }),
        hasBrief: !!t.brief,
        briefTitle: t.brief ? t.brief.title : '',
        briefText: t.brief ? t.brief.enhanced : '',
        briefAcc: t.brief ? (t.brief.acceptance || []).map((a: any, k: any) => ({ key: k, text: a })) : [],
        briefFallback: !!(t.brief && t.brief.fallback),
        fallbackNote: t.fallback
          ? `This run used ${(H.MODEL_LABEL as any)[t.model] || t.model}.`
          : '',
        hasFallback: !!t.fallback,
        preSkills: t.skills.map((k: any) => ({ key: k.id, name: k.name, owner: k.owner, category: k.category, url: k.url })),
        hasPreSkills: t.skills.length > 0,
        preMems: t.memories.map((m: any) => ({ key: m.id, text: truncate(m.text, 80) })),
        hasPreMems: t.memories.length > 0,
        learned: (t.learned || []).map((x: any, k: any) => ({ key: k, text: truncate(x, 90) })),
        hasLearned: !!(t.learned && t.learned.length),
      });
    });
  /* tool rows: fact chips, failed calls under either state name, and a link to each call's graph node */
  if (s) toolRows(st, s, v.blocks, gm);
  if (s) approvalCards(st, s, v.blocks);
  // KPI cards open where each number comes from
  const kpiGo = {
    a: () => {
      const n = gm.active || gm.nodes.find((x: any) => x.kind === 'node');
      if (n) st.selectNode(n.key);
    },
    t: () => st.openDock('terminal'),
    f: () => st.openDock('changes'),
    s: () => st.openDock('harness'),
  };
  out.kpis = out.kpis.map((k: any) => ({ ...k, onClick: (kpiGo as any)[k.key] }));
  const ctx: ViewCtx = { st, s, e, v, out, page, dark, R, turns };
  transcriptSection(ctx);
  agentLanesSection(ctx);
  testsSection(ctx);
  /* fisheye dock */
  const counts = {
    preview: (st.preview.logs || []).filter((l: any) => /error/i.test(String(l.level || l.type || l.kind || ''))).length,
    files: 0,
    changes: (v.changes || []).length,
    tests: ctx.failN || 0,
    harness: s && s.run && s.run.scores ? s.run.scores.length : 0,
    terminal: toolsN,
  };
  out.dockItems = DOCK.map((d, i) => {
    const cy = 30 + i * 58;
    const dist = e.dockY == null ? 999 : Math.abs(e.dockY - cy);
    const sc2 = 1 + 0.42 * Math.exp(-((dist / 52) ** 2));
    return {
      key: d.id,
      label: d.label,
      icon: d.icon,
      onClick: () => st.openDock(d.id),
      scale: `scale(${sc2.toFixed(3)})`,
      shift: `${-(sc2 - 1) * 26}px`,
      active: e.dock === d.id,
      bg: e.dock === d.id ? 'var(--e-accent)' : 'var(--e-card)',
      fg: e.dock === d.id ? '#fff' : 'var(--e-text-2)',
      showLabel: dist < 30,
      badge: (counts as any)[d.id] ? String((counts as any)[d.id]) : '',
      hasBadge: !!(counts as any)[d.id] && d.id !== 'terminal',
    };
  });
  out.onDockMove = (ev?: any) => {
    const r = ev.currentTarget.getBoundingClientRect();
    e.dockY = ev.clientY - r.top;
    st.changed();
  };
  out.onDockLeave = () => {
    e.dockY = null;
    st.changed();
  };
  out.dockOpen = !!e.dock && page === 'code';
  out.dockTitle = e.dock ? WB_TABS.find((d) => d.id === e.dock)!.label : '';
  out.onDockClose = () => st.closePane('workbench');
  out.tPreviewE = out.dockOpen && e.dock === 'preview';
  /* single preview surface: panel when the Preview tool is open, floating card otherwise */
  const hasPreview =
    !!(st.preview && (st.preview.html || st.preview.entry)) ||
    (st.ws && st.ws.kind === 'cloud' && st.ws.has && st.ws.has('index.html'));
  const W = typeof window !== 'undefined' ? window.innerWidth : 1440,
    Hh = typeof window !== 'undefined' ? window.innerHeight : 900;
  let pv;
  // the panel rect comes from the shell geometry (views/layout.ts), shared with the workbench itself
  const geo = shellGeometry(st);
  if (out.tPreviewE) pv = { ...previewRect(geo), mode: 'panel' };
  // Smart preview. The floating card opens by itself only while the agent checks its work in the preview
  // (check_preview / run_in_preview running, then PREVIEW_LINGER_MS so the result can be seen), or when the user opened
  // it from the Preview pill. The rest of the time the preview waits behind the pill instead of popping up mid-run.
  // Minimising or closing it during a run keeps it folded for the rest of that run; the next run's checks show it again.
  const runId = (s && s.run && s.run.id) || '';
  const checking = !!(st.preview && ((st.preview.checks || 0) > 0 || Date.now() < (st.preview.showUntil || 0)));
  const snoozed = !!runId && e.floatSnooze === runId;
  const floatOn = page === 'code' && hasPreview && !out.tPreviewE && (!!e.floatWant || (checking && !snoozed));
  if (out.tPreviewE) {
    /* handled above */
  } else if (floatOn) {
    // a dragged card keeps its spot but stays inside the window after a resize
    const f = e.float
      ? {
          ...e.float,
          x: Math.max(8, Math.min(e.float.x, W - e.float.w - 8)),
          y: Math.max(8, Math.min(e.float.y, Hh - e.float.h - 8)),
        }
      : st.floatRect();
    pv = f ? { ...f, mode: 'float' } : { x: W - 2, y: Hh - 2, w: 1, h: 1, mode: 'hidden' };
  } else pv = { x: W - 2, y: Hh - 2, w: 1, h: 1, mode: 'hidden' };
  out.pvLeft = pv.x + 'px';
  out.pvTop = pv.y + 'px';
  out.pvW = pv.w + 'px';
  out.pvH = pv.h + 'px';
  out.pvVis = pv.mode === 'hidden' ? 'hidden' : 'visible';
  // An agent's check sees its page at the viewport it asked for (preview.ts PreviewHost.viewport), whatever the size of
  // this card or panel, folded included: the frame takes that size and is scaled down to fit the box (eui.pvBox), so
  // the person sees the whole page the agent checks. Pages the live preview loads keep the frame's own size and device.
  const vp = st.previewHost && st.previewHost.viewport;
  const fit = vp && e.pvBox ? Math.min(1, e.pvBox.w / vp.width, e.pvBox.h / vp.height) : 0.25;
  const k = Math.max(0.05, Math.floor(fit * 1e4) / 1e4); // rounded down: the scaled page never overflows the box
  out.pvBoxRef = st.pvBoxCb;
  if (vp) out.frameW = vp.width + 'px';
  out.frameMaxW = vp ? 'none' : '100%';
  out.frameH = vp ? vp.height + 'px' : '100%';
  out.frameFlex = vp ? 'none' : '0 1 auto';
  out.frameTf = vp ? `scale(${k})` : 'none';
  // negative margins shrink the frame's layout box to its scaled size, so the box neither scrolls nor offsets it
  out.frameMargin = vp ? `0 ${Math.round(vp.width * (k - 1))}px ${Math.round(vp.height * (k - 1))}px 0` : '0';
  // the device width eases; the switch to or from an agent's viewport (eui.pvVpAt) is immediate, as the page reloads
  out.frameTr = vp || Date.now() - (e.pvVpAt || 0) < 1000 ? 'none' : 'width var(--dur-panel) var(--ease-glide)';
  out.pvDevicesShow = pv.mode !== 'float' || pv.w >= 260; // narrow card: refresh/open/expand only; device sizes live in the Preview panel
  // narrow viewports: give the graph more of the row, trim the dock gutter, and drop the header chips so the title stays readable
  out.codeCols = W < 1100 ? 'minmax(0,1fr) minmax(330px,.8fr)' : 'minmax(0,1.12fr) minmax(400px,.88fr)';
  out.codePadR = W < 1100 ? '76px' : '92px';
  out.hdrChips = W >= 1200;
  out.pvFloat = pv.mode === 'float';
  out.pvRadius = pv.mode === 'float' ? '16px' : '0 0 14px 14px';
  out.pvShadow = pv.mode === 'float' ? 'var(--e-float-shadow)' : 'none';
  out.pvBorder = pv.mode === 'float' ? '1px solid var(--e-line)' : '0';
  out.pvHeadH = pv.mode === 'float' ? '38px' : '0px';
  out.pvHeadLine = pv.mode === 'float' ? '1px solid var(--e-line)' : '0';
  out.onFloatDown = (ev?: any) => st.onFloatDown(ev);
  out.onFloatMove = (ev?: any) => st.onFloatMove(ev);
  out.onFloatUp = () => st.onFloatUp();
  out.onFloatExpand = () => st.openDock('preview');
  const fold = () => {
    e.floatWant = false;
    if (runId && st.running) e.floatSnooze = runId; // not again during this run
    st.changed();
  };
  out.onFloatMin = fold;
  out.onFloatClose = fold;
  // the pill: always there while the card is folded, so the preview is one click away
  out.floatMinShow = page === 'code' && hasPreview && !floatOn && !out.tPreviewE;
  out.onFloatRestore = () => {
    e.floatWant = true;
    st.changed();
  };
  out.pvStatus = st.running
    ? st.preview.driving
      ? 'Agent is using the app'
      : 'Updates when the agent checks the app' // the live preview holds still during a run (OpenDevvStore.schedulePreview)
    : 'Live preview';
  out.pvDot = st.running ? 'var(--e-amber)' : counts.preview ? 'var(--e-red)' : 'var(--e-green)';
  /* home */
  out.homeTitle = st.ws ? st.ws.name : 'your project';
  out.homeKind = v.ws ? v.ws.kind : '';
  out.homeRecent = (v.sessions || []).slice(0, 4);
  out.hasHomeRecent = out.homeRecent.length > 0 && !!(s && s.blocks.length);
  out.onHomeSandbox = () => st.newCloud('blank');
  assetsSection(ctx);
  skillsSection(ctx);
  mcpCatalogSection(ctx);
  memorySection(ctx);
  harnessStripSection({ ...ctx, rs });
  graphOverlaySection(ctx);
  strategySection(ctx);
  verifySettingsSection({ ...ctx, rs });
  out.isNative = !!st.native;
  askCodeSection(st, out);
  extrasView(st, out);
  layoutSection(ctx, geo);
  return out;
}
