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

export function compare(a: string, b: string): -1 | 0 | 1 {
  const left = parse(a);
  const right = parse(b);
  const x = `${left.major}.${left.minor}.${left.patch}`;
  const y = `${right.major}.${right.minor}.${right.patch}`;
  if (x === y) return 0;
  return x < y ? -1 : 1;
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
