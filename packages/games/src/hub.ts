/**
 * beat-boredom/hub.ts
 *
 * The games launcher of OpenDevv: one controller (a singleton) shared by every BeatBoredom design component on the
 * page, so the launcher button, the AI coding suggestion and the settings card drive the same dialogs.
 *
 *   Launcher button (bottom right) → click: the ten originals fly out around it on two arcs and the button turns
 *   into "All games" → click again: the All games dialog grows out of the button. Clicking a game (in the ring, the
 *   dialog or the suggestion) opens the play dialog, grown out of the thing that was clicked.
 *
 * Both dialogs sit on a "morphed back screen": the page behind is dimmed and blurred inside a circle that grows from
 * the origin of the click. While a dialog is open everything else on the page is inert (keyboard and screen
 * readers stay inside), Escape closes the top layer, and focus returns to whatever opened it.
 *
 * view() returns flat values for the template (BeatBoredom.dc.html); handlers are stable functions.
 */
import { GAMES, LEGACY, FILTERS, PACMAN_ID, GLYPHS, game } from './catalog';
import { store } from './store';
import { ensureIcons, iconsNeverDraw, prefetch, warmGames } from './loader';
import { GameSession } from './stage';
import { plan } from './pacman/story';
import type { GameMeta, Rect } from './types';

type Phase = 'from' | 'in' | 'out';
interface Layer {
  phase: Phase;
  origin: Rect | null;
  root: HTMLElement | null;
  opener: Element | null;
  /** The grow-in has finished: transitions are off (the panel sits at its final size) and the board may mount. */
  settled: boolean;
}

const reduced = () => !!(window.OPENDEVV_REDUCED_MOTION || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
const rectOf = (el: Element | null | undefined): Rect | null => {
  if (!el || !(el as HTMLElement).getBoundingClientRect) return null;
  const r = (el as HTMLElement).getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/**
 * Positions of the ten originals around the button: 4 on the inner arc, 6 on the outer (degrees from the left, up).
 * The inner arc starts at 18°, above the "All games" label that shows left of the open button (BeatBoredom.dc.html):
 * lower, the label covered its first game, Tower Stacker. Its steps stay 26° apart, so it ends just past upright, at 96°.
 */
const ARC = [[0, 18], [0, 44], [0, 70], [0, 96], [1, 4], [1, 20.4], [1, 36.8], [1, 53.2], [1, 69.6], [1, 86]];

export class Hub {
  orbit = false;
  hover = '';
  filter = 'all';
  iconsReady = false;
  /**
   * The 3D icons can never draw on this page (no WebGL, or software WebGL where the page's 3D is decoration:
   * iconsNeverDraw in loader.ts), so the templates show each game's glyph in their place. Never true while the icons
   * are only loading, and never with a GPU: there the templates render exactly as before.
   */
  iconsNever = false;
  hub: Layer | null = null;
  play: Layer | null = null;
  session: GameSession | null = null;
  levelsOpen = false;
  private subs = new Set<() => void>();
  private inertEls: HTMLElement[] = [];
  private boxRO: ResizeObserver | null = null;
  private boxEl: HTMLElement | null = null;
  private hostEl: HTMLElement | null = null;
  private pending = false;
  private warmed = false;

  /** ensureIcons() answered: the icons are ready, or (iconsNever) they never will be and the glyphs show instead. */
  private iconsLoaded = (ok: boolean): void => {
    this.iconsNever = iconsNeverDraw();
    this.iconsReady = !this.iconsNever && (ok || this.iconsReady);
    this.emit();
  };

  constructor() {
    store.on(() => this.emit());
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('resize', () => { if (this.boxEl) this.session?.setBox(this.boxEl.clientWidth, this.boxEl.clientHeight); this.emit(); });
    prefetch();
    ensureIcons().then(this.iconsLoaded).catch(() => undefined);
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Coalesces change notifications into one per task (a microtask, so it also runs in frames that are not painted). */
  emit = (): void => {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => { this.pending = false; this.subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); });
  };

  // ── the launcher button and the ring ──
  fab = (e?: { currentTarget?: Element }): void => {
    if (!store.enabled()) return;
    if (!this.orbit) {
      this.orbit = true;
      this.warm();
      ensureIcons().then(this.iconsLoaded).catch(() => undefined);
    } else this.openHub(rectOf(e && e.currentTarget) || this.fabRect());
    this.emit();
  };
  closeOrbit = (): void => { if (this.orbit) { this.orbit = false; this.hover = ''; this.emit(); } };

  private fabRect(): Rect {
    return { x: window.innerWidth - 16 - 64, y: window.innerHeight - 18 - 64, w: 64, h: 64 };
  }

  // ── the All games dialog ──
  openHub = (origin?: Rect | null): void => {
    if (!store.enabled()) return;
    this.warm();
    this.orbit = false;
    if (this.hub && this.hub.phase !== 'out') return;
    this.hub = { phase: 'from', origin: origin || this.fabRect(), root: this.hub ? this.hub.root : null, opener: document.activeElement, settled: false };
    this.enter(this.hub);
  };
  closeHub = (): void => this.leave('hub');

  // ── the play dialog ──
  openGame = (id: string, origin?: Rect | null, level?: number): void => {
    const meta = game(id);
    if (!meta || !store.enabled()) return;
    this.orbit = false;
    this.levelsOpen = false;
    if (this.session) this.session.destroy();
    const lv = level || store.rec(id).level;
    this.session = new GameSession(meta, lv, this.emit);
    // the board elements stay mounted when one game replaces another, so their refs do not fire again: hand them over
    if (this.hostEl && this.hostEl.isConnected) this.session.setHost(this.hostEl);
    if (this.boxEl && this.boxEl.isConnected) this.session.setBox(this.boxEl.clientWidth, this.boxEl.clientHeight);
    // a game opened while another one is showing keeps the same dialog element (its ref does not fire again)
    this.play = { phase: 'from', origin: origin || this.fabRect(), root: this.play ? this.play.root : null, opener: this.play ? this.play.opener : document.activeElement, settled: false };
    this.enter(this.play);
  };
  closeGame = (): void => this.leave('play');

  /**
   * Runs the grow-in: one frame in the 'from' pose, then 'in', then 'settled'.
   * Settling matters for the play dialog: games measure their board with getBoundingClientRect, which includes the
   * panel's grow-in transform (a non-uniform scale), and ResizeObserver never reports the transform ending. So the
   * game mounts only after the grow-in, with the transition switched off so the panel is at its final size even where
   * frames are not painted (a throttled tab, the design preview).
   */
  private enter(L: Layer): void {
    document.documentElement.style.overflow = 'hidden';
    const rm = reduced();
    L.settled = false;
    if (rm) L.phase = 'in';
    this.emit();
    // the 'from' pose renders first (microtask), the browser paints it, then the layer moves in and transitions
    setTimeout(() => {
      if (L.phase === 'from') L.phase = 'in';
      this.emit();
      setTimeout(() => this.syncFocus(L), 60);
      setTimeout(() => {
        if (L.phase !== 'in' || L.settled) return;
        L.settled = true;
        this.emit();
        // after the settled render is committed, the board measures its real size
        if (L === this.play) setTimeout(() => { if (L === this.play && L.phase === 'in') this.session?.release(); }, 40);
      }, rm ? 0 : 620);
    }, 40);
  }

  private leave(which: 'hub' | 'play'): void {
    const L = which === 'hub' ? this.hub : this.play;
    if (!L || L.phase === 'out') return;
    L.phase = 'out';
    L.settled = false; // the transition comes back for the way out
    this.levelsOpen = false;
    this.emit();
    setTimeout(() => {
      if (which === 'play') { if (this.play === L) { this.play = null; this.session?.destroy(); this.session = null; } }
      else if (this.hub === L) this.hub = null;
      if (!this.hub && !this.play) document.documentElement.style.overflow = '';
      this.syncInert();
      const back = (this.play && this.play.root) || (this.hub && this.hub.root) || L.opener;
      try { (back as HTMLElement | null)?.focus?.({ preventScroll: true }); } catch { /* element is gone */ }
      this.emit();
    }, reduced() ? 0 : 430);
  }

  // ── refs from the template ──
  hubRoot = (el: HTMLElement | null): void => { if (this.hub && this.hub.root !== el) { this.hub.root = el; this.syncInert(); } };
  playRoot = (el: HTMLElement | null): void => { if (this.play && this.play.root !== el) { this.play.root = el; this.syncInert(); } };
  boardHost = (el: HTMLElement | null): void => { this.hostEl = el; this.session?.setHost(el); };
  boardBox = (el: HTMLElement | null): void => {
    if (el === this.boxEl) return;
    this.boxRO?.disconnect(); this.boxEl = el;
    if (!el) return;
    // layout size (clientWidth/Height): the dialog grows in with a transform, which must not shrink the board
    const measure = () => this.session?.setBox(el.clientWidth, el.clientHeight);
    this.boxRO = new ResizeObserver(measure);
    this.boxRO.observe(el);
    measure(); // ResizeObserver only reports on painted frames; measure once right away as well
    setTimeout(measure, 120);
  };

  /** Everything outside the top dialog becomes inert (siblings along its ancestor chain). */
  private syncInert(): void {
    this.inertEls.forEach((e) => e.removeAttribute('inert'));
    this.inertEls = [];
    const top = (this.play && this.play.root) || (this.hub && this.hub.root);
    if (!top) return;
    for (let a: HTMLElement | null = top; a && a !== document.body && a.parentElement; a = a.parentElement) {
      Array.from(a.parentElement.children).forEach((sib) => {
        if (sib === a || !(sib instanceof HTMLElement) || /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(sib.tagName) || sib.hasAttribute('inert')) return;
        sib.setAttribute('inert', ''); this.inertEls.push(sib);
      });
    }
  }

  private syncFocus(L: Layer): void {
    if (!L.root || L.phase === 'out') return;
    const t = L.root.querySelector<HTMLElement>('[data-bb-autofocus]') || L.root;
    try { t.focus({ preventScroll: true }); } catch { /* ignore */ }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    if (this.levelsOpen) { this.levelsOpen = false; this.emit(); }
    else if (this.play) this.closeGame();
    else if (this.hub) this.closeHub();
    else if (this.orbit) this.closeOrbit();
    else return;
    e.stopPropagation();
  }

  // ── play dialog actions ──
  restart = (): void => { this.levelsOpen = false; this.session?.retry(); };
  next = (): void => this.session?.next();
  retry = (): void => this.session?.retry();
  toggleLevels = (): void => { this.levelsOpen = !this.levelsOpen; this.emit(); };
  pickLevel = (n: number): void => { this.levelsOpen = false; this.session?.play(n); };
  toggleSound = (): void => store.setSound(!store.sound());
  allGames = (): void => { const o = this.play && this.play.origin; this.closeGame(); if (!this.hub) this.openHub(o); };
  setFilter = (id: string): void => { this.filter = id; this.emit(); };
  setHover = (id: string): void => {
    if (this.hover === id) return;
    this.hover = id;
    const g = id ? game(id) : null;
    if (g) warmGames([g]); // the card under the pointer first
    this.emit();
  };

  /** Downloads every game in the background (once): the user is about to pick one. */
  warm = (): void => {
    if (this.warmed) return;
    this.warmed = true;
    warmGames(GAMES);
  };

  // ── view helpers ──
  /** Transform that puts a centred panel of size fw × fh onto the origin rectangle. */
  private fromTf(o: Rect | null, fw: number, fh: number): string {
    if (!o) return 'translateY(24px) scale(.96)';
    const vw = window.innerWidth, vh = window.innerHeight;
    const tx = o.x + o.w / 2 - vw / 2, ty = o.y + o.h / 2 - vh / 2;
    return `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${Math.max(0.04, o.w / fw).toFixed(3)},${Math.max(0.04, o.h / fh).toFixed(3)})`;
  }

  /** Back screen and panel styles of a layer. */
  layerView(L: Layer | null, fw: number, fh: number) {
    if (!L) return null;
    const vw = window.innerWidth, vh = window.innerHeight, o = L.origin || this.fabRect();
    const ox = o.x + o.w / 2, oy = o.y + o.h / 2, R = Math.ceil(Math.hypot(Math.max(ox, vw - ox), Math.max(oy, vh - oy))) + 60;
    const shown = L.phase === 'in', rm = reduced();
    return {
      clip: shown ? `circle(${R}px at ${ox}px ${oy}px)` : `circle(0px at ${ox}px ${oy}px)`,
      tf: shown ? 'none' : this.fromTf(o, fw, fh),
      op: shown ? '1' : '0',
      tr: rm || L.settled ? 'none' : 'transform .56s cubic-bezier(.2,.85,.18,1), opacity .32s ease, border-radius .56s ease',
      clipTr: rm || L.settled ? 'none' : 'clip-path .62s cubic-bezier(.2,.8,.2,1)',
      radius: shown ? '30px' : '44px',
    };
  }

  /** Card values shared by the dialog, the ring and the AI coding suggestion. */
  card(g: GameMeta) {
    const r = store.rec(g.id), played = r.plays > 0;
    return {
      id: g.id, name: g.name, short: g.short, how: g.how, icon: g.icon, glyph: GLYPHS[g.id], a: g.hue[0], b: g.hue[1], minutes: g.minutes,
      level: 'Level ' + r.level, levelN: r.level, label: g.name + ', Level ' + r.level,
      stars: r.stars, starsText: '★ ' + r.stars, isNew: !played, played,
      play: this.hover === g.id, is3d: g.cat === '3d',
      onClick: (e: { currentTarget?: Element }) => this.openGame(g.id, rectOf(e && e.currentTarget)),
      onEnter: () => this.setHover(g.id), onLeave: () => this.setHover(''),
    };
  }

  view() {
    const on = store.enabled(), vw = window.innerWidth, vh = window.innerHeight, small = vw < 560;
    const r1 = small ? 96 : 112, r2 = small ? 168 : 196, open = this.orbit && on;
    const orbitItems = LEGACY.map((g, i) => {
      const [ring, deg] = ARC[i], r = ring ? r2 : r1, a = (deg * Math.PI) / 180;
      const x = -Math.cos(a) * r, y = -Math.sin(a) * r;
      return {
        ...this.card(g),
        tf: open ? `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(1)` : 'translate(0px,0px) scale(.25)',
        op: open ? '1' : '0',
        delay: `${open ? i * 34 : (LEGACY.length - i) * 18}ms`,
        tipOp: this.hover === g.id && open ? '1' : '0',
        events: open ? 'auto' : 'none',
      };
    });
    const t = store.totals(), pl = plan(store.rec(PACMAN_ID).level), pac = this.card(game(PACMAN_ID)!);
    const F = FILTERS.find((f) => f.id === this.filter) || FILTERS[0];
    const hubW = Math.min(1180, vw - (small ? 12 : 32)), hubH = Math.min(880, vh - (small ? 12 : 36));
    const playW = Math.min(1300, vw - (small ? 8 : 24)), playH = Math.min(940, vh - (small ? 8 : 24));
    const hubV = this.layerView(this.hub, hubW, hubH), playV = this.layerView(this.play, playW, playH);
    const S = this.session;
    const recent = store.recent().map((id) => game(id)).filter((g): g is GameMeta => !!g).slice(0, 5).map((g) => this.card(g));
    return {
      on, small, iconsReady: this.iconsReady, iconsNever: this.iconsNever,
      fab: { open, aria: open ? 'Open all games' : 'Games', gpOp: open ? '0' : '1', gpTf: open ? 'rotate(-90deg) scale(.6)' : 'none', gridOp: open ? '1' : '0', gridTf: open ? 'none' : 'rotate(90deg) scale(.6)', labelOp: open ? '1' : '0', labelTf: open ? 'none' : 'translateX(12px)' },
      onFab: this.fab, closeOrbit: this.closeOrbit, orbit: open,
      ringOp: open ? '1' : '0', ringTf: open ? 'scale(1) rotate(0deg)' : 'scale(.4) rotate(-40deg)',
      ring1: { size: r1 * 2 + 'px', right: 48 - r1 + 'px', bottom: 50 - r1 + 'px' },
      ring2: { size: r2 * 2 + 'px', right: 48 - r2 + 'px', bottom: 50 - r2 + 'px' },
      orbitItems,
      // the All games dialog
      hubOn: !!this.hub, hubV, closeHub: this.closeHub, hubRoot: this.hubRoot,
      totals: { stars: t.stars.toLocaleString('en-US'), cleared: t.cleared.toLocaleString('en-US'), streak: t.streak + (t.streak === 1 ? ' day' : ' days'), played: `${t.played} of ${GAMES.length}` },
      hero: { ...pac, chapter: `Chapter ${pl.chapterNo} · ${pl.chapter.title}`, levelName: pl.name, line: pl.chapter.line, crew: pl.chapter.crew.map((id, i) => ({ id, delay: i * 0.4 })), accent: pl.chapter.accent, cta: `Play level ${store.rec(PACMAN_ID).level}`, show: this.filter === 'all' },
      filters: FILTERS.map((f) => ({ id: f.id, label: f.label, on: f.id === this.filter, bg: f.id === this.filter ? '#FFFFFF' : 'rgba(255,255,255,.06)', fg: f.id === this.filter ? '#0B1220' : 'rgba(226,234,255,.82)', bd: f.id === this.filter ? '#FFFFFF' : 'rgba(255,255,255,.1)', onClick: () => this.setFilter(f.id) })),
      cards: GAMES.filter((g) => F.test(g)).map((g) => this.card(g)),
      recent, hasRecent: recent.length > 0,
      // the play dialog
      playOn: !!this.play, playV, closeGame: this.closeGame, playRoot: this.playRoot, boardHost: this.boardHost, boardBox: this.boardBox,
      g: S ? {
        ...this.card(S.meta), lvl: 'Level ' + S.level.toLocaleString('en-US'), goal: S.goal(), loading: S.loading, error: S.error,
        stats: S.ownHud() ? [] : S.stats.slice(0, 4), note: S.ownHud() ? '' : S.note, progress: (Math.max(0, Math.min(1, S.progress)) * 100).toFixed(1) + '%',
        toast: S.toast, toastOp: S.toast ? '1' : '0', bw: S.bw + 'px', bh: S.bh + 'px', ready: S.bw > 0,
        result: S.result ? { ...S.result, stars: [1, 2, 3].map((k) => ({ on: k <= S.result!.stars, delay: 160 + k * 140 + 'ms', color: k <= S.result!.stars ? '#FFC83D' : 'rgba(255,255,255,.16)' })), hasScore: !!S.result.score, hasDetail: !!S.result.detail } : null,
        levelsOpen: this.levelsOpen, levels: this.levelsOpen ? S.levels().map((l) => ({ ...l, label: String(l.n), aria: 'Level ' + l.n + (l.locked ? ', locked' : l.stars ? ', ' + l.stars + (l.stars === 1 ? ' star' : ' stars') : ''), starsText: l.stars ? '★'.repeat(l.stars) : '', bg: l.current ? '#2F6BFF' : l.locked ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.07)', fg: l.locked ? 'rgba(255,255,255,.28)' : '#FFFFFF', cursor: l.locked ? 'not-allowed' : 'pointer', onClick: () => { if (!l.locked) this.pickLevel(l.n); } })) : [],
      } : null,
      sound: store.sound(), soundLabel: store.sound() ? 'Sound on' : 'Sound off',
      restart: this.restart, next: this.next, retry: this.retry, toggleLevels: this.toggleLevels, toggleSound: this.toggleSound, allGames: this.allGames,
      vh: vh + 'px', hubW: hubW + 'px', hubH: hubH + 'px', playW: playW + 'px', playH: playH + 'px', hubPad: small ? '14px' : '26px',
    };
  }
}

let single: Hub | null = null;
/** The page's one hub (created on first use). */
export function hub(): Hub {
  if (!single) single = new Hub();
  return single;
}
