/**
 * packages/harness/src/tools/previewReport.ts
 *
 * What check_preview and run_in_preview hand back from the preview (workspaces/src/preview.ts PreviewHost): the page's
 * console errors and warnings, and apart from them the dialogs the page opened, so a page's console.warn cannot pass
 * for a dialog. A line that repeats is listed once with its count, and the lists are capped, errors first, with a
 * line that counts what was left out. Each report takes what came after the previous one (takeUnread), so what a page
 * does after a script returned, such as a dialog a timer opens, is reported once, by the next report.
 */
import { dialogText, type PreviewDialog, type PreviewMissing } from '../../../workspaces/src/preview';

/** Console lines one run_in_preview script returns at most; a script in a loop can log thousands. */
export const CONSOLE_LINES = 20;
/** Distinct dialog lines check_preview or run_in_preview returns at most. */
export const DIALOG_LINES = 10;

type Entry = { level: string; text: string; seq?: number };
/** What a report reads from the preview host: its entries, their sequence count, and its report cursor. */
type Host = { logs: Entry[]; dialogs: PreviewDialog[]; seq: number; reported: number };
/** Console entries and dialogs that no report has included yet, and how many more of them the host no longer holds. */
export type Unread = { logs: Entry[]; dialogs: PreviewDialog[]; dropped: number };

/**
 * `lines` with each repeat counted once ("text ×3"), in the order they first appeared, at most `max` of them. Lines
 * starting with "error:" are kept first, then a last line counts the ones left out.
 */
export function capLines(lines: string[], max: number, noun = 'lines'): string[] {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) || 0) + 1);
  const all = [...counts].map(([line, n]) => ({ line, n, error: /^error:/i.test(line) }));
  const keep = new Set([...all.filter((l) => l.error), ...all.filter((l) => !l.error)].slice(0, max));
  const out = all.filter((l) => keep.has(l)).map((l) => (l.n > 1 ? `${l.line} ×${l.n}` : l.line));
  const cut = all.filter((l) => !keep.has(l));
  const left = cut.reduce((n, l) => n + l.n, 0);
  if (left) {
    const errors = cut.filter((l) => l.error).reduce((n, l) => n + l.n, 0);
    out.push(`… ${left} more ${noun} not shown${errors ? `, ${errors} of them errors` : ''}`);
  }
  return out;
}

/** The line that says how many console entries and dialogs the host no longer held when they were to be reported. */
const droppedLine = (n: number) => (n === 1 ? '… 1 earlier entry was dropped before it could be read' : `… ${n} earlier entries were dropped before they could be read`);

const dialogLines = (dialogs: PreviewDialog[]) => (dialogs.length ? { dialogs: capLines(dialogs.map(dialogText), DIALOG_LINES, 'dialogs') } : {});

/**
 * The console entries and dialogs after the host's report cursor up to sequence number `end`, with the cursor moved
 * to `end`. `dropped` counts the entries in that range the host no longer holds: every console entry and dialog takes
 * a sequence number, and the host keeps its last 300 of each kind, so a script that logs more loses its first ones,
 * and a reload clears the page it replaced.
 */
export function takeUnread(host: Host, end = host.seq): Unread {
  const from = host.reported;
  const logs = host.logs.filter((l) => (l.seq ?? 0) > from && (l.seq ?? 0) <= end);
  const dialogs = host.dialogs.filter((d) => d.seq > from && d.seq <= end);
  host.reported = Math.max(from, end);
  return { logs, dialogs, dropped: Math.max(0, end - from - logs.length - dialogs.length) };
}

/** Errors and warnings as capped lines, and a last line when entries were dropped. */
const consoleLines = (unread: Unread) => {
  const lines = capLines(unread.logs.filter((l) => l.level === 'error' || l.level === 'warn').map((l) => `${l.level}: ${l.text}`), CONSOLE_LINES);
  if (unread.dropped) lines.push(droppedLine(unread.dropped));
  return lines;
};

/** What came after the last report and before this call (an earlier script's late dialog or error, a person's clicks),
 * under "earlier"; nothing when there was none. */
const earlierPart = (unread?: Unread) => {
  const lines = unread ? consoleLines(unread) : [];
  const part = { ...(lines.length ? { console: lines } : {}), ...dialogLines(unread?.dialogs || []) };
  return Object.keys(part).length ? { earlier: part } : {};
};

/** How a missing-file line starts (missingLines), so the built-in checks keep them apart from the page's own errors. */
const MISSING = 'Missing file: ';
export const isMissingLine = (line: unknown) => String(line).startsWith(MISSING);

/** A path or link as the page wrote it, at most `max` characters: a link can be a long template expression. */
const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

/**
 * An error line for each file the page links that the workspace does not have (workspaces/src/preview.ts
 * buildPreview): the page loads without it and the browser tells only its own console, so a page whose styles.css was
 * never written looked loaded and clean to the agent.
 */
export function missingLines(entry: string, missing: PreviewMissing[] = []) {
  return missing.map((m) => {
    const as = m.ref.replace(/^\.\//, '') === m.path ? '' : ` as "${clip(m.ref, 80)}"`;
    return `${MISSING}${clip(m.path, 120)}, the ${m.kind} ${clip(entry, 120)} links${as}, is not in the workspace. Create it or fix the link.`;
  });
}

/**
 * check_preview's reply: the page's errors (its own first, then the linked files missing from the workspace) and first
 * warnings, the dialogs it opened while loading, its snapshot, and under "earlier" what the page it replaced reported
 * after the last report.
 */
export function loadReport(entry: string, res: { ok: boolean; logs: Entry[]; dialogs?: PreviewDialog[] }, snapshot: unknown, earlier?: Unread, missing?: PreviewMissing[]) {
  return {
    entry,
    loaded: res.ok,
    errors: [...res.logs.filter((l) => l.level === 'error').map((l) => l.text), ...missingLines(entry, missing)],
    warnings: res.logs
      .filter((l) => l.level === 'warn')
      .map((l) => l.text)
      .slice(0, 8),
    ...dialogLines(res.dialogs || []),
    ...earlierPart(earlier),
    snapshot,
  };
}

/**
 * run_in_preview's reply: the script's result, the console errors and warnings it caused and the dialogs it opened
 * (after `mark`, the host's sequence number before it ran), and under "earlier" what came after the last report and
 * before the script.
 */
export function scriptReport(result: unknown, host: Host, mark: number) {
  const earlier = takeUnread(host, mark);
  const during = takeUnread(host);
  return { result, console: consoleLines(during), ...dialogLines(during.dialogs), ...earlierPart(earlier) };
}

/**
 * A failed script's error with what the page reported (scriptReport without a result), when there is any: a script
 * that throws or times out after a dialog or a console error still shows them, and they are not reported again.
 */
export function scriptFailure(error: string, host: Host, mark: number) {
  const report = scriptReport(null, host, mark) as { console: string[]; dialogs?: string[]; earlier?: unknown };
  const parts = {
    ...(report.console.length ? { console: report.console } : {}),
    ...(report.dialogs ? { dialogs: report.dialogs } : {}),
    ...(report.earlier ? { earlier: report.earlier } : {}),
  };
  return Object.keys(parts).length ? `${error}\nWhat the page reported: ${JSON.stringify(parts)}` : error;
}
