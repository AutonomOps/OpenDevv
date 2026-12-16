/**
 * AIMinds Charts — core: theme, scales, ticks, formatting, SVG helpers and the chart frame.
 * Renderers live in app/charts/r-*.js and register into AIM_CHARTS.R; app/charts/catalog.js adds the
 * 250-entry catalogue, the decision tree, the prompt guide, the parser and the <Visual> archetype.
 * Every renderer is a pure function (data, opts, theme) → SVG markup on a W × H canvas: 640 × 360 by default, or the exact
 * size of the box it is drawn into (C.withSize), so labels keep their pixel size and grid charts can fill the space.
 */
(function () {
  "use strict";
  const C = (window.AIM_CHARTS = window.AIM_CHARTS || { R: {} });
  let W = 640, H = 360;
  const sizeHooks = [];
  /** Renderer modules keep their own W/H in sync through onSize; withSize draws one chart (synchronously) on a w × h canvas. */
  function onSize(fn) { sizeHooks.push(fn); fn(W, H); }
  function setSize(w, h) { W = w; H = h; C.W = w; C.H = h; sizeHooks.forEach((f) => f(w, h)); }
  function withSize(w, h, fn) { const pw = W, ph = H; setSize(w, h); try { return fn(); } finally { setSize(pw, ph); } }
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-eE]/g, "")); return isFinite(n) ? n : 0; };
  const r2 = (v) => Math.round(v * 100) / 100;
  const fmt = (v, o) => {
    const a = Math.abs(v), p = (o && o.prefix) || "", s = (o && o.suffix) || "";
    const t = a >= 1e9 ? `${(v / 1e9).toFixed(1).replace(/\.0$/, "")}B` : a >= 1e6 ? `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M` : a >= 1e4 ? `${Math.round(v / 1e3)}k` : a >= 1e3 ? `${(v / 1e3).toFixed(1).replace(/\.0$/, "")}k` : Number.isInteger(v) ? String(v) : v.toFixed(a < 1 ? 2 : 1);
    return p + t + s;
  };
  const niceStep = (span, n) => { const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; };
  const ticks = (lo, hi, n) => { if (!(hi > lo)) hi = lo + 1; const st = niceStep(hi - lo, n || 5), a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st, out = []; for (let v = a; v <= b + st / 2; v += st) out.push(+v.toFixed(10)); return out; };
  const sc = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; };
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const hexA = (hex, a) => { if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex; const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const mixHex = (a, b, t) => { if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a; const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); const c = [16, 8, 0].map((s) => Math.round(((x >> s) & 255) + ((((y >> s) & 255) - ((x >> s) & 255)) * t))); return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`; };

  /* Theme: AIMinds candy palette by default; a design system (spec.ds) supplies its own chart palettes. */
  const BASE = { cat: ["#4C74F5", "#F2557F", "#34C96B", "#F5A524", "#8E6CF6", "#1677B8", "#EE4FD6", "#3D8DF0"], seq: ["#E3ECFF", "#B7CBFF", "#86A6FB", "#4C74F5", "#2A4CC4"], div: ["#C93360", "#F4A3BA", "#EEF1F5", "#A2B6FF", "#2F55D4"],
    ink: "var(--am-ink, #0F1522)", mute: "var(--am-mute, #5D6778)", line: "var(--am-line2, rgba(15,21,34,.09))", font: "var(--ga-font-ui, system-ui, sans-serif)", dark: false, surface: "var(--am-card, #FFFFFF)" };
  function theme(spec) {
    const D = window.AIM_DESIGN, t = spec && spec.ds && D ? D.chartTheme(spec.ds) : null;
    if (t) return { ...BASE, ...t };
    const v = spec && spec.voice && window.AIMVisuals && window.AIMVisuals.VOICES ? window.AIMVisuals.VOICES[spec.voice] : null;
    return v ? { ...BASE, cat: [v.c, ...BASE.cat.filter((c) => c !== v.c)] } : BASE;
  }
  const seqAt = (T, t) => { const s = T.seq, x = Math.max(0, Math.min(1, t)) * (s.length - 1), i = Math.floor(x); return i >= s.length - 1 ? s[s.length - 1] : mixHex(s[i], s[i + 1], x - i); };
  const divAt = (T, t) => { const s = T.div, x = Math.max(0, Math.min(1, t)) * (s.length - 1), i = Math.floor(x); return i >= s.length - 1 ? s[s.length - 1] : mixHex(s[i], s[i + 1], x - i); };

  /* SVG atoms. Text colours go through style so CSS variables (light/dark app themes) resolve. */
  const tx = (T, x, y, s, a) => `<text x="${r2(x)}" y="${r2(y)}" style="fill:${(a && a.fill) || T.mute}; font:${(a && a.w) || 500} ${(a && a.size) || 11.5}px ${T.font};" text-anchor="${(a && a.anchor) || "start"}" dominant-baseline="${(a && a.base) || "middle"}"${a && a.rot ? ` transform="rotate(${a.rot} ${r2(x)} ${r2(y)})"` : ""}>${esc(s)}</text>`;
  const ln = (T, x1, y1, x2, y2, a) => `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" style="stroke:${(a && a.c) || T.line}; stroke-width:${(a && a.w) || 1};${a && a.dash ? ` stroke-dasharray:${a.dash};` : ""}"/>`;
  const tip = (s) => (s ? `<title>${esc(s)}</title>` : "");
  const rect = (x, y, w, h, fill, a) => `<rect class="ac-m${a && a.grow ? ` ac-${a.grow}` : ""}" x="${r2(x)}" y="${r2(y)}" width="${r2(Math.max(0, w))}" height="${r2(Math.max(0, h))}" rx="${(a && a.rx) || 0}" fill="${fill}"${a && a.op != null ? ` fill-opacity="${a.op}"` : ""}${a && a.stroke ? ` stroke="${a.stroke}" stroke-width="${a.sw || 1}"` : ""}>${tip(a && a.tip)}</rect>`;
  const circ = (x, y, r, fill, a) => `<circle class="ac-m ac-pop" cx="${r2(x)}" cy="${r2(y)}" r="${r2(Math.max(0, r))}" fill="${fill}"${a && a.op != null ? ` fill-opacity="${a.op}"` : ""}${a && a.stroke ? ` stroke="${a.stroke}" stroke-width="${a.sw || 1.5}"` : ""}>${tip(a && a.tip)}</circle>`;
  const path = (d, a) => `<path class="ac-m${a && a.draw ? " ac-draw" : ""}" d="${d}" fill="${(a && a.fill) || "none"}"${a && a.op != null ? ` fill-opacity="${a.op}"` : ""} stroke="${(a && a.stroke) || "none"}" stroke-width="${(a && a.sw) || 2}" stroke-linejoin="round" stroke-linecap="round"${a && a.draw ? ' pathLength="1"' : ""}>${tip(a && a.tip)}</path>`;
  const poly = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${r2(p[0])},${r2(p[1])}`).join("");
  const smooth = (pts) => { if (pts.length < 3) return poly(pts); let d = `M${r2(pts[0][0])},${r2(pts[0][1])}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += `C${r2(c1[0])},${r2(c1[1])} ${r2(c2[0])},${r2(c2[1])} ${r2(p2[0])},${r2(p2[1])}`; } return d; };
  const stepped = (pts) => pts.map((p, i) => (i ? `H${r2(p[0])}V${r2(p[1])}` : `M${r2(p[0])},${r2(p[1])}`)).join("");
  const arcPath = (cx, cy, r0, r1, a0, a1) => { const big = a1 - a0 > Math.PI ? 1 : 0, p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]; const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0); return r0 > 0 ? `M${r2(x0)},${r2(y0)}A${r1},${r1} 0 ${big} 1 ${r2(x1)},${r2(y1)}L${r2(x2)},${r2(y2)}A${r0},${r0} 0 ${big} 0 ${r2(x3)},${r2(y3)}Z` : `M${cx},${cy}L${r2(x0)},${r2(y0)}A${r1},${r1} 0 ${big} 1 ${r2(x1)},${r2(y1)}Z`; };
  /** Value axis with gridlines (horizontal for vertical charts). Returns { y(v), svg, lo, hi }. */
  function yAxis(T, lo, hi, box, o) {
    const tk = ticks(Math.min(0, lo), hi, (o && o.n) || 5), y = sc(tk[0], tk[tk.length - 1], box.y1, box.y0);
    const svg = tk.map((v) => ln(T, box.x0, y(v), box.x1, y(v)) + tx(T, box.x0 - 8, y(v), fmt(v, o), { anchor: "end", size: 11 })).join("");
    return { y, svg, lo: tk[0], hi: tk[tk.length - 1] };
  }
  function xAxisV(T, lo, hi, box, o) {
    const tk = ticks(Math.min(0, lo), hi, (o && o.n) || 5), x = sc(tk[0], tk[tk.length - 1], box.x0, box.x1);
    const svg = tk.map((v) => ln(T, x(v), box.y0, x(v), box.y1) + tx(T, x(v), box.y1 + 14, fmt(v, o), { anchor: "middle", size: 11 })).join("");
    return { x, svg, lo: tk[0], hi: tk[tk.length - 1] };
  }
  const labW = (labels, size) => Math.min(170, Math.max(36, ...labels.map((l) => String(l).length * (size || 11.5) * 0.56)) + 12);
  /** One-line legend that always fits the canvas: the type shrinks to 9 px, then names are shortened. */
  const legend = (T, names, x, y) => {
    const lim = W - x - 6, widthAt = (f, cut) => names.reduce((a, n) => a + 22 * (f / 12) + Math.min(String(n).length, cut) * f * 0.58, 0);
    let f = 12, cut = 99; if (widthAt(12, cut) > lim) f = Math.max(9, (12 * lim) / widthAt(12, cut));
    while (cut > 4 && widthAt(f, cut) > lim) cut--;
    let cx = x;
    return names.map((n, i) => { const t = String(n).length > cut ? `${String(n).slice(0, cut - 1)}…` : String(n), r = Math.max(3.5, f * 0.42), s = `<g>${circ(cx + r, y, r, T.cat[i % T.cat.length])}${tx(T, cx + r * 2 + 4, y, t, { fill: T.cat[i % T.cat.length], w: 600, size: r2(f) })}</g>`; cx += 22 * (f / 12) + t.length * f * 0.58; return s; }).join("");
  };
  const STYLE = `<style>.ac-m{transition:opacity .2s ease, filter .2s ease}.ac-m:hover{filter:brightness(1.08) saturate(1.1)}@keyframes acGrow{from{transform:scaleY(0)}}@keyframes acGrowX{from{transform:scaleX(0)}}@keyframes acPop{from{transform:scale(0);opacity:0}}@keyframes acDraw{from{stroke-dashoffset:1}}@keyframes acFade{from{opacity:0}}.ac-gy{transform-box:fill-box;transform-origin:bottom;animation:acGrow .7s cubic-bezier(.2,.8,.2,1) both}.ac-gx{transform-box:fill-box;transform-origin:left;animation:acGrowX .7s cubic-bezier(.2,.8,.2,1) both}.ac-pop{transform-box:fill-box;transform-origin:center;animation:acPop .5s cubic-bezier(.2,.8,.2,1) both}.ac-draw{stroke-dasharray:1;animation:acDraw 1.1s cubic-bezier(.4,0,.2,1) both}.ac-fade{animation:acFade .6s ease both}.ac-gc{transform-box:fill-box;transform-origin:center;animation:acGrowX .7s cubic-bezier(.2,.8,.2,1) both}.ac-lk{transition:fill-opacity .2s ease}.ac-lk:hover{fill-opacity:.72}@media (prefers-reduced-motion:reduce){.ac-gy,.ac-gx,.ac-gc,.ac-pop,.ac-draw,.ac-fade{animation:none}}</style>`;
  /**
   * Chart CSS (entrance keyframes, hover) lives in one document stylesheet. Inline <style> in every chart SVG made each
   * chart a new document-wide stylesheet: dozens of copies forced full-page style recalcs that froze large pages.
   * Inline style is kept only for standalone markup (exports, copied SVG): pass { inlineStyle: true } or run without a DOM.
   */
  let styleIn = false;
  function ensureStyle() {
    if (styleIn || typeof document === "undefined" || !document.head) return styleIn;
    const el = document.createElement("style"); el.id = "aim-chart-style"; el.textContent = STYLE.replace(/^<style>|<\/style>$/g, "");
    document.head.appendChild(el); styleIn = true; return true;
  }
  function frame(body, T, h, label, o) { const fill = o && o.fill, inline = (o && o.inlineStyle) || !ensureStyle(); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h || H}" width="100%"${fill ? ' height="100%" preserveAspectRatio="xMidYMid meet"' : ""} role="img" aria-label="${esc(label || "Chart")}" style="display:block;${fill ? " width:100%; height:100%;" : ""} overflow:visible; font-family:${T.font};">${inline ? STYLE : ""}${body}</svg>`; }
  const cats = (d) => (Array.isArray(d.labels) ? d.labels.map(String) : []);
  const vals = (d) => (Array.isArray(d.values) ? d.values.map(num) : []);
  const series = (d) => (Array.isArray(d.series) ? d.series.map((s, i) => ({ name: String(s.name || `Series ${i + 1}`), values: (s.values || []).map(num) })) : Array.isArray(d.values) ? [{ name: d.name || "Value", values: vals(d) }] : []);
  Object.assign(C, { W, H, onSize, withSize, esc, num, r2, fmt, ticks, sc, rng, hash, hexA, mixHex, theme, seqAt, divAt, tx, ln, rect, circ, path, poly, smooth, stepped, arcPath, yAxis, xAxisV, labW, legend, frame, cats, vals, series, tip, BASE });
  C.coreReady = true;
  const queued = window.__aimChartsQ || []; window.__aimChartsQ = [];
  queued.forEach((f) => f());
})();
