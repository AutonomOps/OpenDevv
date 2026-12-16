/**
 * extras/studio3d/engine.ts
 *
 * The 3D Studio's layer over the X3G engine (assets/3d/explainer-gl.js, window.X3G). One ViewRec wraps one X3G view
 * plus the Studio's "look": background, lighting preset, material preset, wireframe, ground shadow, accent tint,
 * camera (auto sway, orbit, presets, turntable), forced expression, pose offsets, a name tag on robots and a
 * level of detail. Looks are applied to the live three.js objects and can be changed any number of times; original
 * values are kept in material.userData.
 *
 * Every frame stays a pure function of (t, p, look), like the kits themselves, so exports (stills, GIF, WebM, sprite
 * sheets) render exactly what the viewer shows.
 */
import { allMaterials, tintObject, untintObject, accentOf } from '../../../runtime/src/shared/tint3d';
import { simplifyGeometry } from './lod';

type AnyObj = any;

export interface Pose { head: number; tilt: number; armL: number; armR: number; lean: number }
export interface Look {
  bg: string;
  light: string;
  material: string;
  wireframe: boolean;
  shadow: boolean;
  /** Accent colour '#rrggbb', or '' for the asset's own. */
  tint: string;
  /** 'auto' (the kit's own sway), 'orbit' (yaw / pitch below), 'turntable', or a preset id from CAMERAS. */
  camera: string;
  yaw: number;
  pitch: number;
  zoom: number;
  fov: number;
  /** Forced robot expression ('' follows the agent state). */
  face: string;
  pose: Pose;
  nameTag: string;
  /** Level of detail: 0 full, 1 about half the triangles, 2 about a quarter. */
  lod: number;
}

export const ZERO_POSE: Pose = { head: 0, tilt: 0, armL: 0, armR: 0, lean: 0 };
export const DEFAULT_LOOK: Look = { bg: 'canvas', light: 'studio', material: 'original', wireframe: false, shadow: true, tint: '', camera: 'auto', yaw: -0.42, pitch: 0.12, zoom: 1, fov: 24, face: '', pose: { ...ZERO_POSE }, nameTag: '', lod: 0 };

export const LIGHTS: { id: string; label: string; hemi: [number, number, number]; key: [number, number]; rim: [number, number]; env: number }[] = [
  { id: 'studio', label: 'Studio', hemi: [0xfff0dc, 0x1a120c, 0.5], key: [0xfff1e0, 1.7], rim: [0xb6c8ff, 1.4], env: 1 },
  { id: 'soft', label: 'Soft', hemi: [0xffffff, 0x8a8f99, 1.1], key: [0xffffff, 0.9], rim: [0xdfe6ff, 0.6], env: 1.15 },
  { id: 'warm', label: 'Warm', hemi: [0xffe2c0, 0x2a160a, 0.6], key: [0xffc98a, 2], rim: [0xffa86b, 1.2], env: 0.9 },
  { id: 'cool', label: 'Cool', hemi: [0xdfe9ff, 0x0a1226, 0.55], key: [0xe6eeff, 1.6], rim: [0x6fa0ff, 2], env: 0.95 },
  { id: 'dramatic', label: 'Dramatic', hemi: [0xfff0dc, 0x000000, 0.12], key: [0xfff1e0, 2.8], rim: [0x9fb8ff, 2.6], env: 0.35 },
  { id: 'flat', label: 'Flat', hemi: [0xffffff, 0xffffff, 1.6], key: [0xffffff, 0.35], rim: [0xffffff, 0.15], env: 1.3 },
];

export const MATERIALS: { id: string; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'matte', label: 'Matte' },
  { id: 'glossy', label: 'Glossy' },
  { id: 'metal', label: 'Metal' },
  { id: 'clay', label: 'Clay' },
];

export const CAMERAS: { id: string; label: string; yaw: number; pitch: number; fov: number }[] = [
  { id: 'three', label: 'Three-quarter', yaw: -0.62, pitch: 0.2, fov: 24 },
  { id: 'front', label: 'Front', yaw: 0, pitch: 0.06, fov: 24 },
  { id: 'side', label: 'Side', yaw: -Math.PI / 2, pitch: 0.08, fov: 24 },
  { id: 'top', label: 'Top', yaw: -0.3, pitch: 1.22, fov: 24 },
  { id: 'iso', label: 'Isometric', yaw: -Math.PI / 4, pitch: 0.6155, fov: 9 },
];

/** Backgrounds: `css` paints the viewer, `fill` is used by exports (null = transparent). */
export const BACKGROUNDS: { id: string; label: string; css: string; fill: string | null; dark: boolean }[] = [
  { id: 'canvas', label: 'Canvas', css: 'radial-gradient(60% 60% at 50% 42%, var(--e-blue-soft), transparent 75%), var(--e-canvas)', fill: '#F3F5F9', dark: false },
  { id: 'transparent', label: 'Transparent', css: 'repeating-conic-gradient(rgba(127,127,127,.18) 0 25%, transparent 0 50%) 50% / 18px 18px', fill: null, dark: false },
  { id: 'white', label: 'White', css: '#FFFFFF', fill: '#FFFFFF', dark: false },
  { id: 'paper', label: 'Paper', css: '#F6EFE6', fill: '#F6EFE6', dark: false },
  { id: 'ink', label: 'Ink', css: 'radial-gradient(60% 60% at 50% 40%, #1A2440, #070B16 80%)', fill: '#0B1020', dark: true },
  { id: 'blue', label: 'Blue band', css: 'linear-gradient(135deg, #0A2A9E, #2E6BFF)', fill: '#1745E0', dark: true },
  { id: 'grid', label: 'Grid', css: 'linear-gradient(rgba(47,107,255,.10) 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, rgba(47,107,255,.10) 1px, transparent 1px) 0 0 / 22px 22px, var(--e-canvas)', fill: '#F3F5F9', dark: false },
];

export const FACES: { id: string; label: string }[] = [
  { id: '', label: 'By state' },
  { id: 'idle', label: 'Calm' },
  { id: 'work', label: 'Focused' },
  { id: 'think', label: 'Thinking' },
  { id: 'happy', label: 'Happy' },
  { id: 'wait', label: 'Waiting' },
  { id: 'fail', label: 'Upset' },
  { id: 'sleep', label: 'Sleepy' },
];

export const x3g = (): AnyObj => (window as AnyObj).X3G;

/** Resolves when three.js and the kit are ready, or rejects when WebGL / three.js is unavailable. */
export function whenReady(): Promise<AnyObj> {
  const X = x3g();
  if (!X) return Promise.reject(new Error('The 3D engine did not load'));
  if (X.K && X.THREE) return Promise.resolve(X);
  if (X.failed) return Promise.reject(new Error(X.failed));
  return new Promise((res, rej) => {
    let done = false;
    X.onReady(() => { done = true; res(X); });
    const t0 = Date.now();
    const poll = () => { if (done) return; if (X.failed) return rej(new Error(X.failed)); if (Date.now() - t0 > 30000) return rej(new Error('three.js did not load in 30 s')); setTimeout(poll, 250); };
    poll();
  });
}

/** True when this browser can create a WebGL context (the Studio shows 2D fallbacks otherwise). */
export function webglOk(): boolean {
  if (/[?&]nowebgl=1/.test(location.search)) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export interface ViewRec {
  id: string;
  v: AnyObj;
  look: Look;
  applied: Record<string, string>;
  nodes: { head?: AnyObj; armL?: AnyObj; armR?: AnyObj; torso?: AnyObj; badge?: AnyObj };
  tag?: AnyObj;
  tagTex?: AnyObj;
  lods: Map<AnyObj, AnyObj[]>;
  /** Composer: the second asset placed next to the first. */
  partner?: ViewRec;
}

/** Builds a view of `id` in agent `state` with `look` applied. Throws when the object cannot be built. */
export function createView(id: string, look: Look, state = 'idle'): ViewRec {
  const X = x3g();
  const v = X.view(id, { state, yaw: 0, zoom: 1 });
  const rec: ViewRec = { id, v, look, applied: {}, nodes: {}, lods: new Map() };
  const find = (n: string) => v.pivot.getObjectByName(n);
  rec.nodes = { head: find('head'), armL: find('arm-l'), armR: find('arm-r'), torso: find('torso'), badge: find('badge') };
  v.opts.after = (vv: AnyObj, t: number) => posePass(rec, t);
  applyLook(rec, look);
  return rec;
}

/** Pose sliders: offsets added after the object posed itself for this frame (nothing accumulates). */
function posePass(rec: ViewRec, t: number): void {
  const P = rec.look.pose || ZERO_POSE;
  const n = rec.nodes;
  if (n.head) { n.head.rotation.y += P.head; n.head.rotation.x += P.tilt; }
  if (n.armL) n.armL.rotation.x -= P.armL;
  if (n.armR) n.armR.rotation.x -= P.armR;
  if (n.torso) n.torso.rotation.x += P.lean;
  if (rec.partner) {
    const b = rec.partner;
    if (b.v.made.update) b.v.made.update(t, rec.v.__p || 0, b.v);
    posePass(b, t);
  }
}

const sigOf = (x: unknown) => JSON.stringify(x);

/** Applies the parts of `look` that changed since the last call. */
export function applyLook(rec: ViewRec, look: Look): void {
  rec.look = look;
  const X = x3g();
  const T = X.THREE;
  const v = rec.v;
  const a = rec.applied;
  const matSig = sigOf([look.material, look.tint]);
  if (a.mat !== matSig) {
    a.mat = matSig;
    untintObject(v.pivot);
    applyMaterial(v.pivot, look.material);
    if (look.tint && look.material !== 'clay') tintObject(v.pivot, T, look.tint, accentOf(rec.id) || look.tint);
  }
  if (a.wire !== String(look.wireframe)) {
    a.wire = String(look.wireframe);
    v.pivot.traverse((o: AnyObj) => { if (o.isMesh && !o.isSprite) [].concat(o.material || []).forEach((m: AnyObj) => { if ('wireframe' in m) m.wireframe = !!look.wireframe; }); });
  }
  if (v.shadow) v.shadow.visible = !!look.shadow && !rec.partner;
  if (a.light !== look.light) {
    a.light = look.light;
    const L = LIGHTS.find((l) => l.id === look.light) || LIGHTS[0];
    v.hemi.color.setHex(L.hemi[0]); v.hemi.groundColor.setHex(L.hemi[1]); v.hemi.intensity = L.hemi[2];
    v.key.color.setHex(L.key[0]); v.key.intensity = L.key[1];
    v.rim.color.setHex(L.rim[0]); v.rim.intensity = L.rim[1];
    v.scene.environmentIntensity = (v.d.env == null ? 1 : v.d.env) * L.env;
  }
  v.opts.face = look.face || undefined;
  if (a.tag !== look.nameTag) { a.tag = look.nameTag; setNameTag(rec, look.nameTag); }
  if (a.lod !== String(look.lod)) { a.lod = String(look.lod); setLod(rec, look.lod); }
  if (rec.partner) applyLook(rec.partner, { ...look, nameTag: '', pose: ZERO_POSE });
}

/** Material presets on every standard / physical material; originals restored first. */
function applyMaterial(root: AnyObj, id: string): void {
  for (const m of allMaterials(root)) {
    if (!m.isMeshStandardMaterial) continue;
    const ud = m.userData;
    if (!ud.__mat0) ud.__mat0 = { r: m.roughness, mt: m.metalness, cc: m.clearcoat || 0, ccr: m.clearcoatRoughness || 0, c: m.color.getHex() };
    const o = ud.__mat0;
    m.roughness = o.r; m.metalness = o.mt; m.color.setHex(o.c);
    if ('clearcoat' in m) { m.clearcoat = o.cc; m.clearcoatRoughness = o.ccr; }
    if (id === 'matte') { m.roughness = 0.86; m.metalness = 0; if ('clearcoat' in m) m.clearcoat = 0; }
    else if (id === 'glossy') { m.roughness = 0.12; m.metalness = 0; if ('clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.03; } }
    else if (id === 'metal') { m.metalness = 1; m.roughness = 0.24; if ('clearcoat' in m) m.clearcoat = 0.3; }
    else if (id === 'clay') { m.color.setHex(0xd9d2c7); m.roughness = 0.92; m.metalness = 0; if ('clearcoat' in m) m.clearcoat = 0; }
    m.needsUpdate = true;
  }
}

/** A name tag printed on a robot's chest badge (robots only; other assets have no badge). */
function setNameTag(rec: ViewRec, text: string): void {
  const X = x3g();
  const K = X.K;
  const badge = rec.nodes.badge;
  if (!badge) return;
  const draw = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.clearRect(0, 0, w, h);
    const s = text.trim().slice(0, 18);
    if (!s) return;
    let size = 150;
    g.font = `700 ${size}px Geist, "Helvetica Neue", Arial, sans-serif`;
    while (size > 40 && g.measureText(s).width > w * 0.8) { size -= 6; g.font = `700 ${size}px Geist, "Helvetica Neue", Arial, sans-serif`; }
    g.fillStyle = '#FFFFFF'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s, w / 2, h / 2 + size * 0.04);
  };
  if (!rec.tag) {
    if (!text.trim()) return;
    rec.tagTex = K.canvasTex(512, 256, draw);
    rec.tag = K.decal(rec.tagTex, 0.1, 0.056, 'name-tag');
    // left of the chest light, which sits on the badge's right side
    rec.tag.position.set(badge.position.x - 0.014, badge.position.y, badge.position.z + 0.0172);
    rec.tag.renderOrder = 3;
    badge.parent.add(rec.tag);
  } else rec.tagTex.redraw(draw);
  rec.tag.visible = !!text.trim();
}

/** Swaps every mesh's geometry for a simplified one (vertex clustering, lod.ts); level 0 restores the originals. */
function setLod(rec: ViewRec, level: number): void {
  const X = x3g();
  rec.v.pivot.traverse((o: AnyObj) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
    let set = rec.lods.get(o);
    if (!set) { set = [o.geometry]; rec.lods.set(o, set); }
    if (level > 0 && !set[level]) set[level] = simplifyGeometry(X.THREE, set[0], level === 1 ? 0.5 : 0.25);
    o.geometry = set[level] || set[0];
  });
}

/** Camera for this frame: undefined fields let the kit decide (its own yaw, sway and framing). */
export function cameraFor(rec: ViewRec, t: number): { yaw?: number; tilt?: number; fov?: number } {
  const L = rec.look;
  const d = rec.v.d;
  if (L.camera === 'auto') return {};
  if (L.camera === 'turntable') return { yaw: (d.yaw == null ? -0.32 : d.yaw) + t * 0.9, tilt: L.pitch, fov: L.fov };
  return { yaw: L.yaw, tilt: L.pitch, fov: L.fov };
}

/** Draws one frame. `exact` renders at w × h pixels (exports); otherwise at the canvas's size on screen. */
export function drawFrame(rec: ViewRec, canvas: HTMLCanvasElement, w: number, h: number, t: number, p: number, o: { exact?: boolean; noFeather?: boolean; state?: string } = {}): void {
  const X = x3g();
  const v = rec.v;
  const cam = cameraFor(rec, t);
  v.opts.lockYaw = cam.yaw;
  v.opts.tilt = cam.tilt;
  v.opts.fov = cam.fov;
  v.opts.zoom = rec.look.zoom || 1;
  v.opts.noFeather = !!o.noFeather;
  v.__p = p;
  if (o.state) { v.opts.state = o.state; if (rec.partner) rec.partner.v.opts.state = o.state; }
  if (o.exact) X.renderSize(v, canvas, w, h, t, p);
  else X.render(v, canvas, t, p);
}

/** Frees the view's geometries, materials and textures (and the partner's). */
export function disposeView(rec: ViewRec | null | undefined): void {
  if (!rec) return;
  rec.lods.forEach((set, mesh) => { mesh.geometry = set[0]; set.slice(1).forEach((g) => g && g.dispose()); });
  rec.lods.clear();
  try { rec.v.dispose(); } catch { /* already gone */ }
  if (rec.partner) disposeView(rec.partner);
}

/**
 * Composer: builds `a` and places `b` next to it in the same scene, under the same lights and camera. Both sit in
 * one turning group, so orbiting and presets move the pair together.
 */
export function createComposite(a: string, b: string, look: Look, o: { gap: number; scale: number; yaw: number; state: string }): ViewRec {
  const X = x3g();
  const K = X.K;
  const A = createView(a, look, o.state);
  const B = createView(b, { ...look, nameTag: '', pose: ZERO_POSE }, o.state);
  A.partner = B;
  const slotA = K.grp('slot-a');
  const slotB = K.grp('slot-b');
  while (A.v.pivot.children.length) slotA.add(A.v.pivot.children[0]);
  slotB.add(B.v.pivot);
  A.v.pivot.add(slotA, slotB);
  const rA = A.v.fit[0];
  const rB = B.v.fit[0] * o.scale;
  // Centres `sep` apart: A on the left, B on the right; the camera frames both.
  const sep = (rA + rB) * 0.85 * o.gap;
  slotA.position.x = -sep / 2;
  slotB.position.x = sep / 2;
  slotB.scale.setScalar(o.scale);
  B.v.pivot.rotation.y = o.yaw;
  B.v.opts.lockYaw = o.yaw;
  [A, B].forEach((r) => { if (r.v.shadow) r.v.shadow.visible = false; });
  if (look.shadow) { slotA.add(K.contact(0.9, 0.42)); slotB.add(K.contact(0.9, 0.42)); }
  A.v.fit = [Math.max(rA, rB) + sep / 2, (A.v.fit[1] + B.v.fit[1] * o.scale) / 2, A.v.fit[2]];
  return A;
}

/** Brings the object into its rest pose (t = 0, p = 0), for measuring and exporting. */
export function restPose(rec: ViewRec, t = 0, p = 0): void {
  const v = rec.v;
  if (v.made.update) v.made.update(t, p, v);
  posePass(rec, t);
  v.pivot.updateMatrixWorld(true);
}
