/* ====================================================================================================
 * burp/games/_lib/gloss3d.js — glossy 3D game pieces as cached images (BURP.gloss3d).
 *
 * Follows docs/3d/how_to_produce_awesome_best_animated_3d_glossy_objects_icons.md §3: every piece sits in a procedural
 * photo studio (a dark warm room, an overhead softbox, a hard rim strip behind and above, a warm strip left, a cool strip
 * right, a low front catch-light, a dim floor bounce) turned into an environment map once (PMREMGenerator.fromScene),
 * plus a warm hemisphere, a warm key from upper-left-front and a cool rim from back-right; lacquered plastic
 * (MeshPhysicalMaterial, roughness 0.15–0.3, clearcoat 1); ACES filmic tone mapping at exposure 1.1, sRGB output.
 * One shared offscreen WebGL renderer draws each piece once; the picture is copied into its own 2D canvas and cached,
 * so a game draws hundreds of pieces a frame with drawImage (canvas games) or as a background image (DOM games).
 *
 *   BURP.gloss3d.get(kind, o) → canvas | null     null until three.js is ready and the piece is drawn; it starts the work
 *   BURP.gloss3d.url(kind, o) → data URL | null   the same as a PNG data URL (DOM backgrounds), cached
 *   BURP.gloss3d.ready(fn)                        fn() once three.js has loaded (pieces then draw synchronously)
 *   kinds: 'tile' { c, label, size }        a bevelled lacquer slab seen from above, label embossed on its face
 *          'orb'  { c, size, glow }         a lacquered sphere (food, gems, marbles); glow adds an emissive core
 *          'pawn' { c, size }               a board-game pawn: base, waist, head
 *          'die'  { c, pips, size }         a rounded die showing `pips` on top (1–6)
 * Everything fails soft: no WebGL or no three.js → get() keeps returning null and games keep their 2D drawing.
 * ===================================================================================================== */
(function () {
var B = window.BURP = window.BURP || {}; if (B.gloss3d) return;
var ME = document.currentScript && document.currentScript.src;
var T = null, R = null, scene = null, cam = null, ocam = null, env = null, holder = null, KEY = null, HEMI = null, cache = {}, urls = {}, waits = [], failed = false, started = false;
function start() {
  if (started) return; started = true;
  // gl.js (the three.js loader) is loaded by the pages that list it; the app loads games one by one, so when it is not on
  // the page yet this file brings it in itself (published pages: through BURP.res), then waits up to 8 s for it
  if (!B.gl) { var src = (B.res && B.res('burp/games/_lib/gl.js')) || (ME ? ME.replace(/gloss3d\.js(\?.*)?$/, 'gl.js') : 'burp/games/_lib/gl.js'), s = document.createElement('script'); s.src = src; document.head.appendChild(s); }
  var tries = 0; (function wait() { if (B.gl) go(); else if (tries++ < 160) setTimeout(wait, 50); else failed = true; })();
}
function go() {
  if (!B.gl.ok()) { failed = true; return; }
  B.gl.three().then(function (T3) {
    try { init(T3); } catch (e) { failed = true; console.error('gloss3d', e); return; }
    var l = waits; waits = []; l.forEach(function (f) { try { f(); } catch (e) {} });
    try { window.dispatchEvent(new CustomEvent('burp-gloss3d')); } catch (e) {}
  }, function () { failed = true; });
}
// the premium kinds ('ball', 'slab': burp/games/_lib/premium.js) get their own rig, set per render in rig(): a product
// studio without a front light, a stronger key, neutral tone mapping (ACES pulls saturated candy colours toward salmon
// and khaki). The other kinds keep the original studio exactly (Slide 8 and Snakes & Ladders use them).
var RIM = null, envP = null;
function init(T3) {
  T = T3;
  R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  R.setPixelRatio(1); R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1; R.setClearColor(0x000000, 0);
  scene = new T.Scene();
  // the photo studio (§3.1)
  var pm = new T.PMREMGenerator(R), st = new T.Scene();
  st.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: new T.Color('#2A221E'), side: T.BackSide })));
  function strip(w, h, x, y, z, c, k, into) { var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); (into || st).add(m); }
  strip(10, 7, 0, 9, 1, '#FFFFFF', 3.2);      // overhead softbox
  strip(14, 1.1, 0, 5, -8, '#FFFFFF', 5.5);   // hard rim strip behind and above
  strip(1.6, 9, -9, 2, 1, '#FFD9B0', 2.2);    // warm strip, left
  strip(1.6, 9, 9, 2, 1, '#B8D4FF', 2.2);     // cool strip, right
  strip(3, 1.2, 0, 0.6, 9, '#FFFFFF', 2.6);   // low front catch-light
  strip(16, 16, 0, -8, 0, '#6A5A50', 0.5);    // dim floor bounce
  env = pm.fromScene(st, 0.02).texture; scene.environment = env;
  // the product studio: a flat face seen straight on reflects what is behind the camera, so the front stays dark (no
  // milky wash on the face); a broad overhead softbox lights the top bevel and the ball's sheen; warm and cool strips
  // catch the side bevels; a dim floor shades the bottom edge
  var sp = new T.Scene();
  sp.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({ color: new T.Color('#1C1A20'), side: T.BackSide })));
  strip(12, 8, 0, 9, 2, '#FFFFFF', 3.0, sp); strip(14, 1.1, 0, 5, -8, '#FFFFFF', 4.5, sp);
  strip(1.6, 9, -9, 2, 1, '#FFD9B0', 2.0, sp); strip(1.6, 9, 9, 2, 1, '#B8D4FF', 2.0, sp); strip(16, 16, 0, -8, 0, '#6A5A50', 0.35, sp);
  envP = pm.fromScene(sp, 0.02).texture; pm.dispose();
  [st, sp].forEach(function (x) { x.traverse(function (o) { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); });
  HEMI = new T.HemisphereLight('#FFF1E0', '#3A2E2A', 0.7); scene.add(HEMI);
  var key = KEY = new T.DirectionalLight('#FFF0DC', 2.0); key.position.set(-3, 5, 4); scene.add(key);
  var rim = RIM = new T.DirectionalLight('#BFD8FF', 1.4); rim.position.set(4, 3, -4); scene.add(rim);
  cam = new T.PerspectiveCamera(26, 1, 0.1, 50);
  // the premium kinds ('ball', 'slab') fill the picture exactly, so they are seen through an orthographic lens
  ocam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  holder = new T.Group(); scene.add(holder);
}
function rr(w, h, r) { var s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
function lacquer(c, o) { o = o || {}; return new T.MeshPhysicalMaterial({ color: new T.Color(c), roughness: o.r == null ? 0.22 : o.r, metalness: 0, clearcoat: o.cc == null ? 1 : o.cc, clearcoatRoughness: o.ccr == null ? 0.06 : o.ccr, envMapIntensity: o.env == null ? 1 : o.env, sheen: o.sheen || 0, emissive: new T.Color(o.e || '#000000'), emissiveIntensity: o.ei || 0, iridescence: o.iri || 0, iridescenceIOR: 1.5, map: o.map || null }); }
// the engraving ink: the tile's own hue, much deeper (lightness − 0.46, never below 0.16, so green stays green, not black)
function inkOf(c) { var col = new T.Color(c), h = {}, S = T.SRGBColorSpace; col.getHSL(h, S); col.setHSL(h.h, Math.min(1, h.s + 0.05), Math.max(0.16, h.l - 0.46), S); return '#' + col.getHexString(S); }
function shade(c, k) { var col = new T.Color(c); col.offsetHSL(0, 0, k); return '#' + col.getHexString(); }
function labelTex(text, ink) {
  var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "900 168px 'Outfit', 'Orbitron', system-ui, sans-serif";
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(text, 128, 136);      // the lit lower lip of the engraving
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(text, 128, 125);            // the shadowed upper wall
  g.fillStyle = ink || '#FFFFFF'; g.fillText(text, 128, 130);
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
function contact(size, op) { var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,' + op + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); var t = new T.CanvasTexture(c); var m = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; }
function build(kind, o) {
  var g = new T.Group(), c = o.c || '#2E6BFF';
  if (kind === 'tile') {
    var body = new T.ExtrudeGeometry(rr(1.8, 1.8, 0.36), { depth: 0.34, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 6, curveSegments: 10 }); body.rotateX(-Math.PI / 2);
    g.add(new T.Mesh(body, lacquer(c, { r: 0.38, cc: 0.45, ccr: 0.35, env: 0.25 })));
    if (o.label != null) { var face = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), new T.MeshPhysicalMaterial({ map: labelTex(String(o.label), o.ink || inkOf(c)), transparent: true, roughness: 0.45, clearcoat: 0, envMapIntensity: 0.25 })); face.rotation.x = -Math.PI / 2; face.position.y = 0.481; g.add(face); }
    cam.position.set(0, 4.7, 2.3); cam.lookAt(0, 0.1, 0.12);
  } else if (kind === 'orb') {
    var orb = new T.Mesh(new T.SphereGeometry(1, 48, 32), lacquer(c, { r: 0.16, e: o.glow ? c : '#000000', ei: o.glow ? 0.35 : 0, iri: o.iri || 0 })); orb.position.y = 1; g.add(orb);
    var sh = contact(2.4, 0.4); sh.position.y = 0.01; g.add(sh);
    cam.position.set(0, 3.6, 4.6); cam.lookAt(0, 0.95, 0);
  } else if (kind === 'pawn') {
    var mat = lacquer(c, { r: 0.18 }), dark = lacquer(shade(c, -0.12), { r: 0.25 });
    var base = new T.Mesh(new T.CylinderGeometry(0.62, 0.72, 0.28, 40), dark); base.position.y = 0.14; g.add(base);
    var prof = []; for (var i = 0; i <= 12; i++) { var t = i / 12; prof.push(new T.Vector2(0.5 - 0.28 * Math.sin(t * Math.PI * 0.9), 0.28 + t * 0.95)); }
    var waist = new T.Mesh(new T.LatheGeometry(prof, 40), mat); g.add(waist);
    var collar = new T.Mesh(new T.TorusGeometry(0.3, 0.07, 14, 40), dark); collar.rotation.x = Math.PI / 2; collar.position.y = 1.24; g.add(collar);
    var head = new T.Mesh(new T.SphereGeometry(0.42, 40, 28), mat); head.position.y = 1.62; g.add(head);
    var sh2 = contact(2.0, 0.45); sh2.position.y = 0.01; g.add(sh2);
    cam.position.set(0, 3.4, 5.2); cam.lookAt(0, 0.95, 0);
  } else if (kind === 'ball') {
    // a lacquered sphere that fills the picture (the premium K.ballFill): seen a little from above, so the overhead
    // softbox lands on its upper half and the key light gives the glint at the upper left
    g.add(new T.Mesh(new T.SphereGeometry(1, 48, 32), lacquer(c, { r: 0.2 })));
    ocam.position.set(0, 3.2, 9.5); ocam.lookAt(0, 0, 0);
  } else if (kind === 'slab') {
    // a bevelled lacquer slab straight from above, filling the picture (the premium K.slabFill, drawn as a 9-slice):
    // shape 1.6 wide + 0.2 bevel on each side = exactly the frame; outer corner radius 0.24 + 0.2 = 22% of the picture,
    // the corner slice premium.js cuts. The wide rounded bevel catches the overhead softbox (a bright top edge) and the
    // floor (a deeper bottom edge)
    var sg = new T.ExtrudeGeometry(rr(1.6, 1.6, 0.24), { depth: 0.4, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 8, curveSegments: 12 }); sg.translate(0, 0, -0.4);
    g.add(new T.Mesh(sg, lacquer(c, { r: 0.22, cc: 1, ccr: 0.05, env: 1 })));
    ocam.position.set(0, 0, 10); ocam.lookAt(0, 0, 0);
  } else if (kind === 'die') {
    var dg = new T.ExtrudeGeometry(rr(1.5, 1.5, 0.34), { depth: 1.2, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 6, curveSegments: 10 }); dg.rotateX(-Math.PI / 2); dg.translate(0, 0.16, 0);
    g.add(new T.Mesh(dg, lacquer(c || '#FFFFFF', { r: 0.25 })));
    var P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[o.pips || 1] || [[0, 0]];
    var pm2 = lacquer(o.pip || '#15132E', { r: 0.3 });
    P.forEach(function (p) { var pip = new T.Mesh(new T.SphereGeometry(0.15, 20, 12), pm2); pip.scale.y = 0.35; pip.position.set(p[0] * 0.42, 1.52, p[1] * 0.42); g.add(pip); });
    var sh3 = contact(2.6, 0.4); sh3.position.y = 0.01; g.add(sh3);
    cam.position.set(0, 5.6, 3.4); cam.lookAt(0, 0.7, 0.1);
  }
  return g;
}
function render(kind, o, key) {
  var size = Math.max(32, Math.min(512, o.size || 160));
  R.setSize(size, size, false); cam.aspect = 1; cam.updateProjectionMatrix();
  rig(kind);
  var g = build(kind, o); holder.add(g);
  R.render(scene, kind === 'ball' || kind === 'slab' ? ocam : cam);
  var out = document.createElement('canvas'); out.width = out.height = size; out.getContext('2d').drawImage(R.domElement, 0, 0);
  if (kind === 'slab') finish(out, size);
  holder.remove(g); g.traverse(function (x) { if (x.isMesh) { x.geometry.dispose(); var m = x.material; if (m.map) m.map.dispose(); m.dispose(); } });
  if (key) cache[key] = out; return out;
}
// the lights for one render: the product rig for 'ball' / 'slab', the original studio (unchanged) for everything else
function rig(kind) {
  if (kind === 'ball' || kind === 'slab') {
    // key from the upper left, in front: about 0.9 of the albedo on a face that looks at the camera, so the colour
    // reads at its true value; neutral tone mapping keeps hue and saturation up to the highlights
    // neutral tone mapping at 0.9: its toe deepens the weak channels (cool colours stay saturated) and at this exposure
    // the peak compression above 0.76 is too small to pale the oranges; the key is white, so it does not tint blues
    R.toneMapping = T.NeutralToneMapping != null ? T.NeutralToneMapping : T.ACESFilmicToneMapping; R.toneMappingExposure = 0.9;
    KEY.color.set('#FFFFFF'); HEMI.color.set('#FFFFFF'); HEMI.groundColor.set('#2A2A30');
    scene.environment = envP || env; KEY.position.set(-3.5, 5, 8); KEY.intensity = 3.5; HEMI.intensity = kind === 'slab' ? 0.3 : 0.5; RIM.intensity = kind === 'ball' ? 1.2 : 0;
  } else {
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1; scene.environment = env;
    KEY.color.set('#FFF0DC'); HEMI.color.set('#FFF1E0'); HEMI.groundColor.set('#3A2E2A');
    KEY.position.set(-3, 5, 4); KEY.intensity = kind === 'tile' ? 1.0 : 2.0; HEMI.intensity = kind === 'tile' ? 0.45 : 0.7; RIM.intensity = 1.4;
  }
}
// the lacquer finish painted over the lit 3D slab (a flat face seen straight on is evenly lit, so the light that makes
// lacquer read is added here, the way a retoucher finishes a product shot): light falling from the top across the face,
// the reflection of the overhead softbox as a band over the upper face with a crisp lower edge, and the glint of the key
// light near the upper-left corner. Proportions follow the 9-slice (corners 22%), so tiles and bricks keep them.
function finish(out, size) {
  var g = out.getContext('2d'); g.globalCompositeOperation = 'source-atop';
  var lg = g.createLinearGradient(0, 0, 0, size); lg.addColorStop(0, 'rgba(255,255,255,0.2)'); lg.addColorStop(0.5, 'rgba(255,255,255,0)'); lg.addColorStop(0.6, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = lg; g.fillRect(0, 0, size, size);
  var x0 = size * 0.12, y0 = size * 0.11, w = size * 0.76, h = size * 0.29, bg = g.createLinearGradient(0, y0, 0, y0 + h);
  bg.addColorStop(0, 'rgba(255,255,255,0.46)'); bg.addColorStop(0.7, 'rgba(255,255,255,0.14)'); bg.addColorStop(1, 'rgba(255,255,255,0.07)');
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(x0, y0, w, h, size * 0.09); else g.rect(x0, y0, w, h); g.fill();
  var gx = size * 0.2, gy = size * 0.155, gr = g.createRadialGradient(gx, gy, 0, gx, gy, size * 0.05); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(gx - size * 0.05, gy - size * 0.05, size * 0.1, size * 0.1);
  g.globalCompositeOperation = 'source-over';
}
function keyOf(kind, o) { return kind + '|' + (o.c || '') + '|' + (o.label == null ? '' : o.label) + '|' + (o.size || 160) + '|' + (o.glow ? 1 : 0) + '|' + (o.pips || '') + '|' + (o.ink || '') + '|' + (o.iri || ''); }
function get(kind, o) {
  o = o || {}; var key = o.nocache ? null : keyOf(kind, o); if (key && cache[key]) return cache[key];
  if (failed) return null; if (!T) { start(); return null; }
  try { return render(kind, o, key); } catch (e) { console.error('gloss3d render', e); failed = true; return null; }
}
function url(kind, o) { o = o || {}; var key = keyOf(kind, o); if (urls[key]) return urls[key]; var c = get(kind, o); if (!c) return null; try { urls[key] = c.toDataURL('image/png'); } catch (e) { return null; } return urls[key]; }
function ready(fn) { if (T) { fn(); return; } if (failed) return; waits.push(fn); start(); }
B.gloss3d = { get: get, url: url, ready: ready, failed: function () { return failed; } };
})();
