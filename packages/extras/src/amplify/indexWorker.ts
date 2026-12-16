/**
 * extras/amplify/indexWorker.ts
 *
 * Builds smart select's ranking index (term frequencies per file, see rank.ts buildDocs) in a Web Worker, so opening
 * a folder with thousands of files does not freeze the page. The worker is made from a Blob and runs the very same
 * tokenizer as rank.ts: its source is the compiled `tokenize` function plus the STOP word list, passed in, not copied.
 * Where workers or Blob URLs are blocked, the index is built on the page in slices instead (yielding between them).
 */
import { buildDocs, STOP, tokenize, type Doc } from '../rank';
import type { XFile } from '../files';

/** Projects with more files than this get a background index; smaller ones rank fast enough on demand. */
export const INDEX_THRESHOLD = 400;

function workerSource(): string {
  return [
    `const STOP = new Set(${JSON.stringify([...STOP])});`,
    // The compiled module refers to its exported constants through `exports` (exports.STOP); give it one.
    'const exports = { STOP };',
    `const tokenize = ${tokenize.toString()};`,
    'self.onmessage = (e) => {',
    '  const docs = e.data.map((f) => {',
    '    const words = tokenize(f.text.slice(0, 60000));',
    '    const tf = new Map();',
    '    for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);',
    '    return { path: f.path, tf, len: words.length || 1, pathWords: new Set(tokenize(f.path)) };',
    '  });',
    '  self.postMessage(docs);',
    '};',
  ].join('\n');
}

/** The index for `files`, from a worker when possible. `via` says where it was built (shown in the status line). */
export async function buildIndex(files: XFile[]): Promise<{ docs: Doc[]; via: 'worker' | 'page'; ms: number }> {
  const t0 = performance.now();
  try {
    const url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
    const w = new Worker(url);
    const docs = await new Promise<Doc[]>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('index worker timed out')), 60_000);
      w.onmessage = (e: MessageEvent<Doc[]>) => { clearTimeout(timer); resolve(e.data); };
      w.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || 'index worker failed')); };
      w.postMessage(files.map((f) => ({ path: f.path, text: f.text })));
    });
    w.terminate();
    URL.revokeObjectURL(url);
    return { docs, via: 'worker', ms: Math.round(performance.now() - t0) };
  } catch {
    // Workers blocked (sandboxed frames, strict CSP): build on the page, 200 files at a time.
    const docs: Doc[] = [];
    for (let i = 0; i < files.length; i += 200) {
      docs.push(...buildDocs(files.slice(i, i + 200)));
      await new Promise((r) => setTimeout(r, 0));
    }
    return { docs, via: 'page', ms: Math.round(performance.now() - t0) };
  }
}
