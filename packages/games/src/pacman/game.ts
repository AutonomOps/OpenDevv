/**
 * beat-boredom/pacman/game.ts
 *
 * Pacman (OpenDevv theme) as a game module of the Burp kit: registerPacman() adds it with BURP.games.def, so the
 * stage mounts it exactly like the copied Burp games (A = the kit's host API: A.loop, A.key, A.swipe, A.sfx,
 * A.progress, A.end …; see beat-boredom/burp/engine/kit.js).
 *
 * mount(root, A) builds the play screen: the board (3D, or 2D when WebGL is missing), the HUD (score, best, chapter,
 * lives, streak, tokens bar), the chapter card with the crew, floating texts, a danger glow when a bot is close,
 * and the green CI timer. The rules live in rules.ts; this file wires input, phases, effects and sound to them.
 *
 * Levels never end: A.levelN is the player's level (1, 2, 3 …) and story.ts turns it into a plan.
 */
import { burp } from '../types';
import { PACMAN_ID } from '../catalog';
import { monorepo, generate, at, W } from './mazes';
import { plan as planOf, goalLine, starsFor, botName, ROLES } from './story';
import { create, step, afterDeath, go, pos, OPP, type Dir, type State } from './rules';
import { createScene3D, type Scene } from './scene3d';
import { createScene2D } from './render2d';

const KEYS: Record<string, Dir> = { ArrowUp: 0, KeyW: 0, ArrowLeft: 1, KeyA: 1, ArrowDown: 2, KeyS: 2, ArrowRight: 3, KeyD: 3 };
const SWIPE: Record<string, Dir> = { up: 0, left: 1, down: 2, right: 3 };
const FONT = "'Outfit', system-ui, sans-serif", NUM = "'Orbitron', 'Outfit', system-ui, sans-serif";

/** Tiny DOM helper: element with inline style, optional parent and text. */
function el(tag: string, css: string, parent?: HTMLElement, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

function mount(root: HTMLElement, A: any): { destroy(): void } {
  const n: number = A.levelN || A.level || 1;
  const P = planOf(n);
  const maze = P.maze.kind === 'monorepo' ? monorepo() : generate(P.maze.seed, P.maze.open);
  const s: State = create(maze, P, A.seed >>> 0, P.chapter.crew);
  const acc = P.chapter.accent;
  let alive = true, scene: Scene | null = null, started = false, lastWaka = 0, waka = 0, caught = 0, endTimer = 0, lastHud = '';
  const prevBest: number = A.prevBest() || 0;

  // ── the play screen ──
  const Pn = el('div', `position:relative;width:100%;height:100%;overflow:hidden;container-type:size;font-family:${FONT};color:#EEF3FF;user-select:none;touch-action:none;background:radial-gradient(120% 90% at 50% 0%, rgba(47,107,255,.16), rgba(47,107,255,0) 60%), radial-gradient(90% 60% at 50% 110%, ${acc}22, transparent 70%);border-radius:inherit`, root);
  Pn.tabIndex = 0;
  Pn.setAttribute('data-pacman', String(n));
  (Pn as unknown as { __pac: State }).__pac = s; // automated checks read (and may drive) the level through the element
  const board = el('div', 'position:absolute;left:0;right:0;top:46px;bottom:30px', Pn);
  const danger = el('div', 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(75% 70% at 50% 50%, transparent 55%, rgba(229,72,77,.38) 100%)', Pn);
  const greenFx = el('div', 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s;background:radial-gradient(80% 75% at 50% 50%, transparent 50%, rgba(34,197,94,.30) 100%)', Pn);
  const fxLayer = el('div', 'position:absolute;inset:0;pointer-events:none;overflow:hidden', Pn);
  // HUD
  const hud = el('div', 'position:absolute;left:14px;right:14px;top:8px;height:36px;display:flex;align-items:center;gap:10px;pointer-events:none', Pn);
  const scoreBox = el('div', 'display:flex;flex-direction:column;line-height:1', hud);
  const scoreEl = el('div', `font:800 20px/1 ${NUM};letter-spacing:.02em;color:#FFFFFF;text-shadow:0 0 18px rgba(76,132,255,.55)`, scoreBox, '0');
  el('div', `font:600 9.5px/1.4 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:rgba(200,214,255,.62)`, scoreBox, 'Best ' + prevBest.toLocaleString('en-US'));
  const multEl = el('div', `display:none;padding:4px 9px;border-radius:999px;font:800 11px/1 ${NUM};color:#0B1220;background:linear-gradient(180deg,#FFD27A,#F5A524);box-shadow:0 6px 18px -6px rgba(245,165,36,.8)`, hud, '×2');
  el('div', 'flex:1', hud);
  const chapEl = el('div', `min-width:0;max-width:46%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:6px 12px;border-radius:999px;font:600 11.5px/1 ${FONT};color:#FFFFFF;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12)`, hud, `Ch ${P.chapterNo} · ${P.chapter.title} · ${P.name}`);
  el('div', 'flex:1', hud);
  const frEl = el('div', `display:none;padding:5px 10px;border-radius:999px;font:700 11px/1 ${FONT};color:#052E16;background:linear-gradient(180deg,#86EFAC,#22C55E);box-shadow:0 6px 18px -6px rgba(34,197,94,.9)`, hud, 'CI green');
  const livesEl = el('div', 'display:flex;gap:5px;align-items:center', hud);
  // tokens bar
  const foot = el('div', 'position:absolute;left:16px;right:16px;bottom:9px;height:14px;display:flex;align-items:center;gap:10px;pointer-events:none', Pn);
  const bar = el('div', 'flex:1;height:4px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden', foot);
  const fill = el('div', `height:100%;width:0%;border-radius:inherit;background:linear-gradient(90deg,#4C84FF,${acc});box-shadow:0 0 12px ${acc};transition:width .15s`, bar);
  const tokEl = el('div', `font:600 10.5px/1 ${FONT};letter-spacing:.06em;color:rgba(200,214,255,.7);white-space:nowrap`, foot, '');
  // centre messages (ready, shipped, game over)
  const msg = el('div', `position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;pointer-events:none;font:900 clamp(22px,7cqmin,44px)/1 ${NUM};letter-spacing:.08em;color:#FFFFFF;text-shadow:0 0 30px ${acc}, 0 4px 0 rgba(0,0,0,.35);opacity:0;transition:opacity .25s, transform .25s`, Pn, '');
  const showMsg = (t: string) => { msg.textContent = t; msg.style.opacity = t ? '1' : '0'; };

  // the chapter card: chapter, level, story line, the crew with their roles
  const X3G = window.X3G;
  const views: Array<{ v: any; c: HTMLCanvasElement }> = [];
  const card = el('div', 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(5,9,20,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);transition:opacity .35s', Pn);
  const cardIn = el('div', `width:min(560px,100%);padding:22px 22px 18px;border-radius:24px;background:linear-gradient(180deg,rgba(22,32,60,.92),rgba(10,16,34,.94));border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 80px -30px rgba(0,0,0,.8), inset 0 1px 0 rgba(255,255,255,.1);text-align:center;cursor:pointer;pointer-events:auto`, card);
  el('div', `font:600 10.5px/1 ${FONT};letter-spacing:.18em;text-transform:uppercase;color:${acc}`, cardIn, `Chapter ${P.chapterNo}${P.season ? ' · Season ' + (P.season + 1) : ''} · Level ${n}`);
  el('div', `margin-top:8px;font:800 clamp(22px,5.4cqmin,32px)/1.05 ${FONT};letter-spacing:-.02em;color:#FFFFFF`, cardIn, P.chapter.title);
  el('div', `margin-top:4px;font:500 14px/1.3 ${FONT};color:rgba(230,236,255,.85)`, cardIn, P.name + (P.boss ? ' · chapter review' : ''));
  el('div', `margin:10px auto 0;max-width:420px;font:400 13px/1.5 ${FONT};color:rgba(200,214,255,.72);text-wrap:pretty`, cardIn, n === 1 ? 'Merge day. You are Pac, OpenDevv\u2019s shipping core. Eat every token to ship the build; a green CI orb lets you catch the crew for a few seconds.' : P.chapter.line);
  const crewRow = el('div', 'margin-top:14px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px', cardIn);
  P.chapter.crew.forEach((id, i) => {
    const cell = el('div', 'display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0', crewRow);
    const c = el('canvas', 'width:72px;height:72px;display:block', cell) as HTMLCanvasElement;
    el('div', `font:600 11.5px/1.2 ${FONT};color:#FFFFFF;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`, cell, botName(id));
    el('div', `font:400 10.5px/1.25 ${FONT};color:rgba(200,214,255,.6)`, cell, ROLES[i]);
    // X3G.view returns null until the engine is ready: such a portrait is added once it is (and not after destroy).
    const portrait = (): boolean => {
      if (!alive) return true;
      try { const v = X3G.view(id, { state: 'running', yaw: 0, zoom: 1 }); if (v) views.push({ v, c }); return !!v; } catch { return true; /* portrait stays empty */ }
    };
    if (X3G && X3G.view && X3G.defs && X3G.defs[id] && !portrait() && X3G.onReady) X3G.onReady(portrait);
  });
  el('div', `margin-top:14px;font:600 11px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.55)`, cardIn, 'Tap, swipe or press an arrow key to start');

  function renderLives() {
    livesEl.innerHTML = '';
    for (let i = 0; i < Math.max(0, s.lives); i++) el('span', 'width:13px;height:13px;border-radius:50%;background:radial-gradient(60% 60% at 35% 30%, #8CB4FF, #2F6BFF 60%, #1B45C9);box-shadow:0 0 10px rgba(76,132,255,.7);clip-path:polygon(50% 50%, 100% 22%, 100% 0, 0 0, 0 100%, 100% 100%, 100% 78%)', livesEl);
  }
  renderLives();

  function float(x: number, y: number, text: string, color: string, big = false) {
    if (!scene) return;
    const p = scene.toScreen(x, y), top = board.offsetTop;
    const f = el('div', `position:absolute;left:${p.x}px;top:${p.y + top}px;transform:translate(-50%,-50%) scale(.6);opacity:0;white-space:nowrap;font:800 ${big ? 18 : 12.5}px/1 ${big ? NUM : FONT};color:${color};text-shadow:0 0 14px ${color}, 0 2px 0 rgba(0,0,0,.4);transition:transform .9s cubic-bezier(.2,.8,.2,1), opacity .9s`, fxLayer, text);
    requestAnimationFrame(() => { f.style.opacity = '1'; f.style.transform = 'translate(-50%,-160%) scale(1)'; });
    setTimeout(() => { f.style.opacity = '0'; }, 650);
    setTimeout(() => f.remove(), 1300);
  }

  function begin() {
    if (!alive || started) return;
    started = true; card.style.opacity = '0'; card.style.pointerEvents = 'none';
    setTimeout(() => card.remove(), 400);
    s.phase = 'ready'; s.phaseT = 0; showMsg('Ready');
    A.sfx('tick');
  }
  function steer(d: Dir) {
    s.player.want = d;
    if (!started) begin();
  }
  A.key((e: KeyboardEvent) => {
    const d = KEYS[e.code];
    if (d != null) { steer(d); return true; }
    if ((e.code === 'Space' || e.code === 'Enter') && !started) { begin(); return true; }
    return false;
  });
  A.swipe(Pn, (dir: string) => { const d = SWIPE[dir]; if (d != null) steer(d); }, { min: 16 });
  A.on(cardIn, 'pointerup', () => begin());
  Pn.focus({ preventScroll: true });

  // the board: 2D right away, 3D as soon as three.js and the robots are ready
  scene = createScene2D(board, s, acc);
  createScene3D(board, s, acc).then((s3) => {
    if (!alive) { if (s3) s3.destroy(); return; }
    if (!s3) return;
    scene?.destroy(); scene = s3;
  }).catch(() => undefined);

  let portraitT = 0;
  A.loop((dt: number, t: number) => {
    if (!alive) return;
    // crew portraits on the chapter card
    if (views.length && card.isConnected) {
      portraitT += dt;
      views.forEach((p, i) => { try { X3G.render(p.v, p.c, portraitT, ((portraitT + i * 0.6) % 2.8) / 2.8); } catch { /* skip */ } });
    }
    if (!started && s.phaseT > 6) begin();
    // phases the game moves on
    if (s.phase === 'ready' && s.phaseT > (n === 1 && s.livesLost === 0 ? 1.1 : 1.3)) { showMsg(''); go(s); A.sfx('whoosh'); }
    if (s.phase === 'dying' && s.phaseT > 1.6) { afterDeath(s); renderLives(); if ((s.phase as string) === 'ready') showMsg('Ready'); }
    if ((s.phase === 'clear' || s.phase === 'over') && !endTimer) {
      const won = s.phase === 'clear';
      showMsg(won ? 'Build shipped' : 'Build failed');
      const b = A.best(s.score, false);
      endTimer = A.later(() => {
        A.end(won, { score: s.score, stars: won ? starsFor(s.livesLost) : 0, detail: `${s.eaten} tokens · ${caught} bots approved${b.isNew && s.score > 0 ? ' · new best' : ''}` });
      }, won ? 2000 : 1300);
    }
    step(s, dt);
    // effects for this frame's events
    for (const e of s.events) {
      switch (e.type) {
        case 'token':
          scene?.eat(at(e.x, e.y));
          if (t - lastWaka > 0.11) { lastWaka = t; waka ^= 1; A.tone && A.tone(waka ? 520 : 400, 0.07, 'triangle', 0.035); }
          break;
        case 'power':
          scene?.eat(at(e.x, e.y)); scene?.burst(e.x, e.y, '#4ADE80', 34); float(e.x, e.y, 'CI green', '#86EFAC', true);
          A.sfx('unlock'); A.sfx('swell'); greenFx.style.opacity = '1'; setTimeout(() => (greenFx.style.opacity = '0'), 450);
          break;
        case 'eat': {
          caught++;
          const b = s.bots[e.bot || 0];
          scene?.burst(e.x, e.y, acc, 40); scene?.shake(0.12);
          float(e.x, e.y, `+${e.value} · ${botName(b.id)} approved`, '#FFD27A', true);
          A.sfx('perfect', s.chain);
          break;
        }
        case 'die':
          scene?.burst(e.x, e.y, '#4C84FF', 46); scene?.shake(0.35); A.sfx('bad'); A.haptic && A.haptic(60);
          break;
        case 'clear': A.sfx('goal'); scene?.burst(e.x, e.y, '#FFFFFF', 60); break;
        case 'bonus': scene?.burst(e.x, e.y, '#E8B65A', 36); float(e.x, e.y, `+${e.value} ${P.chapter.bonus[1]}`, '#FFD27A', true); A.sfx('chime'); break;
        case 'bonusOn': float(e.x, e.y, P.chapter.bonus[1] + ' appeared', '#FFE7A8'); A.sfx('sparkle'); break;
        case 'life': float(s.player.x, s.player.y, 'Extra life', '#8CB4FF', true); A.sfx('fanfare'); renderLives(); break;
        case 'near': float(e.x, e.y, 'Close call +50', '#FF9AA2'); A.sfx('whoosh'); break;
        case 'streak': float(e.x, e.y, e.text || '', '#FFD27A', true); A.sfx('sparkle'); break;
        default: break;
      }
    }
    s.events.length = 0;
    // HUD (only touches the DOM when something changed)
    const key = `${s.score}|${s.left}|${s.mult}|${Math.ceil(s.frightT * 10)}|${s.lives}`;
    if (key !== lastHud) {
      lastHud = key;
      scoreEl.textContent = s.score.toLocaleString('en-US');
      multEl.style.display = s.mult > 1 ? 'block' : 'none'; multEl.textContent = 'Streak ×' + s.mult;
      frEl.style.display = s.frightT > 0 ? 'block' : 'none'; frEl.textContent = 'CI green ' + s.frightT.toFixed(1) + 's';
      fill.style.width = ((s.eaten / Math.max(1, maze.tokenCount)) * 100).toFixed(1) + '%';
      tokEl.textContent = `${s.left} tokens left`;
      A.progress(s.eaten / Math.max(1, maze.tokenCount));
    }
    // danger glow: how close is the nearest bot that can catch you
    const pp = pos(s.player);
    let near = 99;
    s.bots.forEach((b) => { if (b.mode === 'scatter' || b.mode === 'chase') { const q = pos(b); let dx = Math.abs(q.x - pp.x); if (dx > W / 2) dx = W - dx; near = Math.min(near, Math.hypot(dx, q.y - pp.y)); } });
    danger.style.opacity = s.phase === 'play' ? String(Math.max(0, Math.min(1, (3.2 - near) / 2.6)) * 0.9) : '0';
    if (scene && scene.lost) { scene.destroy(); scene = createScene2D(board, s, acc); }
    scene?.frame(s, dt, t);
  });

  return {
    destroy() {
      alive = false;
      views.forEach((p) => { try { p.v.dispose(); } catch { /* ignore */ } });
      scene?.destroy(); scene = null;
      Pn.remove();
    },
  };
}

/** Reverse direction helper kept for tests (a swipe opposite to the move turns at once). */
export const opposite = (d: Dir): Dir => OPP[d];

/** Registers Pacman (OpenDevv theme) with the kit once the kit is loaded. */
export function registerPacman(): void {
  const B = burp();
  if (!B.games || B.games.has(PACMAN_ID)) return;
  B.games.def(PACMAN_ID, {
    mount,
    aspect: 1,
    fill: [0.72, 1.95],
    ownHud: true,
    levels: () => ({}),
    goal: (lv: number) => goalLine(planOf(lv)),
    stars: (info: { stars?: number }) => info.stars || 1,
  });
}

/** Goal line of the player's level (the kit's goal() only knows design levels 1..100). */
export function pacmanGoal(level: number): string {
  return goalLine(planOf(level));
}
