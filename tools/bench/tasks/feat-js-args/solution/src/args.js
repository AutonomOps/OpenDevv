// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * parseArgs(argv) turns command-line tokens into { flags, positionals }:
 *   --verbose      flags.verbose = true
 *   --out=report   flags.out = 'report' (everything after the first "=")
 *   --no-color     flags.color = false
 *   -v             flags.v = true
 *   -abc           flags.a = flags.b = flags.c = true
 *   --             every later token is a positional
 *   anything else  appended to positionals, in order ("-" and negative numbers included)
 * A flag given more than once keeps its last value.
 */
const NUMBER = /^-\d+(?:\.\d+)?$/;

export function parseArgs(argv) {
  if (!Array.isArray(argv)) throw new TypeError('argv must be an array of strings');
  const flags = {};
  const positionals = [];
  let rest = false;
  for (const token of argv) {
    const text = String(token);
    if (rest) positionals.push(text);
    else if (text === '--') rest = true;
    else if (text.startsWith('--')) {
      const eq = text.indexOf('=');
      if (eq > 2) flags[text.slice(2, eq)] = text.slice(eq + 1);
      else if (eq < 0 && text.startsWith('--no-') && text.length > 5) flags[text.slice(5)] = false;
      else if (eq < 0) flags[text.slice(2)] = true;
      else positionals.push(text);
    } else if (text.startsWith('-') && text.length > 1 && !NUMBER.test(text)) {
      for (const letter of text.slice(1)) flags[letter] = true;
    } else positionals.push(text);
  }
  return { flags, positionals };
}
