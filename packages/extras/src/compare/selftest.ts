/**
 * extras/compare/selftest.ts
 *
 * `OpenDevv.extras.compareSelfTest()` (also run by selfTest()): the diff model and its options (line endings, case,
 * comments, import order), merge, hunk patches, folds, moved blocks, risk, file facts, encodings, JSON / YAML
 * structure, pasted unified diffs, three-way merge and conflict markers, folder renames and the sliced compare with
 * Cancel, review links, intent parsing, the PDF / SVG writers, a 5,000-line diff in budget, and the controller in
 * text, files and folders modes with accept / keep, reports and consistent hunk numbers. Storage is restored.
 */
import { sampleProject, toFile } from '../files';
import { diffModel, hunkPatch, merge, splitRows, unifiedRows } from './hunks';
import { moves, parseIntents, reviewRefs, riskOf, sniffBytes, textInfo, factsNote } from './analysis';
import { parseUnifiedDiff, parseYaml, structuralDiff, parseStructured } from './structure';
import { merge3, parseConflicts, render } from './merge3';
import { compareFolders, compareFoldersAsync } from './folders';
import { diffSvg, drawRows, textPdf, pdfLines } from './exportDiff';
import { CompareController, COMPARE_HANDOFF_KEY } from './controller';
import { htmlReport, markdownReport } from './report';
import { patchedSample } from './samplePatch';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const fakeReact = { createRef: () => ({ current: null }) };

export async function compareSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'File Compare: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };
  const keys = [COMPARE_HANDOFF_KEY, 'opendevv.extras.compare.prefs'];
  const saved = keys.map((k) => [k, localStorage.getItem(k)] as const);
  try {
    await safe('model', () => {
      const m = diffModel('a\nb\nc\nd', 'a\nB\nc\nd\ne');
      check('hunks and counts', m.hunks.length === 2 && m.add === 2 && m.del === 1, JSON.stringify(m.hunks));
      const crlf = diffModel('one\r\ntwo\r\nthree', 'one\ntwo\nthree');
      check('CRLF and LF compare equal, counted', crlf.add === 0 && crlf.del === 0 && crlf.eolOnly > 0 && crlf.eol === '\r\n', JSON.stringify({ a: crlf.add, e: crlf.eolOnly }));
      check('ignore case', diffModel('Hello World', 'hello world', { ignoreCase: true }).add === 0 && diffModel('Hello', 'hello').add === 1, '');
      const com = diffModel('const a = 1;\n// old note\nconst b = 2; // x', 'const a = 1;\n// new note\n/* extra */\nconst b = 2; // y', { ignoreComments: true });
      check('ignore comments hides comment-only lines and trailing comments', com.add === 0 && com.del === 0 && com.hidden === 3, JSON.stringify({ a: com.add, d: com.del, h: com.hidden }));
      const imp = diffModel("import a from 'a';\nimport b from 'b';\nrun();", "import b from 'b';\nimport a from 'a';\nrun();", { ignoreImports: true });
      check('ignore import order', imp.add === 0 && imp.del === 0, JSON.stringify({ a: imp.add, d: imp.del }));
      check('import reorder shows without the option', diffModel("import a from 'a';\nimport b from 'b';", "import b from 'b';\nimport a from 'a';").add > 0, '');
      const mm = diffModel('x\r\ny\r\nz', 'x\r\nY\r\nz\r\nw');
      check('merge all = right, none = left (CRLF kept)', merge(mm, new Set(mm.hunks.map((h) => h.id))) === 'x\r\nY\r\nz\r\nw' && merge(mm, new Set()) === 'x\r\ny\r\nz', JSON.stringify(merge(mm, new Set())));
      const hid = diffModel('// keep me\nconst a = 1;', '// changed\nconst a = 2;', { ignoreComments: true });
      check('merge keeps hidden left lines', merge(hid, new Set([0])) === '// keep me\nconst a = 2;', JSON.stringify(merge(hid, new Set([0]))));
      check('hunk as patch', hunkPatch(m, 0, 'f.txt') === '--- a/f.txt\n+++ b/f.txt\n@@ -2,1 +2,1 @@\n-b\n+B\n', JSON.stringify(hunkPatch(m, 0, 'f.txt')));
      const long = diffModel(Array.from({ length: 40 }, (_, i) => 'l' + i).join('\n'), Array.from({ length: 40 }, (_, i) => (i === 20 ? 'X' : 'l' + i)).join('\n'));
      const folded = splitRows(long, 3);
      const fk = folded.find((r) => r.type === 'fold');
      const opened = splitRows(long, 3, 100000, new Set([fk ? fk.key : '']));
      check('folds expand on request', !!fk && opened.filter((r) => r.type === 'line').length === folded.filter((r) => r.type === 'line').length + (fk && fk.type === 'fold' ? fk.count : 0), '');
      check('hunk numbers match in both views', JSON.stringify(splitRows(m, 3).filter((r) => r.type === 'hunk').map((r) => (r.type === 'hunk' ? r.hunk.id : -1))) === JSON.stringify(unifiedRows(m, 3).filter((r) => r.type === 'hunk').map((r) => (r.type === 'hunk' ? r.hunk.id : -1))), '');
    });

    await safe('analysis', () => {
      const before = ['function a() {', '  one();', '  two();', '  three();', '}', 'function b() {', '  four();', '}'].join('\n');
      const after = ['function b() {', '  four();', '}', 'function a() {', '  one();', '  two();', '  three();', '}'].join('\n');
      const mv = moves(diffModel(before, after));
      check('moved block detected', mv.length >= 1, JSON.stringify(mv));
      const r = riskOf(["const user = await db.query('SELECT * FROM users WHERE id = ' + req.params.id);", 'if (!session.token) return res.status(401).end();']);
      check('risk: SQL + auth is high', r.level === 'high' && r.areas.includes('SQL') && r.areas.includes('auth'), JSON.stringify(r));
      check('risk: plain change is low', riskOf(['const x = 1;']).level === 'low', '');
      const ti = textInfo('a  \r\n\tb\r\n');
      check('text facts: CRLF, trailing, tabs', ti.eol === 'CRLF' && ti.trailing === 1 && ti.indent === 'tabs', JSON.stringify(ti));
      check('facts note differences', factsNote(textInfo('a\n  b\n'), textInfo('a\r\n\tb')).length === 3, JSON.stringify(factsNote(textInfo('a\n  b\n'), textInfo('a\r\n\tb'))));
      const enc = (bytes: number[]) => sniffBytes(new Uint8Array(bytes).buffer);
      check('UTF-8', enc([104, 105]).encoding === 'UTF-8', '');
      check('UTF-8 with BOM', enc([0xef, 0xbb, 0xbf, 104]).encoding === 'UTF-8 with BOM' && enc([0xef, 0xbb, 0xbf, 104]).text === 'h', '');
      check('UTF-16 LE', enc([0xff, 0xfe, 104, 0, 105, 0]).text === 'hi', '');
      check('binary (NUL bytes)', enc([1, 0, 2, 3]).binary, '');
      check('invalid UTF-8 → Windows-1252', enc([0x63, 0x61, 0x66, 0xe9]).text === 'café' && enc([0x63, 0xe9]).encoding.startsWith('Windows-1252'), enc([0x63, 0x61, 0x66, 0xe9]).text);
      const m = diffModel('a\nb\nc\nd\ne', 'a\nb\nC\nd\ne');
      const refs = reviewRefs('| High | orders.ts:3 | Missing check | ... |\nAlso line 5.', m, 'server/routes/orders.ts');
      check('review refs link to hunks', refs.length === 2 && refs[0].hunk === 0 && refs[0].label === 'orders.ts:3', JSON.stringify(refs));
      check('intents: 1-based hunks become 0-based', JSON.stringify(parseIntents({ groups: [{ intent: 'Fix', hunks: [1, 2, 9] }] }, 2)) === JSON.stringify([{ intent: 'Fix', summary: '', hunks: [0, 1] }]), '');
    });

    await safe('structure', () => {
      const a = parseStructured('{"name":"x","deps":{"a":"1"},"list":[1,2]}', 'p.json');
      const b = parseStructured('{"name":"y","deps":{"a":"1","b":"2"},"list":[1]}', 'p.json');
      const ch = a && b ? structuralDiff(a.data, b.data) : [];
      check('JSON by key', ch.map((c) => `${c.kind}:${c.path}`).join(',') === 'changed:name,added:deps.b,removed:list[1]', ch.map((c) => `${c.kind}:${c.path}`).join(','));
      const y = parseYaml('# config\nname: app\nversion: 2\nflags: [a, b]\nservices:\n  - name: web\n    port: 80\n  - name: db\n    port: "5432"\nempty:\n');
      check('YAML subset', JSON.stringify(y) === JSON.stringify({ name: 'app', version: 2, flags: ['a', 'b'], services: [{ name: 'web', port: 80 }, { name: 'db', port: '5432' }], empty: null }), JSON.stringify(y));
      const ya = parseStructured('a: 1\nb:\n  c: true\n', 'x.yml');
      const yb = parseStructured('a: 2\nb:\n  c: true\n  d: x\n', 'x.yml');
      check('YAML by key', !!ya && !!yb && structuralDiff(ya.data, yb.data).map((c) => c.path).join(',') === 'a,b.d', '');
      const files = parseUnifiedDiff('diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n@@ -10,2 +10,3 @@\n ten\n+ten and a half\n eleven\ndiff --git a/new.md b/new.md\n--- /dev/null\n+++ b/new.md\n@@ -0,0 +1,1 @@\n+# New\n');
      check('unified diff: files, sides, gap marker', files.length === 2 && files[0].before.includes('two') && files[0].after.includes('TWO') && files[0].after.includes('⋯ lines 4–9 not in the patch') && files[1].before === '' && files[1].after === '# New', JSON.stringify(files.map((f) => f.path)));
    });

    await safe('three-way', () => {
      const base = 'a\nb\nc\nd';
      const clean = merge3(base, 'A\nb\nc\nd', 'a\nb\nc\nD');
      check('changes on different lines merge cleanly', clean.conflicts === 0 && render(clean.chunks, {}) === 'A\nb\nc\nD', render(clean.chunks, {}));
      const same = merge3(base, 'a\nB\nc\nd', 'a\nB\nc\nd');
      check('the same change on both sides is taken once', same.conflicts === 0 && render(same.chunks, {}) === 'a\nB\nc\nd', '');
      const conf = merge3(base, 'a\nmine\nc\nd', 'a\ntheirs\nc\nd');
      check('different changes to one line conflict', conf.conflicts === 1, String(conf.conflicts));
      check('conflict markers when unresolved', render(conf.chunks, {}) === 'a\n<<<<<<< mine\nmine\n=======\ntheirs\n>>>>>>> theirs\nc\nd', render(conf.chunks, {}));
      check('resolutions: theirs / both', render(conf.chunks, { 0: 'theirs' }) === 'a\ntheirs\nc\nd' && render(conf.chunks, { 0: 'both' }) === 'a\nmine\ntheirs\nc\nd', '');
      const p = parseConflicts('x\n<<<<<<< HEAD\nmine\n||||||| base\nold\n=======\ntheirs\n>>>>>>> branch\ny');
      check('conflict markers (diff3 style) parse', !!p && p.mine === 'x\nmine\ny' && p.theirs === 'x\ntheirs\ny' && p.base === 'x\nold\ny' && p.count === 1, JSON.stringify(p));
      check('no markers → null', parseConflicts('plain text') === null, '');
    });

    await safe('folders', async () => {
      const L = [toFile('src/a.ts', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;'), toFile('src/old.ts', 'line one here\nline two here\nline three here\nline four')];
      const R = [toFile('src/a.ts', 'export const a = 1;\nexport const b = 20;\nexport const c = 3;'), toFile('src/new.ts', 'line one here\nline two here\nline three here\nline four!')];
      const r = compareFolders(L, R, { ignore: '', ignoreWs: false, renames: true });
      check('rename detected', r.stats.renamed === 1 && r.entries.find((e) => e.status === 'renamed')!.oldPath === 'src/old.ts', JSON.stringify(r.stats));
      const many = Array.from({ length: 300 }, (_, i) => toFile(`f${i}.ts`, 'x' + i));
      let calls = 0;
      const ar = await compareFoldersAsync(many, many, { ignore: '', ignoreWs: false, renames: true }, () => calls++);
      check('sliced compare reports progress', ar.stats.total === 300 && calls >= 7, `${ar.stats.total}/${calls}`);
      const ab = new AbortController();
      let cancelled = false;
      try { await compareFoldersAsync(many, many, { ignore: '', ignoreWs: false, renames: true }, (n) => { if (n >= 80) ab.abort(); }, ab.signal); } catch (e) { cancelled = (e as Error).name === 'AbortError'; }
      check('Cancel stops a folder compare', cancelled, '');
      const big = Array.from({ length: 2000 }, (_, i) => toFile(`pkg${i % 20}/file${i}.ts`, `export const v${i} = ${i};\n`.repeat(20)));
      const big2 = big.map((f, i) => (i % 10 === 0 ? toFile(f.path, f.text + '// changed\n') : f));
      const mem0 = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize || 0;
      const t0 = performance.now();
      const bres = compareFolders(big, big2, { ignore: '', ignoreWs: false, renames: true });
      const ms = performance.now() - t0;
      const mem1 = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize || 0;
      check('2,000-file folder compare', bres.stats.modified === 200 && ms < 3000 && (!mem0 || mem1 - mem0 < 300 * 1048576), `${ms.toFixed(0)} ms, heap +${((mem1 - mem0) / 1048576).toFixed(0)} MB`);
    });

    await safe('exports', async () => {
      const m = diffModel('a\nb', 'a\nc');
      const svg = diffSvg(drawRows(m, 'split', 3, 100), 'T', true);
      check('SVG picture', svg.startsWith('<svg') && svg.includes('</svg>') && svg.includes('>c<'), svg.slice(0, 80));
      const pdf = textPdf('Report', pdfLines([{ path: 'x.ts', status: 'modified', model: m }], ['Summary']));
      const t = await pdf.text();
      check('PDF writer', t.startsWith('%PDF-1.4') && t.includes('/Type /Page ') && t.includes('xref') && t.trim().endsWith('%%EOF'), t.slice(0, 40));
    });

    await safe('performance', () => {
      const a = Array.from({ length: 5000 }, (_, i) => `const value${i} = compute(${i}, "text ${i % 17}");`);
      const b = a.map((l, i) => (i % 50 === 0 ? l.replace('compute', 'computeFast') : l));
      const t0 = performance.now();
      const m = diffModel(a.join('\n'), b.join('\n'));
      splitRows(m, 3);
      const ms = performance.now() - t0;
      check('5,000-line diff under 200 ms', m.hunks.length === 100 && ms < 200, `${ms.toFixed(0)} ms, ${m.hunks.length} hunks`);
    });

    await safe('controller', async () => {
      localStorage.removeItem(COMPARE_HANDOFF_KEY);
      const c = new CompareController(() => undefined, fakeReact);
      const m = c.model();
      check('text mode opens on the example', c.mode === 'text' && m.hunks.length > 0, String(m.hunks.length));
      c.setAll(true);
      check('accept all → merged equals the right side', c.merged() === c.right.replace(/\r/g, ''), '');
      c.setAll(false);
      c.toggleAccept(0);
      const one = c.merged();
      check('accept one hunk only', one !== c.left && one !== c.right, '');
      c.setMode('files');
      await c.x.readFile('left', new File(['one\ntwo\n'], 'l.txt', { type: 'text/plain' }));
      await c.x.readFile('right', new File(['one\n2\n'], 'r.txt', { type: 'text/plain' }));
      check('files mode with two picks', c.leftName === 'l.txt' && c.model().hunks.length === 1 && c.x.enc.left === 'UTF-8', `${c.leftName} ${c.model().hunks.length}`);
      await c.x.readFile('left', new File([new Uint8Array([137, 80, 78, 71, 0, 1])], 'a.bin'));
      await c.x.readFile('right', new File([new Uint8Array([137, 80, 78, 71, 0, 2])], 'b.bin'));
      check('binary files: size and SHA-256', !!c.x.bin.left && !!c.x.bin.right && c.x.bin.left.hash.length === 64 && c.x.bin.left.hash !== c.x.bin.right.hash, '');
      c.setMode('folders');
      const f = c.folder();
      check('folders mode with the sample pair', f.stats.total > 10 && f.stats.modified + f.stats.added + f.stats.renamed > 0, JSON.stringify(f.stats));
      const html = htmlReport(c.title(), [{ path: 'x.ts', status: 'modified', before: 'a', after: 'b' }], false);
      const md = markdownReport(c.title(), [{ path: 'x.ts', status: 'modified', before: 'a', after: 'b' }], false);
      check('reports render', html.includes('<table') && html.includes('</html>') && md.includes('x.ts'), '');
      c.setMode('text');
      c.example();
      c.x.startEdit(1);
      c.x.editText = 'edited first line';
      c.x.commitEdit();
      check('inline edit updates the right side and the diff', c.right.split('\n')[0] === 'edited first line' && c.model().hunks.length > 0, c.right.split('\n')[0]);
      check('sample pair exists', patchedSample().files.length === sampleProject().files.length || patchedSample().files.length > 0, '');
    });
  } finally {
    for (const [k, v] of saved) {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    }
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
