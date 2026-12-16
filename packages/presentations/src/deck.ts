/**
 * present/deck.ts
 *
 * Quick PPT: turns a conversation into a deck of AIMinds slide specs. This is the AIMinds Slides studio generator
 * (app/aiminds-engine.js → slides()) rewritten in TypeScript on OpenDevv's model connection (src/extras/ai.ts):
 *   - the same 18 slide archetypes and spec contract (SLIDE_TYPES), one theme per deck and rotating colour voices;
 *   - the same strategy: minified JSON with room for ten rich slides, tolerant parsing that repairs a cut-off reply,
 *     then one shorter retry before giving up;
 *   - two additions for code: the brief is the conversation (brief.ts), and the graph widgets the conversation already
 *     showed become real data slides (slide.visual), so the numbers on them come from the graph, not the model.
 */
import { ask } from '../../extras/src/ai';
import { parseJSON } from '../../harness/src/json';
import { briefOf, hash } from './brief';
import type { Deck, PresentSource, PresentVisual, SlideSpec } from './types';

/** Slide archetypes of the AIMinds runtime and their data, exactly as the Slides studio prompts them. */
export const SLIDE_TYPES =
  'slide.title {eyebrow,title,subtitle,data:{layout:"center"|"left"|"split",meta,mark}} · slide.agenda {title,data:{items:[s]}} · slide.bullets {title,data:{bullets:[s],aside:{label,value,note}}} · slide.twocol {title,data:{left:{h,items},right:{h,items}}} · slide.bignum {title,data:{value,label,context}} · slide.statgrid {title,data:{stats:[{value,label}]}} · slide.visual {title,data:{layout:"right"|"full",takeaways:[s],visual:{any chat visual type, e.g. bar, timeline, steps, flow, compare, matrix, roadmap, tree, sequence, data:{…}}}} · slide.kpis {title,data:{items:[{label,value,delta,trend:[n]}]}} · slide.roadmap {title,data:{items:[{when,title,text,done}]}} · slide.process {title,data:{steps:[{title,text}]}} · slide.swot {title,data:{s:[s],w:[s],o:[s],t:[s]}} · slide.market {title,data:{tam:{value,label},sam:{value,label},som:{value,label},note}} · slide.compare {title,data:{columns:[s],rows:[[s|bool]],highlight}} · slide.case {title,data:{client,challenge,solution,result:{value,label},quote,by}} · slide.glow {eyebrow,data:{value,delta,deltaLabel,arcLabel,arcValue,points:[s]}} · slide.grid4 {title,data:{cells:[{h,items}]}} · slide.quote {data:{quote,by,role}} · slide.closing {title,subtitle,data:{cta}}';

/** Every archetype name in SLIDE_TYPES, plus the design-system cover AIM_DESIGN.applyDeck may swap in. */
export const KNOWN = new Set([...SLIDE_TYPES.matchAll(/slide\.[a-z0-9]+/g)].map((m) => m[0]).concat('slide.cover'));
export const THEMES = ['glass', 'ocean', 'paper', 'ink', 'candy'];
export const VOICES = ['violet', 'rose', 'azure', 'sky', 'ocean', 'magenta', 'lime', 'amber'];

/** The system prompt: the AIMinds contract plus the rules that keep a code deck honest. */
export function deckSystem(src: PresentSource, designHint = ''): string {
  return [
    `You design presentations from blocks. Return JSON only: {"title": string, "slides": [spec]} with 7–10 slides; at least two carry a data visual (slide.visual, slide.kpis or slide.glow). Spec types:\n${SLIDE_TYPES}.`,
    `Every spec also has "theme" (one for the deck: ${THEMES.join(', ')}) and "voice" (vary: ${VOICES.join(', ')}). Title case slide titles. For data inside slide.visual use a chat visual type (bar, hbar, line, donut, stats, kpi, timeline, steps, flow, funnel, compare, matrix, roadmap, tree, layers, sequence, filetree, api, code or diff) with values taken from the brief.`,
    `This deck presents ${src.kind === 'askcode' ? 'answers about a codebase' : 'an expert conversation'} to engineers and their leads. Use only facts in the brief: never invent files, functions, numbers or results, and label any estimate as illustrative. Name files as path:line where a point rests on one. Open with slide.title and end with slide.closing whose cta is the clearest next step.`,
    designHint,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/* ───────────── normalisation (models drift from the contract; the runtime must still get valid specs) ───────────── */

const MD = (s: string): string =>
  s
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

/** Strings lose Markdown; one-key objects such as {text:"…"} in lists become strings; nested visual specs stay as written. */
function tidy(v: any, depth = 0): any {
  if (typeof v === 'string') return MD(v);
  if (Array.isArray(v))
    return v.map((x) => {
      if (x && typeof x === 'object' && !Array.isArray(x)) {
        const keys = Object.keys(x);
        const one = keys.length === 1 ? x[keys[0]] : undefined;
        if (typeof one === 'string' && /^(text|label|title|item|value|name)$/.test(keys[0])) return MD(one);
      }
      return tidy(x, depth + 1);
    });
  if (v && typeof v === 'object' && depth < 6) {
    const o: any = {};
    for (const k of Object.keys(v)) o[k] = k === 'visual' ? v[k] : tidy(v[k], depth + 1);
    return o;
  }
  return v;
}

/** An unknown archetype becomes slide.bullets carrying whatever list or text it had, so nothing renders blank. */
function coerce(s: SlideSpec): SlideSpec {
  if (KNOWN.has(s.type)) return s;
  const d = s.data || {};
  const list = d.bullets || d.items || d.points || d.steps || d.takeaways;
  const bullets = Array.isArray(list) ? list.map((x: any) => (typeof x === 'string' ? x : x && (x.title || x.text || x.label || x.h) ? [x.title || x.h || x.label, x.text].filter(Boolean).join(': ') : JSON.stringify(x))) : [d.text || d.body || s.subtitle || ''].filter(Boolean);
  return { ...s, type: 'slide.bullets', data: { bullets: bullets.slice(0, 7) } };
}

/** Reads whatever deck shape the model returned: {slides}, {deck:{slides}}, a bare array, or slides keyed by number. */
export function normalizeDeck(o: any): Deck | null {
  if (!o || typeof o !== 'object') return null;
  const box: any = Array.isArray(o) ? { slides: o } : o.slides ? o : o.deck || o.presentation || o.data || null;
  let list: any = box && box.slides;
  if (list && !Array.isArray(list) && typeof list === 'object') list = Object.values(list);
  if (!Array.isArray(list)) return null;
  const slides: SlideSpec[] = list
    .filter((x: any) => x && typeof x === 'object')
    .map((x: any) => {
      const data = x.data && typeof x.data === 'object' && !Array.isArray(x.data) ? { ...x.data } : {};
      const top: any = {};
      // models sometimes nest title, subtitle and eyebrow inside data; the blocks read them from the top level
      for (const k of ['title', 'subtitle', 'eyebrow']) if (x[k] == null && typeof data[k] === 'string') (top[k] = data[k]), delete data[k];
      const raw = String(x.type || x.kind || 'slide.bullets').trim();
      const type = /^slide\./.test(raw) ? raw : `slide.${raw.replace(/^slides?[-_ ]?/, '')}`;
      const out: SlideSpec = { ...x, ...top, type, data: tidy(data) };
      for (const k of ['title', 'subtitle', 'eyebrow']) if (typeof out[k] === 'string') out[k] = MD(out[k]);
      return coerce(out);
    });
  if (!slides.length) return null;
  return { title: MD(String((box && box.title) || o.title || slides[0].title || 'Deck')), slides };
}

const titleCase = (s: string): string => s.replace(/\b([a-z])([a-z]*)/g, (m, a: string, b: string) => (/^(a|an|the|and|or|of|in|on|to|for|by|with|at|vs)$/.test(m) ? m : a.toUpperCase() + b));

/** One theme for the deck, voices rotated so neighbours never share a colour, a title first and a closing last. */
export function styleDeck(d: Deck, seed: string): Deck {
  const given = d.slides.map((s) => s.theme).find((t): t is string => !!t && THEMES.includes(t));
  const theme = given || THEMES[hash(seed) % THEMES.length];
  let v = hash(seed + ':voice') % VOICES.length;
  const slides: SlideSpec[] = [];
  for (const s of d.slides) {
    const prev = slides[slides.length - 1];
    const voice = s.voice && VOICES.includes(s.voice) && (!prev || prev.voice !== s.voice) ? s.voice : VOICES[v++ % VOICES.length];
    slides.push({ ...s, theme, voice });
  }
  if (slides[0] && slides[0].type !== 'slide.title' && slides[0].type !== 'slide.cover')
    slides.unshift({ type: 'slide.title', title: d.title, subtitle: '', theme, voice: VOICES[v++ % VOICES.length], data: { layout: 'center' } });
  const last = slides[slides.length - 1];
  if (last && last.type !== 'slide.closing') slides.push({ type: 'slide.closing', title: 'Thank You', subtitle: d.title, theme, voice: VOICES[v % VOICES.length], data: { cta: 'Questions?' } });
  return { ...d, slides };
}

/** The conversation's own visuals as data slides (the newest `max`), placed before the closing slide. */
export function withVisuals(d: Deck, vis: PresentVisual[], max = 3): { deck: Deck; added: number } {
  const pick = vis.filter((x) => x.spec && typeof x.spec === 'object' && x.spec.type && !/^slide\./.test(String(x.spec.type))).slice(-max);
  if (!pick.length) return { deck: d, added: 0 };
  const theme = (d.slides[0] && d.slides[0].theme) || 'glass';
  const extra: SlideSpec[] = pick.map((x, i) => {
    const note = String(x.spec.subtitle || x.spec.note || '').trim();
    return {
      type: 'slide.visual',
      title: titleCase(String(x.spec.title || x.name).slice(0, 70)),
      theme,
      voice: x.spec.voice || VOICES[(i + 3) % VOICES.length],
      data: { layout: note ? 'right' : 'full', takeaways: note ? [note, 'From the OpenDevv-Graph code graph'] : [], visual: x.spec },
    };
  });
  const slides = d.slides.slice();
  const at = slides.length && slides[slides.length - 1].type === 'slide.closing' ? slides.length - 1 : slides.length;
  slides.splice(at, 0, ...extra);
  return { deck: { ...d, slides }, added: extra.length };
}

export interface DeckResult extends Deck {
  model: string;
  ms: number;
  cost: number | null;
}

/** Writes the deck: one call with room for ten rich slides, then a shorter retry when the reply could not be read. */
export async function makeDeck(src: PresentSource, o: { signal?: AbortSignal; onStatus?: (s: string) => void; designHint?: string } = {}): Promise<DeckResult> {
  const system = deckSystem(src, o.designHint);
  const prompt = briefOf(src);
  let cost = 0;
  let ms = 0;
  const run = async (extra: string, maxTokens: number) => {
    const r = await ask({ system: system + extra, prompt, maxTokens, signal: o.signal, onRetry: o.onStatus });
    cost += r.cost || 0;
    ms += r.ms;
    let parsed: any = null;
    try {
      parsed = parseJSON(r.text);
    } catch {
      parsed = null;
    }
    return { deck: normalizeDeck(parsed), model: r.model };
  };
  let out = await run('\nReply with minified JSON only (no markdown fence, no comments). Keep bullets under 14 words.', 12000);
  if (!out.deck || out.deck.slides.length < 3) {
    o.onStatus && o.onStatus('The first reply was not a deck; asking again for a shorter one…');
    out = await run('\nReply with minified JSON only. Exactly 7 slides, short text, at most one data visual.', 9000);
  }
  if (!out.deck) throw new Error("The model's reply could not be read as a deck, even after repair. Try again.");
  return { ...out.deck, model: out.model, ms, cost: cost || null };
}
