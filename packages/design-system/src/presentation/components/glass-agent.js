/* ============================================================================================================
 * Glassmorphic-Agent components · window.GlassAgent
 *   Plain JavaScript on the React 18 UMD global (no build step), so any page can load it with a <script src> or mount
 *   a component with <x-import component-from-global-scope="GlassAgent.Tile" from="Glassmorphic-Agent/components/glass-agent.js">.
 *   Styling comes only from the tokens (link Glassmorphic-Agent/styles.css). Icons: assets/icons/lucide-icons.js.
 *   Props contracts: glass-agent.d.ts. Usage: components/README.md.
 * ============================================================================================================ */
(function () {
  if (window.GlassAgent) return;
  var R = window.React;
  if (!R) { console.warn('GlassAgent: load React 18 first.'); return; }
  var h = R.createElement, assign = Object.assign;
  var VOICES = ['violet', 'rose', 'azure', 'sky', 'lime', 'magenta', 'ocean', 'purple'];

  function useHover() { var s = R.useState(false); return [s[0], { onMouseEnter: function () { s[1](true); }, onMouseLeave: function () { s[1](false); } }]; }

  /** Lucide glyph by name (24 grid, round caps).
   *  The glyph files (lucide-icons.js, lucide-icons-extra.js) can execute in either order when a host injects them
   *  asynchronously, so an Icon that renders before its glyph is registered listens for the 'ga-icons' event both
   *  files fire and re-renders once the glyph arrives. Icons that resolve on first render never subscribe. */
  function Icon(p) {
    var d = (window.GA_ICONS || {})[p.name] || '', s = p.size || 18;
    var bump = R.useState(0)[1], waiting = !d && !!p.name;
    R.useEffect(function () {
      if (!waiting) return undefined;
      var check = function () { if ((window.GA_ICONS || {})[p.name]) bump(function (n) { return n + 1; }); };
      window.addEventListener('ga-icons', check);
      check(); // the glyph may have landed between this render and the effect
      return function () { window.removeEventListener('ga-icons', check); };
    }, [waiting, p.name]);
    return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: p.stroke || 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style: assign({ flex: 'none', display: 'block' }, p.style), dangerouslySetInnerHTML: { __html: d } });
  }
  /** Five-bar voice glyph (the live / audio mark). */
  function Wave(p) {
    var s = p.size || 18, hs = [0.38, 0.7, 1, 0.66, 0.38];
    return h('span', { 'aria-hidden': true, style: { display: 'inline-flex', alignItems: 'center', gap: Math.max(1.5, s * 0.12), height: s, color: p.color || 'currentColor' } },
      hs.map(function (k, i) { return h('span', { key: i, style: { width: Math.max(2, s * 0.13), height: Math.round(s * k), borderRadius: 2, background: 'currentColor' } }); }));
  }

  var BTN = {
    primary: { background: 'var(--ga-btn)', color: '#FFFFFF', boxShadow: 'var(--ga-btn-shadow)' },
    secondary: { background: 'var(--ga-glass-solid)', color: 'var(--ga-ink)', boxShadow: 'var(--ga-rim), var(--ga-shadow-1)' },
    dark: { background: '#0F1522', color: '#FFFFFF', boxShadow: '0 10px 20px -12px rgba(15,21,34,.8), inset 0 1px 0 rgba(255,255,255,.12)' },
    ghost: { background: 'transparent', color: 'var(--ga-ink)', boxShadow: 'inset 0 0 0 1px var(--ga-line-strong)' },
    glass: { background: 'rgba(255,255,255,.16)', color: '#FFFFFF', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.38), inset 0 1px 0 rgba(255,255,255,.4)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' },
  };
  var SIZE = { sm: [34, '0 14px', 13, 10], md: [42, '0 18px', 15, 12], lg: [52, '0 24px', 17, 14] };
  /** Action. variant primary | secondary | dark | ghost | glass; size sm | md | lg; href makes it a link. */
  function Button(p) {
    var v = BTN[p.variant] || BTN.primary, z = SIZE[p.size] || SIZE.md, hv = useHover();
    var st = assign({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: z[0], padding: z[1], border: 0, borderRadius: z[3], font: '500 ' + z[2] + 'px/1 var(--ga-font-ui)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', textDecoration: 'none', cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.45 : 1, transition: 'transform var(--ga-dur-1) var(--ga-ease), filter var(--ga-dur-1) var(--ga-ease)', transform: hv[0] && !p.disabled ? 'var(--ga-lift)' : 'none', filter: hv[0] && !p.disabled ? 'brightness(1.05)' : 'none' }, v, p.style);
    var kids = [p.icon ? h(Icon, { key: 'i', name: p.icon, size: z[2] + 1 }) : null, h('span', { key: 't' }, p.children), p.iconRight ? h(Icon, { key: 'r', name: p.iconRight, size: z[2] }) : null];
    var a = assign({ style: st, onClick: p.onClick, 'aria-label': p.label, title: p.title }, hv[1]);
    return p.href ? h('a', assign({ href: p.href, target: p.target }, a), kids) : h('button', assign({ type: p.type || 'button', disabled: p.disabled }, a), kids);
  }
  /** Round or soft-square icon key. tone light | glass | dark. */
  function IconButton(p) {
    var s = p.size || 40, hv = useHover(), tone = p.tone || 'light';
    var bg = tone === 'glass' ? { background: 'rgba(255,255,255,.18)', color: '#FFFFFF', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.35)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' } : tone === 'dark' ? { background: 'rgba(10,16,32,.55)', color: '#FFFFFF', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.14)' } : { background: 'var(--ga-glass-solid)', color: 'var(--ga-ink)', boxShadow: 'var(--ga-rim), var(--ga-shadow-1)' };
    return h(p.href ? 'a' : 'button', assign({ type: p.href ? undefined : 'button', href: p.href, onClick: p.onClick, 'aria-label': p.label, title: p.label, style: assign({ flex: 'none', width: s, height: s, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 0, borderRadius: p.square ? Math.round(s * 0.32) : '50%', cursor: 'pointer', textDecoration: 'none', transition: 'transform var(--ga-dur-1) var(--ga-ease)', transform: hv[0] ? 'var(--ga-lift)' : 'none' }, bg, p.style) }, hv[1]),
      p.wave ? h(Wave, { size: Math.round(s * 0.42) }) : h(Icon, { name: p.icon || 'arrow-up-right', size: Math.round(s * 0.45) }));
  }
  /** Small outlined caps label that opens a section ("HOW IT WORKS"). */
  function Eyebrow(p) {
    return h('span', { style: assign({ display: 'inline-flex', alignItems: 'center', height: 24, padding: '0 10px', borderRadius: 6, boxShadow: 'inset 0 0 0 1px ' + (p.onDark ? 'rgba(255,255,255,.4)' : 'var(--ga-line-strong)'), background: p.onDark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.55)', color: p.onDark ? 'rgba(255,255,255,.92)' : 'var(--ga-ink-2)', font: '500 11px/1 var(--ga-font-ui)', letterSpacing: 'var(--ga-track-eyebrow)', textTransform: 'uppercase', whiteSpace: 'nowrap' }, p.style) }, p.children);
  }
  /** White glass slab. variant solid (default) | clear (translucent with blur) | dark. */
  function GlassCard(p) {
    var v = p.variant || 'solid';
    var bg = v === 'clear' ? { background: 'var(--ga-glass)', backdropFilter: 'var(--ga-blur)', WebkitBackdropFilter: 'var(--ga-blur)' } : v === 'dark' ? { background: 'var(--ga-glass-dark)', color: '#FFFFFF', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' } : { background: 'var(--ga-glass-solid)' };
    return h(p.as || 'div', { style: assign({ position: 'relative', borderRadius: p.radius == null ? 'var(--ga-r-xl)' : p.radius, padding: p.padding == null ? 24 : p.padding, boxShadow: v === 'dark' ? 'inset 0 0 0 1px rgba(255,255,255,.14), var(--ga-shadow-2)' : 'var(--ga-glass-shadow)', color: v === 'dark' ? '#FFFFFF' : 'var(--ga-ink)' }, bg, p.style) }, p.children);
  }
  /** Candy tile: one core of saturated light on pastel glass, white type. voice: violet | rose | azure | sky | lime | magenta | ocean | purple. */
  function Tile(p) {
    var voice = VOICES.indexOf(p.voice) >= 0 ? p.voice : 'violet';
    return h('div', { style: assign({ position: 'relative', overflow: 'hidden', isolation: 'isolate', minHeight: p.height || 180, padding: '20px 22px', borderRadius: 'var(--ga-r-xl)', background: 'var(--ga-tile-' + voice + ')', boxShadow: 'var(--ga-tile-rim), 0 24px 44px -30px rgba(40,50,120,.55)', color: '#FFFFFF', display: 'flex', flexDirection: 'column' }, p.style) },
      h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 } },
        p.title ? h('span', { style: { maxWidth: '70%', font: '400 ' + (p.titleSize || 22) + 'px/1.12 var(--ga-font-ui)', letterSpacing: '-0.02em', color: 'rgba(255,255,255,.94)', textWrap: 'balance' } }, p.title) : h('span'),
        p.action ? h(IconButton, { tone: 'glass', square: true, size: 40, icon: 'arrow-up-right', label: p.actionLabel || 'Open', href: p.action === true ? undefined : p.action, onClick: p.onAction }) : null),
      p.children);
  }
  /** Dot-matrix numerals (Doto) for metrics. Weight 800 by default: lighter Doto cuts leave gaps between dots that
   *  disappear on white and on photos, so metrics read as a faint outline. */
  function DottedNumber(p) {
    return h('span', { style: assign({ font: (p.weight || 800) + ' ' + (p.size || 56) + 'px/1 var(--ga-font-dots)', letterSpacing: '0.01em', color: p.color || 'currentColor', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }, p.style) }, p.value);
  }
  /** Candy tile with a centred dotted metric and an optional caption. */
  function MetricTile(p) {
    return h(Tile, { voice: p.voice, title: p.title, action: p.action, height: p.height || 200, style: p.style },
      h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '10px 0 4px' } },
        h(DottedNumber, { value: p.value, size: p.size || 60, color: '#FFFFFF', style: { textShadow: '0 0 18px rgba(255,255,255,.35)' } }),
        p.foot ? h('span', { style: { font: '400 13px/1.3 var(--ga-font-ui)', color: 'rgba(255,255,255,.88)', textAlign: 'center' } }, p.foot) : null),
      p.chart || null);
  }
  /** Agent fact: icon key, small label, value ("Language · English (US)"). */
  function AgentFact(p) {
    return h('div', { style: assign({ display: 'flex', alignItems: 'center', gap: 14 }, p.style) },
      h('span', { 'aria-hidden': true, style: { flex: 'none', width: p.tile || 46, height: p.tile || 46, borderRadius: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ga-glass-solid)', boxShadow: 'var(--ga-rim), var(--ga-shadow-1)', color: 'var(--ga-ink)' } }, h(Icon, { name: p.icon, size: 19 })),
      h('span', { style: { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 } },
        h('span', { style: { font: '400 12.5px/1 var(--ga-font-ui)', color: 'var(--ga-mute)' } }, p.label),
        h('span', { style: { font: '400 16px/1.2 var(--ga-font-ui)', color: 'var(--ga-ink)' } }, p.value)));
  }
  /** "Ask AI…" glass composer: the question line on top, tools below (+, assist chip, mic, voice). */
  function Composer(p) {
    var st = R.useState(''), val = p.value != null ? p.value : st[0];
    var change = function (e) { if (p.onChange) p.onChange(e.target.value); else st[1](e.target.value); };
    var submit = function (e) { e.preventDefault(); if (p.onSubmit) p.onSubmit(val); if (p.value == null) st[1](''); };
    return h('form', { onSubmit: submit, style: assign({ display: 'flex', flexDirection: 'column', gap: 14, padding: '18px 16px 14px 22px', borderRadius: 'var(--ga-r-xl)', background: 'linear-gradient(180deg, rgba(246,250,253,.82), rgba(232,241,247,.7))', boxShadow: 'inset 0 1.5px 0 rgba(255,255,255,.95), 0 0 0 1px rgba(255,255,255,.6), 0 26px 50px -30px rgba(30,45,80,.5)', backdropFilter: 'var(--ga-blur)', WebkitBackdropFilter: 'var(--ga-blur)' }, p.style) },
      h('input', { value: val, onChange: change, placeholder: p.placeholder || 'Ask AI…', 'aria-label': p.placeholder || 'Ask AI', style: { width: '100%', height: 28, padding: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--ga-ink)', font: '400 17px/1 var(--ga-font-ui)' } }),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
        h(IconButton, { icon: 'plus', label: 'Add', size: 40 }),
        p.chip ? h('span', { style: { height: 40, padding: '0 14px 0 12px', display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 999, background: 'var(--ga-glass-solid)', boxShadow: 'var(--ga-rim), var(--ga-shadow-1)', font: '400 14px/1 var(--ga-font-ui)', color: 'var(--ga-ink)' } }, h(Icon, { name: p.chipIcon || 'sparkles', size: 16 }), p.chip) : null,
        h('span', { style: { flex: 1 } }),
        h(IconButton, { icon: 'mic', label: 'Speak', size: 40, onClick: p.onMic }),
        h(IconButton, { wave: true, label: 'Voice mode', size: 40, onClick: p.onVoice })));
  }
  /** Fanned report card: frosted glass with a title and a white paper inside. tilt in degrees. */
  function ReportCard(p) {
    var hv = useHover(), t = p.tilt || 0;
    return h('div', assign({ style: assign({ position: 'relative', flex: 'none', width: p.width || 180, height: p.height || 200, display: 'flex', flexDirection: 'column', borderRadius: 20, background: 'linear-gradient(180deg, rgba(244,248,252,.66), rgba(226,236,245,.52))', boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,.78), inset 0 2px 0 rgba(255,255,255,.9), 0 18px 36px -24px rgba(40,70,110,.4)', backdropFilter: 'blur(12px) saturate(1.15)', WebkitBackdropFilter: 'blur(12px) saturate(1.15)', transform: 'rotate(' + t + 'deg) translateY(' + (hv[0] ? -10 : 0) + 'px)', transformOrigin: t < 0 ? '100% 0%' : t > 0 ? '0% 0%' : '50% 100%', transition: 'transform var(--ga-dur-3) var(--ga-ease)', zIndex: p.z }, p.style) }, hv[1]),
      h('span', { style: { padding: '16px 18px 0', font: '400 16px/1.1 var(--ga-font-ui)', color: 'var(--ga-ink-2)', whiteSpace: 'nowrap' } }, p.title),
      h('span', { style: { flex: 1, minHeight: 0, margin: '12px 12px 0', padding: '12px 12px', borderRadius: '14px 14px 0 0', background: 'rgba(255,255,255,.92)', boxShadow: '0 8px 18px -12px rgba(40,70,110,.3)', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 8 } }, p.children));
  }
  /** Placeholder text line for papers and skeletons. */
  function Line(p) { return h('span', { style: { display: 'block', height: p.h || 6, width: p.w || '80%', borderRadius: 4, background: p.c || '#DCE2EA' } }); }
  /** Browser window chrome (traffic lights, address pill, tools). */
  function BrowserFrame(p) {
    var dot = function (c) { return h('span', { style: { width: 12, height: 12, borderRadius: '50%', background: c, boxShadow: 'inset 0 0 0 .5px rgba(0,0,0,.18)' } }); };
    return h('div', { style: assign({ position: 'relative', overflow: 'hidden', borderRadius: p.radius || 18, background: 'rgba(250,252,255,.9)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.8), 0 40px 80px -40px rgba(20,40,80,.55)' }, p.style) },
      h('div', { style: { height: 44, display: 'flex', alignItems: 'center', gap: 14, padding: '0 16px', color: '#6B7587' } },
        h('span', { style: { display: 'flex', gap: 7 } }, dot('#FF5F57'), dot('#FEBC2E'), dot('#28C840')),
        h(Icon, { name: 'chevron-left', size: 16 }), h(Icon, { name: 'chevron-right', size: 16, style: { opacity: 0.45 } }),
        h('span', { style: { flex: 1, display: 'flex', justifyContent: 'center' } },
          h('span', { style: { height: 28, minWidth: '38%', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, background: 'rgba(15,21,34,.05)', font: '400 13px/1 var(--ga-font-ui)', color: '#3B4454' } }, h(Icon, { name: 'lock', size: 12 }), p.url || 'scolr.app')),
        h(Icon, { name: 'share', size: 16 }), h(Icon, { name: 'plus', size: 16 })),
      h('div', { style: { position: 'relative' } }, p.children));
  }
  /** Header navigation pills; the current one is glossy blue. */
  function NavPills(p) {
    return h('nav', { 'aria-label': p.label || 'Main', style: assign({ display: 'flex', flexWrap: 'wrap', gap: 6 }, p.style) },
      (p.items || []).map(function (it, i) {
        var on = !!it.on;
        return h('a', { key: i, href: it.href || '#', onClick: it.onClick, 'aria-current': on ? 'page' : undefined, style: { height: 38, padding: '0 15px', display: 'inline-flex', alignItems: 'center', borderRadius: 12, textDecoration: 'none', font: '400 14.5px/1 var(--ga-font-ui)', color: on ? '#FFFFFF' : 'var(--ga-ink)', background: on ? 'linear-gradient(180deg, #96C2FF 0%, #5B98F8 55%, #4583F2 100%)' : 'rgba(255,255,255,.72)', boxShadow: on ? '0 8px 18px -8px rgba(60,120,240,.7), inset 0 1px 0 rgba(255,255,255,.5)' : 'var(--ga-rim), 0 1px 2px rgba(20,40,80,.05)' } }, it.label);
      }));
  }
  /** Two crossing sine waves with a glowing marker (for candy tiles). */
  function WaveChart(p) {
    var w = p.width || 300, ht = p.height || 90, mid = ht / 2, n = 60, a = [], b = [];
    for (var i = 0; i <= n; i++) { var x = (i / n) * w, t = (i / n) * Math.PI * 2.4; a.push(x.toFixed(1) + ',' + (mid - Math.sin(t) * ht * 0.32).toFixed(1)); b.push(x.toFixed(1) + ',' + (mid + Math.sin(t + 0.6) * ht * 0.26).toFixed(1)); }
    var mx = w * (p.at == null ? 0.72 : p.at), my = mid - Math.sin((mx / w) * Math.PI * 2.4) * ht * 0.32;
    return h('svg', { width: '100%', height: ht, viewBox: '0 0 ' + w + ' ' + ht, preserveAspectRatio: 'none', 'aria-hidden': true, style: assign({ display: 'block', overflow: 'visible' }, p.style) },
      h('polyline', { points: a.join(' '), fill: 'none', stroke: 'rgba(255,255,255,.9)', strokeWidth: 1.6 }),
      h('polyline', { points: b.join(' '), fill: 'none', stroke: 'rgba(255,255,255,.55)', strokeWidth: 1.2 }),
      h('line', { x1: mx, x2: mx, y1: my, y2: ht, stroke: 'rgba(255,255,255,.6)', strokeDasharray: '2 3' }),
      h('circle', { cx: mx, cy: my, r: 9, fill: 'rgba(255,255,255,.95)' }), h('circle', { cx: mx, cy: my, r: 5, fill: p.dot || '#2F7BF6' }));
  }
  /** Tick ruler: one thin bar per value, tall ticks marked, labels under. */
  function TickChart(p) {
    var data = p.data || [], max = Math.max.apply(null, data.concat([1])), hl = p.highlight == null ? -1 : p.highlight;
    return h('div', { style: assign({ display: 'flex', flexDirection: 'column', gap: 8 }, p.style) },
      h('div', { style: { height: p.height || 70, display: 'flex', alignItems: 'flex-end', gap: 3 } },
        data.map(function (v, i) { return h('span', { key: i, style: { flex: '1 1 0', maxWidth: 3, height: Math.max(8, (v / max) * 100) + '%', borderRadius: 2, background: i === hl ? (p.color || '#0F1522') : 'rgba(15,21,34,.22)' } }); })),
      p.labels ? h('div', { style: { display: 'flex', justifyContent: 'space-between', font: '400 12px/1 var(--ga-font-ui)', color: 'var(--ga-mute)' } }, p.labels.map(function (l, i) { return h('span', { key: i }, l); })) : null);
  }
  /** Ring or half-ring gauge with a gradient stroke. */
  function RingGauge(p) {
    var s = p.size || 128, sw = p.stroke || 11, r = (s - sw) / 2, half = !!p.half, c = Math.PI * 2 * r, L = half ? c / 2 : c, v = Math.max(0, Math.min(100, p.value || 0)), id = 'ga-rg-' + (p.id || Math.round(s + v * 7));
    return h('div', { style: assign({ position: 'relative', width: s, height: half ? s / 2 + sw : s }, p.style) },
      h('svg', { width: s, height: s, viewBox: '0 0 ' + s + ' ' + s, 'aria-hidden': true, style: { position: 'absolute', left: 0, top: 0, transform: half ? 'rotate(180deg)' : 'rotate(-90deg)' } },
        h('defs', null, h('linearGradient', { id: id, x1: '0', y1: '0', x2: '1', y2: '1' }, h('stop', { offset: '0', stopColor: p.from || '#74DCCB' }), h('stop', { offset: '1', stopColor: p.to || '#7A9FF3' }))),
        h('circle', { cx: s / 2, cy: s / 2, r: r, fill: 'none', stroke: p.track || 'rgba(15,21,34,.08)', strokeWidth: sw, strokeDasharray: L + ' ' + c, strokeLinecap: 'round' }),
        h('circle', { cx: s / 2, cy: s / 2, r: r, fill: 'none', stroke: 'url(#' + id + ')', strokeWidth: sw, strokeDasharray: (L * v / 100) + ' ' + c, strokeLinecap: 'round' })),
      h('div', { style: { position: 'absolute', inset: 0, top: half ? '22%' : 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: p.color || 'var(--ga-ink)' } },
        p.caption ? h('span', { style: { font: '400 13px/1 var(--ga-font-ui)', opacity: 0.8 } }, p.caption) : null,
        h('span', { style: { font: '500 ' + Math.round(s * 0.2) + 'px/1 var(--ga-font-ui)', letterSpacing: '-0.02em' } }, p.label != null ? p.label : v + '%')));
  }

  window.GlassAgent = { VOICES: VOICES, Icon: Icon, Wave: Wave, Button: Button, IconButton: IconButton, Eyebrow: Eyebrow, GlassCard: GlassCard, Tile: Tile, DottedNumber: DottedNumber, MetricTile: MetricTile, AgentFact: AgentFact, Composer: Composer, ReportCard: ReportCard, Line: Line, BrowserFrame: BrowserFrame, NavPills: NavPills, WaveChart: WaveChart, TickChart: TickChart, RingGauge: RingGauge };
})();
