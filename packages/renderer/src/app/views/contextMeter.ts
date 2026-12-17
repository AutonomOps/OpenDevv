/**
 * opendevv/app/views/contextMeter.ts
 *
 * The context meter measured against the window of the connected model. The classic view (classic/panels.ts) divides
 * by the 200K default; on the OpenDevv page this section replaces its `ctx` value with the same ring, percentage,
 * label and legend computed from modelProfile(runSettings), so an 8K to 64K local model shows its real fill. It also
 * lists each instruction file the run read, with its size.
 */
import { modelProfile } from '../../../../harness/src/context/profile';
import { tok } from '../../classic/format';
import type { ViewCtx } from './ctx';

const ORDER: [key: string, label: string, color: string][] = [
  ['system', 'System prompt', 'var(--ctx-system)'],
  ['instructions', 'Instructions', 'var(--ctx-skills)'],
  ['tools', 'Tool schemas', 'var(--ctx-tools)'],
  ['history', 'Conversation', 'var(--ctx-history)'],
  ['files', 'Files & tool results', 'var(--ctx-recall)'],
];

/** "200k", "128k" (128000 or 131072 tokens), "64k" (64000 or 65536), "1M". Only window sizes that are a multiple of
 * 4096 count in binary thousands: 128000 is 125 x 1024 but means 128k. */
export const windowLabel = (window: number) =>
  window >= 1e6
    ? +(window / 1e6).toFixed(1) + 'M'
    : (window % 4096 === 0 ? window / 1024 : Math.round(window / 1000)) + 'k';

const chars = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString('en-US')} chars`;

/**
 * The instruction files a run read (AGENTS.md and the others in harness/src/context/instructions.ts), with each
 * file's size and how much of it reached the prompt.
 */
export function instructionRows(files: unknown) {
  if (!Array.isArray(files)) return [];
  return files.map((f: any, i: number) => {
    const size = Number(f.size) || 0;
    const used = Number(f.used) || 0;
    const detail = f.note === 'duplicate' ? ' · repeats an earlier file' : f.note === 'truncated' ? ` · ${chars(used)} used` : '';
    return { key: String(f.path || i), path: String(f.path || ''), size: chars(size) + detail, fg: f.note ? 'var(--text-3)' : 'var(--text-1)' };
  });
}

/** The classic meter's values for run `r`, measured against `window` tokens, and the instruction files it read. */
export function contextMeterView(r: any, window: number) {
  const parts = (r && r.context && r.context.parts) || null;
  const files = instructionRows(r && r.instructions);
  if (!parts) return { has: false, ring: 'conic-gradient(var(--surface-control) 0 100%)', pct: '0%', label: '—', legend: [], files, hasFiles: files.length > 0 };
  let total = ORDER.reduce((n, [k]) => n + Math.max(0, parts[k] || 0), 0);
  const scale = r.context.actual ? r.context.actual / Math.max(1, total) : 1;
  total = r.context.actual || total;
  // A prompt larger than a small window would draw past the ring, so every stop stays within 100%.
  const at = (tokens: number) => Math.min(100, (tokens / window) * 100).toFixed(2) + '%';
  let acc = 0;
  const segs: string[] = [];
  for (const [k, , color] of ORDER) {
    const from = at(acc);
    acc += Math.max(0, parts[k] || 0) * scale;
    segs.push(`${color} ${from} ${at(acc)}`);
  }
  segs.push(`var(--surface-control) ${at(acc)} 100%`);
  return {
    has: true,
    ring: `conic-gradient(${segs.join(', ')})`,
    pct: Math.min(100, (total / window) * 100).toFixed(1) + '%',
    label: tok(total) + ' / ' + windowLabel(window),
    legend: ORDER.map(([key, label, color]) => ({ key, label, color, value: tok(Math.max(0, parts[key] || 0) * scale) })),
    files,
    hasFiles: files.length > 0,
  };
}

/** Replaces the classic meter value on the OpenDevv page with one measured against the connected model's window. */
export function contextMeterSection(ctx: ViewCtx): void {
  const { st, s, out } = ctx;
  const settings = st.runSettings ? st.runSettings() : st.settings;
  out.ctx = contextMeterView(s && s.run, modelProfile(settings).window);
}
