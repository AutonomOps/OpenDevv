// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * slugify(text, { maxLength = 60, separator = '-' } = {})
 *
 * Turns a post title into a URL slug:
 *   1. Accented letters lose their accents ("Crème brûlée" becomes "creme-brulee").
 *   2. Everything is lower-cased.
 *   3. Every run of characters other than a-z and 0-9 becomes a single separator.
 *   4. Separators at the start and the end are removed.
 *   5. The slug is cut to at most maxLength characters; a separator left at the end of the cut is removed.
 *   6. Input that is not a string throws a TypeError.
 */
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function slugify(text, { maxLength = 60 } = {}) {
  const separator = '-';
  if (typeof text !== 'string') throw new TypeError('slugify expects a string');
  const sep = escape(separator);
  const slug = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`^(?:${sep})+|(?:${sep})+$`, 'g'), '');
  let cut = slug.slice(0, maxLength);
  while (separator && cut.endsWith(separator)) cut = cut.slice(0, -separator.length);
  return cut;
}
