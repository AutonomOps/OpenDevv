/**
 * beat-boredom/pacman/mazes.ts
 *
 * The mazes of Pacman (OpenDevv theme): one hand-made classic ("Monorepo") and a generator that makes a new,
 * always-valid maze for every other level.
 *
 * Grid: 19 × 21 cells. Every maze shares the same skeleton, so the rules never special-case a layout:
 *   - the bots' house: interior cells (8..10, 9), the door at (9, 8), the exit cell above it at (9, 7)
 *   - the player starts at (9, 15)
 *   - a wrap-around tunnel on row 9 (cells (0, 9) and (18, 9))
 *   - power orbs ("green CI") on the four corner junctions (1, 3), (17, 3), (1, 17), (17, 17)
 *
 * The generator starts from a full lattice (junctions on odd coordinates, corridors between them, one-cell posts
 * on even/even cells) and closes corridors in mirrored pairs, keeping a corridor closed only when every junction
 * still has two ways out and the whole maze stays connected. So a maze is always symmetric, has no dead ends and
 * reaches every token. The ring around the house and the tunnel row are never closed.
 */

export const W = 19;
export const H = 21;

/** Cell kinds. */
export const VOID = 0, WALL = 1, FLOOR = 2, DOOR = 3, HOUSE = 4;
/** Token kinds. */
export const NONE = 0, TOKEN = 1, POWER = 2;

export interface Cell {
  x: number;
  y: number;
}

export interface Maze {
  name: string;
  w: number;
  h: number;
  /** W × H cell kinds (index y * W + x). */
  cells: Uint8Array;
  /** W × H token kinds at the start of the level. */
  tokens: Uint8Array;
  start: Cell;
  door: Cell;
  /** The walkable cell right above the door: bots leave the house here and come back here. */
  exit: Cell;
  /** House interior cells, left to right. */
  house: Cell[];
  /** Rows that wrap around (tunnels). */
  tunnels: number[];
  tokenCount: number;
}

export const START: Cell = { x: 9, y: 15 };
export const DOOR_AT: Cell = { x: 9, y: 8 };
export const EXIT: Cell = { x: 9, y: 7 };
export const HOUSE_CELLS: Cell[] = [{ x: 8, y: 9 }, { x: 9, y: 9 }, { x: 10, y: 9 }];
export const TUNNEL_ROW = 9;
const POWER_AT: Cell[] = [{ x: 1, y: 3 }, { x: 17, y: 3 }, { x: 1, y: 17 }, { x: 17, y: 17 }];

/** The hand-made classic. Legend: # wall, . token, o power orb, space floor, _ void, - door, H house, P start, T tunnel. */
const MONOREPO = [
  '###################',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#.................#',
  '#.##.#.#####.#.##.#',
  '#....#...#...#....#',
  '####.###.#.###.####',
  '___#.#.......#.#___',
  '####.#.##-##.#.####',
  'T......#HHH#......T',
  '####.#.#####.#.####',
  '___#.#.......#.#___',
  '####.#.#####.#.####',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#..#.....P.....#..#',
  '##.#.#.#####.#.#.##',
  '#....#...#...#....#',
  '#.######.#.######.#',
  '#.................#',
  '###################',
];

/** Index of a cell. */
export const at = (x: number, y: number): number => y * W + x;

/** Whether a mover may stand on a cell (floor only: walls, void, door and house are off limits to normal moves). */
export function walkable(m: Maze, x: number, y: number): boolean {
  if (y < 0 || y >= H) return false;
  if (x < 0 || x >= W) return m.tunnels.indexOf(y) >= 0; // the tunnel continues past the edge
  return m.cells[at(x, y)] === FLOOR;
}

function finish(name: string, cells: Uint8Array, tokens: Uint8Array): Maze {
  let n = 0;
  for (let i = 0; i < tokens.length; i++) if (tokens[i]) n++;
  return { name, w: W, h: H, cells, tokens, start: { ...START }, door: { ...DOOR_AT }, exit: { ...EXIT }, house: HOUSE_CELLS.map((c) => ({ ...c })), tunnels: [TUNNEL_ROW], tokenCount: n };
}

/** Parses the hand-made maze. */
export function monorepo(): Maze {
  const cells = new Uint8Array(W * H), tokens = new Uint8Array(W * H);
  MONOREPO.forEach((row, y) => {
    for (let x = 0; x < W; x++) {
      const c = row[x], i = at(x, y);
      cells[i] = c === '#' ? WALL : c === '_' ? VOID : c === '-' ? DOOR : c === 'H' ? HOUSE : FLOOR;
      tokens[i] = c === '.' ? TOKEN : c === 'o' ? POWER : NONE;
    }
  });
  return finish('Monorepo', cells, tokens);
}

/** Small seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Number of walkable neighbours of a floor cell (the tunnel counts its wrap neighbour). */
function degree(cells: Uint8Array, x: number, y: number): number {
  let n = 0;
  const ok = (cx: number, cy: number) => {
    if (cy < 0 || cy >= H) return false;
    if (cx < 0 || cx >= W) return cy === TUNNEL_ROW;
    return cells[at(cx, cy)] === FLOOR;
  };
  if (ok(x + 1, y)) n++;
  if (ok(x - 1, y)) n++;
  if (ok(x, y + 1)) n++;
  if (ok(x, y - 1)) n++;
  return n;
}

/** Whether every floor cell is reachable from the start. */
export function connected(cells: Uint8Array): boolean {
  let total = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] === FLOOR) total++;
  const seen = new Uint8Array(W * H), q: number[] = [at(START.x, START.y)];
  seen[q[0]] = 1;
  let count = 1;
  while (q.length) {
    const i = q.pop()!, x = i % W, y = (i / W) | 0;
    const nb: Array<[number, number]> = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    for (let [nx, ny] of nb) {
      if (ny < 0 || ny >= H) continue;
      if (nx < 0 || nx >= W) {
        if (y !== TUNNEL_ROW) continue;
        nx = (nx + W) % W;
      }
      const j = at(nx, ny);
      if (!seen[j] && cells[j] === FLOOR) {
        seen[j] = 1;
        count++;
        q.push(j);
      }
    }
  }
  return count === total;
}

/** Cells that are never closed: the ring around the house, the tunnel row and the start corridor. */
function protectedCell(x: number, y: number): boolean {
  if (y >= 7 && y <= 11 && x >= 5 && x <= 13 && (y === 7 || y === 11 || x === 5 || x === 13)) return true; // house ring
  if (y === TUNNEL_ROW && (x <= 5 || x >= 13)) return true; // tunnel arms
  if (y === START.y && x >= 7 && x <= 11) return true; // where the player starts
  return false;
}

/**
 * A new maze from a seed. open (0..1) is the share of optional corridors kept open: lower values make longer walls
 * and fewer junctions (harder), higher values make a more open board (easier to escape, harder to corner).
 */
export function generate(seed: number, open = 0.6): Maze {
  const r = rng(seed * 7919 + 17);
  const cells = new Uint8Array(W * H).fill(WALL);
  // the lattice: junctions (odd, odd) and corridors (exactly one odd coordinate); posts stay walls
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (x % 2 === 1 || y % 2 === 1) cells[at(x, y)] = FLOOR;
  // the house block (walls), its interior and door; the two corridors that would lead into its side walls close
  for (let y = 8; y <= 10; y++) for (let x = 7; x <= 11; x++) cells[at(x, y)] = WALL;
  HOUSE_CELLS.forEach((c) => (cells[at(c.x, c.y)] = HOUSE));
  cells[at(DOOR_AT.x, DOOR_AT.y)] = DOOR;
  cells[at(6, 9)] = WALL;
  cells[at(12, 9)] = WALL;
  // the tunnel mouths
  cells[at(0, TUNNEL_ROW)] = FLOOR;
  cells[at(W - 1, TUNNEL_ROW)] = FLOOR;
  // candidate corridors on the left half (the centre column mirrors onto itself)
  const cand: Cell[] = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x <= 9; x++) {
    const isCorridor = (x % 2) + (y % 2) === 1;
    if (isCorridor && cells[at(x, y)] === FLOOR && !protectedCell(x, y)) cand.push({ x, y });
  }
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const target = Math.round(cand.length * (1 - Math.max(0.35, Math.min(0.85, open))));
  let closed = 0;
  for (const c of cand) {
    if (closed >= target) break;
    const mx = W - 1 - c.x, a = at(c.x, c.y), b = at(mx, c.y);
    cells[a] = WALL;
    cells[b] = WALL;
    // the junctions on both sides of each closed corridor must keep two ways out
    const ends: Cell[] = c.x % 2 === 0 ? [{ x: c.x - 1, y: c.y }, { x: c.x + 1, y: c.y }] : [{ x: c.x, y: c.y - 1 }, { x: c.x, y: c.y + 1 }];
    const all = ends.concat(ends.map((e) => ({ x: W - 1 - e.x, y: e.y })));
    const ok = all.every((e) => cells[at(e.x, e.y)] !== FLOOR || degree(cells, e.x, e.y) >= 2) && connected(cells);
    if (ok) closed++;
    else {
      cells[a] = FLOOR;
      cells[b] = FLOOR;
    }
  }
  // tokens: every floor cell but the start, the tunnel mouths and the quiet zone around the house
  const tokens = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (cells[at(x, y)] !== FLOOR) continue;
    if (x === START.x && y === START.y) continue;
    if (y === TUNNEL_ROW && (x === 0 || x === W - 1)) continue;
    if (y >= 7 && y <= 11 && x >= 5 && x <= 13) continue;
    tokens[at(x, y)] = TOKEN;
  }
  POWER_AT.forEach((p) => {
    if (cells[at(p.x, p.y)] === FLOOR) tokens[at(p.x, p.y)] = POWER;
  });
  return finish('Generated', cells, tokens);
}

/** Problems with a maze (empty when valid): dead ends, unreachable floor, asymmetry. Used by the self-test. */
export function validate(m: Maze): string[] {
  const errs: string[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(x, y);
    if (m.cells[i] !== m.cells[at(W - 1 - x, y)]) errs.push(`asymmetric at ${x},${y}`);
    if (m.cells[i] === FLOOR && degree(m.cells, x, y) < 2) errs.push(`dead end at ${x},${y}`);
  }
  if (!connected(m.cells)) errs.push('unreachable floor');
  if (!walkable(m, m.exit.x, m.exit.y)) errs.push('house exit blocked');
  if (!walkable(m, m.start.x, m.start.y)) errs.push('start blocked');
  return errs;
}
