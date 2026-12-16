/**
 * beat-boredom/index.ts
 *
 * Public surface of Beat Boredom (dist/beat-boredom.js → window.OpenDevvGames):
 *
 *   hub()            the page's launcher, All games dialog and play dialog (BeatBoredom.dc.html binds its view)
 *   Suggest          the AI Coding suggestion (BeatBoredomSuggest.dc.html)
 *   SettingsCard     Settings → Games (BeatBoredomSettings.dc.html)
 *   store            progress and settings in localStorage
 *   GAMES            the catalog
 *   selfTest()       checks the module without a screen: catalog, store round trip, 300 generated mazes, a
 *                    simulated Pacman level (used by the browser validation in docs/beat-boredom.md)
 */
import { GAMES, LEGACY, PACMAN_ID, game } from './catalog';
import { store } from './store';
import { hub } from './hub';
import { Suggest, SettingsCard } from './suggest';
import { ensureCore, ensureGame, ensureIcons } from './loader';
import { generate, monorepo, validate } from './pacman/mazes';
import { plan } from './pacman/story';
import { create, step, go, afterDeath, type Dir } from './pacman/rules';

/** Headless checks, resolved as { ok, report[] }. */
export async function selfTest(o: { games?: boolean } = {}): Promise<{ ok: boolean; report: string[] }> {
  const report: string[] = [];
  let ok = true;
  const check = (cond: boolean, text: string) => { report.push((cond ? 'ok   ' : 'FAIL ') + text); if (!cond) ok = false; };
  check(GAMES.length === 17 && LEGACY.length === 10, `catalog has ${GAMES.length} games, ${LEGACY.length} originals`);
  check(new Set(GAMES.map((g) => g.id)).size === GAMES.length, 'game ids are unique');
  const m0 = monorepo(), e0 = validate(m0);
  check(!e0.length, `Monorepo maze valid (${m0.tokenCount} tokens)${e0.length ? ': ' + e0.slice(0, 3).join(', ') : ''}`);
  let bad = 0, minT = 1e9, maxT = 0;
  for (let n = 1; n <= 300; n++) {
    const p = plan(n), m = p.maze.kind === 'monorepo' ? monorepo() : generate(p.maze.seed, p.maze.open), e = validate(m);
    if (e.length) bad++;
    minT = Math.min(minT, m.tokenCount); maxT = Math.max(maxT, m.tokenCount);
  }
  check(bad === 0, `300 level mazes valid (${bad} bad, ${minT}–${maxT} tokens)`);
  const p999 = plan(999);
  check(p999.botSpeed <= p999.pacSpeed * 1.05 && p999.fright >= 1.2, `level 999 stays fair (pac ${p999.pacSpeed.toFixed(2)}, bots ${p999.botSpeed.toFixed(2)}, fright ${p999.fright.toFixed(1)}s)`);
  // a simulated level: a bot player that turns at random must not crash the rules for 3 minutes of play
  const p = plan(3), s = create(generate(p.maze.seed, p.maze.open), p, 42, p.chapter.crew);
  go(s);
  let turns = 0;
  for (let i = 0; i < 60 * 180 && s.phase !== 'clear' && s.phase !== 'over'; i++) {
    if (i % 20 === 0) { s.player.want = (Math.floor(Math.random() * 4)) as Dir; turns++; }
    step(s, 1 / 60);
    if (s.phase === 'dying' && s.phaseT > 1.6) afterDeath(s);
    if (s.phase === 'freeze' || s.phase === 'ready') go(s);
  }
  check(s.eaten > 0 && Number.isFinite(s.score), `simulated level: ${s.eaten} tokens eaten, score ${s.score}, phase ${s.phase}, ${turns} turns`);
  // store round trip on a scratch id
  const before = store.rec('__test__').plays;
  store.roundEnd('__test__', { won: true, level: 1, stars: 3, score: 10, time: 1 });
  check(store.rec('__test__').plays === before + 1 && store.rec('__test__').level >= 2, 'store records a round and unlocks the next level');
  if (o.games) {
    try { await ensureCore(); check(true, 'kit loaded'); } catch (e) { check(false, 'kit: ' + e); }
    for (const g of GAMES) { try { await ensureGame(g); check(true, 'loaded ' + g.id); } catch (e) { check(false, g.id + ': ' + e); } }
    try { check(await ensureIcons(), 'every 3D icon is defined'); } catch (e) { check(false, 'icons: ' + e); }
  }
  return { ok, report };
}

export { hub, Suggest, SettingsCard, store, GAMES, LEGACY, PACMAN_ID, game };
