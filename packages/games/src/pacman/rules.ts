/**
 * beat-boredom/pacman/rules.ts
 *
 * The simulation of Pacman (OpenDevv theme): movement on the grid, the crew's AI, eating, scoring, lives and the
 * phases of a level. Pure logic: no DOM, no three.js. The game (game.ts) calls step() every frame and reads the
 * state; the renderers (scene3d.ts, render2d.ts) only draw it. Randomness comes from the level's seeded generator,
 * so a level plays the same way every time for the same inputs.
 *
 * Movement. Every mover stands on a tile (x, y) and travels towards the next tile in its direction; prog (0..1) is
 * how far it got. At prog 0 it is exactly on the tile centre and may turn. The player buffers the last direction
 * asked for and takes it at the first centre where it is open; asking for the opposite direction turns at once.
 *
 * The crew (classic rules, see docs/research-beat-boredom.md): scatter and chase alternate on a schedule; in chase
 * the lead targets your tile, the second four tiles ahead of you, the third mirrors the lead around the point two
 * tiles ahead of you, the fourth targets you from afar and its home corner up close. At a junction a bot never
 * reverses and takes the open direction closest to its target (ties: up, left, down, right). A green CI orb turns
 * the crew amber: they reverse, slow down and wander at random until the timer runs out.
 */
import { at, walkable, W, H, TOKEN, POWER, DOOR_AT, EXIT, HOUSE_CELLS, START, rng, type Maze, type Cell } from './mazes';
import type { LevelPlan } from './story';

/** Directions: up, left, down, right (the classic tie-break order). */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, -1, 0, 1];
export const DY = [-1, 0, 1, 0];
export const OPP: Dir[] = [2, 3, 0, 1];

export type BotMode = 'house' | 'leaving' | 'scatter' | 'chase' | 'fright' | 'eyes' | 'entering';
export type Phase = 'intro' | 'ready' | 'play' | 'freeze' | 'dying' | 'clear' | 'over';

export interface Mover {
  x: number;
  y: number;
  dir: Dir;
  prog: number;
}

export interface Player extends Mover {
  /** The direction asked for last (kept until it can be taken), -1 for none. */
  want: Dir | -1;
  moving: boolean;
}

export interface Bot extends Mover {
  i: number;
  id: string;
  mode: BotMode;
  /** Free position while the bot is scripted (in or out of the house). */
  fx: number;
  fy: number;
  /** Home corner for scatter. */
  corner: Cell;
  /** Seconds left of a short pause after being caught (eyes appear after it). */
  hold: number;
  /** Seconds since the last close call this bot gave (for the near-miss bonus). */
  nearT: number;
}

export interface GameEvent {
  type: 'token' | 'power' | 'eat' | 'die' | 'clear' | 'bonus' | 'bonusOn' | 'life' | 'near' | 'mode' | 'release' | 'streak';
  x: number;
  y: number;
  value?: number;
  text?: string;
  bot?: number;
}

export interface State {
  maze: Maze;
  plan: LevelPlan;
  tokens: Uint8Array;
  left: number;
  eaten: number;
  score: number;
  lives: number;
  livesLost: number;
  extraGiven: boolean;
  phase: Phase;
  phaseT: number;
  /** Play time in seconds (only while playing). */
  t: number;
  player: Player;
  bots: Bot[];
  modeIdx: number;
  modeT: number;
  frightT: number;
  chain: number;
  /** Token streak: tokens eaten without a pause, and the multiplier it earned. */
  streak: number;
  streakT: number;
  mult: number;
  idleT: number;
  dotsLife: number;
  bonus: { on: boolean; t: number; x: number; y: number; points: number; shown: number };
  events: GameEvent[];
  rnd: () => number;
}

const CORNERS: Cell[] = [{ x: W - 2, y: -2 }, { x: 1, y: -2 }, { x: W - 1, y: H + 1 }, { x: 0, y: H + 1 }];
/** Lives at the start of a level. */
export const LIVES = 3;
/** Score that earns one extra life (once per level). */
export const EXTRA_AT = 10000;

/** A fresh level. */
export function create(maze: Maze, plan: LevelPlan, seed: number, crew: string[]): State {
  const s: State = {
    maze, plan, tokens: maze.tokens.slice(), left: maze.tokenCount, eaten: 0, score: 0, lives: LIVES, livesLost: 0, extraGiven: false,
    phase: 'intro', phaseT: 0, t: 0,
    player: { x: START.x, y: START.y, dir: 1, prog: 0, want: -1, moving: false },
    bots: crew.map((id, i) => ({ i, id, mode: 'house' as BotMode, x: 0, y: 0, dir: 1 as Dir, prog: 0, fx: 0, fy: 0, corner: CORNERS[i], hold: 0, nearT: 9 })),
    modeIdx: 0, modeT: 0, frightT: 0, chain: 0, streak: 0, streakT: 0, mult: 1, idleT: 0, dotsLife: 0,
    bonus: { on: false, t: 0, x: START.x, y: START.y, points: plan.bonusPoints, shown: 0 },
    events: [], rnd: rng(seed),
  };
  placeActors(s);
  return s;
}

/** Puts everyone on their start spots (level start and after a lost life). */
export function placeActors(s: State): void {
  const p = s.player;
  p.x = START.x; p.y = START.y; p.dir = 1; p.prog = 0; p.want = -1; p.moving = false;
  s.bots.forEach((b, i) => {
    b.prog = 0; b.hold = 0; b.nearT = 9;
    if (i === 0) { b.mode = 'scatter'; b.x = EXIT.x; b.y = EXIT.y; b.dir = 1; b.fx = b.x; b.fy = b.y; }
    else { const c = HOUSE_CELLS[[1, 0, 2][i - 1]]; b.mode = 'house'; b.x = c.x; b.y = c.y; b.dir = i === 2 ? 0 : 2; b.fx = c.x; b.fy = c.y; }
  });
  s.modeIdx = 0; s.modeT = 0; s.frightT = 0; s.chain = 0; s.idleT = 0; s.dotsLife = 0; s.streak = 0; s.streakT = 0; s.mult = 1;
}

/** Continuous position of a mover (tile units; x may run past the edge inside a tunnel). */
export function pos(m: Mover | Bot): { x: number; y: number } {
  const b = m as Bot;
  if (b.mode === 'house' || b.mode === 'leaving' || b.mode === 'entering') return { x: b.fx, y: b.fy };
  return { x: m.x + DX[m.dir] * m.prog, y: m.y + DY[m.dir] * m.prog };
}

/** Distance between two positions, the short way round a tunnel. */
function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  let dx = Math.abs(a.x - b.x);
  if (dx > W / 2) dx = W - dx;
  return Math.hypot(dx, a.y - b.y);
}

const wrapX = (x: number) => (x < 0 ? x + W : x >= W ? x - W : x);

/** Reverses a mover in place (mid-tile it swaps to the tile ahead). */
function reverse(m: Mover): void {
  if (m.prog > 0) {
    m.x = wrapX(m.x + DX[m.dir]);
    m.y += DY[m.dir];
    m.prog = 1 - m.prog;
  }
  m.dir = OPP[m.dir];
}

/**
 * Moves a mover dist tiles. decide(m) runs on every tile centre and returns the direction to take, or -1 to stop
 * there. arrive(m) runs after each new tile is reached.
 */
function travel(m: Mover, d: number, decide: (m: Mover) => Dir | -1, arrive: (m: Mover) => void): boolean {
  let moved = false, guard = 0;
  while (d > 1e-6 && guard++ < 8) {
    if (m.prog === 0) {
      const nd = decide(m);
      if (nd < 0) return moved;
      m.dir = nd as Dir;
    }
    const room = 1 - m.prog;
    if (d < room) { m.prog += d; d = 0; }
    else { d -= room; m.prog = 0; m.x = wrapX(m.x + DX[m.dir]); m.y += DY[m.dir]; arrive(m); }
    moved = true;
  }
  return moved;
}

/** Target tile of a bot in chase (classic roles). */
export function chaseTarget(s: State, b: Bot): Cell {
  const p = s.player, d = p.dir;
  if (b.i === 0) return { x: p.x, y: p.y };
  if (b.i === 1) return { x: p.x + DX[d] * 4, y: p.y + DY[d] * 4 };
  if (b.i === 2) {
    const lead = s.bots[0], vx = p.x + DX[d] * 2, vy = p.y + DY[d] * 2;
    return { x: vx + (vx - lead.x), y: vy + (vy - lead.y) };
  }
  return dist(b, p) > 8 ? { x: p.x, y: p.y } : b.corner;
}

function botSpeed(s: State, b: Bot): number {
  const P = s.plan;
  if (b.mode === 'eyes' || b.mode === 'entering') return P.eyesSpeed;
  if (b.mode === 'house') return P.botSpeed * 0.5;
  if (b.mode === 'leaving') return P.botSpeed * 0.6;
  let v = b.mode === 'fright' ? P.frightSpeed : P.botSpeed;
  if (b.y === s.maze.tunnels[0] && (b.x <= 2 || b.x >= W - 3)) v *= 0.55; // tunnels slow the crew down
  else if (b.i === 0 && b.mode !== 'fright') v *= s.left <= P.elroy[1] ? 1.1 : s.left <= P.elroy[0] ? 1.05 : 1;
  return v;
}

/** The direction a bot takes on a tile centre. */
function botDecide(s: State, b: Bot): Dir {
  const opts: Dir[] = [];
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
    if (d === OPP[b.dir]) continue;
    if (walkable(s.maze, b.x + DX[d], b.y + DY[d])) opts.push(d);
  }
  if (!opts.length) return OPP[b.dir];
  if (b.mode === 'fright') return opts[Math.floor(s.rnd() * opts.length)];
  const t = b.mode === 'eyes' ? EXIT : b.mode === 'scatter' ? b.corner : chaseTarget(s, b);
  let best = opts[0], bd = Infinity;
  for (const d of opts) {
    const nx = b.x + DX[d], ny = b.y + DY[d], dd = (nx - t.x) * (nx - t.x) + (ny - t.y) * (ny - t.y);
    if (dd < bd - 1e-9) { bd = dd; best = d; }
  }
  return best;
}

/** The current scatter / chase mode from the schedule. */
function scheduleMode(s: State): 'scatter' | 'chase' {
  return s.modeIdx >= s.plan.schedule.length ? 'chase' : s.modeIdx % 2 === 0 ? 'scatter' : 'chase';
}

/** Scripted moves in and out of the house: straight lines between way points, at the bot's speed. */
function script(b: Bot, d: number, to: Cell): boolean {
  const dx = to.x - b.fx, dy = to.y - b.fy, len = Math.hypot(dx, dy);
  if (len <= d || len < 1e-6) { b.fx = to.x; b.fy = to.y; return true; }
  b.fx += (dx / len) * d; b.fy += (dy / len) * d;
  b.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 0 : 2;
  return false;
}

function stepBot(s: State, b: Bot, dt: number): void {
  if (b.hold > 0) { b.hold -= dt; return; }
  const d = botSpeed(s, b) * dt;
  b.nearT += dt;
  switch (b.mode) {
    case 'house': {
      // bob in place until released
      const home = HOUSE_CELLS[[1, 1, 0, 2][b.i]];
      b.fy = home.y + Math.sin(s.t * 6 + b.i) * 0.18; b.fx = home.x;
      return;
    }
    case 'leaving': {
      const toCentre = Math.abs(b.fx - DOOR_AT.x) > 1e-3 ? script(b, d, { x: DOOR_AT.x, y: HOUSE_CELLS[1].y }) : true;
      if (toCentre && script(b, d, EXIT)) {
        b.x = EXIT.x; b.y = EXIT.y; b.prog = 0; b.dir = 1;
        b.mode = s.frightT > 0 ? 'fright' : scheduleMode(s);
        s.events.push({ type: 'release', x: b.x, y: b.y, bot: b.i });
      }
      return;
    }
    case 'entering': {
      if (script(b, d, { x: DOOR_AT.x, y: HOUSE_CELLS[1].y })) { b.mode = 'leaving'; b.hold = 0.35; }
      return;
    }
    default: {
      travel(b, d, () => (b.mode === 'entering' ? -1 : botDecide(s, b)), (m) => {
        if (b.mode === 'eyes' && m.x === EXIT.x && m.y === EXIT.y) { b.mode = 'entering'; b.fx = EXIT.x; b.fy = EXIT.y; b.prog = 0; }
      });
    }
  }
}

function playerDecide(s: State, p: Player): Dir | -1 {
  if (p.want >= 0 && walkable(s.maze, p.x + DX[p.want], p.y + DY[p.want])) return p.want as Dir;
  if (walkable(s.maze, p.x + DX[p.dir], p.y + DY[p.dir])) return p.dir;
  return -1;
}

/** The player reached a tile: eat what is on it. */
function eatAt(s: State, x: number, y: number): void {
  if (x < 0 || x >= W) return;
  const i = at(x, y), k = s.tokens[i];
  if (!k) return;
  s.tokens[i] = 0; s.left--; s.eaten++; s.dotsLife++; s.idleT = 0;
  // the token streak: keep eating without a pause to raise the multiplier
  s.streak = s.streakT < 0.6 ? s.streak + 1 : 1; s.streakT = 0;
  const mult = s.streak >= 120 ? 4 : s.streak >= 60 ? 3 : s.streak >= 25 ? 2 : 1;
  if (mult > s.mult) s.events.push({ type: 'streak', x, y, value: mult, text: 'Streak ×' + mult });
  s.mult = mult;
  if (k === TOKEN) { addScore(s, 10 * mult); s.events.push({ type: 'token', x, y, value: 10 * mult }); }
  else if (k === POWER) {
    addScore(s, 50 * mult);
    s.frightT = s.plan.fright; s.chain = 0;
    s.bots.forEach((b) => { if (b.mode === 'scatter' || b.mode === 'chase') { reverse(b); b.mode = 'fright'; } });
    s.events.push({ type: 'power', x, y, value: 50 * mult });
  }
  // the bonus object shows up twice a level, at 30 % and 70 % of the tokens
  const share = s.eaten / s.maze.tokenCount;
  if (!s.bonus.on && ((s.bonus.shown === 0 && share >= 0.3) || (s.bonus.shown === 1 && share >= 0.7))) {
    s.bonus.on = true; s.bonus.t = 9.5; s.bonus.shown++;
    s.events.push({ type: 'bonusOn', x: s.bonus.x, y: s.bonus.y });
  }
  if (s.left <= 0) { s.phase = 'clear'; s.phaseT = 0; s.events.push({ type: 'clear', x, y }); }
}

function addScore(s: State, v: number): void {
  s.score += v;
  if (!s.extraGiven && s.score >= EXTRA_AT) { s.extraGiven = true; s.lives++; s.events.push({ type: 'life', x: s.player.x, y: s.player.y, text: 'Extra life' }); }
}

/** Advances the level by dt seconds. */
export function step(s: State, dt: number): void {
  dt = Math.min(0.05, Math.max(0, dt));
  s.phaseT += dt;
  if (s.phase === 'intro' || s.phase === 'ready') return; // the game moves the phase on (it shows the cards)
  if (s.phase === 'freeze') { if (s.phaseT >= 0.45) { s.phase = 'play'; s.phaseT = 0; } return; }
  if (s.phase === 'dying' || s.phase === 'clear' || s.phase === 'over') return;
  s.t += dt;
  s.idleT += dt; s.streakT += dt;
  if (s.streakT > 0.6 && s.streak) { s.streak = 0; s.mult = 1; }
  // modes: the schedule pauses while the crew is amber
  if (s.frightT > 0) {
    s.frightT -= dt;
    if (s.frightT <= 0) { s.frightT = 0; const m = scheduleMode(s); s.bots.forEach((b) => { if (b.mode === 'fright') b.mode = m; }); }
  } else if (s.modeIdx < s.plan.schedule.length) {
    s.modeT += dt;
    if (s.modeT >= s.plan.schedule[s.modeIdx]) {
      s.modeT = 0; s.modeIdx++;
      const m = scheduleMode(s);
      s.bots.forEach((b) => { if (b.mode === 'scatter' || b.mode === 'chase') { reverse(b); b.mode = m; } });
      s.events.push({ type: 'mode', x: 0, y: 0, text: m });
    }
  }
  // releases: the next bot in the house leaves when its token count is reached or when you stop eating for a while
  const waiting = s.bots.filter((b) => b.mode === 'house').sort((a, b) => a.i - b.i)[0];
  if (waiting) {
    const limit = s.livesLost > 0 ? [0, 7, 17][waiting.i - 1] : s.plan.release[waiting.i - 1];
    if (s.dotsLife >= limit || s.idleT >= s.plan.idleRelease) { waiting.mode = 'leaving'; s.idleT = 0; }
  }
  // the bonus object times out
  if (s.bonus.on) { s.bonus.t -= dt; if (s.bonus.t <= 0) s.bonus.on = false; }
  // the player
  const p = s.player;
  if (p.want >= 0 && p.want === OPP[p.dir] && p.prog > 0) reverse(p);
  p.moving = travel(p, s.plan.pacSpeed * dt, () => playerDecide(s, p), (m) => eatAt(s, m.x, m.y));
  if (s.phase !== 'play') return;
  if (s.bonus.on && p.prog === 0 && p.x === s.bonus.x && p.y === s.bonus.y) {
    s.bonus.on = false; addScore(s, s.bonus.points);
    s.events.push({ type: 'bonus', x: p.x, y: p.y, value: s.bonus.points });
  }
  // the crew
  s.bots.forEach((b) => stepBot(s, b, dt));
  // contact
  const pp = pos(p);
  for (const b of s.bots) {
    if (b.mode === 'house' || b.mode === 'leaving' || b.mode === 'entering' || b.mode === 'eyes') continue;
    const d = dist(pp, pos(b));
    if (d < 0.6) {
      if (b.mode === 'fright') {
        const pts = 200 * Math.pow(2, Math.min(3, s.chain));
        s.chain++; addScore(s, pts);
        b.mode = 'eyes'; b.hold = 0.45;
        s.events.push({ type: 'eat', x: pp.x, y: pp.y, value: pts, bot: b.i });
        s.phase = 'freeze'; s.phaseT = 0;
        return;
      }
      s.phase = 'dying'; s.phaseT = 0; s.lives--; s.livesLost++;
      s.events.push({ type: 'die', x: pp.x, y: pp.y, bot: b.i });
      return;
    }
    if (d < 1.25 && b.nearT > 3 && b.mode !== 'fright') { b.nearT = 0; addScore(s, 50); s.events.push({ type: 'near', x: pp.x, y: pp.y, value: 50, text: 'Close call', bot: b.i }); }
  }
}

/** After the dying animation: back to the start spots, or game over. */
export function afterDeath(s: State): void {
  if (s.lives <= 0) { s.phase = 'over'; s.phaseT = 0; return; }
  placeActors(s);
  s.phase = 'ready'; s.phaseT = 0;
}

/** Starts play after the intro or the ready card. */
export function go(s: State): void {
  if (s.phase === 'intro' || s.phase === 'ready') { s.phase = 'play'; s.phaseT = 0; }
}
