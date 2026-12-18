/**
 * opendevv/app/views/layout.ts
 *
 * The panel shell: the main navigation (a labeled sidebar that folds into an icon rail), the explorer on the left of
 * AI Coding and the workbench on its right. The user's choices live in one persisted record (localStorage
 * 'opendevv.layout'). Everything on screen is derived from that record, the page and the window size on each render,
 * so leaving AI Coding or closing the explorer restores the sidebar without remembering a previous state.
 */
import type { ViewCtx } from './ctx';
import { NAV_GROUPS, WB_TABS } from '../constants';
import { lineStatus, terminalBlock, type Terminal } from '../terminal';
import { nativeProject } from '../../../../workspaces/src/sources';

export const LAYOUT_KEY = 'opendevv.layout';

/** Breakpoints shared with apps/web/src/responsive.css: keep the numbers in step with its media queries. */
export const BP = { strip: 800, dock: 900, compact: 1080 } as const;

/** Sidebar and rail widths, the dock strip's gutter on the right, the app header, the workbench title bar and the
 * room the AI Coding grid needs beside an in-flow workbench (px). */
export const SIZES = { sidebar: 232, rail: 68, gutter: 72, header: 68, wbHead: 58, minGraph: 420, minChat: 400 } as const;
export const LEFT_W = { min: 220, max: 420, def: 280 } as const;
export const RIGHT_MIN = 320;

export type RailMode = 'auto' | 'open' | 'collapsed';
export type ExplorerTab = 'sessions' | 'files' | 'search';

export interface Layout {
  /** auto: the rail folds while the AI Coding explorer is open. open and collapsed are manual pins. */
  railMode: RailMode;
  leftOpen: boolean;
  leftW: number;
  leftTab: ExplorerTab;
  /** Workbench width; null keeps the default of 40% of the window, at most 560px. */
  rightW: number | null;
  /** Workbench tabs the user closed; the "+" menu reopens them. */
  closed: string[];
  expanded: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const EX_TABS: [ExplorerTab, string][] = [['sessions', 'Sessions'], ['files', 'Files'], ['search', 'Search']];

export function loadLayout(): Layout {
  let raw: any = {};
  try {
    raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') || {};
  } catch {
    /* unreadable record: defaults */
  }
  return {
    railMode: ['auto', 'open', 'collapsed'].includes(raw.railMode) ? raw.railMode : 'auto',
    leftOpen: raw.leftOpen === true,
    leftW: Number.isFinite(raw.leftW) ? clamp(raw.leftW, LEFT_W.min, LEFT_W.max) : LEFT_W.def,
    leftTab: EX_TABS.some(([id]) => id === raw.leftTab) ? raw.leftTab : 'sessions',
    rightW: Number.isFinite(raw.rightW) ? Math.max(RIGHT_MIN, raw.rightW) : null,
    closed: Array.isArray(raw.closed) ? raw.closed.filter((id: any) => WB_TABS.some((t) => t.id === id)) : [],
    expanded: raw.expanded === true,
  };
}

export function saveLayout(l: Layout): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(l));
  } catch {
    /* storage blocked: the layout lasts for this visit */
  }
}

export interface Geometry {
  W: number;
  H: number;
  strip: boolean;
  compact: boolean;
  collapsed: boolean;
  railW: number;
  leftW: number;
  /** The right edge that panels floating over the page keep clear of (px from the window's right): the dock strip's
   * gutter and a 12px margin. The page sets it as --edge-r, the right-hand partner of --rail-w. */
  edgeR: number;
  /** The workbench rect (fixed position); split keeps it beside the AI Coding grid, overlay floats it over the page. */
  wb: { mode: 'split' | 'overlay'; x: number; top: number; bottom: number; width: number; h: number; size: number; reserve: number };
}

/** The workbench width before expansion: the user's width, else 40% of the window (at most 560px), at most 60%. */
export function workbenchSize(l: Layout, W: number): number {
  return Math.round(clamp(l.rightW ?? Math.min(560, W * 0.4), RIGHT_MIN, Math.max(RIGHT_MIN, W * 0.6)));
}

/** Rail state, derived from the persisted layout, the page and the window size. */
export function shellGeometry(st: any): Geometry {
  const W = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const H = typeof window !== 'undefined' ? window.innerHeight : 900;
  const e = st.eui;
  const l: Layout = e.layout;
  const strip = W <= BP.strip;
  const compact = W <= BP.compact;
  const auto = e.page === 'code' && !!e.projectsOpen;
  const collapsed = compact || (l.railMode === 'auto' ? auto : l.railMode === 'collapsed');
  const railW = strip ? 0 : collapsed ? SIZES.rail : SIZES.sidebar;
  const leftW = Math.min(clamp(l.leftW, LEFT_W.min, LEFT_W.max), W - railW - 16);
  const leftInFlow = e.projectsOpen && !compact ? leftW : 0;
  const size = workbenchSize(l, W);
  const reserve = size + SIZES.gutter + 14;
  // In flow only while the graph keeps its minimum width beside the chat's; otherwise the panel overlays the page.
  const room = W - railW - leftInFlow - 22 - reserve;
  const split = e.page === 'code' && !compact && room >= SIZES.minGraph + SIZES.minChat + 14;
  const top = split ? SIZES.header : 8;
  const bottom = split ? 16 : 8;
  const x = l.expanded ? railW + leftInFlow + 12 : W - SIZES.gutter - size;
  const wb = { mode: split ? ('split' as const) : ('overlay' as const), x, top, bottom, width: W - SIZES.gutter - x, h: H - top - bottom, size, reserve };
  return { W, H, strip, compact, collapsed, railW, leftW, edgeR: SIZES.gutter + 12, wb };
}

/**
 * The layout the shell is in, set as `data-layout` on the app root so CSS and tests read the value the view uses:
 * 'split' while AI Coding keeps the workbench in flow beside the graph and the chat, else 'overlay', where the
 * workbench floats over the page. It holds whether or not the workbench is open; `data-workbench` says that.
 */
export const layoutName = (g: Geometry): 'split' | 'overlay' => g.wb.mode;

/** Where the preview window sits while the Preview tab is open: the workbench body, under its title bar. Using the
 * same rect as the panel keeps PreviewHost's iframe mounted while the panel moves or resizes. */
export function previewRect(g: Geometry) {
  return { x: g.wb.x, y: g.wb.top + SIZES.wbHead, w: g.wb.width, h: g.wb.h - SIZES.wbHead - 8 };
}

/** Moves focus through a list of elements with the arrow keys, Home and End; returns the newly focused index. */
export function roveFocus(ev: any, items: HTMLElement[]): number {
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0 || !items.length) return -1;
  const n = items.length;
  const k = ev.key;
  const j = k === 'ArrowDown' || k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowUp' || k === 'ArrowLeft' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
  if (j < 0) return -1;
  ev.preventDefault();
  items[j].focus();
  return j;
}

/** Places the lacquered capsule under the current page's item. It is measured after paint, so the group labels, the
 * recent lists and the scroll position never need to be mirrored here; its width follows the nav through CSS. */
function syncCapsule(): boolean {
  const nav = document.querySelector('[data-screen-label="OpenDevv app"] > nav') as HTMLElement | null;
  if (!nav) return false;
  const on = nav.querySelector('[data-nav-item][aria-current="page"]') as HTMLElement | null;
  nav.style.setProperty('--cap-o', on ? '1' : '0');
  if (!on) return true;
  nav.style.setProperty('--cap-y', on.offsetTop + 'px');
  nav.style.setProperty('--cap-h', on.offsetHeight + 'px');
  // Transitions start after the first placement, so the capsule never flies in from the top on load.
  if (!nav.hasAttribute('data-cap-ready')) requestAnimationFrame(() => nav.setAttribute('data-cap-ready', ''));
  return true;
}

const FOLD = 'M11 17l-5-5 5-5M18 17l-5-5 5-5';
const UNFOLD = 'M13 17l5-5-5-5M6 17l5-5-5-5';

/** Navigation values: groups, the current item, roving focus, rail tooltips and the recent lists. Runs after
 * extrasView, which decides which item is lit for the Extras tools. */
function navSection(ctx: ViewCtx, g: Geometry): void {
  const { st, e, v, out } = ctx;
  const expanded = !g.collapsed;
  const rail: any[] = out.rail || [];
  const items: any[] = [...rail, out.railSettings].filter(Boolean);
  const anyOn = items.some((r) => r.on);
  items.forEach((r, i) => {
    r.current = r.on ? 'page' : undefined;
    r.tabindex = r.on || (!anyOn && i === 0) ? 0 : -1;
    r.fg = r.on ? 'var(--e-on-accent)' : 'var(--e-text-2)';
    r.weight = r.on ? 650 : 520;
    // Rail tooltips: the native title covers pointer hover, this one covers keyboard focus.
    r.onFocus = (ev: any) => {
      if (expanded || g.strip || !ev.currentTarget.matches(':focus-visible')) return;
      const b = ev.currentTarget.getBoundingClientRect();
      e.navTip = { label: r.label, y: Math.round(b.top + b.height / 2) };
      st.changed();
    };
  });
  out.navGroups = NAV_GROUPS.map((grp) => ({
    key: grp.id,
    label: grp.label,
    items: grp.items.map((id) => rail.find((r) => r.key === id)).filter(Boolean),
  }));
  out.onNavKey = (ev: any) => {
    if (!ev.target.closest || !ev.target.closest('[data-nav-item]')) return;
    roveFocus(ev, Array.from(ev.currentTarget.querySelectorAll('[data-nav-item]')) as HTMLElement[]);
  };
  out.onNavBlur = () => {
    if (!e.navTip) return;
    e.navTip = null;
    st.changed();
  };
  out.navTipShow = !!e.navTip && !expanded && !g.strip;
  out.navTipLabel = e.navTip ? e.navTip.label : '';
  out.navTipTop = e.navTip ? e.navTip.y + 'px' : '0px';
  out.railCanToggle = !g.compact;
  out.railToggleLabel = expanded ? 'Collapse sidebar' : 'Expand sidebar';
  out.railToggleIcon = expanded ? FOLD : UNFOLD;
  out.onRailToggle = () => st.toggleRail();
  out.onNewChat = () => st.newSession();
  out.themeText = ctx.dark ? 'Light theme' : 'Dark theme';
  // Recent chats and projects: sidebar only, the rail has no room for titles.
  out.navChats = (v.sessions || []).slice(0, 5).map((x: any) => ({
    key: x.key,
    title: x.title,
    dot: x.dot,
    current: x.active ? 'true' : undefined,
    bg: x.active ? 'var(--e-chip)' : 'transparent',
    onClick: x.onClick,
  }));
  out.hasNavChats = out.navChats.length > 0;
  out.navProjects = (v.recents || []).slice(0, 5).map((w: any) => ({ key: w.key, name: w.name, title: w.name + ' · ' + w.kind, icon: w.icon, onClick: w.onClick }));
  out.hasNavProjects = out.navProjects.length > 0;
  out.hasNavLists = expanded && !g.strip && (out.hasNavChats || out.hasNavProjects);
  // Only the current item, the rail width, the window size, the recent lists and the fonts move the capsule, so it is
  // measured when one of them changes, not after every render (a splitter drag, a streaming run).
  const fonts = typeof document !== 'undefined' && document.fonts ? document.fonts.status : '';
  const capKey = [items.findIndex((r) => r.on), g.railW, g.W, g.H, out.navChats.length, out.navProjects.length, fonts].join(' ');
  if (st._capKey !== capKey && typeof requestAnimationFrame === 'function') {
    st._capKey = capKey;
    // until the nav is mounted, later renders measure again
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!syncCapsule()) st._capKey = null;
      }),
    );
  }
  if (st._capRail !== g.railW) {
    // re-measure once the sidebar's width transition has settled
    st._capRail = g.railW;
    setTimeout(syncCapsule, 320);
  }
}

/** Explorer values: placement (in flow, or over the page with a scrim once the window is compact), its tabs, the
 * file tree that opens files in the workbench, path search, recent projects and the resize handle. */
function explorerSection(ctx: ViewCtx, g: Geometry): void {
  const { st, e, v, out } = ctx;
  const l: Layout = e.layout;
  out.pjOverlay = e.projectsOpen && g.compact;
  out.pjPos = g.compact ? 'fixed' : 'relative';
  out.pjLeft = g.compact ? 'var(--rail-w, 76px)' : 'auto';
  out.pjZ = g.compact ? '70' : 'auto';
  out.pjShadow = g.compact ? 'var(--shadow-pop)' : 'none';
  // over the page it is a modal dialog (shell.ts moves focus into it): Tab and Shift+Tab stay inside
  out.pjRole = g.compact ? 'dialog' : undefined;
  out.pjModal = g.compact ? 'true' : undefined;
  out.onExKey = (ev: any) => {
    if (!g.compact || ev.key !== 'Tab') return;
    const items = Array.from(ev.currentTarget.querySelectorAll('button:not([tabindex="-1"]), input, [tabindex="0"]')) as HTMLElement[];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || document.activeElement !== (ev.shiftKey ? first : last)) return;
    ev.preventDefault();
    (ev.shiftKey ? last : first).focus();
  };
  out.pjW = g.leftW + 'px';
  out.exControls = e.projectsOpen ? 'opendevv-explorer' : undefined;
  out.exTabs = EX_TABS.map(([id, label]) => ({
    key: id,
    label,
    tabId: 'opendevv-ex-tab-' + id,
    on: l.leftTab === id,
    tabindex: l.leftTab === id ? 0 : -1,
    bg: l.leftTab === id ? 'var(--e-card)' : 'transparent',
    fg: l.leftTab === id ? 'var(--e-text)' : 'var(--e-text-3)',
    shadow: l.leftTab === id ? 'var(--e-node-shadow)' : 'none',
    onClick: () => st.setLayout({ leftTab: id }),
  }));
  out.exActiveTab = 'opendevv-ex-tab-' + l.leftTab;
  out.onExTabKey = (ev: any) => {
    const j = roveFocus(ev, Array.from(ev.currentTarget.querySelectorAll('[role="tab"]')) as HTMLElement[]);
    if (j >= 0) st.setLayout({ leftTab: EX_TABS[j][0] });
  };
  out.exSessions = l.leftTab === 'sessions';
  out.exFiles = l.leftTab === 'files';
  out.exSearch = l.leftTab === 'search';
  out.exTree = (v.treeRows || []).map((r: any) => (r.isDir ? r : { ...r, onClick: () => st.openInWorkbench(r.key) }));
  out.exQuery = e.exQuery || '';
  out.onExQuery = (ev: any) => {
    e.exQuery = String(ev.target.value || '');
    st.changed();
  };
  const q = out.exQuery.trim().toLowerCase();
  const paths: string[] = q && st.ws ? st.ws.list().map((f: any) => f.path).filter((p: string) => p.toLowerCase().includes(q)).slice(0, 200) : [];
  out.exResults = paths.map((p) => ({ key: p, name: p.split('/').pop(), dir: p.slice(0, p.lastIndexOf('/') + 1), onClick: () => st.openInWorkbench(p) }));
  out.exNoResults = !!q && !paths.length;
  out.exProjects = (v.recents || []).slice(0, 5);
  out.hasExProjects = out.exProjects.length > 0;
  out.exSplitNow = g.leftW;
  out.exSplitMin = LEFT_W.min;
  out.exSplitMax = LEFT_W.max;
  out.onExSplitDown = (ev: any) => st.onSplitDown('left', ev);
  out.onExSplitKey = (ev: any) => st.onSplitKey('left', ev);
  out.onExSplitReset = () => st.resetSplit('left');
  out.onSplitMove = (ev: any) => st.onSplitMove(ev);
  out.onSplitUp = () => st.onSplitUp();
}

const EXPAND = 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7';
const RESTORE = 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7';

/** Workbench values: the tab bar, the "+" menu, expand and pop-out, the splitter, the rect, open-file tabs, the
 * Tools timeline and the Terminal line. */
function workbenchSection(ctx: ViewCtx, g: Geometry): void {
  const { st, e, v, out } = ctx;
  const l: Layout = e.layout;
  const shown = WB_TABS.filter((t) => !l.closed.includes(t.id) || t.id === e.dock);
  out.wbTabs = shown.map((t) => {
    const on = e.dock === t.id;
    return {
      key: t.id,
      label: t.label,
      tabId: 'opendevv-wb-tab-' + t.id,
      on,
      tabindex: on ? 0 : -1,
      bg: on ? 'var(--e-blue-soft)' : 'transparent',
      fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-2)',
      padR: on && shown.length > 1 ? '28px' : '11px',
      onClick: () => {
        if (!on) st.openDock(t.id);
      },
      showClose: on && shown.length > 1,
      closeLabel: 'Close the ' + t.label + ' tab',
      onClose: () => st.closeTab(t.id),
    };
  });
  out.wbActiveTab = 'opendevv-wb-tab-' + (e.dock || '');
  out.onWbTabKey = (ev: any) => {
    if (ev.key === 'Delete' && e.dock && shown.length > 1) {
      ev.preventDefault();
      st.closeTab(e.dock);
      return;
    }
    const j = roveFocus(ev, Array.from(ev.currentTarget.querySelectorAll('[role="tab"]')) as HTMLElement[]);
    // openDock toggles: Home on the first tab, End on the last or an arrow with one tab left stay on the open tab
    if (j >= 0 && shown[j] && shown[j].id !== e.dock) st.openDock(shown[j].id);
  };
  // a reopened tab takes focus once it is rendered, since the menu item that was clicked goes away
  const focusSoon = (id: string, tries = 12): void => {
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) el.focus();
      else if (tries > 0) focusSoon(id, tries - 1);
    });
  };
  const reopen = (id: string) => {
    st.openDock(id);
    focusSoon('opendevv-wb-tab-' + id);
  };
  out.wbClosedTabs = WB_TABS.filter((t) => l.closed.includes(t.id) && t.id !== e.dock).map((t) => ({ key: t.id, label: t.label, onClick: () => reopen(t.id) }));
  out.wbNoClosed = out.wbClosedTabs.length === 0;
  out.wbMenuOpen = !!e.wbMenu;
  out.onWbMenu = () => {
    e.wbMenu = !e.wbMenu;
    st.changed();
  };
  out.wbExpandLabel = l.expanded ? 'Restore the workbench size' : 'Expand the workbench';
  out.wbExpandIcon = l.expanded ? RESTORE : EXPAND;
  out.onWbExpand = () => st.setLayout({ expanded: !l.expanded });
  out.wbCanExpand = g.W > BP.dock;
  // the tab bar scrolls sideways when the panel is narrow: keep the open tab in view when it changes
  if (out.dockOpen && st._wbShown !== e.dock && typeof requestAnimationFrame === 'function') {
    st._wbShown = e.dock;
    requestAnimationFrame(() => document.getElementById('opendevv-wb-tab-' + e.dock)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  if (!out.dockOpen) st._wbShown = null;
  out.wbCanPop = e.dock === 'preview' && !!v.onPopout;
  out.onWbPop = v.onPopout;
  out.wbTop = g.wb.top + 'px';
  out.wbBottom = g.wb.bottom + 'px';
  out.wbWidth = g.wb.width + 'px';
  out.wbShadow = g.wb.mode === 'split' && !l.expanded ? 'var(--shadow-card)' : 'var(--shadow-pop)';
  out.layoutMode = out.dockOpen ? g.wb.mode : 'none';
  out.wbSplitShow = !l.expanded && g.W > BP.dock;
  out.wbSplitNow = g.wb.size;
  out.wbSplitMin = RIGHT_MIN;
  out.wbSplitMax = Math.round(Math.max(RIGHT_MIN, g.W * 0.6));
  out.onWbSplitDown = (ev: any) => st.onSplitDown('right', ev);
  out.onWbSplitKey = (ev: any) => st.onSplitKey('right', ev);
  out.onWbSplitReset = () => st.resetSplit('right');
  // In split mode the AI Coding page keeps the workbench's room free, so the graph and the chat stay in view.
  if (out.dockOpen && g.wb.mode === 'split') out.codePadR = g.wb.reserve + 'px';
  // Files: the pane's tree opens files with a tab each (newest last).
  out.treeRows = (v.treeRows || []).map((r: any) => (r.isDir ? r : { ...r, onClick: () => st.openInWorkbench(r.key) }));
  const files: string[] = (e.openFiles || []).filter((p: string) => st.ws && st.ws.has(p));
  out.fileTabs = files.map((p) => {
    const on = st.ui.openFile === p;
    return { key: p, name: p.split('/').pop(), path: p, on, bg: on ? 'var(--surface-card)' : 'transparent', fg: on ? 'var(--text-1)' : 'var(--text-3)', onClick: () => st.openFile(p), closeLabel: 'Close ' + p, onClose: () => st.closeFileTab(p) };
  });
  out.hasFileTabs = files.length > 0;
  // Tools: every tool call of this session in order, with its state and duration.
  const tools = (v.blocks || []).filter((b: any) => b.isTool);
  out.tToolsE = out.dockOpen && e.dock === 'tools';
  out.toolRows = tools.map((b: any) => ({
    key: b.key,
    verb: b.verb,
    detail: b.detail,
    dot: b.running ? 'var(--e-accent)' : b.failed ? 'var(--e-red)' : b.rejected ? 'var(--e-text-4)' : 'var(--e-green)',
    status: (b.running ? 'Running' : b.failed ? 'Failed' : b.rejected ? 'Rejected' : 'Done') + (b.ms ? ' · ' + b.ms : ''),
  }));
  out.toolsEmpty = tools.length === 0;
  out.toolsCount = tools.length === 1 ? '1 call' : tools.length + ' calls';
  // Terminal (terminal.ts): the command line sits above the append-only trace.
  const terminal: Terminal = st.terminal();
  const term = terminal.state;
  const active = terminal.active;
  out.tTermE = out.dockOpen && e.dock === 'terminal';
  out.traceInset = out.tTermE ? '46% 0 0 0' : '0';
  out.termNote = terminalBlock(st.native || (typeof window !== 'undefined' ? window.opendevvNative : null), nativeProject(st.ws));
  out.termCanRun = !out.termNote;
  out.termNoRunner = !out.termCanRun && !term.lines.length;
  out.termLines = term.lines.map((x) => ({
    key: x.id,
    cmd: x.cmd,
    out: x.out,
    status: lineStatus(x),
    statusFg: x === active || x.state === 'stopped' ? 'var(--text-3)' : x.state === 'done' && x.code === 0 ? 'var(--ok-ink)' : 'var(--crit-ink)',
  }));
  out.termDraft = term.draft;
  out.termRunning = !!active;
  out.termCanClear = term.lines.some((x) => x !== active);
  out.onTermInput = (ev: any) => terminal.edit(String(ev.target.value || ''));
  out.onTermKey = (ev: any) => {
    if (ev.isComposing) return;
    // Up and Down recall earlier commands; with no history the caret moves as usual
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !ev.shiftKey && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      if (terminal.recall(ev.key === 'ArrowUp' ? -1 : 1)) ev.preventDefault();
      return;
    }
    if (ev.key !== 'Enter' || ev.shiftKey) return;
    ev.preventDefault();
    void st.runTerminal(term.draft);
  };
  out.onTermStop = () => st.stopTerminal();
  out.onTermClear = () => terminal.clear();
  out.onTermScroll = (ev: any) => {
    const el = ev.currentTarget;
    term.follow = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  if (out.tTermE) {
    // on screen: a running command's output is read again, from where the last read stopped
    terminal.resume();
    // new output scrolls into view unless the user scrolled up to read
    const last = term.lines[term.lines.length - 1];
    const key = term.lines.length + ' ' + (last ? last.id + ' ' + last.out.length + ' ' + last.state : '');
    if (term.follow && st._termKey !== key && typeof requestAnimationFrame === 'function') {
      st._termKey = key;
      requestAnimationFrame(() => {
        const el = document.getElementById('opendevv-term-out');
        if (el) el.scrollTop = el.scrollHeight;
      });
    }
  } else st._termKey = null;
}

/** Every panel-shell value, applied last so it sees the rail state Extras computed. */
export function layoutSection(ctx: ViewCtx, g: Geometry): void {
  const { out } = ctx;
  out.railW = g.railW + 'px';
  out.edgeR = g.edgeR + 'px';
  out.railState = g.strip ? 'strip' : g.collapsed ? 'rail' : 'sidebar';
  out.layoutName = layoutName(g);
  navSection(ctx, g);
  explorerSection(ctx, g);
  workbenchSection(ctx, g);
}
