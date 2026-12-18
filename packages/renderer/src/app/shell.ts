/**
 * opendevv/app/shell.ts
 *
 * Shell state: pages, the fisheye dock, design switch, graph selection, follow-live and the floating preview card.
 */
import type { OpenDevvStore } from './OpenDevvStore';
import { DOCK, ensureSkills, WB_TABS } from './constants';
import { LEFT_W, RIGHT_MIN, saveLayout, shellGeometry, workbenchSize, type Layout } from './views/layout';
import { Terminal } from './terminal';
import { closeDrawer, drawerShown } from './views/mcpFocus';
import { nativeProject } from '../../../workspaces/src/sources';

/** OpenDevvStore methods in this group; mixed into OpenDevvStore.prototype by OpenDevvStore.ts. */
export const shellMethods = {
  /* ------------------------------------------------------------ shell */
  goE(this: OpenDevvStore, page?: any) {
    // The rail is keyboard accessible while Extras is open. Dismiss its
    // backdrop in the same render as the destination, even on a reselect.
    if (this.eui.extras?.menu) this.eui.extras.menu = false;
    this.eui.page = page;
    this.ui.page = page === 'settings' ? 'settings' : page === 'mcp' ? 'mcp' : 'code';
    this.changed();
    if (page === 'skills') ensureSkills().then(() => this.changed());
  },
  openDock(this: OpenDevvStore, id?: any) {
    const d = WB_TABS.find((x) => x.id === id);
    if (!d) return;
    this.eui.wbMenu = false;
    if (this.eui.dock === id) {
      this.eui.dock = null;
      this.changed();
      return;
    }
    // opening a tab the user closed puts it back in the tab bar
    const l: Layout = this.eui.layout;
    if (l.closed.includes(id)) {
      l.closed = l.closed.filter((x) => x !== id);
      saveLayout(l);
    }
    // focus goes back here when the workbench closes from the keyboard
    const active = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    if (!this.eui.dock && active && !active.closest('[aria-label="Workbench"]')) this.eui.wbOpener = active;
    this.eui.dock = id;
    this.ui.tab = d.tab;
    this.ui.tabTouchedAt = Date.now();
    this.changed();
  },
  /* ------------------------------------------------------------ panel layout (views/layout.ts) */
  setLayout(this: OpenDevvStore, patch?: Partial<Layout>) {
    Object.assign(this.eui.layout, patch);
    saveLayout(this.eui.layout);
    this.changed();
  },
  toggleRail(this: OpenDevvStore) {
    // Pins the opposite of what is shown. A pin that matches the automatic state goes back to auto.
    const g = shellGeometry(this);
    if (g.compact) return;
    const want = g.collapsed ? 'open' : 'collapsed';
    const autoCollapsed = this.eui.page === 'code' && !!this.eui.projectsOpen;
    this.setLayout({ railMode: (want === 'collapsed') === autoCollapsed ? 'auto' : want });
  },
  /** Opens or closes the explorer beside the page; the choice is kept for the next visit. */
  toggleExplorer(this: OpenDevvStore, open?: boolean) {
    this.eui.projectsOpen = open ?? !this.eui.projectsOpen;
    this.setLayout({ leftOpen: this.eui.projectsOpen });
    // over a compact window the explorer is a modal dialog: focus moves into it once it is rendered
    if (!this.eui.projectsOpen || !shellGeometry(this).compact) return;
    const focusIn = (tries = 12): void => {
      requestAnimationFrame(() => {
        const tab = document.querySelector('#opendevv-explorer [role="tab"][aria-selected="true"]') as HTMLElement | null;
        if (tab) tab.focus();
        else if (tries > 0) focusIn(tries - 1);
      });
    };
    focusIn();
  },
  /** Cmd/Ctrl+J and Ctrl+`: opens the workbench (on a given tab) or closes it, going to AI Coding first if needed. */
  toggleWorkbench(this: OpenDevvStore, tab?: string) {
    const want = tab || this.eui.dock || this.eui.lastDock || 'files';
    if (this.eui.page !== 'code') {
      this.goE('code');
      if (this.eui.dock !== want) this.openDock(want);
      return;
    }
    if (this.eui.dock && (!tab || this.eui.dock === tab)) return this.closePane('workbench');
    this.openDock(want);
  },
  /** Closes the workbench or the explorer. Focus inside it returns to the control that opened it. */
  closePane(this: OpenDevvStore, pane: 'workbench' | 'explorer') {
    const sel = pane === 'workbench' ? '[aria-label="Workbench"]' : '#opendevv-explorer';
    const had = !!(document.activeElement && document.activeElement.closest(sel));
    let back: HTMLElement | null;
    if (pane === 'workbench') {
      if (!this.eui.dock) return;
      const label = DOCK.find((x) => x.id === this.eui.dock)?.label || 'Files';
      back = this.eui.wbOpener?.isConnected ? this.eui.wbOpener : document.querySelector('button[aria-label="' + label + '"]');
      this.eui.lastDock = this.eui.dock;
      this.eui.dock = null;
      this.eui.wbMenu = false;
      this.changed();
    } else {
      back = document.querySelector('header button[aria-label="Projects and sessions"]');
      this.toggleExplorer(false);
    }
    if (had) requestAnimationFrame(() => back?.focus());
  },
  /** Panel shortcuts. Cmd/Ctrl+B explorer, Cmd/Ctrl+J workbench, Ctrl+` terminal, Cmd/Ctrl+\ closes the focused pane,
   * Esc closes the pane that holds focus. Runs in the capture phase, before Store's Escape handler (modal, then
   * stopping a run), and leaves Esc to it whenever that handler has work to do. */
  onShellKey(this: OpenDevvStore, ev: KeyboardEvent) {
    if (ev.defaultPrevented) return;
    // The MCP drawer is a modal dialog: Esc closes it wherever focus is. A store modal (an approval) keeps Esc, and
    // a running agent is not stopped while the drawer is open.
    if (ev.key === 'Escape' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.isComposing && !this.ui.modal && drawerShown(this)) {
      ev.preventDefault();
      ev.stopPropagation();
      closeDrawer(this);
      return;
    }
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const mod = (mac ? ev.metaKey : ev.ctrlKey) && !ev.altKey;
    const key = ev.key.toLowerCase();
    const active = document.activeElement as HTMLElement | null;
    const pane = active?.closest('[aria-label="Workbench"]') ? 'workbench' : active?.closest('#opendevv-explorer') ? 'explorer' : null;
    const typing = !!(ev.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable="true"]');
    // A held key or an IME composition never toggles a panel. Text fields keep Cmd/Ctrl+B, J and \ for themselves.
    const fresh = !ev.repeat && !ev.isComposing;
    // A non-Latin layout matches the physical key; a Latin one (Dvorak, AZERTY) keeps its own letters.
    const letter = (k: string) => key === k || (!/^[a-z]$/.test(key) && ev.code === 'Key' + k.toUpperCase());
    // the explorer is itself aria-modal over a compact window, and its keys keep working there
    const modal = () => document.querySelector('[aria-modal="true"]:not(#opendevv-explorer)');
    let run: (() => void) | null = null;
    if (mod && !ev.shiftKey && fresh && !typing && letter('b')) run = () => this.toggleExplorer();
    else if (mod && !ev.shiftKey && fresh && !typing && letter('j')) run = () => this.toggleWorkbench();
    else if (ev.ctrlKey && !ev.metaKey && !ev.altKey && fresh && ev.code === 'Backquote') run = () => this.toggleWorkbench('terminal');
    else if (mod && fresh && !typing && (ev.key === '\\' || ev.code === 'Backslash') && pane) run = () => this.closePane(pane);
    else if (ev.key === 'Escape' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && pane) {
      if (this.ui.modal || this.running || this.restoring || typing || modal()) return;
      // an open "+" menu closes before the workbench does, and focus goes back to its "+" button
      run = pane === 'workbench' && this.eui.wbMenu
        ? () => {
            (document.querySelector('[aria-label="Workbench"] button[aria-haspopup="menu"]') as HTMLElement | null)?.focus();
            this.eui.wbMenu = false;
            this.changed();
          }
        : () => this.closePane(pane);
    }
    if (!run || modal()) return;
    ev.preventDefault();
    run();
  },
  /** Opens a file in the workbench's Files tab and keeps a tab for it (newest last, at most 12). */
  openInWorkbench(this: OpenDevvStore, path?: any) {
    if (!path) return;
    const files: string[] = this.eui.openFiles || (this.eui.openFiles = []);
    if (!files.includes(path)) files.push(path);
    if (files.length > 12) files.shift();
    void this.openFile(path);
    if (this.eui.dock !== 'files') this.openDock('files');
  },
  /* Splitters: pointer capture while dragging, arrow keys (Shift for larger steps), Home and End, double-click
     resets. The width is saved when the drag or key press ends. */
  onSplitDown(this: OpenDevvStore, side: 'left' | 'right', ev?: any) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const l: Layout = this.eui.layout;
    this.sdrag = { side, x: ev.clientX, w: side === 'left' ? l.leftW : workbenchSize(l, window.innerWidth) };
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {}
  },
  onSplitMove(this: OpenDevvStore, ev?: any) {
    const d = this.sdrag;
    if (!d) return;
    // without pointer capture the release can land elsewhere: a move with no button down ends the drag
    if (ev.buttons === 0) {
      this.onSplitUp();
      return;
    }
    const dx = ev.clientX - d.x;
    if (d.side === 'left') this.eui.layout.leftW = Math.round(Math.max(LEFT_W.min, Math.min(LEFT_W.max, d.w + dx)));
    // the workbench grows to the left: its edge follows the pointer
    else this.eui.layout.rightW = Math.round(Math.max(RIGHT_MIN, Math.min(window.innerWidth * 0.6, d.w - dx)));
    this.changed();
  },
  onSplitUp(this: OpenDevvStore) {
    if (!this.sdrag) return;
    this.sdrag = null;
    this.setLayout({});
  },
  onSplitKey(this: OpenDevvStore, side: 'left' | 'right', ev?: any) {
    const step = ev.shiftKey ? 64 : 16;
    const l = this.eui.layout;
    if (side === 'left') {
      const w = { ArrowLeft: l.leftW - step, ArrowRight: l.leftW + step, Home: LEFT_W.min, End: LEFT_W.max }[ev.key as string];
      if (w == null) return;
      ev.preventDefault();
      this.setLayout({ leftW: Math.max(LEFT_W.min, Math.min(LEFT_W.max, w)) });
      return;
    }
    const now = workbenchSize(l, window.innerWidth);
    const max = Math.max(RIGHT_MIN, Math.round(window.innerWidth * 0.6));
    const w = { ArrowLeft: now + step, ArrowRight: now - step, Home: max, End: RIGHT_MIN }[ev.key as string];
    if (w == null) return;
    ev.preventDefault();
    this.setLayout({ rightW: Math.max(RIGHT_MIN, Math.min(max, w)) });
  },
  resetSplit(this: OpenDevvStore, side: 'left' | 'right') {
    this.setLayout(side === 'left' ? { leftW: LEFT_W.def } : { rightW: null });
  },
  /** Closes a workbench tab (the "+" menu reopens it). Closing the open tab moves to its neighbour. */
  closeTab(this: OpenDevvStore, id?: any) {
    const l: Layout = this.eui.layout;
    const shown = WB_TABS.filter((t) => !l.closed.includes(t.id) || t.id === this.eui.dock);
    const i = shown.findIndex((t) => t.id === id);
    if (i < 0 || shown.length < 2) return;
    l.closed = [...l.closed.filter((x) => x !== id), id];
    saveLayout(l);
    if (this.eui.dock !== id) return this.changed();
    const next = shown[i + 1] || shown[i - 1];
    this.eui.dock = null;
    this.openDock(next.id);
  },
  /** Closes a file's tab in the Files view; the neighbouring file opens in its place. */
  closeFileTab(this: OpenDevvStore, path?: any) {
    const files: string[] = this.eui.openFiles || [];
    const i = files.indexOf(path);
    if (i < 0) return;
    files.splice(i, 1);
    if (this.ui.openFile !== path) return this.changed();
    const next = files[i] || files[i - 1];
    if (next) void this.openFile(next);
    else {
      this.ui.openFile = null;
      this.changed();
    }
  },
  /* Terminal tab (terminal.ts): line-mode commands in the project folder as background jobs of the desktop app or the
     companion, one at a time, with streamed output, Stop, history and Clear. Created on first use. */
  terminal(this: OpenDevvStore): Terminal {
    return (this._term ||= new Terminal({
      project: () => nativeProject(this.ws),
      // reads run only while the tab is on screen in a visible window
      visible: () => this.eui.page === 'code' && this.eui.dock === 'terminal' && (typeof document === 'undefined' || document.visibilityState !== 'hidden'),
      changed: () => this.changed(),
      notify: (text) => this.notify(text),
      // a command can change files: rescan the folder it ran in
      ended: () => {
        const ws = this.ws;
        if (ws) void ws.scan().then(() => this.changed(), () => {});
      },
    }));
  },
  runTerminal(this: OpenDevvStore, command?: any) {
    return this.terminal().run(command);
  },
  stopTerminal(this: OpenDevvStore) {
    this.terminal().stop();
  },
  autoPreview(this: OpenDevvStore) {
    /* the floating card shows the preview; the dock only opens when the user asks */
  },
  setDesign(this: OpenDevvStore, d?: any) {
    try {
      localStorage.setItem('opendevv.design', d);
    } catch {}
    location.href = d === 'legacy' ? 'OpenDevv-v0.dc.html' : 'OpenDevv.dc.html';
  },
  setE(this: OpenDevvStore, k?: any, v?: any) {
    (this.es as any)[k] = v;
    this.saveE();
    // OpenDevv-Graph switches reach the engine (graphConfig) and start indexing when the graph turns on
    if (String(k).startsWith('graph')) this.graphApply();
    this.changed();
  },
  /* ------------------------------------------------------------ graph: fixed fit-to-width layout
   * The canvas never pans, zooms or drags. The layout is scaled to the canvas width and the canvas scrolls vertically
   * (native scrolling). "Follow live" keeps the running node in view; any manual scroll pauses it. */
  selectNode(this: OpenDevvStore, key?: any) {
    this.eui.sel = key && this.eui.sel !== key ? key : null;
    this.eui.hover = null;
    this.eui.flash = null; // a node located from the thread loses its highlight once anything is selected
    // the OpenDevv-Graph step reopens its lookup in the overlay
    if (this.eui.sel && this.es.graphOverlay !== false && String(key).endsWith(':graph'))
      this.openGraph(String(key).slice(0, -':graph'.length), 'lookup');
    this.changed();
  },
  hoverNode(this: OpenDevvStore, key?: any) {
    if (this.eui.hover === key) return;
    this.eui.hover = key;
    this.changed();
  },
  onGScroll(this: OpenDevvStore) {
    if (this.eui.follow) {
      this.eui.follow = false;
      this.changed();
    }
  },
  followLive(this: OpenDevvStore) {
    this.eui.follow = true;
    this.lastFollowKey = null;
    this.changed();
  },
  /* ------------------------------------------------------------ floating preview */
  onFloatDown(this: OpenDevvStore, e?: any) {
    if (e.target.closest && e.target.closest('button')) return;
    const f = this.eui.float || this.floatRect();
    if (!f) return;
    this.fdrag = { x: e.clientX, y: e.clientY, f: { ...f } };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  },
  onFloatMove(this: OpenDevvStore, e?: any) {
    const d = this.fdrag;
    if (!d) return;
    const W = window.innerWidth,
      Hh = window.innerHeight;
    this.eui.float = {
      ...d.f,
      x: Math.max(8, Math.min(W - d.f.w - 8, d.f.x + e.clientX - d.x)),
      y: Math.max(8, Math.min(Hh - d.f.h - 8, d.f.y + e.clientY - d.y)),
    };
    this.changed();
  },
  onFloatUp(this: OpenDevvStore) {
    this.fdrag = null as any;
  },
  liveGraphEl(this: OpenDevvStore) {
    // the canvas element, validated: a stale (detached) node is dropped and the mounted canvas is re-attached
    let el = this.graphRef.current;
    if (el && !el.isConnected) {
      if (this.gRO) {
        this.gRO.disconnect();
        this.gRO = null as any;
      }
      this.graphRef.current = el = null;
    }
    if (!el && typeof document !== 'undefined') {
      const found = document.querySelector('[data-graph-scroll]');
      if (found) {
        this.gRefCb(found);
        el = found;
      }
    }
    return el;
  },
  floatRect(this: OpenDevvStore) {
    // bottom-right of the graph canvas, above its toolbar, clear of the minimap (left:12px, 150px wide) when there is room;
    // on canvases too narrow for both, the minimap hides while the card shows (see mmShow in the view model)
    const g = this.liveGraphEl();
    const W = window.innerWidth,
      Hh = window.innerHeight;
    if (g) {
      const r = g.getBoundingClientRect();
      const w = Math.max(220, Math.min(400, r.width * 0.42));
      const h = Math.round(w * 0.7);
      const minL = r.left + 174;
      this.mmCramped = r.right - w - 12 < minL;
      return { x: Math.max(8, r.right - w - 12), y: Math.max(8, r.bottom - h - 62), w, h };
    }
    return null; // canvas not mounted yet: never guess a spot (it used to land on the composer); the ResizeObserver re-renders once it exists
  },
};

/** Signatures of these methods, merged into the OpenDevvStore instance type. */
export type ShellMethods = typeof shellMethods;
