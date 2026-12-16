/** AIMinds Charts — time, distribution, correlation, flow and geography renderers. */
(function boot() {
  "use strict";
  // Helmet scripts can run in any order: wait for core.js, which drains this queue when it is ready.
  if (!window.AIM_CHARTS || !window.AIM_CHARTS.coreReady) { (window.__aimChartsQ = window.__aimChartsQ || []).push(boot); return; }
  const C = window.AIM_CHARTS, R = C.R, { tx, ln, rect, circ, path, poly, smooth, stepped, arcPath, yAxis, xAxisV, legend, fmt, num, cats, vals, series, hexA, sc, rng, hash, r2, esc } = C;

  let W = 640, H = 360; C.onSize((w, h) => { W = w; H = h; });

  /* Lines and areas: smooth (spline), step, area, stacked, 100%, streamgraph, bump, range band, control limits, combo bars. */
  R.lines = (d, o, T) => {
    const L = cats(d), S0 = series(d), n = L.length;
    let S = S0;
    if (o.cumulative) S = S.map((s) => ({ ...s, values: s.values.reduce((a, v, i) => [...a, (a[i - 1] || 0) + v], []) }));
    if (o.bump) S = S.map((s) => ({ ...s, values: L.map((_, i) => 1 + S0.filter((q) => q.values[i] > s.values[i]).length) }));
    const stack = o.stacked || o.normalize || o.stream, tot = L.map((_, i) => S.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0));
    const lg = S.length > 1 ? legend(T, S.map((s) => s.name), 12, 12) : "", box = { x0: o.stream ? 16 : 44, x1: W - (o.bump || o.endLabels ? 90 : 14), y0: lg ? 32 : 14, y1: H - 30 };
    let lo = 0, hi = 1;
    if (o.bump) { lo = 1; hi = S.length; } else if (stack) { hi = o.normalize ? 100 : Math.max(...tot, 1); if (o.stream) { lo = -hi / 2; hi = hi / 2; } } else { const all = S.flatMap((s) => s.values); lo = o.zero === false ? Math.min(...all) : Math.min(0, ...all); hi = Math.max(...all, lo + 1); }
    let svg = lg, Y;
    if (o.bump) { Y = sc(1, Math.max(2, S.length), box.y0 + 8, box.y1 - 8); for (let r = 1; r <= S.length; r++) svg += tx(T, box.x0 - 10, Y(r), `#${r}`, { anchor: "end", size: 10.5 }); }
    else if (o.stream) Y = sc(lo, hi, box.y1, box.y0);
    else { const ax = yAxis(T, lo, hi, box, { suffix: o.normalize ? "%" : o.suffix, prefix: o.prefix }); svg += ax.svg; Y = ax.y; }
    const X = (i) => box.x0 + (n > 1 ? (i / (n - 1)) * (box.x1 - box.x0) : (box.x1 - box.x0) / 2), shape = o.step ? stepped : o.smooth || o.stream ? smooth : poly;
    const every = Math.ceil(n / 12); L.forEach((l, i) => { if (i % every === 0) svg += tx(T, X(i), box.y1 + 14, l, { anchor: "middle", size: 10.5 }); });
    if (o.combo && S.length > 1) { const bw = (box.x1 - box.x0) / n * 0.5; S[0].values.forEach((v, i) => { svg += rect(X(i) - bw / 2, Y(v), bw, Y(lo) - Y(v), hexA(T.cat[0], 0.75), { rx: 3, grow: "gy", tip: `${L[i]} · ${S[0].name}: ${fmt(v)}` }); }); S = S.slice(1).map((s, k) => ({ ...s, k: k + 1 })); }
    if (stack) {
      let base = L.map((_, i) => (o.stream ? -tot[i] / 2 : 0));
      S.forEach((s, k) => { const top = L.map((_, i) => base[i] + (o.normalize ? ((s.values[i] || 0) / (tot[i] || 1)) * 100 : s.values[i] || 0)), up = top.map((v, i) => [X(i), Y(v)]), dn = base.map((v, i) => [X(i), Y(v)]).reverse();
        const sh = o.stream || o.smooth ? smooth : poly; svg += path(`${sh(up)}L${dn.map((p) => `${C.r2(p[0])},${C.r2(p[1])}`).join("L")}Z`.replace(/L(?=[0-9-])/, "L"), { fill: T.cat[k % T.cat.length], op: 0.88, tip: s.name }); base = top; });
      return { svg };
    }
    if (o.band && S.length >= 2) { const up = S[1].values.map((v, i) => [X(i), Y(v)]), dn = S[0].values.map((v, i) => [X(i), Y(v)]).reverse(); svg += path(`${poly(up)}L${poly(dn).slice(1)}Z`, { fill: T.cat[0], op: 0.18 }); }
    if (o.control) { const v = S[0].values, m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); const yu = Math.max(box.y0, Y(m + 3 * sd)), yl = Math.min(box.y1, Y(m - 3 * sd)); svg += rect(box.x0, yu, box.x1 - box.x0, Math.max(0, yl - yu), hexA(T.cat[2] || T.cat[0], 0.1)) + ln(T, box.x0, Y(m), box.x1, Y(m), { c: T.cat[2] || T.cat[0], dash: "5 4", w: 1.5 }) + tx(T, box.x1 - 4, yu + 9, "UCL", { anchor: "end", size: 10 }) + tx(T, box.x1 - 4, yl - 8, "LCL", { anchor: "end", size: 10 }); }
    S.forEach((s, j) => { const k = s.k != null ? s.k : j, c = T.cat[k % T.cat.length], pts = s.values.map((v, i) => [X(i), Y(v)]);
      if (o.area) svg += path(`${shape(pts)}L${X(n - 1)},${Y(Math.max(lo, 0))}L${X(0)},${Y(Math.max(lo, 0))}Z`, { fill: c, op: S.length > 1 ? 0.16 : 0.2 });
      svg += path(shape(pts), { stroke: c, sw: o.bump ? 4 : 2.5, draw: true, tip: s.name });
      if (o.markers || o.bump || n <= 12) pts.forEach((p, i) => { svg += circ(p[0], p[1], o.bump ? 6 : 3.6, c, { stroke: "#FFFFFF", sw: 1.2, tip: `${L[i]} · ${s.name}: ${o.bump ? `#${s.values[i]}` : fmt(s.values[i])}` }); });
      if (o.bump || o.endLabels) svg += tx(T, X(n - 1) + 12, pts[n - 1] ? pts[n - 1][1] : 0, s.name, { fill: c, w: 650, size: 11.5 }); });
    if (o.ma && S[0]) { const k = num(o.ma) || 3, v = S[0].values, m = v.map((_, i) => (i < k - 1 ? null : v.slice(i - k + 1, i + 1).reduce((a, b) => a + b, 0) / k)); svg += path(poly(m.map((x, i) => (x == null ? null : [X(i), Y(x)])).filter(Boolean)), { stroke: T.ink.startsWith("var") ? "#1F2937" : T.ink, sw: 2, tip: `${k}-period average` }); }
    return { svg };
  };
  /* Bump area: ribbons ranked at each step, height = value. */
  R.bumparea = (d, o, T) => {
    const L = cats(d), S = series(d), n = L.length, X = (i) => 30 + (i / Math.max(1, n - 1)) * (W - 130), tot = Math.max(...L.map((_, i) => S.reduce((a, s) => a + s.values[i], 0)), 1), k = (H - 40) / tot;
    const bands = S.map(() => []); L.forEach((_, i) => { const order = S.map((s, j) => [j, s.values[i]]).sort((a, b) => b[1] - a[1]); let y = 20; order.forEach(([j, v]) => { bands[j].push([X(i), y, y + v * k]); y += v * k + 2; }); });
    let svg = "";
    S.forEach((s, j) => { const top = bands[j].map((b) => [b[0], b[1]]), bot = bands[j].map((b) => [b[0], b[2]]).reverse(); svg += path(`${smooth(top)}L${C.r2(bot[0][0])},${C.r2(bot[0][1])}${smooth(bot).slice(smooth(bot).indexOf("C"))}Z`, { fill: T.cat[j % T.cat.length], op: 0.85, tip: s.name }) + tx(T, X(n - 1) + 8, (bands[j][n - 1][1] + bands[j][n - 1][2]) / 2, s.name, { fill: T.cat[j % T.cat.length], w: 650, size: 11 }); });
    return { svg };
  };
  /* Horizon: each series folded into three bands of increasing intensity. */
  R.horizon = (d, o, T) => {
    const L = cats(d), S = series(d).slice(0, 6), n = L.length, rh = (H - 20) / S.length, X = (i) => 110 + (i / Math.max(1, n - 1)) * (W - 120), mx = Math.max(...S.flatMap((s) => s.values.map(Math.abs)), 1), bands = 3;
    let svg = "";
    S.forEach((s, j) => { const y0 = 10 + j * rh, h = rh - 4; svg += tx(T, 100, y0 + h / 2, s.name, { anchor: "end", fill: T.ink, size: 11 });
      for (let b = 0; b < bands; b++) { const pts = s.values.map((v, i) => [X(i), y0 + h - Math.max(0, Math.min(h, ((Math.abs(v) / mx) * bands - b) * h))]); svg += path(`${smooth(pts)}L${X(n - 1)},${y0 + h}L${X(0)},${y0 + h}Z`, { fill: v0(s) < 0 ? T.cat[1] : T.cat[0], op: 0.28 + b * 0.24 }); } });
    function v0(s) { return s.values.reduce((a, b) => a + b, 0); }
    return { svg };
  };
  /* Candlestick and OHLC. data {labels, open, high, low, close} */
  R.ohlc = (d, o, T) => {
    const L = cats(d), Op = (d.open || []).map(num), Hi = (d.high || []).map(num), Lo = (d.low || []).map(num), Cl = (d.close || []).map(num), n = L.length;
    const box = { x0: 48, x1: W - 12, y0: 14, y1: H - 30 }, ax = yAxis(T, Math.min(...Lo) * 0.98, Math.max(...Hi), box, o), bw = (box.x1 - box.x0) / n;
    let svg = ax.svg.replace(/>0</, ">0<");
    L.forEach((l, i) => { const x = box.x0 + (i + 0.5) * bw, up = Cl[i] >= Op[i], c = up ? "#16A34A" : "#DC2626", t = `${l} · O ${fmt(Op[i])} H ${fmt(Hi[i])} L ${fmt(Lo[i])} C ${fmt(Cl[i])}`;
      svg += ln(T, x, ax.y(Hi[i]), x, ax.y(Lo[i]), { c, w: 1.5 });
      svg += o.bars ? ln(T, x - bw * 0.3, ax.y(Op[i]), x, ax.y(Op[i]), { c, w: 2 }) + ln(T, x, ax.y(Cl[i]), x + bw * 0.3, ax.y(Cl[i]), { c, w: 2 }) : rect(x - bw * 0.32, ax.y(Math.max(Op[i], Cl[i])), bw * 0.64, Math.max(1.5, Math.abs(ax.y(Op[i]) - ax.y(Cl[i]))), c, { tip: t });
      if (i % Math.ceil(n / 10) === 0) svg += tx(T, x, box.y1 + 14, l, { anchor: "middle", size: 10 }); });
    return { svg };
  };
  /* Gantt (tasks on a time axis), timeline (events), barcode (one tick per observation). */
  R.gantt = (d, o, T) => {
    const tk = (d.tasks || []).slice(0, 14).map((t) => ({ ...t, s: num(t.start), e: num(t.end) })), lo = Math.min(...tk.map((t) => t.s)), hi = Math.max(...tk.map((t) => t.e), lo + 1), lw = C.labW(tk.map((t) => t.name)), groups = [...new Set(tk.map((t) => t.group || ""))];
    const box = { x0: lw, x1: W - 12, y0: 22, y1: H - 10 }, X = sc(lo, hi, box.x0, box.x1), rh = (box.y1 - box.y0) / Math.max(1, tk.length);
    let svg = C.ticks(lo, hi, 6).filter((v) => v >= lo && v <= hi).map((v) => ln(T, X(v), box.y0 - 6, X(v), box.y1) + tx(T, X(v), 10, `${d.unit || "W"}${v}`, { anchor: "middle", size: 10 })).join("");
    tk.forEach((t, i) => { const y = box.y0 + i * rh, c = T.cat[groups.indexOf(t.group || "") % T.cat.length]; svg += tx(T, lw - 8, y + rh / 2, t.name, { anchor: "end", fill: T.ink, size: 11 }) + rect(X(t.s), y + rh * 0.18, Math.max(4, X(t.e) - X(t.s)), rh * 0.64, c, { rx: 5, grow: "gx", tip: `${t.name}: ${t.start}–${t.end}` }); if (t.done != null) svg += rect(X(t.s), y + rh * 0.18, (X(t.e) - X(t.s)) * Math.min(1, num(t.done)), rh * 0.64, "rgba(0,0,0,.18)", { rx: 5 }); });
    if (d.today != null) svg += ln(T, X(num(d.today)), box.y0 - 8, X(num(d.today)), box.y1, { c: "#DC2626", w: 1.5, dash: "4 3" });
    return { svg };
  };
  R.timeline = (d, o, T) => {
    const ev = (d.items || d.events || []).slice(0, 10), n = ev.length, X = (i) => 40 + (i / Math.max(1, n - 1)) * (W - 80), y = H / 2;
    let svg = ln(T, 20, y, W - 20, y, { c: T.mute.startsWith("var") ? "#98A2B3" : T.mute, w: 2 });
    ev.forEach((e, i) => { const up = i % 2 === 0, c = T.cat[i % T.cat.length]; svg += ln(T, X(i), y, X(i), up ? y - 54 : y + 54, { c, w: 1.5 }) + circ(X(i), y, 7, c, { stroke: "#FFFFFF", sw: 2 }) + tx(T, X(i), up ? y - 72 : y + 70, String(e.when || e.date || ""), { anchor: "middle", fill: c, w: 700, size: 11.5 }) + tx(T, X(i), up ? y - 92 : y + 90, String(e.title || e.label || ""), { anchor: "middle", fill: T.ink, w: 600, size: 11.5 }); });
    return { svg };
  };
  /* Calendar heatmap: weeks × weekdays. data {start:"YYYY-MM-DD", values:[n]} */
  /*
   * Calendar heatmap that fills its box. Two layouts are scored by cell size and the larger wins (opts.style forces one):
   * a weekday strip (GitHub style, split into 1–3 bands) or month blocks (7 × 6 per month, in a grid). Legend: totals and a ramp.
   */
  R.calendar = (d, o, T) => {
    const V = vals(d);
    if (!V.length) return { svg: "" };
    const p0 = new Date(`${String(d.start || "2026-01-05").slice(0, 10)}T00:00:00`), start = isNaN(p0) ? new Date("2026-01-05T00:00:00") : p0, off = (start.getDay() + 6) % 7;
    const day = (i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const mx = Math.max(...V, 1), empty = T.dark ? "rgba(255,255,255,.07)" : "#EDF1F6", done = T.cat[2] || T.cat[0], col = (v) => (o.binary ? (v > 0 ? done : empty) : v > 0 ? C.seqAt(T, 0.22 + (v / mx) * 0.78) : empty);
    const fz = Math.max(9.5, Math.min(12.5, H / 24)), legH = fz + 14, weeks = Math.ceil((V.length + off) / 7);
    const months = []; V.forEach((_, i) => { const dt = day(i), key = dt.getFullYear() * 12 + dt.getMonth(); if (!months.length || months[months.length - 1].key !== key) months.push({ key, y: dt.getFullYear(), m: dt.getMonth() }); });
    const strips = [1, 2, 3].map((b) => { const wpb = Math.ceil(weeks / b), lw = fz * 2.7, mt = fz + 7, gb = fz; return { kind: "strip", b, wpb, lw, mt, gb, cs: Math.min((W - lw - 4) / wpb, (H - legH - b * mt - (b - 1) * gb) / (7 * b)) }; });
    const blocks = [1, 2, 3, 4, 6].filter((c) => c <= months.length).map((c) => { const r = Math.ceil(months.length / c), gx = fz * 1.3, gy = fz * 0.9, mt = fz + 8, wd = fz + 3; return { kind: "months", c, r, gx, gy, mt, wd, cs: Math.min((W - (c - 1) * gx - 4) / (c * 7), (H - legH - r * (mt + wd) - (r - 1) * gy) / (r * 6)) }; });
    const pool = (o.style === "months" ? blocks : o.style === "strip" ? strips : [...strips, ...blocks]).filter((x) => x.cs > 2);
    const L = pool.sort((a, b) => b.cs - a.cs)[0] || strips[0], cs = Math.min(L.cs, 46), g = Math.max(1.5, cs * 0.15), rx = C.r2(cs * 0.24);
    let svg = "", gridH = 0, ox = 0, oy = 0, gw = 0;
    const cell = (x, y, i, v) => rect(x + g / 2, y + g / 2, cs - g, cs - g, col(v), { rx, tip: `${iso(day(i))}: ${fmt(v)}` }).replace('class="ac-m"', `class="ac-m ac-pop" style="animation-delay:${Math.min(700, Math.round(i * 2.2))}ms"`);
    if (L.kind === "strip") {
      const { b, wpb, lw, mt, gb } = L, bandH = mt + 7 * cs; gw = lw + wpb * cs; gridH = b * bandH + (b - 1) * gb; ox = (W - gw) / 2; oy = Math.max(0, (H - gridH - legH) / 2);
      for (let k = 0; k < b; k++) { const y0 = oy + k * (bandH + gb) + mt; if (cs >= fz * 0.8) [["Mon", 0], ["Wed", 2], ["Fri", 4]].forEach(([nm, r]) => { svg += tx(T, ox + lw - 6, y0 + r * cs + cs / 2, nm, { anchor: "end", size: fz * 0.86 }); }); }
      V.forEach((v, i) => { const k = i + off, w = Math.floor(k / 7), band = Math.floor(w / wpb), x = ox + lw + (w % wpb) * cs, top = oy + band * (bandH + gb), dt = day(i);
        svg += cell(x, top + mt + (k % 7) * cs, i, v);
        if (dt.getDate() === 1 || (i === 0 && dt.getDate() < 15) || (w % wpb === 0 && k % 7 === 0 && band > 0)) svg += tx(T, x + g / 2, top + mt / 2, dt.toLocaleString("en", { month: "short" }), { size: fz * 0.92, fill: T.ink, w: 600 }); });
    } else {
      const { c, r, gx, gy, mt, wd } = L, bw = 7 * cs, bh = mt + wd + 6 * cs; gw = c * bw + (c - 1) * gx; gridH = r * bh + (r - 1) * gy; ox = (W - gw) / 2; oy = Math.max(0, (H - gridH - legH) / 2);
      months.forEach((m, k) => {
        const bx = ox + (k % c) * (bw + gx), by = oy + Math.floor(k / c) * (bh + gy), first = new Date(m.y, m.m, 1), lead = (first.getDay() + 6) % 7, dim = new Date(m.y, m.m + 1, 0).getDate();
        svg += tx(T, bx + g / 2, by + mt / 2, first.toLocaleString("en", { month: c >= 4 ? "short" : "long" }) + (k === 0 || m.m === 0 ? ` ${m.y}` : ""), { fill: T.ink, w: 650, size: fz });
        if (cs >= fz * 0.75) "MTWTFSS".split("").forEach((ch, j) => { svg += tx(T, bx + j * cs + cs / 2, by + mt + wd / 2, ch, { anchor: "middle", size: fz * 0.74 }); });
        for (let dd = 1; dd <= dim; dd++) { const at = lead + dd - 1, x = bx + (at % 7) * cs, y = by + mt + wd + Math.floor(at / 7) * cs, idx = Math.round((new Date(m.y, m.m, dd) - start) / 864e5);
          svg += idx >= 0 && idx < V.length ? cell(x, y, idx, V[idx]) : rect(x + g / 2, y + g / 2, cs - g, cs - g, T.dark ? "rgba(255,255,255,.03)" : "#F6F8FB", { rx }); }
      });
    }
    const total = V.reduce((a, b) => a + b, 0), active = V.filter((v) => v > 0).length, ly = oy + gridH + legH / 2 + 3, sw = Math.max(8, Math.min(13, cs * 0.8));
    if (o.binary) {
      let best = 0, cur = 0; V.forEach((v) => { cur = v > 0 ? cur + 1 : 0; best = Math.max(best, cur); });
      svg += tx(T, ox + 2, ly, `${active} of ${V.length} days · longest streak ${best} · current ${cur}`, { size: fz * 0.9, fill: T.ink, w: 550 });
      const lx = ox + gw - sw * 2 - fz * 7.4; svg += rect(lx, ly - sw / 2, sw, sw, done, { rx: C.r2(sw * 0.25) }) + tx(T, lx + sw + 5, ly, "Done", { size: fz * 0.86 }) + rect(lx + sw + fz * 3.4, ly - sw / 2, sw, sw, empty, { rx: C.r2(sw * 0.25) }) + tx(T, lx + sw * 2 + fz * 3.4 + 5, ly, "Missed", { size: fz * 0.86 });
    } else {
      svg += tx(T, ox + 2, ly, `${fmt(total, o)} total · ${active} of ${V.length} days`, { size: fz * 0.9, fill: T.ink, w: 550 });
      const lx = ox + gw - 5 * (sw + 3) - fz * 2.2; svg += tx(T, lx - 6, ly, "Less", { anchor: "end", size: fz * 0.86 });
      [0, 0.25, 0.5, 0.75, 1].forEach((t, k) => { svg += rect(lx + k * (sw + 3), ly - sw / 2, sw, sw, t ? C.seqAt(T, 0.22 + t * 0.78) : empty, { rx: C.r2(sw * 0.25) }); });
      svg += tx(T, lx + 5 * (sw + 3) + 3, ly, "More", { size: fz * 0.86 });
    }
    return { svg };
  };

  /* Distributions. data.groups [{name, values:[n]}] */
  const groupsOf = (d) => (d.groups || [{ name: d.name || "Values", values: d.values || [] }]).map((g) => ({ name: String(g.name), values: (g.values || []).map(num) }));
  const kde = (v, lo, hi, nPts) => { const m = v.reduce((a, b) => a + b, 0) / (v.length || 1), sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length || 1)) || 1, bw = 1.06 * sd * Math.pow(v.length || 1, -0.2); return Array.from({ length: nPts }, (_, i) => { const x = lo + (i / (nPts - 1)) * (hi - lo); return [x, v.reduce((a, xi) => a + Math.exp(-0.5 * ((x - xi) / bw) ** 2), 0) / ((v.length || 1) * bw * 2.5066)]; }); };
  const quart = (v) => { const s = [...v].sort((a, b) => a - b), q = (p) => { const i = (s.length - 1) * p, a = Math.floor(i); return s[a] + (s[Math.min(s.length - 1, a + 1)] - s[a]) * (i - a); }; return { q1: q(0.25), md: q(0.5), q3: q(0.75), mn: s[0], mx: s[s.length - 1] }; };
  R.dist = (d, o, T) => {
    const G = groupsOf(d), all = G.flatMap((g) => g.values), lo = Math.min(...all), hi = Math.max(...all, lo + 1), k = o.kind;
    let svg = "";
    if (k === "histogram" || k === "radialhist") {
      const nb = num(o.bins) || 14, st = (hi - lo) / nb, bins = Array.from({ length: nb }, (_, i) => G[0].values.filter((v) => v >= lo + i * st && (i === nb - 1 ? v <= hi : v < lo + (i + 1) * st)).length), mb = Math.max(...bins, 1);
      if (k === "radialhist") { const cx = W / 2, cy = H / 2, RR = Math.max(30, Math.min(W, H) / 2 - 8), r0 = RR * 0.3; bins.forEach((b, i) => { svg += path(arcPath(cx, cy, r0, r0 + (b / mb) * RR * 0.7, (i / nb) * Math.PI * 2 + 0.02, ((i + 1) / nb) * Math.PI * 2 - 0.02), { fill: T.cat[0], op: 0.85, tip: `${fmt(lo + i * st)}–${fmt(lo + (i + 1) * st)}: ${b}` }); }); return { svg }; }
      const box = { x0: 44, x1: W - 12, y0: 12, y1: H - 30 }, ax = yAxis(T, 0, mb, box), bw = (box.x1 - box.x0) / nb; svg += ax.svg; bins.forEach((b, i) => { svg += rect(box.x0 + i * bw + 0.5, ax.y(b), bw - 1, ax.y(0) - ax.y(b), T.cat[0], { grow: "gy", tip: `${fmt(lo + i * st)}–${fmt(lo + (i + 1) * st)}: ${b}` }); if (i % 2 === 0) svg += tx(T, box.x0 + i * bw, box.y1 + 14, fmt(lo + i * st), { anchor: "middle", size: 10 }); }); return { svg };
    }
    if (k === "density" || k === "ridgeline") {
      const curves = G.map((g) => kde(g.values, lo, hi, 70)), my = Math.max(...curves.flat().map((p) => p[1]), 1e-9), X = sc(lo, hi, 90, W - 14);
      if (k === "ridgeline") { const rh = (H - 24) / (G.length + 0.8); G.forEach((g, j) => { const base = 4 + rh * 1.8 + j * rh, pts = curves[j].map(([x, y]) => [X(x), base - (y / my) * rh * 1.8]); svg += path(`${smooth(pts)}L${X(hi)},${base}L${X(lo)},${base}Z`, { fill: T.cat[j % T.cat.length], op: 0.75, stroke: "#FFFFFF", sw: 1.2, tip: g.name }) + tx(T, 82, base - 6, g.name, { anchor: "end", fill: T.ink, size: 11 }); }); return { svg }; }
      const Y = sc(0, my, H - 30, 30); svg += legend(T, G.map((g) => g.name), 12, 12) + ln(T, 90, H - 30, W - 14, H - 30); G.forEach((g, j) => { const pts = curves[j].map(([x, y]) => [X(x), Y(y)]); svg += path(`${smooth(pts)}L${X(hi)},${Y(0)}L${X(lo)},${Y(0)}Z`, { fill: T.cat[j % T.cat.length], op: 0.25 }) + path(smooth(pts), { stroke: T.cat[j % T.cat.length], sw: 2.2, draw: true }); }); C.ticks(lo, hi, 6).forEach((v) => { if (v >= lo && v <= hi) svg += tx(T, X(v), H - 16, fmt(v), { anchor: "middle", size: 10 }); }); return { svg };
    }
    // strip, jitter, beeswarm, box, violin, barcode, stripes (one-dimensional heatmap)
    const lw = C.labW(G.map((g) => g.name)), X = sc(lo, hi, lw, W - 16), rh = (H - 30) / G.length;
    C.ticks(lo, hi, 6).forEach((v) => { if (v >= lo && v <= hi) svg += ln(T, X(v), 8, X(v), H - 22) + tx(T, X(v), H - 10, fmt(v, o), { anchor: "middle", size: 10 }); });
    G.forEach((g, j) => { const yc = 10 + (j + 0.5) * rh, c = T.cat[j % T.cat.length], rnd = rng(hash(g.name) + 7); svg += tx(T, lw - 10, yc, g.name, { anchor: "end", fill: T.ink, size: 11 });
      if (k === "stripes") { const vv = g.values, m1 = Math.min(...vv), m2 = Math.max(...vv), w = (W - 16 - lw) / vv.length; vv.forEach((v, i) => { svg += rect(lw + i * w, yc - rh * 0.4, w + 0.5, rh * 0.8, C.divAt(T, 1 - (v - m1) / (m2 - m1 || 1)), { tip: fmt(v) }); }); return; }
      if (k === "barcode") { g.values.forEach((v) => { svg += ln(T, X(v), yc - rh * 0.32, X(v), yc + rh * 0.32, { c: hexA(c, 0.6), w: 1.4 }); }); return; }
      if (k === "box" || k === "violin") { const q = quart(g.values), iqr = q.q3 - q.q1, wl = Math.max(q.mn, q.q1 - 1.5 * iqr), wh = Math.min(q.mx, q.q3 + 1.5 * iqr);
        if (k === "violin") { const cv = kde(g.values, lo, hi, 60), mm = Math.max(...cv.map((p) => p[1]), 1e-9), up = cv.map(([x, y]) => [X(x), yc - (y / mm) * rh * 0.42]), dn = cv.map(([x, y]) => [X(x), yc + (y / mm) * rh * 0.42]).reverse(); svg += path(`${smooth(up)}L${C.r2(dn[0][0])},${C.r2(dn[0][1])}${smooth(dn).slice(smooth(dn).indexOf("C"))}Z`, { fill: c, op: 0.3, stroke: c, sw: 1.5 }); }
        svg += ln(T, X(wl), yc, X(q.q1), yc, { c, w: 1.5 }) + ln(T, X(q.q3), yc, X(wh), yc, { c, w: 1.5 }) + rect(X(q.q1), yc - rh * (k === "violin" ? 0.08 : 0.24), X(q.q3) - X(q.q1), rh * (k === "violin" ? 0.16 : 0.48), k === "violin" ? T.ink.startsWith("var") ? "#1F2937" : T.ink : hexA(c, 0.25), { stroke: c, sw: 1.5, rx: 4, tip: `${g.name}: median ${fmt(q.md)}, IQR ${fmt(q.q1)}–${fmt(q.q3)}` }) + ln(T, X(q.md), yc - rh * 0.24, X(q.md), yc + rh * 0.24, { c: k === "violin" ? "#FFFFFF" : c, w: 2.5 });
        g.values.filter((v) => v < wl || v > wh).forEach((v) => { svg += circ(X(v), yc, 2.6, "none", { stroke: c, sw: 1.2 }); }); return; }
      const placed = [];
      g.values.slice(0, 220).forEach((v) => { let y = yc; if (k === "jitter") y = yc + (rnd() - 0.5) * rh * 0.7; else if (k === "beeswarm") { const r = 3.2; let dy = 0, sgn = 1; while (placed.some((p) => Math.hypot(p[0] - X(v), p[1] - (yc + dy)) < r * 2)) { dy = sgn > 0 ? -dy + r * 0.9 : -dy; sgn = -sgn; if (Math.abs(dy) > rh / 2) break; } y = yc + dy; placed.push([X(v), y]); } svg += circ(X(v), y, k === "beeswarm" ? 3 : 3.4, c, { op: k === "strip" ? 0.45 : 0.75, tip: fmt(v) }); }); });
    return { svg };
  };
  /* Correlation: scatter (trend line), bubble, connected scatter, quadrant, hexagonal binning, contour (KDE iso-bands). data.points [{x,y,size,group,label}] */
  R.xy = (d, o, T) => {
    const P = (d.points || []).map((p) => ({ x: num(p.x), y: num(p.y), s: num(p.size), g: p.group || "", l: p.label || "" })), groups = [...new Set(P.map((p) => p.g))];
    const lg = groups.length > 1 && groups[0] ? legend(T, groups, 12, 12) : "", box = { x0: 48, x1: W - (P.some((p) => p.l) ? Math.min(W * 0.2, 12 + Math.max(...P.map((p) => String(p.l).length)) * 5.8) : 14), y0: lg ? 32 : 14, y1: H - 34 };
    const xs = P.map((p) => p.x), ys = P.map((p) => p.y), xt = C.ticks(Math.min(...xs), Math.max(...xs), 6), yt = C.ticks(Math.min(...ys), Math.max(...ys), 5), X = sc(xt[0], xt[xt.length - 1], box.x0, box.x1), Y = sc(yt[0], yt[yt.length - 1], box.y1, box.y0);
    let svg = lg + yt.map((v) => ln(T, box.x0, Y(v), box.x1, Y(v)) + tx(T, box.x0 - 8, Y(v), fmt(v), { anchor: "end", size: 10.5 })).join("") + xt.map((v) => ln(T, X(v), box.y0, X(v), box.y1) + tx(T, X(v), box.y1 + 14, fmt(v), { anchor: "middle", size: 10.5 })).join("");
    if (d.xLabel) svg += tx(T, box.x1, box.y1 + 28, d.xLabel, { anchor: "end", size: 11, fill: T.ink });
    if (d.yLabel) svg += tx(T, box.x0, box.y0 - 4, d.yLabel, { size: 11, fill: T.ink, base: "auto" });
    const k = o.kind;
    if (k === "hexbin") { const r = num(o.radius) || 16, hw = r * Math.sqrt(3), bins = {}; P.forEach((p) => { const px = X(p.x), py = Y(p.y), row = Math.round(py / (r * 1.5)), col = Math.round((px - (row % 2 ? hw / 2 : 0)) / hw), key = `${row}:${col}`; bins[key] = (bins[key] || 0) + 1; }); const mx = Math.max(...Object.values(bins), 1); Object.entries(bins).forEach(([key, c]) => { const [row, col] = key.split(":").map(Number), cx = col * hw + (row % 2 ? hw / 2 : 0), cy = row * r * 1.5, pts = Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos(Math.PI / 6 + (i * Math.PI) / 3), cy + r * Math.sin(Math.PI / 6 + (i * Math.PI) / 3)]); svg += path(`${poly(pts)}Z`, { fill: C.seqAt(T, 0.2 + (c / mx) * 0.8), stroke: "#FFFFFF", sw: 1.5, tip: `${c} points` }) + (r > 13 ? tx(T, cx, cy, String(c), { anchor: "middle", fill: c / mx > 0.6 ? "#FFFFFF" : "#0F1522", size: 10 }) : ""); }); return { svg }; }
    if (k === "contour") { const gw = 48, gh = 28, bwx = (xt[xt.length - 1] - xt[0]) / 12, bwy = (yt[yt.length - 1] - yt[0]) / 9, Z = []; for (let j = 0; j <= gh; j++) { Z[j] = []; for (let i = 0; i <= gw; i++) { const gx = xt[0] + (i / gw) * (xt[xt.length - 1] - xt[0]), gy = yt[0] + (j / gh) * (yt[yt.length - 1] - yt[0]); Z[j][i] = P.reduce((a, p) => a + Math.exp(-0.5 * (((p.x - gx) / bwx) ** 2 + ((p.y - gy) / bwy) ** 2)), 0); } } const zm = Math.max(...Z.flat(), 1e-9), cw = (box.x1 - box.x0) / gw, ch = (box.y1 - box.y0) / gh; [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].forEach((lvl, li) => { let dd = ""; for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const v = [Z[j][i], Z[j][i + 1], Z[j + 1][i + 1], Z[j + 1][i]].map((z) => z / zm >= lvl); if (v.every(Boolean)) dd += `M${C.r2(box.x0 + i * cw)},${C.r2(box.y1 - (j + 1) * ch)}h${C.r2(cw + 0.4)}v${C.r2(ch + 0.4)}h${C.r2(-cw - 0.4)}Z`; } if (dd) svg += path(dd, { fill: C.seqAt(T, 0.15 + li * 0.15), op: 0.55 }); }); P.forEach((p) => { svg += circ(X(p.x), Y(p.y), 1.4, T.ink.startsWith("var") ? "#1F2937" : T.ink, { op: 0.7 }); }); return { svg }; }
    if (k === "quadrant") { const mx = (xt[0] + xt[xt.length - 1]) / 2, my = (yt[0] + yt[yt.length - 1]) / 2; svg += ln(T, X(mx), box.y0, X(mx), box.y1, { c: T.ink.startsWith("var") ? "#1F2937" : T.ink, w: 1.5 }) + ln(T, box.x0, Y(my), box.x1, Y(my), { c: T.ink.startsWith("var") ? "#1F2937" : T.ink, w: 1.5 }); (d.quadrants || ["Quick wins", "Big bets", "Fill-ins", "Money pits"]).forEach((q, i) => { svg += tx(T, i % 2 ? box.x1 - 6 : box.x0 + 6, i < 2 ? box.y0 + 10 : box.y1 - 10, q, { anchor: i % 2 ? "end" : "start", fill: T.ink, w: 700, size: 11.5 }); }); }
    if (k === "connected") svg += path(poly(P.map((p) => [X(p.x), Y(p.y)])), { stroke: T.cat[0], sw: 2, draw: true });
    const smax = Math.max(...P.map((p) => p.s), 1);
    P.forEach((p, i) => { const c = T.cat[Math.max(0, groups.indexOf(p.g)) % T.cat.length], r = k === "bubble" ? 4 + Math.sqrt(p.s / smax) * 24 : 5; svg += circ(X(p.x), Y(p.y), r, c, { op: k === "bubble" ? 0.6 : 0.85, stroke: "#FFFFFF", sw: 1, tip: `${p.l ? `${p.l}: ` : ""}x ${fmt(p.x)}, y ${fmt(p.y)}${k === "bubble" ? `, size ${fmt(p.s)}` : ""}` }); if (p.l && (k === "connected" || k === "quadrant" || P.length <= 14)) svg += tx(T, X(p.x) + r + 4, Y(p.y), p.l, { size: 10.5, fill: T.ink }); });
    if (o.trend) { const n = P.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n, b = P.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / (P.reduce((a, p) => a + (p.x - mx) ** 2, 0) || 1), a0 = my - b * mx; svg += path(poly([[X(xt[0]), Y(a0 + b * xt[0])], [X(xt[xt.length - 1]), Y(a0 + b * xt[xt.length - 1])]]), { stroke: T.ink.startsWith("var") ? "#1F2937" : T.ink, sw: 1.6 }); }
    return { svg };
  };
  /* Flow and relationships. data.nodes [{id,name}], links [{source,target,value}] */
  const graph = (d) => { const nodes = (d.nodes || []).map((n, i) => ({ id: String(n.id != null ? n.id : n.name), name: String(n.name || n.id), i })), ix = {}; nodes.forEach((n) => (ix[n.id] = n)); const links = (d.links || []).map((l) => ({ s: ix[String(l.source)], t: ix[String(l.target)], v: num(l.value) || 1 })).filter((l) => l.s && l.t); return { nodes, links }; };
  R.flow = (d, o, T) => {
    const { nodes, links } = graph(d), k = o.kind;
    let svg = "";
    if (k === "sankey") {
      /*
       * Sankey after d3-sankey: columns by longest path with sinks justified right, node height ∝ max(in, out), eight relaxation
       * passes toward the weighted centre of neighbours with collision resolution, links ordered by the opposite end to cut
       * crossings, and filled ribbons with a source → target gradient. Labels sit to the right of every bar with a halo; room for
       * the last column's labels is reserved on the right.
       */
      const Lk = links.filter((l) => l.v > 0 && l.s !== l.t);
      if (!nodes.length || !Lk.length) return { svg: "" };
      const sum = (a) => a.reduce((x, l) => x + l.v, 0), cl = (v, a, b) => Math.max(a, Math.min(b, v));
      nodes.forEach((n) => { n.ins = []; n.outs = []; n.col = 0; });
      Lk.forEach((l) => { l.s.outs.push(l); l.t.ins.push(l); });
      nodes.forEach((n) => { n.v = Math.max(sum(n.ins), sum(n.outs)); });
      for (let it = 0; it < nodes.length; it++) { let ch = false; Lk.forEach((l) => { if (l.t.col < l.s.col + 1 && l.s.col + 1 < nodes.length) { l.t.col = l.s.col + 1; ch = true; } }); if (!ch) break; }
      const last = Math.max(...nodes.map((n) => n.col));
      nodes.forEach((n) => { if (!n.outs.length && n.ins.length) n.col = last; });
      const used = nodes.filter((n) => n.v > 0), live = Lk.filter((l) => l.t.col > l.s.col), ncol = last + 1, cols = Array.from({ length: ncol }, (_, c) => used.filter((n) => n.col === c));
      const fz = cl(Math.min(W / 46, H / 22), 10, 13.5), nw = cl(W * 0.017, 7, 14), pad = 3, maxN = Math.max(...cols.map((c) => c.length));
      const gap = cl(((H - pad * 2) * 0.32) / Math.max(1, maxN - 1), 4, 24), ky = Math.min(...cols.filter((c) => c.length).map((c) => (H - pad * 2 - gap * (c.length - 1)) / (c.reduce((a, n) => a + n.v, 0) || 1)));
      const lastCol = cols[ncol - 1] || [], estW = (n) => (n.name.length + 1 + fmt(n.v).length) * fz * 0.58, padR = ncol > 1 ? Math.min(W * 0.3, Math.max(0, ...lastCol.map(estW)) + 10) : 0;
      const X = (c) => (ncol > 1 ? 1 + (c * (W - 2 - nw - padR)) / (ncol - 1) : (W - nw) / 2), cy = (n) => (n.y0 + n.y1) / 2, move = (n, dy) => { n.y0 += dy; n.y1 += dy; };
      cols.forEach((c) => { const tot = c.reduce((a, n) => a + n.v * ky, 0) + gap * (c.length - 1); let y = pad + (H - pad * 2 - tot) / 2; c.forEach((n) => { n.x0 = X(n.col); n.x1 = n.x0 + nw; n.h = Math.max(1.5, n.v * ky); n.y0 = y; n.y1 = y + n.h; y = n.y1 + gap; }); });
      const resolve = (c) => { c.sort((a, b) => a.y0 - b.y0); let y = pad; c.forEach((n) => { if (n.y0 < y) move(n, y - n.y0); y = n.y1 + gap; }); let over = c.length ? c[c.length - 1].y1 - (H - pad) : 0; for (let i = c.length - 1; i >= 0 && over > 0; i--) { move(c[i], -over); over = i ? c[i - 1].y1 + gap - c[i].y0 : 0; } };
      for (let it = 0; it < 8; it++) {
        const a = 0.9 * Math.pow(0.86, it);
        for (let c = 1; c < ncol; c++) { cols[c].forEach((n) => { const ws = n.ins.filter((l) => l.s.col < n.col), tw = sum(ws); if (tw) move(n, (ws.reduce((x, l) => x + cy(l.s) * l.v, 0) / tw - cy(n)) * a); }); resolve(cols[c]); }
        for (let c = ncol - 2; c >= 0; c--) { cols[c].forEach((n) => { const ws = n.outs.filter((l) => l.t.col > n.col), tw = sum(ws); if (tw) move(n, (ws.reduce((x, l) => x + cy(l.t) * l.v, 0) / tw - cy(n)) * a); }); resolve(cols[c]); }
      }
      used.forEach((n) => { n.outs.sort((p, q) => cy(p.t) - cy(q.t)); n.ins.sort((p, q) => cy(p.s) - cy(q.s)); let y = n.y0; n.outs.forEach((l) => { l.w = l.v * ky; l.y0 = y; y += l.w; }); y = n.y0; n.ins.forEach((l) => { l.w = l.v * ky; l.y1 = y; y += l.w; }); });
      const pal = (i) => (i < T.cat.length ? T.cat[i] : C.mixHex(T.cat[i % T.cat.length], T.cat[(i + 3) % T.cat.length], 0.45));
      used.forEach((n) => { n.c = pal(n.i); });
      const uid = Math.random().toString(36).slice(2, 8), op = T.dark ? 0.5 : 0.38, halo = `paint-order:stroke; stroke:${T.surface || "#FFFFFF"}; stroke-width:3.2px; stroke-linejoin:round;`;
      let defs = "", rib = "", bars = "", labs = "";
      [...live].sort((p, q) => q.w - p.w).forEach((l, k) => {
        const x0 = l.s.x1, x1 = l.t.x0, m = (x1 - x0) * 0.5, a0 = C.r2(l.y0), a1 = C.r2(l.y0 + l.w), b0 = C.r2(l.y1), b1 = C.r2(l.y1 + l.w), id = `skG${uid}${k}`;
        defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${C.r2(x0)}" y1="0" x2="${C.r2(x1)}" y2="0"><stop offset="0" stop-color="${l.s.c}"/><stop offset="1" stop-color="${l.t.c}"/></linearGradient>`;
        rib += `<path class="ac-lk ac-fade" style="animation-delay:${140 + l.s.col * 130}ms" d="M${C.r2(x0)},${a0}C${C.r2(x0 + m)},${a0} ${C.r2(x1 - m)},${b0} ${C.r2(x1)},${b0}L${C.r2(x1)},${b1}C${C.r2(x1 - m)},${b1} ${C.r2(x0 + m)},${a1} ${C.r2(x0)},${a1}Z" fill="url(#${id})" fill-opacity="${op}"><title>${esc(`${l.s.name} → ${l.t.name}: ${fmt(l.v)} (${Math.round((l.v / (sum(l.s.outs) || 1)) * 100)}% of ${l.s.name})`)}</title></path>`;
      });
      used.forEach((n) => { bars += `<rect class="ac-m ac-pop" style="animation-delay:${n.col * 130}ms" x="${C.r2(n.x0)}" y="${C.r2(n.y0)}" width="${C.r2(nw)}" height="${C.r2(n.h)}" rx="${C.r2(Math.min(3, nw / 3))}" fill="${n.c}"><title>${esc(`${n.name}: ${fmt(n.v)}`)}</title></rect>`; });
      const lh = fz * 1.22;
      cols.forEach((c, ci) => {
        const right = true, items = c.map((n) => { const two = n.h >= lh * 2.2 && ci < ncol - 1; return { n, two, h: two ? lh * 2 : lh, y: cy(n) }; }).sort((p, q) => p.y - q.y);
        let floor = -Infinity; items.forEach((it) => { const top = it.y - it.h / 2; if (top < floor) it.y += floor - top; floor = it.y + it.h / 2 + 1.5; });
        let over = items.length ? items[items.length - 1].y + items[items.length - 1].h / 2 - (H - 1) : 0;
        for (let i = items.length - 1; i >= 0 && over > 0; i--) { items[i].y -= over; over = i ? items[i - 1].y + items[i - 1].h / 2 + 1.5 - (items[i].y - items[i].h / 2) : 0; }
        items.forEach((it) => { const n = it.n, x = right ? n.x1 + 6 : n.x0 - 6, anchor = right ? "start" : "end", v = esc(fmt(n.v));
          labs += `<g class="ac-fade" style="animation-delay:${260 + ci * 130}ms"><text x="${C.r2(x)}" y="${C.r2(it.two ? it.y - lh / 2 : it.y)}" text-anchor="${anchor}" dominant-baseline="middle" style="fill:${T.ink}; font:650 ${C.r2(fz)}px ${T.font}; ${halo}">${esc(n.name)}${it.two ? "" : `<tspan style="fill:${T.mute}; font-weight:500"> ${v}</tspan>`}</text>${it.two ? `<text x="${C.r2(x)}" y="${C.r2(it.y + lh / 2)}" text-anchor="${anchor}" dominant-baseline="middle" style="fill:${T.mute}; font:500 ${C.r2(fz * 0.92)}px ${T.font}; ${halo}">${v}</text>` : ""}</g>`; });
      });
      return { svg: `<defs>${defs}</defs>${rib}${bars}${labs}` };
    }
    if (k === "chord") {
      const n = nodes.length, tot = nodes.map((nd) => links.filter((l) => l.s === nd || l.t === nd).reduce((a, l) => a + l.v, 0)), all = tot.reduce((a, b) => a + b, 0) || 1, cx = W / 2, cy = H / 2, r = Math.max(30, Math.min(W / 2 - 60, H / 2 - 30)), gap = 0.04, ang = [];
      let a = 0; nodes.forEach((nd, i) => { const s = (tot[i] / all) * (Math.PI * 2 - gap * n); ang[i] = [a, a + s, a]; svg += path(arcPath(cx, cy, r, r + 12, a, a + s), { fill: T.cat[i % T.cat.length], tip: nd.name }) + tx(T, cx + (r + 26) * Math.sin(a + s / 2), cy - (r + 26) * Math.cos(a + s / 2), nd.name, { anchor: "middle", fill: T.ink, size: 10.5, w: 600 }); a += s + gap; });
      const P = (t) => [cx + r * Math.sin(t), cy - r * Math.cos(t)];
      links.forEach((l) => { const si = l.s.i, ti = l.t.i, ws = (l.v / all) * (Math.PI * 2 - gap * n); const s0 = ang[si][2], s1 = s0 + ws; ang[si][2] = s1; const t0 = ang[ti][2], t1 = t0 + ws; ang[ti][2] = t1; const [a1, a2, b1, b2] = [P(s0), P(s1), P(t0), P(t1)]; svg += path(`M${C.r2(a1[0])},${C.r2(a1[1])}A${r},${r} 0 0 1 ${C.r2(a2[0])},${C.r2(a2[1])}Q${cx},${cy} ${C.r2(b1[0])},${C.r2(b1[1])}A${r},${r} 0 0 1 ${C.r2(b2[0])},${C.r2(b2[1])}Q${cx},${cy} ${C.r2(a1[0])},${C.r2(a1[1])}Z`, { fill: T.cat[si % T.cat.length], op: 0.45, tip: `${l.s.name} ↔ ${l.t.name}: ${fmt(l.v)}` }); });
      return { svg };
    }
    if (k === "arc") { const n = nodes.length, X = (i) => 30 + (i / Math.max(1, n - 1)) * (W - 60), y = H - 50, mv = Math.max(...links.map((l) => l.v), 1); links.forEach((l) => { const a = X(l.s.i), b = X(l.t.i), rr = Math.abs(b - a) / 2; svg += path(`M${Math.min(a, b)},${y}A${rr},${rr} 0 0 1 ${Math.max(a, b)},${y}`, { stroke: T.cat[l.s.i % T.cat.length], sw: 1 + (l.v / mv) * 5, op: 0.6, tip: `${l.s.name} – ${l.t.name}: ${fmt(l.v)}` }).replace("<path", '<path stroke-opacity=".6"'); }); nodes.forEach((nd) => { svg += circ(X(nd.i), y, 7, T.cat[nd.i % T.cat.length]) + tx(T, X(nd.i), y + 22, nd.name, { anchor: "middle", fill: T.ink, size: 10.5 }); }); return { svg }; }
    // network: deterministic force layout
    const n = nodes.length, rnd = rng(hash(nodes.map((x) => x.id).join())), kk = Math.max(0.55, Math.min(W, H * 1.6) / 560);
    nodes.forEach((nd, i) => { nd.x = W / 2 + W * 0.19 * Math.cos((i / n) * Math.PI * 2) + rnd() * 10; nd.y = H / 2 + H * 0.28 * Math.sin((i / n) * Math.PI * 2) + rnd() * 10; nd.deg = links.filter((l) => l.s === nd || l.t === nd).length; });
    for (let it = 0; it < 220; it++) { const cool = 1 - it / 240; nodes.forEach((a) => { let fx = (W / 2 - a.x) * 0.01, fy = (H / 2 - a.y) * 0.01; nodes.forEach((b) => { if (a === b) return; const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01; fx += (dx / d2) * 900 * kk * kk; fy += (dy / d2) * 900 * kk * kk; }); a.fx = fx; a.fy = fy; }); links.forEach((l) => { const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, dist = Math.sqrt(dx * dx + dy * dy) || 1, f = (dist - 70 * kk) * 0.04; l.s.fx += (dx / dist) * f; l.s.fy += (dy / dist) * f; l.t.fx -= (dx / dist) * f; l.t.fy -= (dy / dist) * f; }); nodes.forEach((a) => { a.x = Math.max(30, Math.min(W - 30, a.x + a.fx * cool)); a.y = Math.max(24, Math.min(H - 24, a.y + a.fy * cool)); }); }
    links.forEach((l) => { svg += ln(T, l.s.x, l.s.y, l.t.x, l.t.y, { c: T.line.startsWith("var") ? "rgba(15,21,34,.18)" : T.line, w: 1.4 }); });
    nodes.forEach((nd) => { svg += circ(nd.x, nd.y, 6 + nd.deg * 2, T.cat[(d.nodes[nd.i].group || 0) % T.cat.length] || T.cat[0], { stroke: "#FFFFFF", sw: 2, tip: `${nd.name}: ${nd.deg} links` }) + tx(T, nd.x, nd.y - 12 - nd.deg * 2, nd.name, { anchor: "middle", fill: T.ink, size: 10.5 }); });
    return { svg };
  };
  /*
   * Flow chart. Layered layout: loops found by depth-first search are set aside, levels come from the longest path, and
   * four barycentre sweeps order each level to cut crossings. Top-down by default; left-to-right for chains of 5–8
   * levels. Edges are orthogonal with rounded corners; decisions branch from their side corners with Yes/No pills;
   * loop-backs run along the outside. Shapes by kind: start/end pills, numbered steps, decision diamonds, input/output
   * parallelograms, sub-process boxes. Nodes pop in level by level, edges draw after them, arrowheads land last.
   * data.nodes [{id,label,kind:"start"|"step"|"decision"|"io"|"sub"|"end"}], data.edges [{from,to,label}]
   */
  const fcBuild = (d, o, T, NW, force) => {
    const N = (d.nodes || []).slice(0, 28).map((n, k) => ({ ...n, id: String(n.id != null ? n.id : k), label: String(n.label || n.text || n.title || n.id || "") }));
    if (!N.length) return { svg: "" };
    const by = {}; N.forEach((n) => { by[n.id] = n; });
    const bx = [Infinity, Infinity, -Infinity, -Infinity], track = (x, y) => { if (x < bx[0]) bx[0] = x; if (y < bx[1]) bx[1] = y; if (x > bx[2]) bx[2] = x; if (y > bx[3]) bx[3] = y; };
    let E = (d.edges || d.links || []).map((e) => ({ ...e, from: String(e.from != null ? e.from : e.source), to: String(e.to != null ? e.to : e.target), label: e.label != null ? String(e.label) : "" })).filter((e) => by[e.from] && by[e.to] && e.from !== e.to);
    if (!E.length) E = N.slice(1).map((n, k) => ({ from: N[k].id, to: n.id, label: "" }));
    const kindOf = (n) => { const k = String(n.kind || n.type || n.shape || "").toLowerCase(); if (/start|begin|trigger/.test(k)) return "start"; if (/end|stop|finish|done/.test(k)) return "end"; if (/dec|cond|if|branch|choice|gate/.test(k)) return "decision"; if (/^io$|input|output|data|doc/.test(k)) return "io"; if (/sub|call|process-ref/.test(k)) return "sub"; return /\?\s*$/.test(n.label) ? "decision" : "step"; };
    N.forEach((n) => { n.k = kindOf(n); });
    const adj = {}; E.forEach((e, k) => { (adj[e.from] = adj[e.from] || []).push(k); });
    const seen = {}, back = new Set();
    const dfs = (id) => { seen[id] = 1; (adj[id] || []).forEach((k) => { const t = E[k].to; if (seen[t] === 1) back.add(k); else if (!seen[t]) dfs(t); }); seen[id] = 2; };
    N.filter((n) => !E.some((e) => e.to === n.id)).forEach((n) => { if (!seen[n.id]) dfs(n.id); });
    N.forEach((n) => { if (!seen[n.id]) dfs(n.id); });
    const F = E.filter((_, k) => !back.has(k));
    N.forEach((n) => { n.lv = 0; });
    for (let it = 0; it <= N.length; it++) { let ch = false; F.forEach((e) => { if (by[e.to].lv < by[e.from].lv + 1) { by[e.to].lv = by[e.from].lv + 1; ch = true; } }); if (!ch) break; }
    const L = Math.max(...N.map((n) => n.lv)) + 1, rows = Array.from({ length: L }, (_, l) => N.filter((n) => n.lv === l));
    rows.forEach((row) => row.forEach((n, k) => { n.ord = k; }));
    for (let sw = 0; sw < 4; sw++) {
      const down = sw % 2 === 0;
      for (let li = down ? 1 : L - 2; down ? li < L : li >= 0; li += down ? 1 : -1) {
        rows[li].forEach((n) => { const nb = F.filter((e) => (down ? e.to === n.id : e.from === n.id)).map((e) => by[down ? e.from : e.to].ord); n.bc = nb.length ? nb.reduce((a, b) => a + b, 0) / nb.length : n.ord; });
        rows[li].sort((a, b) => a.bc - b.bc || a.ord - b.ord).forEach((n, k) => { n.ord = k; });
      }
    }
    // Left-to-right only when every level still gets a node at least 92 wide; otherwise top-down (taller, always legible).
    const maxRow = Math.max(...rows.map((row) => row.length)), LR = force != null ? force && L >= 2 : L >= 3 && maxRow <= 3 && (NW - 24 - 30 * (L - 1)) / L >= 92;
    const gapMain = LR ? (E.some((e) => e.label) ? 50 : 30) : 38, gapCross = LR ? 22 : 24, fz = 11.5, cw = fz * 0.57;
    const maxW = LR ? Math.max(76, Math.min(132, (NW - 28 - gapMain * (L - 1)) / L)) : Math.max(84, Math.min(156, (NW - 36 - gapCross * (maxRow - 1)) / maxRow));
    const wrap = (s, max) => { const out = []; let cur = ""; String(s).split(/\s+/).forEach((w) => { if (cur && (cur + " " + w).length * cw > max) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }); if (cur) out.push(cur); return out.length > 3 ? [...out.slice(0, 2), out.slice(2).join(" ").slice(0, Math.floor(max / cw) - 1) + "…"] : out; };
    N.forEach((n) => { const dec = n.k === "decision", pad = dec ? 44 : n.k === "io" ? 36 : 28; n.lines = wrap(n.label, maxW - pad); const tw = Math.max(...n.lines.map((l) => l.length * cw)); n.w = Math.round(Math.min(maxW, Math.max(dec ? 98 : 76, tw + pad))); n.h = Math.round((dec ? 34 : 22) + n.lines.length * 14); });
    const ms = (n) => (LR ? n.w : n.h), cs = (n) => (LR ? n.h : n.w);
    const lvMain = rows.map((row) => Math.max(...row.map(ms)));
    let p = 18; const lvPos = lvMain.map((m) => { const c = p + m / 2; p += m + gapMain; return c; });
    const mainTotal = p - gapMain + 18, crossTot = rows.map((row) => row.reduce((a, n) => a + cs(n), 0) + gapCross * (row.length - 1));
    const loops = [...back].length, h = Math.round(LR ? Math.max(210, Math.max(...crossTot) + 56 + (loops ? 30 : 0)) : Math.max(210, mainTotal));
    rows.forEach((row, li) => { let c = ((LR ? h - (loops ? 30 : 0) : NW) - crossTot[li]) / 2; row.forEach((n) => { const s2 = cs(n); if (LR) { n.x = Math.max(6, (NW - mainTotal) / 2) + lvPos[li]; n.y = c + s2 / 2; } else { n.x = c + s2 / 2; n.y = lvPos[li]; } c += s2 + gapCross; }); });
    const uid = Math.random().toString(36).slice(2, 8), surf = T.dark ? "#101828" : T.surface && /^#/.test(T.surface) ? T.surface : "#FFFFFF";
    const col = { start: T.cat[0], end: T.cat[1], decision: T.cat[3] || T.cat[2], io: T.cat[4] || T.cat[0], sub: T.cat[5] || T.cat[1], step: T.cat[0] };
    const tint = (c, t) => C.mixHex(c, surf, t);
    const poly = (pts) => {
      const P = pts.filter((q, k) => !k || Math.abs(q[0] - pts[k - 1][0]) + Math.abs(q[1] - pts[k - 1][1]) > 0.5);
      let s = `M${r2(P[0][0])},${r2(P[0][1])}`;
      for (let k = 1; k < P.length - 1; k++) { const [x0, y0] = P[k - 1], [x1, y1] = P[k], [x2, y2] = P[k + 1], d1 = Math.hypot(x1 - x0, y1 - y0) || 1, d2 = Math.hypot(x2 - x1, y2 - y1) || 1, rr = Math.min(9, d1 / 2, d2 / 2);
        s += `L${r2(x1 - ((x1 - x0) / d1) * rr)},${r2(y1 - ((y1 - y0) / d1) * rr)}Q${r2(x1)},${r2(y1)} ${r2(x1 + ((x2 - x1) / d2) * rr)},${r2(y1 + ((y2 - y1) / d2) * rr)}`; }
      const z = P[P.length - 1]; return { d: s + `L${r2(z[0])},${r2(z[1])}`, end: z, prev: P[P.length - 2] || P[0] };
    };
    const arrow = (end, prev, c, delay) => { const a = Math.atan2(end[1] - prev[1], end[0] - prev[0]), L2 = 7.5, W2 = 4.2, bx = end[0] - Math.cos(a) * L2, byy = end[1] - Math.sin(a) * L2;
      return `<path class="ac-fade" style="animation-delay:${delay}ms" d="M${r2(end[0])},${r2(end[1])}L${r2(bx + Math.sin(a) * W2)},${r2(byy - Math.cos(a) * W2)}L${r2(bx - Math.sin(a) * W2)},${r2(byy + Math.cos(a) * W2)}Z" fill="${c}"/>`; };
    const pill = (x, y, s, kind) => { const w = s.length * 6.2 + 14; track(x - w / 2, y - 9); track(x + w / 2, y + 9); const c = kind === "yes" ? "#178A57" : kind === "no" ? "#C2323A" : T.ink, bg = kind === "yes" ? "rgba(34,181,115,.14)" : kind === "no" ? "rgba(229,72,77,.13)" : tint(T.cat[0], 0.9);
      return `<g class="ac-fade" style="animation-delay:${120}ms"><rect x="${r2(x - w / 2)}" y="${r2(y - 9)}" width="${r2(w)}" height="18" rx="9" fill="${surf}"/><rect x="${r2(x - w / 2)}" y="${r2(y - 9)}" width="${r2(w)}" height="18" rx="9" fill="${bg}" stroke="${C.mixHex(c, surf, 0.6)}" stroke-width="1"/>${tx(T, x, y + 0.5, s, { anchor: "middle", fill: c, w: 700, size: 10 })}</g>`; };
    const lk = (s) => (/^(yes|y|true|ok|pass|approved?)$/i.test(s.trim()) ? "yes" : /^(no|n|false|fail|rejected?)$/i.test(s.trim()) ? "no" : "");
    const edgeC = C.mixHex(T.ink, surf, 0.55);
    let edges = "", labels = "", heads = "", loopK = 0;
    E.forEach((e, k) => {
      const s = by[e.from], t = by[e.to], delay = s.lv * 110 + 160;
      let pts, lab = null;
      if (back.has(k)) {
        const off = 20 + loopK++ * 12;
        if (LR) { const yb = Math.max(...N.map((n) => n.y + n.h / 2)) + off; pts = [[s.x, s.y + s.h / 2], [s.x, yb], [t.x, yb], [t.x, t.y + t.h / 2]]; lab = [(s.x + t.x) / 2, yb]; }
        else { const xr = Math.min(NW - 8, Math.max(...N.map((m) => m.x + m.w / 2)) + 18 + off); pts = [[s.x + s.w / 2, s.y], [xr, s.y], [xr, t.y], [t.x + t.w / 2, t.y]]; lab = [xr, (s.y + t.y) / 2]; }
      } else if (!LR) {
        const dx = t.x - s.x;
        if (s.k === "decision" && Math.abs(dx) > s.w / 4 && t.lv - s.lv === 1) { const ax = s.x + Math.sign(dx) * s.w / 2; pts = [[ax, s.y], [t.x, s.y], [t.x, t.y - t.h / 2]]; lab = [ax + (t.x - ax) * 0.45, s.y - 11]; }
        else if (t.lv - s.lv > 1) {
          // Long edge: keep the vertical run clear of the levels it crosses (source column, else the outside lane).
          const mid = N.filter((m) => m.lv > s.lv && m.lv < t.lv), hit = (X) => mid.some((m) => Math.abs(m.x - X) < m.w / 2 + 8);
          const outR = Math.max(...mid.map((m) => m.x + m.w / 2)) + 16, outL = Math.min(...mid.map((m) => m.x - m.w / 2)) - 16;
          const X = !hit(s.x) ? s.x : !hit(t.x) ? t.x : outR < NW - 6 ? outR : Math.max(6, outL);
          const a = X === s.x ? [s.x, s.y + s.h / 2] : [s.x + (X > s.x ? s.w / 2 : -s.w / 2), s.y], ty = t.y - t.h / 2, my = ty - gapMain / 2;
          pts = X === s.x ? [a, [X, my], [t.x, my], [t.x, ty]] : [a, [X, a[1]], [X, my], [t.x, my], [t.x, ty]]; lab = [a[0] + (X === s.x ? 4 : (X - a[0]) / 2), a[1] + (X === s.x ? 11 : -10)];
        }
        else { const a = [s.x, s.y + s.h / 2], b = [t.x, t.y - t.h / 2], my = a[1] + Math.min(gapMain / 2, (b[1] - a[1]) / 2); pts = Math.abs(a[0] - b[0]) < 1 ? [a, b] : [a, [a[0], my], [b[0], my], b]; lab = [a[0] + 4, a[1] + 11]; }
      } else {
        const dy = t.y - s.y;
        if (s.k === "decision" && Math.abs(dy) > s.h / 4) { const ax = s.x + s.w / 2, tx0 = t.x - t.w / 2, mx = ax + Math.min(10, (tx0 - ax) / 3); pts = [[ax, s.y], [mx, s.y], [mx, t.y], [tx0, t.y]]; lab = [(mx + tx0) / 2, t.y - 10]; }
        else { const a = [s.x + s.w / 2, s.y], b = [t.x - t.w / 2, t.y], mx = a[0] + Math.min(gapMain / 2, (b[0] - a[0]) / 2); pts = Math.abs(a[1] - b[1]) < 1 ? [a, b] : [a, [mx, a[1]], [mx, b[1]], b]; lab = [a[0] + gapMain / 2, a[1] - 10]; }
      }
      const pl = poly(pts), kind = lk(e.label); pts.forEach((q) => track(q[0], q[1]));
      edges += `<path class="ac-draw" pathLength="1" style="animation-delay:${delay}ms" d="${pl.d}" fill="none" stroke="${kind === "yes" ? C.mixHex("#22B573", surf, 0.25) : kind === "no" ? C.mixHex("#E5484D", surf, 0.25) : edgeC}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"${back.has(k) ? ' stroke-dasharray="5 4"' : ""}/>`;
      heads += arrow(pl.end, pl.prev, kind === "yes" ? "#22B573" : kind === "no" ? "#E5484D" : edgeC, delay + 650);
      if (e.label) labels += pill(lab[0] + (!LR && s.k !== "decision" && !back.has(k) ? e.label.length * 3.1 + 7 : 0), lab[1], e.label.slice(0, 18), kind);
    });
    let stepNo = 0, nodes = "";
    const order = [...N].sort((a, b) => a.lv - b.lv || a.ord - b.ord);
    order.forEach((n) => {
      const c = col[n.k], x = n.x, y = n.y, w = n.w, hh = n.h, delay = n.lv * 110; track(x - w / 2 - 10, y - hh / 2 - 10); track(x + w / 2 + 4, y + hh / 2 + 6);
      const filled = n.k === "start" || n.k === "end", ink = filled ? "#FFFFFF" : T.ink;
      let shape = "";
      if (filled) shape = `<rect x="${r2(x - w / 2)}" y="${r2(y - hh / 2)}" width="${w}" height="${hh}" rx="${hh / 2}" fill="url(#fcG${n.k}${uid})" filter="url(#fcS${uid})"/>`;
      else if (n.k === "decision") shape = `<path d="M${r2(x)},${r2(y - hh / 2 - 4)}L${r2(x + w / 2)},${r2(y)}L${r2(x)},${r2(y + hh / 2 + 4)}L${r2(x - w / 2)},${r2(y)}Z" fill="${tint(c, 0.84)}" stroke="${c}" stroke-width="1.6" stroke-linejoin="round" filter="url(#fcS${uid})"/>`;
      else if (n.k === "io") shape = `<path d="M${r2(x - w / 2 + 10)},${r2(y - hh / 2)}L${r2(x + w / 2)},${r2(y - hh / 2)}L${r2(x + w / 2 - 10)},${r2(y + hh / 2)}L${r2(x - w / 2)},${r2(y + hh / 2)}Z" fill="${tint(c, 0.86)}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" filter="url(#fcS${uid})"/>`;
      else shape = `<rect x="${r2(x - w / 2)}" y="${r2(y - hh / 2)}" width="${w}" height="${hh}" rx="10" fill="${n.k === "sub" ? tint(c, 0.88) : surf}" stroke="${C.mixHex(c, surf, 0.35)}" stroke-width="1.5" filter="url(#fcS${uid})"/>` + (n.k === "sub" ? `<path d="M${r2(x - w / 2 + 8)},${r2(y - hh / 2)}V${r2(y + hh / 2)}M${r2(x + w / 2 - 8)},${r2(y - hh / 2)}V${r2(y + hh / 2)}" stroke="${c}" stroke-width="1.2" opacity=".7"/>` : `<rect x="${r2(x - w / 2)}" y="${r2(y - hh / 2)}" width="4" height="${hh}" rx="2" fill="${c}" opacity=".9"/>`);
      const badge = n.k === "step" ? (stepNo++, `<circle cx="${r2(x - w / 2 + 1)}" cy="${r2(y - hh / 2 + 1)}" r="9" fill="${c}" stroke="${surf}" stroke-width="2"/>${tx(T, x - w / 2 + 1, y - hh / 2 + 1.5, String(stepNo), { anchor: "middle", fill: "#FFFFFF", w: 700, size: 9.5 })}`) : "";
      const lines = n.lines.map((l, k) => tx(T, x + (n.k === "step" ? 1 : 0), y + (k - (n.lines.length - 1) / 2) * 14, l, { anchor: "middle", fill: ink, w: filled ? 650 : 560, size: fz })).join("");
      nodes += `<g class="ac-pop" style="animation-delay:${delay}ms"><title>${esc(n.label)}${n.note ? " · " + esc(n.note) : ""}</title>${shape}${badge}${lines}</g>`;
    });
    const grad = (k, c) => `<linearGradient id="fcG${k}${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.mixHex(c, "#FFFFFF", 0.28)}"/><stop offset="1" stop-color="${C.mixHex(c, "#000000", 0.12)}"/></linearGradient>`;
    const defs = `<defs>${grad("start", col.start)}${grad("end", col.end)}<filter id="fcS${uid}" x="-20%" y="-30%" width="140%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="${T.dark ? "#000000" : "#0F1522"}" flood-opacity="${T.dark ? 0.5 : 0.13}"/></filter></defs>`;
    return { svg: defs + edges + heads + nodes + labels, h, box: bx };
  };
  /* In a sized box (charts gallery, detail view) both orientations are laid out and the one that draws larger is scaled to fit. */
  R.flowchart = (d, o, T) => {
    if (!o.__fill) return fcBuild(d, o, T, W, null);
    const opts = [false, true].map((lr) => { const r = fcBuild(d, o, T, 640, lr); if (!r.box || !isFinite(r.box[0])) return null; const bw = r.box[2] - r.box[0] + 14, bh = r.box[3] - r.box[1] + 14; return { ...r, s: Math.min(W / bw, H / bh, 1.7) }; }).filter(Boolean);
    if (!opts.length) return { svg: "" };
    const best = opts.sort((p, q) => q.s - p.s)[0], s = best.s, x0 = (W - (best.box[2] - best.box[0]) * s) / 2 - best.box[0] * s, y0 = (H - (best.box[3] - best.box[1]) * s) / 2 - best.box[1] * s;
    return { svg: `<g transform="translate(${r2(x0)},${r2(y0)}) scale(${Math.round(s * 1000) / 1000})">${best.svg}</g>` };
  };
  /* Geography. Tile map (US, equal tiles) works offline; choropleth, geographic heatmap and bubble map load world shapes on demand. */
  const US = "AK0,0 ME11,0 VT10,1 NH11,1 WA1,2 ID2,2 MT3,2 ND4,2 MN5,2 IL6,2 WI7,2 MI8,2 NY9,2 RI10,2 MA11,2 OR1,3 NV2,3 WY3,3 SD4,3 IA5,3 IN6,3 OH7,3 PA8,3 NJ9,3 CT10,3 CA1,4 UT2,4 CO3,4 NE4,4 MO5,4 KY6,4 WV7,4 VA8,4 MD9,4 DE10,4 AZ2,5 NM3,5 KS4,5 AR5,5 TN6,5 NC7,5 SC8,5 DC9,5 OK4,6 LA5,6 MS6,6 AL7,6 GA8,6 HI0,7 TX4,7 FL9,7".split(" ").map((s) => [s.slice(0, 2), +s.slice(2).split(",")[0], +s.split(",")[1]]);
  R.tilemap = (d, o, T) => { const V = {}; (d.regions || []).forEach((r) => { V[String(r.id || r.code || r.name).toUpperCase()] = num(r.value); }); const vs = Object.values(V), lo = Math.min(...vs, 0), hi = Math.max(...vs, 1), p = Math.min((W - 8) / 12, (H - 4) / (8 * 0.84)), s = p - 3, ox = (W - 12 * p) / 2, oy = (H - 8 * p * 0.84) / 2; let svg = ""; US.forEach(([id, c, r]) => { const v = V[id], x = ox + c * p, y = oy + r * p * 0.84; svg += rect(x, y, s, p * 0.84 - 3, v == null ? (T.dark ? "rgba(255,255,255,.08)" : "#E9EDF3") : C.seqAt(T, 0.12 + ((v - lo) / (hi - lo || 1)) * 0.88), { rx: 6, tip: `${id}${v != null ? `: ${fmt(v)}` : ""}` }) + tx(T, x + s / 2, y + (p * 0.84 - 3) / 2, id, { anchor: "middle", fill: v != null && (v - lo) / (hi - lo || 1) > 0.55 ? "#FFFFFF" : "#0F1522", w: 650, size: Math.max(7.5, Math.min(12, s * 0.27)) }); }); return { svg }; };
  const geo = (C.geo = C.geo || { shapes: null, loading: null, subs: [] });
  C.loadWorld = () => { if (geo.shapes || geo.loading) return geo.loading; geo.loading = fetch("/vendor/countries-110m.json").then((r) => r.json()).then((topo) => { const { scale: [sx, sy], translate: [tx0, ty0] } = topo.transform, arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx0, y * sy + ty0]; }); }); const ring = (ids) => { const pts = []; ids.forEach((i) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; a.forEach((p, k) => { if (k || !pts.length) pts.push(p); }); }); return pts; }; geo.shapes = topo.objects.countries.geometries.map((g) => ({ name: (g.properties && g.properties.name) || "", polys: g.type === "Polygon" ? [g.arcs.map(ring)] : g.type === "MultiPolygon" ? g.arcs.map((p) => p.map(ring)) : [] })); geo.subs.splice(0).forEach((f) => f()); }).catch(() => { geo.loading = null; }); return geo.loading; };
  const ALIAS = { usa: "United States of America", us: "United States of America", "united states": "United States of America", uk: "United Kingdom", britain: "United Kingdom", russia: "Russia", "south korea": "South Korea", korea: "South Korea", czechia: "Czechia", uae: "United Arab Emirates", drc: "Dem. Rep. Congo" };
  const proj = (lon, lat) => [((lon + 180) / 360) * W, ((84 - Math.max(-58, Math.min(84, lat))) / 142) * (H - 10) + 5];
  R.world = (d, o, T) => {
    if (!geo.shapes) { C.loadWorld(); return { svg: tx(T, W / 2, H / 2, "Loading world map…", { anchor: "middle", fill: T.ink, size: 13 }), pending: true }; }
    const V = {}; (d.regions || []).forEach((r) => { const k = String(r.name || r.id || "").toLowerCase(); V[(ALIAS[k] || r.name || r.id || "").toLowerCase()] = num(r.value); });
    const vs = Object.values(V), lo = Math.min(...vs, 0), hi = Math.max(...vs, 1), base = T.dark ? "rgba(255,255,255,.09)" : "#E4E8EE";
    let svg = "";
    geo.shapes.forEach((s) => { const v = V[s.name.toLowerCase()], dd = s.polys.map((p) => p.map((rg) => `${poly(rg.map(([lon, lat]) => proj(lon, lat)))}Z`).join("")).join(""); svg += path(dd, { fill: o.kind === "choropleth" && v != null ? C.seqAt(T, 0.15 + ((v - lo) / (hi - lo || 1)) * 0.85) : base, stroke: T.dark ? "#1C1C20" : "#FFFFFF", sw: 0.5, tip: `${s.name}${v != null ? `: ${fmt(v)}` : ""}` }); });
    if (o.kind !== "choropleth") { const pts = (d.points || []).map((p) => ({ ...p, v: num(p.value) || 1 })), mv = Math.max(...pts.map((p) => p.v), 1); if (o.kind === "geoheat") svg += `<defs><filter id="acBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs><g filter="url(#acBlur)">${pts.map((p) => { const [x, y] = proj(num(p.lon), num(p.lat)); return circ(x, y, 8 + (p.v / mv) * 22, C.seqAt(T, 0.5 + (p.v / mv) * 0.5), { op: 0.55 }); }).join("")}</g>`; else svg += pts.map((p, i) => { const [x, y] = proj(num(p.lon), num(p.lat)); return circ(x, y, 3 + Math.sqrt(p.v / mv) * 18, T.cat[i % T.cat.length], { op: 0.65, stroke: "#FFFFFF", sw: 1, tip: `${p.name || ""}: ${fmt(p.v)}` }); }).join(""); }
    return { svg };
  };
})();
