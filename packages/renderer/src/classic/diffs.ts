/**
 * OpenDevv-v0/view/diffs.ts
 *
 * Cached diff rows for the Changes panel and inline diff blocks.
 */
import { diffRows } from '../../../workspaces/src/diff';

const diffCache = new Map();

export function rowsFor(key?: any, before?: any, after?: any, cap = 400) {
  const k = `${key}:${before == null ? -1 : before.length}:${after == null ? -1 : after.length}`;
  if (diffCache.has(k)) return diffCache.get(k);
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
  diffCache.set(k, rows);
  return rows;
}
