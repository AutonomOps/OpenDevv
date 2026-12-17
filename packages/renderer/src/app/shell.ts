/**
 * opendevv/app/shell.ts
 *
 * Shell state: pages, the fisheye dock, design switch, graph selection, follow-live and the floating preview card.
 */
import type { OpenDevvStore } from './OpenDevvStore';
import { DOCK, ensureSkills } from './constants';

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
    const d = DOCK.find((x) => x.id === id);
    if (!d) return;
    if (this.eui.dock === id) {
      this.eui.dock = null;
      this.changed();
      return;
    }
    this.eui.dock = id;
    this.ui.tab = d.tab;
    this.ui.tabTouchedAt = Date.now();
    this.changed();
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
