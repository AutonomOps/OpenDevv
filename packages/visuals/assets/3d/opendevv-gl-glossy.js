/**
 * assets/3d/opendevv-gl-glossy.js
 *
 * Glossy 3D objects for OpenDevv's glossy graph style (the teal "control room" look), built on the explainer-gl kit
 * (assets/3d/explainer-gl.js, window.X3G): hubs, file / type / function / route spheres, glass crystals, the glass
 * tablet, stat cards, the battery meter, the radar, the composer pill and send button, a legend tray and a small
 * constellation. Each object follows the kit's spec: named meshes, two to five named materials, a rest pose at
 * p = 0 that already reads as a product shot, and one short performance (2.2–3.2 s) with a secondary reaction.
 * Ids start with "gx-". Catalog rows are added to window.X3G_CATALOG (group "glossy").
 */
(function () {
  const X = (window.X3G = window.X3G || { defs: {}, order: [] });
  X.defs = X.defs || {};
  X.order = X.order || [];
  const def = (id, s) => {
    if (X.def) X.def(id, s);
    else {
      X.defs[id] = s;
      if (X.order.indexOf(id) < 0) X.order.push(id);
    }
  };
  const PI = Math.PI;
  const GOLD = 0xe9c27b, TEAL = 0x47dccb, PINK = 0xf07aa8, VIOLET = 0xa68bfa, GREEN = 0x4fd69c, AMBER = 0xf4a93a, INK = 0x0b2224, DEEP = 0x123c3d;
  const ROWS = [];
  const row = (id, name, emotion, use) => ROWS.push([id, name, 'glossy', emotion, use, 'opendevv-gl-glossy.js']);

  /** A glossy sphere with a soft halo; returns { g, ball, halo }. */
  const orb = (K, c, r, name) => {
    const ball = K.mesh(new K.T.SphereGeometry(r, 64, 48), K.M.gloss(c, { roughness: 0.12, clearcoat: 1 }), name);
    const halo = K.glow(c, r * 5, 0.45);
    return { g: K.grp(name + '-group', [halo, ball]), ball, halo };
  };
  /** A thin torus ring lying in the view plane. */
  const hoop = (K, c, r, t, name, op = 0.7) => K.mesh(new K.T.TorusGeometry(r, t, 12, 128), K.M.emit(c, 1.4, 0x000000, { transparent: true, opacity: op }), name);

  // 1 ─ Hub: a gold sun with turning sunburst rings; the rings flare once and settle.
  row('gx-hub', 'Hub sphere', 'flares and settles', 'the most connected node of a code graph');
  def('gx-hub', {
    name: 'Hub sphere', group: 'glossy', dur: 2.8, emotion: 'flares and settles', fit: [0.62, 0.0, 0.05], sway: 0.12,
    build(K) {
      const core = orb(K, GOLD, 0.2, 'hub');
      const r1 = hoop(K, GOLD, 0.29, 0.004, 'ring-inner');
      const r2 = hoop(K, TEAL, 0.36, 0.003, 'ring-outer', 0.45);
      const ticks = K.grp('sunburst', []);
      const tickMat = K.M.emit(GOLD, 1.6, 0x000000);
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * PI * 2, len = 0.03 + ((i * 7) % 5) * 0.012;
        const m = K.mesh(new K.T.BoxGeometry(len, 0.006, 0.006), tickMat, 'tick', [Math.cos(a) * (0.42 + len / 2), Math.sin(a) * (0.42 + len / 2), 0], [0, 0, a]);
        ticks.add(m);
      }
      const light = K.light(GOLD, 0, 2, [0, 0, 0.4]);
      const root = K.grp('gx-hub', [core.g, r1, r2, ticks, light]);
      return {
        root,
        update(t, p) {
          const flare = K.bump(p, 0.25, 0.75);
          ticks.rotation.z = t * 0.25;
          r2.rotation.z = -t * 0.15;
          ticks.scale.setScalar(1 + flare * 0.18);
          core.halo.material.opacity = 0.45 + flare * 0.45;
          core.ball.scale.setScalar(1 + K.wob(p, 0.3, 0.9, 3) * 0.06);
          light.intensity = flare * 3;
        },
      };
    },
  });

  // 2-5 ─ Node spheres by kind: a pulse ring leaves the sphere when it lights up.
  const NODE = [
    ['gx-file', 'File sphere', PINK, 'a file in the graph'],
    ['gx-type', 'Type sphere', VIOLET, 'a class, interface or component'],
    ['gx-function', 'Function sphere', GREEN, 'a function or method'],
    ['gx-route', 'Route sphere', AMBER, 'an HTTP route'],
  ];
  NODE.forEach(([id, name, c, use]) => {
    row(id, name, 'lights up', use);
    def(id, {
      name, group: 'glossy', dur: 2.4, emotion: 'lights up', fit: [0.45, 0, 0.05], sway: 0.15,
      build(K) {
        const o = orb(K, c, 0.16, id.slice(3));
        const halo = hoop(K, c, 0.24, 0.005, 'halo-ring', 0.5);
        const wave = K.ring(c, { inner: 0.92, flat: false });
        wave.scale.setScalar(0.25);
        const root = K.grp(id, [o.g, halo, wave]);
        return {
          root,
          update(t, p) {
            const on = K.seg(p, 0.1, 0.35);
            const k = K.seg(p, 0.3, 0.9);
            o.halo.material.opacity = 0.3 + on * 0.5 - k * 0.2;
            o.ball.scale.setScalar(1 + K.bump(p, 0.25, 0.5) * 0.12);
            wave.scale.setScalar(0.25 + k * 0.45);
            wave.material.opacity = k > 0 && k < 1 ? (1 - k) * 0.8 : 0;
            halo.rotation.z = t * 0.4;
          },
        };
      },
    });
  });

  // 6 ─ Crystal: a dark blue glass prism that catches the light.
  const prism = (K, h, r, name) => {
    const g = new K.T.CylinderGeometry(r, r * 1.05, h, 6, 1);
    return K.mesh(g, K.M.glass(0x2a4bb0, { opacity: 0.55, roughness: 0.05 }), name);
  };
  row('gx-crystal', 'Glass crystal', 'catches the light', 'decor around the glossy graph');
  def('gx-crystal', {
    name: 'Glass crystal', group: 'glossy', dur: 2.6, emotion: 'catches the light', fit: [0.5, 0.05, 0.12], yaw: 0.5, sway: 0.2,
    build(K) {
      const c = prism(K, 0.5, 0.14, 'crystal');
      const core = K.mesh(new K.T.CylinderGeometry(0.06, 0.07, 0.4, 6), K.M.emit(0x5fb8f5, 0.8, 0x0a1a3a), 'crystal-core');
      const cap = K.mesh(new K.T.ConeGeometry(0.14, 0.12, 6), K.M.glass(0x2a4bb0, { opacity: 0.6 }), 'crystal-tip', [0, 0.31, 0]);
      const glint = K.sweep(0xffffff, 0.3);
      const root = K.grp('gx-crystal', [c, core, cap, glint]);
      root.rotation.z = 0.25;
      return { root, update(t, p) { glint.at(K.seg(p, 0.3, 0.7), [-0.12, -0.2, 0.16], [0.1, 0.25, 0.16]); core.material.emissiveIntensity = 0.8 + K.bump(p, 0.3, 0.7) * 1.6; } };
    },
  });

  // 7 ─ Crystal cluster: three prisms rise from the ground.
  row('gx-crystals', 'Crystal cluster', 'grows', 'the glossy hero and empty states');
  def('gx-crystals', {
    name: 'Crystal cluster', group: 'glossy', dur: 3, emotion: 'grows', fit: [0.6, 0.12, 0.2], yaw: 0.4, sway: 0.15,
    build(K) {
      const parts = [[0, 0.5, 0.13, 0], [-0.17, 0.34, 0.1, 0.35], [0.16, 0.38, 0.1, -0.3]].map(([x, h, r, tilt], i) => {
        const m = prism(K, h, r, 'crystal-' + i);
        const g = K.grp('crystal-pivot-' + i, [m]);
        m.position.y = h / 2;
        g.position.set(x, 0, i ? -0.05 : 0);
        g.rotation.z = tilt;
        return g;
      });
      const glow = K.glow(0x5fb8f5, 0.9, 0.25);
      glow.position.y = 0.2;
      const root = K.grp('gx-crystals', [...parts, glow]);
      return {
        root,
        update(t, p) {
          parts.forEach((g, i) => g.scale.setScalar(Math.max(0.001, i === 0 ? 1 : 0.4 + 0.6 * K.E.out(K.seg(p, 0.1 + i * 0.15, 0.6 + i * 0.1)))));
          glow.material.opacity = 0.25 + K.bump(p, 0.4, 0.9) * 0.4;
        },
      };
    },
  });

  // 8 ─ Glass tablet: the dark slab with a teal edge light that runs around it.
  row('gx-tablet', 'Glass tablet', 'edge light runs', 'the glossy app frame');
  def('gx-tablet', {
    name: 'Glass tablet', group: 'glossy', dur: 3, emotion: 'edge light runs', fit: [0.62, 0, 0.35], yaw: -0.35,
    build(K) {
      const slab = K.mesh(K.box(1.0, 0.68, 0.04, 0.06), K.M.gloss(DEEP, { roughness: 0.25 }), 'slab');
      const screen = K.mesh(K.box(0.92, 0.6, 0.01, 0.04), K.M.emit(0x0e3a3a, 0.5, 0x061416), 'screen', [0, 0, 0.022]);
      const edge = K.mesh(new K.T.TorusGeometry(0.5, 0.006, 8, 4), K.M.emit(TEAL, 2.2, 0x000000), 'edge-light', [0, 0, 0.03], [0, 0, PI / 4], [1.42, 0.97, 1]);
      const spark = K.glow(TEAL, 0.25, 0.9);
      const root = K.grp('gx-tablet', [slab, screen, edge, spark]);
      root.rotation.x = -0.25;
      return {
        root,
        update(t, p) {
          const k = (p * 1.0 + t * 0.05) % 1;
          const per = k * 4, side = Math.floor(per), f = per - side;
          const pts = [[-0.5, -0.34], [0.5, -0.34], [0.5, 0.34], [-0.5, 0.34], [-0.5, -0.34]];
          spark.position.set(K.lerp(pts[side][0], pts[side + 1][0], f), K.lerp(pts[side][1], pts[side + 1][1], f), 0.05);
          edge.material.emissiveIntensity = 1.6 + K.bump(p, 0.2, 0.8);
        },
      };
    },
  });

  // 9 ─ Stat card: a dark glossy card lifts and its gold rim lights (the selected card).
  row('gx-stat-card', 'Stat card', 'lifts and glows gold', 'a selected count card next to a focus node');
  def('gx-stat-card', {
    name: 'Stat card', group: 'glossy', dur: 2.4, emotion: 'lifts and glows gold', fit: [0.5, 0.02, 0.25], yaw: -0.3,
    build(K) {
      const card = K.mesh(K.box(0.7, 0.32, 0.04, 0.05), K.M.gloss(0x17383a, { roughness: 0.2 }), 'card');
      const rim = K.mesh(K.box(0.72, 0.34, 0.02, 0.055), K.M.metal(GOLD, 0.2), 'gold-rim', [0, 0, -0.012]);
      const num = K.decal(K.label('22', { size: 120, color: '#F6EBD2', weight: 500 }), 0.22, 0.14, 'number');
      num.position.set(-0.16, 0.04, 0.026);
      const icon = K.mesh(new K.T.BoxGeometry(0.06, 0.06, 0.02), K.M.metal(GOLD, 0.25), 'icon', [-0.27, 0.05, 0.03], [0, 0, PI / 4]);
      const root = K.grp('gx-stat-card', [rim, card, num, icon]);
      return {
        root,
        update(t, p) {
          const up = K.E.out(K.seg(p, 0.1, 0.45)) - K.seg(p, 0.75, 1) * 0.8;
          root.position.z = up * 0.08;
          root.rotation.x = -0.18 + up * 0.12;
          rim.material.emissive = rim.material.emissive || new K.T.Color(0);
          rim.material.emissive.setHex(GOLD);
          rim.material.emissiveIntensity = 0.1 + up * 0.6;
        },
      };
    },
  });

  // 10 ─ Battery meter: three cells fill green, amber or red (relation confidence, review risk).
  row('gx-battery', 'Battery meter', 'fills up', 'confidence of a relation or risk of a change');
  def('gx-battery', {
    name: 'Battery meter', group: 'glossy', dur: 2.4, emotion: 'fills up', fit: [0.4, 0, 0.1], yaw: -0.25,
    build(K) {
      const shell = K.mesh(K.box(0.5, 0.2, 0.08, 0.05), K.M.glass(0xffffff, { opacity: 0.18 }), 'shell');
      const cap = K.mesh(K.box(0.04, 0.08, 0.06, 0.015), K.M.metal(0xd6dce4, 0.3), 'cap', [0.27, 0, 0]);
      const cols = [0xf2555a, AMBER, 0x3fd99a];
      const cells = [0, 1, 2].map((i) => K.mesh(K.box(0.13, 0.14, 0.05, 0.02), K.M.emit(0x3fd99a, 1.4, 0x0a2a1e), 'cell-' + i, [-0.15 + i * 0.15, 0, 0]));
      const root = K.grp('gx-battery', [shell, cap, ...cells]);
      return {
        root,
        update(t, p) {
          const n = Math.min(3, Math.floor(K.seg(p, 0.1, 0.7) * 3.999));
          cells.forEach((c, i) => {
            c.visible = i < Math.max(1, n);
            c.material.emissive.setHex(cols[Math.max(0, n - 1)]);
            c.scale.y = c.visible ? 1 + K.bump(p, 0.1 + i * 0.2, 0.3 + i * 0.2) * 0.15 : 1;
          });
        },
      };
    },
  });

  // 11 ─ Radar: a glass dial whose needle sweeps to the coverage gap.
  row('gx-radar', 'Radar dial', 'sweeps and locks', 'coverage gaps and updates');
  def('gx-radar', {
    name: 'Radar dial', group: 'glossy', dur: 3, emotion: 'sweeps and locks', fit: [0.55, 0, 0.3], yaw: 0.2,
    build(K) {
      const disc = K.mesh(new K.T.CylinderGeometry(0.42, 0.42, 0.02, 96), K.M.glass(0x9bf3e8, { opacity: 0.12 }), 'dial', [0, 0, 0], [PI / 2, 0, 0]);
      const rim = hoop(K, TEAL, 0.42, 0.004, 'dial-rim', 0.8);
      const inner = hoop(K, TEAL, 0.24, 0.002, 'dial-inner', 0.4);
      const needle = K.grp('needle-pivot', [K.mesh(new K.T.BoxGeometry(0.38, 0.012, 0.01), K.M.emit(0xffffff, 1.5), 'needle', [0.19, 0, 0.02])]);
      const hub = K.mesh(new K.T.SphereGeometry(0.025, 24, 16), K.M.metal(0xffffff, 0.15), 'hub', [0, 0, 0.02]);
      const blip = K.glow(PINK, 0.18, 0);
      blip.position.set(0.22, 0.14, 0.03);
      const root = K.grp('gx-radar', [disc, rim, inner, needle, hub, blip]);
      root.rotation.x = -0.35;
      return {
        root,
        update(t, p) {
          const a = K.lerp(PI * 0.9, Math.atan2(0.14, 0.22), K.E.out(K.seg(p, 0.05, 0.55)));
          needle.rotation.z = a + K.wob(p, 0.55, 0.9, 2) * 0.05;
          blip.material.opacity = K.bump(p, 0.5, 0.95) * 0.9;
        },
      };
    },
  });

  // 12 ─ Send button: a dark glossy orb with a teal arrow that nudges forward.
  row('gx-send', 'Send button', 'sends', 'the glossy composer');
  def('gx-send', {
    name: 'Send button', group: 'glossy', dur: 2.2, emotion: 'sends', fit: [0.32, 0, 0.1], sway: 0.15,
    build(K) {
      const body = K.mesh(new K.T.SphereGeometry(0.2, 64, 48, 0, PI * 2, 0, PI / 2), K.M.gloss(0x13282a, { roughness: 0.15 }), 'button', [0, 0, 0], [PI / 2, 0, 0]);
      body.scale.set(1, 0.45, 1);
      const arrow = K.mesh(K.ext(K.path('M -0.07 -0.07 L 0.09 0 L -0.07 0.07 L -0.035 0 Z'), 0.02, 0.004), K.M.emit(TEAL, 2), 'arrow', [0, 0, 0.1]);
      const glow = K.glow(TEAL, 0.5, 0.2);
      glow.position.z = 0.08;
      const root = K.grp('gx-send', [body, arrow, glow]);
      return { root, update(t, p) { const k = K.bump(p, 0.2, 0.6); arrow.position.x = k * 0.05; arrow.material.emissiveIntensity = 2 + k * 2; glow.material.opacity = 0.2 + k * 0.6; body.scale.z = 1 - K.bump(p, 0.15, 0.35) * 0.15; } };
    },
  });

  // 13 ─ Composer pill: the white glossy input with a typing caret.
  row('gx-pill', 'Composer pill', 'types', 'the glossy question box');
  def('gx-pill', {
    name: 'Composer pill', group: 'glossy', dur: 2.6, emotion: 'types', fit: [0.62, 0, 0.2], yaw: -0.2,
    build(K) {
      const pill = K.mesh(K.box(1.1, 0.18, 0.08, 0.09), K.M.gloss(0xf4fbfa, { roughness: 0.2 }), 'pill');
      const caret = K.mesh(new K.T.BoxGeometry(0.008, 0.08, 0.01), K.M.basic(0x0b2224), 'caret', [-0.42, 0, 0.045]);
      const send = K.mesh(new K.T.SphereGeometry(0.065, 48, 32), K.M.gloss(0x13282a, { roughness: 0.15 }), 'send', [0.47, 0, 0.03]);
      const root = K.grp('gx-pill', [pill, caret, send]);
      return { root, update(t, p) { caret.position.x = -0.42 + K.seg(p, 0.05, 0.7) * 0.7; caret.visible = Math.floor(t * 2.4) % 2 === 0 || p < 0.7; send.scale.setScalar(1 + K.bump(p, 0.75, 0.95) * 0.2); } };
    },
  });

  // 14 ─ Legend tray: five small orbs (hubs, files, types, functions, routes) bob in turn.
  row('gx-legend', 'Legend orbs', 'counts off', 'the glossy legend');
  def('gx-legend', {
    name: 'Legend orbs', group: 'glossy', dur: 2.6, emotion: 'counts off', fit: [0.6, 0, 0.25],
    build(K) {
      const tray = K.mesh(K.box(1.0, 0.08, 0.22, 0.04), K.M.gloss(DEEP, { roughness: 0.3 }), 'tray', [0, -0.1, 0]);
      const orbs = [GOLD, PINK, VIOLET, GREEN, AMBER].map((c, i) => K.mesh(new K.T.SphereGeometry(0.07, 48, 32), K.M.gloss(c, { roughness: 0.12 }), 'orb-' + i, [-0.36 + i * 0.18, 0, 0]));
      const root = K.grp('gx-legend', [tray, ...orbs]);
      return { root, update(t, p) { orbs.forEach((o, i) => (o.position.y = K.bump(p, 0.08 + i * 0.14, 0.3 + i * 0.14) * 0.1)); } };
    },
  });

  // 15 ─ Timeline knob: the gold-rimmed year pill that slides along its rail.
  row('gx-knob', 'Timeline knob', 'slides and clicks', 'the layer or history rail');
  def('gx-knob', {
    name: 'Timeline knob', group: 'glossy', dur: 2.6, emotion: 'slides and clicks', fit: [0.55, 0, 0.15],
    build(K) {
      const rail = K.mesh(new K.T.CylinderGeometry(0.006, 0.006, 1.0, 12), K.M.emit(TEAL, 0.6), 'rail', [0, 0, 0], [0, 0, PI / 2]);
      const knob = K.mesh(K.box(0.24, 0.11, 0.05, 0.055), K.M.gloss(0x0f2a2c, { roughness: 0.2 }), 'knob');
      const rim = K.mesh(K.box(0.26, 0.13, 0.03, 0.065), K.M.metal(GOLD, 0.2), 'knob-rim', [0, 0, -0.012]);
      const k = K.grp('knob-group', [rim, knob]);
      const root = K.grp('gx-knob', [rail, k]);
      return { root, update(t, p) { k.position.x = K.lerp(-0.3, 0.2, K.E.out(K.seg(p, 0.1, 0.5))) + K.wob(p, 0.5, 0.8, 2) * 0.02; k.scale.setScalar(1 + K.bump(p, 0.48, 0.62) * 0.08); } };
    },
  });

  // 16 ─ Constellation: a hub with satellites; light travels from the hub to each one.
  row('gx-constellation', 'Constellation', 'lights the reach', 'an answer lighting the graph');
  def('gx-constellation', {
    name: 'Constellation', group: 'glossy', dur: 3.2, emotion: 'lights the reach', fit: [0.62, 0, 0.1], sway: 0.12,
    build(K) {
      const hub = orb(K, GOLD, 0.11, 'hub');
      const sats = [[0.42, 0.18, PINK], [-0.38, 0.22, VIOLET], [0.2, -0.36, GREEN], [-0.3, -0.3, PINK], [0.05, 0.42, AMBER]].map(([x, y, c], i) => {
        const o = orb(K, c, 0.05, 'sat-' + i);
        o.g.position.set(x, y, 0);
        const line = K.mesh(K.tube([[0, 0, 0], [x * 0.5 + (i % 2 ? 0.05 : -0.05), y * 0.5, 0.02], [x, y, 0]], 0.004, 24, 6), K.M.emit(GOLD, 1.2, 0x000000, { transparent: true, opacity: 0.6 }), 'beam-' + i);
        const pulse = K.glow(0xfff1c9, 0.14, 0);
        return { o, line, pulse, x, y };
      });
      const root = K.grp('gx-constellation', [hub.g, ...sats.flatMap((s) => [s.line, s.o.g, s.pulse])]);
      return {
        root,
        update(t, p) {
          sats.forEach((s, i) => {
            const k = K.seg(p, 0.1 + i * 0.1, 0.45 + i * 0.1);
            s.pulse.position.set(s.x * k, s.y * k, 0.03);
            s.pulse.material.opacity = k > 0 && k < 1 ? 0.95 : 0;
            s.o.halo.material.opacity = 0.3 + (k >= 1 ? 0.5 : 0);
          });
          hub.halo.material.opacity = 0.5 + K.bump(p, 0.05, 0.4) * 0.4;
        },
      };
    },
  });

  window.X3G_CATALOG = (window.X3G_CATALOG || []).concat(ROWS.filter((r) => !(window.X3G_CATALOG || []).some((x) => x[0] === r[0])));
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { glossy: { name: "Glossy objects", file: "opendevv-gl-glossy.js", version: '1.1.0', date: '2026-12-14', count: 16, note: "Version stamp" } });
