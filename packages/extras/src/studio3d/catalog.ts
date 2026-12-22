/**
 * extras/studio3d/catalog.ts
 *
 * The 3D Studio's asset list. Rows come from the kit files themselves (assets/3d/opendevv-gl-*.js): robots and utility
 * objects publish window.OPENDEVV_3D, the glossy kit adds window.X3G_CATALOG rows, the tool and MCP packs publish their
 * objects and categories on window.OPENDEVV_3D too, and every object registers its spec in window.X3G.defs. Imported
 * GLB files (importGlb.ts) join the list as kit "import".
 *
 * Also here: colour buckets for "search by colour", similar assets, the asset of the week, the clip list per asset,
 * and where OpenDevv itself uses an asset.
 */
import { FEATURES } from '../registry';
import { EXPERTS } from '../studio/create';
import { AGENTS } from '../testpilot/catalog';
import { ROBOT, PROP } from '../../../renderer/src/app/constants';

export type KitId = 'robots' | 'utility' | 'glossy' | 'tool' | 'mcp' | 'import';

export interface Asset {
  id: string;
  /** Position inside its kit, 1-based. */
  n: number;
  /** Short code shown on tiles: R001, U001, G01, T01, M01, I1. */
  code: string;
  name: string;
  kit: KitId;
  /** Collection (robots) or category (utility) id, 'tool:' or 'mcp:' plus a category id, 'glossy' or 'import'. */
  family: string;
  familyLabel: string;
  /** Accent colour, '#rrggbb'. */
  color: string;
  emotion: string;
  use: string;
  story: string;
  /** Robots: the signature action and the prop it holds. */
  act: string;
  prop: string;
  /** Length of the emotion take in seconds. */
  dur: number;
  file: string;
}

export const KITS: { id: KitId; label: string; file: string; blurb: string }[] = [
  { id: 'robots', label: 'Robots', file: 'opendevv-gl-robots.js', blurb: 'Agent mascots: one rig, 100 roles, five agent states' },
  { id: 'utility', label: 'Utility', file: 'opendevv-gl-utility.js', blurb: 'Objects agents touch: harness, code, infra, data, tests' },
  { id: 'glossy', label: 'Glossy', file: 'opendevv-gl-glossy.js', blurb: 'The teal control-room set of the glossy graph style' },
  { id: 'tool', label: 'Tools', file: 'opendevv-gl-tools.js', blurb: 'One object for each tool an agent calls: read, edit, run, search, ask' },
  { id: 'mcp', label: 'MCP servers', file: 'opendevv-gl-mcp.js', blurb: 'One tile body per MCP server, with its mark or a monogram' },
  { id: 'import', label: 'Imported', file: '(your files)', blurb: 'GLB files you opened in the Studio (this browser only)' },
];

const pad = (n: number, w: number) => String(n).padStart(w, '0');

/** Imported assets registered at runtime (importGlb.ts). */
export const IMPORTED: Asset[] = [];

/** Builds the list from the loaded kits. Empty until the kit scripts have run. */
export function loadCatalog(): Asset[] {
  const w = window as any;
  const A = w.OPENDEVV_3D || { robots: [], utility: [], collections: {}, utilityCategories: {} };
  const defs = (w.X3G && w.X3G.defs) || {};
  const out: Asset[] = [];
  (A.robots || []).forEach((r: any) => {
    const c = (A.collections || {})[r.col] || {};
    out.push({ id: r.id, n: r.n, code: 'R' + pad(r.n, 3), name: r.name, kit: 'robots', family: r.col, familyLabel: c.label || r.col, color: c.color || '#2F6BFF', emotion: r.emotion || '', use: r.use || '', story: r.story || '', act: r.act || '', prop: r.prop || '', dur: (defs[r.id] && defs[r.id].dur) || 2.8, file: 'opendevv-gl-robots.js' });
  });
  (A.utility || []).forEach((u: any) => {
    const c = (A.utilityCategories || {})[u.cat] || {};
    out.push({ id: u.id, n: u.n, code: 'U' + pad(u.n, 3), name: u.name, kit: 'utility', family: u.cat, familyLabel: c.label || u.cat, color: c.color || '#2F6BFF', emotion: u.emotion || '', use: u.use || '', story: u.story || '', act: '', prop: '', dur: (defs[u.id] && defs[u.id].dur) || 2.6, file: 'opendevv-gl-utility.js' });
  });
  const glossy = ((w.X3G_CATALOG || []) as any[]).filter((r) => r && r[2] === 'glossy' && defs[r[0]]);
  glossy.forEach((r, i) => {
    out.push({ id: r[0], n: i + 1, code: 'G' + pad(i + 1, 2), name: r[1], kit: 'glossy', family: 'glossy', familyLabel: 'Glossy graph', color: '#47DCCB', emotion: r[3] || '', use: r[4] || '', story: '', act: '', prop: '', dur: (defs[r[0]] && defs[r[0]].dur) || 2.6, file: 'opendevv-gl-glossy.js' });
  });
  // Tool objects and MCP tiles: families are namespaced, as their category ids can repeat utility ones ('infra').
  const fileOf = (id: string, file: string) => (((w.X3G_CATALOG || []) as any[]).find((r) => r && r[0] === id) || [])[5] || file;
  (A.tools || []).filter((t: any) => defs[t.id]).forEach((t: any) => {
    const c = (A.toolCategories || {})[t.cat] || {};
    out.push({ id: t.id, n: t.n, code: 'T' + pad(t.n, 2), name: t.name, kit: 'tool', family: 'tool:' + t.cat, familyLabel: c.label || t.cat, color: c.color || '#2F6BFF', emotion: t.emotion || '', use: t.use || '', story: '', act: '', prop: '', dur: defs[t.id].dur || 2.6, file: fileOf(t.id, 'opendevv-gl-tools.js') });
  });
  (A.mcp || []).filter((m: any) => defs[m.id]).forEach((m: any) => {
    const c = (A.mcpCategories || {})[m.cat] || {};
    out.push({ id: m.id, n: m.n, code: 'M' + pad(m.n, 2), name: m.name, kit: 'mcp', family: 'mcp:' + m.cat, familyLabel: c.label || m.cat, color: c.color || '#2F6BFF', emotion: defs[m.id].emotion || '', use: m.use || '', story: '', act: '', prop: '', dur: defs[m.id].dur || 2.6, file: 'opendevv-gl-mcp.js' });
  });
  return out.concat(IMPORTED.filter((a) => defs[a.id]));
}

/* ───────────── colour ───────────── */

export const BUCKETS: { id: string; label: string; swatch: string }[] = [
  { id: 'red', label: 'Red', swatch: '#E5484D' },
  { id: 'orange', label: 'Orange', swatch: '#F2711C' },
  { id: 'yellow', label: 'Amber', swatch: '#F5A524' },
  { id: 'green', label: 'Green', swatch: '#18A957' },
  { id: 'teal', label: 'Teal', swatch: '#12B5A5' },
  { id: 'blue', label: 'Blue', swatch: '#2F6BFF' },
  { id: 'violet', label: 'Violet', swatch: '#7C5CFF' },
  { id: 'pink', label: 'Pink', swatch: '#E45FA8' },
];

/** Hue of '#rrggbb' in degrees, and its saturation (0..1). */
export function hueOf(hex: string): { h: number; s: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return { h: 0, s: 0 };
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return { h: 0, s: 0 };
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (mx + mn) / 2;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)) };
}

/** The colour bucket of an accent colour ('grey' when unsaturated). */
export function bucketOf(hex: string): string {
  const { h, s } = hueOf(hex);
  if (s < 0.25) return 'grey';
  if (h < 12 || h >= 345) return 'red';
  if (h < 33) return 'orange';
  if (h < 55) return 'yellow';
  if (h < 150) return 'green';
  if (h < 190) return 'teal';
  if (h < 238) return 'blue';
  if (h < 290) return 'violet';
  return 'pink';
}

/* ───────────── search, similar, asset of the week ───────────── */

const words = (s: string) => (s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Every query word must appear in the asset's text (name, use, emotion, family, code, id, story, own tags). */
export function matches(a: Asset, q: string, tags: string[] = []): boolean {
  const qs = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!qs.length) return true;
  const hay = [a.name, a.use, a.emotion, a.familyLabel, a.code, a.id, a.story, a.act, a.prop, a.kit, ...tags].join(' ').toLowerCase();
  return qs.every((w) => hay.includes(w.replace(/^#/, '')));
}

/** Assets most like `a`: same family first, then shared words in name, use and emotion (Jaccard), then same colour. */
export function similar(a: Asset, all: Asset[], n = 6): Asset[] {
  const mine = new Set(words(a.name + ' ' + a.use + ' ' + a.emotion + ' ' + a.act));
  const bucket = bucketOf(a.color);
  return all
    .filter((b) => b.id !== a.id)
    .map((b) => {
      const theirs = new Set(words(b.name + ' ' + b.use + ' ' + b.emotion + ' ' + b.act));
      const inter = [...mine].filter((w) => theirs.has(w)).length;
      const union = new Set([...mine, ...theirs]).size || 1;
      const score = inter / union + (b.family === a.family ? 0.35 : 0) + (b.kit === a.kit ? 0.1 : 0) + (bucketOf(b.color) === bucket ? 0.05 : 0) + (b.act && b.act === a.act ? 0.2 : 0);
      return { b, score };
    })
    .sort((x, y) => y.score - x.score || x.b.n - y.b.n)
    .slice(0, n)
    .map((x) => x.b);
}

/** ISO 8601 week number and its year. */
export function isoWeek(date: Date): { year: number; week: number } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { year: d.getUTCFullYear(), week: Math.ceil(((d.getTime() - y0.getTime()) / 86400000 + 1) / 7) };
}

/** One asset per ISO week, the same for everybody: a seeded walk over the built-in kits. */
export function assetOfWeek(all: Asset[], date = new Date()): Asset | null {
  const pool = all.filter((a) => a.kit !== 'import');
  if (!pool.length) return null;
  const { year, week } = isoWeek(date);
  let x = (year * 53 + week) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  return pool[((x ^ (x >>> 16)) >>> 0) % pool.length];
}

/* ───────────── clips ───────────── */

export interface Clip {
  id: string;
  label: string;
  /** Agent state passed to the robot ('idle' for objects). */
  state: string;
  /** True when the emotion progress p loops 0→1; false holds p = 0 while the idle life (t) runs. */
  emotion: boolean;
  dur: number;
  hint: string;
}

/** The clips of an asset: idle life, the signature take, and for robots the agent states. */
export function clipsOf(a: Asset): Clip[] {
  const base: Clip[] = [
    { id: 'idle', label: 'Idle', state: 'idle', emotion: false, dur: 4, hint: 'Breathing and a slow look-around' },
    { id: 'signature', label: a.kit === 'robots' ? 'Signature · ' + (a.act || 'act') : 'Signature', state: a.kit === 'robots' ? 'running' : 'idle', emotion: true, dur: a.dur, hint: a.emotion || 'Its own performance' },
  ];
  if (a.kit !== 'robots') return base;
  return base.concat([
    { id: 'waiting', label: 'Waiting', state: 'waiting', emotion: false, dur: 4, hint: 'Amber halo, waiting face: needs approval' },
    { id: 'done', label: 'Done', state: 'done', emotion: false, dur: 3, hint: 'Green halo, happy face' },
    { id: 'failed', label: 'Failed', state: 'failed', emotion: false, dur: 3, hint: 'Red halo, crossed eyes, slumped' },
    { id: 'sleep', label: 'Sleep', state: 'sleep', emotion: false, dur: 4, hint: 'Dimmed eyes at rest' },
  ]);
}

/* ───────────── where OpenDevv uses an asset ───────────── */

/** Places in OpenDevv that show this asset (Extras heroes, Experts, TestPilot specialists, harness graph nodes). */
export function usedIn(id: string): string[] {
  const out: string[] = [];
  FEATURES.forEach((f) => {
    if (f.robot === id) out.push(f.label + ' (Extras hero)');
    if (f.prop === id) out.push(f.label + ' (Extras prop)');
  });
  EXPERTS.forEach((x) => { if (x.robot === id) out.push('Experts Chat · ' + x.label); });
  AGENTS.forEach((a) => { if (a.robot === id) out.push('TestPilot · ' + a.label); });
  Object.entries(ROBOT as Record<string, string>).forEach(([k, v]) => { if (v === id) out.push('AI Coding graph · ' + k + ' node'); });
  Object.entries(PROP as Record<string, string>).forEach(([k, v]) => { if (v === id) out.push('AI Coding graph · ' + k + ' prop'); });
  if (id === 'bot-orchestrator') out.push('OpenDevv home and Extras hub (default app mascot)');
  return [...new Set(out)];
}

/* ───────────── about: changelog and credits ───────────── */

export interface KitStamp { key: string; name: string; file: string; version: string; date: string; count: number; note: string }

/** Version stamps the kit files publish on window.X3G.kits. */
export function kitStamps(): KitStamp[] {
  const k = ((window as any).X3G && (window as any).X3G.kits) || {};
  return Object.keys(k).map((key) => ({ key, name: k[key].name, file: k[key].file, version: k[key].version, date: k[key].date, count: k[key].count || 0, note: k[key].note || '' }));
}

export const CHANGELOG: { date: string; title: string; items: string[] }[] = [
  { date: '2026-12-22', title: 'Health Vietnam tile', items: ['MCP server tiles 1.1.0: a tile for Health Vietnam and a Health category, 51 tiles in all'] },
  { date: '2026-12-18', title: 'Robot framing', items: ['Robots 1.1.1: the four stamp robots keep their paper in the frame and the two broom robots their broom', 'The broom rests on the floor instead of sinking under it'] },
  { date: '2026-12-17', title: 'Tool icons and MCP tiles', items: ['20 tool objects (t-) for the tools an agent calls', '50 MCP server tiles (m-) on one tile body, with the vendor mark or a monogram', 'Shared stage helpers in opendevv-gl-stage.js'] },
  { date: '2026-12-14', title: '3D Studio', items: ['Studio page with orbit preview, clips, looks, poses and exports', 'X3G engine 1.1.0: exact-size renders, camera options, post-pose hook, renderer info', 'Robots 1.1.0: expression presets (opts.face)', 'Version stamps on every kit file'] },
  { date: '2026-12-06', title: 'Glossy kit', items: ['16 gx- objects for the glossy graph style (hub, spheres, crystals, tablet, stat card, battery, radar, composer, legend, knob, constellation)'] },
  { date: 'First release', title: 'Robots, utility objects and motion', items: ['100 robots on one parametric rig with five agent states', '100 utility objects in 13 categories', 'Hand-written choreography for all 200 (opendevv-gl-motion.js)'] },
];

export const CREDITS: { what: string; who: string; licence: string; url: string }[] = [
  { what: 'Robots, utility objects, glossy objects, motion', who: 'Made in code for OpenDevv (assets/3d)', licence: 'Ships with OpenDevv; use them in the apps and docs you build with it', url: '' },
  { what: 'three.js r184 (renderer)', who: 'three.js authors', licence: 'MIT', url: 'https://github.com/mrdoob/three.js' },
  { what: 'Geist and Geist Mono (interface type)', who: 'Vercel', licence: 'SIL Open Font License 1.1', url: 'https://github.com/vercel/geist-font' },
  { what: 'glTF 2.0 and GLB (export format)', who: 'The Khronos Group', licence: 'Open standard', url: 'https://www.khronos.org/gltf/' },
  { what: 'USD / USDZ (AR export)', who: 'Pixar, Apple', licence: 'Open format (Apache 2.0 reference implementation)', url: 'https://openusd.org' },
];

/** Licence line per asset. */
export function licenceOf(a: Asset): string {
  if (a.kit === 'mcp') return `Made in code for OpenDevv (assets/3d/${a.file}). The vendor marks belong to their owners; no affiliation is implied.`;
  return a.kit === 'import'
    ? 'Your file: its own licence applies. It stays in this browser.'
    : `Made in code for OpenDevv (assets/3d/${a.file}). Use it in the apps, docs and marketing you build with OpenDevv. Rendered by three.js (MIT).`;
}
