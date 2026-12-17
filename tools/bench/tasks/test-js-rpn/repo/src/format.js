// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * formatResult(value, { decimals = 6 } = {})
 *
 * Formats a calculator result for display: rounds to `decimals` places, drops trailing zeros after the
 * decimal point (and the point itself when nothing is left after it), and shows negative zero as "0".
 * Infinity and NaN are shown as JavaScript prints them.
 */
export function formatResult(value, { decimals = 6 } = {}) {
  if (!Number.isFinite(value)) return String(value);
  const text = value.toFixed(decimals).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return text === '-0' ? '0' : text;
}
