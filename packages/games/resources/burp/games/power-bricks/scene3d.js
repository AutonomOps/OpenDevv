/* ====================================================================================================
 * burp/games/power-bricks/scene3d.js — Brick Breaker 3D: the 3D art (three.js through BURP.board3d).
 *
 * __P.scene3d(S3, T, A, ST) builds the arena once and returns { sync(dt, now), fx(kind, brick, x, y) }. sync places
 * every brick, plate, ball, capsule and laser from the live game state ST (play.js fills it each frame); fx plays the
 * instanced shard bursts, rings and flashes. World units = the game's virtual units, y up (y3 = -y), z toward you.
 * The ball plane is z = 0; bricks are bevelled slabs around it, alloy bricks are stacks of plates (one per hit left),
 * the floor sits 34 units behind and catches the shadows.
 * ===================================================================================================== */
(function () {
var __B = window.BURP, __P = (__B.gameParts = __B.gameParts || {})['power-bricks'] = __B.gameParts['power-bricks'] || {};
var TAU = Math.PI * 2;
var NEON = ['#5FE3FF', '#7CFFB2', '#D8F36A', '#FFD43B', '#FF8AD8', '#FFFFFF'];

__P.scene3d = function (S3, T, A, ST) {
  var scene = S3.scene, VW = ST.VW, VH = ST.VH, bw = ST.bw, bh = ST.bh, CAP = ST.CAP;
  var v3 = new T.Vector3(), q4 = new T.Quaternion(), e3 = new T.Euler(), s3 = new T.Vector3(), m4 = new T.Matrix4(), col = new T.Color(), white = new T.Color('#FFFFFF'), ZERO = new T.Matrix4().makeScale(0, 0, 0);
  function M(k, make) { return S3.mat(k, make); }
  function add(o) { scene.add(o); return o; }
  function canvasTex(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; var t = S3.own(new T.CanvasTexture(c)); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return { c: c, g: c.getContext('2d'), t: t }; }
  function rrShape(w, h, r) { var s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
  function glowPlane(tex, color, opacity) { var m = new T.Mesh(S3.geo('plane', function () { return new T.PlaneGeometry(1, 1); }), S3.own(new T.MeshBasicMaterial({ map: tex, color: color, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))); m.renderOrder = 4; return add(m); }

  // ── the arena: glass floor with a glowing grid, alloy rails with neon tubes, the pit ───────────────────────────
  var grid = S3.tex(256, 256, function (g, w) { g.fillStyle = '#000000'; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(130,170,255,0.9)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w); g.strokeStyle = 'rgba(130,170,255,0.28)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, w); g.moveTo(0, w / 2); g.lineTo(w, w / 2); g.stroke(); }, true);
  grid.repeat.set((VW + 600) / 48, (VH + 800) / 48);
  var floor = add(new T.Mesh(new T.PlaneGeometry(VW + 600, VH + 800), M('floor', function () { return new T.MeshStandardMaterial({ color: '#2B3B74', roughness: 0.62, metalness: 0.12, emissive: '#5A84FF', emissiveMap: grid, emissiveIntensity: 0.26 }); })));
  floor.position.set(VW / 2, -VH / 2, -34); floor.receiveShadow = true;
  function brushed(vertical) { return S3.tex(128, 128, function (g, w) { g.fillStyle = '#A3ACC0'; g.fillRect(0, 0, w, w); for (var i = 0; i < 700; i++) { var p = Math.random() * w; g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.16).toFixed(3) + ')'; if (vertical) g.fillRect(p, 0, 1, w); else g.fillRect(0, p, w, 1); g.fillStyle = 'rgba(20,24,40,' + (Math.random() * 0.12).toFixed(3) + ')'; if (vertical) g.fillRect(Math.random() * w, 0, 1, w); else g.fillRect(0, Math.random() * w, w, 1); } }, true); }
  var railV = M('railV', function () { return new T.MeshStandardMaterial({ color: '#FFFFFF', map: brushed(true), metalness: 0.92, roughness: 0.32 }); });
  var railH = M('railH', function () { return new T.MeshStandardMaterial({ color: '#FFFFFF', map: brushed(false), metalness: 0.92, roughness: 0.32 }); });
  var RL = VH + 240;
  [5, VW - 5].forEach(function (x) { var m = add(new T.Mesh(new T.BoxGeometry(10, RL, 44), railV)); m.position.set(x, -(16 + RL / 2), -12); m.castShadow = true; m.receiveShadow = true; });
  var top = add(new T.Mesh(new T.BoxGeometry(VW + 20, 10, 44), railH)); top.position.set(VW / 2, -21, -12); top.castShadow = true; top.receiveShadow = true;
  [[5, 44], [5, 446], [VW - 5, 44], [VW - 5, 245], [VW - 5, 446], [24, 21], [VW - 24, 21]].forEach(function (p) { var b = add(new T.Mesh(S3.geo('bolt', function () { var g = new T.CylinderGeometry(1.7, 1.7, 1.2, 14); g.rotateX(Math.PI / 2); return g; }), M('bolt', function () { return new T.MeshStandardMaterial({ color: '#D9DEEA', metalness: 1, roughness: 0.22 }); }))); b.position.set(p[0], -p[1], 10.4); });
  // neon tubes along the inner front edges; hue and heat follow the streak
  var tubeMat = S3.own(new T.MeshBasicMaterial({ color: NEON[0], toneMapped: false })), glowLine = S3.tex(64, 4, function (g, w, h) { var gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  var tubeGeo = S3.geo('tube', function () { return new T.CylinderGeometry(1.15, 1.15, 1, 12); }), tubes = [], glows = [];
  [[10.6, -(26 + (VH - 26) / 2), VH - 26, 0], [VW - 10.6, -(26 + (VH - 26) / 2), VH - 26, 0], [VW / 2, -26.6, VW - 22, 1]].forEach(function (d) {
    var t = add(new T.Mesh(tubeGeo, tubeMat)); t.position.set(d[0], d[1], 9); if (d[3]) { t.rotation.z = Math.PI / 2; } t.scale.set(1, d[2], 1); tubes.push(t);
    var gl = glowPlane(glowLine, NEON[0], 0.4); gl.position.set(d[0], d[1], 8.6); if (d[3]) gl.rotation.z = Math.PI / 2; gl.scale.set(22, d[2], 1); glows.push(gl);
  });
  var pitTex = S3.tex(8, 128, function (g, w, h) { var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,60,110,0)'); gr.addColorStop(0.55, 'rgba(255,60,110,0.55)'); gr.addColorStop(1, 'rgba(255,90,60,1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  var pit = glowPlane(pitTex, '#FFFFFF', 0.3); pit.position.set(VW / 2, -(VH + 36), -30); pit.scale.set(VW + 60, 150, 1);
  var sweepTex = S3.tex(128, 8, function (g, w, h) { var gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  var sweep = glowPlane(sweepTex, '#FFF4C8', 0); sweep.scale.set(120, 260, 1); sweep.rotation.z = -0.35; sweep.visible = false;

  // spot 1: embossed up the left rail; spot 0: printed on the paddle face (labels cycle, so both repaint at 4 Hz)
  var sp1 = canvasTex(72, 512), sp1Mesh = add(new T.Mesh(S3.geo('plane', function () { return new T.PlaneGeometry(1, 1); }), S3.own(new T.MeshStandardMaterial({ map: sp1.t, transparent: true, metalness: 0.6, roughness: 0.4, depthWrite: false }))));
  sp1Mesh.position.set(5, -(VH * 0.42 + VH * 0.17), 10.08); sp1Mesh.scale.set(9, VH * 0.34, 1);
  var sp0 = canvasTex(512, 72), spotT = 0;
  function paintSpots() {
    sp1.g.clearRect(0, 0, 72, 512); sp1Mesh.visible = !!A.spotPaint(sp1.g, 1, { x: 0, y: 0, w: 72, h: 512, dir: 'v', mat: 'emboss', ink: 'rgba(40,46,62,0.85)', k: 0.8, min: 18, upper: true, track: 0.14 }); sp1.t.needsUpdate = true;
    sp0.g.clearRect(0, 0, 512, 72); padLabel.userData.on = !!A.spotPaint(sp0.g, 0, { x: 0, y: 0, w: 512, h: 72, mat: 'print', ink: 'rgba(25,27,54,0.88)', k: 0.66, min: 18, upper: true, track: 0.1 }); sp0.t.needsUpdate = true;
  }

  // ── bricks: one instanced mesh per material; alloy bricks are stacks of plates ──────────────────────────────────
  var brickGeo = S3.geo('brick', function () { var g = new T.ExtrudeGeometry(rrShape(bw - 2.8, bh - 2.8, 2.6), { depth: 11, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.4, bevelSegments: 3, curveSegments: 4 }); g.center(); return g; });
  var plateGeo = S3.geo('plate', function () { var g = new T.ExtrudeGeometry(rrShape(bw - 2.4, bh - 2.4, 2.4), { depth: 1.6, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 1.2, bevelSegments: 2, curveSegments: 4 }); g.center(); return g; });
  // glass glows from inside in its own colour: the uniform emissive is multiplied by the per-instance colour
  function ownGlow(m) { m.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n totalEmissiveRadiance *= vColor.rgb;\n#endif'); }; return m; }
  var glassMat = M('glass', function () { return ownGlow(new T.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 0.3, iridescenceIOR: 1.35, sheen: 0.35, sheenRoughness: 0.35, sheenColor: new T.Color('#FFFFFF'), emissive: '#FFFFFF', emissiveIntensity: 0.1, transparent: true, opacity: 0.85, envMapIntensity: 1.5 })); });
  var alloyMat = M('alloy', function () { var t = brushed(false); t.repeat.set(1 / 30, 1 / 14); return new T.MeshStandardMaterial({ color: '#E4E9F4', map: t, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 }); });
  var goldMat = M('gold', function () { return new T.MeshStandardMaterial({ color: '#FFC94A', metalness: 1, roughness: 0.28, emissive: '#7A4A00', emissiveIntensity: 0.35, envMapIntensity: 1.5 }); });
  var bombMat = M('bomb', function () { return new T.MeshPhysicalMaterial({ color: '#E8343C', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06, emissive: '#FF3A1E', emissiveIntensity: 0.4, envMapIntensity: 1.3 }); });
  var lists = { n: [], s: [], g: [], x: [] }, plates = 0;
  ST.bricks.forEach(function (b) { var l = lists[b.t] || lists.n; b._i = l.length; l.push(b); if (b.t === 's') { b._p = plates; plates += b.max; } });
  function inst(geo, mat, n) { if (!n) return null; var m = new T.InstancedMesh(geo, mat, n); m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); return add(m); }
  var IG = inst(brickGeo, glassMat, lists.n.length), IS = inst(plateGeo, alloyMat, plates), IA = inst(brickGeo, goldMat, lists.g.length), IX = inst(brickGeo, bombMat, lists.x.length);
  var IC = lists.x.length ? add(new T.InstancedMesh(S3.geo('core', function () { return new T.SphereGeometry(2.8, 16, 10); }), M('core', function () { return new T.MeshBasicMaterial({ color: '#FFD43B', toneMapped: false }); }), lists.x.length)) : null;
  if (IC) IC.instanceMatrix.setUsage(T.DynamicDrawUsage);
  function brickMatrix(b, z, extraS) { var w = b.wob, sw = Math.sin(w * 14) * w; v3.set(b.x + bw / 2, -(b.y + bh / 2), z - w * 3.6); e3.set(sw * 0.12, sw * 0.08, 0); q4.setFromEuler(e3); var s = (1 + w * 0.07) * (extraS || 1); s3.set(s, s, s); return m4.compose(v3, q4, s3); }
  var goldFlash = new T.Color('#FFF6D0');
  function syncList(mesh, list, tint, flashTo) {
    if (!mesh) return;
    for (var i = 0; i < list.length; i++) { var b = list[i]; if (b.dead) { mesh.setMatrixAt(i, ZERO); continue; } mesh.setMatrixAt(i, brickMatrix(b, 0)); if (tint) col.set(b.c); else col.copy(white); if (b.flash > 0) col.lerp(flashTo || white, b.flash * 0.75); mesh.setColorAt(i, col); }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  }
  function syncPlates() {
    if (!IS) return;
    lists.s.forEach(function (b) { for (var j = 0; j < b.max; j++) { var k = b._p + j; if (b.dead || j >= b.hp) { IS.setMatrixAt(k, ZERO); continue; } IS.setMatrixAt(k, brickMatrix(b, (j - (b.max - 1) / 2) * 3.6)); col.set('#FFFFFF'); if (b.flash > 0 && j === b.hp - 1) col.lerp(white, b.flash); else col.multiplyScalar(0.86 + 0.14 * (j + 1) / b.max); IS.setColorAt(k, col); } });
    IS.instanceMatrix.needsUpdate = true; IS.instanceColor.needsUpdate = true;
  }
  function syncCores(now) {
    if (!IC) return;
    lists.x.forEach(function (b, i) { if (b.dead) { IC.setMatrixAt(i, ZERO); return; } var s = 1 + Math.sin(now * 7 + i) * 0.16; v3.set(b.x + bw / 2, -(b.y + bh / 2), 7.9 - b.wob * 3.6); q4.identity(); s3.set(s, s, 0.4); IC.setMatrixAt(i, m4.compose(v3, q4, s3)); });
    IC.instanceMatrix.needsUpdate = true; bombMat.emissiveIntensity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(now * 7));
  }

  // ── balls (pooled), the light that rides the first ball, the trail ─────────────────────────────────────────────
  var ballGeo = S3.geo('ball', function () { return new T.SphereGeometry(6, 40, 20); });
  var chrome = M('chrome', function () { return new T.MeshPhysicalMaterial({ color: '#F6F8FD', metalness: 0.3, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, emissive: '#DCE8FF', emissiveIntensity: 0.18, envMapIntensity: 1.5 }); });
  var fireM = M('fireBall', function () { return new T.MeshPhysicalMaterial({ color: '#FF8A1E', metalness: 0.2, roughness: 0.2, emissive: '#FF5A1E', emissiveIntensity: 1.6, clearcoat: 1 }); });
  var thruM = M('thruBall', function () { return new T.MeshPhysicalMaterial({ color: '#C9A8FF', metalness: 0.4, roughness: 0.12, emissive: '#8B5CF6', emissiveIntensity: 1.2, clearcoat: 1 }); });
  // the ten picker balls (BALLS in play.js): one material each, made on first use
  var BALLS = __P.BALLS || [{ id: 'chrome', trail: '#7FB8FF', light: '#BFD8FF', m: { color: '#F6F8FD', metal: 0.3, rough: 0.1, em: '#DCE8FF', ei: 0.18 } }], trailC = new T.Color(), lightC = new T.Color(), fireC = new T.Color('#FF8A3C'), thruC = new T.Color('#B48CFF'), kindNow = -1;
  function rockTex(lava) { return S3.tex(256, 128, function (g, w, h) { g.fillStyle = lava ? '#2A1610' : '#B9BFCC'; g.fillRect(0, 0, w, h); var i; for (i = 0; i < 900; i++) { g.fillStyle = lava ? 'rgba(90,40,20,' + (Math.random() * 0.5).toFixed(2) + ')' : 'rgba(' + (Math.random() < 0.5 ? '60,66,84' : '255,255,255') + ',' + (Math.random() * 0.16).toFixed(2) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } if (lava) { g.strokeStyle = '#FF7A1E'; g.lineCap = 'round'; for (i = 0; i < 16; i++) { g.lineWidth = 1.5 + Math.random() * 3; g.beginPath(); var x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (var k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); } } else { for (i = 0; i < 22; i++) { var cx = Math.random() * w, cy = Math.random() * h, cr = 4 + Math.random() * 14; g.fillStyle = 'rgba(70,76,94,0.35)'; g.beginPath(); g.arc(cx, cy, cr, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx - 1, cy - 1, cr, 3.3, 5.6); g.stroke(); } } }); }
  function ballMat(k) {
    var d = BALLS[k] || BALLS[0], m = d.m;
    return M('ball-' + d.id, function () {
      var o = { color: m.color, metalness: m.metal || 0, roughness: m.rough == null ? 0.1 : m.rough, clearcoat: m.coat == null ? 1 : m.coat, clearcoatRoughness: 0.04, emissive: m.em || '#000000', emissiveIntensity: m.ei || 0, iridescence: m.iri || 0, iridescenceIOR: 1.35, envMapIntensity: 1.5 };
      if (m.tex) { o.map = rockTex(m.tex === 'lava'); if (m.tex === 'lava') o.emissiveMap = o.map; }
      return new T.MeshPhysicalMaterial(o);
    });
  }
  var balls = []; for (var bi = 0; bi < 12; bi++) { var bm = add(new T.Mesh(ballGeo, chrome)); bm.castShadow = true; bm.visible = false; balls.push(bm); }
  var ballLight = add(new T.PointLight('#BFD8FF', 0, 0, 1.25));
  var TRN = 140, trail = new T.InstancedMesh(S3.geo('plane', function () { return new T.PlaneGeometry(1, 1); }), S3.own(new T.MeshBasicMaterial({ map: S3.glowTex(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })), TRN), trA = new Float32Array(TRN * 6), trHead = 0;
  trail.instanceColor = new T.InstancedBufferAttribute(new Float32Array(TRN * 3), 3); trail.frustumCulled = false; trail.renderOrder = 3; add(trail);
  for (var ti = 0; ti < TRN; ti++) { trA[ti * 6 + 3] = 9; trail.setMatrixAt(ti, ZERO); }

  // ── the paddle: alloy body, red glass end caps, the printed label, a catch glow ──────────────────────────────
  var paddle = add(new T.Group());
  var body = new T.Mesh(S3.geo('padBody', function () { var g = new T.CylinderGeometry(6, 6, 1, 36, 1); g.rotateZ(Math.PI / 2); return g; }), M('padBody', function () { return new T.MeshPhysicalMaterial({ color: '#EEF1F8', metalness: 0.55, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.08 }); }));
  var capM = M('padCap', function () { return new T.MeshPhysicalMaterial({ color: '#E8343C', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#FF2E3A', emissiveIntensity: 0.15 }); });
  var capL = new T.Mesh(S3.geo('padEnd', function () { return new T.SphereGeometry(6.6, 32, 16); }), capM), capR = new T.Mesh(capL.geometry, capM);
  var padLabel = new T.Mesh(S3.geo('plane', function () { return new T.PlaneGeometry(1, 1); }), S3.own(new T.MeshStandardMaterial({ map: sp0.t, transparent: true, roughness: 0.35, metalness: 0.1, depthWrite: false })));
  padLabel.position.z = 6.25; padLabel.userData.on = false;
  var catchGlow = new T.Mesh(padLabel.geometry, S3.own(new T.MeshBasicMaterial({ map: S3.glowTex(), color: '#D8F36A', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))); catchGlow.position.z = -2;
  [body, capL, capR].forEach(function (m) { m.castShadow = true; paddle.add(m); }); paddle.add(padLabel); paddle.add(catchGlow);

  // ── capsules and lasers (pools) ───────────────────────────────────────────────────────────────────────────────
  var capGeo = S3.geo('capsule', function () { var g = new T.CapsuleGeometry(6.4, 17, 8, 20); g.rotateZ(Math.PI / 2); return g; }), letters = {}, capsules = [];
  function letterTex(k) { if (letters[k]) return letters[k]; var d = CAP[k]; letters[k] = S3.tex(64, 64, function (g, w) { g.font = '900 44px Orbitron, Chakra Petch, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(d.l, w / 2 + 2, w / 2 + 4); g.fillStyle = '#FFFFFF'; g.fillText(d.l, w / 2, w / 2 + 2); }); return letters[k]; }
  for (var ci = 0; ci < 10; ci++) { var cg = add(new T.Group()), cb = new T.Mesh(capGeo, chrome), cl = new T.Mesh(padLabel.geometry, S3.own(new T.MeshBasicMaterial({ map: letterTex('multi'), transparent: true, depthWrite: false, toneMapped: false }))); cb.castShadow = true; cl.position.z = 7; cl.scale.set(12, 12, 1); cg.add(cb); cg.add(cl); cg.visible = false; capsules.push({ g: cg, b: cb, l: cl, k: '' }); }
  var laserGeo = S3.geo('laser', function () { return new T.BoxGeometry(2.6, 14, 2.6); }), laserM = M('laser', function () { return new T.MeshBasicMaterial({ color: '#FF5A6A', toneMapped: false }); }), lasers = [];
  for (var li = 0; li < 16; li++) { var lm = add(new T.Mesh(laserGeo, laserM)); lm.visible = false; lasers.push(lm); }

  // ── per frame ─────────────────────────────────────────────────────────────────────────────────────────────────
  var ex = 0, glow = 0, neonA = new T.Color(NEON[0]), neonB = new T.Color(NEON[0]), spinT = 0;
  function sync(dt, now) {
    spotT -= dt; if (spotT <= 0) { spotT = 0.25; paintSpots(); }
    syncList(IG, lists.n, true); syncList(IA, lists.g, false, goldFlash); syncList(IX, lists.x, false); syncPlates(); syncCores(now);
    // balls
    var bs = ST.balls, fire = ST.eff.fire > 0, thru = ST.eff.thru > 0, mat = fire ? fireM : thru ? thruM : ballMat(ST.ballKind);
    if (kindNow !== ST.ballKind) { kindNow = ST.ballKind; var bd = BALLS[kindNow] || BALLS[0]; trailC.set(bd.trail); lightC.set(bd.light); }
    for (var i = 0; i < balls.length; i++) {
      var m = balls[i], b = bs[i]; if (!b) { m.visible = false; continue; }
      m.visible = true; m.material = mat; m.position.set(b.x, -b.y, 0);
      var sp = Math.hypot(b.vx, b.vy), st = b.stuck == null ? Math.min(0.14, sp / 4200) : 0; m.rotation.set(0, 0, Math.atan2(-b.vy, b.vx)); m.scale.set(1 + st, 1 - st * 0.7, 1 - st * 0.7);
      if (b.stuck == null) { var j = trHead++ % TRN; trA[j * 6] = b.x; trA[j * 6 + 1] = -b.y; trA[j * 6 + 2] = -0.5; trA[j * 6 + 3] = 0; trA[j * 6 + 4] = fire ? 1 : thru ? 2 : 0; }
    }
    var b0 = bs[0];
    if (b0) { ballLight.position.set(b0.x, -b0.y, 16); ballLight.color.copy(fire ? fireC : thru ? thruC : lightC); ballLight.intensity = (b0.stuck == null ? 1 : 0.45) * (fire ? 900 : thru ? 650 : 520); } else ballLight.intensity = 0;
    for (i = 0; i < TRN; i++) {
      var q = i * 6, age = trA[q + 3]; if (age > 0.26) { if (age < 9) { trail.setMatrixAt(i, ZERO); trA[q + 3] = 9; } continue; }
      trA[q + 3] = age + dt; var k = 1 - age / 0.26, s = 6 + 10 * k; v3.set(trA[q], trA[q + 1], trA[q + 2]); q4.identity(); s3.set(s, s, 1); trail.setMatrixAt(i, m4.compose(v3, q4, s3));
      col.copy(trA[q + 4] === 1 ? fireC : trA[q + 4] === 2 ? thruC : trailC).multiplyScalar(0.55 * k * k); trail.setColorAt(i, col);
    }
    trail.instanceMatrix.needsUpdate = true; trail.instanceColor.needsUpdate = true;
    // paddle
    var pd = ST.pd, sq = pd.squash, len = Math.max(0.5, pd.w - 13.2);
    paddle.position.set(pd.x, -pd.y, 0); paddle.scale.set(1 + sq * 0.06, 1 - sq * 0.18, 1);
    body.scale.set(len, 1, 1); capL.position.x = -(pd.w / 2 - 6.6); capR.position.x = pd.w / 2 - 6.6;
    capM.emissiveIntensity = ST.eff.laser > 0 ? 0.9 + 0.3 * Math.sin(now * 12) : 0.15;
    var lw = pd.w - 28; padLabel.visible = padLabel.userData.on && lw > 18; var ls = Math.min(1, lw / 60); padLabel.scale.set(60 * ls, 8.5 * ls, 1);
    catchGlow.material.opacity = ST.eff.catch > 0 ? 0.55 : 0; catchGlow.scale.set(pd.w + 40, 40, 1);
    // capsules
    spinT += dt;
    for (i = 0; i < capsules.length; i++) {
      var cp = capsules[i], c = ST.caps[i]; if (!c) { cp.g.visible = false; continue; }
      if (cp.k !== c.k) { cp.k = c.k; var d = CAP[c.k]; cp.b.material = M('cap' + c.k, function () { return new T.MeshPhysicalMaterial({ color: d.c, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05, emissive: d.c, emissiveIntensity: 0.22 }); }); cp.l.material.map = letterTex(c.k); cp.l.material.needsUpdate = true; }
      cp.g.visible = true; cp.g.position.set(c.x, -c.y, 2); cp.b.rotation.x = spinT * 5 + i; var bob = 1 + Math.sin(spinT * 8 + i) * 0.04; cp.g.scale.set(bob, bob, bob);
    }
    for (i = 0; i < lasers.length; i++) { var l = ST.lasers[i]; if (!l || l.y < 20) { lasers[i].visible = false; continue; } lasers[i].visible = true; lasers[i].position.set(l.x, -(l.y - 3), 1); }
    // neon: hue by tier, heat by streak, a flash on every tier
    glow += ((Math.min(1, ST.combo / 20) + ST.kick) - glow) * Math.min(1, dt * 6);
    neonA.set(NEON[Math.min(NEON.length - 1, ST.tier)]); neonB.lerp(neonA, Math.min(1, dt * 4));
    tubeMat.color.copy(neonB).multiplyScalar(1 + glow * 0.9); glows.forEach(function (gl) { gl.material.color.copy(neonB); gl.material.opacity = 0.32 + glow * 0.45; });
    pit.material.opacity = 0.22 + ST.pit * 0.7 + (ST.danger ? 0.1 * (0.5 + 0.5 * Math.sin(now * 6)) : 0);
    if (ST.sweep >= 0 && ST.sweep <= 1) { sweep.visible = true; sweep.position.set(-80 + (VW + 160) * ST.sweep, -150, 12); sweep.material.opacity = Math.sin(ST.sweep * Math.PI) * 0.9; } else sweep.visible = false;
    // parallax: the eye drifts with the paddle
    ex += ((pd.x - VW / 2) * 0.22 - ex) * Math.min(1, dt * 3); S3.eye(ex, 120);
  }

  // ── effects ────────────────────────────────────────────────────────────────────────────────────────────────────
  function fx(kind, b, x, y) {
    var br = b && b.x != null, X = br ? b.x + bw / 2 : x, Y = br ? -(b.y + bh / 2) : -y;
    if (kind === 'break') {
      S3.shards.burst(X, Y, 2, { n: 13, cs: [b.c, b.c, '#FFFFFF'], shape: 'shard', speed: [50, 175], size: [1.8, 3.8], life: [0.55, 1.05], g: -420, out: 34, jx: bw * 0.6, jy: bh * 0.5 });
      S3.shards.burst(X, Y, 4, { n: 4, c: '#FFFFFF', shape: 'spark', speed: [90, 230], size: [0.9, 1.8], life: [0.14, 0.32], g: 0 });
      S3.ring(X, Y, 3, { c: b.c, r0: 5, r1: 30, life: 0.34 });
    } else if (kind === 'alloy') {
      S3.shards.burst(X, Y, 6, { n: 7, cs: ['#F2F5FB', '#9AA2B6'], shape: 'chip', speed: [60, 150], size: [1.2, 2.4], life: [0.45, 0.8], g: -380, out: 60 });
      S3.shards.burst(X, Y, 6, { n: 3, c: '#FFFFFF', shape: 'spark', speed: [80, 180], size: [0.8, 1.5], life: [0.12, 0.26], g: 0 });
    } else if (kind === 'gold') {
      S3.shards.burst(X, Y, 6, { n: 5, c: '#FFD98A', shape: 'spark', speed: [60, 160], size: [0.8, 1.6], life: [0.14, 0.3], g: 0 });
    } else if (kind === 'boom') {
      S3.shards.burst(X, Y, 3, { n: 30, cs: ['#F0323C', '#FF8A1E', '#FFD43B', '#FFFFFF'], shape: 'shard', speed: [90, 260], size: [1.8, 4.2], life: [0.6, 1.2], g: -380, out: 60, jx: bw, jy: bh });
      S3.shards.burst(X, Y, 6, { n: 12, cs: ['#FFD43B', '#FF8A1E'], shape: 'spark', speed: [120, 320], size: [1, 2.4], life: [0.2, 0.5], g: -60 });
      S3.ring(X, Y, 4, { c: '#FFB547', r0: 8, r1: 64, life: 0.45 }); S3.flash(X, Y, 30, '#FF9A4A', 700, 0.32);
    } else if (kind === 'pad') {
      S3.shards.burst(X, Y, 3, { n: 3, c: '#BFE4FF', shape: 'spark', speed: [40, 110], size: [0.7, 1.3], life: [0.12, 0.24], g: 0, dir: Math.PI / 2, spread: 2.2 });
    } else if (kind === 'cap') {
      S3.shards.burst(X, Y, 4, { n: 10, cs: [b && b.c || '#FFFFFF', '#FFFFFF'], shape: 'spark', speed: [60, 180], size: [0.9, 2], life: [0.2, 0.45], g: -40 });
      S3.ring(X, Y, 3, { c: b && b.c || '#FFFFFF', r0: 6, r1: 34, life: 0.4 });
    } else if (kind === 'lose') {
      S3.shards.burst(X, -(VH - 4), 0, { n: 10, cs: ['#FF5D6C', '#FFB547'], shape: 'spark', speed: [60, 160], size: [1, 2], life: [0.25, 0.5], g: 0, dir: Math.PI / 2, spread: 1.6 });
    } else if (kind === 'win') {
      for (var i = 0; i < 5; i++) S3.shards.burst(40 + i * 70, -(120 + Math.random() * 80), 6, { n: 8, cs: ['#5FE3FF', '#D8F36A', '#FFD43B', '#FF8AD8', '#FFFFFF'], shape: 'shard', speed: [80, 200], size: [1.6, 3.2], life: [0.8, 1.4], g: -260, out: 50 });
      S3.flash(VW / 2, -180, 60, '#FFF4C8', 900, 0.6);
    }
  }
  paintSpots();
  return { sync: sync, fx: fx };
};
})();
