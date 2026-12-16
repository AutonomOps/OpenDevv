/**
 * beat-boredom/stage.ts
 *
 * One game session inside the play dialog: loads the game's files, sizes the board to the game's shape, mounts it
 * through the kit (BURP.games.mount), relays the HUD (stats pills, goal, progress), records every round in the store
 * and builds the result card and the level picker.
 *
 * The DOM element the game draws into (host) belongs to the dialog's template; React never renders children into
 * it, so the game owns its contents. The session only needs the element (a callback ref) and the size of the box
 * around it (observed), both handed over by hub.ts.
 */
import { burp, type GameMeta, type RoundInfo, type StatRow, type BurpMounted } from './types';
import { store } from './store';
import { ensureGame } from './loader';
import { registerPacman, pacmanGoal } from './pacman/game';

export interface ResultView {
  won: boolean;
  title: string;
  sub: string;
  detail: string;
  score: string;
  stars: number;
  newBest: boolean;
  unlocked: number;
}

export class GameSession {
  meta: GameMeta;
  level: number;
  loading = true;
  error = '';
  stats: StatRow[] = [];
  note = '';
  progress = 0;
  toast = '';
  result: ResultView | null = null;
  /** Board size in CSS pixels (0 until the box was measured). */
  bw = 0;
  bh = 0;
  private g: BurpMounted | null = null;
  private host: HTMLElement | null = null;
  private box = { w: 0, h: 0 };
  private loaded = false;
  private toastT = 0;
  private dead = false;
  private t0 = 0;
  /** Opened by the hub once the play dialog has finished growing in (see release()). */
  private gate = false;

  constructor(meta: GameMeta, level: number, private changed: () => void) {
    this.meta = meta;
    this.level = Math.max(1, Math.floor(level) || 1);
    ensureGame(meta)
      .then(() => {
        if (this.dead) return;
        if (meta.kind === 'pacman') registerPacman();
        this.loaded = true;
        this.loading = false;
        this.fit();
        this.tryMount();
        this.changed();
      })
      .catch((e) => {
        if (this.dead) return;
        this.loading = false;
        this.error = String((e && e.message) || e) || 'The game could not load.';
        this.changed();
      });
  }

  /** The kit's spec of this game (null until its files ran). */
  spec(): any {
    return this.loaded ? burp().games?.spec(this.meta.id) : null;
  }

  /** The game draws its own HUD (Pacman): the dialog hides its stat pills. */
  ownHud(): boolean {
    const s = this.spec();
    return !!(s && s.ownHud);
  }

  goal(): string {
    if (!this.loaded) return this.meta.short;
    try {
      return this.meta.kind === 'pacman' ? pacmanGoal(this.level) : burp().games!.goal(this.meta.id, this.level) || this.meta.short;
    } catch {
      return this.meta.short;
    }
  }

  /** The board element (callback ref from the template). */
  setHost(el: HTMLElement | null): void {
    if (el === this.host) return;
    this.host = el;
    this.tryMount();
  }

  /** Size of the board area; the board takes the game's shape inside it. */
  setBox(w: number, h: number): void {
    if (Math.abs(w - this.box.w) < 1 && Math.abs(h - this.box.h) < 1) return;
    this.box = { w, h };
    if (this.fit()) this.changed();
    this.tryMount();
  }

  /** Board size from the spec: aspect (w / h), or fill [min, max] to take the box's shape. Same rules as Burp's stage. */
  private fit(): boolean {
    const { w: bw, h: bh } = this.box;
    if (bw < 40 || bh < 40) return false;
    const s = this.spec() || {};
    let a = s.aspect || 1;
    if (s.fill && s.fill.length === 2) a = Math.max(s.fill[0], Math.min(s.fill[1], bw / bh));
    else if (!s.fixed && bw / bh < a) a = Math.max(a * 0.72, bw / bh); // narrow boxes: the board grows taller
    let w = Math.min(bw, bh * a), h = w / a;
    if (w < 160) { w = Math.min(bw, 160); h = w / a; }
    w = Math.floor(w); h = Math.floor(h);
    const moved = Math.abs(w - this.bw) > 1 || Math.abs(h - this.bh) > 1;
    this.bw = w; this.bh = h;
    return moved;
  }

  /**
   * Lets the game mount. The hub calls this when the play dialog has finished growing in: games size their canvases
   * from getBoundingClientRect, which includes the dialog's grow-in transform, so a board mounted mid-transition would
   * keep a shrunken, distorted canvas (ResizeObserver does not report transforms).
   */
  release(): void {
    if (this.gate) return;
    this.gate = true;
    this.tryMount();
  }

  private tryMount(): void {
    if (this.dead || this.g || !this.gate || !this.loaded || !this.host || !this.bw) return;
    const B = burp();
    if (!B.games || !B.games.has(this.meta.id)) { this.error = this.meta.name + ' is not available.'; this.changed(); return; }
    this.result = null;
    this.t0 = Date.now();
    store.roundStart(this.meta.id, this.level);
    try {
      this.g = B.games.mount(this.host, this.meta.id, {
        level: this.level,
        sound: () => store.sound(),
        haptics: true,
        onState: (p) => { this.stats = (p && p.stats) || []; this.note = (p && p.note) || ''; this.changed(); },
        onPass: () => this.flash(`Level ${this.level} cleared!`),
        onProgress: (p) => { this.progress = p; this.changed(); },
        onEnd: (info) => this.onEnd(info),
      });
    } catch (e) {
      this.error = String((e && (e as Error).message) || e);
    }
    this.changed();
  }

  private flash(text: string): void {
    this.toast = text;
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => { this.toast = ''; this.changed(); }, 2200);
    this.changed();
  }

  private onEnd(info: RoundInfo & Record<string, unknown>): void {
    if (this.dead) return;
    const won = !!info.won;
    const time = typeof info.time === 'number' ? info.time : (Date.now() - this.t0) / 1000;
    const stars = won ? Math.max(1, Math.min(3, Math.round(Number(info.stars) || 1))) : 0;
    const r = store.roundEnd(this.meta.id, { won, level: this.level, stars, score: info.score, time });
    const score = typeof info.score === 'number' && isFinite(info.score) ? info.score.toLocaleString('en-US') : '';
    this.result = {
      won,
      title: won ? `Level ${this.level} cleared` : 'So close',
      sub: won ? (stars === 3 ? 'A perfect run.' : stars === 2 ? 'Nicely done.' : 'Cleared. Three stars next time?') : `Level ${this.level} is still waiting for you.`,
      detail: String(info.detail || ''),
      score,
      stars,
      newBest: r.newBest && !!score,
      unlocked: r.unlocked,
    };
    this.changed();
  }

  /** Plays a level (the next one, a replay or a pick from the level sheet). */
  play(level: number): void {
    const unlocked = store.rec(this.meta.id).level;
    this.level = Math.max(1, Math.min(unlocked, Math.floor(level) || 1));
    this.result = null; this.stats = []; this.note = ''; this.progress = 0;
    if (this.g) {
      store.roundStart(this.meta.id, this.level);
      this.t0 = Date.now();
      this.g.play(this.level);
    } else this.tryMount();
    this.changed();
  }

  next(): void { this.play(this.level + 1); }
  retry(): void { this.play(this.level); }

  /** Rows of the level sheet: every unlocked level of the last few dozen, the next six locked ones. */
  levels(): Array<{ n: number; stars: number; locked: boolean; current: boolean }> {
    const r = store.rec(this.meta.id), top = r.level, from = Math.max(1, top - 41), out = [];
    for (let n = from; n <= top + 6; n++) out.push({ n, stars: r.levelStars[String(n)] || 0, locked: n > top, current: n === this.level });
    return out;
  }

  destroy(): void {
    this.dead = true;
    clearTimeout(this.toastT);
    if (this.g) { try { this.g.destroy(); } catch (e) { console.error(e); } }
    this.g = null;
    if (this.host) this.host.innerHTML = '';
  }
}
