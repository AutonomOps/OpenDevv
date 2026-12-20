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

/**
 * Each game's flat glyph, by game id: one SVG path on a 24 × 24 grid, drawn as a round-capped outline (several follow
 * Lucide's shapes). The launcher ring, the All games dialog, the play dialog and the AI Coding suggestion show it in
 * place of the game's 3D icon only where those icons can never draw (Hub.iconsNever: no WebGL, or software WebGL on a
 * page whose 3D is decoration), so no tile stays an empty orb. The templates stroke it white, which reads on every hue.
 */
export const GLYPHS: Record<string, string> = {
  // three slabs stacked, narrowest on top
  'tower-stacker': 'M9.5 4h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 10h10a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1zM4 16h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z',
  // four marbles around the empty middle hole
  brainvita: 'M14.4 4.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM6.9 12a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM21.9 12a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM14.4 19.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM12 12h.01',
  // a tile with a 2
  'merge-2048': 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM9.5 9.75a2.5 2.5 0 0 1 5 0c0 .9-.45 1.5-1.1 2.15L9.5 15.5h5',
  // two cards, the front one showing a diamond
  'memory-match': 'M6 7h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM10 7V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4M9 11.5l1.8 2.5L9 16.5 7.2 14z',
  // a light bulb
  'lights-out': 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4',
  // a drop of paint
  'color-flood': 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
  // the pads' tones as bars
  'echo-sequence': 'M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3',
  // two filled tubes
  'water-sort': 'M4 3h7M5 3v14.5a2.5 2.5 0 0 0 5 0V3M5 12h5M13 3h7M14 3v14.5a2.5 2.5 0 0 0 5 0V3M14 8h5',
  // three tiles and the gap
  'slide-8': 'M4.5 3h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 8.5 10h-4A1.5 1.5 0 0 1 3 8.5v-4A1.5 1.5 0 0 1 4.5 3zM15.5 3h4A1.5 1.5 0 0 1 21 4.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 14 8.5v-4A1.5 1.5 0 0 1 15.5 3zM4.5 14h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 8.5 21h-4A1.5 1.5 0 0 1 3 19.5v-4A1.5 1.5 0 0 1 4.5 14z',
  // a padlock with a three-digit code
  'code-breaker': 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4M8 16.5h.01M12 16.5h.01M16 16.5h.01',
  // Pacman, mouth open
  'pacman-opendevv': 'M19.4 6.8A9 9 0 1 0 19.4 17.2L12 12zM12.5 7.5h.01',
  // a bolt
  'power-bricks': 'M13 2L4 14h7l-1 8 9-12h-7z',
  // a T piece of four blocks
  'block-blitz': 'M3 6h18v6h-6v6H9v-6H3zM9 6v6M15 6v6M9 12h6',
  // an apple
  'fruit-fusion': 'M12 7.5C10.5 6.4 9 6 7.6 6.2 5 6.6 3.5 9 3.5 12c0 4.4 3 9 5.6 9 1.2 0 1.9-.6 2.9-.6s1.7.6 2.9.6c2.6 0 5.6-4.6 5.6-9 0-3-1.5-5.4-4.1-5.8C15 6 13.5 6.4 12 7.5zM12 7.5c0-2 .8-3.6 2.2-4.5',
  // scissors
  'fruit-slash': 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM8.12 8.12 12 12M20 4 8.12 15.88M14.8 14.8 20 20',
  // the hero hanging from a rope
  'rope-rescue': 'M12 2v4.5M14 8.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM12 10.5V16M8 12.5l4 1 4-1M9.5 21l2.5-5 2.5 5',
  // a brick wall
  'brick-breaker': 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M8 3v6M16 3v6M12 9v6M8 15v6M16 15v6',
};

/** Shelf filters of the All games dialog. */
export const FILTERS: Array<{ id: string; label: string; test(g: GameMeta): boolean }> = [
  { id: 'all', label: 'All games', test: () => true },
  { id: 'puzzle', label: 'Puzzles', test: (g) => g.cat === 'puzzle' },
  { id: 'arcade', label: 'Arcade', test: (g) => g.cat === 'arcade' },
  { id: '3d', label: '3D', test: (g) => g.cat === '3d' },
  { id: 'classics', label: 'Classics', test: (g) => g.legacy },
];
