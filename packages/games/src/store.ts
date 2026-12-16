/**
 * beat-boredom/store.ts
 *
 * Progress and settings of Beat Boredom, kept in localStorage on this device.
 *
 *   opendevv.games.v1        StoreState: per game the unlocked level, best score, stars per level, plays, wins, time
 *                           played and last round; sound; the daily streak; recently played ids
 *   opendevv.games.enabled   '1' | '0'  Games mode (Settings → Games). Off hides the launcher and the suggestions.
 *   opendevv.games.suggest   '1' | '0'  Suggest a game while OpenDevv works (only read when Games mode is on).
 *
 * The Burp kit keeps its own personal bests under 'burp:best:v1' (beat-boredom/burp/engine/kit.js, A.best).
 *
 * Every change fires window 'opendevv:games-changed' (progress) or 'opendevv:games-mode' (settings), and other tabs or
 * frames pick changes up through the storage event, so the launcher, the AI coding suggestion and the settings card
 * always agree without sharing objects.
 */
import type { GameRecord, RoundInfo, StoreState } from './types';

const KEY = 'opendevv.games.v1';
const KEY_ON = 'opendevv.games.enabled';
const KEY_SUGGEST = 'opendevv.games.suggest';
const EV_CHANGED = 'opendevv:games-changed';
const EV_MODE = 'opendevv:games-mode';
/** Per-level stars are kept for this many levels per game (newest first wins); totals stay exact. */
const MAX_LEVEL_STARS = 400;

function blank(): StoreState {
  return { v: 1, games: {}, sound: true, streak: { days: 0, last: '' }, recent: [] };
}

function blankRec(): GameRecord {
  return { level: 1, lastLevel: 1, best: 0, stars: 0, wins: 0, losses: 0, plays: 0, time: 0, last: 0, levelStars: {} };
}

function readJson(): StoreState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || raw.v !== 1 || typeof raw.games !== 'object') return blank();
    const s = blank();
    s.sound = raw.sound !== false;
    s.streak = raw.streak && typeof raw.streak.days === 'number' ? { days: raw.streak.days, last: String(raw.streak.last || '') } : s.streak;
    s.recent = Array.isArray(raw.recent) ? raw.recent.filter((x: unknown) => typeof x === 'string').slice(0, 12) : [];
    for (const id of Object.keys(raw.games)) s.games[id] = { ...blankRec(), ...raw.games[id], levelStars: { ...(raw.games[id].levelStars || {}) } };
    return s;
  } catch {
    return blank();
  }
}

let cache: StoreState | null = null;

function state(): StoreState {
  if (!cache) cache = readJson();
  return cache;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state()));
  } catch {
    /* private mode or quota: progress lives for this session only */
  }
  window.dispatchEvent(new Event(EV_CHANGED));
}

/** Local calendar day, 'YYYY-MM-DD'. */
function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function flag(key: string, dflt: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v == null ? dflt : v === '1';
  } catch {
    return dflt;
  }
}

function setFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EV_MODE));
}

// Another tab or the Extras frame changed something: drop the cache and tell this page.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    cache = null;
    window.dispatchEvent(new Event(EV_CHANGED));
  } else if (e.key === KEY_ON || e.key === KEY_SUGGEST) window.dispatchEvent(new Event(EV_MODE));
});

export interface RoundResult {
  /** Highest unlocked level after this round. */
  unlocked: number;
  /** This round beat the stored best score. */
  newBest: boolean;
  /** Stars this level gained over its previous best (0 when it did not improve). */
  starsGained: number;
  /** Streak in days after this round. */
  streak: number;
}

export const store = {
  EV_CHANGED,
  EV_MODE,

  /** Record of one game (a fresh blank record when it was never played). */
  rec(id: string): GameRecord {
    return state().games[id] || blankRec();
  },

  sound(): boolean {
    return state().sound;
  },
  setSound(on: boolean): void {
    state().sound = on;
    save();
  },

  /** Games mode: the launcher button, the All games dialog and the AI coding suggestion. On by default. */
  enabled(): boolean {
    return flag(KEY_ON, true);
  },
  setEnabled(on: boolean): void {
    setFlag(KEY_ON, on);
  },
  /** Suggest a game while OpenDevv works. On by default; ignored while Games mode is off. */
  suggest(): boolean {
    return flag(KEY_SUGGEST, true);
  },
  setSuggest(on: boolean): void {
    setFlag(KEY_SUGGEST, on);
  },

  /** Most recent game ids, newest first. */
  recent(): string[] {
    return state().recent.slice();
  },

  /** A round starts: remember the level and move the game to the front of the recent list. */
  roundStart(id: string, level: number): void {
    const s = state();
    const r = (s.games[id] = s.games[id] || blankRec());
    r.lastLevel = Math.max(1, Math.floor(level) || 1);
    s.recent = [id, ...s.recent.filter((x) => x !== id)].slice(0, 12);
    save();
  },

  /** A round ended: count it, keep the best, unlock the next level when it was won, extend the daily streak. */
  roundEnd(id: string, info: RoundInfo): RoundResult {
    const s = state();
    const r = (s.games[id] = s.games[id] || blankRec());
    const lvl = Math.max(1, Math.floor(info.level) || 1);
    r.plays += 1;
    r.time += Math.max(0, Math.round(info.time || 0));
    r.last = Date.now();
    const score = typeof info.score === 'number' && isFinite(info.score) ? info.score : 0;
    const newBest = score > r.best;
    if (newBest) r.best = score;
    let starsGained = 0;
    if (info.won) {
      r.wins += 1;
      r.level = Math.max(r.level, lvl + 1);
      const st = Math.max(1, Math.min(3, Math.round(info.stars || 1)));
      const prev = r.levelStars[String(lvl)] || 0;
      if (st > prev) {
        starsGained = st - prev;
        r.stars += starsGained;
        r.levelStars[String(lvl)] = st;
        const keys = Object.keys(r.levelStars);
        if (keys.length > MAX_LEVEL_STARS) keys.map(Number).sort((a, b) => a - b).slice(0, keys.length - MAX_LEVEL_STARS).forEach((k) => delete r.levelStars[String(k)]);
      }
    } else r.losses += 1;
    // daily streak: today continues yesterday's run, a gap starts over
    const t = today();
    if (s.streak.last !== t) {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      s.streak = { days: s.streak.last === today(y) ? s.streak.days + 1 : 1, last: t };
    }
    save();
    return { unlocked: r.level, newBest, starsGained, streak: s.streak.days };
  },

  /** Totals for the dialog header and the settings card. */
  totals(): { stars: number; cleared: number; plays: number; time: number; streak: number; played: number } {
    const s = state();
    let stars = 0, cleared = 0, plays = 0, time = 0, played = 0;
    for (const id of Object.keys(s.games)) {
      const r = s.games[id];
      stars += r.stars;
      cleared += Math.max(0, r.level - 1);
      plays += r.plays;
      time += r.time;
      if (r.plays > 0) played += 1;
    }
    // the streak counts only while it is alive (today or yesterday)
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const alive = s.streak.last === today() || s.streak.last === today(y);
    return { stars, cleared, plays, time, streak: alive ? s.streak.days : 0, played };
  },

  /** Forget every game's progress (settings keep their values). */
  reset(): void {
    const sound = state().sound;
    cache = blank();
    cache.sound = sound;
    save();
  },

  /** Subscribe to progress and settings changes. Returns the unsubscribe function. */
  on(fn: () => void): () => void {
    window.addEventListener(EV_CHANGED, fn);
    window.addEventListener(EV_MODE, fn);
    return () => {
      window.removeEventListener(EV_CHANGED, fn);
      window.removeEventListener(EV_MODE, fn);
    };
  },
};
