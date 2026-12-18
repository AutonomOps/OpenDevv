/**
 * opendevv/app/views/transcript.ts
 *
 * Normal or Verbose tool rows in the session transcript. Normal is the classic row: one line per call that opens on a
 * click, with the output cut at 3000 characters and the diff shown in its place. Verbose opens the latest request's
 * last VERBOSE_OPEN calls with their arguments and output (the diff too); any other row opens the same way on a click,
 * and a row closed by hand stays closed until it is opened again. Arguments and output are cut at ARGS_CAP and
 * OUTPUT_CAP characters, file text the diff already shows is left out of the arguments, and a row's values are kept
 * per block until the call changes, so a long session costs no more per render than its open rows. The choice is the
 * 'transcript' setting, so it lasts across reloads. Runs after toolRows, which adds the facts and links.
 */
import { rowsFor } from '../../classic/diffs';
import { argsText } from '../toolDetail';
import type { ViewCtx } from './ctx';

export type TranscriptMode = 'normal' | 'verbose';

/** The transcript detail the settings ask for; anything but 'verbose' reads as normal. */
export const transcriptMode = (es?: any): TranscriptMode => (es && es.transcript === 'verbose' ? 'verbose' : 'normal');

/** Lines of a diff a row shows, the same cap as the classic row. */
const DIFF_ROWS = 300;

/** Calls Verbose opens without a click: the last ones of the latest request. */
export const VERBOSE_OPEN = 20;

/** Characters of arguments a Verbose row shows; the rest is counted. */
export const ARGS_CAP = 3000;

/** Characters of output a Verbose row shows. It is above the harness's own 4000-character cut for a finished call,
 * so only long error messages lose their end. */
export const OUTPUT_CAP = 6000;

/** Arguments that hold file text, which the diff shows when the row has one. */
const DIFF_ARGS = ['content', 'patch', 'old_string', 'new_string', 'edits'];

/** `text` cut at `n` characters, with a line that counts what was left out. */
export const capText = (text: string, n: number): string =>
  text.length <= n ? text : text.slice(0, n) + '\n… ' + (text.length - n).toLocaleString('en-US') + ' more characters';

/** The arguments to list: with the diff shown, file text gives way to a pointer to it. */
const argsShown = (input: any, diffShown: boolean) => {
  if (!diffShown || !input || typeof input !== 'object' || Array.isArray(input)) return input;
  const keys = DIFF_ARGS.filter((k) => input[k] != null);
  if (!keys.length) return input;
  const shown = { ...input };
  for (const k of keys) shown[k] = 'in the diff below';
  return shown;
};

/** A Verbose row's values per block, reused while the call, its diff and its open state stay the same. */
const memo = new WeakMap<object, { open: boolean; state: any; input: any; output: any; diff: any; vals: any }>();

/**
 * Verbose values for one tool row: open when the person opened it, or by default (`byDefault`) unless they closed it,
 * with its arguments and output cut at the caps. The run_in_preview script is one of the arguments, so it is not
 * repeated as a separate block.
 */
export function verboseRow(st: any, b: any, vb: any, byDefault = true): void {
  const set = st.ui.expanded[b.id];
  const open = set === true || (set !== false && byDefault);
  const m = memo.get(b);
  let vals = m && m.open === open && m.state === b.state && m.input === b.input && m.output === b.output && m.diff === b.diff ? m.vals : null;
  if (!vals) {
    const diffShown = open && !!b.diff;
    const args = open ? capText(argsText(argsShown(b.input, diffShown)), ARGS_CAP) : '';
    const output = open ? capText(String(b.output || ''), OUTPUT_CAP) : '';
    vals = {
      expanded: open,
      hasArgs: !!args,
      args,
      hasScript: false,
      script: '',
      hasDiff: diffShown,
      diffRows: diffShown ? rowsFor(b.id, b.diff.before, b.diff.after, DIFF_ROWS) : [],
      hasOutput: !!output,
      hasOutLabel: !!output,
      output,
    };
    memo.set(b, { open, state: b.state, input: b.input, output: b.output, diff: b.diff, vals });
  }
  Object.assign(vb, vals, {
    onToggle: () => {
      st.ui.expanded[b.id] = !open;
      st.changed();
    },
  });
}

/** The Normal/Verbose toggle in the transcript header, and Verbose rows when it is on. */
export function transcriptSection(ctx: ViewCtx): void {
  const { st, s, out } = ctx;
  const verbose = transcriptMode(st.es) === 'verbose';
  out.verbosePressed = verbose;
  out.verboseTitle = verbose
    ? 'Verbose: every tool call shows its full arguments and output. Click for one line per call'
    : 'Normal: one line per tool call. Click to show every call with its full arguments and output';
  out.verboseBg = verbose ? 'var(--e-blue-soft)' : 'var(--e-card)';
  out.verboseFg = verbose ? 'var(--e-blue-ink)' : 'var(--e-text-2)';
  out.verboseLine = verbose ? 'transparent' : 'var(--e-line)';
  out.onVerbose = () => st.setE('transcript', verbose ? 'normal' : 'verbose');
  if (!s || !verbose) return;
  const rows: any[] = out.blocks || [];
  const blocks: any[] = s.blocks || [];
  // the latest request's last VERBOSE_OPEN calls open without a click
  const byDefault = new Set<string>();
  for (let i = blocks.length - 1; i >= 0 && byDefault.size < VERBOSE_OPEN; i--) {
    if (blocks[i].type === 'user') break;
    if (blocks[i].type === 'tool') byDefault.add(blocks[i].id);
  }
  blocks.forEach((b: any, i: number) => {
    if (b.type !== 'tool' || !rows[i]) return;
    const on = byDefault.has(b.id);
    // a row neither open by default nor opened by hand keeps the classic closed row
    if (on || st.ui.expanded[b.id] === true) verboseRow(st, b, rows[i], on);
  });
}
