/**
 * beat-boredom-entry.ts → dist/beat-boredom.js
 *
 * Beat Boredom, OpenDevv's games module: the launcher button, the All games dialog, the play dialog, the AI Coding
 * suggestion, Settings → Games and Pacman (OpenDevv theme). Published as window.OpenDevvGames; 'opendevv-games-ready'
 * fires on window once it is there. The Burp games themselves load on demand from beat-boredom/burp/.
 */
import * as games from '../../../games/src/index';

declare global {
  interface Window {
    OpenDevvGames?: typeof games & { version: string };
  }
}

if (!window.OpenDevvGames) {
  window.OpenDevvGames = { ...games, version: '__OPENDEVV_VERSION__' };
  window.dispatchEvent(new Event('opendevv-games-ready'));
}
