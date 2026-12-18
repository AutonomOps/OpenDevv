/**
 * packages/harness/src/context/recall.ts
 *
 * Memory recall: a tokenizer with its own stop list and light stemming, BM25 over the stored items, and weights by
 * kind. Skill matching keeps its own tokenizer in skills.ts, tuned for requests such as "build a landing page"; this
 * one is tuned for short project notes, where words like "build", "page" and "test" carry meaning.
 */

/** Function words only. Unlike the skills list, task words (build, add, page, test, use) stay searchable. */
const STOP = new Set(
  'a an the and or but if then than so for to of in on at by with from into onto as is are was were be been being it its this that these those there here what which who when where why how i me my we our us you your he she they them their do does did done have has had can could should would will shall may might must not no all any some each every other such only own same too very just also via per about over under again once please'.split(
    ' ',
  ),
);

// Endings removed by stem(), longest first. The number is the shortest stem the rule may leave.
const SUFFIXES: [string, string, number][] = [
  ['ational', 'ate', 3],
  ['ization', 'ize', 3],
  ['fulness', 'ful', 3],
  ['iveness', 'ive', 3],
  ['ations', 'ate', 3],
  ['ation', 'ate', 3],
  ['ingly', '', 3],
  ['sses', 'ss', 2],
  ['ies', 'y', 2],
  ['ing', '', 3],
  ['edly', '', 3],
  ['ed', '', 3],
  ['ly', '', 4],
  ['es', '', 3],
  ['s', '', 3],
];

/**
 * Light suffix stripping, so "tests", "testing" and "tested" meet, as do "cache", "caches" and "caching". No dictionary:
 * an odd stem is harmless because the query and the notes are stemmed the same way.
 */
export function stem(word: string) {
  if (word.length <= 3 || /\d/.test(word)) return word;
  let w = word;
  // A plural gets a second pass, so it shares its singular's stem: "settings" -> "setting" -> "set", like "setting".
  for (let pass = 0; pass < 2; pass++) {
    let removed = '';
    for (const [suffix, replacement, min] of SUFFIXES) {
      if (!w.endsWith(suffix) || w.length - suffix.length < min) continue;
      // "es" only after s, x, z, ch and sh (fixes, matches); "caches" falls through to the "s" rule.
      if (suffix === 'es' && !/(?:[sxz]|ch|sh)es$/.test(w)) continue;
      // "ss", "us" and "is" endings are not plurals (class, status, analysis).
      if (suffix === 's' && /(?:ss|us|is)$/.test(w)) continue;
      w = w.slice(0, w.length - suffix.length) + replacement;
      // "running" -> "runn" -> "run"; "filled" keeps its double l.
      if ((suffix === 'ing' || suffix === 'ed') && /([^aeiouslz])\1$/.test(w)) w = w.slice(0, -1);
      removed = suffix;
      break;
    }
    if (removed !== 's' && removed !== 'es') break;
  }
  // A final silent e goes, so "trace", "traces" and "traced" share "trac".
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

/** Lower-cased, stemmed words of a note or request, without function words and single characters. */
export function memoryTokens(text?: unknown) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

/**
 * BM25 score of every document for the query (k1 1.2, b 0.75). Term frequency saturates, so a word repeated in one
 * note counts less each time, and rare words weigh more than words most notes share. Scores are 0 without overlap.
 */
export function bm25(query: string[], docs: string[][], k1 = 1.2, b = 0.75) {
  const n = docs.length;
  const avg = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, n) || 1;
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of new Set(doc)) df.set(term, (df.get(term) || 0) + 1);
  const terms = [...new Set(query)].filter((t) => df.has(t));
  return docs.map((doc) => {
    if (!terms.length) return 0;
    const tf = new Map<string, number>();
    for (const term of doc) tf.set(term, (tf.get(term) || 0) + 1);
    let score = 0;
    for (const term of terms) {
      const f = tf.get(term);
      if (!f) continue;
      const have = df.get(term)!;
      const idf = Math.log(1 + (n - have + 0.5) / (have + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / avg));
    }
    return score;
  });
}

/** Multipliers by kind: rules the user wants followed rank above records of what happened. A lesson (a verify failure
 * and its fix) ranks with decisions: it saves a repeat of the same mistake. */
export const KIND_WEIGHTS: Record<string, number> = { convention: 1.5, decision: 1.3, lesson: 1.3, note: 1.2, goal: 1, outcome: 0.8, file: 0.7 };
/** Conventions and decisions stay eligible without a word in common. The standing score is added before the kind
 * weight, so a convention with no match scores 0.3 and a decision 0.13 (less when only suggested): they rank below
 * clear matches but can rank above weak ones. */
const STANDING: Record<string, number> = { convention: 0.2, decision: 0.1 };
/** Auto-learned rows the user has not kept yet count for less. */
export const SUGGESTED_WEIGHT = 0.75;

interface Recallable {
  kind: string;
  text: string;
  at: number;
  suggested?: boolean;
}

/** The `k` items that best match the request, best first; ties go to the newer item. */
export function rankMemories<T extends Recallable>(items: T[], request: unknown, k = 5): T[] {
  const scores = bm25(memoryTokens(request), items.map((m) => memoryTokens(m.text)));
  return items
    .map((m, i) => {
      const weight = (KIND_WEIGHTS[m.kind] ?? 1) * (m.suggested ? SUGGESTED_WEIGHT : 1);
      return { m, s: (scores[i] + (STANDING[m.kind] || 0)) * weight };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.m.at - a.m.at)
    .slice(0, k)
    .map((x) => x.m);
}
