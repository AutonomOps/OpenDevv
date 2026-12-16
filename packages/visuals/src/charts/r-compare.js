/** AIMinds Charts — comparison and part-to-whole renderers. Each: (data, opts, theme) → { svg, h }. */
(function boot() {
  "use strict";
  // Helmet scripts can run in any order: wait for core.js, which drains this queue when it is ready.
  if (!window.AIM_CHARTS || !window.AIM_CHARTS.coreReady) { (window.__aimChartsQ = window.__aimChartsQ || []).push(boot); return; }
  const C = window.AIM_CHARTS, R = C.R, { tx, ln, rect, circ, path, poly, smooth, arcPath, yAxis, xAxisV, labW, legend, fmt, num, cats, vals, series, hexA, sc, rng, hash } = C;
  let W = 640, H = 360; C.onSize((w, h) => { W = w; H = h; });
  const top = (o, multi, T, names) => (multi && names.length > 1 && !o.noLegend ? legend(T, names, 12, 12) : "");

  /* Bars: vertical columns or horizontal bars; grouped, stacked, 100%, sorted, rounded, highlighted. */
  R.bars = (d, o, T) => {
    let L = cats(d), S = series(d); const hz = !!o.horizontal, n = L.length, ns = S.length;
    if (o.sort && ns === 1) { const idx = L.map((_, i) => i).sort((a, b) => S[0].values[b] - S[0].values[a]); L = idx.map((i) => L[i]); S = [{ ...S[0], values: idx.map((i) => S[0].values[i]) }]; }
    const tot = L.map((_, i) => S.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0));
    const stack = o.stacked || o.normalize, max = stack ? (o.normalize ? 100 : Math.max(...tot, 1)) : Math.max(...S.flatMap((s) => s.values), 1), min = stack ? 0 : Math.min(0, ...S.flatMap((s) => s.values));
    const lg = top(o, true, T, S.map((s) => s.name)), t0 = lg ? 30 : 10, rx = o.rounded ? 5 : 2;
    let svg = "";
    if (!hz) {
      const box = { x0: 44, x1: W - 12, y0: t0, y1: H - 34 }, ax = yAxis(T, min, max, box, { suffix: o.normalize ? "%" : o.suffix, prefix: o.prefix }), bw = (box.x1 - box.x0) / n;
      svg += ax.svg;
      L.forEach((l, i) => {
        const x = box.x0 + i * bw, inner = bw * (o.thin ? 0.4 : 0.72), gx = x + (bw - inner) / 2;
        let acc = 0;
        S.forEach((s, k) => {
          const v = o.normalize ? ((s.values[i] || 0) / (tot[i] || 1)) * 100 : s.values[i] || 0, c = o.highlight != null && ns === 1 ? (i === o.highlight ? T.cat[0] : hexA(T.cat[0], 0.28)) : T.cat[k % T.cat.length];
          if (stack) { const y1 = ax.y(acc), y2 = ax.y(acc + v); svg += rect(gx, y2, inner, y1 - y2, c, { grow: "gy", tip: `${l} · ${s.name}: ${fmt(v)}`, rx: k === ns - 1 ? rx : 0 }); acc += v; }
          else { const w = inner / ns, y0 = ax.y(0), y = ax.y(v); svg += rect(gx + k * w + 1, Math.min(y, y0), w - 2, Math.abs(y0 - y), c, { grow: "gy", rx, tip: `${l} · ${s.name}: ${fmt(v)}` }); if (ns === 1 && !o.noValues) svg += tx(T, gx + inner / 2, y - 9, fmt(v, o), { anchor: "middle", fill: T.ink, w: 650, size: 11.5 }); }
        });
        svg += tx(T, x + bw / 2, box.y1 + 14, l, { anchor: "middle", size: 11 });
      });
    } else {
      const lw = labW(L), box = { x0: lw, x1: W - 40, y0: t0, y1: H - 24 }, ax = xAxisV(T, min, max, box, { suffix: o.normalize ? "%" : o.suffix, prefix: o.prefix }), bh = (box.y1 - box.y0) / n;
      svg += ax.svg;
      L.forEach((l, i) => {
        const y = box.y0 + i * bh, inner = bh * (o.thin ? 0.35 : 0.7), gy = y + (bh - inner) / 2;
        let acc = 0;
        S.forEach((s, k) => {
          const v = o.normalize ? ((s.values[i] || 0) / (tot[i] || 1)) * 100 : s.values[i] || 0, c = o.highlight != null && ns === 1 ? (i === o.highlight ? T.cat[0] : hexA(T.cat[0], 0.28)) : T.cat[k % T.cat.length];
          if (stack) { const a = ax.x(acc), b = ax.x(acc + v); svg += rect(a, gy, b - a, inner, c, { grow: "gx", tip: `${l} · ${s.name}: ${fmt(v)}`, rx: k === ns - 1 ? rx : 0 }); acc += v; }
          else { const h = inner / ns, x0 = ax.x(0), x = ax.x(v); svg += rect(Math.min(x, x0), gy + k * h + 1, Math.abs(x - x0), h - 2, c, { grow: "gx", rx, tip: `${l} · ${s.name}: ${fmt(v)}` }); if (ns === 1 && !o.noValues) svg += tx(T, x + 6, gy + inner / 2, fmt(v, o), { fill: T.ink, w: 650, size: 11.5 }); }
        });
        svg += tx(T, box.x0 - 8, y + bh / 2, l, { anchor: "end", fill: T.ink, size: 11.5 });
      });
    }
    return { svg: lg + svg };
  };
  /* Lollipop and dot plots (one or many values per category on a shared track). */
  R.dots = (d, o, T) => {
    const L = cats(d), S = series(d), all = S.flatMap((s) => s.values), lo = o.lollipop ? Math.min(0, ...all) : Math.min(...all) * 0.9, hi = Math.max(...all, 1);
    const lg = top(o, true, T, S.map((s) => s.name)), lw = labW(L), box = { x0: lw, x1: W - 20, y0: lg ? 32 : 12, y1: H - 24 }, ax = xAxisV(T, lo, hi, box, o), bh = (box.y1 - box.y0) / L.length;
    let svg = ax.svg;
    L.forEach((l, i) => {
      const y = box.y0 + (i + 0.5) * bh, vs = S.map((s) => s.values[i] || 0);
      if (o.lollipop) svg += ln(T, ax.x(Math.max(lo, 0)), y, ax.x(vs[0]), y, { c: T.cat[0], w: 2.5 });
      else svg += rect(ax.x(Math.min(...vs)), y - 5, ax.x(Math.max(...vs)) - ax.x(Math.min(...vs)), 10, hexA(T.cat[0], 0.12), { rx: 5 });
      vs.forEach((v, k) => { svg += circ(ax.x(v), y, o.lollipop ? 7 : 6.5, T.cat[k % T.cat.length], { stroke: "#FFFFFF", sw: 1.5, tip: `${l} · ${S[k].name}: ${fmt(v)}` }); });
      svg += tx(T, box.x0 - 8, y, l, { anchor: "end", fill: T.ink, size: 11.5 });
    });
    return { svg: (lg || "") + svg };
  };
  /* Two values per category: dumbbell (points + connector), range (floating bar), slope (two columns). */
  R.pair = (d, o, T) => {
    const L = cats(d), S = series(d).slice(0, 2), a = S[0] || { values: [] }, b = S[1] || { values: [] };
    if (o.slope) {
      const all = [...a.values, ...b.values], y = sc(Math.min(...all), Math.max(...all), H - 30, 40), x0 = 170, x1 = W - 170;
      let svg = tx(T, x0, 18, a.name, { anchor: "middle", fill: T.ink, w: 650 }) + tx(T, x1, 18, b.name, { anchor: "middle", fill: T.ink, w: 650 }) + ln(T, x0, 30, x0, H - 20) + ln(T, x1, 30, x1, H - 20);
      L.forEach((l, i) => { const up = b.values[i] >= a.values[i], c = up ? T.cat[0] : T.cat[1]; svg += path(poly([[x0, y(a.values[i])], [x1, y(b.values[i])]]), { stroke: c, sw: 2.5, draw: true }) + circ(x0, y(a.values[i]), 5, c) + circ(x1, y(b.values[i]), 5, c) + tx(T, x0 - 10, y(a.values[i]), `${l} ${fmt(a.values[i])}`, { anchor: "end", size: 11 }) + tx(T, x1 + 10, y(b.values[i]), `${fmt(b.values[i])} ${l}`, { size: 11 }); });
      return { svg };
    }
    const all = [...a.values, ...b.values], lw = labW(L), lg = legend(T, [a.name, b.name], 12, 12), box = { x0: lw, x1: W - 20, y0: 32, y1: H - 24 }, ax = xAxisV(T, o.range ? Math.min(...all) * 0.9 : Math.min(...all) * 0.9, Math.max(...all), box, o), bh = (box.y1 - box.y0) / L.length;
    let svg = lg + ax.svg;
    L.forEach((l, i) => { const y = box.y0 + (i + 0.5) * bh, p = ax.x(a.values[i]), q = ax.x(b.values[i]);
      svg += o.range ? rect(Math.min(p, q), y - bh * 0.28, Math.abs(q - p), bh * 0.56, T.cat[0], { rx: 4, op: 0.85, grow: "gx", tip: `${l}: ${fmt(a.values[i])}–${fmt(b.values[i])}` }) : ln(T, p, y, q, y, { c: T.cat[2] || T.mute, w: 3 }) + circ(p, y, 6.5, T.cat[0], { tip: `${a.name}: ${fmt(a.values[i])}` }) + circ(q, y, 6.5, T.cat[1], { tip: `${b.name}: ${fmt(b.values[i])}` });
      svg += tx(T, box.x0 - 8, y, l, { anchor: "end", fill: T.ink, size: 11.5 }); });
    return { svg };
  };
  /* Bullet: actual bar over qualitative ranges with a target tick. data.items [{label, value, target, max, ranges}] */
  R.bullet = (d, o, T) => {
    const it = (d.items || []).slice(0, 6), lw = labW(it.map((x) => x.label || "")), rowH = (H - 20) / Math.max(1, it.length);
    let svg = "";
    it.forEach((x, i) => { const max = num(x.max) || Math.max(num(x.value), num(x.target)) * 1.25 || 100, X = sc(0, max, lw, W - 30), y = 10 + i * rowH, h = rowH * 0.5;
      const rg = (x.ranges || [max * 0.5, max * 0.8, max]).map(num); rg.forEach((r, k) => { svg += rect(lw, y, X(r) - lw, h, hexA(T.cat[0], 0.1 + (rg.length - k) * 0.06)); });
      svg += rect(lw, y + h * 0.32, X(num(x.value)) - lw, h * 0.36, T.cat[0], { grow: "gx", tip: `${x.label}: ${fmt(num(x.value))}` }) + ln(T, X(num(x.target)), y - 2, X(num(x.target)), y + h + 2, { c: T.ink, w: 3 }) + tx(T, lw - 8, y + h / 2, x.label || "", { anchor: "end", fill: T.ink }) + tx(T, X(num(x.value)) + 6, y + h + 12, fmt(num(x.value), o), { size: 10.5 }); });
    return { svg };
  };
  /* Waterfall: running total with rises and falls; opts.total adds the end column. */
  R.waterfall = (d, o, T) => {
    const L = cats(d), V = vals(d), pts = [];
    let acc = 0; V.forEach((v, i) => { pts.push([acc, acc + v, L[i], v]); acc += v; }); if (o.total !== false) pts.push([0, acc, d.totalLabel || "Total", acc]);
    const lo = Math.min(0, ...pts.map((p) => Math.min(p[0], p[1]))), hi = Math.max(...pts.map((p) => Math.max(p[0], p[1])), 1), box = { x0: 44, x1: W - 10, y0: 14, y1: H - 34 }, ax = yAxis(T, lo, hi, box, o), bw = (box.x1 - box.x0) / pts.length;
    let svg = ax.svg;
    pts.forEach(([a, b, l, v], i) => { const last = o.total !== false && i === pts.length - 1, c = last ? T.ink.startsWith("var") ? "#1F2937" : T.ink : v >= 0 ? T.cat[2] || T.cat[0] : T.cat[1], x = box.x0 + i * bw + bw * 0.16, w = bw * 0.68;
      svg += rect(x, ax.y(Math.max(a, b)), w, Math.abs(ax.y(a) - ax.y(b)), c, { rx: 3, tip: `${l}: ${v >= 0 ? "+" : ""}${fmt(v)}` }) + tx(T, x + w / 2, ax.y(Math.max(a, b)) - 9, `${v >= 0 && !last ? "+" : ""}${fmt(v, o)}`, { anchor: "middle", fill: T.ink, w: 650, size: 11 }) + tx(T, x + w / 2, box.y1 + 14, l, { anchor: "middle", size: 10.5 });
      if (i < pts.length - 1) svg += ln(T, x + w, ax.y(b), x + bw, ax.y(b), { dash: "3 3" }); });
    return { svg };
  };
  /* Pareto: sorted bars + cumulative percentage line. */
  R.pareto = (d, o, T) => {
    const idx = cats(d).map((_, i) => i).sort((a, b) => vals(d)[b] - vals(d)[a]), L = idx.map((i) => cats(d)[i]), V = idx.map((i) => vals(d)[i]), tot = V.reduce((a, b) => a + b, 0) || 1;
    const box = { x0: 44, x1: W - 44, y0: 14, y1: H - 34 }, ax = yAxis(T, 0, Math.max(...V, 1), box, o), bw = (box.x1 - box.x0) / L.length, yp = sc(0, 100, box.y1, box.y0);
    let svg = ax.svg, acc = 0; const pts = [];
    L.forEach((l, i) => { const x = box.x0 + i * bw; svg += rect(x + bw * 0.14, ax.y(V[i]), bw * 0.72, ax.y(0) - ax.y(V[i]), T.cat[0], { grow: "gy", rx: 3, tip: `${l}: ${fmt(V[i])}` }) + tx(T, x + bw / 2, box.y1 + 14, l, { anchor: "middle", size: 10.5 }); acc += V[i]; pts.push([x + bw / 2, yp((acc / tot) * 100)]); });
    svg += path(poly(pts), { stroke: T.cat[1], sw: 2.5, draw: true }) + pts.map((p) => circ(p[0], p[1], 4, T.cat[1])).join("") + [0, 50, 80, 100].map((v) => tx(T, box.x1 + 6, yp(v), `${v}%`, { size: 10.5 })).join("") + ln(T, box.x0, yp(80), box.x1, yp(80), { dash: "4 4", c: T.cat[1] });
    return { svg };
  };
  /* Opposed bars around a centre: population pyramid / butterfly (two series) and diverging Likert stacks (2n series). */
  R.opposed = (d, o, T) => {
    const L = cats(d), S = series(d), lg = legend(T, S.map((s) => s.name), 12, 12), cx = W / 2, box = { y0: 32, y1: H - 16 }, bh = (box.y1 - box.y0) / L.length;
    let svg = lg;
    if (o.likert) {
      const half = Math.floor(S.length / 2), tot = L.map((_, i) => S.reduce((a, s) => a + s.values[i], 0) || 1), k = (W / 2 - 90) / 100;
      L.forEach((l, i) => { const y = box.y0 + i * bh + bh * 0.18, h = bh * 0.64; let neg = 0, pos = 0;
        S.forEach((s, j) => { const p = (s.values[i] / tot[i]) * 100, c = T.div[Math.round((j / Math.max(1, S.length - 1)) * (T.div.length - 1))]; if (j < half) { neg += p; } });
        let xn = cx - neg * k; S.forEach((s, j) => { const p = (s.values[i] / tot[i]) * 100, c = T.div[Math.round((j / Math.max(1, S.length - 1)) * (T.div.length - 1))]; svg += rect(xn, y, p * k, h, c, { tip: `${l} · ${s.name}: ${Math.round(p)}%` }); xn += p * k; });
        svg += tx(T, 12, y + h / 2, l, { fill: T.ink, size: 11 }); });
      return { svg: svg + ln(T, cx, box.y0 - 4, cx, box.y1, { c: T.ink, w: 1.5 }) };
    }
    const a = S[0] || { values: [] }, b = S[1] || { values: [] }, max = Math.max(...a.values, ...b.values, 1), k = (W / 2 - 60) / max;
    L.forEach((l, i) => { const y = box.y0 + i * bh + bh * 0.12, h = bh * 0.76; svg += rect(cx - 26 - a.values[i] * k, y, a.values[i] * k, h, T.cat[0], { rx: 2, tip: `${l} · ${a.name}: ${fmt(a.values[i])}` }) + rect(cx + 26, y, b.values[i] * k, h, T.cat[1], { rx: 2, tip: `${l} · ${b.name}: ${fmt(b.values[i])}` }) + tx(T, cx, y + h / 2, l, { anchor: "middle", size: 10.5, fill: T.ink }); });
    return { svg };
  };
  /* Pie, donut, semicircle donut and gauge-like half rings. */
  R.pie = (d, o, T) => {
    const L = cats(d), V = vals(d), tot = V.reduce((a, b) => a + b, 0) || 1, semi = !!o.semi, n = L.length;
    const fz = Math.max(10.5, Math.min(12.5, H / 26)), items = L.map((l, i) => `${l} · ${fmt(V[i])}`), legW = Math.min(W * 0.44, Math.max(0, ...items.map((t) => t.length * fz * 0.58)) + 22), lh = fz * 1.8;
    let cx, cy, r, side = false;
    if (semi) { r = Math.max(30, Math.min(W / 2 - 14, H - 46)); cx = W / 2; cy = Math.min(H - 30, (H + r) / 2 + 10); }
    else { side = W - legW - 24 >= Math.min(H, W) * 0.7; r = side ? Math.max(30, Math.min(H / 2 - 6, (W - legW - 30) / 2)) : Math.max(30, Math.min(W / 2 - 8, (H - Math.ceil(n / 2) * lh - 16) / 2)); cx = side ? Math.max(r + 4, (W - (2 * r + 26 + legW)) / 2 + r) : W / 2; cy = side ? H / 2 : r + 6; }
    const r0 = o.donut || semi ? r * (o.thin ? 0.78 : 0.6) : 0, pz = Math.max(9.5, Math.min(13, r * 0.1));
    let a = semi ? -Math.PI / 2 : 0, svg = "";
    const span = semi ? Math.PI : Math.PI * 2;
    V.forEach((v, i) => { const s = (v / tot) * span; svg += path(arcPath(cx, cy, r0, r, a, a + s - 0.004), { fill: T.cat[i % T.cat.length], tip: `${L[i]}: ${fmt(v)} (${Math.round((v / tot) * 100)}%)` }); const m = a + s / 2, lr = r0 ? (r + r0) / 2 : r * 0.64; if (s > 0.25) svg += tx(T, cx + lr * Math.sin(m), cy - lr * Math.cos(m), `${Math.round((v / tot) * 100)}%`, { anchor: "middle", fill: "#FFFFFF", w: 700, size: pz }); a += s; });
    if (r0) { const cz = Math.max(14, Math.min(30, r0 * 0.42)); svg += tx(T, cx, cy - (semi ? cz * 0.9 : cz * 0.18), fmt(o.center != null ? o.center : tot, o), { anchor: "middle", fill: T.ink, w: 750, size: cz }) + tx(T, cx, cy + (semi ? 2 : cz * 0.72), d.centerLabel || "Total", { anchor: "middle", size: Math.max(10, cz * 0.4) }); }
    if (!semi && side) { const lx = cx + r + 26, ly = cy - (n * lh) / 2 + lh / 2; svg += L.map((l, i) => circ(lx + 6, ly + i * lh, 6, T.cat[i % T.cat.length]) + tx(T, lx + 18, ly + i * lh, items[i], { fill: T.ink, size: fz })).join(""); }
    else if (!semi) { const cw = W / 2; svg += L.map((l, i) => { const x = (i % 2) * cw + 8, y = cy + r + 12 + Math.floor(i / 2) * lh + lh / 2; return circ(x + 5, y, 5, T.cat[i % T.cat.length]) + tx(T, x + 15, y, items[i], { fill: T.ink, size: fz * 0.95 }); }).join(""); }
    return { svg };
  };

  R.polar = (d, o, T) => {
    const L = cats(d), V = vals(d), max = Math.max(...V, 1), cx = W / 2, cy = H / 2 + (o.radialbar ? 0 : 2), R0 = o.radialbar ? Math.max(30, Math.min(W / 2 - 8, H / 2 - 8)) : Math.max(30, Math.min(W / 2 - 54, H / 2 - 22));
    let svg = "";
    if (o.radialbar) { V.forEach((v, i) => { const r1 = R0 - i * (R0 - 40) / L.length, r0 = r1 - (R0 - 40) / L.length + 4; svg += path(arcPath(cx, cy, r0, r1, 0, Math.PI * 1.6 * (v / max) + 0.01), { fill: T.cat[i % T.cat.length], tip: `${L[i]}: ${fmt(v)}` }) + tx(T, cx - 6, cy - (r0 + r1) / 2, `${L[i]} ${fmt(v)}`, { anchor: "end", size: 10.5, fill: T.ink }); }); return { svg }; }
    const s = (Math.PI * 2) / L.length;
    V.forEach((v, i) => { const r = Math.sqrt(v / max) * R0; svg += path(arcPath(cx, cy, 0, r, i * s + 0.01, (i + 1) * s - 0.01), { fill: T.cat[i % T.cat.length], op: 0.9, tip: `${L[i]}: ${fmt(v)}` }) + tx(T, cx + (R0 + 14) * Math.sin(i * s + s / 2), cy - (R0 + 14) * Math.cos(i * s + s / 2), L[i], { anchor: "middle", size: 10.5 }); });
    return { svg };
  };
  /* Radar (spider) with one polygon per series. */
  R.radar = (d, o, T) => {
    const L = cats(d), S = series(d), max = Math.max(...S.flatMap((s) => s.values), 1), cx = W / 2, cy = H / 2 + 12, Rr = Math.max(30, Math.min(W / 2 - 58, H / 2 - 34)), n = L.length, P = (i, r) => [cx + r * Math.sin((i / n) * Math.PI * 2), cy - r * Math.cos((i / n) * Math.PI * 2)];
    let svg = legend(T, S.map((s) => s.name), 12, 12);
    [0.25, 0.5, 0.75, 1].forEach((k) => { svg += path(`${poly(L.map((_, i) => P(i, Rr * k)))}Z`, { stroke: T.line, sw: 1 }); });
    L.forEach((l, i) => { svg += ln(T, cx, cy, ...P(i, Rr)) + tx(T, ...P(i, Rr + 16), l, { anchor: "middle", size: 10.5 }); });
    S.forEach((s, k) => { svg += path(`${poly(s.values.map((v, i) => P(i, (v / max) * Rr)))}Z`, { fill: T.cat[k % T.cat.length], op: 0.22, stroke: T.cat[k % T.cat.length], sw: 2.2, tip: s.name }); });
    return { svg };
  };
  /* Unit charts, sized to fill the box: waffle (10 × 10, largest-remainder shares), icon array (dots or people), pictogram rows. */
  const niceUnit = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x || 1))), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
  const person = (cx, cy, s, fill, t) => `<g class="ac-m ac-pop">${tip(t)}<circle cx="${C.r2(cx)}" cy="${C.r2(cy - s * 0.2)}" r="${C.r2(s * 0.17)}" fill="${fill}"/><rect x="${C.r2(cx - s * 0.24)}" y="${C.r2(cy + s * 0.02)}" width="${C.r2(s * 0.48)}" height="${C.r2(s * 0.36)}" rx="${C.r2(s * 0.2)}" fill="${fill}"/></g>`;
  const tip = (s) => (s ? `<title>${C.esc(s)}</title>` : "");
  R.units = (d, o, T) => {
    const L = cats(d), V = vals(d), n = L.length, tot = V.reduce((a, b) => a + b, 0) || 1;
    if (!n) return { svg: "" };
    const fz = Math.max(10.5, Math.min(13.5, H / 24)), col = (i) => (o.highlight != null ? (i === o.highlight ? T.cat[0] : "#B9BFC9") : T.cat[i % T.cat.length]);
    let svg = "";
    if (o.pictogram) {
      const mxV = Math.max(...V, 1), unit = num(o.unit) || niceUnit(mxV / 14), K = Math.max(1, ...V.map((v) => Math.round(v / unit)));
      const lw = Math.min(W * 0.32, labW(L, fz)), vw = Math.min(W * 0.16, fz * 4.6), top = fz + 16, rowH = (H - top - 2) / n;
      const pitch = Math.max(6, Math.min((W - lw - vw - 14) / K, rowH * 1.15)), rad = Math.min(pitch * 0.4, rowH * 0.36);
      svg += circ(8 + rad * 0.7, fz / 2 + 4, rad * 0.7, T.cat[0]) + tx(T, 14 + rad * 1.6, fz / 2 + 4, `= ${fmt(unit, o)}`, { fill: T.ink, w: 650, size: fz * 0.92 });
      L.forEach((l, i) => { const k = Math.round(V[i] / unit), y = top + i * rowH + rowH / 2, x0 = lw + 6;
        svg += tx(T, lw - 4, y, l, { anchor: "end", fill: T.ink, size: fz, w: 550 });
        for (let j = 0; j < k; j++) { const x = x0 + j * pitch + pitch / 2; svg += o.person ? person(x, y, rad * 2.4, col(i), `${l}: ${fmt(V[i])}`) : circ(x, y, rad, col(i), { tip: `${l}: ${fmt(V[i])}` }).replace('class="ac-m ac-pop"', `class="ac-m ac-pop" style="animation-delay:${Math.min(900, j * 35 + i * 60)}ms"`); }
        svg += tx(T, x0 + k * pitch + 8, y, fmt(V[i], o), { fill: T.ink, w: 700, size: fz }); });
      return { svg };
    }
    const raw = V.map((v) => (v / tot) * 100), pct = raw.map(Math.floor); let rem = 100 - pct.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - pct[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, rem)).forEach(([, i]) => { pct[i]++; });
    const cells = []; pct.forEach((p, i) => { for (let j = 0; j < p; j++) cells.push(i); }); while (cells.length < 100) cells.push(n - 1);
    const items = L.map((l, i) => `${l} · ${pct[i]}%`), legW = Math.min(W * 0.42, Math.max(...items.map((t) => t.length * fz * 0.56)) + 24), lh = fz * 1.75;
    const side = W - legW - 22 >= Math.min(H, W) * 0.62;
    const s = side ? Math.min((W - legW - 22) / 10, (H - 4) / 10) : Math.min((W - 6) / 10, (H - Math.ceil(n / 2) * lh - 12) / 10), gw = s * 10;
    const ox = side ? Math.max(2, (W - (gw + 22 + legW)) / 2) : (W - gw) / 2, oy = side ? (H - gw) / 2 : 4, g = s * 0.13;
    cells.slice(0, 100).forEach((c, j) => { const x = ox + (j % 10) * s, y = oy + Math.floor(j / 10) * s, delay = `animation-delay:${Math.min(800, (j % 10) * 22 + Math.floor(j / 10) * 40)}ms`, t = `${L[c]} · ${pct[c]}%`;
      svg += o.person ? person(x + s / 2, y + s / 2, s * 0.92, col(c), t).replace('class="ac-m ac-pop"', `class="ac-m ac-pop" style="${delay}"`) : o.dots ? circ(x + s / 2, y + s / 2, s * 0.39, col(c), { tip: t }).replace('class="ac-m ac-pop"', `class="ac-m ac-pop" style="${delay}"`) : rect(x + g / 2, y + g / 2, s - g, s - g, col(c), { rx: C.r2(s * 0.2), tip: t }).replace('class="ac-m"', `class="ac-m ac-pop" style="${delay}"`); });
    if (side) { const ly = H / 2 - (n * lh) / 2 + lh / 2, lx = ox + gw + 22; items.forEach((t, i) => { svg += circ(lx + 6, ly + i * lh, Math.min(7, fz * 0.5), col(i)) + tx(T, lx + 18, ly + i * lh, L[i], { fill: T.ink, size: fz, w: 550 }) + tx(T, W - 4, ly + i * lh, `${pct[i]}%`, { anchor: "end", fill: T.ink, size: fz, w: 700 }); }); }
    else { const cw = W / 2; items.forEach((t, i) => { const x = (i % 2) * cw + 8, y = oy + gw + 10 + Math.floor(i / 2) * lh + lh / 2; svg += circ(x + 5, y, Math.min(6, fz * 0.45), col(i)) + tx(T, x + 16, y, t, { fill: T.ink, size: fz * 0.95 }); }); }
    return { svg };
  };
  /* Proportional area circles (icon chart) and gauge / progress rings / progress bars (kpi items). */
  R.areas = (d, o, T) => { const L = cats(d), V = vals(d), max = Math.max(...V, 1), n = L.length, bw = (W - 40) / n; let svg = ""; L.forEach((l, i) => { const r = Math.sqrt(V[i] / max) * Math.min(bw / 2 - 6, 110), x = 20 + bw * (i + 0.5); svg += circ(x, H / 2 - 10, r, T.cat[i % T.cat.length], { op: 0.92, tip: `${l}: ${fmt(V[i])}` }) + tx(T, x, H - 34, l, { anchor: "middle", fill: T.ink, size: 11.5 }) + tx(T, x, H - 18, fmt(V[i], o), { anchor: "middle", size: 11 }); }); return { svg }; };
  R.gauge = (d, o, T) => {
    const it = d.items || [{ label: d.label || "Score", value: d.value, max: d.max || 100, target: d.target }], n = it.length;
    let svg = "";
    if (o.bars) { it.forEach((x, i) => { const y = 24 + i * ((H - 40) / n), w = W - 220, p = Math.min(1, num(x.value) / (num(x.max) || 100)); svg += tx(T, 20, y + 8, x.label, { fill: T.ink, w: 600, size: 12 }) + rect(170, y, w, 16, hexA(T.cat[i % T.cat.length], 0.14), { rx: 8 }) + rect(170, y, w * p, 16, T.cat[i % T.cat.length], { rx: 8, grow: "gx" }) + tx(T, 180 + w, y + 8, `${Math.round(p * 100)}%`, { fill: T.ink, w: 650, size: 12 }); }); return { svg }; }
    const cw = W / n;
    it.forEach((x, i) => { const cx = cw * (i + 0.5), cy = o.rings ? H / 2 : H - 80, r = Math.min(cw / 2 - 16, o.rings ? 110 : 150), p = Math.min(1, num(x.value) / (num(x.max) || 100)), span = o.rings ? Math.PI * 2 : Math.PI, a0 = o.rings ? 0 : -Math.PI / 2;
      svg += path(arcPath(cx, cy, r * 0.78, r, a0, a0 + span - 0.001), { fill: hexA(T.cat[i % T.cat.length], 0.14) }) + path(arcPath(cx, cy, r * 0.78, r, a0, a0 + span * p + 0.001), { fill: T.cat[i % T.cat.length] });
      if (!o.rings && x.target != null) { const ta = a0 + span * Math.min(1, num(x.target) / (num(x.max) || 100)); svg += ln(T, cx + r * 0.7 * Math.sin(ta), cy - r * 0.7 * Math.cos(ta), cx + r * 1.06 * Math.sin(ta), cy - r * 1.06 * Math.cos(ta), { c: T.ink, w: 3 }); }
      if (!o.rings && !o.noNeedle) { const na = a0 + span * p; svg += ln(T, cx, cy, cx + r * 0.62 * Math.sin(na), cy - r * 0.62 * Math.cos(na), { c: T.ink.startsWith("var") ? "#1F2937" : T.ink, w: 3 }) + circ(cx, cy, 6, T.ink.startsWith("var") ? "#1F2937" : T.ink); }
      svg += tx(T, cx, cy + (o.rings ? 0 : 30), fmt(num(x.value), o), { anchor: "middle", fill: T.ink, w: 750, size: 24 }) + tx(T, cx, cy + (o.rings ? 24 : 52), x.label || "", { anchor: "middle", size: 12 }); });
    return { svg };
  };
  /* Funnel and pyramid. */
  R.funnel = (d, o, T) => {
    const L = cats(d), V = vals(d), n = L.length;
    if (!n) return { svg: "" };
    const max = Math.max(...V, 1), fz = Math.max(10.5, Math.min(13.5, H / 22)), lw = Math.min(W * 0.3, labW(L, fz) + 2), rw = o.pyramid ? 4 : Math.min(W * 0.18, fz * 6);
    const x0 = lw + 8, x1 = W - rw - 6, fw = Math.max(40, x1 - x0), cx = x0 + fw / 2, gap = Math.max(2, Math.min(6, H * 0.014)), bh = (H - 4 - gap * (n - 1)) / n, minW = fw * 0.16, uid = Math.random().toString(36).slice(2, 7);
    const wid = (i) => (o.pyramid ? minW + (fw - minW) * ((i + 1) / n) : minW + (fw - minW) * (Math.max(0, V[i]) / max));
    let svg = "", defs = "";
    L.forEach((l, i) => {
      const y = 2 + i * (bh + gap), wt = o.pyramid ? (i ? wid(i - 1) : minW * 0.35) : wid(i), wb = o.pyramid ? wid(i) : i < n - 1 ? wid(i + 1) : wid(i) * 0.84, c = T.cat[i % T.cat.length], dl = `animation-delay:${i * 90}ms`;
      defs += `<linearGradient id="fnG${uid}${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.mixHex(c, "#FFFFFF", 0.16)}"/><stop offset="1" stop-color="${C.mixHex(c, "#000000", 0.1)}"/></linearGradient>`;
      svg += `<path class="ac-m ac-gc" style="${dl}" d="M${C.r2(cx - wt / 2)},${C.r2(y)}L${C.r2(cx + wt / 2)},${C.r2(y)}L${C.r2(cx + wb / 2)},${C.r2(y + bh)}L${C.r2(cx - wb / 2)},${C.r2(y + bh)}Z" fill="url(#fnG${uid}${i})" stroke-linejoin="round"><title>${C.esc(`${l}: ${fmt(V[i], o)}`)}</title></path>`;
      const inside = Math.min(wt, wb) > fmt(V[i], o).length * fz * 0.62 + 12;
      svg += tx(T, lw, y + bh / 2, l, { anchor: "end", fill: T.ink, size: fz, w: 600 });
      svg += tx(T, inside ? cx : cx + Math.max(wt, wb) / 2 + 8, y + bh / 2, fmt(V[i], o), { anchor: inside ? "middle" : "start", fill: inside ? "#FFFFFF" : T.ink, size: fz, w: 700 });
      if (!o.pyramid && i) { const two = bh > fz * 2.6; svg += tx(T, W - 4, y + bh / 2 - (two ? fz * 0.62 : 0), `↓ ${Math.round((V[i] / (V[i - 1] || 1)) * 100)}%`, { anchor: "end", fill: T.ink, size: fz, w: 650 }); if (two) svg += tx(T, W - 4, y + bh / 2 + fz * 0.72, `${Math.round((V[i] / (V[0] || 1)) * 100)}% of ${L[0]}`.slice(0, 22), { anchor: "end", size: fz * 0.82 }); }
    });
    return { svg: `<defs>${defs}</defs>${svg}` };
  };
  /* Marimekko: column width = category total, segments = shares. */
  R.marimekko = (d, o, T) => {
    const L = cats(d), S = series(d), tot = L.map((_, i) => S.reduce((a, s) => a + s.values[i], 0)), all = tot.reduce((a, b) => a + b, 0) || 1, lg = legend(T, S.map((s) => s.name), 12, 12), y0 = 30, y1 = H - 26;
    let x = 20, svg = lg;
    L.forEach((l, i) => { const w = ((W - 40) * tot[i]) / all; let y = y1; S.forEach((s, k) => { const h = ((y1 - y0) * s.values[i]) / (tot[i] || 1); svg += rect(x + 1, y - h + 1, w - 2, h - 2, T.cat[k % T.cat.length], { tip: `${l} · ${s.name}: ${fmt(s.values[i])}` }); y -= h; }); svg += tx(T, x + w / 2, y1 + 12, l, { anchor: "middle", size: 10.5 }); x += w; });
    return { svg };
  };
  /* Matrix chart (filled / hollow dots), table chart (conditional colour), categorical scatter (bubbles at intersections), heatmap. */
  R.grid = (d, o, T) => {
    const rows = (d.rows || []).map(String), cols = (d.cols || []).map(String), M = (d.values || []).map((r) => (r || []).map(num)), flat = M.flat(), lo = Math.min(...flat), hi = Math.max(...flat, lo + 1), lw = labW(rows), cw = (W - lw - 10) / Math.max(1, cols.length), rh = (H - 40) / Math.max(1, rows.length);
    let svg = cols.map((c, j) => tx(T, lw + cw * (j + 0.5), 14, c, { anchor: "middle", fill: T.ink, size: 10.5 })).join("");
    rows.forEach((r, i) => { const y = 30 + i * rh; svg += tx(T, lw - 8, y + rh / 2, r, { anchor: "end", fill: T.ink, size: 11 });
      cols.forEach((c, j) => { const v = (M[i] || [])[j] || 0, t = (v - lo) / (hi - lo), x = lw + j * cw;
        if (o.matrix) svg += circ(x + cw / 2, y + rh / 2, Math.min(cw, rh) * 0.28, v ? T.cat[0] : "none", { stroke: T.cat[0], sw: 2.5, tip: `${r} · ${c}: ${v ? "Yes" : "No"}` });
        else if (o.bubbles) svg += ln(T, x + cw / 2, 30, x + cw / 2, H - 10) + circ(x + cw / 2, y + rh / 2, Math.sqrt(Math.max(0, t)) * Math.min(cw, rh) * 0.46 + 2, T.cat[i % T.cat.length], { op: 0.85, tip: `${r} · ${c}: ${fmt(v)}` });
        else if (o.corr) svg += circ(x + cw / 2, y + rh / 2, Math.abs(v) * Math.min(cw, rh) * 0.44, C.divAt(T, (v + 1) / 2), { tip: `${r} · ${c}: ${v.toFixed(2)}` });
        else { const f = o.table ? C.seqAt(T, t * 0.85) : C.seqAt(T, t); svg += rect(x + 1.5, y + 1.5, cw - 3, rh - 3, f, { rx: 5, tip: `${r} · ${c}: ${fmt(v)}` }) + (cw > 30 && rh > 16 ? tx(T, x + cw / 2, y + rh / 2, fmt(v, o), { anchor: "middle", fill: t > 0.55 ? "#FFFFFF" : "#0F1522", w: o.table ? 600 : 500, size: 10.5 }) : ""); } }); });
    return { svg };
  };
  /* Treemap (squarified), icicle, sunburst, circle packing, convex (Voronoi) treemap, dendrogram / org chart. */
  const leaves = (n) => (n.children && n.children.length ? n.children.reduce((a, c) => a + leaves(c), 0) : num(n.value) || 1);
  function squarify(items, x, y, w, h) {
    const out = [], tot = items.reduce((a, b) => a + b.v, 0) || 1, area = w * h, list = items.map((it) => ({ ...it, a: (it.v / tot) * area }));
    let row = [], X = x, Y = y, Wd = w, Ht = h;
    const worst = (r, side) => { const s = r.reduce((a, b) => a + b.a, 0), mx = Math.max(...r.map((t) => t.a)), mn = Math.min(...r.map((t) => t.a)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
    const lay = (r) => { const s = r.reduce((a, b) => a + b.a, 0); if (Wd >= Ht) { const cw = s / Ht; let yy = Y; r.forEach((t) => { const hh = t.a / cw; out.push({ ...t, x: X, y: yy, w: cw, h: hh }); yy += hh; }); X += cw; Wd -= cw; } else { const rh = s / Wd; let xx = X; r.forEach((t) => { const ww = t.a / rh; out.push({ ...t, x: xx, y: Y, w: ww, h: rh }); xx += ww; }); Y += rh; Ht -= rh; } };
    list.sort((a, b) => b.a - a.a).forEach((t) => { const side = Math.min(Wd, Ht); if (!row.length || worst([...row, t], side) <= worst(row, side)) row.push(t); else { lay(row); row = [t]; } });
    if (row.length) lay(row);
    return out;
  }
  R.tree = (d, o, T) => {
    const root = d.children ? d : { name: d.name || "All", children: d.items || [] }, kids = root.children || [];
    let svg = "";
    if (o.layout === "treemap" || o.layout === "voronoi") {
      const tops = squarify(kids.map((c, i) => ({ v: leaves(c), c, i })), 6, 6, W - 12, H - 12);
      if (o.layout === "voronoi") {
        const sites = tops.map((t) => ({ x: t.x + t.w / 2, y: t.y + t.h / 2, t }));
        sites.forEach((s, i) => { let P = [[6, 6], [W - 6, 6], [W - 6, H - 6], [6, H - 6]]; sites.forEach((q, j) => { if (i === j) return; const mx = (s.x + q.x) / 2, my = (s.y + q.y) / 2, nx = q.x - s.x, ny = q.y - s.y, side = (p) => (p[0] - mx) * nx + (p[1] - my) * ny, N = []; P.forEach((p, k) => { const r = P[(k + 1) % P.length], a = side(p), b = side(r); if (a <= 0) N.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); N.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]); } }); P = N; });
          svg += path(`${poly(P)}Z`, { fill: T.cat[s.t.i % T.cat.length], stroke: "#FFFFFF", sw: 3, tip: `${s.t.c.name}: ${fmt(s.t.v)}` }) + tx(T, s.x, s.y, s.t.c.name, { anchor: "middle", fill: "#FFFFFF", w: 700, size: 12 }); });
        return { svg };
      }
      tops.forEach((t) => { const col = T.cat[t.i % T.cat.length], subs = t.c.children && t.c.children.length ? squarify(t.c.children.map((c) => ({ v: num(c.value) || 1, c })), t.x + 3, t.y + 22, t.w - 6, t.h - 25) : [];
        svg += rect(t.x + 2, t.y + 2, t.w - 4, t.h - 4, col, { rx: 6, op: subs.length ? 0.35 : 0.95, tip: `${t.c.name}: ${fmt(t.v)}` }) + tx(T, t.x + 10, t.y + 13, t.c.name, { fill: "#0F1522", w: 750, size: 12 });
        subs.forEach((s) => { svg += rect(s.x + 1, s.y + 1, s.w - 2, s.h - 2, col, { rx: 4, tip: `${s.c.name}: ${fmt(s.v)}` }) + (s.w > 46 && s.h > 30 ? tx(T, s.x + 7, s.y + 13, s.c.name, { fill: "#FFFFFF", w: 600, size: 10.5 }) + tx(T, s.x + 7, s.y + 27, fmt(s.v, o), { fill: "#FFFFFF", w: 750, size: 11 }) : ""); }); });
      return { svg };
    }
    if (o.layout === "sunburst" || o.layout === "icicle") {
      const tot = leaves(root), cx = W / 2, cy = H / 2, depthOf = (nd) => (nd.children && nd.children.length ? 1 + Math.max(...nd.children.map(depthOf)) : 0), dMax = Math.max(1, depthOf(root)), ring = Math.max(14, (Math.min(W, H) / 2 - 8 - 34) / dMax), colW = (W - 24) / dMax;
      const walk = (n, depth, a0, a1, ci) => (n.children || []).forEach((c, i) => { const span = ((a1 - a0) * leaves(c)) / (leaves(n) || 1), col = C.mixHex(T.cat[(depth === 0 ? i : ci) % T.cat.length], "#FFFFFF", depth * 0.22), start = a0 + (n.children.slice(0, i).reduce((a, x) => a + leaves(x), 0) / (leaves(n) || 1)) * (a1 - a0);
        if (o.layout === "sunburst") svg += path(arcPath(cx, cy, 34 + depth * ring, 34 + (depth + 1) * ring - 2, start, start + span - 0.006), { fill: col, tip: `${c.name}: ${fmt(leaves(c))}` });
        else { const x = 12 + depth * colW, w = colW - 4, y = 10 + (start / (Math.PI * 2)) * (H - 20), h = (span / (Math.PI * 2)) * (H - 20); svg += rect(x, y, w, h - 2, col, { rx: 3, tip: `${c.name}: ${fmt(leaves(c))}` }) + (h > 16 ? tx(T, x + 8, y + h / 2, c.name, { fill: depth ? "#0F1522" : "#FFFFFF", w: 600, size: 11 }) : ""); }
        walk(c, depth + 1, start, start + span, depth === 0 ? i : ci); });
      walk(root, 0, 0, Math.PI * 2, 0);
      if (o.layout === "sunburst") svg += tx(T, cx, cy, fmt(tot), { anchor: "middle", fill: T.ink, w: 750, size: 16 });
      return { svg };
    }
    if (o.layout === "pack") {
      const place = (items, R0) => { const placed = []; items.sort((a, b) => b.r - a.r).forEach((it) => { if (!placed.length) { it.x = 0; it.y = 0; placed.push(it); return; } for (let t = 0; t < 4000; t += 1) { const ang = t * 0.35, rad = 2 + t * 0.6, x = rad * Math.cos(ang), y = rad * Math.sin(ang); if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + it.r + 3)) { it.x = x; it.y = y; break; } } placed.push(it); }); const ext = Math.max(...placed.map((p) => Math.hypot(p.x, p.y) + p.r), 1); return { placed, ext }; };
      const groups = kids.map((c, i) => { const ch = (c.children && c.children.length ? c.children : [c]).map((x) => ({ r: Math.sqrt(num(x.value) || leaves(x)) * 6, n: x })); const inner = place(ch); return { r: inner.ext + 6, inner, n: c, i }; });
      const outer = place(groups), k = Math.min((W - 20) / 2, (H - 20) / 2) / outer.ext;
      outer.placed.forEach((g) => { const gx = W / 2 + g.x * k, gy = H / 2 + g.y * k; svg += circ(gx, gy, g.r * k, T.cat[g.i % T.cat.length], { op: 0.18, stroke: T.cat[g.i % T.cat.length], sw: 1.5, tip: g.n.name }); g.inner.placed.forEach((p) => { svg += circ(gx + p.x * k, gy + p.y * k, p.r * k, T.cat[g.i % T.cat.length], { op: 0.85, tip: `${p.n.name}: ${fmt(num(p.n.value) || leaves(p.n))}` }); }); svg += tx(T, gx, gy - g.r * k - 6, g.n.name, { anchor: "middle", fill: T.ink, w: 650, size: 11 }); });
      return { svg };
    }
    // dendrogram (left → right) or org chart (top → bottom)
    const org = o.layout === "org", nodes = [], links = []; let leafI = 0;
    const depthOf = (n) => (n.children && n.children.length ? 1 + Math.max(...n.children.map(depthOf)) : 0), D = depthOf(root), nLeaves = leaves({ children: [] }) && (function cnt(n) { return n.children && n.children.length ? n.children.reduce((a, c) => a + cnt(c), 0) : 1; })(root);
    const pos = (n, depth) => { let p; if (n.children && n.children.length) { const ps = n.children.map((c) => pos(c, depth + 1)); p = { t: (ps[0].t + ps[ps.length - 1].t) / 2 }; ps.forEach((c) => links.push([p, c])); } else p = { t: leafI++ }; p.depth = depth; p.name = n.name; nodes.push(p); return p; };
    pos(root, 0);
    const obw = Math.max(64, Math.min(110, (W - 16) / Math.max(1, nLeaves) - 8)), ochars = Math.max(5, Math.floor((obw - 12) / (10.5 * 0.56))), oname = (s) => (String(s).length > ochars ? `${String(s).slice(0, ochars - 1)}…` : String(s));
    const X = (p) => (org ? obw / 2 + 6 + (p.t / Math.max(1, nLeaves - 1)) * (W - obw - 12) : 30 + (p.depth / Math.max(1, D)) * (W - 160)), Y = (p) => (org ? 30 + (p.depth / Math.max(1, D)) * (H - 70) : 20 + (p.t / Math.max(1, nLeaves - 1)) * (H - 40));
    links.forEach(([a, b]) => { svg += path(org ? `M${X(a)},${Y(a) + 14}V${(Y(a) + Y(b)) / 2}H${X(b)}V${Y(b) - 14}` : `M${X(a)},${Y(a)}H${(X(a) + X(b)) / 2}V${Y(b)}H${X(b)}`, { stroke: T.mute.startsWith("var") ? "#98A2B3" : T.mute, sw: 1.6 }); });
    nodes.forEach((p) => { svg += org ? rect(X(p) - obw / 2, Y(p) - 14, obw, 28, p.depth ? "#FFFFFF" : T.cat[0], { rx: 8, stroke: T.cat[0], sw: 1.5, tip: p.name }) + tx(T, X(p), Y(p), oname(p.name), { anchor: "middle", fill: p.depth ? "#0F1522" : "#FFFFFF", w: 600, size: 10.5 }) : circ(X(p), Y(p), p.depth === D ? 4 : 5, T.cat[Math.min(p.depth, 7)]) + tx(T, X(p) + 8, Y(p), p.name, { size: 10.5, fill: T.ink }); });
    return { svg };
  };
  /* Venn (every region) and Euler (only real overlaps, distances from sizes). data.sets [{name,size}], overlaps [{sets:[a,b],size}] */
  R.sets = (d, o, T) => {
    const S = (d.sets || []).slice(0, 3), n = S.length, Rr = Math.max(28, Math.min(W * 0.3, H * (n === 3 ? 0.27 : 0.36))), cx = W / 2, cy = H / 2 + (n === 3 ? -Rr * 0.1 : 0);
    let P = n === 2 ? [[cx - Rr * 0.57, cy], [cx + Rr * 0.57, cy]] : [[cx - Rr * 0.59, cy - Rr * 0.38], [cx + Rr * 0.59, cy - Rr * 0.38], [cx, cy + Rr * 0.59]], rad = S.map(() => Rr);
    if (o.euler) { const mx = Math.max(...S.map((s) => num(s.size)), 1); rad = S.map((s) => Math.sqrt(num(s.size) / mx) * Rr); const ov = (a, b) => num(((d.overlaps || []).find((x) => x.sets && x.sets.includes(S[a].name) && x.sets.includes(S[b].name)) || {}).size); const dist = (a, b) => { const k = ov(a, b); if (!k) return rad[a] + rad[b] + 12; const f = Math.min(0.95, k / Math.min(num(S[a].size), num(S[b].size))); return (rad[a] + rad[b]) * (1 - f) + Math.abs(rad[a] - rad[b]) * f; }; const d01 = dist(0, 1); P = [[cx - d01 / 2, cy], [cx + d01 / 2, cy]]; if (n === 3) { const d02 = dist(0, 2), d12 = dist(1, 2), xx = (d02 * d02 - d12 * d12 + d01 * d01) / (2 * d01), yy = Math.sqrt(Math.max(0, d02 * d02 - xx * xx)); P.push([P[0][0] + xx, cy + yy]); P = P.map((p) => [p[0], p[1] - yy / 3]); } }
    let svg = "";
    S.forEach((s, i) => { svg += circ(P[i][0], P[i][1], rad[i], T.cat[i % T.cat.length], { op: 0.32, stroke: T.cat[i % T.cat.length], sw: 2, tip: `${s.name}: ${fmt(num(s.size))}` }); const dx = P[i][0] - cx, dy = P[i][1] - cy, m = Math.hypot(dx, dy) || 1; svg += tx(T, P[i][0] + (dx / m) * rad[i] * 0.5, P[i][1] + (dy / m) * rad[i] * 0.5, s.name, { anchor: "middle", fill: T.ink, w: 700, size: 12.5 }); });
    (d.overlaps || []).forEach((x) => { const ids = (x.sets || []).map((nm) => S.findIndex((s) => s.name === nm)).filter((i) => i >= 0); if (ids.length < 2) return; const mx = ids.reduce((a, i) => a + P[i][0], 0) / ids.length, my = ids.reduce((a, i) => a + P[i][1], 0) / ids.length; svg += tx(T, mx, my, fmt(num(x.size)), { anchor: "middle", fill: T.ink, w: 750, size: 12 }); });
    return { svg };
  };
  /* Word cloud: spiral placement with box collision; size ∝ value, colour intensity ∝ value. */
  R.words = (d, o, T) => {
    const ws = (d.words || []).map((w) => ({ text: String(w.text || w.word || ""), v: num(w.value) })).filter((w) => w.text).sort((a, b) => b.v - a.v).slice(0, 40), mx = Math.max(...ws.map((w) => w.v), 1), boxes = [];
    let svg = "";
    ws.forEach((w, i) => { const fs = 12 + (w.v / mx) * 46, bw = w.text.length * fs * 0.56, bh = fs * 0.9, vert = o.rotate !== false && i % 5 === 3; const [ww, hh] = vert ? [bh, bw] : [bw, bh];
      for (let t = 0; t < 3000; t++) { const a = t * 0.18, r = t * 0.32, x = W / 2 + r * Math.cos(a) * 1.6 - ww / 2, y = H / 2 + r * Math.sin(a) - hh / 2; if (x < 4 || y < 4 || x + ww > W - 4 || y + hh > H - 4) continue; if (boxes.every((b) => x + ww < b[0] || x > b[0] + b[2] || y + hh < b[1] || y > b[1] + b[3])) { boxes.push([x, y, ww, hh]); svg += `<text class="ac-m ac-fade" x="${x + ww / 2}" y="${y + hh / 2}" text-anchor="middle" dominant-baseline="central" style="fill:${C.mixHex(T.cat[0], "#FFFFFF", 0.65 - (w.v / mx) * 0.65)}; font:${fs > 30 ? 750 : 600} ${fs.toFixed(1)}px ${T.font};"${vert ? ` transform="rotate(-90 ${x + ww / 2} ${y + hh / 2})"` : ""}><title>${C.esc(`${w.text}: ${fmt(w.v)}`)}</title>${C.esc(w.text)}</text>`; break; } } });
    return { svg };
  };
  /* Parallel coordinates: each series is a record across the category axes, each axis its own scale. */
  R.parallel = (d, o, T) => {
    const L = cats(d), S = series(d), n = L.length, X = (i) => 40 + (i / Math.max(1, n - 1)) * (W - 80), mins = L.map((_, i) => Math.min(...S.map((s) => s.values[i]))), maxs = L.map((_, i) => Math.max(...S.map((s) => s.values[i])));
    let svg = L.map((l, i) => ln(T, X(i), 30, X(i), H - 30, { c: T.mute.startsWith("var") ? "#98A2B3" : T.mute }) + tx(T, X(i), 16, l, { anchor: "middle", fill: T.ink, w: 600, size: 11 })).join("");
    S.forEach((s, k) => { svg += path(poly(s.values.map((v, i) => [X(i), sc(mins[i], maxs[i] || mins[i] + 1, H - 30, 30)(v)])), { stroke: T.cat[k % T.cat.length], sw: 2, op: 0.9, draw: true, tip: s.name }); });
    return { svg };
  };
  /* Small multiples: one mini chart (line or bar) per series, shared scale. */
  R.multiples = (d, o, T) => {
    const L = cats(d), S = series(d).slice(0, 9), cols = S.length > 4 ? 3 : 2, rows = Math.ceil(S.length / cols), cw = W / cols, ch = H / rows, mx = Math.max(...S.flatMap((s) => s.values), 1);
    let svg = "";
    S.forEach((s, k) => { const x0 = (k % cols) * cw + 12, y0 = Math.floor(k / cols) * ch + 18, w = cw - 24, h = ch - 34, pts = s.values.map((v, i) => [x0 + (i / Math.max(1, L.length - 1)) * w, y0 + h - (v / mx) * h]);
      svg += tx(T, x0, y0 - 6, s.name, { fill: T.ink, w: 650, size: 11.5 }) + ln(T, x0, y0 + h, x0 + w, y0 + h);
      svg += o.bars ? s.values.map((v, i) => rect(x0 + (i * w) / L.length + 1, y0 + h - (v / mx) * h, w / L.length - 2, (v / mx) * h, T.cat[k % T.cat.length], { grow: "gy" })).join("") : path(`${poly(pts)}L${x0 + w},${y0 + h}L${x0},${y0 + h}Z`, { fill: T.cat[k % T.cat.length], op: 0.14 }) + path(poly(pts), { stroke: T.cat[k % T.cat.length], sw: 2, draw: true }); });
    return { svg };
  };
  /* KPI tiles with sparklines. data.items [{label, value, delta, trend:[n]}] */
  R.kpis = (d, o, T) => {
    const it = (d.items || []).slice(0, 6), cols = Math.min(3, it.length || 1), rows = Math.ceil(it.length / cols), cw = W / cols, ch = H / rows;
    let svg = "";
    it.forEach((x, k) => { const x0 = (k % cols) * cw + 8, y0 = Math.floor(k / cols) * ch + 8, w = cw - 16, h = ch - 16, tr = (x.trend || []).map(num), mx = Math.max(...tr, 1), mn = Math.min(...tr, 0), up = !String(x.delta || "").trim().startsWith("-");
      svg += rect(x0, y0, w, h, T.dark ? "rgba(255,255,255,.06)" : "#FFFFFF", { rx: 14, stroke: T.line.startsWith("var") ? "rgba(15,21,34,.08)" : T.line }) + tx(T, x0 + 16, y0 + 20, x.label || "", { size: 12 }) + tx(T, x0 + 16, y0 + 50, String(x.value == null ? "" : x.value), { fill: T.ink, w: 750, size: 26 }) + tx(T, x0 + 16, y0 + 76, String(x.delta || ""), { fill: up ? "#13804F" : "#C93360", w: 650, size: 12 });
      if (tr.length > 1) svg += path(poly(tr.map((v, i) => [x0 + w * 0.45 + (i / (tr.length - 1)) * (w * 0.5), y0 + h - 16 - ((v - mn) / (mx - mn || 1)) * (h * 0.5)])), { stroke: T.cat[k % T.cat.length], sw: 2.2, draw: true }); });
    return { svg };
  };
})();
