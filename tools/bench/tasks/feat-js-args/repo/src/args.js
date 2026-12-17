// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * parseArgs(argv) turns command-line tokens into { flags, positionals }:
 *   --verbose      flags.verbose = true
 *   --out=report   flags.out = 'report' (everything after the first "=")
 *   anything else  appended to positionals, in order
 * A flag given more than once keeps its last value.
 */
export function parseArgs(argv) {
  if (!Array.isArray(argv)) throw new TypeError('argv must be an array of strings');
  const flags = {};
  const positionals = [];
  for (const token of argv) {
    const text = String(token);
    if (text.startsWith('--') && text.length > 2) {
      const eq = text.indexOf('=');
      if (eq > 2) flags[text.slice(2, eq)] = text.slice(eq + 1);
      else if (eq < 0) flags[text.slice(2)] = true;
      else positionals.push(text);
    } else positionals.push(text);
  }
  return { flags, positionals };
}
