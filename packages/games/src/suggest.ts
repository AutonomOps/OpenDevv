/**
 * beat-boredom/suggest.ts
 *
 * Two small controllers for the other Beat Boredom design components:
 *
 *   Suggest      the card in AI Coding's activity stream: while OpenDevv works on a task (after a few seconds, so a
 *                quick answer never shows it) it offers one game and, below, every game as compact cards in rows of
 *                five or six. "Not now" folds it to one line for this run; "Don't suggest" turns suggestions off.
 *   SettingsCard Settings → Games: Games mode (the launcher and the suggestions), suggestions, sound, progress
 *                totals and a two-step reset.
 *
 * Both follow the store (store.ts), so a change in one place shows everywhere at once.
 */
import { GAMES, PACMAN_ID, game } from './catalog';
import { store } from './store';
import { hub } from './hub';
import type { GameMeta, Rect } from './types';

/** Seconds a run has to last before the suggestion shows. */
const DELAY = 6;

const rectOf = (el: Element | null | undefined): Rect | null => {
  if (!el) return null;
  const r = (el as HTMLElement).getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export class Suggest {
  private running = false;
  private since = 0;
  private timer = 0;
  private folded = false;
  private shuffle = 0;
  private width = 0;
  private ro: ResizeObserver | null = null;
  private el: HTMLElement | null = null;
  private off: () => void;
  private offHub: () => void;

  constructor(private changed: () => void) {
    this.off = store.on(changed);
    this.offHub = hub().subscribe(changed);
  }

  /** Follows OpenDevv's "working" state (the isThinking value of the app view). */
  setRunning(on: boolean): void {
    if (on === this.running) return;
    this.running = on;
    clearTimeout(this.timer);
    if (on) {
      this.since = Date.now(); this.folded = false; this.shuffle = Math.floor(Math.random() * 1000);
      hub().warm(); // a run started: the suggestion may show soon, so the games download while OpenDevv works
      this.timer = window.setTimeout(() => this.changed(), DELAY * 1000 + 50);
    }
    this.changed();
  }

  /** The game to offer: Pacman until it was played once, then the least recently played, rotating on Shuffle. */
  private pickGame(): GameMeta {
    if (store.rec(PACMAN_ID).plays === 0) return game(PACMAN_ID)!;
    const order = GAMES.slice().sort((a, b) => store.rec(a.id).last - store.rec(b.id).last);
    const pool = order.slice(0, 6);
    return pool[this.shuffle % pool.length];
  }

  private reason(g: GameMeta): string {
    const r = store.rec(g.id);
    if (!r.plays) return g.id === PACMAN_ID ? 'New: the review bots chase you through the repo' : 'You have not tried this one yet';
    if (r.level > 1) return `Continue at level ${r.level}`;
    return `${g.minutes} a level`;
  }

  /** Measures the card's width so the game cards sit in rows of five or six. */
  sizeRef = (el: HTMLElement | null): void => {
    if (el === this.el) return;
    this.ro?.disconnect(); this.el = el;
    if (!el) return;
    this.ro = new ResizeObserver(() => { const w = el.getBoundingClientRect().width; if (Math.abs(w - this.width) > 4) { this.width = w; this.changed(); } });
    this.ro.observe(el);
  };

  view() {
    const H = hub();
    const show = store.enabled() && store.suggest() && this.running && Date.now() - this.since >= DELAY * 1000;
    const g = this.pickGame(), w = this.width || 600;
    const cols = w >= 600 ? 6 : w >= 480 ? 5 : w >= 360 ? 4 : 3;
    return {
      show, folded: this.folded, open: !this.folded, iconsReady: H.iconsReady, iconsNever: H.iconsNever,
      pick: H.card(g), reason: this.reason(g), cols: `repeat(${cols}, minmax(0, 1fr))`,
      cards: GAMES.map((x) => H.card(x)),
      sizeRef: this.sizeRef,
      onPlay: (e: { currentTarget?: Element }) => H.openGame(g.id, rectOf(e && e.currentTarget)),
      onShuffle: () => { this.shuffle++; this.changed(); },
      onFold: () => { this.folded = true; this.changed(); },
      onUnfold: () => { this.folded = false; this.changed(); },
      onNever: () => store.setSuggest(false),
      onAll: (e: { currentTarget?: Element }) => H.openHub(rectOf(e && e.currentTarget)),
    };
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.ro?.disconnect();
    this.off();
    this.offHub();
  }
}

export class SettingsCard {
  private confirm = false;
  private confirmT = 0;
  private off: () => void;

  constructor(private changed: () => void) {
    this.off = store.on(changed);
  }

  view() {
    const t = store.totals(), on = store.enabled(), sug = store.suggest(), snd = store.sound();
    // the same switch as the other Settings rows (OpenDevv.dc.html): 38 × 22 track, 18 px knob
    const sw = (v: boolean) => ({ bg: v ? 'var(--e-accent, #2F6BFF)' : 'var(--line-3, #CBD2DD)', knob: v ? '18px' : '2px', on: v });
    return {
      enabled: on, suggest: sug, sound: snd, sugDim: on ? '1' : '.45',
      swOn: sw(on), swSug: sw(on && sug), swSnd: sw(snd),
      totals: `${t.played} of ${GAMES.length} games played · ${t.cleared.toLocaleString('en-US')} levels cleared · ${t.stars.toLocaleString('en-US')} stars`,
      confirm: this.confirm, resetLabel: this.confirm ? 'Click again to reset' : 'Reset progress',
      toggleEnabled: () => store.setEnabled(!store.enabled()),
      toggleSuggest: () => { if (store.enabled()) store.setSuggest(!store.suggest()); },
      toggleSound: () => store.setSound(!store.sound()),
      openGames: (e: { currentTarget?: Element }) => { if (!store.enabled()) store.setEnabled(true); hub().openHub(rectOf(e && e.currentTarget)); },
      reset: () => {
        if (!this.confirm) { this.confirm = true; clearTimeout(this.confirmT); this.confirmT = window.setTimeout(() => { this.confirm = false; this.changed(); }, 3500); this.changed(); return; }
        this.confirm = false; clearTimeout(this.confirmT); store.reset();
      },
    };
  }

  dispose(): void {
    clearTimeout(this.confirmT);
    this.off();
  }
}
