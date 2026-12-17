// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Query strings for the search pages.
 *
 * parse(qs) reads "a=1&b=x+y&b=z" into { a: '1', b: ['x y', 'z'] }:
 *   - a leading "?" is ignored, and so are empty parts ("a=1&&b=2");
 *   - keys and values are percent-decoded, and "+" means a space;
 *   - a part without "=" gives the empty string ("flag" becomes { flag: '' });
 *   - a key that repeats collects its values in an array, in order.
 */
const decode = (text) => decodeURIComponent(text.replace(/\+/g, ' '));

export function parse(qs) {
  const out = {};
  const text = String(qs ?? '').replace(/^\?/, '');
  for (const part of text.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = decode(eq < 0 ? part : part.slice(0, eq));
    const value = eq < 0 ? '' : decode(part.slice(eq + 1));
    if (!Object.hasOwn(out, key)) out[key] = value;
    else if (Array.isArray(out[key])) out[key].push(value);
    else out[key] = [out[key], value];
  }
  return out;
}
