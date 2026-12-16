/**
 * beat-boredom/catalog.ts
 *
 * The 17 games of Beat Boredom, in shelf order.
 *
 *   - The ten WinCode originals (Burp's "legacy" group). They ring the launcher button when it opens.
 *   - Pacman (OpenDevv theme): the module's own 3D game, with OpenDevv's robot mascots as the chasers.
 *   - Six arcade and puzzle favourites copied from Burp.games: DX Ball 3D (Burp's "Brick Breaker 3D", id
 *     power-bricks), Brick Breaker, Block Blitz, Fruit Fusion, Fruit Slash and Rope Rescue (the rope-cutting game).
 *
 * Copy comes from Burp's catalog (beat-boredom/README.md lists the source). File lists mirror Burp's
 * burp/games/manifest.json: the group's shared helper first, then the game's own files.
 */
import type { GameMeta } from './types';

const legacy = (id: string, name: string, icon: string, hue: [string, string], short: string, how: string, cat: GameMeta['cat'] = 'puzzle'): GameMeta => ({
  id, name, icon, hue, short, how, cat, kind: 'burp', legacy: true, group: 'legacy',
  files: [`burp/games/${id}/play.js`, `burp/games/${id}/index.js`], minutes: '1–3 min',
});

const burpGame = (o: Omit<GameMeta, 'kind' | 'legacy' | 'files'> & { files?: string[] }): GameMeta => ({
  ...o, kind: 'burp', legacy: false, files: o.files || [`burp/games/${o.id}/play.js`, `burp/games/${o.id}/index.js`],
});

/** Id of the module's own game. */
export const PACMAN_ID = 'pacman-opendevv';

export const GAMES: GameMeta[] = [
  legacy('tower-stacker', 'Tower Stacker', 'gm-stack', ['#FFB547', '#FF6A3D'], 'Stack glossy slabs into the clouds',
    'Tap to drop the sliding slab. Whatever hangs over the edge is sliced off; three perfect drops in a row grow it back.', 'arcade'),
  legacy('brainvita', 'Brainvita', 'gm-pegs', ['#5B7CFF', '#2439BA'], 'Jump marbles until one is left',
    'Jump a marble over its neighbour into an empty hole; the jumped marble is removed. Clear the board down to the goal.'),
  legacy('merge-2048', '2048', 'gm-2048', ['#FFC83D', '#FF5C8A'], 'Merge tiles up to 2048',
    'Swipe to slide every tile. Two equal tiles merge into their sum. Reach the level tile.'),
  legacy('memory-match', 'Memory Match', 'gm-cards', ['#5B7CFF', '#FF5C8A'], 'Flip cards, find the pairs',
    'Flip two cards. A pair stays up, a miss flips back. Remember where everything is.'),
  legacy('lights-out', 'Lights Out', 'gm-lights', ['#FFC83D', '#E8A50C'], 'Switch every light off',
    'A tap flips a light and its four neighbours. Turn the whole board dark, ideally within par.'),
  legacy('color-flood', 'Color Flood', 'gm-flood', ['#F0323C', '#2E6BFF'], 'Flood the board one colour at a time',
    'Pick a colour to grow your region from the top-left corner. Fill the board within the move limit.'),
  legacy('echo-sequence', 'Echo Sequence', 'gm-echo', ['#22C38E', '#3D7BFF'], 'Repeat the glowing pattern',
    'Watch the pads light up, then play the same order back. Each round adds one more step.'),
  legacy('water-sort', 'Water Sort', 'gm-tubes', ['#3D7BFF', '#22C38E'], 'Pour colours into their own tubes',
    'Tap a tube, then another: the top colour pours onto the same colour or into an empty tube. One colour per tube wins.'),
  legacy('slide-8', 'Slide 8', 'gm-slide', ['#5B7CFF', '#FF5C8A'], 'Slide the tiles back in order',
    'Tap a tile next to the gap to slide it. Put every tile in order; the big boards are the famous 15 puzzle.'),
  legacy('code-breaker', 'Code Breaker', 'gm-code', ['#FF8A1E', '#2E6BFF'], 'Crack the secret colour code',
    'Guess the hidden colours. Gold means right colour, right place; white means right colour, wrong place.'),
  {
    id: PACMAN_ID, name: 'Pacman (OpenDevv theme)', icon: 'bot-bug-hunter', hue: ['#2F6BFF', '#22D3EE'], cat: '3d', kind: 'pacman', legacy: false,
    short: 'Eat every token. The review bots are on patrol.',
    how: 'Swipe or use the arrow keys to steer. Eat every token to ship the build; grab a green CI orb and chase the bots back to base.',
    group: '', files: [], minutes: '2–4 min',
  },
  burpGame({ id: 'power-bricks', name: 'DX Ball 3D', icon: 'bolt', hue: ['#FF4FB0', '#2E6BFF'], cat: '3d', group: 'classics', minutes: '2–4 min',
    short: 'Catch the capsules, smash the wall',
    how: 'Drag to move the paddle and tap to launch. Where the ball hits the paddle sets its angle. Catch the good capsules, dodge the grey and orange ones.',
    files: ['burp/games/power-bricks/scene3d.js', 'burp/games/power-bricks/play.js', 'burp/games/power-bricks/index.js'] }),
  burpGame({ id: 'block-blitz', name: 'Block Blitz', icon: 'blocks', hue: ['#2E6BFF', '#22D3EE'], cat: 'puzzle', group: 'puzzle-a', minutes: '2–5 min',
    short: 'Drop blocks, blast full lines',
    how: 'Drag pieces onto the 8×8 board. Fill a row or a column to blast it; clear several at once for a combo.' }),
  burpGame({ id: 'fruit-fusion', name: 'Fruit Fusion', icon: 'apple', hue: ['#FF5C5C', '#FFB347'], cat: 'arcade', group: 'arcade-a', minutes: '2–4 min',
    short: 'Drop fruit, merge into a melon',
    how: 'Drop fruit into the jar. Two of the same merge into the next size up. Keep the pile under the line and reach the melon.' }),
  burpGame({ id: 'fruit-slash', name: 'Fruit Slash', icon: 'scissors', hue: ['#22C38E', '#F0323C'], cat: 'arcade', group: 'arcade-b', minutes: '1–2 min',
    short: 'Swipe to slice, dodge the bombs',
    how: 'Swipe across flying fruit to slice it. Slice several in one swipe for a combo. Never slice a bomb.' }),
  burpGame({ id: 'rope-rescue', name: 'Rope Rescue', icon: 'rope-rescue/hero', hue: ['#2EA8F2', '#FFB020'], cat: 'puzzle', group: 'rescue', minutes: '1–2 min',
    short: 'Cut the ropes, save the hero',
    how: 'Swipe across a rope to cut it. Get the hero to the floor without spikes, saws or fire, and out through the door.' }),
  burpGame({ id: 'brick-breaker', name: 'Brick Breaker', icon: 'brickwall', hue: ['#FF5C8A', '#5575F7'], cat: 'arcade', group: 'arcade-b', minutes: '2–3 min',
    short: 'Bounce the ball, smash the wall',
    how: 'Move the paddle with your finger, mouse or arrows. Keep the ball alive, break every brick and catch the power-ups.' }),
];

/** Lookup by id. */
export function game(id: string): GameMeta | undefined {
  return GAMES.find((g) => g.id === id);
}

/** The ten originals, in ring order. */
export const LEGACY: GameMeta[] = GAMES.filter((g) => g.legacy);

/** Every X3G object id the cards and the launcher draw. */
export const ICON_IDS: string[] = GAMES.map((g) => g.icon);

/** Shelf filters of the All games dialog. */
export const FILTERS: Array<{ id: string; label: string; test(g: GameMeta): boolean }> = [
  { id: 'all', label: 'All games', test: () => true },
  { id: 'puzzle', label: 'Puzzles', test: (g) => g.cat === 'puzzle' },
  { id: 'arcade', label: 'Arcade', test: (g) => g.cat === 'arcade' },
  { id: '3d', label: '3D', test: (g) => g.cat === '3d' },
  { id: 'classics', label: 'Classics', test: (g) => g.legacy },
];
