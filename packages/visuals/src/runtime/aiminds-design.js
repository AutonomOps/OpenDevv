/**
 * AIMinds Design — 500 design systems, 1,000 themes (presets), animate.css motion catalogue,
 * Google Fonts loading, cover/specimen renderers, and the hook that lets every visual adopt a design system.
 *
 *   AIM_DESIGN.systems()            → 500 design systems   (25 families × 20 palettes, deterministic)
 *   AIM_DESIGN.presets()            → 1,000 themes         (25 categories × 4 subcategories × 10 niches)
 *   AIM_DESIGN.search(kind, q, f)   → filtered list (kind: "themes" | "systems")
 *   AIM_DESIGN.coverHTML(p, c)      → 16:9 cover for a theme (cqw units, scales to any width)
 *   AIM_DESIGN.specimenHTML(ds)     → design-system specimen card
 *   AIM_DESIGN.applyDeck(slides, s) → slides themed with a selection { preset, ds, anim }
 *   AIM_DESIGN.chartTheme(ds)       → palette + ink for the chart engine
 *   AIM_VISUAL_HOOK                 → prepare(spec) / wrap(spec, body), read by <Visual> in visuals/runtime
 *
 * Colours are built in OKLCH (perceptually even), gamut-mapped to sRGB, and checked for contrast.
 * Nothing here needs the network except fonts (Google Fonts) and animate.css (cdnjs), both loaded on demand.
 */
(function () {
  "use strict";
  const VERSION = "1.0.0";

  /* ── Colour: OKLCH → sRGB with chroma reduction until in gamut ─────────────────────────────────────── */
  function lin(L, C, H) {
    const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  function ok(L, C, H) {
    let c = C, rgb = lin(L, c, H), k = 0;
    while (k++ < 24 && rgb.some((v) => v < -0.0005 || v > 1.0005)) { c *= 0.9; rgb = lin(L, c, H); }
    const g = (x) => { x = Math.min(1, Math.max(0, x)); x = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; return Math.round(x * 255).toString(16).padStart(2, "0"); };
    return ("#" + rgb.map(g).join("")).toUpperCase();
  }
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const alpha = (hex, a) => { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${a})`; };
  const lum = (hex) => { const v = rgbOf(hex).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const onColor = (hex) => (contrast(hex, "#FFFFFF") >= 3.2 ? "#FFFFFF" : "#0F1522");
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ── Fonts (Google Fonts). [axis spec, style class]. Loaded only when a system that uses them is shown. ─ */
  const FONTS = {
    "Instrument Serif": ["", "serif"], "DM Serif Display": ["", "serif"], "Playfair Display": ["wght@500;700;800", "serif"], "Cormorant Garamond": ["wght@500;600;700", "serif"],
    "Bodoni Moda": ["wght@500;700", "serif"], "Libre Caslon Display": ["", "serif"], "Gloock": ["", "serif"], "Young Serif": ["", "serif"], "Newsreader": ["wght@400;500;600", "serif"],
    "Source Serif 4": ["wght@400;600", "serif"], "Literata": ["wght@400;600", "serif"], "EB Garamond": ["wght@400;500;600", "serif"], "Spectral": ["wght@400;600", "serif"],
    "Marcellus": ["", "serif"], "Cinzel": ["wght@500;700", "serif"], "Abril Fatface": ["", "display"], "Bricolage Grotesque": ["wght@400;600;800", "sans"],
    "Space Grotesk": ["wght@400;500;700", "sans"], "Syne": ["wght@500;700;800", "display"], "Unbounded": ["wght@400;600;800", "display"], "Archivo Black": ["", "display"],
    "Anton": ["", "condensed"], "Bebas Neue": ["", "condensed"], "Oswald": ["wght@400;600", "condensed"], "Big Shoulders Display": ["wght@600;800", "condensed"],
    "Barlow Condensed": ["wght@500;700", "condensed"], "Familjen Grotesk": ["wght@400;600;700", "sans"], "Schibsted Grotesk": ["wght@400;600;800", "sans"], "Sora": ["wght@400;600;700", "sans"],
    "Outfit": ["wght@400;600;700", "sans"], "Manrope": ["wght@400;600;800", "sans"], "Plus Jakarta Sans": ["wght@400;600;800", "sans"], "Epilogue": ["wght@400;600;800", "sans"],
    "Red Hat Display": ["wght@400;600;800", "sans"], "Urbanist": ["wght@400;600;800", "sans"], "Lexend": ["wght@400;600", "sans"], "Figtree": ["wght@400;600;800", "sans"],
    "Onest": ["wght@400;600", "sans"], "Hanken Grotesk": ["wght@400;600", "sans"], "Instrument Sans": ["wght@400;600", "sans"], "Albert Sans": ["wght@400;600", "sans"],
    "Work Sans": ["wght@400;600", "sans"], "Karla": ["wght@400;600", "sans"], "DM Sans": ["wght@400;600", "sans"], "IBM Plex Sans": ["wght@400;600", "sans"], "Public Sans": ["wght@400;600", "sans"],
    "Libre Franklin": ["wght@400;600;800", "sans"], "Josefin Sans": ["wght@400;600", "sans"], "Poiret One": ["", "display"], "Righteous": ["", "display"], "Fredoka": ["wght@400;600", "rounded"],
    "Baloo 2": ["wght@500;700", "rounded"], "Nunito": ["wght@400;700;800", "rounded"], "Quicksand": ["wght@500;700", "rounded"], "Shrikhand": ["", "display"],
    "Space Mono": ["wght@400;700", "mono"], "JetBrains Mono": ["wght@400;600", "mono"], "IBM Plex Mono": ["wght@400;600", "mono"], "DM Mono": ["wght@400;500", "mono"], "Geist Mono": ["wght@400;600", "mono"],
    "VT323": ["", "mono"], "Geist": ["wght@400;600", "sans"],
  };
  const FONT_STYLES = ["serif", "sans", "display", "condensed", "rounded", "mono"];
  const stack = (f) => { const c = (FONTS[f] || [, "sans"])[1]; return `'${f}', ${c === "serif" ? "Georgia, serif" : c === "mono" ? "ui-monospace, monospace" : "system-ui, sans-serif"}`; };
  const loaded = new Set();
  function ensureFonts(list) {
    if (typeof document === "undefined") return;
    const need = [...new Set((list || []).filter((f) => FONTS[f] && !loaded.has(f)))];
    if (!need.length) return;
    need.forEach((f) => loaded.add(f));
    // The local stylesheet declares all families. The browser fetches only faces in use.
    if (document.fonts) for (const family of need) document.fonts.load('16px "' + family + '"').catch(() => {});
  }
  let animCss = false;
  function ensureAnimate() {
    if (animCss || typeof document === "undefined") return;
    animCss = true;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "vendor/animate.css"; l.setAttribute("data-aim-animate", "1");
    document.head.appendChild(l);
  }

  /* ── 25 families: the visual grammar of a system (surface, texture, type, radius, card, cover layouts) ─ */
  // [id, name, short, category, sub, mode, texture, radius, card, moods, font pairs "Display|Body", covers]
  const FAM = [
    ["aurora", "Aurora Glass", "Aurora", "Glass & light", "Aurora", "light", "mesh", 26, "glass", ["Calm", "Futuristic", "Premium"], ["Instrument Sans|Instrument Sans", "Sora|Hanken Grotesk", "Manrope|Manrope", "Plus Jakarta Sans|Plus Jakarta Sans"], ["glass", "gradient", "minimal"]],
    ["frost", "Frost Glass", "Frost", "Glass & light", "Frosted night", "dark", "mesh", 24, "glass", ["Futuristic", "Calm", "Premium"], ["Sora|Sora", "Outfit|Outfit", "Red Hat Display|Figtree"], ["glass", "gradient", "mega"]],
    ["prism", "Prism Light", "Prism", "Glass & light", "Spectral", "light", "glow", 22, "soft", ["Playful", "Futuristic", "Bright"], ["Bricolage Grotesque|Figtree", "Urbanist|Urbanist", "Unbounded|Outfit"], ["gradient", "glass", "petal"]],
    ["editorial", "Editorial Paper", "Editorial", "Editorial", "Magazine", "light", "paper", 4, "rule", ["Elegant", "Editorial", "Calm"], ["Playfair Display|Source Serif 4", "Instrument Serif|Instrument Sans", "Newsreader|Newsreader", "Libre Caslon Display|Libre Franklin"], ["editorial", "frame", "repeat"]],
    ["press", "Newsprint", "Press", "Editorial", "Newspaper", "light", "paper", 0, "rule", ["Editorial", "Serious", "Bold"], ["Libre Franklin|Libre Franklin", "Archivo Black|Public Sans", "Familjen Grotesk|Source Serif 4"], ["ledger", "editorial", "poster"]],
    ["folio", "Literary Serif", "Folio", "Editorial", "Book", "light", "paper", 10, "soft", ["Elegant", "Calm", "Classic"], ["Cormorant Garamond|EB Garamond", "EB Garamond|EB Garamond", "Gloock|Literata", "Young Serif|Spectral"], ["frame", "editorial", "minimal"]],
    ["swiss", "Swiss Grid", "Swiss", "Modern minimal", "International", "light", "grid", 0, "flat", ["Minimal", "Corporate", "Bold"], ["Schibsted Grotesk|Schibsted Grotesk", "Familjen Grotesk|Familjen Grotesk", "Hanken Grotesk|Hanken Grotesk"], ["minimal", "split", "mega"]],
    ["mono", "Mono Minimal", "Mono", "Modern minimal", "Monochrome", "mixed", "solid", 12, "line", ["Minimal", "Calm", "Serious"], ["Geist|Geist", "DM Sans|DM Sans", "Albert Sans|Albert Sans"], ["minimal", "mega", "ledger"]],
    ["nordic", "Nordic Calm", "Nordic", "Modern minimal", "Scandinavian", "light", "solid", 18, "soft", ["Calm", "Organic", "Minimal"], ["Manrope|Manrope", "Work Sans|Work Sans", "Karla|Karla"], ["minimal", "frame", "split"]],
    ["ma", "Ma Space", "Ma", "Modern minimal", "Japanese", "light", "paper", 2, "line", ["Calm", "Elegant", "Minimal"], ["Marcellus|Hanken Grotesk", "Cormorant Garamond|Albert Sans"], ["minimal", "frame", "editorial"]],
    ["brutal", "Raw Brutalist", "Brutal", "Bold & graphic", "Brutalist", "light", "grid", 0, "hard", ["Bold", "Raw", "Loud"], ["Archivo Black|Space Mono", "Space Grotesk|Space Mono", "Anton|IBM Plex Mono"], ["ledger", "poster", "mega"]],
    ["neo", "Neo Brutal", "Neo", "Bold & graphic", "Neo-brutalism", "light", "solid", 14, "offset", ["Playful", "Bold", "Loud"], ["Bricolage Grotesque|DM Sans", "Unbounded|Space Grotesk", "Syne|DM Sans"], ["highlight", "pixel", "poster"]],
    ["bauhaus", "Bauhaus", "Bauhaus", "Bold & graphic", "Geometric", "light", "solid", 0, "flat", ["Bold", "Classic", "Playful"], ["Josefin Sans|Josefin Sans", "Red Hat Display|Red Hat Display", "Epilogue|Epilogue"], ["pixel", "split", "deco"]],
    ["pop", "Pop Poster", "Pop", "Bold & graphic", "Pop art", "light", "halftone", 20, "flat", ["Playful", "Loud", "Bold"], ["Shrikhand|Nunito", "Righteous|Nunito", "Unbounded|Figtree"], ["petal", "highlight", "poster"]],
    ["deco", "Art Deco", "Deco", "Retro & vintage", "Deco", "dark", "deco", 0, "line", ["Elegant", "Luxury", "Classic"], ["Poiret One|Josefin Sans", "Cinzel|Marcellus", "Marcellus|Josefin Sans"], ["deco", "repeat", "frame"]],
    ["atomic", "Mid-century", "Atomic", "Retro & vintage", "Mid-century modern", "light", "paper", 999, "soft", ["Retro", "Playful", "Organic"], ["DM Serif Display|Work Sans", "Bricolage Grotesque|Karla", "Young Serif|Work Sans"], ["petal", "split", "repeat"]],
    ["chrome", "Y2K Chrome", "Chrome", "Retro & vintage", "Y2K", "dark", "glow", 26, "glass", ["Futuristic", "Playful", "Loud"], ["Unbounded|Outfit", "Syne|Sora", "Righteous|Outfit"], ["gradient", "glass", "highlight"]],
    ["riso", "Risograph", "Riso", "Retro & vintage", "Print", "light", "halftone", 6, "flat", ["Raw", "Playful", "Retro"], ["Bricolage Grotesque|Space Mono", "Familjen Grotesk|DM Mono", "Archivo Black|Karla"], ["highlight", "pixel", "repeat"]],
    ["neon", "Neon Noir", "Neon", "Dark & moody", "Cyber", "dark", "glow", 16, "glow", ["Futuristic", "Loud", "Moody"], ["Space Grotesk|Space Grotesk", "Unbounded|Sora", "Syne|Space Grotesk"], ["mega", "highlight", "gradient"]],
    ["noir", "Luxury Noir", "Noir", "Dark & moody", "Luxury", "dark", "solid", 2, "line", ["Luxury", "Elegant", "Moody"], ["Bodoni Moda|Hanken Grotesk", "Playfair Display|Albert Sans", "Cormorant Garamond|Manrope"], ["repeat", "frame", "deco"]],
    ["term", "Terminal", "Terminal", "Dark & moody", "Developer", "dark", "grid", 6, "line", ["Technical", "Minimal", "Moody"], ["JetBrains Mono|JetBrains Mono", "Space Mono|IBM Plex Sans", "VT323|IBM Plex Mono"], ["mega", "ledger", "minimal"]],
    ["terra", "Earthy Organic", "Terra", "Organic & soft", "Natural", "light", "paper", 22, "soft", ["Organic", "Calm", "Warm"], ["Young Serif|Karla", "DM Serif Display|Work Sans", "Gloock|Figtree"], ["frame", "petal", "editorial"]],
    ["pastel", "Pastel Soft", "Pastel", "Organic & soft", "Soft", "light", "mesh", 30, "soft", ["Playful", "Calm", "Friendly"], ["Fredoka|Nunito", "Quicksand|Nunito", "Baloo 2|Figtree"], ["petal", "glass", "minimal"]],
    ["clay", "Clay", "Clay", "Organic & soft", "Claymorphism", "light", "glow", 32, "clay", ["Friendly", "Playful", "Warm"], ["Baloo 2|Nunito", "Fredoka|Figtree", "Lexend|Lexend"], ["petal", "glass", "split"]],
    ["corp", "Corporate Clean", "Corporate", "Corporate & data", "Enterprise", "light", "solid", 12, "soft", ["Corporate", "Trustworthy", "Minimal"], ["Plus Jakarta Sans|Plus Jakarta Sans", "IBM Plex Sans|IBM Plex Sans", "Public Sans|Public Sans", "Figtree|Figtree"], ["split", "minimal", "mega"]],
  ];
  const DS_CATEGORIES = [...new Set(FAM.map((f) => f[3]))];
  // 40 palettes: [name, hue A, hue B, hue C, chroma scale]
  const PAL = [
    ["Lagoon", 215, 190, 160, 1], ["Ember", 35, 15, 60, 1], ["Orchid", 320, 290, 350, 1], ["Moss", 135, 100, 75, 0.85], ["Saffron", 75, 45, 20, 1], ["Glacier", 225, 200, 255, 0.75],
    ["Cobalt", 262, 230, 200, 1.05], ["Coral", 25, 355, 55, 1], ["Plum", 330, 300, 20, 0.9], ["Jade", 165, 140, 200, 0.95], ["Amber", 65, 40, 95, 1], ["Rosewood", 10, 340, 40, 0.8],
    ["Indigo", 275, 250, 300, 1], ["Sage", 145, 120, 95, 0.6], ["Tangerine", 45, 25, 75, 1.05], ["Slate", 250, 230, 210, 0.3], ["Lilac", 300, 280, 330, 0.75], ["Teal", 190, 170, 220, 0.95],
    ["Crimson", 18, 0, 350, 1.05], ["Ochre", 80, 55, 30, 0.85], ["Azure", 240, 215, 265, 1], ["Fern", 128, 150, 100, 0.9], ["Peony", 345, 320, 15, 0.9], ["Graphite", 260, 240, 280, 0.12],
    ["Citrus", 100, 70, 130, 1], ["Mulberry", 335, 310, 285, 0.95], ["Seafoam", 175, 150, 200, 0.7], ["Copper", 50, 30, 70, 0.85], ["Iris", 285, 255, 315, 1], ["Maple", 30, 50, 10, 0.95],
    ["Lapis", 255, 275, 225, 1.05], ["Mint", 155, 175, 125, 0.75], ["Garnet", 5, 340, 30, 0.95], ["Dune", 70, 50, 90, 0.35], ["Aqua", 200, 180, 230, 0.95], ["Violet", 295, 270, 320, 1.05],
    ["Pine", 160, 135, 185, 0.8], ["Blush", 355, 330, 20, 0.6], ["Marigold", 85, 60, 110, 1.05], ["Storm", 235, 255, 210, 0.22],
  ];
  const COLOR_TAGS = [["red", "#E5484D"], ["orange", "#F76B15"], ["yellow", "#F5C518"], ["green", "#30A46C"], ["teal", "#12A594"], ["blue", "#3E63DD"], ["purple", "#8E4EC6"], ["pink", "#D6409F"], ["neutral", "#8B8D98"], ["black", "#18181B"], ["white", "#F4F4F5"]];
  const colorTagOf = (h, cs) => (cs < 0.4 ? "neutral" : h < 22 || h >= 348 ? "red" : h < 58 ? "orange" : h < 98 ? "yellow" : h < 165 ? "green" : h < 200 ? "teal" : h < 262 ? "blue" : h < 305 ? "purple" : "pink");

  function buildSystem(f, fi, p, pi) {
    const [id, name, short, cat, sub, fmode, texture, radius0, card0, moods, pairs0, covers] = f;
    // Each of a family's 20 variants differs beyond colour: card treatment, corner radius, type pairing and mesh placement.
    const CARD_ALT = { glass: ["glass", "glass", "soft", "glass", "glow"], soft: ["soft", "flat", "soft", "line", "clay"], flat: ["flat", "soft", "flat", "line"], rule: ["rule", "line", "rule", "flat"], line: ["line", "rule", "line", "soft"], hard: ["hard", "offset", "hard", "hard"], offset: ["offset", "hard", "offset"], glow: ["glow", "glass", "glow", "line"], clay: ["clay", "soft", "clay"] };
    const card = (CARD_ALT[card0] || [card0])[pi % (CARD_ALT[card0] || [card0]).length];
    const radius = Math.round(radius0 * [1, 0.7, 1.3, 0.85, 1.15][pi % 5]);
    const pool = pairs0.concat(FAM.filter((g) => g[0] !== f[0] && (FONTS[g[10][0].split("|")[0]] || [, ""])[1] === (FONTS[pairs0[0].split("|")[0]] || [, "x"])[1]).map((g) => g[10][(fi + pi) % g[10].length]));
    const pairs = pi < pairs0.length * 2 ? pairs0 : pool;
    const MESH = [["0% 0%", "100% 10%", "70% 110%"], ["100% 100%", "0% 20%", "40% -10%"], ["50% -10%", "0% 100%", "100% 60%"], ["10% 90%", "90% 0%", "60% 50%"]][pi % 4];
    const [pname, hA, hB, hC, cs] = p;
    const mode = fmode === "mixed" ? (pi % 2 ? "dark" : "light") : fmode === "light" && (id === "aurora" || id === "corp" || id === "swiss") && pi % 5 === 4 ? "dark" : fmode;
    const dark = mode === "dark";
    const k = cs;
    const warm = texture === "paper";
    const bgBase = dark ? ok(0.17, 0.025 * k + 0.008, hA) : warm ? ok(0.965, 0.014 + 0.01 * k, hC + (hC < 120 ? 0 : 40)) : ok(0.975, 0.012 * k + 0.004, hA);
    const surface = dark ? ok(0.235, 0.025 * k + 0.008, hA) : warm ? ok(0.988, 0.008, hC) : "#FFFFFF";
    const surface2 = dark ? ok(0.29, 0.03 * k + 0.008, hA) : ok(0.945, 0.016 * k + 0.004, hA);
    const ink = dark ? ok(0.97, 0.008, hA) : ok(0.2, 0.03 * Math.min(1, k + 0.2), hA);
    const mute = dark ? ok(0.76, 0.025, hA) : ok(0.48, 0.03, hA);
    const accL = dark ? 0.78 : id === "noir" || id === "deco" ? 0.78 : 0.62, accC = (id === "pastel" ? 0.1 : id === "neon" || id === "chrome" ? 0.22 : id === "mono" || id === "ma" ? 0.08 : 0.17) * Math.max(0.35, k);
    let a1 = ok(accL, accC, hA), a2 = ok(accL + (dark ? -0.02 : 0.04), accC * 0.95, hB), a3 = ok(accL + (dark ? 0.04 : 0.1), accC * 0.85, hC);
    if (id === "deco" || id === "noir") { a1 = ok(0.8, 0.11, 80); a2 = ok(0.72, 0.09 * k + 0.02, hA); a3 = ok(0.88, 0.06, 85); }
    if (id === "term") { a1 = ok(0.82, 0.19, 145 + (pi % 4) * 30); a2 = ok(0.78, 0.15, hA); a3 = ok(0.86, 0.12, hB); }
    if (id === "bauhaus") { a1 = ok(0.58, 0.2, 28); a2 = ok(0.5, 0.17, 262); a3 = ok(0.86, 0.17, 95); }
    if (id === "brutal" || id === "press") { a2 = ink; }
    const line = alpha(ink, dark ? 0.14 : 0.1);
    const cat8 = [a1, a2, a3, ok(accL, accC * 0.9, hA + 180), ok(accL + 0.05, accC * 0.85, hB + 120), ok(accL - 0.05, accC, hC + 60), ok(accL + 0.08, accC * 0.8, hA + 90), ok(accL - 0.08, accC * 0.9, hB + 210)];
    const seq = [0.93, 0.82, 0.7, 0.57, 0.43].map((L) => ok(dark ? L * 0.92 + 0.05 : L, accC * (0.45 + (1 - L)), hA));
    const div = [ok(0.5, accC, hB), ok(0.76, accC * 0.55, hB), dark ? ok(0.4, 0.01, hA) : ok(0.93, 0.01, hA), ok(0.76, accC * 0.55, hA), ok(0.5, accC, hA)];
    const mesh = `radial-gradient(70% 90% at ${MESH[0]}, ${alpha(a2, dark ? 0.55 : 0.5)}, transparent 62%), radial-gradient(60% 80% at ${MESH[1]}, ${alpha(a1, dark ? 0.5 : 0.45)}, transparent 60%), radial-gradient(80% 70% at ${MESH[2]}, ${alpha(a3, dark ? 0.45 : 0.5)}, transparent 62%), ${bgBase}`;
    const bg2 = texture === "mesh" ? mesh
      : texture === "glow" ? `radial-gradient(90% 70% at 50% 115%, ${alpha(a1, dark ? 0.55 : 0.32)}, transparent 62%), radial-gradient(50% 50% at 100% 0%, ${alpha(a2, 0.25)}, transparent 70%), ${bgBase}`
      : texture === "grid" ? `linear-gradient(${alpha(ink, dark ? 0.07 : 0.06)} 1px, transparent 1px) 0 0 / ${[40, 32, 48, 56][pi % 4]}px ${[40, 32, 48, 56][pi % 4]}px, linear-gradient(90deg, ${alpha(ink, dark ? 0.07 : 0.06)} 1px, transparent 1px) 0 0 / ${[40, 32, 48, 56][pi % 4]}px ${[40, 32, 48, 56][pi % 4]}px, ${bgBase}`
      : texture === "halftone" ? `radial-gradient(${alpha(a1, 0.22)} ${[1.4, 1.1, 1.8][pi % 3]}px, transparent ${[1.6, 1.3, 2][pi % 3]}px) 0 0 / ${[14, 11, 18][pi % 3]}px ${[14, 11, 18][pi % 3]}px, ${bgBase}`
      : texture === "deco" ? `repeating-linear-gradient(90deg, ${alpha(a1, 0.06)} 0 1px, transparent 1px 64px), ${bgBase}`
      : texture === "paper" ? `radial-gradient(120% 80% at 100% 0%, ${alpha(a1, 0.08)}, transparent 60%), ${bgBase}` : bgBase;
    const cardCol = card === "glass" ? (dark ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.58)") : card === "rule" || card === "line" ? "transparent" : card === "glow" ? alpha(a1, 0.08) : surface;
    const cardCss = { glass: `background:${cardCol}; box-shadow:inset 0 0 0 1px ${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.75)"}, 0 30px 60px -36px ${alpha(dark ? "#000000" : a1, 0.5)}; backdrop-filter:blur(14px);`, rule: `border-top:2px solid ${ink};`, soft: `background:${surface}; box-shadow:0 1px 2px ${alpha(ink, 0.06)}, 0 22px 44px -30px ${alpha(ink, 0.35)};`, flat: `background:${surface2};`, line: `box-shadow:inset 0 0 0 1px ${line};`, hard: `background:${surface}; box-shadow:inset 0 0 0 2px ${ink};`, offset: `background:${surface}; box-shadow:inset 0 0 0 2px ${ink}, 6px 6px 0 ${ink};`, glow: `background:${cardCol}; box-shadow:inset 0 0 0 1px ${alpha(a1, 0.45)}, 0 0 40px -8px ${alpha(a1, 0.45)};`, clay: `background:${surface}; box-shadow:inset -6px -8px 14px ${alpha(ink, 0.07)}, inset 6px 8px 14px rgba(255,255,255,.75), 0 22px 36px -18px ${alpha(a1, 0.45)};` }[card];
    const [display, body] = pairs[pi % pairs.length].split("|");
    const fclass = (FONTS[display] || [, "sans"])[1];
    const upper = ["brutal", "press", "deco", "neon", "term"].includes(id) || (id === "neo" && pi % 2 === 0);
    const sid = `${id}-${slug(pname)}`;
    return {
      id: sid, name: `${pname} ${short}`, family: id, familyName: name, category: cat, sub, mode, palette: pname, colorTag: dark && cs < 0.4 ? "black" : !dark && cs < 0.2 ? "white" : colorTagOf(hA, cs), hues: [hA, hB, hC],
      moods, texture, radius: Math.min(radius, 40), card, upper, keepDots: id === "term",
      c: { bg: bgBase, bg2, surface, surface2, ink, mute, line, accent: a1, accent2: a2, accent3: a3, onAccent: onColor(a1), card: cardCol, cardCss },
      chart: { cat: cat8, seq, div },
      font: { display, body, mono: id === "term" ? display : "Geist Mono", style: fclass, track: fclass === "condensed" || upper ? "0.01em" : fclass === "serif" ? "-0.01em" : "-0.03em" },
      covers, icon: { weight: id === "neo" || id === "brutal" || id === "pop" ? "bold" : id === "noir" || id === "deco" || id === "ma" || id === "folio" ? "thin" : id === "pastel" || id === "clay" ? "duotone" : id === "term" ? "regular" : "light" },
      motion: { enter: moods.includes("Playful") ? "bounceIn" : moods.includes("Loud") ? "backInUp" : moods.includes("Futuristic") ? "zoomIn" : moods.includes("Elegant") || moods.includes("Luxury") ? "fadeIn" : "fadeInUp", emph: moods.includes("Playful") ? "rubberBand" : "pulse" },
      tags: [name, short, cat, sub, pname, mode, card, ...moods, display, body, fclass].join(" ").toLowerCase(),
    };
  }
  /**
   * Premium Glass: the design system AIMinds is built on (design-system/: Inter and Instrument Serif, the sky-50 ground
   * with a blue, violet and rose mesh, frosted cards, the Glass Agent voices). It is "native": outputs keep the visuals
   * runtime's own glass theme rather than a generated ds-* theme, so slides, pages and widgets look exactly like the app.
   */
  function premiumGlass() {
    const C = { bg: "#F4F7FB", surface: "#FFFFFF", surface2: "#EBF1F8", ink: "#0F1522", mute: "#5D6778", line: "rgba(15,21,34,.08)", accent: "#2F6FEB", accent2: "#8E6CF6", accent3: "#F2557F", onAccent: "#FFFFFF", card: "rgba(255,255,255,.58)" };
    C.bg2 = `radial-gradient(70% 90% at 0% 0%, rgba(142,108,246,.30), transparent 62%), radial-gradient(60% 80% at 100% 10%, rgba(63,126,246,.32), transparent 60%), radial-gradient(80% 70% at 70% 110%, rgba(242,85,127,.22), transparent 62%), ${C.bg}`;
    C.cardCss = `background:${C.card}; box-shadow:inset 0 0 0 1px rgba(255,255,255,.75), 0 30px 60px -36px rgba(47,111,235,.5); backdrop-filter:blur(14px);`;
    return { id: "premium-glass", name: "Premium Glass", family: "premium", familyName: "Premium Glass", category: "Glass & light", sub: "AIMinds signature", mode: "light", palette: "Signature", colorTag: "blue", hues: [262, 290, 10],
      moods: ["Premium", "Calm", "Futuristic"], texture: "mesh", radius: 22, card: "glass", upper: false, keepDots: true, native: true, featured: true, c: C,
      chart: { cat: ["#3F7EF6", "#8E6CF6", "#F2557F", "#22B573", "#EE4FD6", "#3D8DF0", "#F2A93B", "#0E9AAE"], seq: ["#DCE8FD", "#B3CDFB", "#7DB2FF", "#3F7EF6", "#2459C9"], div: ["#F2557F", "#FFB3C7", "#EEF2F8", "#A9BEFF", "#3F7EF6"] },
      font: { display: "Instrument Serif", body: "Inter", mono: "Geist Mono", style: "serif", track: "-0.01em" }, covers: ["glass", "gradient", "minimal"], icon: { weight: "light" }, motion: { enter: "fadeInUp", emph: "pulse" },
      tags: "premium glass aiminds signature default featured glass & light light blue violet rose instrument serif inter calm premium futuristic" };
  }
  let SYS = null, SYS_BY = null;
  function systems() {
    if (SYS) return SYS;
    SYS = [premiumGlass()]; SYS_BY = { "premium-glass": SYS[0] };
    FAM.forEach((f, fi) => { for (let j = 0; j < 20; j++) { const pi = (fi * 7 + j * 3) % PAL.length; const d = buildSystem(f, fi, PAL[pi], j); if (SYS_BY[d.id]) continue; SYS.push(d); SYS_BY[d.id] = d; } });
    // Guarantee exactly 20 per family even if a palette repeated (fill with the next free palettes).
    FAM.forEach((f, fi) => { let have = SYS.filter((d) => d.family === f[0]).length, pi = 0; while (have < 20 && pi < PAL.length) { const d = buildSystem(f, fi, PAL[pi], have); if (!SYS_BY[d.id]) { SYS.push(d); SYS_BY[d.id] = d; have++; } pi++; } });
    return SYS;
  }
  const system = (id) => { systems(); return SYS_BY[id] || null; };

  /* ── 1,000 themes: 25 categories × 4 subcategories × 10 niches, each on a design system + cover layout ─ */
  // [category, icon, families it suits, [subcategories], [niches], [title templates per sub ({n} = niche)]]
  const CATS = [
    ["Pitch & fundraising", "rocket", ["aurora", "frost", "neo", "swiss", "neon", "corp"], ["Seed pitch", "Series A", "Demo day", "Investor update"], ["fintech", "climate", "health", "AI", "marketplace", "consumer", "SaaS", "robotics", "edtech", "biotech"], ["The {n} company people already want", "Scaling {n} to every market", "{n}, rebuilt from first principles", "Quarter in review: {n}"]],
    ["Sales", "handshake", ["corp", "swiss", "aurora", "nordic", "neo"], ["Proposal", "Quarterly business review", "Case study", "Renewal"], ["logistics", "retail", "banking", "insurance", "telecom", "manufacturing", "healthcare", "media", "travel", "public sector"], ["A proposal for {n} teams", "{n}: the quarter in numbers", "How a {n} leader cut costs 30%", "Year two with {n}"]],
    ["Marketing", "megaphone", ["pop", "neo", "prism", "chrome", "riso", "atomic"], ["Campaign", "Product launch", "Brand story", "Social report"], ["beauty", "beverage", "sneakers", "streaming", "fitness", "coffee", "gaming", "skincare", "fashion", "pets"], ["Growth doesn't wait: {n}", "Meet the new {n}", "The story behind our {n}", "{n} on social, this month"]],
    ["Strategy & consulting", "lightbulb", ["swiss", "corp", "editorial", "mono", "press"], ["Strategy", "Market analysis", "Board meeting", "OKRs"], ["retail", "energy", "mobility", "media", "banking", "pharma", "telecom", "agriculture", "luxury", "logistics"], ["Where {n} goes next", "The {n} market, mapped", "Board update: {n}", "Our {n} objectives"]],
    ["Product", "box", ["swiss", "mono", "aurora", "term", "nordic"], ["Roadmap", "Product review", "Release notes", "Research readout"], ["mobile app", "API", "payments", "search", "onboarding", "analytics", "AI assistant", "checkout", "messaging", "maps"], ["The {n} roadmap", "{n} review", "What's new in {n}", "What users told us about {n}"]],
    ["Brand & design", "palette", ["editorial", "ma", "noir", "bauhaus", "swiss", "folio"], ["Brand guidelines", "Moodboard", "Portfolio", "Design system"], ["studio", "fashion label", "hotel", "café", "architecture firm", "skincare", "wine", "bookshop", "gallery", "festival"], ["Brand guidelines: {n}", "Moodboard for a {n}", "Selected work: {n}", "The {n} design system"]],
    ["Education", "school", ["pastel", "clay", "nordic", "atomic", "corp"], ["Lecture", "Course module", "Workshop", "Study guide"], ["biology", "history", "economics", "physics", "literature", "statistics", "chemistry", "art history", "coding", "languages"], ["Introduction to {n}", "Module 3: {n} in practice", "A hands-on {n} workshop", "{n}: the study guide"]],
    ["Science & research", "flask-conical", ["swiss", "mono", "folio", "term", "aurora"], ["Paper talk", "Lab update", "Thesis defense", "Research poster"], ["genomics", "climate science", "neuroscience", "materials", "astronomy", "epidemiology", "ecology", "quantum", "psychology", "oceanography"], ["New findings in {n}", "{n} lab: monthly update", "A thesis on {n}", "{n} at a glance"]],
    ["Finance", "landmark", ["corp", "swiss", "noir", "mono", "press"], ["Earnings", "Budget", "Investment memo", "Financial plan"], ["Q3 results", "household", "venture fund", "real estate", "retirement", "treasury", "startup", "nonprofit", "city", "family office"], ["{n}: results and outlook", "The {n} budget", "Investment memo: {n}", "A plan for {n}"]],
    ["Health & wellness", "stethoscope", ["nordic", "pastel", "terra", "aurora", "clay"], ["Clinic", "Wellness program", "Public health", "Fitness plan"], ["pediatrics", "sleep", "nutrition", "mental health", "cardiology", "yoga", "physio", "dental", "longevity", "women's health"], ["Care at our {n} clinic", "A {n} wellness program", "{n}: what the data shows", "Twelve weeks of {n}"]],
    ["Real estate & architecture", "compass", ["mono", "ma", "noir", "swiss", "folio"], ["Listing", "Development", "Architecture portfolio", "Interior design"], ["loft", "villa", "townhouse", "office tower", "mixed-use", "cabin", "museum", "school", "hotel", "co-working"], ["The {n} on Harbor Street", "A new {n} for the waterfront", "Selected {n} projects", "Inside the {n}"]],
    ["Food & hospitality", "chef-hat", ["terra", "atomic", "editorial", "riso", "folio"], ["Restaurant menu", "Food tour", "Recipe book", "Hotel"], ["trattoria", "ramen bar", "bakery", "vineyard", "tapas", "bistro", "street food", "tea house", "seafood", "farm table"], ["Tonight at the {n}", "A {n} tour, street by street", "Recipes from the {n}", "Stay at the {n}"]],
    ["Travel & places", "plane", ["editorial", "terra", "aurora", "atomic", "folio"], ["Itinerary", "City guide", "Travel journal", "Destination pitch"], ["Lisbon", "Kyoto", "Bologna", "Oaxaca", "Cape Town", "Reykjavik", "Marrakesh", "Tasmania", "Patagonia", "Amalfi"], ["Three days in {n}", "{n}, a city guide", "Notes from {n}", "Why {n}, why now"]],
    ["Events", "music", ["pop", "deco", "chrome", "pastel", "neon"], ["Conference", "Wedding", "Party", "Festival"], ["design", "AI", "music", "film", "food", "startup", "garden", "winter", "summer", "rooftop"], ["The {n} conference 2027", "A {n} wedding", "Let's celebrate: {n} party", "{n} festival lineup"]],
    ["Fashion & beauty", "feather", ["noir", "editorial", "deco", "pop", "ma"], ["Lookbook", "Collection launch", "Beauty brand", "Retail"], ["autumn", "resort", "denim", "knitwear", "fragrance", "skincare", "jewelry", "eyewear", "streetwear", "bridal"], ["The {n} lookbook", "Introducing the {n} collection", "{n}: two steps, every night", "{n} in store"]],
    ["Tech & engineering", "cpu", ["term", "neon", "frost", "swiss", "mono"], ["Architecture review", "Incident review", "Tech talk", "API launch"], ["platform", "payments", "data pipeline", "search", "mobile", "infra", "security", "ML", "edge", "observability"], ["{n} architecture review", "What broke in {n}, and why", "Lessons from building {n}", "The {n} API is live"]],
    ["Climate & energy", "leaf", ["terra", "nordic", "aurora", "swiss", "corp"], ["Sustainability report", "Energy", "ESG", "Impact"], ["solar", "wind", "grid", "transport", "buildings", "forests", "water", "food systems", "carbon removal", "batteries"], ["Our {n} progress", "The {n} transition", "{n}: ESG at a glance", "Impact of {n} in 2026"]],
    ["Nonprofit & community", "heart", ["terra", "pastel", "atomic", "nordic", "riso"], ["Impact report", "Fundraising", "Volunteers", "Community"], ["literacy", "housing", "animal rescue", "youth sport", "food bank", "arts", "refugees", "clean water", "seniors", "parks"], ["A year of {n}", "Help us grow {n}", "Join the {n} crew", "Our {n} community"]],
    ["People & HR", "user-round", ["nordic", "clay", "pastel", "corp", "aurora"], ["Onboarding", "Culture deck", "All-hands", "Hiring"], ["engineering", "design", "sales", "support", "remote", "operations", "marketing", "finance", "research", "leadership"], ["Welcome to {n}", "How {n} works here", "{n} all-hands", "We're hiring in {n}"]],
    ["Media & entertainment", "film", ["noir", "neon", "chrome", "pop", "deco"], ["Film pitch", "Music release", "Podcast", "Game pitch"], ["thriller", "documentary", "indie pop", "jazz", "true crime", "comedy", "sci-fi", "animation", "horror", "sports"], ["A {n} film", "The new {n} record", "The {n} podcast", "A {n} game"]],
    ["Sports", "dumbbell", ["neo", "neon", "brutal", "pop", "corp"], ["Team season", "Athlete profile", "Sports analytics", "Challenge"], ["football", "basketball", "cycling", "tennis", "running", "climbing", "swimming", "rugby", "golf", "esports"], ["{n}: the season ahead", "Profile: a {n} star", "{n} by the numbers", "The 30-day {n} challenge"]],
    ["Personal", "camera", ["ma", "editorial", "pastel", "folio", "atomic"], ["Portfolio", "About me", "Story", "Family album"], ["photography", "illustration", "writing", "design", "travel", "cooking", "music", "film", "craft", "architecture"], ["{n} portfolio", "Hello, I make {n}", "A story about {n}", "Our {n} year"]],
    ["Government & policy", "scale", ["press", "swiss", "corp", "mono", "editorial"], ["Policy brief", "Public report", "Civic plan", "Town hall"], ["transit", "housing", "health", "schools", "budget", "parks", "safety", "digital", "water", "jobs"], ["Policy brief: {n}", "The public {n} report", "A civic plan for {n}", "Town hall on {n}"]],
    ["Startups & SaaS", "chart-column", ["aurora", "frost", "neo", "prism", "swiss"], ["Product tour", "Customer onboarding", "Metrics review", "Launch"], ["CRM", "analytics", "HR", "devtools", "design tool", "security", "billing", "support desk", "scheduling", "notes"], ["A tour of our {n}", "Getting started with {n}", "{n} metrics review", "Launching the new {n}"]],
    ["Arts & culture", "brush", ["deco", "noir", "editorial", "ma", "riso"], ["Exhibition", "Gallery", "Theatre", "Literature"], ["modernism", "photography", "sculpture", "opera", "dance", "poetry", "ceramics", "textiles", "street art", "cinema"], ["{n}: an exhibition", "The {n} gallery", "Tonight: {n}", "Reading {n}"]],
  ];
  const NAMES = ["Pulse", "Tectonik", "Rosette", "Highware", "Lacquer", "Palais", "Sunburst", "Optiq", "Meridian", "Ember", "Quill", "Atlas", "Velvet", "Halcyon", "Nimbus", "Kestrel", "Marlow", "Solace", "Vantage", "Cinder", "Lumen", "Arbor", "Fable", "Mosaic", "Juniper", "Onyx", "Saffron", "Tidal", "Verve", "Zephyr", "Cobalt", "Dahlia", "Echo", "Fjord", "Gilded", "Harbor", "Indigo", "Jubilee", "Kinetic", "Linen", "Monarch", "Nova", "Orbit", "Paragon", "Quarry", "Ritual", "Sable", "Tempo", "Umber", "Vesper", "Willow", "Xenon", "Yarrow", "Zenith", "Aster", "Basalt", "Cadence", "Drift", "Elixir", "Flint", "Grove", "Hush", "Ivory", "Jasper", "Kiln", "Lattice", "Mirage", "Noble", "Opal", "Prism", "Quartz", "Riviera", "Sierra", "Thistle", "Utopia", "Vellum", "Wren", "Yonder", "Zest", "Alloy", "Bloom", "Coral", "Dune", "Ether", "Frame", "Glint", "Haven", "Inlet", "Jolt", "Keystone", "Lagoon", "Mantra", "Nectar", "Oasis", "Pinnacle", "Quest", "Ripple", "Signal", "Terrace", "Uplift", "Voyage"];
  const MODS = ["", "Studio", "Noir", "Bloom", "Edit", "Grid", "Loop", "Field", "Press", "Lab"];
  const ANIM_BY_MOOD = { Playful: ["bounceIn", "jackInTheBox", "backInUp"], Loud: ["backInUp", "zoomInUp", "lightSpeedInLeft"], Futuristic: ["zoomIn", "fadeInUp", "lightSpeedInRight"], Elegant: ["fadeIn", "fadeInUp", "flipInX"], Luxury: ["fadeIn", "zoomIn", "fadeInDown"], Calm: ["fadeIn", "fadeInUp", "slideInUp"], Raw: ["slideInLeft", "backInLeft", "fadeInLeftBig"] };
  let PRE = null, PRE_BY = null;
  function presets() {
    if (PRE) return PRE;
    systems(); PRE = []; PRE_BY = {};
    const used = new Set();
    let n = 0;
    CATS.forEach(([cat, icon, fams, subs, niches, titles], ci) => {
      subs.forEach((sub, si) => niches.forEach((niche, ni) => {
        const hsh = hash(`${cat}|${sub}|${niche}`);
        const fam = fams[(si + ni + (hsh % 3)) % fams.length];
        const famSys = SYS.filter((d) => d.family === fam);
        const ds = famSys[(hsh >>> 3) % famSys.length];
        const layout = ds.covers[(ni + si) % ds.covers.length];
        let nm = "", k = 0;
        do { nm = `${NAMES[(n + k * 37) % NAMES.length]}${MODS[Math.floor((n + k * 11) / NAMES.length) % MODS.length] ? " " + MODS[Math.floor((n + k * 11) / NAMES.length) % MODS.length] : ""}`; k++; } while (used.has(nm) && k < 50);
        used.add(nm);
        const mood = ds.moods[0], anim = (ANIM_BY_MOOD[mood] || ["fadeInUp"])[hsh % 3];
        const title = titles[si].replace("{n}", niche.replace(/^./, (c) => c.toUpperCase())).replace(/^(.)/, (c) => c.toUpperCase());
        const p = { id: `t-${slug(cat).slice(0, 10)}-${si}${ni}-${slug(nm)}`, name: nm, cat, icon, sub, niche, ds: ds.id, layout, anim, mode: ds.mode, colorTag: ds.colorTag, moods: ds.moods, fontStyle: ds.font.style,
          sample: { eyebrow: `${sub} · ${niche}`, title, subtitle: `${cat} template · ${ds.name}`, brand: nm.split(" ")[0].toUpperCase() } };
        p.tags = [nm, cat, sub, niche, layout, ds.name, ds.familyName, ds.mode, ds.colorTag, ...ds.moods, ds.font.display].join(" ").toLowerCase();
        PRE.push(p); PRE_BY[p.id] = p; n++;
      }));
    });
    const pg = { id: "premium-glass", name: "Premium Glass", cat: CATS[0][0], icon: "sparkle", sub: CATS[0][3][0], niche: "AIMinds", ds: "premium-glass", layout: "glass", anim: "fadeInUp", mode: "light", colorTag: "blue", moods: ["Premium", "Calm", "Futuristic"], fontStyle: "serif", featured: true,
      sample: { eyebrow: "AIMinds · Signature", title: "All Of AI, Beautifully In One Place", subtitle: "Premium Glass · the AIMinds design system", brand: "AIMINDS" } };
    pg.tags = "premium glass aiminds signature default featured glass instrument serif inter calm premium futuristic";
    PRE.unshift(pg); PRE_BY[pg.id] = pg;
    return PRE;
  }
  const preset = (id) => { presets(); return PRE_BY[id] || null; };

  /* ── Search & filters ───────────────────────────────────────────────────────────────────────────────── */
  function search(kind, q, f) {
    const list = kind === "systems" ? systems() : presets(), words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean), o = f || {};
    return list.filter((x) => {
      const d = kind === "systems" ? x : system(x.ds);
      if (o.cat && (kind === "systems" ? x.category : x.cat) !== o.cat) return false;
      if (o.sub && x.sub !== o.sub) return false;
      if (o.family && d.family !== o.family) return false;
      if (o.mode && d.mode !== o.mode) return false;
      if (o.color && d.colorTag !== o.color) return false;
      if (o.mood && !d.moods.includes(o.mood)) return false;
      if (o.font && d.font.style !== o.font) return false;
      if (o.layout && x.layout !== o.layout) return false;
      return words.every((w) => x.tags.includes(w));
    });
  }
  const MOODS = [...new Set(FAM.flatMap((f) => f[9]))];
  const LAYOUTS = ["mega", "split", "gradient", "editorial", "frame", "poster", "highlight", "petal", "deco", "pixel", "glass", "minimal", "repeat", "ledger"];

  /* ── Covers: 14 layouts, all CSS (no images), sized in cqw so a thumbnail and a slide are the same art ─ */
  function coverHTML(p, content, opts) {
    const pre = typeof p === "string" ? preset(p) : p, d = system((pre && pre.ds) || (opts && opts.ds)) || systems()[0];
    const ct = { ...(pre ? pre.sample : {}), ...(content || {}) }, layout = (opts && opts.layout) || (pre && pre.layout) || d.covers[0];
    const C = d.c, fd = stack(d.font.display), fb = stack(d.font.body), fm = stack(d.font.mono), R = Math.min(d.radius, 30) / 12.8;
    const up = (s) => (d.upper || ["poster", "split", "pixel", "ledger", "deco", "repeat"].includes(layout) ? String(s).toUpperCase() : s);
    const T = esc(up(ct.title || "Untitled")), E = esc(ct.eyebrow || ""), S = esc(ct.subtitle || ""), B = esc(ct.brand || "AIMINDS");
    const dw = (FONTS[d.font.display] || [""])[0] ? 700 : 400;
    const ph = (label, pos, rad) => `<div style="position:absolute; ${pos}; border-radius:${rad == null ? R : rad}cqw; background:repeating-linear-gradient(135deg, ${alpha(C.ink, 0.07)} 0 1.1cqw, transparent 1.1cqw 2.2cqw), ${C.surface2}; display:flex; align-items:flex-end; padding:1cqw; overflow:hidden;"><span style="font:500 1.05cqw/1 ${fm}; letter-spacing:.08em; text-transform:uppercase; color:${C.mute};">${esc(label)}</span></div>`;
    const brand = (pos, col) => `<div style="position:absolute; ${pos}; display:flex; align-items:center; gap:.7cqw; font:700 1.3cqw/1 ${fb}; letter-spacing:.12em; color:${col || C.ink};"><span style="width:1.2cqw; height:1.2cqw; border-radius:50%; box-shadow:inset 0 0 0 .22cqw ${col || C.ink};"></span>${B}</div>`;
    const eyebrow = (pos, col) => E ? `<div style="position:absolute; ${pos}; font:600 1.25cqw/1.2 ${fb}; letter-spacing:.14em; text-transform:uppercase; color:${col || C.mute};">${E}</div>` : "";
    const num = String(ct.title || "").match(/[$€£]?\d[\d,.]*[%kKmMbB+]?/g) || [], niche = String(ct.eyebrow || "").split("·").pop().trim();
    const big = num.find((x) => x.replace(/\D/g, "").length >= 2) || (niche && niche.length <= 12 ? niche : "") || String(ct.title || "Now").split(/\s+/).sort((a, b) => b.length - a.length)[0];
    let bg = d.c.bg2, ink = C.ink, inner = "";
    const A1 = C.accent, A2 = C.accent2, A3 = C.accent3, on1 = C.onAccent;
    switch (layout) {
      case "mega":
        inner = `${eyebrow("left:6cqw; top:6cqw")}<div style="position:absolute; left:5.5cqw; top:11cqw; font:${dw} 20cqw/.86 ${fd}; letter-spacing:-0.045em; color:${A1}; white-space:nowrap;">${esc(up(big))}</div><div style="position:absolute; left:6cqw; bottom:7cqw; max-width:56cqw; font:600 2.6cqw/1.22 ${fb}; color:${ink};">${T}<div style="margin-top:.8cqw; font:500 1.6cqw/1.35 ${fb}; color:${C.mute}; text-decoration:underline; text-underline-offset:.35cqw;">${S}</div></div>${brand("right:5cqw; top:5.6cqw")}`;
        break;
      case "split": {
        const stages = (ct.points || ["Plan", "Launch", "Optimize", "Scale", "Repeat"]).slice(0, 5);
        inner = `<div style="position:absolute; inset:0 66% 0 0; background:${A1}; color:${on1}; padding:5.5cqw 4cqw; display:flex; flex-direction:column; gap:2cqw;"><div style="font:${dw} 4.4cqw/1.02 ${fd}; letter-spacing:${d.font.track};">${T}</div><div style="margin-top:auto; font:600 1.3cqw/1.3 ${fb}; letter-spacing:.12em; text-transform:uppercase; opacity:.9;">${E}</div></div><div style="position:absolute; left:38cqw; right:4cqw; top:16cqw; height:20cqw;">${stages.map((s, i) => `<div style="position:absolute; left:${i * 11.2}cqw; top:${10 - (5 + i * 2.2)}cqw; width:13cqw; height:${10 + i * 4.4}cqw; background:linear-gradient(90deg, ${alpha(A1, 0.35 + i * 0.12)}, ${A1}); clip-path:polygon(0 44%, 100% 0, 100% 100%, 0 56%); border-radius:0 ${R}cqw ${R}cqw 0;"></div><div style="position:absolute; left:${i * 11.2 + 2}cqw; top:24cqw; width:10cqw; font:600 1.35cqw/1.2 ${fb}; color:${ink};">${esc(s)}<div style="margin-top:.6cqw; height:.5cqw; width:7cqw; border-radius:1cqw; background:${alpha(ink, 0.14)};"></div></div>`).join("")}</div>`;
        bg = C.surface;
        break;
      }
      case "gradient":
        bg = `radial-gradient(90% 120% at 0% 100%, ${A2}, transparent 62%), radial-gradient(70% 90% at 100% 0%, ${A3}, transparent 60%), linear-gradient(125deg, ${A1}, ${A2})`; ink = onColor(A1);
        inner = `${eyebrow("left:6cqw; top:6cqw", alpha(ink === "#FFFFFF" ? "#FFFFFF" : "#0F1522", 0.8))}${brand("right:5cqw; top:5.4cqw", ink)}<div style="position:absolute; left:6cqw; bottom:7cqw; max-width:70cqw; font:${dw} 6.4cqw/1.02 ${fd}; letter-spacing:${d.font.track}; color:${ink};">${T}</div>`;
        break;
      case "editorial":
        inner = `<div style="position:absolute; left:5cqw; right:5cqw; top:4cqw; display:flex; justify-content:space-between; font:600 1.05cqw/1 ${fb}; letter-spacing:.16em; text-transform:uppercase; color:${C.mute};"><span>${E}</span><span>${B}</span></div><div style="position:absolute; left:5cqw; top:9cqw; width:38cqw; font:${dw} 4.8cqw/1 ${fd}; letter-spacing:-0.01em; text-transform:uppercase; color:${ink};">${T}</div>${[0, 1, 2].map((i) => `${ph(["Portrait", "Detail", "Landscape"][i], `left:${46 + i * 17}cqw; top:${9 + (i % 2) * 7}cqw; width:15cqw; height:${16 - (i % 2) * 4}cqw`)}<div style="position:absolute; left:${46 + i * 17}cqw; top:${27 + (i % 2) * 3}cqw; width:15cqw; font:italic 400 1.3cqw/1.3 ${fd}; color:${ink};">${["A hand reaches.", "A face turns.", "Someone laughs."][i]}<div style="margin-top:.8cqw; height:.4cqw; width:12cqw; background:${alpha(ink, 0.12)};"></div><div style="margin-top:.5cqw; height:.4cqw; width:9cqw; background:${alpha(ink, 0.12)};"></div></div>`).join("")}<div style="position:absolute; left:44.5cqw; top:9cqw; bottom:6cqw; width:1px; background:${alpha(ink, 0.18)};"></div>`;
        break;
      case "frame":
        inner = `${ph("Hero photograph", "left:4cqw; top:4cqw; bottom:4cqw; width:50cqw")}${ph("Detail", "left:43cqw; top:30cqw; width:15cqw; height:20cqw")}<div style="position:absolute; left:62cqw; right:5cqw; top:8cqw; font:${dw} 4.4cqw/1.05 ${fd}; text-transform:uppercase; letter-spacing:.01em; color:${ink};">${T}</div><div style="position:absolute; left:62cqw; right:5cqw; bottom:7cqw; font:500 1.25cqw/1.45 ${fb}; color:${C.mute};">${S}<div style="margin-top:.6cqw; letter-spacing:.14em; text-transform:uppercase; font-size:1.05cqw;">${E}</div></div>`;
        break;
      case "poster":
        bg = d.mode === "dark" ? C.bg : "#121214"; ink = "#F5F5F2";
        inner = `<div style="position:absolute; left:6cqw; top:6cqw; display:flex; gap:.8cqw;"><span style="width:3.2cqw; height:5cqw; background:${A1}; border-radius:2cqw 2cqw 2cqw 0; transform:skewX(-12deg);"></span><span style="width:3.2cqw; height:5cqw; background:${A1}; border-radius:2cqw 2cqw 2cqw 0; transform:skewX(-12deg);"></span></div><div style="position:absolute; left:6cqw; top:15cqw; max-width:58cqw; font:${dw} 7.4cqw/.94 ${fd}; letter-spacing:.005em; text-transform:uppercase; color:${ink};">${T}</div><div style="position:absolute; left:6cqw; bottom:5cqw; font:500 1.3cqw/1.3 ${fb}; color:${alpha("#F5F5F2", 0.75)};">${S}</div>${[0, 1, 2].map((i) => `<div style="position:absolute; right:7cqw; top:${9 + i * 11}cqw; width:20cqw; height:10cqw; border-radius:20cqw 20cqw 0 0; background:${A1}; opacity:${1 - i * 0.12};"></div>`).join("")}`;
        break;
      case "highlight": {
        bg = `radial-gradient(${alpha("#FFFFFF", 0.09)} 1.2px, transparent 1.4px) 0 0 / 12px 12px, ${d.mode === "dark" ? C.bg : ok(0.24, 0.09, d.hues[0])}`; ink = "#FFFFFF";
        const words = String(up(ct.title || "Something loud")).split(/\s+/);
        inner = `<div style="position:absolute; left:6cqw; top:17cqw; right:20cqw; font:${dw} 5.6cqw/1.24 ${fd}; letter-spacing:-0.01em;">${words.map((w, i) => `<span style="display:inline-block; margin:0 .5cqw .6cqw 0; padding:.1cqw .9cqw; background:${i % 4 === 2 ? "#0F1522" : A1}; color:${i % 4 === 2 ? "#FFFFFF" : onColor(A1)}; transform:rotate(${i % 2 ? -1 : 0.8}deg);">${esc(w)}</span>`).join("")}</div><div style="position:absolute; right:6cqw; bottom:6cqw; font:800 2.4cqw/1 ${fb}; color:#FFFFFF;">${esc((ct.brand || "aiminds").toLowerCase())}</div>${eyebrow("left:6cqw; top:7cqw", alpha("#FFFFFF", 0.7))}`;
        break;
      }
      case "petal":
        bg = d.mode === "dark" ? C.bg : ok(0.965, 0.03, 70);
        inner = `<div style="position:absolute; left:6cqw; top:12cqw; max-width:46cqw; font:${dw} 6.6cqw/.98 ${fd}; letter-spacing:-0.02em; color:${A1};">${T}</div><div style="position:absolute; left:6cqw; top:38cqw; max-width:38cqw; font:600 1.45cqw/1.4 ${fb}; color:${ink};">${S}</div>${[0, 1, 2].map((i) => `<div style="position:absolute; left:${50 + i * 2.2}cqw; top:${10 + i * 3.2}cqw; width:4cqw; height:.7cqw; border-radius:1cqw; background:${A3}; transform:rotate(${-30 + i * 30}deg);"></div>`).join("")}<div style="position:absolute; left:76cqw; top:27cqw; width:0; height:0;">${[0, 1, 2, 3, 4, 5].map((i) => `<div style="position:absolute; left:-5cqw; top:-22cqw; width:10cqw; height:22cqw; border-radius:50% 50% 46% 46%; transform-origin:50% 100%; transform:rotate(${i * 60}deg); background:${i % 2 ? A2 : A1};"></div>`).join("")}<div style="position:absolute; left:-3cqw; top:-3cqw; width:6cqw; height:6cqw; border-radius:50%; background:${bg};"></div></div>`;
        break;
      case "deco": {
        bg = d.mode === "dark" ? C.bg : "#14120E"; ink = "#F4EFE6";
        const gold = A1, cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        const letters = String(ct.brand || T).replace(/\s+/g, "").slice(0, 6).toUpperCase().match(/.{1,2}/g) || ["PA", "LA", "IS"];
        inner = `<div style="position:absolute; left:4cqw; top:4cqw; width:44cqw; height:48cqw; display:grid; grid-template-columns:repeat(3, 1fr); grid-template-rows:repeat(3, 1fr);">${cells.map((i) => { const kind = i % 4; return `<div style="position:relative; box-shadow:inset 0 0 0 .15cqw ${gold}; overflow:hidden;">${kind === 0 ? `<div style="position:absolute; inset:18%; border-radius:50%; box-shadow:inset 0 0 0 .15cqw ${gold};"></div>` : kind === 1 ? `<div style="position:absolute; inset:0; background:repeating-linear-gradient(0deg, ${gold} 0 .15cqw, transparent .15cqw 1.4cqw);"></div>` : kind === 2 ? `<div style="position:absolute; left:-50%; bottom:-50%; width:100%; height:100%; border-radius:50%; box-shadow:inset 0 0 0 .15cqw ${gold};"></div><div style="position:absolute; left:-20%; bottom:-20%; width:60%; height:60%; border-radius:50%; box-shadow:inset 0 0 0 .15cqw ${gold};"></div>` : `<div style="position:absolute; inset:12%; background:${alpha(gold, 0.18)};"></div>`}</div>`; }).join("")}</div><div style="position:absolute; left:60cqw; top:8cqw; font:400 9cqw/.92 ${fd}; letter-spacing:.06em; color:${ink};">${letters.slice(0, 3).map(esc).join("<br>")}</div><div style="position:absolute; left:60cqw; bottom:5cqw; right:5cqw; font:500 1.2cqw/1.4 ${fb}; letter-spacing:.12em; text-transform:uppercase; color:${alpha(ink, 0.7)};">${E || S}</div>`;
        break;
      }
      case "pixel": {
        bg = d.mode === "dark" ? C.bg : ok(0.42, 0.12, d.hues[2] || 145); ink = "#FFFFFF";
        const px = [[78, 4], [82, 4], [86, 4], [82, 8], [86, 8], [90, 0], [94, 4], [4, 50], [8, 50], [12, 46], [16, 50], [20, 46], [24, 50], [88, 50], [92, 46]];
        inner = `<div style="position:absolute; left:6cqw; top:9cqw; max-width:40cqw; font:${dw} 4.8cqw/1 ${fd}; letter-spacing:.005em; text-transform:uppercase; color:${ink};">${T}</div>${px.map(([x, y]) => `<div style="position:absolute; left:${x}cqw; top:${y}cqw; width:4cqw; height:4cqw; background:${A2};"></div>`).join("")}<div style="position:absolute; left:56cqw; top:12cqw; width:30cqw; height:30cqw;"><div style="position:absolute; left:50%; top:0; bottom:0; width:.25cqw; background:${alpha("#FFFFFF", 0.8)};"></div><div style="position:absolute; top:50%; left:0; right:0; height:.25cqw; background:${alpha("#FFFFFF", 0.8)};"></div>${[[25, 25], [75, 22], [24, 72], [74, 76]].map(([x, y]) => `<div style="position:absolute; left:${x}%; top:${y}%; width:2cqw; height:2cqw; margin:-1cqw; border-radius:50%; background:${A2};"></div>`).join("")}</div>`;
        break;
      }
      case "glass":
        inner = `${eyebrow("left:6cqw; top:5.4cqw")}<div style="position:absolute; left:6cqw; top:10cqw; max-width:70cqw; font:${dw} 5.4cqw/1.04 ${fd}; letter-spacing:${d.font.track}; color:${ink};">${T}</div>${[0, 1, 2].map((i) => `<div style="position:absolute; left:${6 + i * 30}cqw; top:24cqw; width:27cqw; height:26cqw; border-radius:${Math.max(R, 1.6)}cqw; background:${d.mode === "dark" ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.5)"}; box-shadow:inset 0 0 0 .12cqw ${d.mode === "dark" ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.85)"}, 0 2cqw 4cqw -2cqw ${alpha(A1, 0.4)}; backdrop-filter:blur(10px); padding:2cqw;"><div style="width:7cqw; height:7cqw; background:linear-gradient(135deg, ${[A2, A1, A3][i]}, ${[A1, A3, A2][i]}); ${i === 0 ? "border-radius:1.6cqw;" : i === 1 ? "transform:rotate(45deg) scale(.8); border-radius:1cqw;" : "clip-path:polygon(50% 0, 100% 100%, 0 100%);"} opacity:.92;"></div><div style="margin-top:3.2cqw; font:600 1.7cqw/1.1 ${fd}; color:${ink};">${esc(["Clarity", "Depth", "Light"][i])}</div><div style="margin-top:.8cqw; height:.45cqw; width:16cqw; border-radius:1cqw; background:${alpha(ink, 0.16)};"></div><div style="margin-top:.5cqw; height:.45cqw; width:11cqw; border-radius:1cqw; background:${alpha(ink, 0.16)};"></div></div>`).join("")}`;
        break;
      case "minimal": {
        bg = C.surface === "#FFFFFF" || d.mode === "dark" ? (d.mode === "dark" ? C.bg : "#FFFFFF") : C.surface;
        const steps = (ct.points || ["Capture", "Process", "Recall"]).slice(0, 3);
        inner = `${eyebrow("left:6cqw; top:6cqw")}<div style="position:absolute; left:6cqw; top:9.5cqw; max-width:60cqw; font:${dw} 3.6cqw/1.1 ${fd}; letter-spacing:${d.font.track}; color:${ink};">${T}</div><div style="position:absolute; left:8cqw; right:8cqw; top:33cqw; height:.14cqw; background:${alpha(ink, 0.35)};"></div>${steps.map((s, i) => `<div style="position:absolute; left:${18 + i * 32}cqw; top:32.2cqw; width:1.7cqw; height:1.7cqw; margin-left:-.85cqw; border-radius:50%; background:${i === 1 ? A1 : ink};"></div><div style="position:absolute; left:${18 + i * 32 - 10}cqw; width:20cqw; top:36cqw; text-align:center; font:600 1.8cqw/1.1 ${fb}; color:${ink};">${esc(s)}<div style="margin-top:.6cqw; font:500 1.05cqw/1 ${fm}; letter-spacing:.1em; color:${C.mute};">STEP 0${i + 1}</div></div>`).join("")}<div style="position:absolute; left:6cqw; bottom:4cqw; font:500 1.05cqw/1 ${fm}; letter-spacing:.12em; color:${C.mute};">${B}</div>`;
        break;
      }
      case "repeat": {
        const w = esc(String(up(String(ct.brand || ct.title || "Studio").split(/\s+/)[0])));
        bg = d.mode === "dark" ? C.bg : ok(0.36, 0.13, d.hues[0]); ink = "#FFF7F0";
        inner = `<div style="position:absolute; left:18cqw; top:3cqw; font:${dw} 11.5cqw/.9 ${fd}; letter-spacing:.01em; white-space:nowrap;">${[0, 1, 2, 3].map((i) => `<div style="color:${i % 2 ? "transparent" : ink}; -webkit-text-stroke:${i % 2 ? `.14cqw ${ink}` : "0"};">${w}</div>`).join("")}</div>${ph("Plate", "left:-6cqw; top:14cqw; width:28cqw; height:28cqw", 30)}<div style="position:absolute; right:5cqw; bottom:4cqw; font:500 1.15cqw/1 ${fb}; letter-spacing:.14em; text-transform:uppercase; color:${alpha(ink, 0.8)};">${E}</div>`;
        break;
      }
      case "ledger":
        bg = d.mode === "dark" ? C.bg : ok(0.965, 0.006, 90);
        inner = `<div style="position:absolute; left:0; right:0; top:0; height:4.2cqw; background:${ink};"></div><div style="position:absolute; left:4cqw; top:4.2cqw; width:20cqw; height:2cqw; background:${ink}; clip-path:polygon(0 0, 100% 0, 92% 100%, 0 100%);"></div><div style="position:absolute; left:5cqw; top:1.4cqw; font:600 1.1cqw/1 ${fm}; letter-spacing:.12em; color:${bg.startsWith("#") ? bg : "#FFFFFF"};">${E || "PROJECT LEDGER"}</div><div style="position:absolute; left:5cqw; top:16cqw; max-width:62cqw; font:${dw} 6.6cqw/.95 ${fd}; letter-spacing:-0.01em; text-transform:uppercase; color:${ink};">${T}</div>${ph("Archive photo", "right:5cqw; top:14cqw; width:20cqw; height:24cqw", 0.4)}<div style="position:absolute; left:5cqw; bottom:4cqw; font:500 1.1cqw/1 ${fm}; letter-spacing:.12em; color:${C.mute};">CASE NO. 01 · 2026 · ${B}</div>`;
        break;
      default:
        inner = `<div style="position:absolute; left:6cqw; top:12cqw; font:${dw} 5cqw/1 ${fd}; color:${ink};">${T}</div>`;
    }
    return `<div data-cover="${esc(layout)}" style="position:relative; width:100%; aspect-ratio:16 / 9; container-type:inline-size; overflow:hidden; background:${bg}; color:${ink}; font-family:${fb};">${inner}</div>`;
  }

  /** Specimen card for a design system: palette, type, a sample card with accent copy, button and motif. */
  /**
   * Design-system thumbnail, 580 × 326 design units scaled with container units: a vivid, blurred mesh from the system's
   * accents (plus its texture), frosted panels with a bright rim (palette strip; "Aa" in the display face with the
   * alphabet; a sample card with an accent phrase, two ruled bullet groups, a primary and a ghost button) and a CSS-only
   * mark: a ringed planet, fanned tiles or a halo, by family.
   */
  function specimenHTML(id) {
    const d = typeof id === "string" ? system(id) : id;
    if (!d) return "";
    const C = d.c, dark = d.mode === "dark", fd = stack(d.font.display), fb = stack(d.font.body), u = (n) => `calc(var(--u) * ${n})`;
    const R = Math.max(2.5, Math.min(12, d.radius / 2.2)), hh = hash(d.family || d.id), mv = hash(d.id) % 4, art = d.native ? 0 : hh % 3;
    const dw = (FONTS[d.font.display] || [""])[0] ? 600 : 400, up = d.upper ? "text-transform:uppercase;" : "";
    const P = [["10% 12%", "100% 55%", "55% 112%", "42% -6%"], ["0% 92%", "94% 4%", "42% 46%", "78% 104%"], ["52% -12%", "0% 72%", "100% 100%", "18% 18%"], ["92% 92%", "8% 0%", "66% 28%", "0% 52%"]][mv];
    const mesh = `radial-gradient(34% 44% at ${P[3]}, ${dark ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.6)"}, transparent 70%), radial-gradient(64% 84% at ${P[0]}, ${alpha(C.accent2, dark ? 0.75 : 0.95)}, transparent 66%), radial-gradient(60% 80% at ${P[1]}, ${alpha(C.accent, dark ? 0.8 : 0.98)}, transparent 64%), radial-gradient(76% 66% at ${P[2]}, ${alpha(C.accent3, dark ? 0.62 : 0.88)}, transparent 66%), ${dark ? C.bg : mix(C.bg, C.accent, 0.1)}`;
    const tex = d.texture === "grid" ? `linear-gradient(${alpha(C.ink, 0.08)} 1px, transparent 1px) 0 0 / ${u(26)} ${u(26)}, linear-gradient(90deg, ${alpha(C.ink, 0.08)} 1px, transparent 1px) 0 0 / ${u(26)} ${u(26)}, `
      : d.texture === "halftone" ? `radial-gradient(${alpha(C.ink, 0.16)} 1px, transparent 1.5px) 0 0 / ${u(9)} ${u(9)}, ` : d.texture === "deco" ? `repeating-linear-gradient(90deg, ${alpha(C.ink, 0.07)} 0 1px, transparent 1px ${u(38)}), ` : d.texture === "paper" ? `repeating-linear-gradient(0deg, ${alpha(C.ink, 0.025)} 0 1px, transparent 1px ${u(5)}), ` : "";
    const hard = d.card === "hard" || d.card === "offset";
    const glass = dark ? "linear-gradient(160deg, rgba(255,255,255,.12), rgba(255,255,255,.04))" : "linear-gradient(160deg, rgba(255,255,255,.62), rgba(255,255,255,.34))";
    const rim = dark ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.85)";
    const panel = (x, y, w, h) => `position:absolute; left:${u(x)}; top:${u(y)}; width:${u(w)}; height:${u(h)}; border-radius:${u(R)}; background:${glass}; box-shadow:${hard ? `inset 0 0 0 ${u(2)} ${C.ink}${d.card === "offset" ? `, ${u(5)} ${u(5)} 0 ${C.ink}` : ""}` : `inset 0 0 0 ${u(1.2)} ${rim}, inset 0 ${u(1)} ${u(14)} ${dark ? "rgba(255,255,255,.04)" : "rgba(255,255,255,.5)"}, 0 ${u(12)} ${u(30)} ${u(-16)} ${alpha(dark ? "#000000" : C.ink, dark ? 0.55 : 0.22)}`};`;
    const line = (x, y, w, c) => `<span style="position:absolute; left:${u(x)}; top:${u(y)}; width:${u(w)}; height:${u(6)}; border-radius:${u(4)}; background:${c};"></span>`;
    const grey = alpha(C.ink, dark ? 0.2 : 0.13), sw = [mix(C.accent2, "#000000", 0.38), C.accent2, mix(C.accent2, "#FFFFFF", 0.55), mix(C.accent, "#FFFFFF", 0.62), C.accent];
    const lift = mix(C.accent, "#FFFFFF", 0.28), deep = mix(C.accent, "#000000", 0.18);
    const arts = [
      // Ringed planet with a moon: back half of the ring, sphere, front half.
      `<span style="position:absolute; left:${u(4)}; top:${u(52)}; width:${u(150)}; height:${u(46)}; border-radius:50%; box-shadow:inset 0 0 0 ${u(5)} ${alpha(C.accent3, 0.85)}; transform:rotate(-16deg); clip-path:inset(0 0 52% 0);"></span><span style="position:absolute; left:${u(33)}; top:${u(22)}; width:${u(92)}; height:${u(92)}; border-radius:50%; background:radial-gradient(circle at 30% 26%, rgba(255,255,255,.95) 0 5%, rgba(255,255,255,0) 32%), radial-gradient(circle at 36% 34%, ${lift}, ${C.accent} 50%, ${mix(C.accent2, "#000000", 0.25)} 100%); box-shadow:inset ${u(-9)} ${u(-11)} ${u(20)} rgba(0,0,0,.22), 0 ${u(16)} ${u(30)} ${u(-10)} ${alpha(C.accent, 0.65)};"></span><span style="position:absolute; left:${u(4)}; top:${u(52)}; width:${u(150)}; height:${u(46)}; border-radius:50%; box-shadow:inset 0 0 0 ${u(5)} ${alpha(C.accent3, 0.95)}, 0 ${u(4)} ${u(10)} ${u(-4)} ${alpha(C.accent3, 0.5)}; transform:rotate(-16deg); clip-path:inset(52% 0 0 0);"></span><span style="position:absolute; left:${u(128)}; top:${u(6)}; width:${u(18)}; height:${u(18)}; border-radius:50%; background:radial-gradient(circle at 35% 30%, #FFFFFF, ${C.accent2} 70%); box-shadow:0 ${u(4)} ${u(10)} ${alpha(C.accent2, 0.6)};"></span>`,
      // Fanned glass tiles.
      [[-16, C.accent2, 12, 30], [0, C.accent, 40, 20], [16, C.accent3, 68, 30]].map(([r, c, x, y]) => `<span style="position:absolute; left:${u(x)}; top:${u(y)}; width:${u(76)}; height:${u(86)}; border-radius:${u(Math.max(6, R * 1.4))}; transform:rotate(${r}deg); background:linear-gradient(150deg, ${mix(c, "#FFFFFF", 0.45)}, ${c} 70%); box-shadow:inset 0 0 0 ${u(1.4)} rgba(255,255,255,.7), inset 0 ${u(14)} ${u(18)} rgba(255,255,255,.28), 0 ${u(14)} ${u(26)} ${u(-10)} ${alpha(c, 0.7)}; opacity:.94;"></span>`).join(""),
      // Halo: three rings and a glowing core.
      [[130, 8, C.accent2, 0.5], [92, 27, C.accent, 0.7], [54, 46, C.accent3, 0.9]].map(([w, o, c, a]) => `<span style="position:absolute; left:${u(12 + o)}; top:${u(o)}; width:${u(w)}; height:${u(w)}; border-radius:50%; box-shadow:inset 0 0 0 ${u(5)} ${alpha(c, a)}, 0 0 ${u(18)} ${alpha(c, 0.35)};"></span>`).join("") + `<span style="position:absolute; left:${u(65)}; top:${u(53)}; width:${u(24)}; height:${u(24)}; border-radius:50%; background:radial-gradient(circle at 35% 30%, #FFFFFF, ${C.accent} 70%); box-shadow:0 0 ${u(22)} ${alpha(C.accent, 0.8)};"></span>`,
    ];
    const abc = ["AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPp", "QqRrSsTtUuVvWwXxYyZz", "0123456789"];
    return `<div data-specimen="${esc(d.id)}" style="position:relative; width:100%; aspect-ratio:580 / 326; container-type:inline-size; overflow:hidden; background:${tex}${mesh}; color:${C.ink}; font-family:${fb};"><div style="position:absolute; inset:0; --u:calc(100cqw / 580);">
<div style="${panel(19, 44, 201, 80)}"><span style="position:absolute; left:${u(14)}; top:${u(15)}; right:${u(14)}; bottom:${u(15)}; display:flex; border-radius:${u(Math.max(3, R * 0.7))}; overflow:hidden; box-shadow:0 ${u(4)} ${u(12)} ${u(-6)} ${alpha(C.accent2, 0.6)};">${sw.map((c) => `<i style="flex:1; background:${c};"></i>`).join("")}</span></div>
<div style="${panel(19, 130, 201, 170)}"><span style="position:absolute; left:${u(20)}; top:${u(14)}; font:${dw} ${u(64)}/1 ${fd}; letter-spacing:${d.font.track}; background:linear-gradient(180deg, ${lift}, ${deep}); -webkit-background-clip:text; background-clip:text; color:transparent;">Aa</span><span style="position:absolute; left:${u(21)}; top:${u(88)}; right:${u(12)}; font:500 ${u(16)}/1.15 ${fb}; color:${C.ink}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(d.font.display)}</span><span style="position:absolute; left:${u(21)}; top:${u(114)}; right:${u(12)}; display:flex; flex-direction:column; gap:${u(2)}; font:500 ${u(5.8)}/1.35 ${fb}; color:${C.mute}; letter-spacing:.02em; white-space:nowrap; overflow:hidden;">${abc.map((t) => `<span>${t}</span>`).join("")}</span></div>
<div style="${panel(230, 42, 332, 258)} overflow:hidden;"><span style="position:absolute; left:${u(20)}; top:${u(22)}; width:${u(236)}; font:${dw} ${u(16.5)}/1.24 ${fd}; letter-spacing:${d.font.track}; color:${C.ink}; ${up}">This is where your ideas<br>find <span style="color:${C.accent};">their own look!</span></span>
${[96, 142].map((y, i) => `<span style="position:absolute; left:${u(22)}; top:${u(y)}; width:${u(2.6)}; height:${u(30)}; border-radius:${u(2)}; background:${C.accent};"></span>${line(34, y + 5, 108 - i * 12, grey)}${line(34, y + 18, 84 - i * 10, grey)}`).join("")}
<span style="position:absolute; left:${u(20)}; top:${u(198)}; width:${u(140)}; height:${u(40)}; border-radius:${u(Math.max(3, R * 0.8))}; background:linear-gradient(180deg, ${lift}, ${C.accent} 60%, ${deep}); box-shadow:inset 0 ${u(1)} 0 rgba(255,255,255,.45), 0 ${u(10)} ${u(20)} ${u(-10)} ${alpha(C.accent, 0.8)};">${line(18, 12, 96, alpha(C.onAccent || "#FFFFFF", 0.9))}${line(18, 23, 64, alpha(C.onAccent || "#FFFFFF", 0.55))}</span>
<span style="position:absolute; left:${u(178)}; top:${u(198)}; width:${u(134)}; height:${u(40)}; border-radius:${u(Math.max(3, R * 0.8))}; background:${dark ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.55)"}; box-shadow:inset 0 0 0 ${u(1.2)} ${rim};">${line(18, 12, 92, grey)}${line(18, 23, 60, alpha(C.ink, dark ? 0.12 : 0.08))}</span>
<span aria-hidden="true" style="position:absolute; left:${u(168)}; top:${u(62)}; width:${u(152)}; height:${u(128)};">${arts[art]}</span></div>
<span aria-hidden="true" style="position:absolute; inset:0; box-shadow:inset 0 0 0 ${u(1.6)} ${dark ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.7)"}, inset 0 0 ${u(40)} ${dark ? "rgba(0,0,0,.25)" : "rgba(255,255,255,.35)"}; pointer-events:none;"></span>
</div></div>`;
  }

  /* ── Motion: the full animate.css catalogue, grouped as on animate.style ───────────────────────────── */
  const ANIM_GROUPS = [
    ["Attention seekers", "attention", "bounce flash pulse rubberBand shakeX shakeY headShake swing tada wobble jello heartBeat"],
    ["Back entrances", "in", "backInDown backInLeft backInRight backInUp"], ["Back exits", "out", "backOutDown backOutLeft backOutRight backOutUp"],
    ["Bouncing entrances", "in", "bounceIn bounceInDown bounceInLeft bounceInRight bounceInUp"], ["Bouncing exits", "out", "bounceOut bounceOutDown bounceOutLeft bounceOutRight bounceOutUp"],
    ["Fading entrances", "in", "fadeIn fadeInDown fadeInDownBig fadeInLeft fadeInLeftBig fadeInRight fadeInRightBig fadeInUp fadeInUpBig fadeInTopLeft fadeInTopRight fadeInBottomLeft fadeInBottomRight"],
    ["Fading exits", "out", "fadeOut fadeOutDown fadeOutDownBig fadeOutLeft fadeOutLeftBig fadeOutRight fadeOutRightBig fadeOutUp fadeOutUpBig fadeOutTopLeft fadeOutTopRight fadeOutBottomRight fadeOutBottomLeft"],
    ["Flippers", "in", "flip flipInX flipInY flipOutX flipOutY"], ["Lightspeed", "in", "lightSpeedInRight lightSpeedInLeft lightSpeedOutRight lightSpeedOutLeft"],
    ["Rotating entrances", "in", "rotateIn rotateInDownLeft rotateInDownRight rotateInUpLeft rotateInUpRight"], ["Rotating exits", "out", "rotateOut rotateOutDownLeft rotateOutDownRight rotateOutUpLeft rotateOutUpRight"],
    ["Specials", "attention", "hinge jackInTheBox rollIn rollOut"], ["Zooming entrances", "in", "zoomIn zoomInDown zoomInLeft zoomInRight zoomInUp"],
    ["Zooming exits", "out", "zoomOut zoomOutDown zoomOutLeft zoomOutRight zoomOutUp"], ["Sliding entrances", "in", "slideInDown slideInLeft slideInRight slideInUp"], ["Sliding exits", "out", "slideOutDown slideOutLeft slideOutRight slideOutUp"],
  ].map(([group, kind, list]) => ({ group, kind, items: list.split(" ").map((name) => ({ name, label: name.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), kind: /Out/.test(name) ? "out" : kind === "attention" ? "attention" : "in" })) }));
  const ANIMATIONS = ANIM_GROUPS.flatMap((g) => g.items.map((x) => ({ ...x, group: g.group })));
  /** Inline equivalent of an animate.css class (timing, origin, duration ratio), for previews in templates. */
  function animStyle(name, dur) {
    const D = dur || 1, ratio = { heartBeat: 1.3, hinge: 2, bounceIn: 0.75, bounceOut: 0.75, flipOutX: 0.75, flipOutY: 0.75 }[name] || 1;
    const origin = { bounce: "center bottom", swing: "top center", rotateIn: "center", rotateOut: "center", rotateInDownLeft: "left bottom", rotateInUpLeft: "left bottom", rotateOutDownLeft: "left bottom", rotateOutUpLeft: "left bottom", rotateInDownRight: "right bottom", rotateInUpRight: "right bottom", rotateOutDownRight: "right bottom", rotateOutUpRight: "right bottom", hinge: "top left" }[name] || "center";
    const ease = { headShake: "ease-in-out", heartBeat: "ease-in-out", lightSpeedInRight: "ease-out", lightSpeedInLeft: "ease-out", lightSpeedOutRight: "ease-in", lightSpeedOutLeft: "ease-in" }[name] || "ease";
    return { animation: name ? `${name} ${(D * ratio).toFixed(2)}s ${ease} both` : "none", transformOrigin: origin, backfaceVisibility: /^flip/.test(name || "") ? "visible" : "hidden" };
  }

  /* ── Registration into the visuals runtime: a system becomes a theme + 8 voices + a palette order ───── */
  const CLASSIC = ["glass", "ocean", "paper", "ink", "candy"];
  function mix(hex, to, t) { const a = rgbOf(hex), b = rgbOf(to); return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase(); }
  function register(id) {
    const V = typeof window !== "undefined" ? window.AIMVisuals : null;
    if (!id || CLASSIC.includes(id)) return id || null;
    const d = system(id);
    if (!V || !d) return null;
    const key = `ds-${d.id}`;
    if (!V.THEMES[key]) {
      V.THEMES[key] = { bg: d.c.bg2, ink: d.c.ink, mute: d.c.mute, card: d.c.card === "transparent" ? alpha(d.c.surface, d.mode === "dark" ? 0.6 : 0.85) : d.c.card, line: d.c.line, dark: d.mode === "dark", head: stack(d.font.display) };
      d.chart.cat.forEach((c, i) => { V.VOICES[`${key}.${i}`] = { c, s: mix(c, "#FFFFFF", 0.55), e: mix(c, "#FFFFFF", 0.35), d: mix(c, "#000000", 0.3) }; });
      if (V.PALETTES) V.PALETTES[key] = d.chart.cat.map((_, i) => `${key}.${i}`);
    }
    ensureFonts([d.font.display, d.font.body, d.font.mono]);
    return key;
  }
  const VOICE_ORDER = ["violet", "rose", "azure", "sky", "lime", "magenta", "ocean", "amber"];
  const mapVoice = (key, v) => (v && String(v).startsWith(key) ? v : `${key}.${Math.max(0, VOICE_ORDER.indexOf(v)) % 8}`);
  function prepare(spec) {
    if (!spec || typeof spec !== "object" || !spec.ds) return spec;
    if (CLASSIC.includes(spec.ds)) return { ...spec, theme: spec.ds };
    const key = register(spec.ds);
    if (!key) return spec;
    const out = { ...spec, theme: key, voice: mapVoice(key, spec.voice) };
    const dd = spec.data;
    if (dd && typeof dd === "object" && dd.visual && typeof dd.visual === "object") out.data = { ...dd, visual: { ...dd.visual, ds: spec.ds, voice: mapVoice(key, dd.visual.voice || spec.voice) } };
    return out;
  }
  function fontVars(id) {
    const d = system(id);
    if (!d) return {};
    const v = { "--ga-font-ui": stack(d.font.body), "--ga-font-serif": stack(d.font.display), "--ga-font-mono": stack(d.font.mono) };
    if (!d.keepDots) v["--ga-font-dots"] = stack(d.font.display);
    return v;
  }
  /** Wraps a rendered visual: design-system fonts, slide entrance animation and per-element animations by DOM path. */
  function DSRoot(props) {
    const R = window.React, ref = R.useRef(null), spec = props.spec || {};
    R.useLayoutEffect(() => {
      const root = ref.current;
      if (!root) return;
      const marks = [];
      Object.entries(spec.elAnims || {}).forEach(([path, name], i) => {
        let el = root;
        String(path).split(".").filter(Boolean).forEach((k) => { el = el && el.children[Number(k)]; });
        if (!el || !name) return;
        el.classList.add("animate__animated", `animate__${name}`);
        el.style.setProperty("--animate-duration", `${spec.animDur || 0.9}s`);
        el.style.animationDelay = `${0.25 + i * 0.12}s`;
        marks.push([el, name]);
      });
      return () => marks.forEach(([el, name]) => { el.classList.remove("animate__animated", `animate__${name}`); el.style.animationDelay = ""; });
    }, [JSON.stringify(spec.elAnims || {}), spec.animKey]);
    const style = { ...(spec.ds ? fontVars(spec.ds) : {}), ...(spec.anim ? { "--animate-duration": `${spec.animDur || 0.9}s` } : {}) };
    return R.createElement("div", { ref, "data-ds-root": spec.ds || "", className: spec.anim ? `animate__animated animate__${spec.anim}` : undefined, style }, props.children);
  }
  function wrap(spec, body) {
    if (!spec || (!spec.ds && !spec.anim && !spec.elAnims && !spec.animKey)) return body;
    if (spec.anim || spec.elAnims) ensureAnimate();
    return window.React.createElement(DSRoot, { spec, key: `${spec.animKey || 0}:${spec.anim || ""}` }, body);
  }

  /* ── Applying a selection to studio output ─────────────────────────────────────────────────────────── */
  /** sel = { preset?, ds?, anim?, animKey? }. The first title slide becomes the theme's signature cover. */
  function resolveSel(sel) {
    const s = sel || {}, p = s.preset ? preset(s.preset) : null;
    const ds0 = s.ds || (p && p.ds) || null, d0 = ds0 ? system(ds0) : null, native = !!(d0 && d0.native);
    return { p, ds: native ? null : ds0, dsId: ds0, native, theme: native ? "glass" : null, anim: s.anim === "none" ? null : s.anim || (p && p.anim) || null, layout: s.layout || (p && p.layout) || null };
  }
  function apply(spec, sel, i) {
    const r = resolveSel(sel);
    if (!spec || (!r.ds && !r.anim && !r.theme)) return spec;
    return { ...spec, ...(r.ds ? { ds: r.ds } : {}), ...(r.theme ? { theme: r.theme } : {}), ...(r.anim ? { anim: r.anim } : {}), animKey: (sel && sel.animKey) || 0, _i: i };
  }
  function applyDeck(slides, sel) {
    const r = resolveSel(sel);
    if (!Array.isArray(slides) || (!r.ds && !r.anim && !r.theme)) return slides;
    return slides.map((sp, i) => {
      let x = apply(sp, sel, i);
      if (i === 0 && r.ds && !CLASSIC.includes(r.ds) && sp && (sp.type === "slide.title" || sp.type === "slide.cover")) x = { ...x, type: "slide.cover", data: { ...(sp.data || {}), layout: (sp.data && sp.data.coverLayout) || r.layout || (system(r.ds) || {}).covers[0], preset: sel && sel.preset } };
      return x;
    });
  }
  const coverCache = new Map();
  function SlideCover({ spec }) {
    const d = spec.data || {};
    const ck = JSON.stringify([d.preset, spec.ds, d.layout, spec.title || d.title, spec.eyebrow || d.eyebrow, spec.subtitle || d.subtitle, d.brand, d.points]);
    let html = coverCache.get(ck);
    if (html == null) { html = coverHTML(d.preset ? preset(d.preset) : { ds: spec.ds, sample: {} }, { title: spec.title || d.title, eyebrow: spec.eyebrow || d.eyebrow || "", subtitle: spec.subtitle || d.subtitle || "", brand: d.brand || "", points: d.points }, { ds: spec.ds, layout: d.layout }); if (coverCache.size > 80) coverCache.delete(coverCache.keys().next().value); coverCache.set(ck, html); }
    return window.React.createElement("div", { style: { width: 1280, height: 720, overflow: "hidden" }, dangerouslySetInnerHTML: { __html: html } });
  }
  function chartTheme(id) {
    const d = system(id);
    if (!d) return null;
    return { cat: d.chart.cat, seq: d.chart.seq, div: d.chart.div, ink: d.c.ink, mute: d.c.mute, line: d.c.line, font: stack(d.font.body), head: stack(d.font.display), dark: d.mode === "dark", surface: d.c.surface, bg: d.c.bg };
  }
  function docStyle(id) {
    const d = system(id);
    if (!d) return null;
    ensureFonts([d.font.display, d.font.body]);
    return { bg: d.c.card === "transparent" ? d.c.surface : d.c.surface, ink: d.c.ink, mute: d.c.mute, accent: d.c.accent, body: stack(d.font.body), head: stack(d.font.display), line: d.c.line, vars: fontVars(id) };
  }
  /** One paragraph the generators add to their prompts so copy fits the look (case, density, voice). */
  function promptHint(sel) {
    const r = resolveSel(sel), d = system(r.dsId);
    if (!d) return "";
    return `Design system: ${d.name} (${d.familyName}; ${d.moods.join(", ").toLowerCase()}; ${d.mode}). Headline type ${d.font.display}${d.upper ? ", set in capitals: keep titles short and punchy (2–6 words)" : ""}. ${r.p ? `Template "${r.p.name}" for ${r.p.cat.toLowerCase()} · ${r.p.sub.toLowerCase()}.` : ""}`;
  }
  function installCover() {
    const V = typeof window !== "undefined" ? window.AIMVisuals : null;
    if (!V) return false;
    if (!V.ARCHETYPES["slide.cover"]) {
      V.ARCHETYPES["slide.cover"] = SlideCover; if (V.SLIDE_PLUS_ARCHETYPES) V.SLIDE_PLUS_ARCHETYPES["slide.cover"] = SlideCover;
      // Visuals that rendered before the cover existed re-render now (they are memoised on their spec).
      try { window.dispatchEvent(new Event("aim-visuals-changed")); } catch (e) { /* old browsers */ }
    }
    return true;
  }
  if (typeof window !== "undefined") {
    window.AIM_VISUAL_HOOK = { prepare: (s) => { installCover(); return prepare(s); }, wrap };
    let tries = 0; const t = setInterval(() => { if (installCover() || ++tries > 300) clearInterval(t); }, 100);
  }

  const api = { version: VERSION, FONTS, FONT_STYLES, FAMILIES: FAM.map((f) => ({ id: f[0], name: f[1], short: f[2], category: f[3], sub: f[4], mode: f[5], texture: f[6], moods: f[9], covers: f[11] })), DS_CATEGORIES,
    CATEGORIES: CATS.map(([name, icon, fams, subs, niches]) => ({ name, icon, families: fams, subs, niches })), COLOR_TAGS, MOODS, LAYOUTS, ANIM_GROUPS, ANIMATIONS, CLASSIC,
    systems, system, presets, preset, search, coverHTML, specimenHTML, DEFAULT_SEL: Object.freeze({ preset: "premium-glass", ds: "premium-glass" }), animStyle, register, prepare, wrap, apply, applyDeck, resolveSel, chartTheme, docStyle, fontVars, promptHint,
    fonts: { ensure: ensureFonts, ensureFor: (ids) => ensureFonts([].concat(ids || []).flatMap((id) => { const d = system(id) || system((preset(id) || {}).ds); return d ? [d.font.display, d.font.body] : []; })) }, ensureAnimate, color: { ok, alpha, contrast, onColor, mix }, esc };
  if (typeof window !== "undefined") window.AIM_DESIGN = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
