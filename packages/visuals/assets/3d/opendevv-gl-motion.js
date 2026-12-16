/* opendevv-gl-motion.js: choreography for OpenDevv's 200 glossy assets (100 robots, 100 utility objects).
 *
 * Every asset already has a signature animation of its own (a robot's job with its prop, an object's mechanism).
 * A motion script layers a short, hand-written performance around it so no two assets move alike: an anticipation,
 * the signature beat, and a follow-through with its own reaction. Scripts are plain strings of beats, parsed once:
 *
 *   verb:a-b[*amp]   a body, arm or face move over the window [a, b] of emotion progress p (amp scales; -1 reverses)
 *   fx@a             a one-shot reaction at p = a: confetti, sparks, ring, ok, pulse, star, dust, flash, halo
 *   act:a-b          where the robot's signature animation plays inside the emotion (default 0-1)
 *
 * Pure function of (t, p) like the rest of X3G (explainer-gl.js): nothing carries over between frames, so a video can
 * seek to any frame. Nothing moves at p = 0, which keeps every hero rest pose and every replay seamless.
 * Loaded before opendevv-gl-robots.js and opendevv-gl-utility.js; exposes window.OPENDEVV_MOTION. */
(function () {
  if (window.OPENDEVV_MOTION) return;
  const PI = Math.PI;
  const FACE = { smile: 'happy', ponder: 'think', alarm: 'fail', sleepy: 'sleep', focus: 'work', await: 'wait' };
  const ONE_SHOT = new Set(['confetti', 'sparks', 'ring', 'ok', 'pulse', 'star', 'dust', 'flash', 'halo']);
  // verbs that move the whole asset; an object whose script has one skips its builder's stock hop (no double bounce)
  const BODY = new Set(['hop', 'hop2', 'bounce3', 'spin', 'spiral', 'flip', 'flipx', 'flipz', 'tumble', 'slam', 'stomp', 'orbit', 'float', 'rise']);

  /* ───────────── parsing ───────────── */
  const cache = new Map();
  function parse(src) {
    const out = { beats: [], act: [0, 1], body: false };
    String(src || '').trim().split(/\s+/).filter(Boolean).forEach((tok) => {
      let m = tok.match(/^([a-z0-9]+)@([\d.]+)$/);
      if (m && ONE_SHOT.has(m[1])) { out.beats.push({ kind: 'fx', name: m[1], a: +m[2] }); return; }
      m = tok.match(/^([a-z0-9]+):([\d.]+)-([\d.]+)(?:\*(-?[\d.]+))?$/);
      if (!m) { console.warn('[opendevv-motion] ignored beat', tok); return; }
      const b = { name: m[1], a: +m[2], b: Math.max(+m[3], +m[2] + 0.01), amp: m[4] != null ? +m[4] : 1 };
      if (b.name === 'act') { out.act = [b.a, b.b]; return; }
      b.kind = FACE[b.name] ? 'face' : 'verb';
      if (BODY.has(b.name)) out.body = true;
      out.beats.push(b);
    });
    out.beats.sort((x, y) => x.a - y.a);
    return out;
  }
  const get = (src) => { let s = cache.get(src); if (!s) { s = parse(src); cache.set(src, s); } return s; };

  /* ───────────── helpers ───────────── */
  const lerp = (a, b, k) => a + (b - a) * k;
  const sm = (x) => x * x * (3 - 2 * x);
  // rise over the first quarter, hold, fall over the last quarter: holds read as poses, not wobbles
  const env = (k) => (k < 0.25 ? sm(k / 0.25) : k > 0.75 ? sm((1 - k) / 0.25) : 1);
  const arm = (a, x, z, e) => { a.rotation.x = lerp(a.rotation.x, x, e); a.rotation.z = lerp(a.rotation.z, z, e); };
  // squash and stretch that keeps volume and multiplies (so it stacks with the asset's own scale changes)
  const squash = (o, s) => { const q = 1 / Math.sqrt(Math.max(0.2, s)); o.scale.x *= q; o.scale.y *= s; o.scale.z *= q; };
  // flips turn around the asset's centre (cy above its base) instead of its feet
  const flipAround = (o, axis, th, cy) => {
    if (axis === 'x') { o.rotation.x += th; o.position.y += cy * (1 - Math.cos(th)); o.position.z -= cy * Math.sin(th); }
    else { o.rotation.z += th; o.position.x += cy * Math.sin(th); o.position.y += cy * (1 - Math.cos(th)); }
  };
  const shadowFor = (v, h) => { if (v && v.shadow) v.shadow.scale.setScalar(Math.max(0.4, 1 - h * 1.9)); };
  const landShake = (v, s, amt) => { if (v && s > 0 && s < 1) v.shake = [Math.sin(s * 40) * amt * (1 - s), Math.cos(s * 31) * amt * (1 - s)]; };

  /* ───────────── whole-asset verbs (robot root or the object's motion group) ─────────────
   * signature: (o, k local progress 0..1, e envelope 0..1, a amplitude, t seconds, K kit, v view, cy centre height) */
  const G = {
    hop: (o, k, e, a, t, K, v) => { const h = Math.sin(PI * k) * 0.13 * a; o.position.y += h; squash(o, 1 - 0.08 * K.bump(k, 0, 0.16) - 0.08 * K.bump(k, 0.84, 1) + 0.05 * Math.sin(PI * k)); shadowFor(v, h); },
    hop2: (o, k, e, a, t, K, v) => { const kk = (k * 2) % 1; const h = Math.sin(PI * kk) * 0.085 * a; o.position.y += h; squash(o, 1 - 0.07 * K.bump(kk, 0.85, 1) + 0.04 * Math.sin(PI * kk)); shadowFor(v, h); },
    bounce3: (o, k, e, a, t, K, v) => { const h = Math.abs(Math.sin(3 * PI * k)) * 0.07 * (1 - k * 0.55) * a; o.position.y += h; squash(o, 1 + 0.06 * Math.abs(Math.sin(3 * PI * k)) - 0.05 * (h < 0.004 ? 1 : 0)); shadowFor(v, h); },
    spin: (o, k, e, a, t, K) => { o.rotation.y += K.E.io(k) * PI * 2 * a; },
    twirl: (o, k, e, a) => { o.rotation.y += Math.sin(PI * k) * 0.9 * a; },
    spiral: (o, k, e, a, t, K, v) => { o.rotation.y += K.E.io(k) * PI * 2 * a; const h = Math.sin(PI * k) * 0.1; o.position.y += h; shadowFor(v, h); },
    flip: (o, k, e, a, t, K, v, cy) => { const h = Math.sin(PI * k) * 0.17 * a; o.position.y += h; flipAround(o, 'x', -K.E.io(K.seg(k, 0.12, 0.88)) * PI * 2, cy); shadowFor(v, h); },
    flipx: (o, k, e, a, t, K, v, cy) => { const h = Math.sin(PI * k) * 0.09; o.position.y += h; flipAround(o, 'x', K.E.io(k) * PI * 2 * a, cy); shadowFor(v, h); },
    flipz: (o, k, e, a, t, K, v, cy) => { const h = Math.sin(PI * k) * 0.09; o.position.y += h; flipAround(o, 'z', K.E.io(k) * PI * 2 * a, cy); shadowFor(v, h); },
    tumble: (o, k, e, a, t, K, v, cy) => { const h = Math.sin(PI * k) * 0.12; o.position.y += h; flipAround(o, 'x', K.E.io(k) * PI * 2 * a, cy); o.rotation.z += Math.sin(PI * k) * 0.6; shadowFor(v, h); },
    rise: (o, k, e, a, t, K, v) => { const h = 0.085 * e * a + Math.sin(t * 5) * 0.006 * e; o.position.y += h; shadowFor(v, h); },
    float: (o, k, e, a, t, K, v) => { const h = 0.07 * e * a + Math.sin(t * 4) * 0.008 * e; o.position.y += h; o.rotation.z += Math.sin(t * 2.2) * 0.04 * e; shadowFor(v, h); },
    slide: (o, k, e, a) => { o.position.x += Math.sin(2 * PI * k) * 0.1 * e * a; },
    dash: (o, k, e, a) => { o.position.z += 0.11 * e * a; },
    zoom: (o, k, e, a) => { o.position.z += 0.12 * e * a; o.scale.multiplyScalar(1 + 0.05 * e); },
    orbit: (o, k, e, a) => { const q = 2 * PI * k; o.position.x += Math.sin(q) * 0.08 * e * a; o.position.z += (Math.cos(q) - 1) * 0.05 * e * a; o.rotation.y += Math.sin(q) * 0.42 * e; },
    stomp: (o, k, e, a, t, K, v) => { const up = K.E.out(K.seg(k, 0, 0.42)) * (1 - K.E.in(K.seg(k, 0.42, 0.55))); o.position.y += 0.06 * up * a; squash(o, 1 - 0.11 * K.bump(k, 0.55, 0.72)); landShake(v, K.seg(k, 0.55, 0.8), 0.008); },
    slam: (o, k, e, a, t, K, v) => { const up = K.E.out(K.seg(k, 0, 0.4)) * (1 - K.E.in(K.seg(k, 0.4, 0.55))); const h = 0.15 * up * a; o.position.y += h; o.rotation.z += Math.sin(PI * K.seg(k, 0, 0.5)) * 0.12; squash(o, 1 - 0.15 * K.bump(k, 0.55, 0.72) + 0.04 * up); landShake(v, K.seg(k, 0.55, 0.8), 0.01); shadowFor(v, h); },
    shake: (o, k, e, a) => { o.position.x += Math.sin(k * PI * 14) * 0.016 * e * a; o.rotation.z += Math.sin(k * PI * 14) * 0.05 * e * a; },
    rock: (o, k, e, a, t, K) => { o.rotation.z += K.wob(k, 0, 1, 3) * 0.24 * a; },
    swing: (o, k, e, a) => { o.rotation.z += Math.sin(k * PI * 4) * 0.28 * e * a; },
    sway: (o, k, e, a) => { o.rotation.y += Math.sin(2 * PI * k) * 0.5 * e * a; },
    tilt: (o, k, e, a) => { o.rotation.x += 0.34 * e * a; },
    peek: (o, k, e, a) => { o.rotation.x -= 0.3 * e * a; },
    nod: (o, k, e, a) => { o.rotation.x += Math.sin(4 * PI * k) * 0.16 * e * a; },
    pop: (o, k, e, a, t, K) => { o.scale.multiplyScalar(1 + 0.2 * K.bump(k, 0, 0.4) * a - 0.06 * K.bump(k, 0.4, 0.7)); },
    pulse: (o, k, e, a) => { o.scale.multiplyScalar(1 + 0.07 * Math.sin(6 * PI * k) * e * a); },
    breathe: (o, k, e, a) => { squash(o, 1 + 0.05 * Math.sin(4 * PI * k) * e * a); },
    jelly: (o, k, e, a) => { squash(o, 1 + 0.13 * Math.sin(6 * PI * k) * e * a); },
    twist: (o, k, e, a) => { o.rotation.y += Math.sin(4 * PI * k) * 0.36 * e * a; squash(o, 1 - 0.05 * e); },
    puff: (o, k, e, a) => { o.scale.multiplyScalar(1 + 0.1 * e * a); },
    shiver: (o, k, e, a, t) => { o.position.x += Math.sin(t * 70) * 0.005 * e * a; },
  };

  /* ───────────── robot verbs: torso, head and arms (arm rest: L x -0.25 z -0.18, R x -0.7 z 0.2;
   * x negative swings the hand forward and up, +z moves the left hand inward, -z the right) ───────────── */
  const RV = {
    lean: (r, k, e, a) => { r.torso.rotation.x += 0.22 * e * a; r.head.rotation.x += 0.08 * e * a; },
    recoil: (r, k, e, a) => { r.torso.rotation.x -= 0.2 * e * a; r.head.rotation.x -= 0.15 * e * a; },
    sway: (r, k, e, a) => { r.torso.rotation.z += Math.sin(k * PI * 4) * 0.13 * e * a; },
    wiggle: (r, k, e, a) => { r.torso.rotation.y += Math.sin(k * PI * 8) * 0.2 * e * a; r.root.position.y += Math.abs(Math.sin(k * PI * 8)) * 0.012 * e; },
    nod: (r, k, e, a) => { r.head.rotation.x += Math.sin(k * PI * 4) * 0.22 * e * a; },
    shake: (r, k, e, a) => { r.head.rotation.y += Math.sin(k * PI * 6) * 0.34 * e * a; },
    look: (r, k, e, a) => { r.head.rotation.y += Math.sin(k * PI * 2) * 0.62 * e * a; r.torso.rotation.y += Math.sin(k * PI * 2) * 0.12 * e * a; },
    tilt: (r, k, e, a) => { r.head.rotation.z += 0.32 * e * a; },
    peek: (r, k, e, a) => { r.head.rotation.x -= 0.3 * e * a; },
    crouch: (r, k, e, a) => { r.torso.position.y -= 0.03 * e * a; squash(r.torso, 1 - 0.08 * e * a); },
    bow: (r, k, e, a) => { r.torso.rotation.x += 0.5 * e * a; r.head.rotation.x += 0.18 * e * a; },
    shiver: (r, k, e, a, t) => { r.torso.position.x += Math.sin(t * 70) * 0.005 * e * a; r.head.rotation.z += Math.sin(t * 55) * 0.04 * e * a; },
    wobble: (r, k, e, a, t, K) => { r.torso.rotation.z += K.wob(k, 0, 1, 3) * 0.22 * a; },
    cheer: (r, k, e, a, t) => { const w = Math.sin(t * 16) * 0.18; arm(r.armL, -0.15, -2.5 - w, e); arm(r.armR, -0.15, 2.5 + w, e); },
    flex: (r, k, e) => { const q = Math.sin(k * PI * 6) * 0.25; arm(r.armL, -0.35, -1.6 - q, e); arm(r.armR, -0.35, 1.6 + q, e); },
    point: (r, k, e) => arm(r.armR, -1.55, 0.06, e),
    salute: (r, k, e) => { arm(r.armR, -2.4, -0.55, e); r.head.rotation.x -= 0.06 * e; },
    clap: (r, k, e) => { const c = (Math.sin(k * PI * 10) + 1) / 2 * 0.75; arm(r.armL, -1.25, 0.36 - c, e); arm(r.armR, -1.25, -0.36 + c, e); },
    shrug: (r, k, e) => { arm(r.armL, -0.3, -0.95, e); arm(r.armR, -0.3, 0.95, e); r.torso.position.y += 0.012 * e; r.head.rotation.z += 0.14 * e; },
    conduct: (r, k, e) => { const q = k * PI * 4; arm(r.armR, -1.25 + Math.sin(q) * 0.5, 0.45 + Math.cos(q) * 0.35, e); arm(r.armL, -1.0 + Math.sin(q * 0.5) * 0.3, -0.45, e); },
    reach: (r, k, e) => { arm(r.armL, -1.95, -0.15, e); arm(r.armR, -1.95, 0.15, e); },
    cross: (r, k, e) => { arm(r.armL, -1.3, 0.75, e); arm(r.armR, -1.3, -0.75, e); },
    pump: (r, k, e) => { arm(r.armR, -2.55 + Math.abs(Math.sin(k * PI * 3)) * 0.7, 0.3, e); },
    wavel: (r, k, e) => { arm(r.armL, -0.35, -2.1 - Math.sin(k * PI * 6) * 0.3, e); },
    hug: (r, k, e) => { arm(r.armL, -1.05, 0.45, e); arm(r.armR, -1.05, -0.45, e); },
    thumbs: (r, k, e) => { arm(r.armR, -1.35, 0.3, e); },
    facepalm: (r, k, e) => { arm(r.armL, -2.05, 0.6, e); r.head.rotation.x += 0.15 * e; },
    stretch: (r, k, e) => { arm(r.armL, -0.1, -2.85, e); arm(r.armR, -0.1, 2.85, e); r.torso.position.y += 0.015 * e; },
    // windowed reactions
    glow: (r, k, e) => { r.fx.light.intensity = Math.max(r.fx.light.intensity, 1.5 * e); r.fx.light.position.set(0, r.chestY + 0.15, r.front + 0.25); },
    cubes: (r, k, e, a, t, K) => { r.fx.cubes.forEach((c, i) => { const q = t * 3.2 + i * 2.094; c.visible = e > 0.02; c.position.set(Math.cos(q) * 0.2, r.headTop + 0.07 + Math.sin(q * 2) * 0.03, 0.05 + Math.sin(q) * 0.12); c.scale.setScalar(0.04 * K.E.back(Math.min(1, e * 1.4))); c.rotation.set(q, q * 0.7, 0); }); },
    dots: (r, k, e) => { r.fx.dots.forEach((d, i) => { const kk = Math.min(1, Math.max(0, k * 1.6 - i * 0.25)); d.visible = kk > 0 && e > 0.05; d.position.set(0.13 + i * 0.05, r.headTop + 0.03 + kk * (0.05 + i * 0.05), 0.02); d.scale.setScalar((0.014 + i * 0.007) * e); }); },
  };

  function fxRobot(r, name, p, a, K, dur) {
    const age = (p - a) * dur; if (age < 0) return; const V = K.T.Vector3;
    if (name === 'confetti' && age < 1.4) { r.fx.bits.position.set(0, r.headTop + 0.1, 0); r.fx.bits.at(age); }
    else if (name === 'sparks' && age < 0.8) { r.fx.sparks.position.copy(r.antTip); r.fx.sparks.at(age); }
    else if (name === 'ring' && age < 0.9) { r.fx.ring.position.set(0, 0.004, 0); r.fx.ring.at(age / 0.9); }
    else if (name === 'ok' && age < 0.9) { r.fx.ok.position.set(0, 0.005, 0.03); r.fx.ok.at(age / 0.9); }
    else if (name === 'pulse' && age < 0.8) { r.fx.pulse2.position.copy(r.antTip); r.fx.pulse2.at(age / 0.8); }
    else if (name === 'star' && age < 0.7) r.star(Math.sin(PI * age / 0.7), new V(0.14, r.headTop, 0.12));
    else if (name === 'dust' && age < 1) { r.fx.puff.position.set(0, 0.02, 0.04); r.fx.puff.at(age); }
    else if (name === 'flash' && age < 0.5) { r.fx.light.intensity = Math.max(r.fx.light.intensity, 2.4 * (1 - age / 0.5)); r.fx.light.position.set(0, r.chestY + 0.1, r.front + 0.3); }
    else if (name === 'halo' && age < 1) { r.fx.halo2.position.set(0, r.headTop - 0.02, -0.06); r.fx.halo2.scale.setScalar(0.3 + 0.55 * age); r.fx.halo2.material.opacity = Math.max(r.fx.halo2.material.opacity, 0.6 * (1 - age)); }
  }
  function fxObject(S, name, p, a, dur) {
    const age = (p - a) * dur; if (age < 0) return; const f = S.fx;
    if (name === 'confetti' && age < 1.4) { f.bits.position.set(0, 0.42, 0); f.bits.at(age); }
    else if (name === 'sparks' && age < 0.8) { f.sparks.position.set(0, 0.3, 0.05); f.sparks.at(age); }
    else if (name === 'ring' && age < 0.9) { f.ring.position.set(0, 0.004, 0); f.ring.at(age / 0.9); }
    else if (name === 'ok' && age < 0.9) { f.ok.position.set(0, 0.005, 0); f.ok.at(age / 0.9); }
    else if (name === 'pulse' && age < 0.8) { f.pulse.position.set(0, 0.2, 0.06); f.pulse.at(age / 0.8); }
    else if (name === 'star' && age < 0.7) S.glint(Math.sin(PI * age / 0.7), [0.13, 0.36, 0.12]);
    else if (name === 'dust' && age < 1) { f.puff.position.set(0, 0.02, 0.04); f.puff.at(age); }
    else if ((name === 'flash' || name === 'halo') && age < 0.9) { f.halo.material.opacity = Math.max(f.halo.material.opacity, 0.7 * (1 - age / 0.9)); }
  }

  /* ───────────── public API ───────────── */
  /** Robot: the signature act's local progress for emotion progress p. */
  function actP(src, p) { const [a, b] = get(src).act; return p <= a ? 0 : p >= b ? 1 : (p - a) / (b - a); }
  /** Robot: apply the script on top of the act. Returns a face override ('happy', 'think', …) or null. */
  function robot(r, src, p, t, K, v, dur) {
    r.root.rotation.set(0, 0, 0); r.root.scale.set(1, 1, 1);
    if (p <= 0) return null;
    const M = get(src); let face = null;
    for (const b of M.beats) {
      if (b.kind === 'fx') { fxRobot(r, b.name, p, b.a, K, dur); continue; }
      if (p < b.a || p > b.b) continue;
      const k = (p - b.a) / (b.b - b.a), e = env(k);
      if (b.kind === 'face') { face = FACE[b.name]; continue; }
      if (RV[b.name]) RV[b.name](r, k, e, b.amp, t, K, v);
      else if (G[b.name]) G[b.name](r.root, k, e, b.amp, t, K, v, 0.3);
    }
    return face;
  }
  /** Utility object: move its motion group (reset every frame) and fire its reactions. */
  function object(S, g, src, p, t, K, v, dur) {
    g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1);
    if (p <= 0) return;
    const M = get(src);
    for (const b of M.beats) {
      if (b.kind === 'fx') { fxObject(S, b.name, p, b.a, dur); continue; }
      if (p < b.a || p > b.b) continue;
      const k = (p - b.a) / (b.b - b.a), e = env(k);
      if (b.name === 'glow') { S.fx.halo.material.opacity = Math.max(S.fx.halo.material.opacity, 0.55 * e); continue; }
      if (G[b.name]) G[b.name](g, k, e, b.amp, t, K, v, 0.17);
    }
  }

  /* ───────────── plain-language description, generated from the same script (so it always matches the motion) ───────────── */
  const SAY = { hop: 'hops', hop2: 'hops twice', bounce3: 'bounces three times', spin: 'spins a full turn', twirl: 'twists to look behind', spiral: 'spirals up',
    flip: 'does a backflip', flipx: 'flips end over end', flipz: 'cartwheels', tumble: 'tumbles over', rise: 'lifts off the floor', float: 'floats up', slide: 'shuffles side to side',
    dash: 'steps forward', zoom: 'leans toward you', orbit: 'circles around', stomp: 'stomps', slam: 'lifts and slams down', shake: 'shakes', rock: 'rocks', wobble: 'wobbles',
    swing: 'swings', sway: 'sways', tilt: 'tips forward', peek: 'looks up', nod: 'nods', pop: 'pops bigger', pulse: 'pulses', breathe: 'breathes', jelly: 'jiggles', twist: 'twists',
    puff: 'puffs up', shiver: 'shivers', lean: 'leans in', recoil: 'leans back', wiggle: 'does a little dance', look: 'looks around', crouch: 'crouches', bow: 'takes a bow',
    cheer: 'cheers with both arms', flex: 'flexes', point: 'points ahead', salute: 'salutes', clap: 'claps', shrug: 'shrugs', conduct: 'conducts', reach: 'reaches out',
    cross: 'folds its arms', pump: 'pumps a fist', wavel: 'waves', hug: 'hugs it close', thumbs: 'gives a thumbs-up', facepalm: 'facepalms', stretch: 'stretches', glow: 'glows',
    cubes: 'juggles task cubes', dots: 'thinks it over', smile: 'beams', ponder: 'ponders', alarm: 'looks alarmed', sleepy: 'dozes', focus: 'focuses', await: 'waits',
    confetti: 'throws confetti', sparks: 'throws sparks', ring: 'sends a ring across the floor', ok: 'lands a green check ring', pulse: 'sends out a pulse', star: 'catches a glint',
    dust: 'kicks up dust', flash: 'flashes', halo: 'lights a halo' };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const list = (xs) => (xs.length <= 1 ? xs[0] || '' : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
  const uniq = (xs) => xs.filter((x, i) => xs.indexOf(x) === i);
  function story(src, emotion, isRobot) {
    const M = get(src); const [A, B] = M.act; const say = (b) => SAY[b.name];
    if (!isRobot) { const seq = uniq(M.beats.map(say).filter(Boolean)); return seq.length ? cap(emotion) + '. On top of that it ' + list(seq) + '.' : cap(emotion) + '.'; }
    const pre = [], mid = [], post = [];
    M.beats.forEach((b) => { const w = say(b); if (!w) return; (b.a < A - 0.02 ? pre : b.a >= B - 0.06 ? post : mid).push(w); });
    let s = pre.length ? cap(list(uniq(pre))) + ', then ' + emotion : cap(emotion);
    if (mid.length) s += ' as it ' + list(uniq(mid));
    if (post.length) s += '. To finish it ' + list(uniq(post));
    return s + '.';
  }

  window.OPENDEVV_MOTION = { parse: get, actP, robot, object, story, hasBody: (src) => get(src).body };
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { motion: { name: "Motion choreography", file: "opendevv-gl-motion.js", version: '1.1.0', date: '2026-12-14', count: 200, note: "Version stamp" } });
