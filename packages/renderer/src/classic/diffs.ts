/**
 * OpenDevv-v0/view/diffs.ts
 *
 * Cached diff rows for the Changes panel and inline diff blocks.
 */
import { diffRows } from '../../../workspaces/src/diff';

const diffCache = new Map();

export function rowsFor(key?: any, before?: any, after?: any, cap = 400) {
  const prior = diffCache.get(key);
  if (prior && prior.before === before && prior.after === after && prior.cap === cap) return prior.rows;
  const rows = diffRows(before, after)
    .slice(0, cap)
    .map((r, i) => ({
      key: i,
      s: r.s === '' ? ' ' : r.s,
      a: r.a ?? '',
      b: r.b ?? '',
      sign: r.t === '@' ? '' : r.t === ' ' ? ' ' : r.t,
      bg:
        r.t === '+'
          ? 'var(--code-add-bg)'
          : r.t === '-'
            ? 'var(--code-del-bg)'
            : r.t === '@'
              ? 'var(--accent-soft)'
              : 'transparent',
      fg:
        r.t === '+'
          ? 'var(--code-add-fg)'
          : r.t === '-'
            ? 'var(--code-del-fg)'
            : r.t === '@'
              ? 'var(--accent-ink)'
              : 'var(--code-fg)',
    }));
  if (diffCache.size > 200) diffCache.clear();
  // Avoid retaining a large file just to cache a small visible excerpt.
  if ((before?.length || 0) + (after?.length || 0) <= 65536) {
    diffCache.set(key, { before, after, cap, rows });
  }
  return rows;
}
