/**
 * present/summary.ts
 *
 * Quick PDF: the model writes a structured summary of the conversation (JSON: abstract, key facts, sections with
 * paragraphs / bullets / a table / a callout / a code snippet / cited files, risks, next steps). normalizeSummary()
 * makes any near-miss reply usable, and paginate() packs it onto A4 pages (794 × 1123 CSS px) for SummaryPage.tsx.
 *
 * Pagination estimates block heights from text length and the page's measure (≈ 92 characters per line at 13.5 px),
 * keeps a heading on the same page as the block after it, splits long paragraphs, lists and tables, and leaves a
 * safety margin; each page also clips overflow, so an estimate that runs long never spills into the next page.
 */
import { ask } from '../../extras/src/ai';
import { parseJSON } from '../../harness/src/json';
import { briefOf } from './brief';
import type { PageBlock, PageModel, PresentSource, PresentVisual, SummaryDoc, SummarySection } from './types';

/** Page geometry shared with SummaryPage.tsx (CSS px; A4 at 96 dpi). */
export const PAGE = { w: 794, h: 1123, padX: 64, padTop: 56, padBottom: 52, head: 40, foot: 34 };
/** Height available to blocks on a body page, with a 4% safety margin. */
const BODY_H = Math.floor((PAGE.h - PAGE.padTop - PAGE.padBottom - PAGE.head - PAGE.foot) * 0.96);

export function summarySystem(src: PresentSource, designHint = ''): string {
  return [
    `You write the structured summary of ${src.kind === 'askcode' ? 'a question-and-answer session about a codebase' : `a conversation with the ${src.who || 'expert'}`} as a short report for engineers and their leads.`,
    `Return minified JSON only, no fence: {"title":s,"subtitle":s,"audience":s,"abstract":s,"keyFacts":[{"label":s,"value":s,"note":s}],"sections":[{"heading":s,"paragraphs":[s],"bullets":[s],"table":{"columns":[s],"rows":[[s]]}|null,"callout":{"label":s,"text":s}|null,"code":{"lang":s,"text":s}|null,"cites":["path:line"]}],"risks":[s],"nextSteps":[s]}`,
    'Rules: abstract is 2–3 sentences. 3–4 keyFacts whose values are short (a number, a name or a few words) and come from the material. 4–6 sections, each with one or two short paragraphs or 3–6 bullets; add a table, callout or code snippet (under 14 lines) only where it helps. cites lists the path:line references the section rests on, exactly as written in the material. 2–4 risks or open questions and 3–5 concrete next steps.',
    'Use only facts from the material; never invent files, functions or numbers. Plain sentences: no Markdown, no emoji. Sentence-case headings.',
    designHint,
  ]
    .filter(Boolean)
    .join('\n');
}

const str = (v: any, max = 2000): string => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .trim()
  .slice(0, max);
const strs = (v: any, n: number, max = 600): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map((x) => str(typeof x === 'object' && x ? x.text || x.title || x.label || '' : x, max)).filter(Boolean).slice(0, n);

/** Reads the model's reply into a SummaryDoc, or null when nothing usable came back. */
export function normalizeSummary(o: any, fallbackTitle: string): SummaryDoc | null {
  if (!o || typeof o !== 'object') return null;
  const root = o.summary && typeof o.summary === 'object' ? o.summary : o.report && typeof o.report === 'object' ? o.report : o;
  const secs: SummarySection[] = (Array.isArray(root.sections) ? root.sections : [])
    .filter((s: any) => s && typeof s === 'object')
    .map((s: any): SummarySection => {
      const t = s.table && typeof s.table === 'object' && Array.isArray(s.table.rows) ? s.table : null;
      const columns = t ? strs(t.columns || t.headers, 6, 60) : [];
      const rows = t ? (t.rows as any[]).filter(Array.isArray).map((r: any[]) => r.slice(0, Math.max(columns.length, 1)).map((c) => str(c, 160))).slice(0, 24) : [];
      const c = s.callout && typeof s.callout === 'object' ? s.callout : typeof s.callout === 'string' ? { label: 'Note', text: s.callout } : null;
      const code = s.code && typeof s.code === 'object' && str(s.code.text, 4000) ? { lang: str(s.code.lang || s.code.language, 20) || 'text', text: String(s.code.text).split('\n').slice(0, 18).join('\n') } : null;
      return {
        heading: str(s.heading || s.title, 120) || 'Section',
        paragraphs: strs(s.paragraphs || s.text || s.body, 3, 1600),
        bullets: strs(s.bullets || s.points, 8, 320),
        table: columns.length && rows.length ? { columns, rows } : null,
        callout: c && str(c.text) ? { label: str(c.label, 40) || 'Note', text: str(c.text, 600) } : null,
        code,
        cites: strs(s.cites || s.citations || s.files, 8, 120),
      };
    })
    .filter((s: SummarySection) => s.paragraphs.length || s.bullets.length || s.table || s.callout || s.code)
    .slice(0, 8);
  const abstract = str(root.abstract || root.summary || root.overview, 1200);
  if (!secs.length && !abstract) return null;
  return {
    title: str(root.title, 140) || fallbackTitle,
    subtitle: str(root.subtitle, 200),
    audience: str(root.audience, 120),
    abstract,
    keyFacts: (Array.isArray(root.keyFacts) ? root.keyFacts : Array.isArray(root.facts) ? root.facts : [])
      .filter((f: any) => f && typeof f === 'object' && str(f.value))
      .map((f: any) => ({ label: str(f.label, 60), value: str(f.value, 28), note: str(f.note, 120) }))
      .slice(0, 4),
    sections: secs,
    risks: strs(root.risks || root.openQuestions, 5, 320),
    nextSteps: strs(root.nextSteps || root.next, 6, 320),
  };
}

export interface SummaryResult extends SummaryDoc {
  model: string;
  ms: number;
  cost: number | null;
}

/** Writes the summary with one retry on an unreadable reply. */
export async function makeSummary(src: PresentSource, o: { signal?: AbortSignal; onStatus?: (s: string) => void; designHint?: string } = {}): Promise<SummaryResult> {
  const system = summarySystem(src, o.designHint);
  const prompt = briefOf(src, 15000);
  let cost = 0;
  let ms = 0;
  const run = async (maxTokens: number, extra = '') => {
    const r = await ask({ system: system + extra, prompt, maxTokens, signal: o.signal, onRetry: o.onStatus });
    cost += r.cost || 0;
    ms += r.ms;
    let parsed: any = null;
    try {
      parsed = parseJSON(r.text);
    } catch {
      parsed = null;
    }
    return { doc: normalizeSummary(parsed, src.title), model: r.model };
  };
  let out = await run(7000);
  if (!out.doc) {
    o.onStatus && o.onStatus('The first reply could not be read; asking again for a shorter summary…');
    out = await run(5000, '\nKeep it short: 4 sections, no tables, no code.');
  }
  if (!out.doc) throw new Error("The model's reply could not be read as a summary. Try again.");
  return { ...out.doc, model: out.model, ms, cost: cost || null };
}

/* ───────────── pagination ───────────── */

const lines = (chars: number, perLine: number): number => Math.max(1, Math.ceil(chars / perLine));

/** Estimated rendered height of a block in CSS px (matches the type sizes in SummaryPage.tsx). */
export function heightOf(b: PageBlock): number {
  switch (b.t) {
    case 'h':
      return 62;
    case 'p':
      return lines(b.text.length, 90) * 22 + 12;
    case 'ul':
      return b.items.reduce((s, it) => s + lines(it.length, 84) * 22 + 6, 10);
    case 'table': {
      const per = Math.max(10, Math.floor(84 / Math.max(1, b.columns.length)));
      return 40 + b.rows.reduce((s, r) => s + Math.max(...r.map((c) => lines(c.length, per))) * 19 + 14, 0) + 14;
    }
    case 'callout':
      return lines(b.text.length, 82) * 21 + 58;
    case 'code':
      return Math.min(18, b.text.split('\n').length) * 17 + 48;
    case 'cites':
      return 34 + Math.ceil(b.items.length / 3) * 28;
    case 'visual':
      return 420;
    case 'list':
      return 52 + b.items.reduce((s, it) => s + lines(it.length, 78) * 21 + 10, 0);
  }
}

/** Long paragraphs split at sentence ends so a page never has to hold more than about a third of a page of prose. */
function splitText(t: string, max = 900): string[] {
  if (t.length <= max) return [t];
  const out: string[] = [];
  let cur = '';
  for (const s of t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t]) {
    if ((cur + s).length > max && cur) out.push(cur.trim()), (cur = '');
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const chunks = <T>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** The body blocks of the summary in reading order, with up to two conversation visuals placed after sections 1 and 3. */
export function bodyBlocks(doc: SummaryDoc, visuals: PresentVisual[]): PageBlock[] {
  const vis = visuals.filter((v) => v.spec && typeof v.spec === 'object' && v.spec.type && !/^slide\./.test(String(v.spec.type))).slice(-2);
  const out: PageBlock[] = [];
  doc.sections.forEach((s, i) => {
    out.push({ t: 'h', text: s.heading, n: i + 1 });
    s.paragraphs.forEach((p) => splitText(p).forEach((x) => out.push({ t: 'p', text: x })));
    chunks(s.bullets, 6).forEach((items) => out.push({ t: 'ul', items }));
    if (s.table) chunks(s.table.rows, 12).forEach((rows) => out.push({ t: 'table', columns: s.table!.columns, rows }));
    if (s.callout) out.push({ t: 'callout', label: s.callout.label, text: s.callout.text });
    if (s.code) out.push({ t: 'code', lang: s.code.lang, text: s.code.text });
    if (s.cites.length) out.push({ t: 'cites', items: s.cites });
    const v = i === 0 ? vis[0] : i === 2 ? vis[1] : undefined;
    if (v) out.push({ t: 'visual', name: v.name, spec: v.spec });
  });
  if (vis[1] && doc.sections.length < 3) out.push({ t: 'visual', name: vis[1].name, spec: vis[1].spec });
  if (doc.risks.length) out.push({ t: 'list', title: 'Risks and open questions', items: doc.risks, tone: 'risk' });
  if (doc.nextSteps.length) out.push({ t: 'list', title: 'Next steps', items: doc.nextSteps, tone: 'next' });
  return out;
}

/** Cover page first, then body pages packed greedily; a heading always travels with the block after it. */
export function paginate(doc: SummaryDoc, visuals: PresentVisual[]): PageModel[] {
  const pages: PageModel[] = [{ kind: 'cover', blocks: [] }];
  const blocks = bodyBlocks(doc, visuals);
  let cur: PageModel = { kind: 'body', blocks: [] };
  let used = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const h = heightOf(b);
    const need = b.t === 'h' && blocks[i + 1] ? h + Math.min(heightOf(blocks[i + 1]), 180) : h;
    if (used + need > BODY_H && cur.blocks.length) {
      pages.push(cur);
      cur = { kind: 'body', blocks: [] };
      used = 0;
    }
    cur.blocks.push(b);
    used += h + 14; // block gap
  }
  if (cur.blocks.length) pages.push(cur);
  return pages;
}
