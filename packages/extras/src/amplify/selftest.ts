/**
 * extras/amplify/selftest.ts
 *
 * `OpenDevv.extras.amplifySelfTest()`: checks of Amplify Prompt's logic without the page (also run by selfTest()).
 * Prompt formats against snapshots, BM25 ranking, smart select on the sample, quick open over 1,000 files, a
 * 5,000-file list, .gitignore rules, the lint / score / trim / split / slicing helpers, decoding flags, the search
 * index worker, dictation with a fake recognizer, and the string table. No network; nothing is left in storage.
 */
import { buildPrompt, CUSTOM_DEFAULT, type PromptFormat, type PromptParts } from './format';
import { rankFiles, tokenize, buildDocs } from '../rank';
import { sampleProject, toFile, decodeBytes, type XFile, type XProject } from '../files';
import { ProjectState } from '../project';
import { QuickOpen } from './quickOpen';
import { IgnoreSet, splitPatterns } from '../ignore';
import { lintInstructions, promptScore, trimToFit, splitInTwo, symbolsOf, sliceText, mentionedSymbols, colorSegments, lineChanges, costRows, connectionBudget, duplicateGroups, reconcile } from './power';
import { buildIndex } from './indexWorker';
import { VoiceInput } from '../voice';
import { STRING_KEYS, t } from './strings';
import { parseGitHubUrl } from './github';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const fakeReact = { createRef: () => ({ current: null }) };

/** Two small files and fixed instructions: the snapshot input for the four main formats. */
const SNAP_PARTS: PromptParts = {
  files: [toFile('src/a.ts', 'export const a = 1;\n// note\n'), toFile('lib/b.py', '# head\ndef b():\n    return 2\n')],
  instructions: 'Rename a to alpha.',
  decorators: [],
  includeMap: true,
  includeFiles: true,
  projectName: 'demo',
};

/** Expected outputs (hand-checked once; a change here means the copied prompt changed). */
const SNAPSHOTS: Partial<Record<PromptFormat, string>> = {
  xml: '<file_map>\ndemo\n\u251c\u2500\u2500 lib\n\u2502   \u2514\u2500\u2500 b.py\n\u2514\u2500\u2500 src\n    \u2514\u2500\u2500 a.ts\n</file_map>\n\n<file_contents>\n<file path="src/a.ts" lang="typescript">\nexport const a = 1;\n// note\n\n</file>\n<file path="lib/b.py" lang="python">\n# head\ndef b():\n    return 2\n\n</file>\n</file_contents>\n\n<instructions>\nRename a to alpha.\n</instructions>',
  compact: 'FILES\nsrc/a.ts\nlib/b.py\n\n# src/a.ts\nexport const a = 1;\n\n# lib/b.py\n# head\ndef b():\n    return 2\n\nTASK\nRename a to alpha.',
};

export async function amplifySelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'Amplify: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };

  await safe('formats', () => {
    for (const f of ['xml', 'compact'] as PromptFormat[]) {
      const out = buildPrompt(SNAP_PARTS, f);
      const want = SNAPSHOTS[f]!.replace('lang="typescript"', `lang="${SNAP_PARTS.files[0].lang}"`).replace('lang="python"', `lang="${SNAP_PARTS.files[1].lang}"`);
      check(`${f} output matches its snapshot`, out === want, JSON.stringify(out).slice(0, 300));
    }
    const md = buildPrompt(SNAP_PARTS, 'markdown');
    check('markdown has a heading per file and fenced code', /### src\/a\.ts\n\n```/.test(md) && /## Instructions\n\nRename a to alpha\./.test(md), md.slice(0, 200));
    const json = JSON.parse(buildPrompt(SNAP_PARTS, 'json'));
    check('json carries project, file map, files and instructions', json.project === 'demo' && json.files.length === 2 && json.files[1].content.startsWith('# head') && json.instructions === 'Rename a to alpha.' && typeof json.file_map === 'string', JSON.stringify(json).slice(0, 200));
    const gem = JSON.parse(buildPrompt(SNAP_PARTS, 'gemini'));
    check('gemini JSON is a generateContent body plus metadata', Array.isArray(gem.request.contents) && gem.request.contents[0].role === 'user' && gem.request.contents[0].parts.length === 4 && gem.metadata.files.length === 2, JSON.stringify(gem).slice(0, 200));
    const custom = buildPrompt({ ...SNAP_PARTS, template: 'TASK={{instructions}}|{{#files}}[{{path}}]{{/files}}|{{unknown}}' }, 'custom');
    check('custom template fills fields, repeats the files block, keeps unknown fields', custom === 'TASK=Rename a to alpha.|[src/a.ts][lib/b.py]|{{unknown}}', custom);
    check('the default custom template renders', buildPrompt({ ...SNAP_PARTS, template: CUSTOM_DEFAULT }, 'custom').includes('--- src/a.ts'), 'no file header');
    const withExtras = buildPrompt({ ...SNAP_PARTS, repoMap: 'demo\n\u2514\u2500\u2500 x', finish: 'When you are done, run `npm test`; it must pass.' }, 'xml');
    check('repo map and finish line go in', withExtras.startsWith('<repo_map>') && /Rename a to alpha\.\n\nWhen you are done, run `npm test`/.test(withExtras), withExtras.slice(0, 120));
  });

  await safe('ranking', () => {
    check('tokenize splits camelCase and drops stop words', tokenize('add useCartTotal for the API').join(' ') === 'cart total api', tokenize('add useCartTotal for the API').join(' '));
    const files = [toFile('src/auth/login.ts', 'export function login() {}'), toFile('src/util.ts', 'login login login helper'), toFile('README.md', 'nothing here')];
    const r = rankFiles(files, 'login');
    check('a path match outranks body-only matches', r[0] && r[0].path === 'src/auth/login.ts', JSON.stringify(r));
    check('files without a match are left out', r.every((x) => x.path !== 'README.md'), JSON.stringify(r));
    check('relevance is relative to the best match', r[0] && r[0].relevance === 1 && r.every((x) => x.relevance <= 1), JSON.stringify(r));
    const sample = sampleProject();
    const top = rankFiles(sample.files, 'Add rate limiting to the login route and write tests for it.', 3).map((x) => x.path);
    check('smart select on the sample ranks the auth route and the tests in the top 3', top.includes('server/routes/auth.ts') && top.some((p) => p.startsWith('tests/')), top.join(', '));
  });

  await safe('quick open and big lists', () => {
    const many: XFile[] = Array.from({ length: 1000 }, (_, i) => toFile(`pkg${i % 40}/src/module${i}/file${i}.ts`, 'export const x = 1;\n'));
    const ps = new ProjectState(() => undefined, fakeReact, 600);
    ps.setProject({ name: 'big', kind: 'files', files: many, skipped: 0 }, false, false);
    const q = new QuickOpen(ps, () => undefined);
    q.query = 'file99';
    const t0 = performance.now();
    const res = q.results();
    const ms = performance.now() - t0;
    check('\u2318K ranks 1,000 files in under 50 ms', ms < 50, `${ms.toFixed(1)} ms`);
    check('\u2318K puts the exact file name first', res[0] && res[0].path.endsWith('/file99.ts'), res[0] && res[0].path);
    const five: XFile[] = Array.from({ length: 5000 }, (_, i) => toFile(`dir${i % 50}/f${i}.ts`, 'x'));
    ps.setProject({ name: 'huge', kind: 'files', files: five, skipped: 0 }, false, false);
    const t1 = performance.now();
    const v = ps.view();
    const ms2 = performance.now() - t1;
    check('a 5,000-file list renders a window of rows', v.fileRows.length <= 60 && parseInt(v.padBottom, 10) > 0, `rows=${v.fileRows.length}`);
    check('the 5,000-file view builds in under 150 ms', ms2 < 150, `${ms2.toFixed(1)} ms`);
    ps.tree = true;
    const tv = ps.view();
    check('tree mode starts with folders closed', tv.fileRows.every((r) => r.isDir) && tv.fileRows.length === 50, `rows=${tv.fileRows.length}`);
    ps.toggleFolder('dir1');
    const tv2 = ps.view();
    const d1 = tv2.fileRows.find((r) => r.key === 'dir:dir1');
    check('a folder checkbox selects all its files', !!d1 && d1.checked && ps.selected.size === 100, `selected=${ps.selected.size}`);
    ps.selected.delete('dir1/f1.ts');
    const d1b = ps.view().fileRows.find((r) => r.key === 'dir:dir1');
    check('a partly selected folder shows the mixed state', !!d1b && d1b.mixed && !d1b.checked, JSON.stringify(d1b && { m: d1b.mixed, c: d1b.checked }));
  });

  await safe('filters and excludes', () => {
    const ps = new ProjectState(() => undefined, fakeReact, 600);
    ps.setProject(sampleProject(), false, false);
    ps.filter = 'jwt';
    check('name filter alone finds no file named jwt', ps.visible().length === 0, `${ps.visible().length}`);
    ps.searchContents = true;
    check('content search finds files using jwt', ps.visible().some((f) => f.path === 'server/routes/auth.ts'), ps.visible().map((f) => f.path).join(','));
    ps.regex = true;
    ps.filter = 'routes/(auth|orders)\\.ts$';
    check('regex filter matches paths', ps.visible().length === 2, ps.visible().map((f) => f.path).join(','));
    ps.filter = '(';
    check('an invalid regex shows an error instead of throwing', (ps.view() as { hasFilterError: boolean }).hasFilterError === true, 'no error');
    ps.filter = '';
    ps.regex = false;
    ps.setExclude(splitPatterns('tests/**, *.sql'));
    check('exclude patterns hide files', !ps.visible().some((f) => f.path.startsWith('tests/') || f.path.endsWith('.sql')), ps.visible().map((f) => f.path).join(','));
    ps.togglePin('server/db.ts');
    ps.smartPick('cart totals', 3);
    check('smart select keeps pinned files', ps.selected.has('server/db.ts'), [...ps.selected].join(','));
    check('smart select never picks excluded files', ![...ps.selected].some((p) => p.startsWith('tests/')), [...ps.selected].join(','));
    check('smart select records why a file was picked', [...ps.matched.values()].some((m) => m.includes('cart')), JSON.stringify([...ps.matched]));
  });

  await safe('gitignore', () => {
    const ig = new IgnoreSet();
    ig.add('# comment\nnode_modules/\n*.log\n!keep.log\n/build\ndocs/**/*.md\n');
    ig.add('secret.txt', 'src/');
    check('folder rules match folders and their contents', ig.ignored('node_modules', true) && ig.ignored('a/node_modules/x.js'), 'node_modules kept');
    check('a folder-only rule does not match a file of that name', !ig.ignored('src/node_modules'), 'file matched');
    check('globs match at any depth', ig.ignored('a/b/c.log'), 'c.log kept');
    check('! re-includes', !ig.ignored('keep.log'), 'keep.log ignored');
    check('a leading / anchors to the root', ig.ignored('build/x.js') && !ig.ignored('src/build/x.js'), 'anchor wrong');
    check('** spans folders', ig.ignored('docs/a/b/c.md') && ig.ignored('docs/c.md'), 'docs kept');
    check('nested .gitignore applies below its folder only', ig.ignored('src/secret.txt') && !ig.ignored('secret.txt'), 'nested wrong');
  });

  await safe('lint and score', () => {
    const vague = lintInstructions('improve it', { files: 0, testCommand: '', criteria: '' });
    const ids = vague.map((i) => i.id);
    check('lint flags vague, short, no format, no constraints, no finish line, no files', ['vague', 'short', 'format', 'constraints', 'finish', 'files'].every((i) => ids.includes(i as never)), ids.join(','));
    const good = 'Add rate limiting to POST /login in server/routes/auth.ts: 5 attempts per minute per IP. Do not change other routes. Return the complete changed files.';
    const gi = lintInstructions(good, { files: 2, testCommand: 'npm test', criteria: '' });
    check('a precise request passes the lint', gi.length === 0, gi.map((i) => i.id).join(','));
    const s1 = promptScore('improve it', vague, { files: 0, maps: false, overBudget: false, mentionsFiles: false });
    const s2 = promptScore(good, gi, { files: 2, maps: true, overBudget: false, mentionsFiles: true });
    check('score rises with clarity, context and constraints', s2.total > s1.total && s2.constraints === 100 && s2.context === 100, `${s1.total} \u2192 ${s2.total}`);
  });

  await safe('trim, split, slices', () => {
    const files = [{ path: 'a/x.ts', tokens: 500 }, { path: 'a/y.ts', tokens: 300 }, { path: 'b/z.ts', tokens: 400 }, { path: 'c/w.ts', tokens: 100 }];
    const drop = trimToFit(files, 900, { pinned: new Set(['a/x.ts']), relevance: new Map([['b/z.ts', 0.9], ['a/y.ts', 0.2], ['c/w.ts', 0.1]]) });
    check('trim drops the least relevant unpinned files first and stops when it fits', drop.join(',') === 'c/w.ts,a/y.ts', drop.join(','));
    check('trim never drops pinned files', !trimToFit(files, 0, { pinned: new Set(['a/x.ts']), relevance: new Map() }).includes('a/x.ts'), 'pinned dropped');
    const even = [{ path: 'a/x.ts', tokens: 300 }, { path: 'a/y.ts', tokens: 200 }, { path: 'b/z.ts', tokens: 400 }, { path: 'c/w.ts', tokens: 100 }];
    const [a, b] = splitInTwo(even);
    const ta = a.reduce((n, p) => n + even.find((f) => f.path === p)!.tokens, 0);
    check('split keeps every file once, folders together, halves balanced', a.length + b.length === 4 && a.includes('a/x.ts') === a.includes('a/y.ts') && ta === 500, `${a} | ${b}`);
    const [big] = splitInTwo(files);
    check('a folder over half the prompt is split file by file', big.includes('a/x.ts') !== big.includes('a/y.ts'), big.join(','));
    const cart = sampleProject().files.find((f) => f.path === 'src/hooks/useCart.ts')!;
    const syms = symbolsOf(cart.path, cart.text);
    check('symbols of a file come from the graph parser', syms.some((s) => s.name === 'useCart'), syms.map((s) => s.name).join(','));
    const ms = mentionedSymbols([{ name: 'useCart', kind: 'Hook', line: 1, end: 2 }, { name: 'formatPrice', kind: 'Function', line: 3, end: 4 }], 'Fix the use cart hook');
    check('instructions name symbols by their words', ms.length === 1 && ms[0].name === 'useCart', ms.map((s) => s.name).join(','));
    const text = 'import x from "y";\n\nfunction a() {\n  return 1;\n}\n\nfunction b() {\n  return 2;\n}\n';
    const sliced = sliceText('m.ts', text, symbolsOf('m.ts', text).filter((s) => s.name === 'b'));
    check('a slice keeps imports and the chosen function and marks the gap', sliced.includes('import x') && sliced.includes('function b') && !sliced.includes('function a') && /\/\/ \u2026 \d+ lines? left out/.test(sliced), sliced);
  });

  await safe('preview helpers', () => {
    const segs = colorSegments('<a>hi</a>', 'xml');
    check('XML tags are coloured', segs.length === 3 && segs[0].t === '<a>' && segs[1].t === 'hi' && segs[0].c !== segs[1].c, JSON.stringify(segs));
    check('line changes count added and removed lines', JSON.stringify(lineChanges('a\nb\nc', 'a\nc\nd\ne')) === '{"added":2,"removed":1}', JSON.stringify(lineChanges('a\nb\nc', 'a\nc\nd\ne')));
    const costs = costRows(1_000_000);
    check('cost rows use list prices per million input tokens', costs.find((c) => c.id === 'claude-opus-5-5')!.text === '$4.00', costs.map((c) => c.text).join(','));
    check('connected model picks a budget class', connectionBudget('qwen3', 'ollama') === 'local' && connectionBudget('claude-haiku-4-5', 'anthropic') === 'haiku' && connectionBudget('gpt-6.2-mini', 'openai') === 'mini' && connectionBudget('claude-opus-5-5', 'anthropic') === 'frontier', 'class wrong');
    check('duplicate contents are grouped', duplicateGroups([toFile('a', 'x'), toFile('b', 'x'), toFile('c', 'y')]).length === 1, 'no group');
    const r = reconcile(['src/a.ts', 'src/old/b.ts', 'gone.ts'], ['src/a.ts', 'src/new/b.ts']);
    check('reload keeps, follows moves and reports missing files', r.keep.length === 1 && r.moved[0].to === 'src/new/b.ts' && r.missing[0] === 'gone.ts', JSON.stringify(r));
    check('GitHub URLs parse with branch and folder', JSON.stringify(parseGitHubUrl('https://github.com/a/b/tree/dev/src/x')) === '{"owner":"a","repo":"b","ref":"dev","path":"src/x"}' && !!parseGitHubUrl('a/b') && !parseGitHubUrl('not a repo'), JSON.stringify(parseGitHubUrl('https://github.com/a/b/tree/dev/src/x')));
  });

  await safe('decoding', () => {
    const bom = decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62]).buffer);
    check('a BOM is noted and kept out of the text', bom.bom && bom.text === 'a\r\nb' && !bom.lossy, JSON.stringify(bom));
    check('CRLF is noted on the file', toFile('w.txt', bom.text).eol === 'crlf', String(toFile('w.txt', bom.text).eol));
    const bad = decodeBytes(new Uint8Array([0x61, 0xff, 0x62]).buffer);
    check('invalid UTF-8 is flagged lossy', bad.lossy && bad.text.includes('\ufffd'), JSON.stringify(bad));
  });

  await safe('index worker', async () => {
    const files = sampleProject().files;
    const r = await buildIndex(files);
    const page = buildDocs(files);
    const same = r.docs.length === page.length && r.docs.every((d, i) => d.path === page[i].path && d.len === page[i].len && [...d.tf].every(([k, v]) => page[i].tf.get(k) === v));
    check(`the background index equals the page index (${r.via})`, same, `via=${r.via}`);
  });

  await safe('dictation', () => {
    type Rec = { start(): void; stop(): void; onresult: ((e: unknown) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
    const w = window as unknown as { webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };
    const saved = { a: w.webkitSpeechRecognition, b: w.SpeechRecognition, punctuate: VoiceInput.punctuate, onPause: VoiceInput.onPause };
    let rec: Rec | null = null;
    let started = 0;
    class Fake {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: Rec['onresult'] = null;
      onerror: Rec['onerror'] = null;
      onend: Rec['onend'] = null;
      constructor() { rec = this as unknown as Rec; }
      start() { started++; }
      stop() { if (this.onend) this.onend(); }
    }
    try {
      w.SpeechRecognition = undefined;
      w.webkitSpeechRecognition = Fake;
      VoiceInput.onPause = null;
      VoiceInput.punctuate = true;
      const v = new VoiceInput(() => undefined);
      const got: string[] = [];
      v.toggle((s) => got.push(s));
      check('dictation starts the recognizer', v.supported && v.listening && started === 1, `listening=${v.listening}`);
      const r1 = rec as Rec | null;
      if (r1 && r1.onresult) r1.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: ' hello ' } }] });
      check('final phrases use sentence punctuation', got[0] === 'Hello.', got.join('|'));
      VoiceInput.punctuate = false;
      r1?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: ' hello ' } }] });
      check('dictation keeps raw text when punctuation is off', got[1] === 'hello', got.join('|'));
      if (r1 && r1.onerror) r1.onerror({ error: 'not-allowed' });
      check('a blocked microphone gives a readable error', /Microphone access was blocked/.test(v.error), v.error);
      v.toggle(() => undefined);
      check('pressing again stops dictation', !v.listening, `listening=${v.listening}`);
    } finally {
      VoiceInput.punctuate = saved.punctuate;
      VoiceInput.onPause = saved.onPause;
      w.webkitSpeechRecognition = saved.a;
      w.SpeechRecognition = saved.b;
    }
  });

  await safe('strings', () => {
    check('every string key has text', STRING_KEYS.every((k) => t(k).length > 0), 'empty string');
    check('placeholders are filled', t('smart.done', { n: 4 }) === 'Selected the 4 most relevant files', t('smart.done', { n: 4 }));
  });

  await safe('drops', () => {
    const ps = new ProjectState(() => undefined, fakeReact, 600);
    const base: XProject = { name: 'p', kind: 'files', files: [toFile('a.ts', 'one')], skipped: 0 };
    ps.setProject(base, false, false);
    const r = ps.addFiles([toFile('a.ts', 'two'), toFile('b.ts', 'b'), toFile('a.ts', 'one')]);
    check('dropped files with a taken path are kept under dropped/', r.renamed === 1 && !!ps.project && ps.project.files.some((f) => f.path === 'dropped/a.ts') && ps.selected.has('b.ts'), JSON.stringify(r));
  });

  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
