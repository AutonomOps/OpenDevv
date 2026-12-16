/**
 * extras/rank.ts
 *
 * Smart file selection: ranks a project's files against a natural-language request with BM25 over path and content
 * tokens. Paths count extra (a request about "auth" should find routes/auth.ts first), code identifiers are split
 * (useCart → use, cart), and each pick carries the words that matched so the UI can explain it.
 *
 * Runs locally in a few milliseconds for thousands of files; nothing leaves the browser.
 */
import type { XFile } from './files';

/** Words too common to rank on (exported for the index worker, which tokenizes the same way). */
export const STOP = new Set(
  'a an the and or for to of in on with by at from into as is are be it this that these those my our your me we you i add make create build write use using can should would want need please new all any some fix update change implement'.split(' ').concat(
    // Words of the request itself ("do not change other files, return complete files") that say nothing about code.
    'not do does so other others return complete correctly properly files file code sure also just'.split(' '),
  ),
);

/** Lowercase word tokens with camelCase and snake_case split. */
export function tokenize(s: string): string[] {
  return String(s || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

export interface RankedFile {
  path: string;
  score: number;
  /** 0..1, relative to the best match. */
  relevance: number;
  matched: string[];
}

/** One file's term frequencies, built once per project (on the page or in the index worker). */
export interface Doc {
  path: string;
  tf: Map<string, number>;
  len: number;
  pathWords: Set<string>;
}

const K1 = 1.4;
const B = 0.72;
const PATH_BOOST = 2.6;

/** Term frequencies for every file (first 60,000 characters of each). */
export function buildDocs(files: XFile[]): Doc[] {
  return files.map((f) => {
    const words = tokenize(f.text.slice(0, 60_000));
    const pathWords = new Set(tokenize(f.path));
    const tf = new Map<string, number>();
    for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
    return { path: f.path, tf, len: words.length || 1, pathWords };
  });
}

/** Ranks files against `query`; returns at most `limit` files with a positive score. */
export function rankFiles(files: XFile[], query: string, limit = 12): RankedFile[] {
  if (!files.length) return [];
  return rankDocs(buildDocs(files), query, limit);
}

/** BM25 over prebuilt docs (see buildDocs); the same scoring as rankFiles. */
export function rankDocs(docs: Doc[], query: string, limit = 12): RankedFile[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !docs.length) return [];
  const avg = docs.reduce((n, d) => n + d.len, 0) / docs.length;
  const df = new Map<string, number>();
  for (const w of q) df.set(w, docs.filter((d) => d.tf.has(w) || d.pathWords.has(w)).length);
  const scored = docs.map((d) => {
    let score = 0;
    const matched: string[] = [];
    for (const w of q) {
      const n = df.get(w) || 0;
      if (!n) continue;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      const f = d.tf.get(w) || 0;
      const body = f ? (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * d.len) / avg)) : 0;
      const path = d.pathWords.has(w) ? idf * PATH_BOOST : 0;
      if (body || path) matched.push(w);
      score += body + path;
    }
    return { path: d.path, score, matched };
  });
  const top = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  const best = top.length ? top[0].score : 1;
  return top.map((s) => ({ ...s, relevance: s.score / best }));
}
