// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Versions look like MAJOR.MINOR.PATCH with an optional pre-release: "2.0.0", "1.4.10", "1.0.0-beta.2".
 *
 * compare(a, b) returns -1 when a is lower, 1 when a is higher and 0 when both have the same precedence:
 *   - MAJOR, MINOR and PATCH compare as numbers, in that order;
 *   - a version with a pre-release is lower than the same version without one (1.0.0-beta < 1.0.0);
 *   - pre-releases compare identifier by identifier (identifiers are separated by dots): numeric identifiers as
 *     numbers, the others as text, and a numeric identifier is lower than a text one;
 *   - when all shared identifiers are equal, the version with fewer identifiers is lower.
 */
export interface Version {
  major: number;
  minor: number;
  patch: number;
  pre: string[];
}

const PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function parse(version: string): Version {
  const match = PATTERN.exec(String(version).trim());
  if (!match) throw new TypeError(`Invalid version: "${version}"`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  };
}

const NUMERIC = /^\d+$/;

function comparePre(a: string[], b: string[]): -1 | 0 | 1 {
  // A release (no identifiers) is higher than any pre-release of the same version.
  if (!a.length || !b.length) return a.length === b.length ? 0 : a.length ? -1 : 1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    const xNumeric = NUMERIC.test(x);
    const yNumeric = NUMERIC.test(y);
    if (xNumeric && yNumeric) return Number(x) < Number(y) ? -1 : 1;
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export function compare(a: string, b: string): -1 | 0 | 1 {
  const left = parse(a);
  const right = parse(b);
  for (const part of ['major', 'minor', 'patch'] as const) {
    if (left[part] !== right[part]) return left[part] < right[part] ? -1 : 1;
  }
  return comparePre(left.pre, right.pre);
}

/** A new array, lowest version first. */
export function sortVersions(versions: string[]): string[] {
  return [...versions].sort(compare);
}

/** The highest version, skipping pre-releases unless includePre is set; undefined when none qualifies. */
export function latest(versions: string[], { includePre = false } = {}): string | undefined {
  let best: string | undefined;
  for (const version of versions) {
    if (!includePre && parse(version).pre.length) continue;
    if (best === undefined || compare(version, best) > 0) best = version;
  }
  return best;
}
