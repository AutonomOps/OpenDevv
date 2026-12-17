// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Paging for the admin tables.
 *
 * paginate(items, page, size) returns { items, page, size, totalItems, totalPages, hasPrev, hasNext }.
 * Pages are numbered from 1. A page outside 1..totalPages returns an empty items list.
 */
export function paginate(items, page = 1, size = 10) {
  if (!Array.isArray(items)) throw new TypeError('items must be an array');
  if (!Number.isInteger(size) || size < 1) throw new RangeError('size must be a positive integer');
  if (!Number.isInteger(page)) throw new RangeError('page must be an integer');
  const totalItems = items.length;
  const totalPages = Math.ceil(totalItems / size);
  const start = (page - 1) * size;
  const inRange = page >= 1 && page <= totalPages;
  return {
    items: inRange ? items.slice(start, start + size) : [],
    page,
    size,
    totalItems,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

/** The page numbers a pager shows: at most `width` numbers around the current page, clamped to 1..totalPages. */
export function pageWindow(page, totalPages, width = 5) {
  if (totalPages < 1 || width < 1) return [];
  const half = Math.floor(width / 2);
  const last = Math.min(totalPages, Math.max(1, page - half) + width - 1);
  const first = Math.max(1, last - width + 1);
  const out = [];
  for (let n = first; n <= last; n++) out.push(n);
  return out;
}
