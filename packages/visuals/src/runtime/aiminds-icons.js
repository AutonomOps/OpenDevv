/**
 * AIMinds Icons — Phosphor (9,000+ glyphs: ~1,500 icons × 6 weights) loaded lazily from the installed assets.
 *   AIM_ICONS.catalog()          → Promise<[{ name, categories, tags }]> (the @phosphor-icons/core catalogue, fetched on first use)
 *   AIM_ICONS.url(name, weight)  → SVG URL; previews use it as a CSS mask so only visible icons download
 *   AIM_ICONS.load(name, weight) → Promise<svg string> (cached; currentColor) for inline use and exports
 *   AIM_ICONS.search(list, q, f) → filtered icons (name, tags, categories)
 *   AIM_PhIcon                   → React component used by slide and website blocks ({ name, weight, size, k })
 * Uses @phosphor-icons/core (the catalogue + SVG assets of the Phosphor family; the legacy "phosphor-icons"
 * webfont package ships every glyph at once and has no tags to search).
 */
(function () {
  "use strict";
  // A custom base must provide catalog.js and an assets directory in Phosphor format.
  const VER = "2.1.1", BASE = window.AIM_ICONS_BASE || "/vendor/phosphor";
  const WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"];
  const svgs = new Map(), waits = new Map();
  let cat = null, catP = null;
  const FALLBACK = "rocket-launch chart-line-up chart-bar chart-pie users-three user-circle shield-check lightning leaf globe coins currency-dollar target flag trophy star heart sparkle lightbulb gear wrench code terminal database cloud lock key bell calendar clock map-pin airplane car truck house buildings storefront shopping-cart credit-card bank briefcase graduation-cap book-open notebook pencil-simple paint-brush palette camera image film-strip music-notes microphone chat-circle envelope phone handshake megaphone rocket compass path flow-arrow arrows-clockwise check-circle x-circle warning info question plus minus magnifying-glass funnel sliders list-checks kanban table grid-four squares-four cube puzzle-piece atom flask dna heartbeat first-aid pill apple-logo coffee fork-knife wine tree sun moon cloud-sun drop fire snowflake mountains waves bicycle barbell soccer-ball game-controller robot brain cpu wifi-high device-mobile laptop desktop".split(" ").map((name) => ({ name, categories: [], tags: [] }));
  const url = (name, weight) => { const w = WEIGHTS.includes(weight) ? weight : "regular"; return `${BASE}/assets/${w}/${name}${w === "regular" ? "" : `-${w}`}.svg`; };
  function catalog() {
    if (cat) return Promise.resolve(cat);
    if (!catP) catP = import(`${BASE}/catalog.js`).then((m) => { const list = m.icons || (m.default && m.default.icons) || []; cat = list.map((x) => ({ name: x.name, categories: (x.categories || []).map(String), tags: (x.tags || []).filter((t) => !/^\*/.test(t)) })); return cat.length ? cat : (cat = FALLBACK); }).catch(() => (cat = FALLBACK));
    return catP;
  }
  const clean = (s) => String(s).replace(/<\?xml[^>]*>/, "").replace(/(width|height)="[^"]*"/g, "").replace(/fill="#0+"|fill="black"/gi, 'fill="currentColor"').replace("<svg", '<svg width="100%" height="100%" fill="currentColor" aria-hidden="true"');
  function load(name, weight) {
    const k = `${name}:${weight || "regular"}`;
    if (svgs.has(k)) return Promise.resolve(svgs.get(k));
    if (!waits.has(k)) waits.set(k, fetch(url(name, weight)).then((r) => (r.ok ? r.text() : "")).then((t) => { const s = t ? clean(t) : ""; svgs.set(k, s); return s; }).catch(() => ""));
    return waits.get(k);
  }
  const cached = (name, weight) => svgs.get(`${name}:${weight || "regular"}`) || "";
  function search(list, q, f) {
    const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean), c = f && f.category;
    return (list || []).filter((x) => (!c || x.categories.includes(c)) && words.every((w) => x.name.includes(w) || x.tags.some((t) => t.includes(w)) || x.categories.some((t) => t.includes(w))));
  }
  const categories = (list) => [...new Set((list || []).flatMap((x) => x.categories))].sort();
  const mask = (name, weight) => `url("${url(name, weight)}") center / contain no-repeat`;
  /**
   * Inline icon for HTML strings (documents): a mask, so it inherits the text colour and loads lazily.
   * The mask URL is single-quoted here: mask() uses double quotes (right for style objects), which ended the
   * double-quoted style attribute early, so every :ph-name: icon in documents and answers rendered as an empty span
   * with stray attributes (and broke XML serialisation of the page for exports).
   */
  const inline = (name, weight) => { const m = mask(name, weight).replace(/"/g, "'"); return `<span data-ph="${name}" aria-hidden="true" style="display:inline-block; width:1.1em; height:1.1em; vertical-align:-0.16em; background:currentColor; -webkit-mask:${m}; mask:${m};"></span>`; };
  const shortcodes = (html, weight) => String(html || "").replace(/:ph-([a-z0-9-]+):/g, (_, n) => inline(n, weight));
  function PhIcon(props) {
    const R = window.React, name = props.name, weight = props.weight || "regular", size = props.size || 24;
    const [svg, setSvg] = R.useState(() => cached(name, weight));
    R.useEffect(() => { let on = true; if (name) load(name, weight).then((s) => { if (on) setSvg(s); }); return () => { on = false; }; }, [name, weight]);
    return R.createElement("span", { "data-ph": name, "data-icon-key": props.k || undefined, style: { width: size, height: size, display: "inline-flex", flex: "none", color: props.color || "currentColor", cursor: props.k ? "pointer" : undefined }, dangerouslySetInnerHTML: { __html: svg } });
  }
  const HINT = 'Icons: give list items an "icon" field with a Phosphor icon name in kebab-case (for example rocket-launch, chart-line-up, users-three, shield-check, lightning, leaf, globe, coins, target, handshake, clock, map-pin) on agenda items ({"title","icon"}), process steps, grid cells, features and stats. Pick icons that match the meaning; never repeat one in a list.';
  window.AIM_ICONS = { version: VER, WEIGHTS, url, catalog, load, cached, search, categories, mask, inline, shortcodes, HINT };
  window.AIM_PhIcon = PhIcon;
})();
