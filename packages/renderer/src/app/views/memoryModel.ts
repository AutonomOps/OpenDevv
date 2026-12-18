/**
 * opendevv/app/views/memoryModel.ts
 *
 * The Memory page's view model without the store: the filter chips (All, each kind in use, and Recalled), the rows a
 * filter shows, and the recall hits that mark the rows requests recalled in the current session. Plain functions over
 * plain data, so the unit tests run them without a browser.
 *
 * Recall hits are kept per session id, in memory only: nothing is saved, a reload forgets them and a new session
 * starts without any. The lifetime count stays in each row's `uses` (harness/src/context/memory.ts).
 */
import { MEMORY_KINDS } from '../../../../harness/src/context/memory';

/** The filter that shows every row. */
export const ALL = 'all';
/** The filter that shows the rows recalled in the current session. */
export const RECALLED = 'recalled';

/** How many requests in one session recalled a memory, and when the last one did. */
export interface RecallHit {
  count: number;
  at: number;
}
type Hits = ReadonlyMap<string, RecallHit>;

/** What the filter reads of a memory row. */
interface Row {
  id: string;
  kind: string;
}

/** A filter chip: the filter it sets, its label and how many rows it shows. */
export interface MemoryChip {
  id: string;
  label: string;
  count: number;
}

const NONE: Hits = new Map();

/** Recall hits per session id, then per memory id. */
export class RecallHits {
  private readonly sessions = new Map<string, Map<string, RecallHit>>();

  /** Counts one recall of each id for the session; an id listed twice for one request counts once. */
  record(session: string, ids: Iterable<string>, at = Date.now()): void {
    const recalled = new Set(ids);
    if (!recalled.size) return;
    const hits = this.sessions.get(session) || new Map<string, RecallHit>();
    for (const id of recalled) hits.set(id, { count: (hits.get(id)?.count || 0) + 1, at });
    this.sessions.set(session, hits);
  }

  /** The session's hits: empty for a session that recalled nothing, or without a session. */
  of(session?: string | null): Hits {
    return (session && this.sessions.get(session)) || NONE;
  }
}

/** Whether the filter shows a row: All shows every row, Recalled this session's recalled rows, a kind its own rows. */
export function matchesMemoryFilter(row: Row, filter: string, hits: Hits): boolean {
  if (filter === ALL) return true;
  if (filter === RECALLED) return hits.has(row.id);
  return row.kind === filter;
}

/** The rows the filter shows, in their stored order (newest first). */
export function filterMemories<T extends Row>(rows: readonly T[], filter: string, hits: Hits): T[] {
  return rows.filter((row) => matchesMemoryFilter(row, filter, hits));
}

/**
 * Chips for All, each kind with rows (in the order memory.ts defines the kinds), then Recalled once the session
 * recalled a row that is still there. A kind without rows gets no chip, so no chip leads to an empty list.
 */
export function memoryFilterChips(rows: readonly Row[], hits: Hits): MemoryChip[] {
  const chips: MemoryChip[] = [{ id: ALL, label: 'All', count: rows.length }];
  for (const [kind, label] of Object.entries(MEMORY_KINDS)) {
    const count = rows.filter((row) => row.kind === kind).length;
    if (count) chips.push({ id: kind, label, count });
  }
  const recalled = rows.filter((row) => hits.has(row.id)).length;
  if (recalled) chips.push({ id: RECALLED, label: 'Recalled', count: recalled });
  return chips;
}

/** The chosen filter while it has a chip; otherwise All (its last row went, or this session recalled nothing yet). */
export function activeMemoryFilter(filter: string | undefined, chips: readonly MemoryChip[]): string {
  return filter && chips.some((chip) => chip.id === filter) ? filter : ALL;
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** A recalled row's marker, with how often and when in its title; null for a row this session has not recalled. */
export function recallBadge(hit: RecallHit | undefined, clock = timeOf): { label: string; title: string } | null {
  if (!hit) return null;
  if (hit.count === 1) {
    return { label: 'Recalled this session', title: `Recalled for a request in this session at ${clock(hit.at)}` };
  }
  return {
    label: `Recalled ${hit.count}× this session`,
    title: `Recalled for ${hit.count} requests in this session, last at ${clock(hit.at)}`,
  };
}
