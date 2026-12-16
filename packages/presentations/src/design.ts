/**
 * present/design.ts
 *
 * Design for decks and PDF pages, read from AIMinds' design library (app/aiminds-design.js → window.AIM_DESIGN):
 * 1,001 themes (presets) on 501 design systems. autoSel() picks a theme that fits the conversation (Tech &
 * engineering templates first: architecture review, incident review, tech talk, API launch, matched on the topic's
 * niche), and pageDesign() turns a selection into the colours, fonts and cover the PDF pages use. Everything degrades
 * to the Premium Glass system when the library has not loaded.
 */
import { allText, hash } from './brief';
import type { DesignSel, PresentSource } from './types';

const D = (): any => (window as any).AIM_DESIGN || null;

/** Topic → the Tech & engineering niche that fits it best. */
const NICHES: [RegExp, string][] = [
  [/\b(secur\w*|vulnerab\w*|auth\w*|xss|csrf|injection|taint|secret)\b/i, 'security'],
  [/\b(sql|schema|database|postgres|mongo|migration|pipeline|etl|kafka|queue)\b/i, 'data pipeline'],
  [/\b(llm|model|prompt|agent|embedding|ml|ai)\b/i, 'ML'],
  [/\b(api|endpoint|route|rest|graphql|webhook|http)\b/i, 'payments'],
  [/\b(deploy\w*|docker|kubernetes|k8s|terraform|ci|infra\w*|cloud)\b/i, 'infra'],
  [/\b(latency|perf\w*|slow|memory|cache|trace|metrics|logging)\b/i, 'observability'],
  [/\b(search|index|query|ranking)\b/i, 'search'],
  [/\b(react|component|css|frontend|mobile|ios|android|ui)\b/i, 'mobile'],
];
/** Topic → the Tech & engineering template family. */
const SUBS: [RegExp, string][] = [
  [/\b(bug|fail\w*|broke|broken|incident|error|crash\w*|regression|outage)\b/i, 'Incident review'],
  [/\b(architect\w*|structure|module|layer\w*|subsystem|design|dependenc\w*)\b/i, 'Architecture review'],
  [/\b(api|endpoint|launch|release|ship\w*)\b/i, 'API launch'],
];

/** A theme that fits the conversation. Deterministic for the same conversation, varied across conversations. */
export function autoSel(src: PresentSource): DesignSel {
  const d = D();
  if (!d) return { preset: 'premium-glass', ds: 'premium-glass' };
  const text = allText(src);
  const niche = (NICHES.find(([re]) => re.test(text)) || [null, 'platform'])[1] as string;
  const sub = (SUBS.find(([re]) => re.test(text)) || [null, 'Tech talk'])[1] as string;
  const tech: any[] = d.search('themes', '', { cat: 'Tech & engineering' }) || [];
  const tiers = [tech.filter((p) => p.sub === sub && p.niche === niche), tech.filter((p) => p.niche === niche), tech.filter((p) => p.sub === sub), tech];
  const pool = tiers.find((t) => t.length) || d.presets();
  const p = pool[hash(src.title + text.length) % pool.length];
  return { preset: p.id, ds: p.ds, anim: p.anim, layout: p.layout };
}

/** Theme name + design-system name for the wizard and the panel header. */
export function selNames(sel: DesignSel): { theme: string; system: string } {
  const d = D();
  if (!d) return { theme: 'Premium Glass', system: 'Premium Glass' };
  const r = d.resolveSel(sel);
  const sys = d.system(r.dsId || sel.ds || 'premium-glass');
  return { theme: r.p ? r.p.name : sys ? sys.name : 'Custom', system: sys ? `${sys.name} · ${sys.familyName}` : '' };
}

/** One paragraph for the prompts so copy fits the look (case, density, voice): AIM_DESIGN.promptHint. */
export function promptHint(sel: DesignSel): string {
  const d = D();
  try {
    return d && d.promptHint ? String(d.promptHint(sel) || '') : '';
  } catch {
    return '';
  }
}

/** Loads the selection's Google Fonts (display + body). */
export function ensureFonts(sel: DesignSel): Promise<void> {
  const d = D();
  try {
    const p = d && d.fonts && d.fonts.ensureFor ? d.fonts.ensureFor([sel.ds || sel.preset].filter(Boolean)) : null;
    return Promise.resolve(p).then(() => undefined, () => undefined);
  } catch {
    return Promise.resolve();
  }
}

/** What a PDF page needs from a design system. */
export interface PageDesign {
  key: string;
  name: string;
  system: string;
  dark: boolean;
  bg: string;
  bg2: string;
  surface: string;
  surface2: string;
  ink: string;
  mute: string;
  line: string;
  accent: string;
  accent2: string;
  accent3: string;
  onAccent: string;
  display: string;
  body: string;
  mono: string;
  radius: number;
  upper: boolean;
  /** Cover art (HTML, sized in cqw units) from the theme's cover layout, or '' without the library. */
  cover: string;
}

const FALLBACK: Omit<PageDesign, 'key' | 'cover'> = {
  name: 'Premium Glass',
  system: 'Premium Glass',
  dark: false,
  bg: '#F4F7FB',
  bg2: '#F4F7FB',
  surface: '#FFFFFF',
  surface2: '#EBF1F8',
  ink: '#0F1522',
  mute: '#5D6778',
  line: 'rgba(15,21,34,.08)',
  accent: '#2F6FEB',
  accent2: '#8E6CF6',
  accent3: '#F2557F',
  onAccent: '#FFFFFF',
  display: "'Instrument Serif', Georgia, serif",
  body: "Inter, 'Geist', system-ui, sans-serif",
  mono: "'Geist Mono', ui-monospace, monospace",
  radius: 18,
  upper: false,
};

const fam = (name: string, fallback: string): string => (name ? `'${name}', ${fallback}` : fallback);

/** Page tokens for a selection, with the cover drawn for this document's title. */
export function pageDesign(sel: DesignSel, cover: { title: string; eyebrow: string; subtitle: string; brand: string }): PageDesign {
  const d = D();
  const key = JSON.stringify([sel.preset, sel.ds, cover.title]);
  if (!d) return { ...FALLBACK, key, cover: '' };
  const r = d.resolveSel(sel);
  const sys = d.system(r.dsId || sel.ds || 'premium-glass') || d.system('premium-glass');
  const c = (sys && sys.c) || {};
  let art = '';
  try {
    const p = r.p || { ds: sys.id, sample: {} };
    art = String(d.coverHTML(p, { title: cover.title, eyebrow: cover.eyebrow, subtitle: cover.subtitle, brand: cover.brand }, { ds: sys.id, layout: sel.layout || r.layout || (sys.covers || [])[0] }) || '');
  } catch {
    art = '';
  }
  return {
    key,
    name: r.p ? r.p.name : sys.name,
    system: sys.name,
    dark: sys.mode === 'dark',
    bg: c.bg || FALLBACK.bg,
    bg2: c.bg2 || c.bg || FALLBACK.bg2,
    surface: c.surface || FALLBACK.surface,
    surface2: c.surface2 || FALLBACK.surface2,
    ink: c.ink || FALLBACK.ink,
    mute: c.mute || FALLBACK.mute,
    line: c.line || FALLBACK.line,
    accent: c.accent || FALLBACK.accent,
    accent2: c.accent2 || c.accent || FALLBACK.accent2,
    accent3: c.accent3 || c.accent2 || FALLBACK.accent3,
    onAccent: c.onAccent || '#FFFFFF',
    display: fam(sys.font && sys.font.display, "Georgia, serif"),
    body: fam(sys.font && sys.font.body, 'system-ui, sans-serif'),
    mono: fam(sys.font && sys.font.mono, 'ui-monospace, monospace'),
    radius: Math.max(6, Math.min(28, Number(sys.radius) || 16)),
    upper: !!sys.upper,
    cover: art,
  };
}

/** Deck slides themed with a selection (AIM_DESIGN.applyDeck), or as written without the library. */
export function themeDeck<T>(slides: T[], sel: DesignSel): T[] {
  const d = D();
  try {
    return d && (sel.preset || sel.ds) ? (d.applyDeck(slides, sel) as T[]) : slides;
  } catch {
    return slides;
  }
}
