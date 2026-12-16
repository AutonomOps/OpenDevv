/**
 * ============================================================================
 *  code/sheroo-3d.js                                          window.Sheroo3D
 * ============================================================================
 *  The glossy 3D library for Agentic video (Amplified-prompts/04-3d-object-library.md).
 *
 *  3,500 objects: 200 hand-built Sheroo models (each in 10 finishes, or any colour from the wheel, × 5 performances),
 *  the 300 WinKraft glossy objects (glossy/, X3G engine, loaded on first use) and the 3,000-object Icon kit,
 *  500 per team (code/sheroo-3d-icons.js: 2,780 glyph icons built as real tube geometry on eight glossy bodies,
 *  plus 80 device screens, 124 badges and 16 keycaps from this file).
 *  Built the house way ("How to produce awesome animated 3D glossy objects"):
 *   - a procedural photo studio turned into an environment map once (PMREM from a scene),
 *     so lacquer, chrome and glass show real reflections;
 *   - ACES filmic tone mapping, sRGB output, a soft contact shadow;
 *   - ONE shared WebGL renderer draws each object and copies the pixels into the caller's
 *     own 2D canvas (browsers allow ~16 WebGL contexts; this keeps a gallery of hundreds cheap);
 *   - every frame is a pure function of (t, p): t = seconds since shown (idle sway),
 *     p = performance progress 0..1. No Math.random() in update; seeded randomness at build.
 *   - rest pose at p = 0 is the hero frame (3/4 view); impacts land at 35–45 % of p;
 *     never more than three flashes per second.
 *
 *  three.js is loaded on first use from the pinned r184 module URL (same version the 3D
 *  skill pins). Nothing loads until ready() or render() is called.
 *
 *  API
 *   Sheroo3D.ready()                       → Promise (three.js + studio ready)
 *   Sheroo3D.catalog                       → [{ id, name, family, team, finish, perf, tags, dur }] (1,000)
 *   Sheroo3D.families / finishes / perfs   → definitions
 *   Sheroo3D.search(q, { team, limit })    → ranked entries
 *   Sheroo3D.get(id)                       → entry
 *   Sheroo3D.render(id, canvas, t, p, o)   → draws one frame (o.screen: {title, color, image})
 * ============================================================================
 */
(function () {
  'use strict';
  if (window.Sheroo3D) return;
  // Self-hosting: set window.SHEROO_THREE_URL before this file loads to fetch three.js from your own origin.
  // glossy/explainer-gl.js reads the same variable, so the models and the WinKraft objects share one copy.
  var THREE_URL = window.SHEROO_THREE_URL || '/vendor/three.js';
  // Folder this file was loaded from; the hand-built model packs live next to it.
  var CODE_BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^\/]*$/, '');
  var T = null, R = null, scene = null, cam = null, loading = null, instOrder = [], cacheInst = {}, cacheMat = {}, current = null;
  var PI = Math.PI;

  /* ---------------------------------------------------------------- easing + timing (pure) */
  var E = {
    in: function (k) { return k * k * k; }, out: function (k) { return 1 - Math.pow(1 - k, 3); },
    io: function (k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
    back: function (k, s) { s = s || 1.6; var c = s + 1; return 1 + c * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); },
    sm: function (k) { return k * k * (3 - 2 * k); }
  };
  function seg(p, a, b) { return p <= a ? 0 : p >= b ? 1 : (p - a) / (b - a); }
  function bump(p, a, b) { var k = seg(p, a, b); return Math.sin(k * PI); }
  function wob(p, a, b, n) { var k = seg(p, a, b); return k <= 0 || k >= 1 ? 0 : Math.sin(k * PI * (n || 3)) * (1 - k); }
  function rng(seed) { var x = seed | 0 || 1; return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }

  /* ---------------------------------------------------------------- finishes (materials per finish) */
  var FINISHES = [
    { id: 'rose', name: 'Rose', body: 0xE8478F, accent: 'chrome', detail: 0xF6EFE6, glow: 0xFF8FC4 },
    { id: 'midnight', name: 'Midnight', body: 0x1E2230, accent: 'chrome', detail: 0x8B6CFF, glow: 0x9F8BFF },
    { id: 'ivory', name: 'Ivory', body: 0xF2EBDD, accent: 'gold', detail: 0x1E2230, glow: 0xFFD27A },
    { id: 'teal', name: 'Teal', body: 0x2FD3CB, accent: 'chrome', detail: 0x1E2230, glow: 0x8FFFF6 },
    { id: 'gold', name: 'Gold', body: 'gold', accent: 'ivory', detail: 0x1E2230, glow: 0xFFD27A },
    { id: 'cobalt', name: 'Cobalt', body: 0x3D63F5, accent: 'chrome', detail: 0xF6EFE6, glow: 0x9DB4FF },
    { id: 'violet', name: 'Violet', body: 0x8B5CF6, accent: 'chrome', detail: 0xF6EFE6, glow: 0xC9B6FF },
    { id: 'coral', name: 'Coral', body: 0xFF6B4A, accent: 'gold', detail: 0xFFF4EC, glow: 0xFFB39E },
    { id: 'emerald', name: 'Emerald', body: 0x17A673, accent: 'gold', detail: 0xF6EFE6, glow: 0x7FEFC2 },
    { id: 'sunny', name: 'Sunshine', body: 0xFFC43D, accent: 'chrome', detail: 0x1E2230, glow: 0xFFE59A }
  ];
  /** Perceived lightness of a finish body (0 dark … 1 light): light bodies get dark ink, dark ones white. */
  function lum(fin) { var c = fin && fin.body; if (c === 'gold') return 0.7; if (typeof c !== 'number') return 0.5; return 0.2126 * ((c >> 16) & 255) / 255 + 0.7152 * ((c >> 8) & 255) / 255 + 0.0722 * (c & 255) / 255; }
  var FIN_BY = {}; FINISHES.forEach(function (f) { FIN_BY[f.id] = f; });
  /** A preset finish by id, or a custom one from the colour wheel: "x" + six hex digits (x3d63f5). Unknown ids fall back to Rose. */
  function finishFor(id) {
    if (FIN_BY[id]) return FIN_BY[id];
    var mm = /^x([0-9a-f]{6})$/i.exec(String(id || '')); if (!mm) return FINISHES[0];
    var c = parseInt(mm[1], 16), f = { id: 'x' + mm[1].toLowerCase(), name: '#' + mm[1].toUpperCase(), body: c, accent: 'chrome', custom: true };
    var mix = function (a, b, k) { var r = ((a >> 16) & 255) * (1 - k) + ((b >> 16) & 255) * k, g = ((a >> 8) & 255) * (1 - k) + ((b >> 8) & 255) * k, bl = (a & 255) * (1 - k) + (b & 255) * k; return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl); };
    var L = lum(f), hx = function (n) { return '#' + ('000000' + n.toString(16)).slice(-6); };
    f.detail = L > 0.6 ? 0x1E2230 : 0xF6EFE6; f.glow = mix(c, 0xFFFFFF, 0.45);
    INK[f.id] = L > 0.6 ? '#1E2230' : '#FFFFFF'; HEX[f.id] = hx(mix(c, 0x000000, 0.3));
    FIN_BY[f.id] = f; return f;
  }
  var PERFS = [
    { id: 'hero', name: 'Hero' }, { id: 'pop', name: 'Pop in' }, { id: 'drop', name: 'Drop' }, { id: 'spin', name: 'Turntable' }, { id: 'float', name: 'Float' }
  ];
  var SIGNAL = { green: 0x1FAA6E, red: 0xE23C46, amber: 0xE9A028, gold: 0xE3B25A, blue: 0x3F7EF6, white: 0xF7F4EF, dark: 0x16181F };

  /** Studio glass. Transparent glass vanishes on the light paper background, so a Fresnel term (computed in the shader
   *  from the normal and the view direction) makes the middle clear and the silhouette edges denser and cooler, the way
   *  glass reads in a product shot on white. One program for every glass material. */
  function glassMat(color, opacity) {
    var g = new T.MeshPhysicalMaterial({ color: color, roughness: 0.03, metalness: 0, transparent: true, opacity: opacity, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 1.5, ior: 1.5 });
    g.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', [
        'float sgF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);',
        'sgF = sgF * sgF;',
        'outgoingLight = mix(outgoingLight, vec3(0.30, 0.34, 0.40), 0.42 * sgF);',
        'diffuseColor.a = clamp(diffuseColor.a + 0.6 * sgF, 0.0, 0.88);',
        '#include <opaque_fragment>'].join('\n'));
    };
    g.customProgramCacheKey = function () { return 'sheroo-glass-1'; };
    return g;
  }
  function mats(fin) {
    if (cacheMat[fin.id]) return cacheMat[fin.id];
    var gloss = function (c, o) { return new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }, o || {})); };
    var metal = function (c, r) { return new T.MeshPhysicalMaterial({ color: c, roughness: r == null ? 0.16 : r, metalness: 1 }); };
    // Gold is lacquered gold: a bright yellow base under clearcoat with a little metal. Polished gold mirrors the dark
    // studio and reads brown on small and vertical faces (guide 6.3).
    var gold = function (c, r) { return new T.MeshPhysicalMaterial({ color: c, metalness: 0.32, roughness: r == null ? 0.26 : r, clearcoat: 1, clearcoatRoughness: 0.05 }); };
    var pick = function (k) { return k === 'chrome' ? metal(0xD6DCE4, 0.14) : k === 'gold' ? gold(0xF0BA44) : k === 'ivory' ? gloss(0xF2EBDD) : gloss(k); };
    var m = {
      body: pick(fin.body), accent: pick(fin.accent), detail: gloss(fin.detail, { roughness: 0.3 }),
      dark: gloss(0x16181F, { roughness: 0.35 }), white: gloss(0xF7F4EF), satin: metal(0xC9CED6, 0.34),
      glass: glassMat(0xEEF6FF, 0.13),
      glow: new T.MeshStandardMaterial({ color: fin.glow, emissive: fin.glow, emissiveIntensity: 0.2, roughness: 0.4 }),
      goldSatin: gold(0xF2C55E, 0.32), green: gloss(SIGNAL.green), red: gloss(SIGNAL.red), amber: gloss(SIGNAL.amber), blue: gloss(SIGNAL.blue), goldm: gold(0xF0BA44)
    };
    Object.keys(m).forEach(function (k) { m[k].name = fin.id + '-' + k; m[k].userData.shared = true; });   // shared: never disposed with a build
    cacheMat[fin.id] = m; return m;
  }

  /* ---------------------------------------------------------------- geometry helpers */
  function rrect(w, h, r) { var s = new T.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
  /** Rounded box: w (x) × h (y) × d (z), corner radius r in XY, small bevel on Z. Centred. */
  function rbox(w, h, d, r) { r = r == null ? 0.03 : r; var b = Math.min(0.012, d * 0.3, r * 0.6); var g = new T.ExtrudeGeometry(rrect(w - 2 * b, h - 2 * b, Math.max(0.002, r - b)), { depth: Math.max(0.002, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 10 }); g.center(); return g; }
  function lathe(pts, segs) { var v = []; for (var i = 0; i < pts.length; i += 2) v.push(new T.Vector2(pts[i], pts[i + 1])); return new T.LatheGeometry(v, segs || 56); }
  function ext(shape, depth, bev) { var g = new T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: true, bevelThickness: bev || 0.01, bevelSize: bev || 0.01, bevelSegments: 3, curveSegments: 16 }); g.center(); return g; }
  function path(pts) { var s = new T.Shape(); s.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) s.lineTo(pts[i], pts[i + 1]); s.closePath(); return s; }
  function M(geo, mat, name, pos, rot, sc) { var m = new T.Mesh(geo, mat); m.name = name; if (pos) m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); if (sc) m.scale.set(sc[0], sc[1], sc[2]); m.castShadow = false; return m; }
  function grp(name, kids, pos) { var g = new T.Group(); g.name = name; (kids || []).forEach(function (k) { g.add(k); }); if (pos) g.position.set(pos[0], pos[1], pos[2]); return g; }
  function canvasTex(w, h, draw) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); draw(x, w, h); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t._c = c; t._x = x; return t; }
  function radialTex(inner, outer) { return canvasTex(128, 128, function (x, w) { var g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, w, w); }); }
  var _glintTex = null, _starTex = null;
  /** A soft vertical light streak (glints that travel across metal and lacquer). */
  function glintTex() { if (_glintTex) return _glintTex; _glintTex = canvasTex(64, 256, function (x, w, h) { var g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'destination-in'; var v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.22, 'rgba(0,0,0,1)'); v.addColorStop(0.78, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, w, h); }); return _glintTex; }
  /** A four-point twinkle with a warm core (normal blending, so it reads on the light paper and the dark studio). */
  function starTex() { if (_starTex) return _starTex; _starTex = canvasTex(128, 128, function (x, w) { var c = w / 2, g = x.createRadialGradient(c, c, 0, c, c, c); g.addColorStop(0, 'rgba(255,252,240,1)'); g.addColorStop(0.2, 'rgba(255,220,130,0.95)'); g.addColorStop(1, 'rgba(255,196,90,0)'); x.fillStyle = g; x.beginPath(); for (var i = 0; i < 8; i++) { var a = i * PI / 4 - PI / 2, r = i % 2 ? c * 0.17 : c * 0.98; if (!i) x.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r); else x.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } x.closePath(); x.fill(); }); return _starTex; }
  /** Additive glint material, one per object (its opacity is animated). Only over the object, never over the paper. */
  function glintMat() { var g = new T.MeshBasicMaterial({ map: glintTex(), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }); g.name = 'glint'; return g; }
  var FONT = '"Geist","Inter Tight",system-ui,-apple-system,"Segoe UI",sans-serif';

  /** A product-UI screen texture: the brand's own screenshot when given, otherwise a clean generated app view. */
  function screenTex(o) {
    o = o || {}; var col = o.color || '#E8478F';
    var t = canvasTex(512, 320, function (x, w, h) { paintScreen(x, w, h, o, col); });
    t.paint = function (o2) { o2 = o2 || {}; paintScreen(t._x, 512, 320, o2, o2.color || col); t.needsUpdate = true; };
    return t;
  }
  function paintScreen(x, w, h, o, col) {
    x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h);
    if (o.image && o.image.complete && o.image.naturalWidth) { var r = Math.max(w / o.image.naturalWidth, h / o.image.naturalHeight), iw = o.image.naturalWidth * r, ih = o.image.naturalHeight * r; x.drawImage(o.image, (w - iw) / 2, (h - ih) / 2, iw, ih); return; }
    if (o.kind && SCREENS[o.kind]) { SCREENS[o.kind](x, w, h, col); return; }
    x.fillStyle = '#F1ECE6'; x.fillRect(0, 0, 96, h); x.fillStyle = col; x.beginPath(); x.arc(30, 30, 12, 0, 2 * PI); x.fill();
    x.fillStyle = '#D9D2CB'; for (var i = 0; i < 5; i++) x.fillRect(20, 64 + i * 26, 56, 8);
    x.fillStyle = '#1E2230'; x.font = '600 22px ' + FONT; x.fillText(String(o.title || 'Dashboard').slice(0, 26), 116, 44);
    x.fillStyle = '#8C8590'; x.font = '400 13px ' + FONT; x.fillText(String(o.sub || 'Updated just now').slice(0, 44), 116, 66);
    var cards = [[116, 86], [246, 86], [376, 86]]; cards.forEach(function (c, i) { x.fillStyle = '#FFFFFF'; x.fillRect(c[0], c[1], 118, 62); x.fillStyle = i === 0 ? col : '#C9C3CF'; x.fillRect(c[0] + 12, c[1] + 40, 50 + i * 12, 8); x.fillStyle = '#1E2230'; x.font = '700 18px ' + FONT; x.fillText(['12.4k', '68%', '3.2×'][i], c[0] + 12, c[1] + 28); });
    x.fillStyle = '#FFFFFF'; x.fillRect(116, 162, 378, 140); var bars = [0.42, 0.58, 0.5, 0.74, 0.66, 0.9, 0.82];
    bars.forEach(function (b, i) { x.fillStyle = i === bars.length - 2 ? col : '#E3DDD6'; x.fillRect(136 + i * 50, 290 - b * 110, 30, b * 110); });
  }

  /* ---------------------------------------------------------------- the 40 models
   * Each: [id, name, team, tags, heroName, build(m, K) → { root parts dict }, act(p, P, K, t)]
   * Units: the object sits on y = 0 and fits a radius of about 0.5.
   */
  var FAM = [];
  /* FAM_BY: id → family, so lookups stay O(1) with 3,000 families. */
  var FAM_BY = {};
  function F(id, name, team, tags, heroName, build, act, fit) { var f = { id: id, name: name, team: team, tags: tags, heroName: heroName, build: build, act: act, fit: fit || [0.56, 0.3, 0.12] }; FAM.push(f); FAM_BY[id] = f; }

  // ---- Product & devices
  F('laptop', 'Laptop', 'product', 'device mac notebook demo screen computer launch', 'Opens', function (m, K) {
    var base = M(rbox(0.92, 0.045, 0.62, 0.04), m.body, 'base', [0, 0.024, 0]);
    var deck = M(rbox(0.8, 0.006, 0.36, 0.02), m.dark, 'keyboard', [0, 0.05, -0.05]);
    var pad = M(rbox(0.26, 0.004, 0.14, 0.02), m.satin, 'trackpad', [0, 0.049, 0.2]);
    var lidPanel = M(rbox(0.92, 0.6, 0.03, 0.04), m.body, 'lid', [0, 0.3, 0]);
    var scr = new T.Mesh(new T.PlaneGeometry(0.84, 0.52), new T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.name = 'screen'; scr.position.set(0, 0.3, 0.017);
    var lid = grp('lidHinge', [lidPanel, scr], [0, 0.045, -0.3]);
    return { root: grp('laptop', [base, deck, pad, lid]), lid: lid, screen: scr };
  }, function (p, P) { var close = seg(p, 0.0, 0.14), open = seg(p, 0.2, 0.55); P.lid.rotation.x = -0.22 + (PI / 2 + 0.22) * E.io(close) * (1 - E.back(open, 1.3)); P.screen.material.color.setScalar(0.25 + 0.75 * seg(p, 0.4, 0.62) + 0.75 * (1 - seg(p, 0.0, 0.1))); }, [0.6, 0.3, 0.16]);
  F('phone', 'Phone', 'product', 'iphone mobile app device screen notification', 'Buzzes', function (m, K) {
    var body = M(rbox(0.38, 0.76, 0.05, 0.08), m.body, 'body', [0, 0, 0]);
    var scr = new T.Mesh(new T.ShapeGeometry(rrect(0.34, 0.72, 0.065), 8), new T.MeshBasicMaterial({ map: K.screenTall, toneMapped: false })); scr.name = 'screen'; scr.position.z = 0.027;
    var uvs = scr.geometry.attributes.uv, pos = scr.geometry.attributes.position; for (var i = 0; i < uvs.count; i++) uvs.setXY(i, pos.getX(i) / 0.34 + 0.5, pos.getY(i) / 0.72 + 0.5);
    var cam1 = M(new T.CylinderGeometry(0.035, 0.035, 0.02, 24), m.dark, 'camera', [-0.1, 0.28, -0.03], [PI / 2, 0, 0]);
    var btn = M(rbox(0.012, 0.1, 0.02, 0.005), m.accent, 'button', [0.196, 0.12, 0]);
    var g = grp('phoneTilt', [body, scr, cam1, btn], [0, 0.42, 0]); g.rotation.x = -0.08;
    return { root: grp('phone', [g]), tilt: g, screen: scr };
  }, function (p, P, K) { var w = wob(p, 0.3, 0.7, 6); P.tilt.rotation.z = w * 0.12; P.tilt.position.y = 0.42 + bump(p, 0.1, 0.32) * 0.06; P.screen.material.color.setScalar(0.85 + 0.15 * bump(p, 0.3, 0.6)); K.ringAt(seg(p, 0.32, 0.8), 0.4); });
  F('tablet', 'Tablet', 'product', 'ipad device screen demo rotate', 'Rotates', function (m, K) {
    var body = M(rbox(0.86, 0.6, 0.035, 0.05), m.body, 'body');
    var scr = new T.Mesh(new T.PlaneGeometry(0.8, 0.54), new T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.name = 'screen'; scr.position.z = 0.019;
    var g = grp('turn', [body, scr], [0, 0.4, 0]); g.rotation.x = -0.12;
    return { root: grp('tablet', [g]), turn: g };
  }, function (p, P) { P.turn.rotation.z = (PI / 2) * (1 - E.back(seg(p, 0.15, 0.55), 1.4)) * (p < 0.15 ? seg(p, 0, 0.15) : 1); });
  F('monitor', 'Monitor', 'product', 'desktop display screen dashboard computer', 'Powers on', function (m, K) {
    var panel = M(rbox(0.96, 0.6, 0.04, 0.03), m.body, 'panel', [0, 0.52, 0]);
    var scr = new T.Mesh(new T.PlaneGeometry(0.9, 0.54), new T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.name = 'screen'; scr.position.set(0, 0.52, 0.022);
    var neck = M(rbox(0.1, 0.3, 0.05, 0.02), m.accent, 'neck', [0, 0.2, -0.04]);
    var foot = M(rbox(0.36, 0.03, 0.24, 0.04), m.accent, 'foot', [0, 0.015, -0.02]);
    return { root: grp('monitor', [panel, scr, neck, foot]), screen: scr };
  }, function (p, P) { var on = seg(p, 0.3, 0.42); P.screen.material.color.setScalar(p < 0.05 ? 1 : Math.max(0.05, on - (p > 0.32 && p < 0.35 ? 0.4 : 0))); P.root.scale.setScalar(1 + bump(p, 0.36, 0.5) * 0.02); }, [0.62, 0.36, 0.1]);
  F('watch', 'Watch', 'product', 'smartwatch wearable ring health fitness', 'Rings close', function (m) {
    var body = M(rbox(0.3, 0.36, 0.11, 0.08), m.body, 'case', [0, 0.36, 0]);
    var face = M(rbox(0.25, 0.31, 0.01, 0.065), m.dark, 'face', [0, 0.36, 0.056]);
    var ring = M(new T.TorusGeometry(0.08, 0.016, 12, 48), m.green, 'ring', [0, 0.36, 0.064]);
    var crown = M(new T.CylinderGeometry(0.022, 0.022, 0.03, 20), m.accent, 'crown', [0.165, 0.4, 0], [0, 0, PI / 2]);
    var s1 = M(rbox(0.22, 0.24, 0.05, 0.05), m.detail, 'strapTop', [0, 0.62, -0.02]), s2 = M(rbox(0.22, 0.24, 0.05, 0.05), m.detail, 'strapBottom', [0, 0.1, -0.02]);
    return { root: grp('watch', [s1, s2, body, face, ring, crown]), ring: ring, crown: crown };
  }, function (p, P) { var dr = 1 - seg(p, 0, 0.04); P.ring.scale.setScalar(dr + (1 - dr) * (0.3 + 0.7 * E.back(seg(p, 0.15, 0.45), 2))); P.ring.rotation.z = -PI * 2 * E.out(seg(p, 0.1, 0.5)); P.crown.rotation.x = PI * 2 * E.io(seg(p, 0, 0.3)); });
  F('window', 'App window', 'product', 'browser saas dashboard ui card stack web', 'Fans out', function (m, K) {
    var mk = function (n, z, mat) { var w = M(rbox(0.9, 0.6, 0.03, 0.04), mat, 'panel' + n); var bar = M(rbox(0.9, 0.07, 0.032, 0.03), m.white, 'bar' + n, [0, 0.265, 0.001]); var dots = [0xE23C46, 0xE9A028, 0x1FAA6E].map(function (c, i) { return M(new T.SphereGeometry(0.014, 12, 10), new T.MeshStandardMaterial({ color: c, roughness: 0.3 }), 'dot' + i, [-0.39 + i * 0.04, 0.265, 0.02]); });
      var kids = [w, bar].concat(dots); if (n === 0) { var scr = new T.Mesh(new T.PlaneGeometry(0.86, 0.5), new T.MeshBasicMaterial({ map: K.screen, toneMapped: false })); scr.position.set(0, -0.03, 0.017); scr.name = 'screen'; kids.push(scr); } return grp('card' + n, kids, [0, 0.38, z]); };
    var a = mk(0, 0.05, m.white), b = mk(1, -0.03, m.body), c = mk(2, -0.11, m.detail);
    return { root: grp('window', [c, b, a]), a: a, b: b, c: c };
  }, function (p, P) { var k = E.back(seg(p, 0.15, 0.5), 1.5); P.b.position.x = 0.16 * k; P.b.position.y = 0.38 + 0.08 * k; P.c.position.x = 0.32 * k; P.c.position.y = 0.38 + 0.16 * k; var back = seg(p, 0.75, 1); P.b.position.x *= 1 - E.io(back) * 0.6; P.c.position.x *= 1 - E.io(back) * 0.6; });
  F('appicon', 'App icon', 'product', 'app icon launch mobile store tile', 'Taps', function (m) {
    var tile = M(rbox(0.6, 0.6, 0.16, 0.17), m.body, 'tile', [0, 0.36, 0]);
    var glyph = M(ext(path([0.02, 0.17, -0.09, -0.02, -0.01, -0.02, -0.04, -0.17, 0.09, 0.03, 0.01, 0.03]), 0.05, 0.008), m.white, 'glyph', [0, 0.36, 0.1]);
    return { root: grp('appicon', [tile, glyph]), tile: tile, glyph: glyph };
  }, function (p, P, K) { var press = bump(p, 0.2, 0.42); P.root.scale.set(1 + press * 0.06, 1 - press * 0.1, 1); P.glyph.rotation.y = PI * 2 * E.io(seg(p, 0.4, 0.8)); K.ringAt(seg(p, 0.34, 0.8), 0.5); K.sparkAt(p, 0.38); });
  F('cursor', 'Cursor', 'product', 'pointer click mouse demo arrow ui', 'Clicks', function (m) {
    var arrow = M(ext(path([0, 0, 0, -0.36, 0.09, -0.27, 0.16, -0.42, 0.22, -0.39, 0.15, -0.25, 0.27, -0.25]), 0.07, 0.014), m.body, 'arrow');
    var g = grp('cursorTilt', [arrow], [0, 0.34, 0.05]); g.rotation.z = 0.25;
    return { root: grp('cursor', [g]), tilt: g };
  }, function (p, P, K) { var press = bump(p, 0.25, 0.45); P.tilt.position.z = 0.05 - press * 0.08; P.tilt.scale.setScalar(1 - press * 0.08); K.ringAt(seg(p, 0.36, 0.85), 0.55, true); }, [0.5, 0.3, 0.1]);
  F('toggle', 'Toggle', 'product', 'switch setting on feature flag enable', 'Switches on', function (m) {
    var track = M(rbox(0.72, 0.34, 0.18, 0.17), m.dark, 'track', [0, 0.2, 0]);
    var knob = M(new T.SphereGeometry(0.135, 40, 28), m.white, 'knob', [-0.19, 0.2, 0.06]);
    return { root: grp('toggle', [track, knob]), track: track, knob: knob };
  }, function (p, P) { var k = E.back(seg(p, 0.2, 0.5), 1.8); P.knob.position.x = -0.19 + 0.38 * k; P.track.material = k > 0.5 ? P._m.green : P._m.dark; P.knob.scale.set(1 + bump(p, 0.2, 0.4) * 0.18, 1 - bump(p, 0.2, 0.4) * 0.08, 1); }, [0.48, 0.2, 0.15]);
  F('bell', 'Bell', 'product', 'notification alert reminder ring', 'Rings', function (m) {
    var shell = M(lathe([0, 0.36, 0.05, 0.355, 0.1, 0.33, 0.14, 0.25, 0.16, 0.12, 0.2, 0.04, 0.22, 0.0]), m.body, 'shell');
    var rim = M(new T.TorusGeometry(0.215, 0.018, 12, 56), m.accent, 'rim', [0, 0.005, 0], [PI / 2, 0, 0]);
    var top = M(new T.TorusGeometry(0.04, 0.014, 12, 32), m.accent, 'loop', [0, 0.39, 0]);
    var clap = M(new T.SphereGeometry(0.045, 24, 18), m.accent, 'clapper', [0, -0.03, 0]);
    var sw = grp('swing', [shell, rim, top, clap], [0, 0.06, 0]);
    return { root: grp('bell', [sw]), swing: sw, clapper: clap };
  }, function (p, P, K) { P.swing.rotation.z = wob(p, 0.15, 0.9, 7) * 0.35; P.clapper.position.x = -wob(p, 0.2, 0.95, 7) * 0.08; K.ringAt(seg(p, 0.3, 0.8), 0.45, true); });

  // ---- Launch & marketing
  // Rocket ─ launches: trembles on its pad, ignites, lifts off on a real flame with smoke, hovers, then lands back with a puff.
  F('rocket', 'Rocket', 'marketing', 'launch release ship startup growth go live takeoff liftoff', 'Launches', function (m, K, fin) {
    // fuselage: ivory lacquer hull, finish-coloured nose, accent seam and band (bottom→top lathe profiles face outward)
    var hull = M(lathe([0, 0.14, 0.07, 0.142, 0.092, 0.16, 0.112, 0.22, 0.126, 0.3, 0.132, 0.38, 0.13, 0.46, 0.122, 0.54, 0.108, 0.62, 0, 0.62], 72), m.white, 'hull');
    var nose = M(lathe([0, 0.62, 0.108, 0.62, 0.097, 0.668, 0.078, 0.718, 0.052, 0.762, 0.024, 0.794, 0, 0.806], 72), m.body, 'nose');
    var seam = M(new T.TorusGeometry(0.109, 0.0085, 14, 80), m.accent, 'seam', [0, 0.62, 0], [PI / 2, 0, 0]);
    var band = M(new T.TorusGeometry(0.114, 0.007, 14, 80), m.accent, 'band', [0, 0.235, 0], [PI / 2, 0, 0]);
    // porthole: accent ring, a cabin light that warms up at ignition, a glass dome over it
    var lit = new T.MeshStandardMaterial({ color: 0x1B2236, emissive: 0xFFB870, emissiveIntensity: 0, roughness: 0.3 }); lit.name = 'portholeGlow';
    var port = M(new T.TorusGeometry(0.046, 0.013, 16, 56), m.accent, 'porthole', [0, 0.45, 0.128]);
    var cabin = M(new T.CircleGeometry(0.045, 40), lit, 'portholeLight', [0, 0.45, 0.1335]);
    var glass = M(new T.SphereGeometry(0.046, 32, 14, 0, PI * 2, 0, PI / 2), m.glass, 'portholeGlass', [0, 0.45, 0.134], [PI / 2, 0, 0], [1, 0.35, 1]); glass.renderOrder = 2;
    // three swept fins (bevelled, not centred, so their roots sit inside the hull); they double as legs on the pad
    var fs = new T.Shape(); fs.moveTo(0, 0.36); fs.quadraticCurveTo(0.03, 0.22, 0.125, 0.12); fs.quadraticCurveTo(0.152, 0.09, 0.15, 0.03); fs.lineTo(0.134, 0.02); fs.quadraticCurveTo(0.08, 0.07, 0, 0.13); fs.closePath();
    var fg = new T.ExtrudeGeometry(fs, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 16 }); fg.translate(0.072, 0, -0.008);
    var fins = [PI / 6, PI / 6 + 2 * PI / 3, PI / 6 + 4 * PI / 3].map(function (a, i) { var f2 = M(fg, m.body, 'fin' + (i + 1)); f2.rotation.y = a; return f2; });
    // brushed nozzle bell with a dark throat, and a two-layer flame (hot outer, white core)
    var nozzle = M(lathe([0.088, 0.06, 0.084, 0.072, 0.07, 0.1, 0.061, 0.13, 0.058, 0.148, 0.048, 0.148, 0.05, 0.12, 0.058, 0.095, 0.068, 0.072, 0.074, 0.062, 0.086, 0.058], 56), m.satin, 'nozzle');
    var throat = M(new T.CircleGeometry(0.05, 32), m.dark, 'throat', [0, 0.138, 0], [PI / 2, 0, 0]);
    var hot = new T.MeshStandardMaterial({ color: 0xFF7A2F, emissive: 0xFF5A14, emissiveIntensity: 1.6, roughness: 0.5, transparent: true, opacity: 0.92, depthWrite: false }); hot.name = 'flame';
    var core = new T.MeshStandardMaterial({ color: 0xFFF3CF, emissive: 0xFFE2A6, emissiveIntensity: 2.2, roughness: 0.5 }); core.name = 'flameCore';
    var flame = grp('flame', [M(lathe([0, -0.17, 0.03, -0.1, 0.054, -0.02, 0.06, 0.03, 0.05, 0.058, 0, 0.064], 40), hot, 'flameOuter'), M(lathe([0, -0.09, 0.018, -0.05, 0.032, 0, 0.034, 0.03, 0.026, 0.05, 0, 0.056], 32), core, 'flameCore')], [0, 0.062, 0]); flame.visible = false;
    var craft = grp('craft', [hull, nose, seam, band, port, cabin, glass, nozzle, throat, flame].concat(fins));
    // launch pad, and smoke puffs that roll out across it
    var pad = M(new T.CylinderGeometry(0.2, 0.22, 0.022, 72), m.dark, 'pad', [0, 0.011, 0]);
    var padRim = M(new T.TorusGeometry(0.205, 0.007, 10, 80), m.accent, 'padRim', [0, 0.022, 0], [PI / 2, 0, 0]);
    var smokeMat = new T.MeshStandardMaterial({ color: 0xF3EFE9, roughness: 1, metalness: 0, transparent: true, opacity: 0, depthWrite: false }); smokeMat.name = 'smoke';
    var puffGeo = new T.SphereGeometry(0.05, 20, 14), smoke = [];
    for (var i = 0; i < 8; i++) { var sm = M(puffGeo, smokeMat, 'smoke' + (i + 1)); sm.visible = false; smoke.push(sm); }
    return { root: grp('rocket', [pad, padRim, craft].concat(smoke)), craft: craft, flame: flame, port: lit, smoke: smoke, smokeMat: smokeMat };
  }, function (p, P, K, t) {
    // beats: tremble + ignition 0–0.16 · lift-off 0.16–0.40 · hover 0.40–0.66 · descent 0.66–0.92 · touchdown 0.90–1
    var crouch = bump(p, 0, 0.16), ign = seg(p, 0.05, 0.16), lift = E.in(seg(p, 0.16, 0.4)), hover = seg(p, 0.4, 0.66), down = E.io(seg(p, 0.66, 0.92)), land = bump(p, 0.9, 1);
    var y = (lift * 0.2 + Math.sin(hover * PI) * 0.025) * (1 - down), c = P.craft;
    c.position.y = y; c.position.x = Math.sin(t * 70) * 0.0035 * crouch; c.rotation.z = Math.sin(hover * PI * 2) * 0.03;
    var st = 1 - crouch * 0.07 + bump(p, 0.16, 0.42) * 0.07 - land * 0.06, w = 1 / Math.sqrt(st); c.scale.set(w, st, w);
    var thrust = ign * (1 - seg(p, 0.86, 0.95)), fl = P.flame; fl.visible = thrust > 0.01;
    if (fl.visible) { var flick = 1 + 0.12 * Math.sin(t * 41) + 0.07 * Math.sin(t * 67), len = (0.3 + thrust * (0.3 + Math.min(1, y / 0.12) * 0.75)) * flick; fl.scale.set(0.6 + thrust * 0.4, len, 0.6 + thrust * 0.4); }
    P.port.emissiveIntensity = thrust * 1.3;
    var sm = Math.max(bump(p, 0.12, 0.62), bump(p, 0.84, 1) * 0.5), sa = seg(p, 0.12, 0.62); P.smokeMat.opacity = sm * 0.85;
    P.smoke.forEach(function (s2, i) { var a = i / P.smoke.length * PI * 2 + 0.4, r = 0.12 + sa * 0.16 + (i % 2) * 0.02; s2.visible = sm > 0.01; s2.position.set(Math.cos(a) * r, 0.035 + sa * 0.05 + (i % 3) * 0.012, Math.sin(a) * r); s2.scale.setScalar(0.55 + sa * 0.9 + (i % 3) * 0.15); });
    K.shadowAt(y); K.ringAt(seg(p, 0.16, 0.56), 0.6); K.sparkAt(p, 0.17, [0, 0.05, 0.05]); K.haloAt(thrust * 0.75 * (0.88 + 0.12 * Math.sin(t * 30)), [0, y + 0.02, 0.02]);
  }, [0.57, 0.46, 0.08]);
  F('megaphone', 'Megaphone', 'marketing', 'announce launch news shout promo', 'Announces', function (m) {
    var cone = M(new T.CylinderGeometry(0.2, 0.07, 0.42, 48, 1, true), m.body, 'cone', [0, 0, 0], [0, 0, -PI / 2]);
    cone.material = m.body; var inner = M(new T.CircleGeometry(0.19, 40), m.dark, 'mouth', [0.2, 0, 0], [0, PI / 2, 0]);
    var rim = M(new T.TorusGeometry(0.2, 0.018, 12, 56), m.accent, 'rim', [0.21, 0, 0], [0, PI / 2, 0]);
    var back = M(new T.CylinderGeometry(0.075, 0.075, 0.1, 32), m.accent, 'back', [-0.25, 0, 0], [0, 0, PI / 2]);
    var handle = M(rbox(0.05, 0.16, 0.05, 0.02), m.dark, 'handle', [-0.12, -0.12, 0]);
    var g = grp('aim', [cone, inner, rim, back, handle], [0, 0.32, 0]); g.rotation.z = 0.18; g.rotation.y = -0.5;
    return { root: grp('megaphone', [g]), aim: g };
  }, function (p, P, K) { var kick = bump(p, 0.28, 0.42); P.aim.position.x = -kick * 0.04; P.aim.scale.setScalar(1 + kick * 0.05); K.ringAt(seg(p, 0.34, 0.9), 0.6, true, [0.16, 0.36, 0.15]); });
  F('gift', 'Gift', 'marketing', 'reward offer bonus free trial surprise present', 'Opens', function (m) {
    var box = M(rbox(0.48, 0.36, 0.48, 0.03), m.body, 'box', [0, 0.18, 0]);
    var r1 = M(rbox(0.08, 0.365, 0.485, 0.01), m.accent, 'ribbonA', [0, 0.18, 0]), r2 = M(rbox(0.485, 0.365, 0.08, 0.01), m.accent, 'ribbonB', [0, 0.18, 0]);
    var lid = M(rbox(0.54, 0.09, 0.54, 0.03), m.body, 'lid', [0, 0.045, 0.27]);
    var bowL = M(new T.TorusGeometry(0.06, 0.022, 12, 32), m.accent, 'bowL', [-0.06, 0.12, 0.27], [0, 0, 0.6]), bowR = M(new T.TorusGeometry(0.06, 0.022, 12, 32), m.accent, 'bowR', [0.06, 0.12, 0.27], [0, 0, -0.6]);
    var hinge = grp('hinge', [lid, bowL, bowR], [0, 0.36, -0.27]);
    var glow = M(new T.SphereGeometry(0.12, 24, 16), m.glow, 'light', [0, 0.32, 0]);
    return { root: grp('gift', [box, r1, r2, glow, hinge]), hinge: hinge, glow: glow };
  }, function (p, P, K) { var rattle = wob(p, 0, 0.2, 5) * 0.05, pop = E.back(seg(p, 0.22, 0.48), 1.6), close = E.in(seg(p, 0.78, 1)); P.hinge.rotation.z = rattle; P.hinge.rotation.x = -1.9 * pop * (1 - close); P.hinge.position.y = 0.36 + bump(p, 0.2, 0.3) * 0.05; P.glow.material.emissiveIntensity = 0.1 + 2.4 * pop * (1 - close); P.glow.scale.setScalar(0.5 + pop * (1 - close)); K.sparkAt(p, 0.4); K.haloAt(pop * (1 - close)); });
  // Trophy ─ shines: sinks a touch, rises with a full turn to show off, lands with a ring, a glint runs across the gold, stars twinkle.
  F('trophy', 'Trophy', 'marketing', 'win best award winner first result success champion prize', 'Shines', function (m, K, fin) {
    var gold = KIT.gloss(0xF1C24E, { metalness: 0.75, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.1 }, 'trophyGold'), satin = m.goldSatin;
    // open bowl: outer wall up to a rolled lip, then the inner wall back down, so the inside catches the studio light
    var cup = M(lathe([0, 0.4, 0.05, 0.402, 0.1, 0.418, 0.142, 0.45, 0.172, 0.5, 0.19, 0.56, 0.198, 0.62, 0.202, 0.66, 0.214, 0.678, 0.214, 0.69, 0.2, 0.692, 0.188, 0.67, 0.182, 0.62, 0.172, 0.56, 0.152, 0.5, 0.12, 0.46, 0.07, 0.43, 0, 0.422], 80), gold, 'cup');
    var handle = function (s) { return M(KIT.tube([[s * 0.185, 0.625, 0], [s * 0.265, 0.632, 0], [s * 0.293, 0.575, 0], [s * 0.258, 0.505, 0], [s * 0.17, 0.47, 0]], 0.019, 48), gold, s < 0 ? 'handleL' : 'handleR'); };
    var stem = M(lathe([0.075, 0.2, 0.05, 0.215, 0.032, 0.24, 0.028, 0.27, 0.05, 0.3, 0.054, 0.315, 0.034, 0.335, 0.03, 0.36, 0.05, 0.39, 0, 0.405], 56), gold, 'stem');
    var base = M(rbox(0.3, 0.1, 0.3, 0.03), m.body, 'base', [0, 0.15, 0]);
    var plinth = M(rbox(0.38, 0.1, 0.38, 0.025), m.dark, 'plinth', [0, 0.05, 0]);
    var plate = M(rbox(0.15, 0.045, 0.008, 0.006), satin, 'plate', [0, 0.15, 0.152]);
    var sp = []; for (var i = 0; i < 10; i++) { var a = PI / 2 + i * PI / 5, rr = i % 2 ? 0.024 : 0.055; sp.push(Math.cos(a) * rr, Math.sin(a) * rr); }
    var emblem = M(new T.ExtrudeGeometry(path(sp), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 }), satin, 'emblem', [0, 0.56, 0.183], [0.12, 0, 0]);
    var glint = M(new T.PlaneGeometry(0.07, 0.34), glintMat(), 'glint', [0, 0.56, 0.215], [0, 0, 0.35]); glint.renderOrder = 4; glint.visible = false;
    var stars = [[0.21, 0.74, 0.08, 1], [-0.17, 0.68, 0.12, 0.75], [0.04, 0.8, 0.06, 0.6]].map(function (q, j) { var mt = new T.MeshBasicMaterial({ map: starTex(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }); mt.name = 'twinkle'; var st = M(new T.PlaneGeometry(0.11, 0.11), mt, 'twinkle' + (j + 1), [q[0], q[1], q[2]]); st.userData.k = q[3]; st.renderOrder = 5; st.visible = false; return st; });
    var award = grp('award', [base, plate, stem, cup, handle(-1), handle(1), emblem, glint].concat(stars));
    return { root: grp('trophy', [plinth, award]), award: award, glint: glint, stars: stars };
  }, function (p, P, K, t) {
    // beats: sink 0–0.12 · rise with a full turn 0.12–0.34 · land 0.34–0.42 (impact) · glint 0.50–0.74 · twinkles 0.58–0.94
    var a = P.award, sink = bump(p, 0, 0.12), up = E.back(seg(p, 0.12, 0.34), 1.7), down = E.in(seg(p, 0.34, 0.42)), imp = bump(p, 0.41, 0.52), y = 0.09 * up * (1 - down);
    a.position.y = y - sink * 0.012; a.rotation.y = PI * 2 * E.io(seg(p, 0.1, 0.42));
    var s = 1 - sink * 0.05 - imp * 0.07, w = 1 / Math.sqrt(s); a.scale.set(w, s, w);
    var g = seg(p, 0.5, 0.74); P.glint.position.x = -0.17 + 0.34 * g; P.glint.material.opacity = bump(p, 0.5, 0.74) * 0.9; P.glint.visible = g > 0 && g < 1;
    P.stars.forEach(function (st, j) { var k = bump(p, 0.58 + j * 0.07, 0.86 + j * 0.04); st.material.opacity = k; st.visible = k > 0.01; st.scale.setScalar((0.35 + 0.9 * k) * st.userData.k); st.rotation.z = t * 1.5 + j; });
    K.shadowAt(y); K.ringAt(seg(p, 0.42, 0.8), 0.62); K.sparkAt(p, 0.42, [0, 0.7, 0.05]); K.haloAt(bump(p, 0.36, 0.98) * 0.75, [0, 0.55, -0.08]);
  }, [0.56, 0.4, 0.1]);
  // Badge ─ flips: dips and tilts back, flips a full turn with overshoot, lands with a ring; the ribbons swing late; a glint runs across.
  F('badge', 'Badge', 'marketing', 'medal star rating award certificate quality winner rosette', 'Flips', function (m, K, fin) {
    var rib = fin.body === 'gold' ? m.dark : m.body, gold = KIT.gloss(0xF1C24E, { metalness: 0.75, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.1 }, 'medalGold');
    // ribbon tails with a V notch and a white centre stripe, hung from pivots behind the medal so they can swing
    var tail = function (s) { var sh = new T.Shape(); sh.moveTo(-0.05, 0); sh.lineTo(0.05, 0); sh.lineTo(0.05, -0.44); sh.lineTo(0, -0.385); sh.lineTo(-0.05, -0.44); sh.closePath();
      var g = new T.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }); g.translate(0, 0, -0.006);
      var stripe = new T.ExtrudeGeometry(path([-0.013, 0, 0.013, 0, 0.013, -0.37, -0.013, -0.37]), { depth: 0.004, bevelEnabled: false });
      var h = grp(s < 0 ? 'tailL' : 'tailR', [M(g, rib, s < 0 ? 'ribbonL' : 'ribbonR'), M(stripe, m.white, s < 0 ? 'stripeL' : 'stripeR', [0, 0, 0.0105])], [s * 0.06, 0.44, -0.06]); h.rotation.z = s * 0.32; return h; };
    // the medal: polished gold coin, enamel face, bead rim, raised star, satin back, pleated rosette behind
    var coin = M(new T.CylinderGeometry(0.2, 0.2, 0.05, 80), gold, 'medal', null, [PI / 2, 0, 0]);
    var enamel = M(new T.CylinderGeometry(0.158, 0.158, 0.012, 80), rib, 'enamel', [0, 0, 0.026], [PI / 2, 0, 0]);
    var bead = M(new T.TorusGeometry(0.172, 0.011, 12, 80), gold, 'bead', [0, 0, 0.027]);
    var sp = []; for (var i = 0; i < 10; i++) { var a = PI / 2 + i * PI / 5, rr = i % 2 ? 0.045 : 0.105; sp.push(Math.cos(a) * rr, Math.sin(a) * rr); }
    var star = M(new T.ExtrudeGeometry(path(sp), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3 }), gold, 'star', [0, 0, 0.03]);
    var back = M(new T.CylinderGeometry(0.2, 0.2, 0.01, 80), m.goldSatin, 'back', [0, 0, -0.026], [PI / 2, 0, 0]);
    var ros = new T.Shape(); for (var k = 0; k <= 108; k++) { var a2 = k / 108 * PI * 2, r2 = 0.245 + Math.cos(a2 * 18) * 0.014; if (!k) ros.moveTo(Math.cos(a2) * r2, Math.sin(a2) * r2); else ros.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2); }
    var rg = new T.ExtrudeGeometry(ros, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 }); rg.translate(0, 0, -0.045);
    var glint = M(new T.PlaneGeometry(0.06, 0.42), glintMat(), 'glint', [0, 0, 0.05], [0, 0, 0.4]); glint.renderOrder = 4; glint.visible = false;
    var face = grp('face', [M(rg, rib, 'rosette'), back, coin, enamel, bead, star, glint], [0, 0.44, 0]), tails = [tail(-1), tail(1)];
    return { root: grp('badge', tails.concat([face])), face: face, tails: tails, glint: glint };
  }, function (p, P, K) {
    // beats: dip + tilt 0–0.14 · flip with overshoot 0.14–0.46 · land 0.44–0.56 · ribbons swing 0.2–0.95 · glint 0.58–0.82
    var f = P.face, dip = bump(p, 0, 0.14), flip = E.back(seg(p, 0.14, 0.46), 1.3), imp = bump(p, 0.44, 0.56), lift = bump(p, 0.14, 0.46) * 0.09;
    f.rotation.x = -dip * 0.35; f.position.y += -dip * 0.02 + lift; f.rotation.y = PI * 2 * flip; f.scale.set(1 + imp * 0.03, 1 - imp * 0.06, 1);
    var sw = wob(p, 0.2, 0.95, 4) * 0.28, lag = bump(p, 0.18, 0.5) * 0.09; P.tails[0].rotation.z = -0.32 + sw; P.tails[1].rotation.z = 0.32 + sw * 0.85; P.tails[0].position.y += lag; P.tails[1].position.y += lag;
    var g = seg(p, 0.58, 0.82); P.glint.position.x = -0.15 + 0.3 * g; P.glint.material.opacity = bump(p, 0.58, 0.82) * 0.85; P.glint.visible = g > 0 && g < 1;
    K.ringAt(seg(p, 0.45, 0.85), 0.55, true, [0, 0.44, 0.12]); K.sparkAt(p, 0.46, [0.1, 0.6, 0.1]); K.haloAt(bump(p, 0.4, 0.95) * 0.55, [0, 0.44, -0.08]);
  }, [0.5, 0.38, 0.08]);
  // Party popper ─ bursts: squeezes and tilts back, snaps forward and pops; confetti and streamers fly from the mouth; it recoils and settles.
  F('popper', 'Party popper', 'marketing', 'celebrate confetti launch party milestone congrats celebration', 'Bursts', function (m, K, fin) {
    var stripeMat = lum(fin) > 0.6 ? m.detail : m.white;
    // thin-walled cone, tip at the origin, open mouth up (+y in its own frame)
    var cone = M(lathe([0, 0, 0.012, 0.004, 0.05, 0.1, 0.09, 0.2, 0.125, 0.3, 0.15, 0.37, 0.15, 0.382, 0.138, 0.38, 0.115, 0.3, 0.08, 0.2, 0.04, 0.1, 0, 0.02], 64), m.body, 'cone');
    var prof = [[0, 0], [0.004, 0.012], [0.1, 0.05], [0.2, 0.09], [0.3, 0.125], [0.37, 0.15]], rAt = function (y) { for (var q = 1; q < prof.length; q++) if (y <= prof[q][0]) { var a = prof[q - 1], b = prof[q]; return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]); } return 0.15; };
    var helix = function (a0, nm) { var pts = []; for (var i = 0; i <= 40; i++) { var k = i / 40, y = 0.05 + k * 0.3, r = rAt(y) + 0.004, a = a0 + k * PI * 2.1; pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); } return M(KIT.tube(pts, 0.0105, 140), stripeMat, nm); };
    var rim = M(new T.TorusGeometry(0.146, 0.013, 14, 80), m.goldm, 'foilRim', [0, 0.378, 0], [PI / 2, 0, 0]);
    var knob = M(new T.SphereGeometry(0.026, 24, 16), m.accent, 'knob', [0, 0.008, 0]);
    var inside = M(new T.CircleGeometry(0.118, 40), m.dark, 'inside', [0, 0.3, 0], [-PI / 2, 0, 0]);
    // three curly streamers already peeking out at rest, so it reads as a popper at 120 px
    var curls = [[[0, 0.33, 0], [0.03, 0.42, 0.02], [0.075, 0.47, 0], [0.05, 0.53, -0.03], [0.095, 0.56, -0.01], [0.13, 0.6, 0.02]], [[0, 0.33, 0], [-0.035, 0.41, 0.01], [-0.075, 0.45, 0.03], [-0.06, 0.51, 0], [-0.105, 0.54, 0.01]], [[0, 0.33, 0.01], [0.005, 0.43, 0.045], [0.03, 0.49, 0.07], [-0.005, 0.54, 0.05], [0.015, 0.61, 0.04]]];
    var sMats = [m.amber, m.blue, m.white], streamers = grp('streamers', curls.map(function (c, i) { return M(KIT.tube(c, 0.0105, 80), sMats[i], 'streamer' + (i + 1)); }));
    var aim = grp('aim', [cone, helix(0, 'stripe1'), helix(PI * 2 / 3, 'stripe2'), helix(PI * 4 / 3, 'stripe3'), rim, knob, inside, streamers], [-0.1, 0.06, 0]); aim.rotation.z = -0.5;
    // 30 confetti pieces in five glossy colours (double-sided so they never vanish mid-spin), seeded directions
    var cols = [0xFFC23D, 0x3F7EF6, 0xF7F4EF, fin.glow, 0x2FD3CB], cm = cols.map(function (c, i) { return KIT.gloss(c, { side: T.DoubleSide, roughness: 0.3 }, 'confetti' + (i + 1)); });
    var rr = rng(77), pg = new T.PlaneGeometry(0.042, 0.024), bits = [], ax = Math.sin(0.5), ay = Math.cos(0.5);
    for (var i2 = 0; i2 < 30; i2++) { var b = M(pg, cm[i2 % 5], 'confetti' + (i2 + 1)), dx = ax + (rr() - 0.5) * 1.1, dy = ay + (rr() - 0.5) * 1.0, dz = (rr() - 0.5) * 1.1, dl = Math.hypot(dx, dy, dz); b.userData = { dx: dx / dl, dy: dy / dl, dz: dz / dl, v: 0.55 + rr() * 0.6, spin: (rr() - 0.5) * 8 }; b.visible = false; bits.push(b); }
    return { root: grp('popper', [aim].concat(bits)), aim: aim, streamers: streamers, bits: bits, mouth: [0.082, 0.394, 0] };
  }, function (p, P, K, t) {
    // beats: squeeze + tilt back 0–0.30 · snap + pop 0.30–0.36 · burst 0.34–0.50 · recoil and settle 0.36–0.80 · streamers retract 0.78–1
    var g = P.aim, tilt = E.io(seg(p, 0.04, 0.3)) * (1 - E.out(seg(p, 0.3, 0.36)));
    g.rotation.z = -0.5 + tilt * 0.22 - bump(p, 0.34, 0.6) * 0.16 + wob(p, 0.5, 0.95, 3) * 0.06;
    var sqz = bump(p, 0, 0.32) * (1 - seg(p, 0.3, 0.34)) * 0.06; g.scale.set(1 + sqz * 0.5, 1 - sqz, 1 + sqz * 0.5);
    g.position.x += Math.sin(t * 60) * 0.003 * bump(p, 0.18, 0.32);
    var burst = E.out(seg(p, 0.34, 0.5)) * (1 - E.io(seg(p, 0.78, 1))); P.streamers.scale.setScalar(1 + burst * 0.45); P.streamers.position.y += burst * 0.04;
    var age = (p - 0.34) * 2.6, fade = 1 - seg(p, 0.86, 0.98), M0 = P.mouth;
    if (age > 0 && fade > 0) P.bits.forEach(function (b) { var d = b.userData, k = d.v * age / (1 + 0.8 * age), y = M0[1] + d.dy * k - 0.45 * age * age; b.visible = true;
      b.position.set(M0[0] + d.dx * k, Math.max(0.006, y), M0[2] + d.dz * k); if (y <= 0.006) b.rotation.set(-PI / 2, 0, d.spin); else b.rotation.set(d.spin * age * 6, d.spin * age * 4, d.spin); b.scale.setScalar(Math.max(0.001, fade)); });
    K.sparkAt(p, 0.34, M0); K.ringAt(seg(p, 0.34, 0.7), 0.5, true, M0); K.haloAt(bump(p, 0.32, 0.6) * 0.8, M0);
  }, [0.52, 0.34, 0.12]);
  F('pricetag', 'Price tag', 'marketing', 'price offer sale discount pricing plan', 'Swings', function (m) {
    var tag = M(ext(path([-0.2, 0.12, 0.12, 0.12, 0.24, 0, 0.12, -0.12, -0.2, -0.12]), 0.035, 0.012), m.body, 'tag');
    var hole = M(new T.TorusGeometry(0.03, 0.01, 10, 24), m.accent, 'eyelet', [0.13, 0, 0.022]);
    var str = M(new T.TorusGeometry(0.08, 0.007, 8, 40, PI), m.dark, 'string', [0.13, 0.0, 0.0], [0, 0, 0]);
    var sw = grp('swing', [tag, hole, str], [0, 0.34, 0]); sw.rotation.z = 0.15;
    return { root: grp('pricetag', [sw]), swing: sw };
  }, function (p, P) { P.swing.rotation.z = 0.15 + wob(p, 0.1, 0.95, 5) * 0.4; });
  // Spotlight: a theatre lantern (lacquered can, cooling fins, barn doors, a glowing lens) in a satin yoke on a tripod.
  // It pans away, swings back to its mark with an overshoot and lights: a soft beam and a glow on the lens.
  F('spotlight', 'Spotlight', 'marketing', 'feature highlight focus reveal stage show premiere launch', 'Lights up', function (m) {
    var X = KIT, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox;
    var legs = [0, 2.09, 4.19].map(function (a) { return M(X.tube([[0, 0.36, 0], [Math.sin(a + 0.4) * 0.26, 0, Math.cos(a + 0.4) * 0.26]], 0.013, 4), m.dark, 'tripodLeg'); });
    var hub = M(X.cyl(0.032, 0.032, 0.05, 20), m.dark, 'hub', [0, 0.36, 0]);
    var pole = M(X.cyl(0.015, 0.017, 0.22, 16), m.satin, 'pole', [0, 0.47, 0]);
    var can = M(X.cyl(0.13, 0.118, 0.36, 56), m.body, 'can', [0, 0, -0.02], [PI / 2, 0, 0]);
    var back = M(X.cyl(0.098, 0.118, 0.06, 40), m.dark, 'backCap', [0, 0, -0.22], [PI / 2, 0, 0]);
    var fins = []; for (var i = 0; i < 5; i++) fins.push(M(rbox(0.012, 0.05, 0.22, 0.004), m.dark, 'coolingFin', [-0.06 + i * 0.03, 0.135, -0.03]));
    var bezel = M(X.tor(0.13, 0.02, null, 14, 64), m.dark, 'frontBezel', [0, 0, 0.162]);
    var lensM = X.lamp(0xFFE7B0, 0.7, 'lens');
    var lens = M(X.cyl(0.112, 0.112, 0.012, 48), lensM, 'lens', [0, 0, 0.16], [PI / 2, 0, 0]);
    var doorT = grp('barnDoorTop', [M(rbox(0.26, 0.11, 0.008, 0.01), m.dark, 'barnDoor', [0, 0.055, 0])], [0, 0.13, 0.172]); doorT.rotation.x = 0.55;
    var doorB = grp('barnDoorBottom', [M(rbox(0.26, 0.11, 0.008, 0.01), m.dark, 'barnDoor', [0, -0.055, 0])], [0, -0.13, 0.172]); doorB.rotation.x = -0.55;
    // Beam: an open cone with an alpha gradient and normal blending, so it shows on the light paper (guide 6.4).
    var beamTex = X.canvasTex(8, 256, function (x, w, h) { var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#000'); g.addColorStop(0.1, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    var beamM = new T.MeshBasicMaterial({ color: 0xFFE2A6, alphaMap: beamTex, transparent: true, opacity: 0.14, depthWrite: false, side: T.DoubleSide, toneMapped: false }); beamM.name = 'beam';
    var beam = M(new T.CylinderGeometry(0.105, 0.34, 0.7, 40, 1, true), beamM, 'beam', [0, 0, 0.515], [-PI / 2, 0, 0]); beam.renderOrder = 4;
    var head = grp('head', [can, back].concat(fins, [bezel, lens, doorT, doorB, beam]), [0, 0.08, 0]); head.rotation.x = -0.32;
    var yoke = grp('yoke', [M(rbox(0.024, 0.2, 0.05, 0.01), m.satin, 'yokeArm', [-0.158, 0.08, 0]), M(rbox(0.024, 0.2, 0.05, 0.01), m.satin, 'yokeArm', [0.158, 0.08, 0]), M(rbox(0.34, 0.026, 0.05, 0.01), m.satin, 'yokeBar', [0, -0.012, 0]), M(X.cyl(0.022, 0.022, 0.34, 16), m.dark, 'tiltAxle', [0, 0.08, 0], [0, 0, PI / 2]), head], [0, 0.6, 0]);
    return { root: grp('spotlight', legs.concat([hub, pole, yoke])), yoke: yoke, head: head, lensM: lensM, beamM: beamM };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump;
    // 0–0.12 pans away (anticipation); 0.14–0.34 swings back to its mark; 0.34 on (one dip); 0.84–0.96 back to rest.
    var away = E.out(seg(p, 0, 0.12)) * (1 - E.back(seg(p, 0.14, 0.34), 1.6));
    P.yoke.rotation.y += -0.45 * away; P.head.rotation.x += 0.2 * away;
    var on = seg(p, 0.34, 0.36); if (p > 0.385 && p < 0.4) on = 0.35;
    var v = (p < 0.34 ? 0 : on) * (1 - E.io(seg(p, 0.84, 0.96)));
    P.lensM.emissiveIntensity = 0.7 + 3.4 * v; P.beamM.opacity = 0.14 + 0.5 * v;
    P.head.rotation.y += Math.sin(seg(p, 0.45, 0.84) * Math.PI * 2) * 0.07 * v;
    K.haloAt(v * 0.85, [0, 0.73, 0.15]); K.ringAt(seg(p, 0.36, 0.74), 0.45, true, [0, 0.73, 0.15]); K.sparkAt(p, 0.36, [0, 0.73, 0.17]);
  }, [0.48, 0.42, 0.06]);

  // ---- Data & growth
  F('barchart', 'Bar chart', 'data', 'growth chart metrics results kpi revenue analytics', 'Grows', function (m) {
    var base = M(rbox(0.86, 0.05, 0.36, 0.03), m.dark, 'base', [0, 0.025, 0]);
    var hs = [0.22, 0.34, 0.28, 0.5], bars = hs.map(function (h, i) { var b = M(rbox(0.15, h, 0.15, 0.03), i === 3 ? m.green : m.body, 'bar' + i, [-0.3 + i * 0.2, 0.05 + h / 2, 0]); b.userData.h = h; return b; });
    return { root: grp('barchart', [base].concat(bars)), bars: bars };
  }, function (p, P, K) { P.bars.forEach(function (b, i) { var k = E.back(seg(p, 0.05 + i * 0.09, 0.3 + i * 0.09), 1.7); var drop = 1 - seg(p, 0, 0.05); var s = Math.max(0.02, drop + (1 - drop) * k); b.scale.y = s; b.position.y = 0.05 + b.userData.h * s / 2; }); K.sparkAt(p, 0.42, [0.3, 0.6, 0]); }, [0.54, 0.26, 0.2]);
  // Pie chart: a thick glossy pie of four bevelled slices (finish colour, white, gold, accent) with small gaps; the
  // biggest slice stands out toward the camera. The slices squash and pop up in turn, the biggest slides out and rises.
  F('piechart', 'Pie chart', 'data', 'share split segment market breakdown pie percent portion', 'Slices out', function (m) {
    var X = KIT, T = X.T, PI = X.PI, M = X.M, grp = X.grp, R = 0.34;
    var fr = [0.4, 0.27, 0.19, 0.14], mats = [m.body, m.white, m.goldm, m.accent], a0 = -PI / 2 - fr[0] * PI, slices = [], mids = [];
    fr.forEach(function (f, i) {
      var th = f * PI * 2, s = new T.Shape(), h = i === 0 ? 0.13 : 0.1;
      s.moveTo(0, 0); s.absarc(0, 0, R, a0, a0 + th, false); s.lineTo(0, 0);
      var g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 40 }); g.rotateX(-PI / 2);
      var mid = a0 + th / 2;   // shape (x, y) lies at world (x, -z) after the rotation
      slices.push(grp('slice' + i, [M(g, mats[i], 'slice')], [Math.cos(mid) * 0.014, 0.012, -Math.sin(mid) * 0.014])); mids.push(mid); a0 += th;
    });
    slices[0].position.x += Math.cos(mids[0]) * 0.07; slices[0].position.z += -Math.sin(mids[0]) * 0.07; slices[0].position.y += 0.03;
    return { root: grp('pieChart', slices), slices: slices, mids: mids };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump;
    var tuck = E.io(seg(p, 0.02, 0.12)), out = p < 0.13 ? 1 - tuck : E.back(seg(p, 0.38, 0.52), 1.6);
    P.slices.forEach(function (s, i) { var a = 0.12 + i * 0.06; s.scale.y = Math.max(0.02, p < 0.12 ? 1 - 0.6 * tuck : 0.4 + 0.6 * E.back(seg(p, a, a + 0.12), 1.8)); });
    var s0 = P.slices[0], md = P.mids[0], d = (out - 1) * 0.07;
    s0.position.x += Math.cos(md) * d; s0.position.z += -Math.sin(md) * d; s0.position.y += (out - 1) * 0.03 + 0.02 * bump(p, 0.4, 0.62);
    K.ringAt(seg(p, 0.4, 0.8), 0.5); K.sparkAt(p, 0.4, [0, 0.2, 0.28]); K.haloAt(bump(p, 0.38, 0.8) * 0.5, [0, 0.2, 0.25]);
  }, [0.44, 0.08, 0.62]);
  F('gauge', 'Gauge', 'data', 'speed performance score meter fast', 'Revs up', function (m) {
    var dial = M(new T.CylinderGeometry(0.34, 0.34, 0.06, 64, 1, false, PI / 2, PI), m.white, 'dial', [0, 0.1, 0], [PI / 2, 0, 0]);
    var zones = [[m.red, 0], [m.amber, 1], [m.green, 2]].map(function (z) { return M(new T.TorusGeometry(0.29, 0.022, 10, 40, PI / 3), z[0], 'zone' + z[1], [0, 0.1, 0.035], [0, 0, PI - (z[1] + 1) * PI / 3]); });
    var needle = M(rbox(0.26, 0.022, 0.02, 0.01), m.dark, 'needle', [0.12, 0, 0]), hub = M(new T.CylinderGeometry(0.04, 0.04, 0.04, 24), m.accent, 'hub', [0, 0.1, 0.05], [PI / 2, 0, 0]);
    var piv = grp('pivot', [needle], [0, 0.1, 0.05]);
    var rim = M(rbox(0.74, 0.06, 0.12, 0.03), m.body, 'base', [0, 0.06, 0]);
    return { root: grp('gauge', [rim, dial, piv, hub].concat(zones)), pivot: piv };
  }, function (p, P) { var k = E.back(seg(p, 0.15, 0.45), 1.3); P.pivot.rotation.z = PI * 0.92 - PI * 0.8 * k + Math.sin(p * 70) * 0.012 * seg(p, 0.4, 0.6) * (1 - seg(p, 0.6, 0.8)); }, [0.44, 0.22, 0.05]);
  F('funnel', 'Funnel', 'data', 'conversion pipeline leads sales funnel', 'Converts', function (m) {
    var f = M(lathe([0.06, 0.0, 0.07, 0.12, 0.3, 0.46, 0.3, 0.5, 0.28, 0.5, 0.05, 0.14, 0.04, 0.0]), m.body, 'funnel', [0, 0.06, 0]);
    var balls = [m.blue, m.amber, m.green].map(function (mt, i) { return M(new T.SphereGeometry(0.05, 24, 16), mt, 'lead' + i, [0, 0.8, 0]); });
    var cup = M(new T.CylinderGeometry(0.09, 0.08, 0.06, 32), m.accent, 'cup', [0, 0.03, 0]);
    return { root: grp('funnel', [f, cup].concat(balls)), balls: balls };
  }, function (p, P) { P.balls.forEach(function (b, i) { var k = seg(p, 0.08 + i * 0.12, 0.42 + i * 0.12); b.visible = k > 0 && k < 1; b.position.set(Math.sin(k * 9 + i) * 0.18 * (1 - k), 0.75 - 0.72 * E.in(k), Math.cos(k * 9 + i) * 0.18 * (1 - k)); }); }, [0.54, 0.34, 0.25]);
  F('database', 'Database', 'data', 'data storage server records sql backend', 'Stacks', function (m) {
    var disks = [0, 1, 2].map(function (i) { var d = M(new T.CylinderGeometry(0.26, 0.26, 0.14, 56), i === 2 ? m.body : m.detail, 'disk' + i, [0, 0.08 + i * 0.16, 0]); var band = M(new T.TorusGeometry(0.26, 0.01, 8, 56), m.accent, 'band' + i, [0, 0.08 + i * 0.16 + 0.07, 0], [PI / 2, 0, 0]); return grp('level' + i, [d, band]); });
    return { root: grp('database', disks), levels: disks };
  }, function (p, P) { P.levels.forEach(function (l, i) { var k = E.back(seg(p, i * 0.12, 0.25 + i * 0.12), 1.5), drop = 1 - seg(p, 0, 0.04); l.position.y = (1 - (drop + (1 - drop) * k)) * 0.4; l.scale.setScalar(Math.max(0.01, drop + (1 - drop) * k)); }); });
  F('cloud', 'Cloud', 'data', 'cloud sync upload saas backup online', 'Syncs', function (m) {
    var puffs = [[0, 0.36, 0.17], [-0.17, 0.3, 0.12], [0.17, 0.3, 0.13], [-0.07, 0.24, 0.13], [0.08, 0.24, 0.13]].map(function (c, i) { return M(new T.SphereGeometry(c[2], 36, 24), m.white, 'puff' + i, [c[0], c[1], 0]); });
    var arrow = M(ext(path([0, 0.09, 0.07, 0.01, 0.025, 0.01, 0.025, -0.08, -0.025, -0.08, -0.025, 0.01, -0.07, 0.01]), 0.03, 0.008), m.body, 'arrow', [0, 0.3, 0.17]);
    return { root: grp('cloud', puffs.concat([arrow])), arrow: arrow };
  }, function (p, P) { var k = seg(p, 0.2, 0.6); P.arrow.position.y = 0.26 + 0.1 * E.io(k % 1); P.arrow.material.opacity = 1; P.root.position.y = Math.sin(p * PI * 2) * 0.02; });
  F('coins', 'Coin stack', 'data', 'money revenue savings price finance pay', 'Stacks up', function (m) {
    var coins = []; for (var i = 0; i < 5; i++) coins.push(M(new T.CylinderGeometry(0.16, 0.16, 0.045, 48), m.goldSatin, 'coin' + i, [0, 0.025 + i * 0.05, 0]));
    var top = M(new T.CylinderGeometry(0.16, 0.16, 0.045, 48), m.goldSatin, 'flip', [0, 0.3, 0]);
    return { root: grp('coins', coins.concat([top])), coins: coins, top: top };
  }, function (p, P, K) { var drop = 1 - seg(p, 0, 0.03); P.coins.forEach(function (c, i) { var k = E.back(seg(p, 0.03 + i * 0.05, 0.15 + i * 0.05), 1.6); c.scale.setScalar(Math.max(0.01, drop + (1 - drop) * k)); }); var f = seg(p, 0.28, 0.5); P.top.position.y = 0.3 + bump(p, 0.28, 0.5) * 0.25; P.top.rotation.x = PI * 2 * E.io(f); K.sparkAt(p, 0.5, [0, 0.32, 0]); });
  F('magnet', 'Magnet', 'data', 'attract leads audience inbound pull acquisition', 'Attracts', function (m) {
    var u = M(new T.TorusGeometry(0.17, 0.065, 20, 48, PI), m.red, 'arc', [0, 0.38, 0]);
    var l = M(new T.CylinderGeometry(0.065, 0.065, 0.16, 32), m.red, 'legL', [-0.17, 0.3, 0]), r = M(new T.CylinderGeometry(0.065, 0.065, 0.16, 32), m.red, 'legR', [0.17, 0.3, 0]);
    var tl = M(new T.CylinderGeometry(0.066, 0.066, 0.07, 32), m.satin, 'tipL', [-0.17, 0.19, 0]), tr = M(new T.CylinderGeometry(0.066, 0.066, 0.07, 32), m.satin, 'tipR', [0.17, 0.19, 0]);
    var mag = grp('magnet', [u, l, r, tl, tr]); mag.rotation.x = PI; mag.position.y = 0.72;
    var dots = [0, 1, 2, 3].map(function (i) { return M(new T.SphereGeometry(0.035, 16, 12), [m.blue, m.amber, m.green, m.body][i], 'lead' + i); });
    return { root: grp('magnetSet', [mag].concat(dots)), dots: dots };
  }, function (p, P) { P.dots.forEach(function (d, i) { var a = i * PI / 2 + 0.6, k = E.in(seg(p, 0.15 + i * 0.06, 0.45 + i * 0.06)); d.position.set(Math.cos(a) * 0.42 * (1 - k), 0.12 + 0.28 * k, Math.sin(a) * 0.3 * (1 - k)); d.visible = p < 0.92; }); }, [0.58, 0.36, 0.1]);

  // ---- Training & enablement
  F('gradcap', 'Graduation cap', 'training', 'course training learn education certificate onboarding', 'Tossed', function (m) {
    var board = M(rbox(0.5, 0.03, 0.5, 0.02), m.dark, 'board', [0, 0.25, 0], [0, PI / 4, 0]);
    var cap = M(new T.CylinderGeometry(0.17, 0.19, 0.14, 40), m.dark, 'cap', [0, 0.17, 0]);
    var button = M(new T.SphereGeometry(0.02, 12, 10), m.accent, 'button', [0, 0.27, 0]);
    var tassel = M(new T.CylinderGeometry(0.008, 0.008, 0.2, 8), m.goldm, 'cord', [0.2, 0.17, 0]), tip = M(new T.CylinderGeometry(0.02, 0.03, 0.06, 12), m.goldm, 'tassel', [0.2, 0.06, 0]);
    var c = grp('capSet', [cap, board, button, tassel, tip]);
    return { root: grp('gradcap', [c]), c: c };
  }, function (p, P, K) { var up = seg(p, 0.1, 0.62), y = Math.sin(up * PI) * 0.45; P.c.position.y = y; P.c.rotation.y = PI * 2 * E.io(up); P.c.rotation.z = Math.sin(up * PI) * 0.3; K.shadowAt(y); K.confettiAt(p, 0.62, 0.5); }, [0.56, 0.36, 0.1]);
  // 28 ─ Book: a hardcover standing up, a gold frame and star on the cover, a page block with printed edges. The cover
  // cracks, swings open with an overshoot, two pages fan after it and warm light spills out; it closes to the hero frame.
  F('book', 'Book', 'training', 'guide docs manual knowledge learn handbook read study', 'Opens', function (m) {
    var X = KIT, T = X.T, PI = X.PI, M = X.M, grp = X.grp, rbox = X.rbox, W = 0.42, Hh = 0.56, y0 = Hh / 2 + 0.006;
    var pagesM = X.gloss(0xFBF7EF, { roughness: 0.55, clearcoat: 0.2 }, 'pages');
    var back = M(rbox(W, Hh, 0.022, 0.02), m.body, 'backCover', [0, y0, -0.062]);
    var block = M(rbox(W - 0.03, Hh - 0.03, 0.1, 0.008), pagesM, 'pageBlock', [0.012, y0, -0.004]);
    var edgeTex = X.canvasTex(64, 256, function (x, w, h) { x.fillStyle = '#FBF7EF'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(150,128,96,0.35)'; for (var i = 2; i < w; i += 3) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } });
    var edgeM = new T.MeshStandardMaterial({ map: edgeTex, roughness: 0.7 }); edgeM.name = 'pageEdges';
    var edge = M(X.plane(0.096, Hh - 0.05), edgeM, 'foreEdge', [0.012 + (W - 0.03) / 2 + 0.001, y0, -0.004], [0, PI / 2, 0]);
    var pageTex = X.canvasTex(256, 340, function (x, w, h) { x.fillStyle = '#FBF7EF'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(30,34,48,0.5)'; x.fillRect(28, 30, 130, 14); x.fillStyle = 'rgba(30,34,48,0.22)'; for (var i = 0; i < 11; i++) x.fillRect(28, 70 + i * 22, i % 4 === 3 ? 120 : 196, 7); });
    var pageM = new T.MeshStandardMaterial({ map: pageTex, roughness: 0.7 }); pageM.name = 'printedPage';
    var firstPage = M(X.plane(W - 0.07, Hh - 0.07), pageM, 'firstPage', [0.016, y0, 0.0468]);
    var spine = M(new T.CylinderGeometry(0.078, 0.078, Hh, 40, 1, false, PI, PI), m.body, 'spine', [-W / 2 + 0.01, y0, 0]);
    // Front cover on its hinge at the spine: endpaper inside; gold frame, star and title bars outside.
    var cx = W / 2 - 0.01, kids = [M(rbox(W, Hh, 0.022, 0.02), m.body, 'frontCover', [cx, 0, 0]), M(X.plane(W - 0.04, Hh - 0.04), pagesM, 'endpaper', [cx, 0, -0.0115], [0, PI, 0])];
    [[0, 0.22, W - 0.1, 0.012], [0, -0.22, W - 0.1, 0.012], [-(W - 0.1) / 2, 0, 0.012, 0.452], [(W - 0.1) / 2, 0, 0.012, 0.452]].forEach(function (b) { kids.push(M(rbox(b[2], b[3], 0.006, 0.004), m.goldm, 'coverFrame', [cx + b[0], b[1], 0.013])); });
    var st = new T.Shape(); for (var i = 0; i < 10; i++) { var a = PI / 2 + i * PI / 5, r = i % 2 ? 0.026 : 0.062; if (i) st.lineTo(Math.cos(a) * r, Math.sin(a) * r); else st.moveTo(Math.cos(a) * r, Math.sin(a) * r); } st.closePath();
    kids.push(M(new T.ExtrudeGeometry(st, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 }), m.goldm, 'coverStar', [cx, 0.07, 0.011]));
    kids.push(M(rbox(0.18, 0.016, 0.005, 0.008), m.goldm, 'titleBar', [cx, -0.04, 0.013]), M(rbox(0.12, 0.012, 0.005, 0.006), m.goldm, 'subtitleBar', [cx, -0.075, 0.013]));
    var hinge = grp('coverHinge', kids, [-W / 2 + 0.01, y0, 0.0665]);
    var leaf = function (n) { return grp('pageHinge', [M(rbox(W - 0.05, Hh - 0.05, 0.004, 0.006), pagesM, 'page', [(W - 0.05) / 2 + 0.006, 0, 0])], [-W / 2 + 0.02, y0, 0.0485 + n * 0.004]); };
    var page1 = leaf(0), page2 = leaf(1);
    var glowM = new T.SpriteMaterial({ map: X.radialTex('rgba(255,226,170,0.95)', 'rgba(255,210,140,0)'), transparent: true, depthWrite: false, opacity: 0 }); glowM.name = 'pageGlow';
    var glow = new T.Sprite(glowM); glow.name = 'pageGlow'; glow.position.set(0.03, y0, 0.12); glow.scale.setScalar(0.55);
    return { root: grp('book', [back, block, edge, firstPage, spine, page1, page2, hinge, glow]), hinge: hinge, page1: page1, page2: page2, glowM: glowM };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump;
    var open = E.back(seg(p, 0.14, 0.42), 1.3) * (1 - E.io(seg(p, 0.8, 1)));
    P.hinge.rotation.y -= 0.12 * bump(p, 0, 0.16) + open * 1.95;
    P.page1.rotation.y -= E.back(seg(p, 0.24, 0.5), 1.4) * (1 - E.io(seg(p, 0.74, 0.94))) * 1.3;
    P.page2.rotation.y -= E.back(seg(p, 0.3, 0.56), 1.4) * (1 - E.io(seg(p, 0.72, 0.92))) * 0.75;
    var light = bump(p, 0.38, 0.86); P.glowM.opacity = 0.85 * light;
    K.haloAt(light * 0.8, [0.03, 0.3, 0.12]); K.sparkAt(p, 0.42, [0.05, 0.36, 0.14]); K.ringAt(seg(p, 0.42, 0.8), 0.55, true, [0.02, 0.3, 0.1]);
  }, [0.46, 0.3, 0.08]);
  // 29 ─ Light bulb: a classic pear bulb (clear glass, a coiled filament on two support wires, a lacquered collar, a satin
  // screw base). It twists into its socket, flickers on twice and floods with warm light, then rests on a soft glow.
  F('bulb', 'Light bulb', 'training', 'idea insight tip lightbulb aha innovation bright eureka', 'Lights up', function (m) {
    var X = KIT, T = X.T, PI = X.PI, M = X.M;
    // Glass profile: a Hermite neck-to-shoulder blend that meets the globe at the globe's own slope, so it never facets.
    var cy = 0.565, R = 0.2, a0 = Math.asin((0.46 - cy) / R), x1 = R * Math.cos(a0), m1 = -Math.tan(a0) * 0.16, pts = [];
    for (var i = 0; i <= 12; i++) { var u = i / 12, u2 = u * u, u3 = u2 * u; pts.push(0.084 * (2 * u3 - 3 * u2 + 1) + x1 * (-2 * u3 + 3 * u2) + m1 * (u3 - u2), 0.3 + 0.16 * u); }
    for (var j = 1; j <= 30; j++) { var a = a0 + (PI / 2 - a0) * j / 30; pts.push(Math.max(0.0001, R * Math.cos(a)), cy + R * Math.sin(a)); }
    var glass = M(X.lathe(pts, 72), m.glass, 'glassEnvelope'); glass.renderOrder = 3;
    var stem = M(X.lathe([0.03, 0.3, 0.027, 0.36, 0.016, 0.41, 0.01, 0.43, 0.0001, 0.436], 32), m.glass, 'glassStem'); stem.renderOrder = 2;
    var wireL = M(X.tube([[-0.008, 0.425, 0], [-0.03, 0.468, 0.004], [-0.066, 0.505, 0]], 0.0045, 16), m.satin, 'supportWire');
    var wireR = M(X.tube([[0.008, 0.425, 0], [0.03, 0.468, 0.004], [0.066, 0.505, 0]], 0.0045, 16), m.satin, 'supportWire');
    // Coiled filament: a helix wound along a shallow arch between the two wires (normal in the arch plane, binormal +Z).
    var coil = [], N = 260;
    for (var k = 0; k <= N; k++) {
      var s = k / N, bx = -0.066 + 0.132 * s, by = 0.505 + 0.04 * Math.sin(PI * s), tx = 0.132, ty = 0.04 * PI * Math.cos(PI * s), tl = Math.sqrt(tx * tx + ty * ty), th = s * 24 * PI, rc = 0.011;
      coil.push(new T.Vector3(bx - ty / tl * rc * Math.cos(th), by + tx / tl * rc * Math.cos(th), rc * Math.sin(th)));
    }
    var filM = X.lamp(0xFFA43A, 1.6, 'filament');
    var fil = M(new T.TubeGeometry(new T.CatmullRomCurve3(coil), 560, 0.0046, 6, false), filM, 'filament');
    // Warm light: a fill inside the glass and a halo behind it, both warm (normal blending, so they show on paper).
    var fillM = X.flat(0xFFE2A8, { transparent: true, opacity: 0, depthWrite: false }, 'warmFill');
    var fill = M(X.sph(0.185, 40, 28), fillM, 'warmFill', [0, 0.565, 0]); fill.renderOrder = 2;
    var haloM = new T.SpriteMaterial({ map: X.radialTex('rgba(255,206,120,0.9)', 'rgba(255,190,100,0)'), transparent: true, depthWrite: false, opacity: 0 }); haloM.name = 'warmHalo';
    var halo = new T.Sprite(haloM); halo.name = 'warmHalo'; halo.position.set(0, 0.56, -0.12); halo.scale.setScalar(1.05);
    var glowM = new T.SpriteMaterial({ map: X.radialTex('rgba(255,222,160,0.95)', 'rgba(255,196,110,0)'), transparent: true, depthWrite: false, opacity: 0.05 }); glowM.name = 'bulbGlow';   // the bright core of the light, right round the coil
    var glow = new T.Sprite(glowM); glow.name = 'bulbGlow'; glow.position.set(0, 0.55, 0); glow.scale.setScalar(0.64); glow.renderOrder = 4;
    var collar = M(X.cyl(0.091, 0.087, 0.036, 56), m.body, 'collar', [0, 0.288, 0]);
    var trim = M(X.tor(0.089, 0.006, null, 10, 56), m.goldm, 'collarTrim', [0, 0.306, 0], [PI / 2, 0, 0]);
    // Screw base: four threads as a sine on the lathe profile (satin metal), a black glass insulator, a brass contact.
    var sp = [0.07, 0.106];
    for (var q = 0; q <= 40; q++) { var y = 0.112 + q * 0.004; sp.push(0.0835 + 0.0075 * Math.sin(2 * PI * (y - 0.112) / 0.04), y); }
    var screw = M(X.lathe(sp, 64), m.satin, 'screwBase');
    var insul = M(X.lathe([0.0001, 0.07, 0.046, 0.072, 0.066, 0.09, 0.072, 0.108], 48), m.dark, 'insulator');
    var contact = M(X.lathe([0.0001, 0.05, 0.022, 0.052, 0.032, 0.062, 0.034, 0.072], 32), m.goldm, 'contact');
    return { root: X.grp('bulb', [halo, contact, insul, screw, collar, trim, stem, wireL, wireR, fil, fill, glass, glow]), glass: glass, filM: filM, glowM: glowM, fillM: fillM, haloM: haloM };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump;
    // 0–0.18 a quarter twist down into the socket while the filament dims; 0.30 on, with two dips (never more than
    // three flashes a second); 0.42–0.82 full warm light; eases back to the resting glow by 1.
    var tw = bump(p, 0, 0.18); P.root.rotation.y += -0.55 * tw; P.root.position.y -= 0.018 * tw;
    var on = seg(p, 0.3, 0.33); if (p > 0.345 && p < 0.36) on = 0.25; if (p > 0.39 && p < 0.405) on = 0.55;
    var v = p < 0.3 ? 0 : on * (1 - E.io(seg(p, 0.82, 1))), dim = p < 0.3 ? 1 - 0.7 * seg(p, 0.1, 0.26) : 1;
    P.filM.emissiveIntensity = 1.6 * dim * (1 - v) + 5 * v;
    P.glowM.opacity = 0.08 + 0.7 * v; P.fillM.opacity = 0.42 * v; P.haloM.opacity = 0.85 * v;
    P.glass.scale.setScalar(1 + 0.022 * bump(p, 0.32, 0.52));
    K.sparkAt(p, 0.42, [0, 0.64, 0.06]);
  }, [0.42, 0.42, 0.06]);
  F('clipboard', 'Checklist', 'training', 'checklist tasks onboarding steps todo process sop', 'Checks off', function (m) {
    var board = M(rbox(0.5, 0.66, 0.03, 0.04), m.body, 'board', [0, 0.38, 0]);
    var paper = M(rbox(0.42, 0.54, 0.006, 0.01), m.white, 'paper', [0, 0.35, 0.02]);
    var clip = M(rbox(0.2, 0.08, 0.05, 0.02), m.accent, 'clip', [0, 0.69, 0.02]);
    var rows = [0, 1, 2].map(function (i) { var line = M(rbox(0.22, 0.025, 0.006, 0.01), m.satin, 'line' + i, [0.05, 0.53 - i * 0.15, 0.026]); var box = M(rbox(0.07, 0.07, 0.01, 0.015), m.detail, 'box' + i, [-0.13, 0.53 - i * 0.15, 0.027]); var chk = M(ext(path([-0.03, 0.0, -0.01, -0.025, 0.035, 0.03, 0.025, 0.04, -0.01, -0.005, -0.02, 0.01]), 0.012, 0.004), m.green, 'check' + i, [-0.13, 0.53 - i * 0.15, 0.04]); return grp('row' + i, [line, box, chk]); });
    var g = grp('tilt', [board, paper, clip].concat(rows)); g.rotation.x = -0.1;
    return { root: grp('clipboard', [g]), rows: rows };
  }, function (p, P) { var dr = 1 - seg(p, 0, 0.04); P.rows.forEach(function (r, i) { var c = r.children[2], k = E.back(seg(p, 0.15 + i * 0.13, 0.3 + i * 0.13), 2); c.scale.setScalar(Math.max(0.001, dr + (1 - dr) * k)); }); }, [0.52, 0.38, 0.05]);
  // 31 ─ Target: an enamel face (finish colour and white bands round a gold bullseye) in a lacquered rim, on a wooden
  // easel, an arrow in the gold. The arrow pulls back out of frame, flies in on an arc and hits dead centre: the board
  // shudders, the arrow quivers, a ring and sparks; it settles.
  F('target', 'Target', 'training', 'goal aim objective okr focus accuracy bullseye hit', 'Bullseye', function (m) {
    var X = KIT, T = X.T, PI = X.PI, M = X.M, grp = X.grp;
    var cB = '#' + m.body.color.getHexString(), cW = '#F7F4EF';
    var tex = X.canvasTex(512, 512, function (x, w) {
      var c = w / 2, R = c - 2, bands = [cW, cB, cW, cB, '#F0BA44'];
      for (var i = 0; i < 5; i++) { x.fillStyle = bands[i]; x.beginPath(); x.arc(c, c, R * (1 - i / 5), 0, PI * 2); x.fill(); x.strokeStyle = 'rgba(30,34,48,0.5)'; x.lineWidth = 3; x.stroke(); }
      x.strokeStyle = 'rgba(30,34,48,0.35)'; x.lineWidth = 2; [0.9, 0.7, 0.5, 0.3].forEach(function (f) { x.beginPath(); x.arc(c, c, R * f, 0, PI * 2); x.stroke(); });
    });
    var faceM = new T.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }); faceM.name = 'targetFace';
    var disc = new T.Mesh(X.cyl(0.3, 0.3, 0.07, 72), [m.body, faceM, m.body]); disc.name = 'targetDisc'; disc.rotation.x = PI / 2;
    var rim = M(X.tor(0.3, 0.037, null, 16, 96), m.body, 'rim');
    var bull = M(X.cyl(0.056, 0.058, 0.014, 48), m.goldm, 'bullseye', [0, 0, 0.041], [PI / 2, 0, 0]);
    // Arrow, built along +Z from its buried tip, turned to come in from the front right and above.
    var shaft = M(X.cyl(0.011, 0.011, 0.34, 14), m.dark, 'shaft', [0, 0, 0.14], [PI / 2, 0, 0]);
    var nock = M(X.cyl(0.011, 0.0095, 0.026, 14), m.goldm, 'nock', [0, 0, 0.318], [PI / 2, 0, 0]);
    var vs = new T.Shape(); vs.moveTo(0, 0.004); vs.lineTo(0.085, 0.004); vs.quadraticCurveTo(0.09, 0.042, 0.062, 0.044); vs.lineTo(0.018, 0.016); vs.closePath();
    var vg = new T.ExtrudeGeometry(vs, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1 }); vg.translate(0, 0, -0.0015);
    var vanes = [0, 1, 2].map(function (i) { var g = grp('vaneArm', [M(vg, m.goldm, 'vane', null, [0, -PI / 2, 0])], [0, 0, 0.225]); g.rotation.z = i * PI * 2 / 3 + 0.3; g.scale.setScalar(1.35); return g; });
    var slide = grp('arrowSlide', [shaft, nock].concat(vanes));
    var arrow = grp('arrow', [slide], [0.012, 0.008, 0.035]); arrow.rotation.set(-0.42, 0.95, 0);
    var board = grp('targetBoard', [disc, rim, bull, arrow], [0, 0.5, 0]); board.rotation.x = -0.1;
    var wood = X.gloss(0xC48A55, { roughness: 0.42, clearcoat: 0.5 }, 'wood');
    var legs = [[[-0.22, 0, 0], [-0.08, 0.72, -0.1]], [[0.22, 0, 0], [0.08, 0.72, -0.1]], [[0, 0, -0.32], [0, 0.66, -0.11]]].map(function (q) { return M(X.tube(q, 0.017, 4), wood, 'easelLeg'); });
    var tray = M(X.rbox(0.46, 0.028, 0.07, 0.012), wood, 'easelTray', [0, 0.183, 0.025]);
    return { root: grp('target', legs.concat([tray, board])), board: board, arrow: arrow, slide: slide };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
    // 0.02–0.14 the arrow slides back out along its own line; 0.18–0.38 it flies in on a small arc; 0.38 impact.
    var out = p < 0.38 ? (p < 0.14 ? E.in(seg(p, 0.02, 0.14)) : 1 - E.in(seg(p, 0.18, 0.38))) : 0;
    P.slide.position.z += out * 1.6; P.slide.position.y += out * (1 - out) * 0.3;
    P.arrow.visible = out < 0.9;
    var q = wob(p, 0.38, 0.74, 6); P.slide.rotation.x += q * 0.07; P.slide.rotation.y += q * 0.05;
    P.board.position.z -= 0.025 * bump(p, 0.37, 0.5); P.board.rotation.x += -0.05 * wob(p, 0.38, 0.64, 3);
    K.ringAt(seg(p, 0.38, 0.78), 0.5, true, [0, 0.5, 0.07]); K.sparkAt(p, 0.38, [0, 0.5, 0.09]); K.haloAt(bump(p, 0.36, 0.8) * 0.7, [0, 0.5, 0.05]);
  }, [0.46, 0.38, 0.06]);
  // 32 ─ Puzzle: two thick jigsaw pieces with real tabs and blanks. The right piece lifts away, swings back and clicks
  // in: both squash on contact, a ring and sparks at the seam, a short wobble.
  F('puzzle', 'Puzzle', 'training', 'integration fit solve connect partnership teamwork jigsaw', 'Clicks in', function (m) {
    var X = KIT, T = X.T, M = X.M, grp = X.grp, L = 0.3, h = L / 2, nw = 0.14, dN = 0.25, rN = 0.23;
    /** One edge from corner Pa to Pb (outward normal n): flat, a tab (+1) or a blank (-1), sampled densely. */
    function edge(Pa, Pb, n, type, out) {
      var dx = Pb[0] - Pa[0], dy = Pb[1] - Pa[1], at = function (a, b) { out.push(new T.Vector2(Pa[0] + dx * a + n[0] * b * L, Pa[1] + dy * a + n[1] * b * L)); };
      at(0, 0); if (!type) return;
      var b0 = dN - Math.sqrt(rN * rN - nw * nw), ps = Math.atan2(b0 - dN, -nw), pe = Math.atan2(b0 - dN, nw), sw = Math.PI * 2 - (pe - ps);
      at(0.5 - nw, 0);
      for (var i = 0; i <= 30; i++) { var ph = ps - sw * i / 30; at(0.5 + rN * Math.cos(ph), type * (dN + rN * Math.sin(ph))); }
      at(0.5 + nw, 0);
    }
    /** A piece from its four edge types [bottom, right, top, left], counter-clockwise. */
    function piece(types, mat, name) {
      var pts = [], C = [[-h, -h], [h, -h], [h, h], [-h, h]], N = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      for (var e = 0; e < 4; e++) edge(C[e], C[(e + 1) % 4], N[e], types[e], pts);
      var g = new T.ExtrudeGeometry(new T.Shape(pts), { depth: 0.064, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.011, bevelSegments: 4, curveSegments: 6 }); g.translate(0, 0, -0.032);
      return M(g, mat, name);
    }
    var a = grp('pieceA', [piece([-1, 1, 1, 0], m.body, 'pieceA')], [-0.15, 0.32, 0]);
    var b = grp('pieceB', [piece([0, 1, -1, -1], m.accent, 'pieceB')], [0.15, 0.32, 0]);
    var g = grp('puzzle', [a, b]); g.rotation.set(-0.12, 0, 0.04);
    return { root: g, a: a, b: b };
  }, function (p, P, K) {
    var X = KIT, E = X.E, seg = X.seg, bump = X.bump, wob = X.wob;
    var away = E.out(seg(p, 0.02, 0.15)) * (1 - E.in(seg(p, 0.18, 0.38)));
    P.b.position.x += 0.22 * away; P.b.position.y += 0.1 * away; P.b.position.z += 0.08 * away; P.b.rotation.z += -0.5 * away;
    var c = bump(p, 0.37, 0.48); P.a.scale.set(1 + 0.04 * c, 1 - 0.05 * c, 1); P.b.scale.set(1 + 0.04 * c, 1 - 0.05 * c, 1);
    P.root.rotation.z += wob(p, 0.4, 0.76, 3) * 0.03;
    K.ringAt(seg(p, 0.38, 0.78), 0.5, true, [0, 0.32, 0.06]); K.sparkAt(p, 0.38, [0, 0.34, 0.08]); K.haloAt(bump(p, 0.36, 0.8) * 0.6, [0, 0.32, 0.04]);
  }, [0.44, 0.32, 0.06]);
  F('key', 'Key', 'training', 'access unlock permission security login', 'Turns', function (m) {
    var bow = M(new T.TorusGeometry(0.1, 0.035, 16, 40), m.body, 'bow', [-0.22, 0, 0]);
    var shaft = M(new T.CylinderGeometry(0.025, 0.025, 0.42, 20), m.accent, 'shaft', [0.06, 0, 0], [0, 0, PI / 2]);
    var t1 = M(rbox(0.04, 0.08, 0.04, 0.01), m.accent, 'tooth1', [0.2, -0.05, 0]), t2 = M(rbox(0.04, 0.06, 0.04, 0.01), m.accent, 'tooth2', [0.12, -0.04, 0]);
    var k = grp('keyTurn', [bow, shaft, t1, t2], [0, 0.32, 0]);
    return { root: grp('key', [k]), k: k };
  }, function (p, P, K) { P.k.position.x = -0.12 * (1 - E.out(seg(p, 0.0, 0.3))) + 0.0; P.k.rotation.x = (PI / 2) * E.back(seg(p, 0.3, 0.55), 1.5) * (1 - E.io(seg(p, 0.82, 1))); K.sparkAt(p, 0.5, [0.25, 0.32, 0]); });
  F('padlock', 'Padlock', 'training', 'security privacy lock protect compliance unlock', 'Unlocks', function (m) {
    var body = M(rbox(0.4, 0.32, 0.14, 0.05), m.body, 'body', [0, 0.18, 0]);
    var hole = M(new T.CylinderGeometry(0.03, 0.03, 0.02, 20), m.dark, 'keyhole', [0, 0.19, 0.072], [PI / 2, 0, 0]);
    var arc = M(new T.TorusGeometry(0.12, 0.03, 16, 40, PI), m.accent, 'shackleArc', [0, 0.14, 0]), legL = M(new T.CylinderGeometry(0.03, 0.03, 0.14, 20), m.accent, 'legL', [-0.12, 0.07, 0]), legR = M(new T.CylinderGeometry(0.03, 0.03, 0.14, 20), m.accent, 'legR', [0.12, 0.07, 0]);
    var sh = grp('shackle', [arc, legL, legR], [0, 0.3, 0]);
    return { root: grp('padlock', [body, hole, sh]), sh: sh };
  }, function (p, P, K) { var up = E.back(seg(p, 0.2, 0.42), 1.8) * (1 - E.io(seg(p, 0.82, 1))); P.sh.position.y = 0.3 + up * 0.09; P.sh.rotation.y = up * 0.9; P.sh.position.x = up * 0.12 * 0; K.sparkAt(p, 0.42, [0, 0.45, 0]); });

  // ---- Internal comms
  F('calendar', 'Calendar', 'comms', 'date schedule event deadline plan launch day', 'Flips a page', function (m, K) {
    var dateTex = canvasTex(256, 256, function (x, w, h) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h); x.fillStyle = '#1E2230'; x.font = '700 120px ' + FONT; x.textAlign = 'center'; x.fillText('12', w / 2, h / 2 + 58); });
    var back = M(rbox(0.5, 0.5, 0.05, 0.05), m.white, 'board', [0, 0.3, 0]);
    var head = M(rbox(0.5, 0.12, 0.055, 0.04), m.body, 'header', [0, 0.5, 0.002]);
    var page = new T.Mesh(new T.PlaneGeometry(0.44, 0.36), new T.MeshStandardMaterial({ map: dateTex, roughness: 0.5 })); page.name = 'page'; page.position.set(0, -0.18, 0.001);
    var flip = grp('flip', [page], [0, 0.43, 0.03]);
    var rings = [-0.12, 0.12].map(function (x, i) { return M(new T.TorusGeometry(0.03, 0.009, 8, 24), m.accent, 'ring' + i, [x, 0.56, 0.0], [0, PI / 2, 0]); });
    return { root: grp('calendar', [back, head, flip].concat(rings)), flip: flip };
  }, function (p, P) { P.flip.rotation.x = -PI * 0.95 * E.io(seg(p, 0.2, 0.5)) * (1 - seg(p, 0.5, 0.52)); });
  F('chat', 'Chat bubble', 'comms', 'message comment reply conversation support dm', 'Types', function (m) {
    var s = rrect(0.6, 0.38, 0.14); var bub = M(ext(s, 0.12, 0.02), m.body, 'bubble', [0, 0.42, 0]);
    var tail = M(ext(path([-0.16, -0.18, -0.24, -0.3, -0.04, -0.18]), 0.1, 0.015), m.body, 'tail', [-0.14, 0.24, 0]);
    var dots = [-0.13, 0, 0.13].map(function (x, i) { return M(new T.SphereGeometry(0.038, 20, 14), m.white, 'dot' + i, [x, 0.42, 0.08]); });
    return { root: grp('chat', [bub, tail].concat(dots)), dots: dots };
  }, function (p, P) { P.dots.forEach(function (d, i) { d.position.y = 0.42 + Math.max(0, Math.sin((p * 3 - i * 0.18) * PI * 2)) * 0.04 * seg(p, 0.05, 0.15) * (1 - seg(p, 0.85, 1)); }); }, [0.5, 0.36, 0.08]);
  F('envelope', 'Envelope', 'comms', 'email newsletter mail invite announcement update', 'Opens', function (m, K) {
    var body = M(rbox(0.62, 0.4, 0.06, 0.03), m.body, 'body', [0, 0.2, 0]);
    var letter = M(rbox(0.5, 0.34, 0.01, 0.01), m.white, 'letter', [0, 0.22, -0.005]);
    var flapM = M(ext(path([-0.31, 0, 0.31, 0, 0, -0.22]), 0.012, 0.004), m.detail, 'flap'); flapM.position.set(0, -0.11, 0);
    var flap = grp('flapHinge', [flapM], [0, 0.4, 0.035]);
    return { root: grp('envelope', [letter, body, flap]), flap: flap, letter: letter };
  }, function (p, P) { var o = E.back(seg(p, 0.15, 0.4), 1.3); P.flap.rotation.x = -PI * 0.9 * o * (1 - E.io(seg(p, 0.85, 1))); var up = E.back(seg(p, 0.35, 0.6), 1.4) * (1 - E.io(seg(p, 0.78, 0.9))); P.letter.position.y = 0.22 + up * 0.22; P.letter.position.z = -0.005 + up * 0.02; });
  F('globe', 'Globe', 'comms', 'global world international language translate everyone', 'Spins', function (m) {
    var ball = M(new T.SphereGeometry(0.24, 56, 36), m.blue, 'globe', [0, 0, 0]);
    var land = [[0.3, 0.4, 0.11], [-1.2, 0.1, 0.09], [2.2, -0.3, 0.1], [1.0, -0.6, 0.07]].map(function (c, i) { var d = M(new T.SphereGeometry(c[2], 20, 14), m.green, 'land' + i); d.position.setFromSphericalCoords(0.2, PI / 2 - c[1], c[0]); d.scale.set(1, 0.6, 1); d.lookAt(0, 0, 0); return d; });
    var spin = grp('spin', [ball].concat(land), [0, 0.42, 0]); spin.rotation.z = 0.41;
    var arc = M(new T.TorusGeometry(0.29, 0.014, 10, 56, PI * 1.2), m.accent, 'meridian', [0, 0.42, 0], [0, PI / 2, -PI * 0.1]);
    var stem = M(new T.CylinderGeometry(0.02, 0.03, 0.12, 16), m.accent, 'stem', [0, 0.08, 0]), foot = M(new T.CylinderGeometry(0.13, 0.15, 0.03, 40), m.dark, 'foot', [0, 0.015, 0]);
    return { root: grp('globeSet', [foot, stem, arc, spin]), spin: spin };
  }, function (p, P, K, t) { P.spin.rotation.y = t * 0.4 + PI * 2 * E.io(seg(p, 0.1, 0.7)); });
  F('clock', 'Clock', 'comms', 'time deadline schedule hours fast turnaround', 'Ticks', function (m) {
    var face = M(new T.CylinderGeometry(0.3, 0.3, 0.06, 64), m.white, 'face', [0, 0, 0], [PI / 2, 0, 0]);
    var rim = M(new T.TorusGeometry(0.3, 0.035, 16, 64), m.body, 'rim');
    var ticks = []; for (var i = 0; i < 12; i++) { var tk = M(rbox(0.012, i % 3 ? 0.03 : 0.05, 0.01, 0.004), m.dark, 'tick' + i); tk.position.set(Math.sin(i * PI / 6) * 0.25, Math.cos(i * PI / 6) * 0.25, 0.032); tk.rotation.z = -i * PI / 6; ticks.push(tk); }
    var hh = M(rbox(0.024, 0.14, 0.012, 0.006), m.dark, 'hour', [0, 0.06, 0]), mh = M(rbox(0.016, 0.21, 0.012, 0.006), m.dark, 'minute', [0, 0.095, 0]);
    var hp = grp('hourPivot', [hh], [0, 0, 0.04]), mp = grp('minPivot', [mh], [0, 0, 0.048]);
    var g = grp('clockFace', [face, rim, hp, mp].concat(ticks), [0, 0.38, 0]);
    return { root: grp('clock', [g]), hp: hp, mp: mp };
  }, function (p, P) { P.mp.rotation.z = -PI * 2 * 2 * E.io(seg(p, 0.1, 0.7)) - 0.6; P.hp.rotation.z = -PI * 2 * E.io(seg(p, 0.1, 0.7)) / 6 - 2.1; });
  F('shield', 'Shield', 'comms', 'security trust safe protected verified policy compliance', 'Verifies', function (m) {
    var sp = new T.Shape(); sp.moveTo(0, 0.3); sp.bezierCurveTo(0.12, 0.25, 0.22, 0.24, 0.26, 0.24); sp.bezierCurveTo(0.26, 0.0, 0.2, -0.2, 0, -0.32); sp.bezierCurveTo(-0.2, -0.2, -0.26, 0.0, -0.26, 0.24); sp.bezierCurveTo(-0.22, 0.24, -0.12, 0.25, 0, 0.3);
    var sh = M(ext(sp, 0.08, 0.02), m.body, 'shield', [0, 0.36, 0]);
    var chk = M(ext(path([-0.1, 0.0, -0.035, -0.07, 0.11, 0.08, 0.08, 0.11, -0.035, 0.0, -0.07, 0.035]), 0.03, 0.008), m.green, 'check', [0, 0.36, 0.06]);
    return { root: grp('shieldSet', [sh, chk]), chk: chk };
  }, function (p, P, K) { var dr = 1 - seg(p, 0, 0.04); P.chk.scale.setScalar(Math.max(0.001, dr + (1 - dr) * E.back(seg(p, 0.28, 0.45), 2))); K.ringAt(seg(p, 0.4, 0.85), 0.5, true, [0, 0.36, 0.08]); });

  /* ---------------------------------------------------------------- the 860 kit objects
   * Generated from real assets, each one a distinct object:
   *   4 glyph forms (tile, coin, bubble, pin) × 160 curated icons from the product's icon set = 640
   *   5 devices × 16 product screens                                                           =  80
   *   62 badges (NEW, LIVE, STEP 1, Q4, 24/7…) × 2 forms (pill, seal)                          = 124
   *   16 keycaps (0–9 % $ + × ? !)                                                             =  16
   * The glyph is the icon's own SVG drawn into a texture, embossed over the glossy body. */
  var GLYPH_SKIP = /^(circle|square|minus|dots|dots-vertical|grip-vertical|menu-2|selector|caret-|chevron|chevrons|arrow-|arrows-|sort-|layout-sidebar)/;
  // Icons that only make sense as app chrome (filters, layout toggles, carets, spinners) are left out: they mean nothing in a video.
  var GLYPH_UNFIT = /^(adjustments|api$|command$|filter$|layout-|list-details|list-numbers|logout$|toggle-|square-|step-into|folder-symlink|external-link|copy|loader|circle-|edit$|eye-off|table$|layers-subtract|stack-2|selector|plus$|check$|checks$|x$|inds$|fill$|stroke$|corner-|undo$|skip$|shuffle$|player-stop$|at$|list$|brand-chrome$|paperclip$|hash$)/;
  function glyphNames() { var I = window.EQ_ICONS || {}; return Object.keys(I).filter(function (k) { return !/-filled$/.test(k) && !GLYPH_SKIP.test(k) && !GLYPH_UNFIT.test(k); }).sort().slice(0, 160); }
  var INK = { rose: '#FFFFFF', midnight: '#FFFFFF', ivory: '#1E2230', teal: '#0E2F2D', gold: '#2A1E05', cobalt: '#FFFFFF', violet: '#FFFFFF', coral: '#FFFFFF', emerald: '#FFFFFF', sunny: '#2A1E05' }, HEX = { rose: '#E8478F', midnight: '#1E2230', ivory: '#8A5A00', teal: '#138A84', gold: '#9C6E1E', cobalt: '#2E4FD8', violet: '#6D3FE0', coral: '#D9482B', emerald: '#0E7A52', sunny: '#9C6E00' };
  var glyphCache = {}, pendingRenders = [];
  // Replays renders that waited for a texture or a WinKraft file. A canvas that now shows another object (lists reuse
  // their canvases) is skipped, so a late texture never paints over the wrong tile.
  function flushPending() { var a = pendingRenders.splice(0); a.forEach(function (args) { var c = args[1]; if (c && c.dataset && c.dataset.oid && c.dataset.oid !== args[0]) return; try { render.apply(null, args); } catch (e) {} }); }
  /** The icon's SVG in a canvas texture (async: renders that need it are replayed once it has loaded). */
  function glyphTex(name, color) {
    var key = name + '|' + color; if (glyphCache[key]) return glyphCache[key];
    var tex = canvasTex(256, 256, function () {}); tex.ready = false; glyphCache[key] = tex;
    var svg = ''; try { svg = window.eqIconSvg ? window.eqIconSvg(name, 256, 1.75) : ''; } catch (e) {}
    if (!svg) { tex.ready = true; return tex; }
    svg = svg.replace(/currentColor/g, color); if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    var img = new Image(); img.onload = function () { var x = tex._x; x.clearRect(0, 0, 256, 256); x.drawImage(img, 26, 26, 204, 204); tex.needsUpdate = true; tex.ready = true; flushPending(); };
    img.onerror = function () { tex.ready = true; }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return tex;
  }
  function textTex(ch, color) { return canvasTex(256, 256, function (x, w) { x.fillStyle = color; x.font = '800 150px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, w / 2, w / 2 + 8); }); }
  function decal(tex, size, z, name) {
    var sh = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false })); sh.name = name + 'Shadow'; sh.position.set(0.006, -0.008, z - 0.0015);
    var gm = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); gm.name = name; gm.position.z = z; gm.renderOrder = 3;
    return grp(name + 'Decal', [sh, gm]);
  }
  /** Hero for kit objects: a quick wind-up, a full flip with overshoot, sparkle and a floor ring. */
  function kitAct(p, P, K) { var f = P.face; if (!f) return; var wind = bump(p, 0, 0.12); f.rotation.y = -wind * 0.25 + PI * 2 * E.back(seg(p, 0.12, 0.5), 1.2); f.position.y += bump(p, 0.12, 0.5) * 0.07; f.scale.setScalar(1 - wind * 0.05 + bump(p, 0.45, 0.6) * 0.04); K.sparkAt(p, 0.46); K.ringAt(seg(p, 0.44, 0.86), 0.5); }
  var KEYS = { '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', pct: '%', usd: '$', plus: '+', times: '\u00d7', q: '?', bang: '!' };
  var SCREEN_KINDS = ['dashboard', 'inbox', 'calendar', 'chat', 'analytics', 'kanban', 'checkout', 'settings', 'map', 'call', 'code', 'onboarding', 'video', 'timeline', 'feed', 'email'];
  var DEVICE_KINDS = ['laptop', 'phone', 'tablet', 'monitor', 'window'];
  // Badges for launches, ads, training and internal updates (62 labels × 2 forms).
  var BADGES = ['NEW', 'LIVE', 'BETA', 'PRO', 'FREE', 'SALE', 'HOT', 'SOON', 'AI', 'BEST', '#1', '2\u00d7', '3\u00d7', '10\u00d7', '24/7', '100%', '+38%', '\u221220%', '5\u2605', 'TOP 10', 'v2.0', 'Q1', 'Q2', 'Q3', 'Q4', 'OKR', 'KPI', 'ROI', 'SLA', 'FAQ', 'HOW-TO', 'TIP', 'STEP 1', 'STEP 2', 'STEP 3', 'STEP 4', 'DONE', 'PASS', 'FAIL', 'WIP', 'LAUNCH', 'DEMO', 'WEBINAR', 'UPDATE', 'RECAP', 'ALERT', 'SECURE', 'VERIFIED', 'ONBOARD', 'TRAINING', 'POLICY', 'TEAM', 'ALL-HANDS', 'WINS', 'GOALS', 'NEXT', 'Q&A', 'LEARN', 'QUIZ', 'SHIP', 'GROWTH', 'THANKS'];
  function slug(t) { return String(t).toLowerCase().replace(/\u00d7/g, 'x').replace(/\u2605/g, 'star').replace(/\u2212/g, 'minus').replace(/%/g, 'pct').replace(/\+/g, 'plus').replace(/#/g, 'no').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  var BADGE_BY = {}; BADGES.forEach(function (b) { BADGE_BY[slug(b)] = b; });
  function wordTex(text, color) { return canvasTex(512, 256, function (x, w, h) { var fs = 150; x.font = '800 ' + fs + 'px ' + FONT; while (x.measureText(text).width > w * 0.86 && fs > 40) { fs -= 6; x.font = '800 ' + fs + 'px ' + FONT; } x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 6); }); }
  function decalWH(tex, w, h, z, name) { var sh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false })); sh.name = name + 'Shadow'; sh.position.set(0.005, -0.007, z - 0.0015); var gm = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); gm.name = name; gm.position.z = z; gm.renderOrder = 3; return grp(name + 'Decal', [sh, gm]); }
  function sealShape(r, n, a) { var s2 = new T.Shape(); for (var i = 0; i <= n * 8; i++) { var t = i / (n * 8) * PI * 2, rr2 = r + Math.sin(t * n) * a, x = Math.cos(t) * rr2, y = Math.sin(t) * rr2; if (i) s2.lineTo(x, y); else s2.moveTo(x, y); } return s2; }
  var kitCache = {}, EXT = {};
  /** Collections that live in their own files register here: handler = { spec(id, arg) → spec, entries() → catalog rows }. */
  function extend(prefix, handler) {
    EXT[prefix] = handler; Object.keys(kitCache).forEach(function (k) { if (k.indexOf(prefix + '.') === 0) delete kitCache[k]; });
    buildCatalog(); flushPending(); try { window.dispatchEvent(new CustomEvent('sheroo3d:catalog')); } catch (e) {}
  }
  function kitSpec(id) {
    if (kitCache[id]) return kitCache[id];
    var dot = id.indexOf('.'); if (dot < 0) return null;
    var kind = id.slice(0, dot), arg = id.slice(dot + 1), spec = null;
    if (EXT[kind]) spec = EXT[kind].spec(id, arg) || null;
    else if (kind === 'gt') spec = { id: id, fit: [0.48, 0.36, 0.1], build: function (m, K, fin) { var tile = M(rbox(0.6, 0.6, 0.16, 0.17), m.body, 'tile'); var g = decal(glyphTex(arg, INK[fin.id]), 0.42, 0.0815, 'glyph'); var face = grp('face', [tile, g], [0, 0.36, 0]); return { root: grp('iconTile', [face]), face: face }; }, act: kitAct };
    else if (kind === 'gc') spec = { id: id, fit: [0.46, 0.36, 0.1], build: function (m, K, fin) { var disc = M(new T.CylinderGeometry(0.3, 0.3, 0.07, 64), m.body, 'coin', null, [PI / 2, 0, 0]); var rim = M(new T.TorusGeometry(0.3, 0.024, 16, 72), m.accent, 'rim'); var g = decal(glyphTex(arg, INK[fin.id]), 0.36, 0.0365, 'glyph'); var face = grp('face', [disc, rim, g], [0, 0.36, 0]); return { root: grp('iconCoin', [face]), face: face }; }, act: kitAct };
    else if (kind === 'gb') spec = { id: id, fit: [0.5, 0.36, 0.1], build: function (m, K, fin) { var b = M(ext(rrect(0.62, 0.48, 0.16), 0.13, 0.02), m.body, 'bubble'); var tail = M(ext(path([-0.2, -0.2, -0.27, -0.33, -0.06, -0.2]), 0.11, 0.016), m.body, 'tail', [-0.14, -0.22, 0]); var g = decal(glyphTex(arg, INK[fin.id]), 0.36, 0.088, 'glyph'); var face = grp('face', [b, tail, g], [0, 0.42, 0]); return { root: grp('iconBubble', [face]), face: face }; }, act: kitAct };
    else if (kind === 'gp') spec = { id: id, fit: [0.5, 0.36, 0.1], build: function (m, K, fin) { var pin = M(lathe([0, 0.0, 0.05, 0.08, 0.12, 0.2, 0.19, 0.32, 0.22, 0.44, 0.2, 0.56, 0.13, 0.64, 0, 0.67]), m.body, 'pin'); var disc = M(new T.CylinderGeometry(0.135, 0.135, 0.02, 48), m.white, 'disc', [0, 0.44, 0.205], [PI / 2, 0, 0]); var g = decal(glyphTex(arg, HEX[fin.id]), 0.2, 0.217, 'glyph'); g.position.y = 0.44; var face = grp('face', [pin, disc, g]); return { root: grp('iconPin', [face]), face: face }; },
      act: function (p, P, K) { var f = P.face, rise = seg(p, 0, 0.1), drop = E.in(seg(p, 0.1, 0.38)); f.position.y = p < 0.38 ? 0.32 * rise * (1 - drop) : 0; var imp = bump(p, 0.36, 0.48); f.scale.set(1 + imp * 0.1, 1 - imp * 0.14, 1 + imp * 0.1); K.shadowAt(f.position.y); K.ringAt(seg(p, 0.38, 0.85), 0.5); K.sparkAt(p, 0.4, [0, 0.45, 0.2]); } };
    else if (kind === 'kc') spec = { id: id, fit: [0.4, 0.14, 0.62], build: function (m, K, fin) { var base = M(rbox(0.46, 0.2, 0.46, 0.08), m.body, 'cap', [0, 0.1, 0]); var top = M(rbox(0.38, 0.05, 0.38, 0.07), m.white, 'dish', [0, 0.215, 0]); var g = decal(textTex(KEYS[arg] || '?', HEX[fin.id]), 0.36, 0, 'legend'); g.rotation.x = -PI / 2; g.position.y = 0.2415; var face = grp('face', [base, top, g]); return { root: grp('keycap', [face]), face: face }; },
      act: function (p, P, K) { var f = P.face, press = bump(p, 0.22, 0.42); f.position.y = -press * 0.06; f.scale.y = 1 - press * 0.08; K.ringAt(seg(p, 0.36, 0.8), 0.45); K.sparkAt(p, 0.4, [0, 0.3, 0]); } };
    else if (kind === 'bp') spec = { id: id, fit: [0.46, 0.3, 0.1], build: function (m, K, fin) { var pill = M(rbox(0.74, 0.28, 0.12, 0.14), m.body, 'pill'); var g = decalWH(wordTex(BADGE_BY[arg] || arg.toUpperCase(), INK[fin.id]), 0.64, 0.32, 0.0615, 'label'); var face = grp('face', [pill, g], [0, 0.3, 0]); return { root: grp('badgePill', [face]), face: face }; }, act: kitAct };
    else if (kind === 'bs') spec = { id: id, fit: [0.46, 0.36, 0.1], build: function (m, K, fin) { var seal = M(ext(sealShape(0.27, 16, 0.018), 0.07, 0.012), m.body, 'seal'); var ring = M(new T.TorusGeometry(0.215, 0.012, 12, 64), m.accent, 'ring', [0, 0, 0.046]); var g = decalWH(wordTex(BADGE_BY[arg] || arg.toUpperCase(), INK[fin.id]), 0.36, 0.18, 0.05, 'label'); var face = grp('face', [seal, ring, g], [0, 0.36, 0]); return { root: grp('badgeSeal', [face]), face: face }; }, act: kitAct };
    else if (kind === 'dv') { var parts = arg.split('.'), dev = FAM_BY[parts[0]]; if (dev) spec = { id: id, fit: dev.fit, build: dev.build, act: dev.act, screenKind: parts[1] }; }
    if (spec) kitCache[id] = spec; return spec;
  }
  /* screen painters for the device objects (12 kinds) */
  function rr(x, X, Y, W, H, r, c) { x.fillStyle = c; x.beginPath(); if (x.roundRect) x.roundRect(X, Y, W, H, r); else x.rect(X, Y, W, H); x.fill(); }
  var SCREENS = {
    dashboard: function (x, w, h, col) { paintScreen(x, w, h, {}, col); },
    inbox: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); for (var i = 0; i < 6; i++) { var y = 18 + i * 50; rr(x, 16, y, w - 32, 42, 10, i === 0 ? '#FFFFFF' : '#F3EEE8'); x.fillStyle = ['#E8478F', '#3F7EF6', '#2FD3CB', '#E9A028', '#8B6CFF', '#1FAA6E'][i]; x.beginPath(); x.arc(40, y + 21, 12, 0, 2 * PI); x.fill(); rr(x, 62, y + 12, 160 - i * 8, 8, 4, '#1E2230'); rr(x, 62, y + 26, 240, 6, 3, '#C9C3CF'); if (i < 2) { x.fillStyle = col; x.beginPath(); x.arc(w - 34, y + 21, 6, 0, 2 * PI); x.fill(); } } },
    calendar: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); rr(x, 16, 14, 140, 14, 6, '#1E2230'); for (var r = 0; r < 5; r++) for (var c = 0; c < 7; c++) { var X = 16 + c * 69, Y = 40 + r * 54; rr(x, X, Y, 62, 48, 8, '#FFFFFF'); if ((r * 7 + c) % 5 === 1) rr(x, X + 5, Y + 22, 52, 10, 4, [col, '#3F7EF6', '#2FD3CB'][(r + c) % 3]); } },
    chat: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); [[0, 220], [1, 180], [0, 260], [1, 140], [0, 200]].forEach(function (m, i) { var y = 20 + i * 58, X = m[0] ? w - 24 - m[1] : 24; rr(x, X, y, m[1], 44, 16, m[0] ? col : '#FFFFFF'); rr(x, X + 16, y + 14, m[1] - 50, 7, 3, m[0] ? 'rgba(255,255,255,.85)' : '#C9C3CF'); rr(x, X + 16, y + 26, m[1] - 90, 7, 3, m[0] ? 'rgba(255,255,255,.6)' : '#E3DDD6'); }); },
    analytics: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); [16, 180, 344].forEach(function (X, i) { rr(x, X, 16, 152, 62, 12, '#FFFFFF'); x.fillStyle = '#1E2230'; x.font = '700 22px ' + FONT; x.fillText(['48.2k', '7.1%', '2.4\u00d7'][i], X + 14, 54); }); rr(x, 16, 92, w - 32, 212, 14, '#FFFFFF'); x.strokeStyle = col; x.lineWidth = 5; x.beginPath(); [0.2, 0.32, 0.28, 0.46, 0.42, 0.6, 0.72, 0.68, 0.86].forEach(function (v, i) { var X = 36 + i * 54, Y = 284 - v * 170; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.stroke(); },
    kanban: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); for (var c = 0; c < 3; c++) { rr(x, 16 + c * 164, 16, 152, 288, 14, '#F1ECE6'); for (var i = 0; i < 3 - (c === 2 ? 1 : 0); i++) { rr(x, 26 + c * 164, 46 + i * 72, 132, 62, 10, '#FFFFFF'); rr(x, 38 + c * 164, 60 + i * 72, 80, 7, 3, '#1E2230'); rr(x, 38 + c * 164, 76 + i * 72, 40, 10, 5, [col, '#2FD3CB', '#E9A028'][c]); } } },
    checkout: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); rr(x, 16, 16, 230, 288, 16, '#FFFFFF'); rr(x, 32, 32, 198, 150, 12, '#F1ECE6'); rr(x, 32, 196, 140, 10, 5, '#1E2230'); x.fillStyle = '#1E2230'; x.font = '800 28px ' + FONT; x.fillText('$49', 32, 250); rr(x, 262, 16, 234, 288, 16, '#FFFFFF'); for (var i = 0; i < 3; i++) rr(x, 278, 40 + i * 50, 202, 36, 8, '#F3EEE8'); rr(x, 278, 236, 202, 48, 24, col); },
    settings: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); for (var i = 0; i < 5; i++) { var y = 20 + i * 58; rr(x, 16, y, w - 32, 48, 12, '#FFFFFF'); rr(x, 34, y + 20, 150 + (i % 2) * 60, 8, 4, '#1E2230'); var on = i % 3 !== 1; rr(x, w - 90, y + 12, 52, 26, 13, on ? col : '#D9D2CB'); x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(on ? w - 51 : w - 77, y + 25, 10, 0, 2 * PI); x.fill(); } },
    map: function (x, w, h, col) { x.fillStyle = '#EAF2E6'; x.fillRect(0, 0, w, h); x.strokeStyle = '#FFFFFF'; x.lineWidth = 14; [[0, 90, w, 140], [120, 0, 200, h], [0, 250, w, 220], [360, 0, 420, h]].forEach(function (l) { x.beginPath(); x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); x.stroke(); }); x.fillStyle = col; x.beginPath(); x.arc(300, 150, 22, PI, 0); x.lineTo(300, 200); x.closePath(); x.fill(); x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(300, 150, 8, 0, 2 * PI); x.fill(); },
    call: function (x, w, h, col) { x.fillStyle = '#16181F'; x.fillRect(0, 0, w, h); for (var i = 0; i < 4; i++) { var X = 12 + (i % 2) * 248, Y = 12 + Math.floor(i / 2) * 150; rr(x, X, Y, 240, 142, 12, ['#2B2F3A', '#30283A', '#263632', '#3A2F28'][i]); x.fillStyle = ['#F2C9A8', '#C99A78', '#E8B996', '#A87A5A'][i]; x.beginPath(); x.arc(X + 120, Y + 62, 30, 0, 2 * PI); x.fill(); rr(x, X + 80, Y + 96, 80, 36, 18, ['#3F7EF6', col, '#2FD3CB', '#E9A028'][i]); } },
    code: function (x, w, h, col) { x.fillStyle = '#16181F'; x.fillRect(0, 0, w, h); for (var i = 0; i < 12; i++) { var ind = [0, 1, 2, 2, 1, 1, 2, 3, 2, 1, 0, 0][i]; rr(x, 20, 18 + i * 24, 18, 8, 3, '#4A4F5C'); rr(x, 50 + ind * 22, 18 + i * 24, 60 + (i * 37) % 120, 8, 3, ['#8B6CFF', col, '#2FD3CB', '#E9A028', '#C9C3CF'][i % 5]); rr(x, 120 + ind * 22 + (i * 37) % 120, 18 + i * 24, 40 + (i * 53) % 90, 8, 3, '#C9C3CF'); } },
    video: function (x, w, h, col) { x.fillStyle = '#16181F'; x.fillRect(0, 0, w, h); rr(x, 40, 24, w - 80, 230, 14, '#2B2F3A'); x.fillStyle = '#FFFFFF'; x.beginPath(); x.moveTo(w / 2 - 22, 108); x.lineTo(w / 2 + 30, 139); x.lineTo(w / 2 - 22, 170); x.closePath(); x.fill(); rr(x, 40, 276, w - 80, 8, 4, '#4A4F5C'); rr(x, 40, 276, (w - 80) * 0.42, 8, 4, col); x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(40 + (w - 80) * 0.42, 280, 9, 0, 2 * PI); x.fill(); },
    timeline: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); rr(x, 16, 14, w - 32, 140, 12, '#16181F'); var tr = [[col, [0, 90], [100, 70], [180, 120], [310, 140]], ['#8B6CFF', [0, 200], [210, 160], [380, 70]], ['#2FD3CB', [20, 60], [90, 110], [220, 90], [330, 120]], ['#E9A028', [60, 50], [260, 60]]]; tr.forEach(function (t, i) { rr(x, 16, 170 + i * 34, 60, 24, 6, '#E3DDD6'); for (var j = 1; j < t.length; j++) rr(x, 84 + t[j][0], 170 + i * 34, t[j][1] - 6, 24, 6, t[0]); }); rr(x, 84 + 240, 160, 3, 146, 1, '#E23C46'); },
    feed: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); for (var i = 0; i < 2; i++) { var X = 16 + i * 246; rr(x, X, 16, 234, 288, 16, '#FFFFFF'); x.fillStyle = i ? '#3F7EF6' : col; x.beginPath(); x.arc(X + 26, 40, 12, 0, 2 * PI); x.fill(); rr(x, X + 46, 34, 90, 8, 4, '#1E2230'); rr(x, X + 12, 62, 210, 170, 12, i ? '#DCE7FB' : '#FBE1EE'); rr(x, X + 12, 246, 180, 8, 4, '#1E2230'); rr(x, X + 12, 262, 120, 7, 3, '#C9C3CF'); x.fillStyle = '#E23C46'; x.beginPath(); x.arc(X + 200, 286, 7, 0, 2 * PI); x.fill(); } },
    email: function (x, w, h, col) { x.fillStyle = '#F1ECE6'; x.fillRect(0, 0, w, h); rr(x, 96, 12, 320, 296, 14, '#FFFFFF'); rr(x, 96, 12, 320, 70, 14, col); rr(x, 120, 36, 140, 14, 7, '#FFFFFF'); rr(x, 120, 100, 260, 12, 6, '#1E2230'); for (var i = 0; i < 4; i++) rr(x, 120, 126 + i * 20, 270 - i * 30, 8, 4, '#C9C3CF'); rr(x, 120, 222, 140, 40, 20, col); rr(x, 120, 280, 200, 6, 3, '#E3DDD6'); },
    onboarding: function (x, w, h, col) { x.fillStyle = '#FBF8F4'; x.fillRect(0, 0, w, h); for (var i = 0; i < 4; i++) { x.fillStyle = i < 2 ? col : '#D9D2CB'; x.beginPath(); x.arc(110 + i * 100, 60, 16, 0, 2 * PI); x.fill(); if (i < 3) rr(x, 128 + i * 100, 57, 64, 6, 3, i < 1 ? col : '#D9D2CB'); } rr(x, 96, 110, 320, 16, 8, '#1E2230'); rr(x, 136, 140, 240, 10, 5, '#C9C3CF'); rr(x, 156, 220, 200, 52, 26, col); }
  };

  /* ---------------------------------------------------------------- catalog: 1,200 objects
   *    40 Sheroo models (5 finishes × 5 performances each, placed as family.finish.perf)
   *  + 300 WinKraft glossy objects (glossy/explainer-gl-*.js, rendered by the X3G engine)
   *  + 860 kit objects (above) */
  var TEAMS = { product: 'Product demos', marketing: 'Marketing launches', data: 'Data and growth', training: 'Training and enablement', comms: 'Internal communications', success: 'Customer success', icons: 'Icons and symbols', ideas: 'Ideas and metaphors' };
  var combos = {}, catalog = [], byId = {}, builtG = -1;
  FAM.forEach(function (f) { FINISHES.forEach(function (fin) { PERFS.forEach(function (pf) { var id = f.id + '.' + fin.id + '.' + pf.id; combos[id] = { id: id, place: id, name: f.name + ' \u00b7 ' + fin.name + ' \u00b7 ' + (pf.id === 'hero' ? f.heroName : pf.name), family: f.id, familyName: f.name, team: f.team, teamName: TEAMS[f.team], finish: fin.id, perf: pf.id, tags: f.tags, kind: 'sheroo', dur: 2.6 }; }); }); });
  // Sheroo models that also serve Customer success (support, conversations, delight, loyalty) show under that team too.
  var CS_RE = /\b(support|help|chat|message|messages|heart|love|star|stars|rating|review|gift|phone|call|mail|email|inbox|ticket|smile|happy|handshake|headset|feedback|customer|loyal|loyalty|care|thanks|celebrate|welcome|onboarding|trophy|award|badge|medal|success)\b/;
  function famTeams(f) { return [f.team]; } // one team per model, so each team lists exactly its own 500 (CS_RE still feeds search)
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function buildCatalog() {
    catalog.length = 0; byId = {}; builtG = glyphNames().length;
    var add = function (e) { catalog.push(e); byId[e.id] = e; };
    FAM.forEach(function (f) { add({ id: f.id, place: f.id + '.rose.hero', name: f.name, familyName: f.name, sub: f.heroName, team: f.team, teamName: TEAMS[f.team], teams: famTeams(f), tags: f.tags + ' ' + f.heroName.toLowerCase(), kind: 'sheroo', dur: 2.6 }); });
    (window.X3G_CATALOG || []).forEach(function (r) { add({ id: 'wk.' + r[0], place: 'wk.' + r[0], name: r[1], familyName: r[1], sub: r[3], team: 'ideas', teamName: TEAMS.ideas, tags: (r[0] + ' ' + r[1] + ' ' + r[3] + ' ' + r[4]).toLowerCase(), kind: 'glossy', file: r[5], dur: 2.8 }); });
    var G2 = glyphNames();
    // The first-generation decal icons (gt/gc/gb/gp) still resolve for saved videos, but the catalog now lists the Icon kit instead.
    DEVICE_KINDS.forEach(function (d) { var fam = FAM_BY[d]; SCREEN_KINDS.forEach(function (k) { add({ id: 'dv.' + d + '.' + k, place: 'dv.' + d + '.' + k, name: fam.name + ' \u00b7 ' + cap(k), familyName: fam.name, sub: 'Shows ' + k, team: 'product', teamName: TEAMS.product, tags: fam.tags + ' ' + k + ' screen app ui', kind: 'kit', dur: 2.6 }); }); });
    [['bp', 'pill', 'Badge pill'], ['bs', 'seal', 'Badge seal']].forEach(function (fm) { BADGES.forEach(function (b) { var sl = slug(b); add({ id: fm[0] + '.' + sl, place: fm[0] + '.' + sl, name: b + ' ' + fm[1], familyName: fm[2], sub: 'Flips', team: 'marketing', teamName: TEAMS.marketing, tags: sl.replace(/-/g, ' ') + ' badge label ' + fm[1] + ' launch announcement', kind: 'kit', dur: 2.4 }); }); });
    Object.keys(KEYS).forEach(function (k) { add({ id: 'kc.' + k, place: 'kc.' + k, name: 'Keycap ' + KEYS[k], familyName: 'Keycap', sub: 'Presses', team: 'data', teamName: TEAMS.data, tags: 'key keyboard number symbol ' + k + ' ' + ({ pct: 'percent', usd: 'dollar price money', plus: 'add plus', times: 'multiply times', q: 'question', bang: 'alert' }[k] || 'digit'), kind: 'kit', dur: 2.4 }); });
    Object.keys(EXT).forEach(function (k) { try { (EXT[k].entries() || []).forEach(add); } catch (e) { console.warn('[Sheroo3D] collection ' + k, e); } });
    if (typeof api !== 'undefined' && api) api.count = catalog.length;
  }
  /** Any id the app may store: a catalog id, a Sheroo combo, a bare family, a kit id, a WinKraft id. */
  function resolve(id, o) {
    if (!id) return null; o = o || {};
    if (combos[id]) return combos[id];
    var cp = String(id).split('.');
    if (cp.length === 3 && (FIN_BY[cp[1]] || /^x[0-9a-f]{6}$/i.test(cp[1]))) { var cf = FAM_BY[cp[0]], pf = PERFS.filter(function (x) { return x.id === cp[2]; })[0]; if (cf && pf) { var fin2 = finishFor(cp[1]); return (combos[id] = { id: id, place: id, name: cf.name + ' \u00b7 ' + fin2.name + ' \u00b7 ' + (pf.id === 'hero' ? cf.heroName : pf.name), family: cf.id, familyName: cf.name, team: cf.team, teamName: TEAMS[cf.team], finish: fin2.id, perf: pf.id, tags: cf.tags, kind: 'sheroo', dur: 2.6 }); } }
    if (id.indexOf('wk.') === 0) return byId[id] || { id: id, place: id, kind: 'glossy', name: id.slice(3), familyName: id.slice(3), dur: 2.8 };
    var fam = FAM_BY[id];
    if (fam) return resolve(id + '.' + (o.finish || 'rose') + '.hero');
    var spec = kitSpec(id); if (spec) { var e = byId[id] || { id: id, name: id, familyName: id }; return Object.assign({}, e, { family: id, finish: o.finish || 'rose', perf: o.perf || 'hero', screenKind: spec.screenKind || null, kind: 'kit' }); }
    return null;
  }
  var STOP = { the: 1, and: 1, for: 1, you: 1, your: 1, with: 1, that: 1, this: 1, from: 1, are: 1, was: 1, have: 1, has: 1, into: 1, out: 1, what: 1, how: 1, here: 1, its: 1, our: 1, all: 1, can: 1, get: 1, just: 1, every: 1, they: 1, them: 1, will: 1, more: 1, less: 1, than: 1, then: 1, when: 1, who: 1, one: 1, two: 1, make: 1, made: 1, like: 1, been: 1, own: 1, few: 1, does: 1, done: 1, busy: 1, step: 1, steps: 1, quick: 1, way: 1, about: 1 };
  /** Ranked search over the 1,200 objects. Returns copies with score and the id to place. */
  function search(q, o) {
    o = o || {}; if (!catalog.length) buildCatalog();
    var words = String(q || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 2 && !STOP[w]; });
    if (builtG !== glyphNames().length) buildCatalog();
    var list = catalog.filter(function (e) { return (!o.team || o.team === 'all' || e.team === o.team || (e.teams && e.teams.indexOf(o.team) >= 0)) && (!o.kind || e.kind === o.kind); });
    if (!words.length) return list.slice(0, o.limit || 1e5).map(function (e) { return Object.assign({ score: 0 }, e); });
    return list.map(function (e) {
      var nm = e.name.toLowerCase(), fam = e.familyName.toLowerCase(), hay = ' ' + e.tags + ' ' + nm + ' ', s = 0;
      words.forEach(function (w) { var st = w.replace(/(ings|ing|ers|ies|es|s)$/, ''); if (st.length < 3) st = w;
        if (nm === w || fam === w || nm.indexOf(w + ' ') === 0 || nm.indexOf(st) === 0) s += 6; else if (new RegExp('[^a-z]' + st).test(hay)) s += st.length > 4 ? 3 : 2; });
      return { e: e, s: s - (e.kind === 'kit' && e.id.indexOf('dv.') !== 0 ? 0.5 : 0) };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s || a.e.name.length - b.e.name.length; })
      .slice(0, o.limit || 1e5).map(function (x) { return Object.assign({ score: x.s }, x.e); });
  }

  /* ---------------------------------------------------------------- match(): picking objects for a video line
   * search() answers a typed query. match() is for a spoken line of a script: it reads the whole sentence, expands
   * everyday words into the library's words (money → coin, revenue), rewards names over tags and two-word phrases over
   * single words, boosts the project's team and the beat's role (hook, cta, data, proof, step, problem), prefers the
   * hand-modelled Sheroo models, then WinKraft glossy, then Icon kit, and keeps a video varied by skipping ids already
   * used and down-ranking a form (phone, clipboard, medal …) that is already on screen. Pure and deterministic. */
  var SYN_Q = { money: 'coin revenue price', cash: 'coin money', revenue: 'coins money growth', profit: 'coins growth', growth: 'grow chart arrow sprout', grow: 'growth sprout chart', fast: 'speed bolt stopwatch', faster: 'speed bolt stopwatch', speed: 'stopwatch bolt', secure: 'lock shield vault', security: 'lock shield vault', safe: 'shield lock vault', privacy: 'lock shield', customers: 'customer pawn success', customer: 'pawn success', users: 'user avatar pawn', team: 'team people pawn', teams: 'team people', people: 'pawn team', email: 'mail envelope inbox', emails: 'mail envelope inbox', inbox: 'mail', message: 'chat bubble mail', messages: 'chat bubble mail', chat: 'bubble message', launch: 'rocket launch firework', launching: 'rocket launch', celebrate: 'party balloons firework', party: 'balloons confetti', win: 'trophy cup medal', winning: 'trophy cup', award: 'trophy medal cup', goal: 'target flag mountain', goals: 'target flag', target: 'target goal', time: 'clock stopwatch hourglass', deadline: 'hourglass alarm calendar', schedule: 'calendar agenda', meeting: 'calendar agenda coffee', meetings: 'calendar agenda coffee', data: 'chart database bars', report: 'chart document dashboard', reports: 'chart document dashboard', dashboard: 'kpi chart monitor', insight: 'bulb orb', insights: 'bulb orb chart', idea: 'bulb', ideas: 'bulb notes', automate: 'gears robot wand', automation: 'gears robot wand', automatic: 'gears robot', automatically: 'automation gears robot', ai: 'orb robot assistant', hr: 'people heart badge', qa: 'checklist test', ux: 'design browser', ui: 'button card browser', help: 'lifebuoy support headset', support: 'headset lifebuoy chat', learn: 'book course cap', learning: 'book course cap', training: 'course book cap', course: 'course cap', onboarding: 'steps welcome house', welcome: 'house balloons hello', thanks: 'heart gift thank', thank: 'heart gift', love: 'heart', happy: 'smile stars heart', review: 'stars rating', reviews: 'stars rating', feedback: 'speech poll stars', survey: 'poll ballot', vote: 'ballot poll', risk: 'thermometer dial alert', health: 'pulse dial battery', renew: 'loop renewal', renewal: 'loop infinity', churn: 'thermometer risk', save: 'piggy vault savings', savings: 'piggy coins', price: 'tag pricing', pricing: 'tag price plans', discount: 'percent tag', sale: 'tag percent', invoice: 'invoice receipt', invoices: 'invoice receipt', pay: 'payment coin', payment: 'payment coin', paid: 'payment stamp', global: 'globe', world: 'globe', worldwide: 'globe', location: 'pin map', map: 'pin map', mobile: 'phone', app: 'phone tile', website: 'browser', code: 'code terminal', developer: 'code terminal', developers: 'code terminal', integration: 'puzzle network', integrations: 'puzzle network', connect: 'network bridge', partner: 'bridge puzzle', partners: 'bridge puzzle', strategy: 'chess compass', direction: 'compass signpost', choice: 'signpost dice', choose: 'signpost', test: 'flask dice', testing: 'flask dice', experiment: 'flask', approve: 'stamp check', approved: 'stamp check', approval: 'stamp check', sign: 'signature pen', signed: 'signature pen', contract: 'signature pen', document: 'sheet paper', documents: 'sheet folder', policy: 'scroll shield', announce: 'megaphone speech', announcing: 'megaphone', announcement: 'megaphone speech', news: 'newspaper megaphone', update: 'bell toast', updates: 'bell toast', notification: 'bell toast', notifications: 'bell toast', alert: 'bell alarm', alerts: 'bell alarm', reminder: 'alarm bell', reminders: 'alarm bell', video: 'play tv', live: 'stream', podcast: 'mic', voice: 'mic wave', search: 'magnifier search', find: 'magnifier search', progress: 'ring stairs', complete: 'check ring', finished: 'check flag', success: 'trophy check', fail: 'cross alert', failed: 'cross alert', error: 'cross alert', errors: 'cross alert', bug: 'code fix', fix: 'wand fix', problem: 'alert risk', problems: 'alert risk', slow: 'hourglass stopwatch', simple: 'button', easy: 'button wand', magic: 'wand sparkle', smart: 'orb bulb', checklist: 'clipboard check', plan: 'roadmap calendar', roadmap: 'roadmap path', future: 'roadmap telescope', vip: 'crown', premium: 'crown gem', quality: 'medal check', trust: 'shield handshake', culture: 'heart team', hire: 'pawn badge', hiring: 'pawn badge', career: 'stairs ladder', promotion: 'stairs medal', coffee: 'mug', break: 'mug coffee', energy: 'battery bolt', power: 'battery bolt', cloud: 'cloud', storage: 'database cloud', database: 'database', server: 'rack server' };
  var ROLE_RE = { hook: /launch|announce|reveal|spark|star|rocket|new|firework|megaphone/, cta: /button|start|sign|join|buy|subscribe|try|arrow|launch|click|go|cta|book/, data: /chart|metric|kpi|growth|revenue|data|dial|ring|bars|trend|gauge|coins|percent/, proof: /review|star|testimonial|rating|trophy|award|quote|medal|cup/, step: /steps|guide|checklist|flow|path|stairs|clipboard|onboarding/, problem: /error|alert|risk|warning|broken|slow|churn|bang|cross|thermometer|alarm/ };
  function stemW(w) { var st = w.replace(/(ings|ing|ers|ies|es|s)$/, ''); return st.length < 3 ? w : st; }
  function match(text, o) {
    o = o || {}; if (!catalog.length) buildCatalog(); if (builtG !== glyphNames().length) buildCatalog();
    var SHORT = { ai: 1, ux: 1, ui: 1, qa: 1, hr: 1, it: 0 };   // two-letter words that carry meaning in scripts
    var words = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return (w.length > 2 || SHORT[w]) && !STOP[w]; });
    if (!words.length) return [];
    var extra = []; words.forEach(function (w) { var sy = SYN_Q[w] || SYN_Q[stemW(w)]; if (sy) sy.split(' ').forEach(function (x) { if (words.indexOf(x) < 0 && extra.indexOf(x) < 0) extra.push(x); }); });
    var W = words.map(function (w) { var st = stemW(w); return { w: w, st: st, re: new RegExp('[^a-z]' + st), wt: st.length > 4 ? 3 : 2 }; }), X = extra.map(function (x) { return new RegExp('[^a-z]' + stemW(x)); });
    var bi = []; for (var i = 0; i < words.length - 1; i++) bi.push(words[i] + ' ' + words[i + 1]);
    var PH = String(text || '').toLowerCase().match(/[a-z0-9]+-[a-z0-9]+/g) || [];   // hyphenated compounds: all-hands, sign-up, one-to-one
    var avoid = o.avoid || {}, avoidF = o.avoidForms || {}, FG = window.SHEROO_FORGE, formOf = (FG && FG.formOf) || {}, roleRe = o.role && ROLE_RE[o.role];
    var out = [];
    catalog.forEach(function (e) {
      if (o.kinds && o.kinds.indexOf(e.kind) < 0) return; if (avoid[e.place] || avoid[e.id]) return;
      if (o.onlyTeam && o.onlyTeam !== 'all' && e.team !== o.onlyTeam && !(e.teams && e.teams.indexOf(o.onlyTeam) >= 0)) return;
      var nm = e.name.toLowerCase(), nw = nm.split(/[^a-z0-9]+/), hay = ' ' + e.tags + ' ' + nm + ' ', s = 0, inName = 0;
      // A name hit needs a whole word (or a long stem) so 'hands' never matches 'Handover'; compounds like all-hands count double.
      W.forEach(function (q) { var hit = nw.some(function (x) { return x === q.w || x === q.st || (q.st.length >= 5 && x.indexOf(q.st) === 0); }); if (hit) { s += 6; inName++; } else if (q.re.test(hay)) s += q.wt; });
      PH.forEach(function (ph) { if (nm.indexOf(ph) >= 0) s += 8; });
      X.forEach(function (re) { if (re.test(hay)) s += 1; });
      bi.forEach(function (b) { if (nm.indexOf(b) >= 0) s += 5; });
      if (s <= 0) return;
      if (inName >= 2) s += 2;
      if (o.team && e.team === o.team) s += 1.5;
      s += e.kind === 'sheroo' ? 1 : e.kind === 'glossy' ? 0.4 : 0;
      if (roleRe && roleRe.test(hay)) s += 1.5;
      if (formOf[e.id] && avoidF[formOf[e.id]]) s -= 3;
      out.push({ e: e, s: s });
    });
    return out.sort(function (a, b) { return b.s - a.s || a.e.name.length - b.e.name.length || (a.e.id < b.e.id ? -1 : 1); }).slice(0, o.limit || 10).map(function (x) { return Object.assign({ score: x.s }, x.e); });
  }

  /* ---------------------------------------------------------------- WinKraft glossy objects (X3G), loaded on first use */
  var WK = { loaded: {}, views: {}, host: null, cv: null };
  function wkBase() { return window.SHEROO_GLOSSY_BASE || 'glossy/'; }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + src)); }; document.head.appendChild(s); }); }
  function wkEnsure(wid) {
    var row = (window.X3G_CATALOG || []).filter(function (r) { return r[0] === wid; })[0]; if (!row) return Promise.reject(new Error('Unknown glossy object ' + wid));
    if (!WK.loaded.__host) WK.loaded.__host = (window.X3G && window.X3G.ready ? Promise.resolve() : loadScript(wkBase() + 'explainer-gl.js')).then(function () { return window.X3G.ready; });
    return WK.loaded.__host.then(function () { if (!WK.loaded[row[5]]) WK.loaded[row[5]] = loadScript(wkBase() + row[5]); return WK.loaded[row[5]]; });
  }
  function renderWK(wid, canvas, t, p) {
    var X = window.X3G;
    if (!X || !X.THREE || !X.defs || !X.defs[wid]) { pendingRenders.push(['wk.' + wid, canvas, t, p, {}]); if (!WK.loaded['want:' + wid]) { WK.loaded['want:' + wid] = 1; wkEnsure(wid).then(function () { flushPending(); }).catch(function (e) { console.warn('[3d]', e.message); }); } return false; }
    var v = WK.views[wid] || (WK.views[wid] = X.view(wid));
    if (canvas.isConnected && canvas.clientWidth) { X.render(v, canvas, t, p); return true; }
    if (!WK.host) { WK.host = document.createElement('div'); WK.host.setAttribute('aria-hidden', 'true'); WK.host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;pointer-events:none'; document.body.appendChild(WK.host); }
    if (!WK.cv) { WK.cv = document.createElement('canvas'); WK.host.appendChild(WK.cv); }
    var dpr = Math.min(2, window.devicePixelRatio || 1); WK.cv.style.width = Math.max(32, Math.round(canvas.width / dpr)) + 'px'; WK.cv.style.height = Math.max(32, Math.round(canvas.height / dpr)) + 'px';
    X.render(v, WK.cv, t, p);
    var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(WK.cv, 0, 0, canvas.width, canvas.height); return true;
  }

  /* ---------------------------------------------------------------- studio + shared renderer */
  function init() {
    R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    R.setPixelRatio(1); R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1; R.setClearColor(0x000000, 0);
    scene = new T.Scene();
    // procedural photo studio → environment map (reflections on lacquer and chrome)
    var env = new T.Scene(), room = new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.MeshBasicMaterial({ color: 0x2a2228, side: T.BackSide })); env.add(room);
    var panel = function (w, h, c, k, pos, look) { var mm = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); mm.position.set(pos[0], pos[1], pos[2]); mm.lookAt(look[0], look[1], look[2]); env.add(mm); };
    panel(6, 6, 0xffffff, 3.2, [0, 7, 1], [0, 0, 0]);          // overhead softbox
    panel(8, 0.6, 0xffffff, 5, [0, 3.5, -6], [0, 0, 0]);        // hard strip behind (rim glints)
    panel(1.2, 6, 0xffd9b8, 2.4, [-6, 2, 1], [0, 0, 0]);       // warm strip left
    panel(1.2, 6, 0xbfd8ff, 2.0, [6, 2, 1], [0, 0, 0]);        // cool strip right
    panel(3, 1, 0xffffff, 2.2, [0, 0.6, 7], [0, 0, 0]);        // low front catch-light
    panel(10, 10, 0x6b5a60, 0.6, [0, -4, 0], [0, 0, 0]);       // floor bounce
    var pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(env, 0.04).texture; pm.dispose();
    scene.add(new T.HemisphereLight(0xfff1e6, 0x3a2f35, 0.55));
    var key = new T.DirectionalLight(0xfff0e2, 1.5); key.position.set(-2, 3.2, 2.4); scene.add(key);
    var rim = new T.DirectionalLight(0xcfe0ff, 0.9); rim.position.set(2.5, 2, -2.5); scene.add(rim);
    cam = new T.PerspectiveCamera(24, 1, 0.05, 50);
  }
  function ready() { if (!loading) loading = import(THREE_URL).then(function (mod) { T = mod; init(); return api; }); return loading; }

  /** Build (once) the instance for a family + finish: object, contact shadow and the shared reaction FX. */
  function instance(famId, finId, screen) {
    var key = famId + '|' + finId + (screen && screen.kind ? '|' + screen.kind : ''); if (cacheInst[key]) return cacheInst[key];
    var f = FAM_BY[famId] || kitSpec(famId), fin = finishFor(finId);
    var m = mats(fin), noScreen = /^(ik|b[ps]|kc|g[tcbp])\./.test(famId), K = noScreen ? { screen: {}, screenTall: {} } : { screen: screenTex(screen), screenTall: screenTex(screen) };
    var parts = f.build(m, K, fin); parts._m = m;
    var holder = new T.Group(); holder.name = 'holder-' + key; holder.add(parts.root);
    var shTex = radialTex('rgba(20,10,20,0.55)', 'rgba(20,10,20,0)');
    var shadow = new T.Mesh(new T.PlaneGeometry(0.9, 0.9), new T.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.8 })); shadow.rotation.x = -PI / 2; shadow.position.y = 0.002; shadow.name = 'contactShadow'; holder.add(shadow);
    var ringTex = canvasTex(128, 128, function (x, w) { x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = 6; x.beginPath(); x.arc(w / 2, w / 2, w / 2 - 6, 0, 2 * PI); x.stroke(); });
    var ring = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: ringTex, color: fin.glow, transparent: true, depthWrite: false, opacity: 0 })); ring.name = 'ring'; holder.add(ring);
    var halo = new T.Sprite(new T.SpriteMaterial({ map: radialTex('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'), color: fin.glow, transparent: true, depthWrite: false, opacity: 0 })); halo.name = 'halo'; halo.scale.setScalar(0.8); holder.add(halo);
    var N = 36, r = rng(famId.length * 977 + finId.length * 131), dirs = [];
    for (var i = 0; i < N; i++) { var a = r() * PI * 2, el = 0.3 + r() * 1.0; dirs.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el), 0.6 + r() * 0.8]); }
    var pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3));
    var cols = new Float32Array(N * 3), pal = [new T.Color(fin.glow), new T.Color(0xFFD27A), new T.Color(0xFFFFFF), new T.Color(0x8B6CFF), new T.Color(0x2FD3CB)];
    for (var j = 0; j < N; j++) { var c = pal[j % pal.length]; cols[j * 3] = c.r; cols[j * 3 + 1] = c.g; cols[j * 3 + 2] = c.b; }
    pg.setAttribute('color', new T.BufferAttribute(cols, 3));
    var sparks = new T.Points(pg, new T.PointsMaterial({ size: 0.035, map: radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), vertexColors: true, transparent: true, depthWrite: false, opacity: 0 })); sparks.name = 'sparks'; holder.add(sparks);
    var inst = { key: key, f: f, fin: fin, parts: parts, holder: holder, shadow: shadow, ring: ring, halo: halo, sparks: sparks, dirs: dirs, K: K };
    cacheInst[key] = inst; instOrder.push(key);
    // Bounded cache: a page can browse 3,500 objects in 11 finishes. The oldest builds are dropped and their GPU buffers
    // freed (shared glyph and body geometry is kept; three.js re-uploads anything that is drawn again).
    if (instOrder.length > 320) { var old = instOrder.shift(), oi = cacheInst[old]; delete cacheInst[old]; if (oi && oi.holder !== current) { var seenM = [];
      // Free the build: its geometry, and its own materials and textures (the shared finish and face materials are kept).
      oi.holder.traverse(function (ob) {
        if (ob.geometry && !(ob.geometry.userData && ob.geometry.userData.keep)) ob.geometry.dispose();
        (ob.material ? (Array.isArray(ob.material) ? ob.material : [ob.material]) : []).forEach(function (mt) {
          if (!mt || seenM.indexOf(mt) >= 0 || (mt.userData && mt.userData.shared)) return; seenM.push(mt);
          ['map', 'alphaMap', 'emissiveMap'].forEach(function (k) { var tx = mt[k]; if (tx && tx.dispose && !(tx.userData && tx.userData.keep)) tx.dispose(); });
          mt.dispose();
        });
      }); if (oi.K.screen && oi.K.screen.dispose) { oi.K.screen.dispose(); oi.K.screenTall.dispose(); } } }
    return inst;
  }

  /** Reactions, all pure functions of progress. */
  function fx(inst) {
    var st = { ring: 0, halo: 0, spark: -1, conf: -1, puff: 0, sh: 0, ringPos: null, haloPos: null, sparkPos: null, ringFace: false, ringSize: 0.5 };
    return {
      st: st,
      ringAt: function (k, size, face, pos) { if (k > 0 && k < 1) { st.ring = k; st.ringSize = size || 0.5; st.ringFace = !!face; st.ringPos = pos || null; } },
      haloAt: function (v, pos) { st.halo = Math.max(st.halo, v || 0); if (pos) st.haloPos = pos; },
      sparkAt: function (p, at, pos) { if (p >= at) { st.spark = (p - at) * 2.6; st.sparkPos = pos || null; } },
      confettiAt: function (p, at) { if (p >= at) st.conf = (p - at) * 2.6; },
      puffAt: function (p, at) { st.puff = bump(p, at, at + 0.4); },
      shadowAt: function (y) { st.sh = y; }
    };
  }
  function resetParts(inst) {
    // rest transforms are re-applied by building fresh each frame from userData.rest
    inst.holder.traverse(function (o) { if (!o.userData.rest) o.userData.rest = { p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone(), v: o.visible }; else { o.position.copy(o.userData.rest.p); o.rotation.copy(o.userData.rest.r); o.scale.copy(o.userData.rest.s); o.visible = o.userData.rest.v; } });
    inst.parts._m && Object.keys(inst.parts._m).forEach(function () {});
  }

  /* ---------------------------------------------------------------- measured framing
   * A family's hand-set fit is a first guess. autoFit() measures the object itself: its rest pose and eight moments of
   * its performance, in the same 3/4 view the tile uses, projected through the camera. It then zooms so the rest pose
   * fills about 74 % of the frame (small objects get up to 1.7x closer), and frames the rest pose plus headroom for the
   * motion so hops, lids and pop-ups stay in view (big exits such as launches may leave on purpose). The contact shadow is sized to the object's footprint. Cached per
   * instance and performance; pure, so a video gets the same framing on every frame. Sheroo models only (Icon kit and
   * WinKraft glossy keep their own framing). */
  var FV = null, FS = null;
  function measure(root, c, wb) {
    var b = null; if (!FV) { FV = new T.Vector3(); FS = new T.Vector3(); }
    root.traverse(function (ob) {
      if (!ob.isMesh || !ob.geometry || !ob.visible) return;
      for (var q = ob.parent; q; q = q.parent) if (!q.visible) return;
      var mt = Array.isArray(ob.material) ? ob.material[0] : ob.material;
      if (mt && ((mt.transparent && mt.opacity < 0.08) || mt.blending === T.AdditiveBlending)) return;
      if (/beam|halo|shine|glowSprite/i.test(ob.name)) return;
      ob.getWorldScale(FS); if (Math.abs(FS.x * FS.y * FS.z) < 1e-6) return;
      var g = ob.geometry; if (!g.boundingBox) g.computeBoundingBox(); var bb = g.boundingBox; if (!isFinite(bb.min.x)) return;
      for (var i = 0; i < 8; i++) {
        FV.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(ob.matrixWorld);
        if (wb) wb.expandByPoint(FV);
        FV.project(c);
        if (!b) b = { x0: FV.x, x1: FV.x, y0: FV.y, y1: FV.y }; else { if (FV.x < b.x0) b.x0 = FV.x; if (FV.x > b.x1) b.x1 = FV.x; if (FV.y < b.y0) b.y0 = FV.y; if (FV.y > b.y1) b.y1 = FV.y; }
      }
    });
    return b;
  }
  /** QA: how a Sheroo model frames in its hero performance. allE × zoom above 1 means part of the motion leaves the
   *  frame (allowed only for objects that exit on purpose, such as a launch). Null for Icon kit and WinKraft ids. */
  function inspect(id) {
    if (!T) return null; var e = resolve(id, {}); if (!e || !FAM_BY[e.family]) return null;
    var f = autoFit(instance(e.family, e.finish, null), 'hero');
    return f && f.zoom ? { restE: f.restE, allE: f.allE, zoom: f.zoom, clipsInMotion: f.allE * f.zoom > 1.0 } : null;
  }
  function autoFit(inst, perf) {
    var key = perf === 'hero' || perf === 'drop' || perf === 'spin' ? perf : 'still';
    inst._fit = inst._fit || {}; if (inst._fit[key]) return inst._fit[key];
    var f = inst.f, base = f.fit, P = inst.parts, root = P.root, fov = 24;
    var c0 = new T.PerspectiveCamera(fov, 1, 0.05, 50), d0 = base[0] / Math.sin((fov * PI / 180) / 2);
    c0.position.set(0, base[1] + Math.sin(base[2]) * d0, Math.cos(base[2]) * d0); c0.lookAt(0, base[1], 0); c0.updateProjectionMatrix(); c0.updateMatrixWorld(true);
    var rest = null, all = null, wb = new T.Box3();
    var grow = function (b) { all = !all ? { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 } : { x0: Math.min(all.x0, b.x0), x1: Math.max(all.x1, b.x1), y0: Math.min(all.y0, b.y0), y1: Math.max(all.y1, b.y1) }; };
    var samples = key === 'hero' ? [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88] : key === 'spin' ? [0, 1.57, 3.14, 4.71] : [0];
    samples.forEach(function (sp, i) {
      resetParts(inst); root.rotation.y += -0.42 + (key === 'spin' ? sp : 0);
      if (key === 'hero') { try { f.act(sp, P, fx(inst), 0); } catch (err) { /* a broken act must not break framing */ } }
      root.updateMatrixWorld(true);
      var b = measure(root, c0, i === 0 ? wb : null); if (!b) return;
      if (i === 0) rest = b; grow(b);
    });
    resetParts(inst);
    if (!rest) return (inst._fit[key] = base);
    var hh = base[0] * Math.tan((fov * PI / 180) / 2) / Math.sin((fov * PI / 180) / 2), ct = Math.max(0.35, Math.cos(base[2]));
    if (key === 'drop') all.y1 += 0.3 / hh; if (key === 'still') { all.y1 += 0.07 / hh; all.x0 -= 0.03; all.x1 += 0.03; }
    // Framing box: the rest pose plus headroom for the motion (up to 35 % of the object's height above it, 10 % below
    // and 20 % of its width either side). Motion beyond that box (a rocket launching, items raining in from above) is
    // allowed to leave the frame on purpose; everything inside it is kept in view.
    var rw = rest.x1 - rest.x0, rh = rest.y1 - rest.y0;
    var bx0 = Math.max(all.x0, rest.x0 - 0.2 * rw), bx1 = Math.min(all.x1, rest.x1 + 0.2 * rw), by0 = Math.max(all.y0, rest.y0 - 0.1 * rh), by1 = Math.min(all.y1, rest.y1 + 0.35 * rh);
    var cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, boxE = Math.max(bx1 - bx0, by1 - by0) / 2 * 1.04;   // 1.04: the idle sway
    var restE = Math.max(rw, rh) / 2 * 1.04;
    // Rest pose: about 74 % of the frame (small objects come up to 1.7x closer; an oversized rest pose is brought down to
    // 84 %). Then back off to fit the framing box, never shrinking the rest pose by more than 22 %.
    var zr = restE > 0.86 ? 0.84 / restE : Math.max(0.95, Math.min(1.7, 0.74 / restE));
    var z = Math.max(Math.min(zr, 0.95 / boxE), 0.78 * zr);
    var allE = Math.max(all.x1 - cx, cx - all.x0, all.y1 - cy, cy - all.y0) * 1.04;
    var halfW = Math.max(wb.max.x - wb.min.x, wb.max.z - wb.min.z) / 2;
    inst._shK = Math.max(0.5, Math.min(1.3, halfW * 3.3));
    var out = [base[0] / z, base[1] + cy * hh / ct, base[2], cx * hh];
    out.restE = restE; out.allE = allE; out.zoom = z;   // for inspect() and the QA report
    return (inst._fit[key] = out);
  }

  /** Draw one frame of an entry into a 2D canvas. Returns false until three.js is ready (it then redraws once). */
  function render(id, canvas, t, p, o) {
    o = o || {}; if (!canvas || !id) return false;
    if (String(id).indexOf('wk.') === 0) return renderWK(String(id).slice(3), canvas, t, p);
    var e = resolve(id, o);
    if (!e) { if (/^ik\./.test(String(id)) && !EXT.ik) { if (pendingRenders.length > 600) pendingRenders.shift(); pendingRenders.push([id, canvas, t, p, o]); } return false; }
    if (!T) { ready().then(function () { render(id, canvas, t, p, o); }); return false; }
    var scr = e.screenKind ? Object.assign({}, o.screen || {}, { kind: o.screen && o.screen.image ? null : e.screenKind }) : o.screen;
    var inst = instance(e.family, e.finish, scr);
    var fitM = FAM_BY[e.family] ? autoFit(inst, e.perf) : null;   // before this frame's pose: autoFit poses the object itself
    if (e.kind === 'kit' && /^(g[tcbp]|kc|b[ps])\./.test(e.family)) { var waiting = false; inst.holder.traverse(function (ob) { if (ob.material && ob.material.map && ob.material.map.ready === false) waiting = true; }); if (waiting) pendingRenders.push([id, canvas, t, p, o]); }
    if (scr && inst._screenKey !== JSON.stringify([scr.title, scr.color, !!scr.image, scr.kind])) { inst.K.screen.paint && inst.K.screen.paint(scr); inst.K.screenTall.paint && inst.K.screenTall.paint(scr); inst._screenKey = JSON.stringify([scr.title, scr.color, !!scr.image, scr.kind]); }
    resetParts(inst);
    var P = inst.parts, root = P.root, f = inst.f, K = fx(inst), pp = Math.max(0, Math.min(1, p || 0));
    // emissive defaults back to rest
    ['glow'].forEach(function (k) { if (P._m[k]) P._m[k].emissiveIntensity = 0.2; });
    inst.holder.traverse(function (ob) { if (ob.name === 'screen' && ob.material && ob.material.color) ob.material.color.setScalar(1); });
    if (f.id === 'toggle') P.track.material = P._m.dark;
    root.rotation.y += (o.yaw == null ? -0.42 : o.yaw) + Math.sin((t || 0) * 0.8) * 0.12;
    if (e.perf === 'hero') f.act(pp, P, K, t || 0);
    else if (e.perf === 'pop') { var sq = bump(pp, 0, 0.15), k = E.back(seg(pp, 0.15, 0.45), 1.9); var s = pp < 0.15 ? 1 - sq * 0.12 : 0.88 + 0.12 * k; root.scale.set(root.scale.x * (pp < 0.15 ? 1 + sq * 0.08 : s), root.scale.y * s, root.scale.z * (pp < 0.15 ? 1 + sq * 0.08 : s)); K.ringAt(seg(pp, 0.36, 0.8), 0.55); K.sparkAt(pp, 0.4); }
    else if (e.perf === 'drop') { var rise = E.out(seg(pp, 0, 0.15)), fall = E.in(seg(pp, 0.15, 0.38)), y = 0.28 * rise * (1 - fall) + 0.06 * Math.abs(Math.sin(seg(pp, 0.38, 0.7) * PI * 2)) * (1 - seg(pp, 0.38, 0.7)); root.position.y += y + Math.sin(pp * 90) * 0.003 * bump(pp, 0, 0.15); var imp = bump(pp, 0.36, 0.46); root.scale.set(root.scale.x * (1 + imp * 0.1), root.scale.y * (1 - imp * 0.16 + fall * (1 - seg(pp, 0.36, 0.4)) * 0.08), root.scale.z * (1 + imp * 0.1)); K.shadowAt(y); K.ringAt(seg(pp, 0.38, 0.8), 0.6); K.sparkAt(pp, 0.38); }
    else if (e.perf === 'spin') { root.rotation.y += PI * 2 * E.io(pp); }
    else if (e.perf === 'float') { root.position.y += 0.03 + Math.sin(pp * PI * 2) * 0.03; root.rotation.z += Math.sin(pp * PI * 2) * 0.05; K.haloAt(0.35 + 0.25 * Math.sin(pp * PI * 2)); K.shadowAt(0.03 + Math.sin(pp * PI * 2) * 0.03); }
    // camera: product-shot telephoto fitted per family
    var fit = fitM || f.fit, w = Math.max(1, Math.round((canvas.clientWidth || canvas.width || 200) * Math.min(2, window.devicePixelRatio || 1))), h = Math.max(1, Math.round((canvas.clientHeight || canvas.height || 200) * Math.min(2, window.devicePixelRatio || 1)));
    if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h;
    cam.aspect = w / h; var dist = fit[0] / Math.sin((cam.fov * PI / 180) / 2) * (w < h ? h / w : 1) * (o.zoom ? 1 / o.zoom : 1);
    var fx0 = fit[3] || 0; cam.position.set(fx0, fit[1] + Math.sin(fit[2]) * dist, Math.cos(fit[2]) * dist); cam.lookAt(fx0, fit[1], 0); cam.updateProjectionMatrix();
    // reactions
    var st = K.st;
    inst.shadow.scale.setScalar((fitM ? inst._shK || 1 : 1) * (1 - Math.min(0.5, st.sh * 0.9))); inst.shadow.material.opacity = 0.8 * (1 - Math.min(0.7, st.sh * 1.4));
    inst.ring.material.opacity = st.ring > 0 ? (1 - st.ring) * 0.85 : 0; var rs = st.ringSize * (0.3 + st.ring * 1.4); inst.ring.scale.setScalar(rs);
    if (st.ringFace) { inst.ring.rotation.set(0, 0, 0); var rp = st.ringPos || [0, 0.35, 0.12]; inst.ring.position.set(rp[0], rp[1], rp[2]); inst.ring.lookAt(cam.position); } else { inst.ring.rotation.set(-PI / 2, 0, 0); inst.ring.position.set(0, 0.004, 0); }
    var hp = st.haloPos || [0, 0.34, -0.05]; inst.halo.position.set(hp[0], hp[1], hp[2]); inst.halo.material.opacity = Math.min(0.85, st.halo * 0.8); inst.halo.scale.setScalar(0.6 + st.halo * 0.6);
    var age = Math.max(st.spark, st.conf), pa = inst.sparks.geometry.attributes.position, sp = st.sparkPos || [0, 0.36, 0];
    if (age >= 0 && age < 1.6) { inst.sparks.material.opacity = 1 - age / 1.6; inst.sparks.material.size = st.conf >= 0 ? 0.05 : 0.035; for (var i = 0; i < inst.dirs.length; i++) { var d = inst.dirs[i], v = d[3] * (st.conf >= 0 ? 1.1 : 0.7); pa.setXYZ(i, sp[0] + d[0] * v * age, sp[1] + d[1] * v * age - 0.9 * age * age, sp[2] + d[2] * v * age); } pa.needsUpdate = true; }
    else inst.sparks.material.opacity = 0;
    if (current && current !== inst.holder) scene.remove(current); if (current !== inst.holder) scene.add(inst.holder); current = inst.holder;
    R.setSize(w, h, false); R.render(scene, cam);
    var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, w, h); ctx.drawImage(R.domElement, 0, 0, w, h);
    return true;
  }

  /** A fresh, exportable group of named meshes for an object at rest (for the 3D viewer: GLB / OBJ download).
   *  Metals are capped for the viewer's lighting (it has no environment map). */
  function group(id, o) {
    o = o || {};
    return Promise.all([ready(), loadPacks()]).then(function () { return api.iconsReady; }).then(function () {
      var e = resolve(id, o); if (!e) throw new Error('Unknown object ' + id);
      var f = FAM_BY[e.family] || kitSpec(e.family), fin = finishFor(e.finish || o.finish || 'rose');
      var m = mats(fin), scr = e.screenKind ? { kind: e.screenKind, title: 'Kettle', color: '#E8478F' } : { title: 'Kettle', color: '#E8478F' };
      var parts = f.build(m, { screen: screenTex(scr), screenTall: screenTex(scr) }, fin), root = parts.root;
      root.traverse(function (ob) { if (ob.material && ob.material.metalness > 0.4) { ob.material = ob.material.clone(); ob.material.metalness = 0.35; ob.material.roughness = Math.max(0.25, ob.material.roughness); ob.material.name = (ob.material.name || 'metal') + '-viewer'; } });
      root.name = String(id).replace(/[^a-z0-9]+/gi, '-'); return root;
    });
  }
  /** Play an entry in a canvas: the performance once, then idle. Returns { stop }. */
  function play(id, canvas, o) {
    o = o || {}; var t0 = performance.now(), dur = (resolve(id) || {}).dur || 2.6, raf = 0, stopped = false;
    var loop = function () { if (stopped) return; var t = (performance.now() - t0) / 1000, p = Math.min(1, t / dur); render(id, canvas, t, o.loop ? (t % dur) / dur : p, o); if (o.loop || p < 1 || o.idle) raf = requestAnimationFrame(loop); };
    ready().then(loop); return { stop: function () { stopped = true; cancelAnimationFrame(raf); } };
  }

  /** Register agent tools when the tools framework is on the page. */
  function registerTools() {
    var TT = window.SherooTools; if (!TT || !TT.define) return false;
    TT.define({ name: 'video_3d_search', category: 'create', title: 'Find a 3D object', description: 'Search the glossy 3D library (3,000 Sheroo models, 500 per team; 300 WinKraft glossy objects; the 3,000-icon Icon kit) for a video scene. Describe the scene in plain words; results are ranked for that line, the team and its role. Returns ids to place with video_3d_place.', input: { type: 'object', properties: { q: { type: 'string', description: 'What the scene needs or the spoken line, e.g. "invoices go out automatically"' }, team: { type: 'string', description: 'product | marketing | data | training | comms | success (boosts that team)' }, role: { type: 'string', description: 'hook | cta | data | proof | step | problem (optional)' } } }, run: async function (i) { i = i || {}; var r = match(i.q, { team: i.team, role: i.role, limit: 8 }); if (!r.length) r = search(i.q, { team: i.team, limit: 8 }); return r.map(function (e) { return { id: e.place, name: e.name, team: e.teamName, kind: e.kind, score: e.score }; }); } });
    return true;
  }
  if (!registerTools()) { var tries = 0, iv = setInterval(function () { if (registerTools() || ++tries > 40) clearInterval(iv); }, 250); }

  /* ---------------------------------------------------------------- hand-built model packs (160 more models)
   * code/sheroo-3d-pack-1.js … -8.js each register 20 models with the same F() the first 40 use, and the same
   * helpers (below). A pack is a function (H, F) => void; it calls F(id, name, team, tags, heroName, build, act, fit).
   * Packs load on their own after this file; the catalog rebuilds and fires 'sheroo3d:catalog' as each one lands. */
  var KIT = {
    E: E, seg: seg, bump: bump, wob: wob, rng: rng, PI: PI, SIGNAL: SIGNAL, FONT: FONT, M: M, grp: grp, rbox: rbox, rrect: rrect, lathe: lathe, ext: ext, path: path, canvasTex: canvasTex, radialTex: radialTex, screenTex: screenTex,
    get T() { return T; },
    cyl: function (rt, rb, h, s, open) { return new T.CylinderGeometry(rt, rb == null ? rt : rb, h, s || 48, 1, !!open); },
    sph: function (r, w, h) { return new T.SphereGeometry(r, w || 40, h || 28); },
    tor: function (R, r, arc, rs, ts) { return new T.TorusGeometry(R, r, rs || 14, ts || 64, arc == null ? PI * 2 : arc); },
    cone: function (r, h, s) { return new T.ConeGeometry(r, h, s || 40); },
    capsule: function (r, len, s) { return new T.CapsuleGeometry(r, len, 8, s || 28); },
    tube: function (pts, r, segs, closed) { var c = new T.CatmullRomCurve3(pts.map(function (q) { return new T.Vector3(q[0], q[1], q[2]); }), !!closed); return new T.TubeGeometry(c, segs || 48, r, 12, !!closed); },
    plane: function (w, h) { return new T.PlaneGeometry(w, h); },
    /** Per-instance materials (safe to animate; the finish materials in m are shared by every model). */
    gloss: function (c, o, name) { var g = new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }, o || {})); g.name = name || 'gloss'; return g; },
    matte: function (c, r, name) { var g = new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.8 : r, metalness: 0 }); g.name = name || 'matte'; return g; },
    lamp: function (c, k, name) { var g = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k == null ? 0.15 : k, roughness: 0.35 }); g.name = name || 'lamp'; return g; },
    flat: function (c, o, name) { var g = new T.MeshBasicMaterial(Object.assign({ color: c, toneMapped: false }, o || {})); g.name = name || 'flat'; return g; },
    /** Generic marks only (digits, A+, $): a transparent text plane. */
    label: function (text, o) { o = o || {}; var tex = canvasTex(o.w || 256, o.h || 128, function (x, w, h) { x.clearRect(0, 0, w, h); x.fillStyle = o.color || '#FFFFFF'; var px = o.size || 86; x.font = (o.weight || 800) + ' ' + px + 'px ' + FONT;
      // Shrink long marks (99.9%, +24%) to fit the label, so text never runs off its plane.
      var tw = x.measureText(String(text)).width; if (tw > w * 0.92) { px = Math.max(10, Math.floor(px * w * 0.92 / tw)); x.font = (o.weight || 800) + ' ' + px + 'px ' + FONT; }
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4); }); var mm = new T.Mesh(new T.PlaneGeometry(o.pw || 0.3, o.ph || 0.15), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); mm.material.name = 'label'; mm.name = o.name || 'label'; mm.renderOrder = 3; return mm; },
    /** A canvas-painted plane (screens, paper, patterns). */
    painted: function (w, h, pw, ph, draw, name) { var tex = canvasTex(w, h, draw); var mm = new T.Mesh(new T.PlaneGeometry(pw, ph), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); mm.material.name = (name || 'painted') + 'Mat'; mm.name = name || 'painted'; return mm; },
    sq: function (o, s) { var k = 1 / Math.sqrt(s); o.scale.set(o.scale.x * k, o.scale.y * s, o.scale.z * k); },
    bounce: function (k) { var n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375; return n * (k -= 2.625 / d) * k + 0.984375; },
    arc: function (k) { return 4 * k * (1 - k); },
    glintTex: glintTex, starTex: starTex, glintMat: glintMat, lum: lum
  };
  /** Pack families no longer pre-build their 50 finish × performance combos; resolve() makes each one the first time it is asked for. */
  function famCombos() {}
  function addPack(fn) {
    var before = FAM.length, src = ((document.currentScript && document.currentScript.src) || '').replace(/^.*\//, '');
    try { fn(KIT, F); } catch (e) { console.warn('[Sheroo3D] a model pack failed to register', e); }
    FAM.slice(before).forEach(function (f) { f.pack = src; famCombos(f); });
    api.families = FAM.map(function (f) { return { id: f.id, name: f.name, team: f.team, heroName: f.heroName, tags: f.tags, pack: f.pack || 'core' }; });
    buildCatalog(); try { window.dispatchEvent(new CustomEvent('sheroo3d:catalog')); } catch (e) {}
  }
  var PACK_FILES = ['sheroo-3d-pack-1.js', 'sheroo-3d-pack-2.js', 'sheroo-3d-pack-3.js', 'sheroo-3d-pack-4.js', 'sheroo-3d-pack-5.js', 'sheroo-3d-pack-6.js', 'sheroo-3d-pack-7.js', 'sheroo-3d-pack-8.js', 'sheroo-3d-icons.js', 'sheroo-3d-forge.js', 'sheroo-3d-forge-arch-a.js', 'sheroo-3d-forge-arch-b.js', 'sheroo-3d-forge-arch-c.js', 'sheroo-3d-forge-arch-d.js', 'sheroo-3d-forge-product.js', 'sheroo-3d-forge-marketing.js', 'sheroo-3d-forge-data.js', 'sheroo-3d-forge-training.js', 'sheroo-3d-forge-comms.js', 'sheroo-3d-forge-success.js'];
  var packsReady = null;
  function loadPacks() { if (!packsReady) packsReady = Promise.all(PACK_FILES.map(function (f) { return loadScript(CODE_BASE + f).catch(function () { console.warn('[Sheroo3D] could not load ' + f); }); })); return packsReady; }

  var api = { kit: KIT, extend: extend, finish: finishFor, ready: ready, catalog: catalog, families: FAM.map(function (f) { return { id: f.id, name: f.name, team: f.team, heroName: f.heroName, tags: f.tags }; }), finishes: FINISHES.map(function (f) { return { id: f.id, name: f.name }; }), perfs: PERFS, teams: TEAMS, search: search, match: match, inspect: inspect, get: function (id) { return resolve(id); }, render: render, play: play, count: 0, rebuild: buildCatalog, screens: SCREEN_KINDS, devices: DEVICE_KINDS, group: group, badges: BADGES, addPack: addPack, packs: function () { return loadPacks(); } };
  window.Sheroo3D = api;
  buildCatalog();
  (window.SHEROO3D_PACKS || []).splice(0).forEach(addPack);
  loadPacks();
  if (!window.X3G_CATALOG) loadScript(wkBase() + 'explainer-gl-catalog.js').then(function () { buildCatalog(); try { window.dispatchEvent(new CustomEvent('sheroo3d:catalog')); } catch (e) {} }).catch(function () {});
})();
