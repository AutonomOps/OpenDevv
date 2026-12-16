/**
 * beat-boredom/types.ts
 *
 * Shared types of Beat Boredom, OpenDevv's games module (games to play while an agent works).
 *
 * Two kinds of games live here:
 *   - 'burp'   one of the Burp.games modules copied into beat-boredom/burp/ (plain ES5 files that register with
 *              BURP.games.def and are played through BURP.games.mount; contract in beat-boredom/burp/engine/kit.js)
 *   - 'pacman' Pacman (OpenDevv theme), written in TypeScript under beat-boredom/pacman/. It registers with the same
 *              kit (BURP.games.def), so the stage plays every game through one code path.
 */

/** Which engine runs a game. */
export type GameKind = 'burp' | 'pacman';

/** Shelf a game sits on in the All games dialog. */
export type GameCategory = 'puzzle' | 'arcade' | '3d';

/** One game in the catalog (catalog.ts). */
export interface GameMeta {
  /** Burp id (folder name under beat-boredom/burp/games/) or 'pacman-opendevv'. */
  id: string;
  /** Display name. */
  name: string;
  /** One line for cards. */
  short: string;
  /** How to play, two sentences at most. */
  how: string;
  cat: GameCategory;
  kind: GameKind;
  /** X3G object id drawn as the game's 3D icon (gm-*, glossy catalog ids, rope-rescue/hero or a bot-* robot). */
  icon: string;
  /** Two colours: card gradient and accents. */
  hue: [string, string];
  /** One of the ten original WinCode games (they ring the launcher button). */
  legacy: boolean;
  /** Shared helper file of the game's group (beat-boredom/burp/games/_shared/<group>.js), '' for none. */
  group: string;
  /** The game's own files, in load order, relative to beat-boredom/. */
  files: string[];
  /** Typical length of one level, shown on cards. */
  minutes: string;
}

/** What the store keeps per game (localStorage, store.ts). */
export interface GameRecord {
  /** Highest unlocked level (levels have no end). */
  level: number;
  /** Level the player last started. */
  lastLevel: number;
  /** Best score of any round. */
  best: number;
  /** Stars earned, summed over the best result of every level. */
  stars: number;
  wins: number;
  losses: number;
  plays: number;
  /** Seconds played. */
  time: number;
  /** Epoch ms of the last round (0 = never played). */
  last: number;
  /** Best stars per level number (only levels that were won). */
  levelStars: Record<string, number>;
}

/** The whole persisted state. */
export interface StoreState {
  v: 1;
  games: Record<string, GameRecord>;
  /** Sound on or off for every game. */
  sound: boolean;
  /** Consecutive days with at least one round. */
  streak: { days: number; last: string };
  /** Most recent game ids, newest first. */
  recent: string[];
}

/** Outcome of one round, as the kit reports it (BURP.games.mount onEnd). */
export interface RoundInfo {
  won: boolean;
  passed?: boolean;
  level: number;
  time?: number;
  score?: number;
  stars?: number;
  detail?: string;
}

/** A stat pill pushed by a game through A.set({ stats }). */
export interface StatRow {
  k: string;
  v: string;
}

/** Screen rectangle used to morph dialogs out of the element that opened them. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The parts of the Burp kit (window.BURP) the module calls. Everything else stays `any`: the kit is plain ES5. */
export interface BurpMounted {
  restart(): void;
  play(level: number): void;
  undo(): void;
  canUndo(): boolean;
  destroy(): void;
  readonly level: number;
  readonly api: any;
}

export interface BurpMountOptions {
  level?: number;
  sound?: boolean | (() => boolean);
  haptics?: boolean;
  motion?: 'reduced' | 'auto';
  onState?(p: { stats?: StatRow[]; note?: string }): void;
  onPass?(info: Record<string, unknown>): void;
  onEnd?(info: RoundInfo & Record<string, unknown>): void;
  onProgress?(p: number): void;
  onStat?(k: string, v: number, how: 'max' | 'add', t: number): void;
}

export interface BurpGames {
  def(id: string, spec: Record<string, unknown>): void;
  mount(host: HTMLElement, id: string, opts: BurpMountOptions): BurpMounted;
  has(id: string): boolean;
  spec(id: string): any;
  goal(id: string, n: number): string;
}

export interface BurpGlobal {
  games?: BurpGames;
  kit?: any;
  levels?: { design(n: number, spec?: unknown): number; season(n: number): number; n(n: number): number };
  obj?: { load(ids: string[]): Promise<unknown>; snapshot(id: string, size?: number, o?: unknown): Promise<HTMLCanvasElement | null> };
  res?(name: string): string | null;
  hold?(reason: string, on?: boolean): boolean;
  held?(): boolean;
  [k: string]: any;
}

/** Window globals of this module. */
export function burp(): BurpGlobal {
  const w = window as unknown as { BURP?: BurpGlobal };
  if (!w.BURP) w.BURP = {};
  return w.BURP;
}
