/**
 * beat-boredom/pacman/scene3d.ts
 *
 * The 3D board of Pacman (OpenDevv theme), drawn with the same three.js (r184) instance as OpenDevv's glossy objects
 * (window.X3G.THREE, assets/3d/explainer-gl.js). The crew members are OpenDevv's real robot mascots: each one is
 * built with its own X3G definition (X3G.defs['bot-…'].build) and placed in this scene, so the robots that work on
 * your code are the ones chasing you, with their faces, props and state halos (amber while "waiting", green when
 * approved).
 *
 * Look: a floating lacquered board on the dialog's glass (the renderer is transparent), walls as glossy bars with
 * a glowing edge in the chapter's colour (green while the crew is amber, white flashes when a level is cleared),
 * tokens as small cyan lights, green CI orbs that pulse, Pac as a glossy OpenDevv-blue orb with a warm core.
 *
 * Fails soft: createScene3D resolves null when WebGL or the renderer is missing, and the game uses render2d.ts.
 */
import { x3gReady } from '../loader';
import { W, H, WALL, DOOR, TOKEN, POWER, at, type Maze } from './mazes';
import { pos, type State, type Bot } from './rules';

export interface Scene {
  kind: '3d' | '2d';
  /** Draw one frame. t = seconds since mount. */
  frame(s: State, dt: number, t: number): void;
  resize(): void;
  /** A burst of particles at a maze position. */
  burst(x: number, y: number, color: string, n?: number): void;
  /** Maze position → CSS pixels inside the host. */
  toScreen(x: number, y: number): { x: number; y: number };
  shake(amount: number): void;
  /** The token at maze cell i was eaten. */
  eat(i: number): void;
  destroy(): void;
  /** True once the WebGL context was lost (the game then switches to 2D). */
  lost?: boolean;
}

const DIR_YAW = [Math.PI, -Math.PI / 2, 0, Math.PI / 2]; // robot facing for up, left, down, right (models face +z)
const PAC_YAW = [Math.PI / 2, Math.PI, -Math.PI / 2, 0]; // Pac's mouth faces +x

/** A soft round glow texture for sprites and particles. */
function glowTexture(T: any): any {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** The board's top: a faint cell grid and a soft pool of the chapter's colour. */
function boardTexture(T: any, accent: string): any {
  const s = 32, c = document.createElement('canvas');
  c.width = W * s; c.height = H * s;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(c.width / 2, c.height / 2, 10, c.width / 2, c.height / 2, c.height * 0.7);
  gr.addColorStop(0, accent + '30'); gr.addColorStop(0.6, accent + '10'); gr.addColorStop(1, accent + '00');
  g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(140,180,255,0.06)'; g.lineWidth = 1;
  for (let x = 0; x <= W; x++) { g.beginPath(); g.moveTo(x * s + 0.5, 0); g.lineTo(x * s + 0.5, c.height); g.stroke(); }
  for (let y = 0; y <= H; y++) { g.beginPath(); g.moveTo(0, y * s + 0.5); g.lineTo(c.width, y * s + 0.5); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A product-photography studio turned into an environment map, so the lacquer and the robots read as glossy. */
function studio(T: any, R: any): any {
  const s = new T.Scene();
  s.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: 0x121a2e, side: T.BackSide })));
  const P = (c: number, k: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  P(0xf3f6ff, 6, 7, 4, 1, 9, 3); P(0xffffff, 12, 0.8, 6, -3, 5, -7); P(0xffd9b0, 2.6, 1.8, 7, -8, 2, 2.5);
  P(0x9fc0ff, 3.4, 1.4, 7, 8, 1.5, -1); P(0xffffff, 2.2, 10, 1.1, 0, -1.2, 8); P(0x2a3550, 1, 14, 14, 0, -7, 0);
  const pm = new T.PMREMGenerator(R), tex = pm.fromScene(s, 0.04).texture;
  pm.dispose();
  return tex;
}

/** Wall bars: one per horizontal and vertical run of wall cells, plus a post for every lone wall cell. */
function wallBars(m: Maze): Array<{ x: number; y: number; len: number; vert: boolean }> {
  const isW = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && m.cells[at(x, y)] === WALL;
  const out: Array<{ x: number; y: number; len: number; vert: boolean }> = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (isW(x, y) && !isW(x - 1, y) && isW(x + 1, y)) { let e = x; while (isW(e + 1, y)) e++; out.push({ x: (x + e) / 2, y, len: e - x, vert: false }); }
    if (isW(x, y) && !isW(x, y - 1) && isW(x, y + 1)) { let e = y; while (isW(x, e + 1)) e++; out.push({ x, y: (y + e) / 2, len: e - y, vert: true }); }
    if (isW(x, y) && !isW(x - 1, y) && !isW(x + 1, y) && !isW(x, y - 1) && !isW(x, y + 1)) out.push({ x, y, len: 0, vert: false });
  }
  return out;
}

export async function createScene3D(host: HTMLElement, s: State, accent: string): Promise<Scene | null> {
  const X = await x3gReady();
  if (!X || !X.THREE || !X.K) return null;
  const T = X.THREE, K = X.K;
  let R: any;
  try {
    R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.0; R.outputColorSpace = T.SRGBColorSpace;
  R.setClearColor(0x000000, 0); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  const cv: HTMLCanvasElement = R.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none';
  host.appendChild(cv);
  const own: any[] = []; // geometries, materials and textures to dispose
  const keep = <V>(v: V): V => { own.push(v); return v; };
  const scene = new T.Scene();
  scene.environment = keep(studio(T, R));
  const maze = s.maze, cx = (W - 1) / 2, cz = (H - 1) / 2;
  const wx = (x: number) => x - cx, wz = (y: number) => y - cz;

  // light: soft sky, a warm key that casts the shadows, a cool rim
  scene.add(new T.HemisphereLight(0xcfdcff, 0x05070f, 0.55));
  const key = new T.DirectionalLight(0xeaf0ff, 1.35);
  key.position.set(-7, 16, 9); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 });
  key.shadow.bias = -0.0004; key.shadow.radius = 4;
  scene.add(key);
  const rim = new T.DirectionalLight(0x8fb2ff, 0.7); rim.position.set(8, 6, -10); scene.add(rim);

  // the board: a lacquered slab with a grid on top
  const slab = new T.Mesh(keep(new T.BoxGeometry(W + 0.9, 0.5, H + 0.9)), keep(new T.MeshPhysicalMaterial({ color: 0x060b1a, roughness: 0.42, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.25 })));
  slab.position.y = -0.25; slab.receiveShadow = true; scene.add(slab);
  const top = new T.Mesh(keep(new T.PlaneGeometry(W + 0.9, H + 0.9)), keep(new T.MeshBasicMaterial({ map: keep(boardTexture(T, accent)), transparent: true, depthWrite: false })));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.003; scene.add(top);

  // walls: glossy bars with a glowing edge
  const bars = wallBars(maze), TH = 0.4, HT = 0.6;
  const unit = keep(new T.BoxGeometry(1, 1, 1));
  const wallMat = keep(new T.MeshPhysicalMaterial({ color: 0x0b1530, roughness: 0.2, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new T.Color(accent).multiplyScalar(0.03) }));
  const accentC = new T.Color(accent), green = new T.Color('#22C55E'), white = new T.Color('#FFFFFF');
  const stripMat = keep(new T.MeshStandardMaterial({ color: accentC.clone(), emissive: accentC.clone(), emissiveIntensity: 1.25, roughness: 0.45 }));
  const walls = new T.InstancedMesh(unit, wallMat, bars.length), strips = new T.InstancedMesh(unit, stripMat, bars.length);
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), V3 = new T.Vector3(), S3 = new T.Vector3();
  bars.forEach((b, i) => {
    const L = b.len + TH;
    M4.compose(V3.set(wx(b.x), HT / 2, wz(b.y)), Q, S3.set(b.vert ? TH : L, HT, b.vert ? L : TH)); walls.setMatrixAt(i, M4);
    M4.compose(V3.set(wx(b.x), HT + 0.012, wz(b.y)), Q, S3.set(b.vert ? TH * 0.5 : L - 0.08, 0.03, b.vert ? L - 0.08 : TH * 0.5)); strips.setMatrixAt(i, M4);
  });
  walls.castShadow = true; walls.receiveShadow = true;
  scene.add(walls, strips);
  // the house door
  const doorMat = keep(new T.MeshStandardMaterial({ color: 0xff7aa8, emissive: 0xff5c8a, emissiveIntensity: 1.6, transparent: true, opacity: 0.85 }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (maze.cells[at(x, y)] === DOOR) {
    const d = new T.Mesh(unit, doorMat); d.scale.set(0.9, 0.08, 0.12); d.position.set(wx(x), 0.3, wz(y)); scene.add(d);
  }

  // tokens and green CI orbs
  const tokenIdx = new Map<number, number>(); let nTok = 0;
  for (let i = 0; i < maze.tokens.length; i++) if (maze.tokens[i] === TOKEN) tokenIdx.set(i, nTok++);
  const tokMat = keep(new T.MeshStandardMaterial({ color: 0xe9fbff, emissive: 0x6fe3ff, emissiveIntensity: 2.2, roughness: 0.3 }));
  const tokens = new T.InstancedMesh(keep(new T.SphereGeometry(0.075, 12, 8)), tokMat, Math.max(1, nTok));
  tokenIdx.forEach((k, i) => { M4.compose(V3.set(wx(i % W), 0.3, wz(Math.floor(i / W))), Q, S3.set(1, 1, 1)); tokens.setMatrixAt(k, M4); });
  if (!nTok) tokens.count = 0;
  scene.add(tokens);
  const glowTex = keep(glowTexture(T));
  const orbGeo = keep(new T.SphereGeometry(0.2, 32, 20)), orbMat = keep(new T.MeshPhysicalMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.3, roughness: 0.12, clearcoat: 1 }));
  const orbs: Array<{ i: number; g: any }> = [];
  for (let i = 0; i < maze.tokens.length; i++) if (maze.tokens[i] === POWER) {
    const g = new T.Group(), m = new T.Mesh(orbGeo, orbMat), sp = new T.Sprite(keep(new T.SpriteMaterial({ map: glowTex, color: 0x4ade80, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
    sp.scale.set(1.25, 1.25, 1); m.castShadow = true; g.add(m, sp); g.position.set(wx(i % W), 0.36, wz(Math.floor(i / W))); scene.add(g); orbs.push({ i, g });
  }

  // Pac: two glossy hemispheres that chomp, a warm core, two little visor eyes
  const pac = new T.Group(), topHalf = new T.Group(), botHalf = new T.Group();
  const pacMat = keep(new T.MeshPhysicalMaterial({ color: 0x2f6bff, roughness: 0.16, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, side: T.DoubleSide }));
  const coreMat = keep(new T.MeshStandardMaterial({ color: 0xffb547, emissive: 0xff8a3d, emissiveIntensity: 1.4, side: T.DoubleSide }));
  const rP = 0.47;
  topHalf.add(new T.Mesh(keep(new T.SphereGeometry(rP, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)), pacMat));
  botHalf.add(new T.Mesh(keep(new T.SphereGeometry(rP, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), pacMat));
  const disc = keep(new T.CircleGeometry(rP * 0.985, 40));
  const d1 = new T.Mesh(disc, coreMat); d1.rotation.x = Math.PI / 2; topHalf.add(d1);
  const d2 = new T.Mesh(disc, coreMat); d2.rotation.x = -Math.PI / 2; botHalf.add(d2);
  const visor = keep(new T.MeshPhysicalMaterial({ color: 0x0a0f1c, roughness: 0.08, clearcoat: 1 })), pupil = keep(new T.MeshStandardMaterial({ color: 0x8be8ff, emissive: 0x8be8ff, emissiveIntensity: 2 }));
  [-1, 1].forEach((sd) => {
    const e = new T.Mesh(keep(new T.SphereGeometry(0.085, 20, 14)), visor); e.position.set(0.2, 0.26, sd * 0.13); e.scale.set(0.7, 1, 1); topHalf.add(e);
    const p = new T.Mesh(keep(new T.SphereGeometry(0.032, 12, 10)), pupil); p.position.set(0.262, 0.27, sd * 0.13); topHalf.add(p);
  });
  pac.add(topHalf, botHalf);
  pac.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
  const pacGlow = new T.Sprite(keep(new T.SpriteMaterial({ map: glowTex, color: 0x4c84ff, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending })));
  pacGlow.scale.set(2, 2, 1);
  const pacRoot = new T.Group(); pacRoot.add(pac, pacGlow); scene.add(pacRoot);

  // the crew: OpenDevv's robots, built from their X3G definitions
  const crew = s.bots.map((b: Bot) => {
    const g = new T.Group(), v: any = { opts: { state: 'idle', yaw: 0, zoom: 1 }, shadow: null, shake: null };
    let made: any = null;
    try {
      const d = X.defs[b.id];
      made = d ? d.build(K, v) : null;
    } catch (e) { console.warn('[beat-boredom] robot ' + b.id, e); }
    const mats: any[] = [];
    if (made && made.root) {
      // Size from the robot's own body only: the rig also carries halos, rings and effect sprites that would inflate a
      // plain bounding box. Body parts use the rig's named materials (shell, visor, accent, trim, rubber, steel).
      made.root.updateMatrixWorld(true);
      const box = new T.Box3(), part = new T.Box3();
      made.root.traverse((o: any) => {
        const n = o.isMesh && o.visible && o.geometry ? [].concat(o.material || []).map((m: any) => m && m.name).join(',') : '';
        if (/shell|visor|accent|trim|rubber|steel/.test(n)) { o.geometry.computeBoundingBox(); part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); box.union(part); }
      });
      const h = box.isEmpty() ? 1 : Math.max(0.2, box.max.y - Math.min(0, box.min.y));
      // 1.85 tiles tall: about as wide as Pac (0.94 tiles across), so the crew reads as his equals from the camera
      const k = 1.85 / h;
      made.root.scale.setScalar(k); made.root.position.y = box.isEmpty() ? 0 : Math.max(0, -box.min.y * k);
      made.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; [].concat(o.material || []).forEach((m: any) => { if (mats.indexOf(m) < 0) mats.push(m); }); } });
      g.add(made.root);
    } else {
      const m = new T.Mesh(keep(new T.CapsuleGeometry(0.3, 0.4, 8, 16)), keep(new T.MeshPhysicalMaterial({ color: 0xf5f7fb, clearcoat: 1, roughness: 0.2 })));
      m.position.y = 0.5; g.add(m); mats.push(m.material);
    }
    mats.forEach((m) => { m.userData.op = m.opacity; m.userData.tr = m.transparent; });
    scene.add(g);
    return { g, v, made, mats, yaw: 0, ghost: false, dur: (X.defs[b.id] && X.defs[b.id].dur) || 2.6, phase: b.i * 0.37 };
  });
  const setGhost = (c: (typeof crew)[number], on: boolean) => {
    if (c.ghost === on) return; c.ghost = on;
    c.mats.forEach((m: any) => { m.transparent = on ? true : m.userData.tr; m.opacity = on ? 0.28 : m.userData.op; m.depthWrite = !on; m.needsUpdate = true; });
  };

  // the bonus object of the chapter (built on first show)
  let bonus: any = null;
  const bonusId = (s.plan.chapter.bonus || [])[0];
  const ensureBonus = () => {
    if (bonus || !bonusId) return;
    const g = new T.Group();
    try {
      const d = X.defs[bonusId], made = d ? d.build(K, { opts: {}, shadow: null, shake: null }) : null;
      if (made && made.root) { const box = new T.Box3().setFromObject(made.root), sz = box.getSize(new T.Vector3()), k = 0.8 / Math.max(sz.x, sz.y, sz.z, 0.2); made.root.scale.setScalar(k); made.root.position.y = 0.15 - box.min.y * k; g.add(made.root); g.userData.made = made; }
    } catch { /* falls back to a gold coin */ }
    if (!g.children.length) { const c = new T.Mesh(keep(new T.CylinderGeometry(0.28, 0.28, 0.08, 32)), keep(new T.MeshPhysicalMaterial({ color: 0xe8b65a, metalness: 0.8, roughness: 0.2 }))); c.rotation.x = Math.PI / 2; c.position.y = 0.45; g.add(c); }
    g.position.set(wx(s.bonus.x), 0, wz(s.bonus.y)); scene.add(g); bonus = g;
  };

  // particles
  const NP = 700, pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pv: number[] = new Array(NP * 4).fill(0);
  const pGeo = keep(new T.BufferGeometry());
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
  const points = new T.Points(pGeo, keep(new T.PointsMaterial({ size: 0.16, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
  scene.add(points);
  let pNext = 0;
  for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -50;

  // camera: tilted, fitted to the board, follows the player a little
  const cam = new T.PerspectiveCamera(32, 1, 0.1, 200);
  let dist = 30, shakeAmt = 0, intro = 0, w = 1, h = 1;
  const look = new T.Vector3(0, 0, 0.5);
  const elev = (k: number) => (49 + 30 * (1 - k)) * Math.PI / 180;
  const place = (e: number, D: number, tx: number, tz: number) => { cam.position.set(tx, Math.sin(e) * D, tz + Math.cos(e) * D); cam.lookAt(tx, 0, tz); cam.updateMatrixWorld(); };
  function fit() {
    // layout size: unaffected by transforms on the dialog around the board (getBoundingClientRect would include them)
    w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight);
    R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const corners = [[-cx - 0.6, 0.6, -cz - 0.6], [cx + 0.6, 0.6, -cz - 0.6], [-cx - 0.6, 0, cz + 0.6], [cx + 0.6, 0, cz + 0.6]];
    for (let it = 0; it < 5; it++) {
      place(elev(1), dist, 0, look.z);
      let m = 0;
      corners.forEach((c) => { V3.set(c[0], c[1], c[2]).project(cam); m = Math.max(m, Math.abs(V3.x), Math.abs(V3.y)); });
      dist *= m / 0.95;
    }
  }
  fit();
  const ro = new ResizeObserver(() => fit()); ro.observe(host);
  const self: Scene = {
    kind: '3d',
    resize: fit,
    lost: false,
    shake(a) { shakeAmt = Math.max(shakeAmt, a); },
    eat(i) { const k = tokenIdx.get(i); if (k == null) return; M4.compose(V3.set(0, -50, 0), Q, S3.set(0.001, 0.001, 0.001)); tokens.setMatrixAt(k, M4); tokens.instanceMatrix.needsUpdate = true; },
    burst(x, y, color, n = 26) {
      const c = new T.Color(color);
      for (let k = 0; k < n; k++) {
        const i = pNext; pNext = (pNext + 1) % NP;
        const a = Math.random() * Math.PI * 2, sp = 1.2 + Math.random() * 2.6;
        pPos[i * 3] = wx(x); pPos[i * 3 + 1] = 0.45; pPos[i * 3 + 2] = wz(y);
        pv[i * 4] = Math.cos(a) * sp; pv[i * 4 + 1] = 1.5 + Math.random() * 2.5; pv[i * 4 + 2] = Math.sin(a) * sp; pv[i * 4 + 3] = 0.5 + Math.random() * 0.5;
        pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
      }
    },
    toScreen(x, y) { V3.set(wx(x), 0.5, wz(y)).project(cam); return { x: (V3.x * 0.5 + 0.5) * w, y: (-V3.y * 0.5 + 0.5) * h }; },
    frame(st, dt, t) {
      intro = Math.min(1, intro + dt / 1.5);
      const e = 1 - Math.pow(1 - intro, 3);
      const pp = pos(st.player);
      look.x += ((wx(pp.x) * 0.1) - look.x) * Math.min(1, dt * 3);
      look.z += ((0.5 + wz(pp.y) * 0.07) - look.z) * Math.min(1, dt * 3);
      place(elev(e), dist * (1 + 0.18 * (1 - e)), look.x, look.z);
      if (shakeAmt > 0.002) { cam.position.x += (Math.random() - 0.5) * shakeAmt; cam.position.y += (Math.random() - 0.5) * shakeAmt; shakeAmt *= Math.pow(0.02, dt); }
      // wall edge colour: chapter colour, green while the crew is amber, white flashes when cleared
      const fr = st.frightT > 0 ? Math.min(1, st.frightT / 0.4) : 0;
      stripMat.emissive.copy(accentC).lerp(green, fr);
      if (st.phase === 'clear') { const on = Math.floor(st.phaseT * 5) % 2 === 0; stripMat.emissive.copy(on ? white : accentC); stripMat.emissiveIntensity = on ? 2.2 : 1.25; } else stripMat.emissiveIntensity = 1.25;
      stripMat.color.copy(stripMat.emissive);
      tokMat.emissiveIntensity = 2 + Math.sin(t * 4) * 0.3;
      orbs.forEach((o) => { o.g.visible = st.tokens[o.i] === POWER; const k = 1 + Math.sin(t * 6) * 0.14; o.g.scale.setScalar(k); });
      // Pac
      const dying = st.phase === 'dying', dk = dying ? Math.min(1, st.phaseT / 1.3) : 0;
      pacRoot.position.set(wx(pp.x), rP + 0.02 + (dying ? dk * 0.6 : 0), wz(pp.y));
      const want = PAC_YAW[st.player.dir];
      let dy = want - pac.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      pac.rotation.y += dy * Math.min(1, dt * 14);
      const mouth = dying ? Math.min(1.5, dk * 2.4) : st.player.moving && st.phase === 'play' ? 0.08 + 0.5 * Math.abs(Math.sin(t * 13)) : 0.28;
      topHalf.rotation.z = mouth; botHalf.rotation.z = -mouth;
      pac.scale.setScalar(dying ? Math.max(0.001, 1 - dk) : 1);
      if (dying) pac.rotation.y += dt * 9;
      pacGlow.material.opacity = 0.45 + 0.15 * Math.sin(t * 5);
      pacRoot.visible = !(pp.x < -0.4 || pp.x > W - 0.6);
      // crew
      st.bots.forEach((b, i) => {
        const c = crew[i], bp = pos(b);
        c.g.position.set(wx(bp.x), b.mode === 'house' ? 0 : Math.abs(Math.sin(t * 9 + c.phase)) * 0.05, wz(bp.y));
        const target = DIR_YAW[b.dir];
        let d = target - c.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        c.yaw += d * Math.min(1, dt * 10); c.g.rotation.y = c.yaw;
        const flash = b.mode === 'fright' && st.frightT < 1.6 && Math.floor(st.frightT * 6) % 2 === 0;
        c.v.opts.state = b.mode === 'fright' ? (flash ? 'idle' : 'waiting') : b.mode === 'eyes' || b.mode === 'entering' ? 'done' : st.phase === 'dying' && st.phaseT > 0.2 ? 'idle' : st.phase === 'clear' ? 'failed' : 'running';
        setGhost(c, b.mode === 'eyes' || b.mode === 'entering');
        c.g.scale.setScalar(b.mode === 'fright' ? 0.88 : b.mode === 'eyes' || b.mode === 'entering' ? 0.72 : 1);
        c.g.visible = !(bp.x < -0.4 || bp.x > W - 0.6);
        const p = c.v.opts.state === 'running' ? ((t + c.phase * c.dur) % c.dur) / c.dur : 0;
        if (c.made && c.made.update) { try { c.made.update(t, p, c.v); } catch { /* keep the last pose */ } }
      });
      // bonus object
      if (st.bonus.on) { ensureBonus(); }
      if (bonus) { bonus.visible = st.bonus.on; if (st.bonus.on) { bonus.rotation.y = t * 1.6; bonus.position.y = 0.06 + Math.sin(t * 3) * 0.05; const m = bonus.userData.made; if (m && m.update) { try { m.update(t, (t % 2.4) / 2.4, { opts: {}, shadow: null, shake: null }); } catch { /* ignore */ } } } }
      // particles
      for (let i = 0; i < NP; i++) {
        if (pv[i * 4 + 3] <= 0) { if (pPos[i * 3 + 1] > -40) pPos[i * 3 + 1] = -50; continue; }
        pv[i * 4 + 3] -= dt; pv[i * 4 + 1] -= 6 * dt;
        pPos[i * 3] += pv[i * 4] * dt; pPos[i * 3 + 1] = Math.max(0.05, pPos[i * 3 + 1] + pv[i * 4 + 1] * dt); pPos[i * 3 + 2] += pv[i * 4 + 2] * dt;
      }
      pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
      R.render(scene, cam);
    },
    destroy() {
      ro.disconnect();
      scene.traverse((o: any) => { if (o.geometry && own.indexOf(o.geometry) < 0) o.geometry.dispose(); });
      own.forEach((x) => { try { x.dispose(); } catch { /* already gone */ } });
      R.dispose(); try { R.forceContextLoss(); } catch { /* ignore */ }
      cv.remove();
    },
  };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); self.lost = true; });
  return self;
}
