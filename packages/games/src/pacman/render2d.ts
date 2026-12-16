/**
 * beat-boredom/pacman/render2d.ts
 *
 * The 2D board of Pacman (OpenDevv theme): used when WebGL is not available, when three.js cannot load or when the
 * 3D context is lost. It draws the same state as scene3d.ts from above, in the same palette: glowing wall traces in
 * the chapter colour, cyan tokens, pulsing green CI orbs, Pac in OpenDevv blue and the crew as rounded robot heads
 * with visor eyes (amber while waiting, see-through when approved).
 */
import { W, H, WALL, DOOR, TOKEN, POWER, at } from './mazes';
import { pos, DX, DY, type State } from './rules';
import type { Scene } from './scene3d';

const CREW_TINT = ['#F5F7FB', '#E3EBF6', '#F2ECE1', '#DDE6F5'];

export function createScene2D(host: HTMLElement, s: State, accent: string): Scene {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  host.appendChild(cv);
  const g = cv.getContext('2d')!;
  let w = 1, h = 1, k = 1, ox = 0, oy = 0, dpr = 1, shakeAmt = 0;
  const parts: Array<{ x: number; y: number; vx: number; vy: number; life: number; c: string }> = [];
  function fit() {
    // layout size: unaffected by transforms on the dialog around the board (getBoundingClientRect would include them)
    w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    k = Math.min(w / (W + 1), h / (H + 1)); ox = (w - W * k) / 2; oy = (h - H * k) / 2;
  }
  fit();
  const ro = new ResizeObserver(fit); ro.observe(host);
  const X = (x: number) => ox + (x + 0.5) * k, Y = (y: number) => oy + (y + 0.5) * k;
  const isW = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && s.maze.cells[at(x, y)] === WALL;
  return {
    kind: '2d',
    resize: fit,
    shake(a) { shakeAmt = Math.max(shakeAmt, a * 30); },
    eat() { /* tokens are read from the state every frame */ },
    burst(x, y, c, n = 22) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 3; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, c }); } },
    toScreen(x, y) { return { x: X(x), y: Y(y) }; },
    frame(st, dt, t) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const sx = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt : 0, sy = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt : 0;
      shakeAmt *= Math.pow(0.02, dt);
      g.translate(sx, sy);
      // board
      g.fillStyle = 'rgba(11,20,40,0.92)';
      g.beginPath(); g.roundRect(ox - k * 0.45, oy - k * 0.45, W * k + k * 0.9, H * k + k * 0.9, k * 0.6); g.fill();
      // wall traces
      const edge = st.phase === 'clear' && Math.floor(st.phaseT * 5) % 2 === 0 ? '#FFFFFF' : st.frightT > 0 ? '#22C55E' : accent;
      g.lineCap = 'round'; g.shadowColor = edge; g.shadowBlur = k * 0.5; g.strokeStyle = edge; g.lineWidth = Math.max(2, k * 0.26);
      g.beginPath();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!isW(x, y)) continue;
        if (isW(x + 1, y)) { g.moveTo(X(x), Y(y)); g.lineTo(X(x + 1), Y(y)); }
        if (isW(x, y + 1)) { g.moveTo(X(x), Y(y)); g.lineTo(X(x), Y(y + 1)); }
        if (!isW(x + 1, y) && !isW(x - 1, y) && !isW(x, y + 1) && !isW(x, y - 1)) { g.moveTo(X(x) - 0.01, Y(y)); g.lineTo(X(x) + 0.01, Y(y)); }
      }
      g.stroke(); g.shadowBlur = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (st.maze.cells[at(x, y)] === DOOR) { g.strokeStyle = '#FF5C8A'; g.lineWidth = Math.max(2, k * 0.12); g.beginPath(); g.moveTo(X(x) - k * 0.45, Y(y)); g.lineTo(X(x) + k * 0.45, Y(y)); g.stroke(); }
      // tokens
      for (let i = 0; i < st.tokens.length; i++) {
        const v = st.tokens[i]; if (!v) continue;
        const x = X(i % W), y = Y(Math.floor(i / W));
        if (v === TOKEN) { g.fillStyle = '#BFF3FF'; g.beginPath(); g.arc(x, y, k * 0.1, 0, Math.PI * 2); g.fill(); }
        else if (v === POWER) { const r = k * (0.24 + Math.sin(t * 6) * 0.04); g.fillStyle = '#22C55E'; g.shadowColor = '#4ADE80'; g.shadowBlur = k * 0.6; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; }
      }
      // bonus
      if (st.bonus.on) { g.fillStyle = '#E8B65A'; g.beginPath(); g.arc(X(st.bonus.x), Y(st.bonus.y), k * 0.3, 0, Math.PI * 2); g.fill(); }
      // crew
      st.bots.forEach((b, i) => {
        const p = pos(b), x = X(p.x), y = Y(p.y), r = k * 0.42;
        const eyes = b.mode === 'eyes' || b.mode === 'entering';
        const flash = b.mode === 'fright' && st.frightT < 1.6 && Math.floor(st.frightT * 6) % 2 === 0;
        g.globalAlpha = eyes ? 0.35 : 1;
        g.fillStyle = b.mode === 'fright' ? (flash ? '#FFFFFF' : '#F5A524') : CREW_TINT[i];
        g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, r * 0.6); g.fill();
        g.fillStyle = '#0A0F1C'; g.beginPath(); g.roundRect(x - r * 0.72, y - r * 0.45, r * 1.44, r * 0.7, r * 0.3); g.fill();
        g.fillStyle = b.mode === 'fright' ? '#FFC24D' : eyes ? '#7DF0B0' : '#8BE8FF';
        const ex = DX[b.dir] * r * 0.12, ey = DY[b.dir] * r * 0.08;
        [-1, 1].forEach((sd) => { g.beginPath(); g.arc(x + sd * r * 0.34 + ex, y - r * 0.1 + ey, r * 0.13, 0, Math.PI * 2); g.fill(); });
        g.globalAlpha = 1;
      });
      // Pac
      const pp = pos(st.player), px = X(pp.x), py = Y(pp.y), dying = st.phase === 'dying';
      const m = dying ? Math.min(Math.PI, st.phaseT * 2.6) : st.player.moving ? 0.12 + 0.55 * Math.abs(Math.sin(t * 13)) : 0.3;
      const ang = [-Math.PI / 2, Math.PI, Math.PI / 2, 0][st.player.dir];
      g.fillStyle = '#2F6BFF'; g.shadowColor = '#4C84FF'; g.shadowBlur = k * 0.5;
      g.beginPath(); g.moveTo(px, py); g.arc(px, py, k * 0.44, ang + m, ang + Math.PI * 2 - m); g.closePath(); g.fill(); g.shadowBlur = 0;
      // particles
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i]; q.life -= dt; if (q.life <= 0) { parts.splice(i, 1); continue; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94;
        g.globalAlpha = Math.min(1, q.life * 2); g.fillStyle = q.c; g.beginPath(); g.arc(X(q.x), Y(q.y), k * 0.08, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    },
    destroy() { ro.disconnect(); cv.remove(); },
  };
}
