/**
 * askcode/view/theme.ts
 *
 * Skins for the OpenDevv code-widget renderer (askcode/view/CodeWidget.tsx). A widget spec says WHAT to draw (an
 * archetype and its data, see askcode/widgets/kit.ts); the skin says how it looks:
 *   light   the regular skin: white instrument cards, hairline rules, the category's colour voice as the accent,
 *           tabular numerals, monospace file and symbol chips
 *   glossy  the dark teal "control room" skin: glass panels on deep teal, glossy spheres for nodes, gold and teal
 *           light, condensed numerals, battery-style risk meters
 * Everything here is plain data and strings (no JSX), shared by the atoms, charts and lists.
 */

export type Skin = 'light' | 'glossy';

export interface Theme {
  skin: Skin;
  dark: boolean;
  ink: string;
  ink2: string;
  mute: string;
  faint: string;
  /** Card background (may be a gradient). */
  card: string;
  /** Inset surfaces inside a card. */
  panel: string;
  tile: string;
  hover: string;
  line: string;
  line2: string;
  track: string;
  accent: string;
  accent2: string;
  good: string;
  warn: string;
  bad: string;
  info: string;
  gold: string;
  /** Series colours, accent first. */
  series: string[];
  ui: string;
  mono: string;
  /** Numbers and headings. */
  display: string;
  /** Condensed labels (glossy) or the UI face (light). */
  cond: string;
  shadow: string;
}

/** The AIMinds category voices: [main, light]. */
const VOICES: Record<string, [string, string]> = {
  violet: ['#7457F0', '#A893FF'],
  rose: ['#E5466F', '#FF8FAB'],
  azure: ['#2F6FEB', '#7FAAFF'],
  sky: ['#1E9FD6', '#7DD3F5'],
  lime: ['#16A36A', '#6FDBA8'],
  magenta: ['#D63CC0', '#F59AE8'],
  ocean: ['#0B8FA2', '#64D0DE'],
  amber: ['#D9820A', '#F7BE5E'],
};

const UI = 'var(--cw-ui, var(--ga-font-ui, var(--font-sans, "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif)))';
const MONO = 'var(--cw-mono, var(--ga-font-mono, var(--font-mono, "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace)))';

/** The theme for a skin and a category voice. */
export function theme(skin: Skin, voice = 'azure'): Theme {
  const v = VOICES[voice] || VOICES.azure;
  if (skin === 'glossy')
    return {
      skin,
      dark: true,
      ink: '#EAF5F3',
      ink2: '#C3D8D4',
      mute: '#8DA9A5',
      faint: '#5F7E7A',
      card: 'linear-gradient(162deg, rgba(27,58,60,.94) 0%, rgba(12,30,32,.96) 58%, rgba(8,22,24,.98) 100%)',
      panel: 'rgba(255,255,255,.035)',
      tile: 'rgba(255,255,255,.055)',
      hover: 'rgba(120,240,224,.07)',
      line: 'rgba(140,240,225,.11)',
      line2: 'rgba(140,240,225,.22)',
      track: 'rgba(255,255,255,.07)',
      accent: '#47DCCB',
      accent2: '#A6F5EC',
      good: '#3FD99A',
      warn: '#F4A93A',
      bad: '#F2555A',
      info: '#62BDF6',
      gold: '#E9C27B',
      series: ['#47DCCB', '#E9C27B', '#F07AA8', '#A68BFA', '#4FD69C', '#62BDF6', '#F4A93A', '#F2555A'],
      ui: `"Barlow", ${UI}`,
      mono: MONO,
      display: `"Barlow", ${UI}`,
      cond: `"Barlow Semi Condensed", "Barlow", ${UI}`,
      shadow: '0 30px 60px -30px rgba(0,0,0,.75), inset 0 1px 0 rgba(255,255,255,.07), inset 0 0 0 1px rgba(140,240,225,.10)',
    };
  return {
    skin,
    dark: false,
    ink: '#0E1525',
    ink2: '#2A3446',
    mute: '#5E6A7D',
    faint: '#98A2B3',
    card: 'linear-gradient(180deg, #FFFFFF 0%, #FBFCFE 100%)',
    panel: '#F6F8FC',
    tile: '#F1F4F9',
    hover: 'rgba(47,111,235,.055)',
    line: 'rgba(15,21,37,.075)',
    line2: 'rgba(15,21,37,.14)',
    track: '#EDF1F7',
    accent: v[0],
    accent2: v[1],
    good: '#14A06A',
    warn: '#DB870B',
    bad: '#E5484D',
    info: '#2F6FEB',
    gold: '#C98A16',
    series: [v[0], '#1FB2C6', '#EF5A86', '#F2A12E', '#20B26F', '#8A6CF2', '#2F6FEB', '#D94FC6'],
    ui: UI,
    mono: MONO,
    display: UI,
    cond: UI,
    shadow: '0 1px 2px rgba(20,32,60,.06), 0 18px 40px -30px rgba(30,60,130,.40), inset 0 0 0 1px rgba(15,21,37,.06)',
  };
}

/* ───────────── colour helpers ───────────── */

const hex = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mixes a hex colour toward white (t > 0) or black (t < 0). Non-hex colours pass through. */
export function shade(c: string, t: number): string {
  const rgb = hex(c);
  if (!rgb) return c;
  const to = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  const out = rgb.map((x) => Math.round(x + (to - x) * k));
  return '#' + out.map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** A hex colour with alpha. */
export function alpha(c: string, a: number): string {
  const rgb = hex(c);
  return rgb ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})` : c;
}

/** A glossy sphere: specular highlight top-left, body colour, dark rim. */
export function sphere(c: string): string {
  return `radial-gradient(circle at 34% 28%, #FFFFFF 0%, ${shade(c, 0.55)} 14%, ${c} 46%, ${shade(c, -0.45)} 100%)`;
}

/** Colour for a severity, status or risk word. */
export function tone(T: Theme, s: string): string {
  const x = String(s || '').toLowerCase();
  if (/crit|high|block|fail|error|danger|break|bad|no\b/.test(x)) return T.bad;
  if (/major|med|warn|risk|moderate|partial|stale/.test(x)) return T.warn;
  if (/minor|info|note|review|low\b/.test(x)) return T.info;
  if (/pass|ok|done|good|clean|none|yes|safe|green/.test(x)) return T.good;
  if (/nit|style|doc/.test(x)) return T.mute;
  return T.accent;
}

/** What a label looks like: a file (with optional :line), an HTTP route, a path, or a symbol name. */
export function labelKind(s: string): 'file' | 'route' | 'path' | 'symbol' | 'text' {
  const x = String(s || '').trim();
  if (/^(GET|POST|PUT|PATCH|DELETE|ALL|HEAD|OPTIONS)\s+\//.test(x)) return 'route';
  if (/^[\w@.\-/]+\.[a-z0-9]{1,6}(:\d+(-\d+)?)?$/i.test(x)) return 'file';
  if (/^[\w@.\-]+(\/[\w@.\-]+)+\/?$/.test(x)) return 'path';
  if (/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*(\(\))?$/.test(x)) return 'symbol';
  return 'text';
}

/** Compact number: 1234 → 1.2k. Strings pass through. */
export function num(v: unknown): string {
  if (typeof v !== 'number' || !isFinite(v)) return String(v ?? '');
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}

/** Number value of a cell or field ("12", "12%", 12) or NaN. */
export const val = (v: unknown): number => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')));

/** A colour per kind of code symbol (glyph chips and legends). */
export function kindColor(T: Theme, kind: string): string {
  const k = String(kind || '').toLowerCase();
  if (/class/.test(k)) return T.gold;
  if (/interface|type/.test(k)) return T.dark ? '#F3DE8A' : '#C7A21B';
  if (/component/.test(k)) return T.dark ? '#F07AA8' : '#E5466F';
  if (/hook/.test(k)) return T.dark ? '#E58BF0' : '#C84BC0';
  if (/route/.test(k)) return T.dark ? '#F2555A' : '#E5484D';
  if (/method/.test(k)) return T.dark ? '#47DCCB' : '#0B8FA2';
  if (/func/.test(k)) return T.dark ? '#4FD69C' : '#16A36A';
  if (/file/.test(k)) return T.dark ? '#62BDF6' : '#2F6FEB';
  if (/folder/.test(k)) return T.dark ? '#A9B9B6' : '#64748B';
  return T.accent;
}

/* ───────────── shared stylesheet ───────────── */

const CSS = `
@keyframes cwIn{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
@keyframes cwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes cwGrowY{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes cwDraw{from{stroke-dashoffset:var(--cw-len,600)}to{stroke-dashoffset:0}}
@keyframes cwFade{from{opacity:0}to{opacity:1}}
@keyframes cwTravel{0%{top:-8%;opacity:0}12%{opacity:1}88%{opacity:1}100%{top:100%;opacity:0}}
@keyframes cwBreath{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:1;transform:scale(1.08)}}
@keyframes cwSweep{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes cwNeedle{from{transform:rotate(-90deg)}}
.cw-in{animation:cwIn .55s cubic-bezier(.2,.8,.2,1) both}
.cw-fade{animation:cwFade .7s ease both}
.cw-gx{transform-origin:left center;animation:cwGrowX .9s cubic-bezier(.2,.8,.2,1) both}
.cw-gy{transform-origin:center bottom;animation:cwGrowY .9s cubic-bezier(.2,.8,.2,1) both}
.cw-draw{animation:cwDraw 1.1s cubic-bezier(.3,.7,.2,1) both}
.cw-breath{animation:cwBreath 2.8s ease-in-out infinite}
.cw-travel{animation:cwTravel 2.6s cubic-bezier(.5,0,.5,1) infinite}
.cw-sweep{animation:cwSweep 7s linear infinite;transform-origin:50% 50%}
.cw-needle{animation:cwNeedle 1.2s cubic-bezier(.2,.8,.2,1) both}
.cw-row{transition:background .15s ease, transform .15s ease}
.cw-row:hover{background:var(--cw-hover)}
.cw-lift{transition:transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease}
.cw-lift:hover{transform:translateY(-2px)}
.cw-hot .cw-tip{opacity:0;transition:opacity .15s ease}
.cw-hot:hover .cw-tip{opacity:1}
.cw-hot:hover .cw-dot{transform:scale(1.35)}
.cw-dot{transition:transform .15s ease;transform-box:fill-box;transform-origin:center}
.cw-btn{transition:background .15s ease, color .15s ease, transform .15s ease}
.cw-btn:hover{transform:translateY(-1px)}
.cw-scroll::-webkit-scrollbar{height:6px;width:6px}
.cw-scroll::-webkit-scrollbar-thumb{background:var(--cw-line2);border-radius:9px}
@media (prefers-reduced-motion: reduce){.cw-in,.cw-fade,.cw-gx,.cw-gy,.cw-draw,.cw-needle{animation:none}.cw-breath,.cw-travel,.cw-sweep{animation:none;display:none}}
`;

/** Adds the renderer's keyframes and hover classes to the page once. */
export function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById('opendevv-cw-css')) return;
  const s = document.createElement('style');
  s.id = 'opendevv-cw-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** Stagger delay for the i-th item of a list. */
export const delay = (i: number, step = 45, base = 60): Record<string, string> => ({ animationDelay: `${base + i * step}ms` });
