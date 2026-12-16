/**
 * opendevv/connect/localfs-selftest.ts
 *
 * End-to-end check of local folder writes, runnable from the console of OpenDevv.dc.html:
 *
 *   await OpenDevvModules.app.localFsSelfTest()        → { passed, failed, results: [{ name, ok, detail }] }
 *
 * It needs no folder picker: the origin private file system (navigator.storage.getDirectory()) hands out real
 * FileSystemDirectoryHandle objects with the same API a picked folder has (getFileHandle, createWritable,
 * removeEntry, getFile). A throwaway folder is created there, opened through the same localFromHandle() the
 * "Choose folder" button uses, exercised, and deleted. Nothing touches the user's settings, sessions or workspace.
 *
 * Part 1 drives the Workspace directly (what every tool call ends in). Part 2 runs the real Engine (solo strategy,
 * auto mode) with a scripted model whose tool calls go through the real toolbelt, so the whole path
 * model → tool → workspace → disk is covered, including a conflict and the .git guard.
 */
import { Engine } from '../../../harness/src/Engine';
import { localFromHandle } from '../../../workspaces/src/sources';

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

/** Writes raw content into the test folder, the way another editor would. */
async function put(root: any, p: string, data: string | Uint8Array) {
  const parts = p.split('/');
  const name = parts.pop() as string;
  let d = root;
  for (const s of parts) d = await d.getDirectoryHandle(s, { create: true });
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}

/** The raw bytes of a file in the test folder, or null when it does not exist. */
async function bytes(root: any, p: string): Promise<Uint8Array | null> {
  try {
    const parts = p.split('/');
    const name = parts.pop() as string;
    let d = root;
    for (const s of parts) d = await d.getDirectoryHandle(s);
    return new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer());
  } catch {
    return null;
  }
}

/** Exact text of a file (BOM kept as \uFEFF), or null. */
async function raw(root: any, p: string): Promise<string | null> {
  const b = await bytes(root, p);
  return b ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(b) : null;
}

export async function localFsSelfTest({ engine = true }: { engine?: boolean } = {}): Promise<{ passed: number; failed: number; results: Result[]; tools: string[] }> {
  const results: Result[] = [];
  const check = (name: string, ok: unknown, detail = '') => results.push({ name, ok: !!ok, detail: String(detail).slice(0, 200) });
  const tools: string[] = [];
  if (!navigator.storage || !navigator.storage.getDirectory) {
    check('origin private file system available', false, 'navigator.storage.getDirectory is missing');
    return { passed: 0, failed: 1, results, tools };
  }
  const opfs: any = await navigator.storage.getDirectory();
  const folderName = 'opendevv-selftest-' + Date.now().toString(36);
  const root: any = await opfs.getDirectoryHandle(folderName, { create: true });
  try {
    /* ── fixture: a small repository ── */
    await put(root, 'src/app.js', 'export const a = 1;\n');
    await put(root, 'README.md', '# demo\n');
    await put(root, 'win/crlf.txt', 'line one\r\nline two\r\n');
    await put(root, 'bom.txt', '\uFEFFhello\n');
    await put(root, 'latin1.txt', new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0a])); // "café\n" in Latin-1
    await put(root, 'obsolete.txt', 'remove me\n');
    await put(root, '.git/config', '[core]\n');
    await put(root, 'node_modules/x/index.js', 'module.exports = 1;\n');

    /* ── part 1: the workspace on a real directory handle ── */
    const ws: any = await localFromHandle(root, { remember: false });
    check('opens as a live local folder', ws.live && ws.kind === 'local' && ws.meta.access === 'fs-access');
    check('scan skips .git and node_modules', ws.paths.has('src/app.js') && !ws.paths.has('.git/config') && !ws.paths.has('node_modules/x/index.js'), [...ws.paths.keys()].join(', '));

    await ws.write('src/app.js', 'export const a = 2;\n');
    check('write reaches the disk', (await raw(root, 'src/app.js')) === 'export const a = 2;\n');
    await ws.write('src/deep/new/file.ts', 'export {};\n');
    check('creates nested folders for a new file', (await raw(root, 'src/deep/new/file.ts')) === 'export {};\n');

    const crlf = await ws.read('win/crlf.txt');
    check('CRLF file is shown with LF line ends', crlf === 'line one\nline two\n', JSON.stringify(crlf));
    await ws.write('win/crlf.txt', crlf.replace('two', '2'));
    check('CRLF line ends are kept on disk', (await raw(root, 'win/crlf.txt')) === 'line one\r\nline 2\r\n', JSON.stringify(await raw(root, 'win/crlf.txt')));
    check('new files follow the repository line ending (LF here)', !(await raw(root, 'src/deep/new/file.ts'))!.includes('\r'));

    const bom = await ws.read('bom.txt');
    check('byte-order mark is hidden from the model', bom === 'hello\n', JSON.stringify(bom));
    await ws.write('bom.txt', 'hello world\n');
    const bb = await bytes(root, 'bom.txt');
    check('byte-order mark is kept on disk', !!bb && bb[0] === 0xef && bb[1] === 0xbb && bb[2] === 0xbf && (await raw(root, 'bom.txt')) === '\uFEFFhello world\n');

    await ws.read('latin1.txt');
    let lossy = '';
    try {
      await ws.write('latin1.txt', 'cafe\n');
    } catch (e: any) {
      lossy = e.message;
    }
    const lb = await bytes(root, 'latin1.txt');
    check('a non-UTF-8 file is never rewritten', /not UTF-8/.test(lossy) && !!lb && lb[3] === 0xe9, lossy);

    let gitErr = '';
    try {
      await ws.write('.git/hooks/pre-commit', 'echo pwned\n');
    } catch (e: any) {
      gitErr = e.message;
    }
    check('nothing is written inside .git', /\.git/.test(gitErr) && (await bytes(root, '.git/hooks/pre-commit')) === null, gitErr);

    // Someone saves src/app.js in their editor after OpenDevv wrote it.
    await put(root, 'src/app.js', 'export const a = 3; // saved in another editor\n');
    let conflict: any = null;
    try {
      await ws.write('src/app.js', 'export const a = 4;\n');
    } catch (e) {
      conflict = e;
    }
    check('a write over an outside edit is refused', conflict && conflict.name === 'ConflictError' && (await raw(root, 'src/app.js')) === 'export const a = 3; // saved in another editor\n', conflict && conflict.message);
    check('after a conflict the workspace shows the disk version', (await ws.read('src/app.js')) === 'export const a = 3; // saved in another editor\n');
    await ws.write('src/app.js', 'export const a = 4;\n');
    check('the next write, based on the disk version, goes through', (await raw(root, 'src/app.js')) === 'export const a = 4;\n');

    await ws.read('README.md');
    await put(root, 'README.md', '# demo, edited outside\n');
    check('read_file picks up an outside edit to an untouched file', (await ws.read('README.md', { fresh: true })) === '# demo, edited outside\n');
    check('an outside edit is not listed as an OpenDevv change', !ws.changes().some((c: any) => c.path === 'README.md'));

    await ws.remove('src/deep/new/file.ts');
    check('delete removes the file from disk', (await bytes(root, 'src/deep/new/file.ts')) === null);

    const snap = ws.snapshot();
    await ws.write('src/app.js', 'broken(\n');
    await ws.write('src/extra.js', 'extra\n');
    const r = await ws.restore(snap);
    check('checkpoint restore rewrites the disk', (await raw(root, 'src/app.js')) === 'export const a = 4;\n' && (await bytes(root, 'src/extra.js')) === null && r.skipped.length === 0, JSON.stringify(r.skipped));

    await ws.write('src/app.js', 'export const a = 5;\n');
    const snap2 = ws.snapshot();
    await ws.write('src/app.js', 'export const a = 6;\n');
    await put(root, 'src/app.js', 'export const a = 7; // outside\n');
    const r2 = await ws.restore(snap2);
    check('restore keeps a file that changed outside OpenDevv', r2.skipped.length === 1 && (await raw(root, 'src/app.js')) === 'export const a = 7; // outside\n', JSON.stringify(r2.skipped.map((x: any) => x.path)));

    /* ── part 2: the real engine and toolbelt with a scripted model ── */
    if (engine) {
      const ws2: any = await localFromHandle(root, { remember: false });
      const events: any[] = [];
      const eng: any = new Engine({
        settings: { provider: 'builtin', model: 'claude-haiku-5-5', maxRounds: 1, threshold: 7 },
        ws: ws2,
        preview: null,
        mcp: [],
        native: null,
        emit: (ev: any) => events.push(ev),
        approve: async () => 'all',
      });
      let calls = 0;
      eng.client = {
        kind: 'scripted',
        model: 'scripted',
        maxCalls: 14,
        async complete({ tools: list, onTool }: any) {
          calls++;
          if (calls > 1) return { text: 'STATUS: DONE', usage: { in: 5, out: 2 } };
          const run = async (name: string, input: any) => {
            const t = list.find((x: any) => x.name === name);
            if (!t) return tools.push(`${name}: not offered`);
            try {
              const out = await onTool(t, input);
              tools.push(`${name}: ${String(typeof out === 'string' ? out : JSON.stringify(out)).slice(0, 140)}`);
            } catch (e: any) {
              tools.push(`${name} → error: ${String(e && e.message).slice(0, 160)}`);
            }
          };
          await run('write_file', { path: 'src/math.js', content: 'export const add = (a, b) => a + b;\n' });
          await run('edit_file', { path: 'win/crlf.txt', old_string: 'line one', new_string: 'line ONE' });
          await run('delete_file', { path: 'obsolete.txt' });
          await run('read_file', { path: 'src/app.js' });
          await put(root, 'src/app.js', '// saved in another editor while the agent worked\n');
          await run('write_file', { path: 'src/app.js', content: 'clobbered\n' });
          await run('read_file', { path: 'src/app.js' });
          await run('edit_file', { path: 'src/app.js', old_string: '// saved', new_string: '// kept and saved' });
          await run('write_file', { path: '.git/hooks/pre-commit', content: 'echo pwned\n' });
          return { text: 'Wrote src/math.js and updated the files.\nSTATUS: DONE', usage: { in: 120, out: 40 } };
        },
      };
      const res = await eng.run({ prompt: 'Add an add() helper in src/math.js', strategy: 'solo', mode: 'auto' });
      check('engine run finishes', !!res && /src\/math\.js/.test(res.text || ''), res && res.text);
      check('write_file through the toolbelt lands on disk', (await raw(root, 'src/math.js')) === 'export const add = (a, b) => a + b;\n');
      check('edit_file keeps CRLF on disk', (await raw(root, 'win/crlf.txt')) === 'line ONE\r\nline 2\r\n', JSON.stringify(await raw(root, 'win/crlf.txt')));
      check('delete_file removes the file', (await bytes(root, 'obsolete.txt')) === null);
      check('an overwrite after an outside edit is refused with a clear tool error', tools.some((t) => /write_file → error: src\/app\.js changed on disk/.test(t)), tools.find((t) => t.startsWith('write_file → error: src/app')) || '');
      check('re-read then edit applies to the outside version', (await raw(root, 'src/app.js')) === '// kept and saved in another editor while the agent worked\n', JSON.stringify(await raw(root, 'src/app.js')));
      check('the agent cannot write inside .git', tools.some((t) => /write_file → error: .*\.git/.test(t)) && (await bytes(root, '.git/hooks/pre-commit')) === null);
      const nodes = events.filter((e) => e.type === 'node');
      const last: Record<string, string> = {};
      for (const n of nodes) last[n.id] = n.state;
      check('every graph node of the run ends done', Object.keys(last).length >= 3 && Object.values(last).every((s) => s === 'done'), JSON.stringify(last));
      const changed = ws2.changes().map((c: any) => `${c.status} ${c.path}`);
      check('the changes list matches the disk', changed.includes('added src/math.js') && changed.includes('deleted obsolete.txt') && changed.includes('modified win/crlf.txt'), changed.join(', '));
    }
  } catch (e: any) {
    check('self-test crashed', false, (e && (e.stack || e.message)) || String(e));
  } finally {
    await opfs.removeEntry(folderName, { recursive: true }).catch(() => undefined);
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results, tools };
}

/**
 * A real harness run in test mode (Claude Haiku 5.5 on the built-in helper) on a throwaway OPFS project. Reports the
 * execution graph's nodes with their final states, the verdict, usage, and whether every change landed on disk.
 * Takes one to three minutes (the helper allows about 15 calls a minute). Nothing outside the OPFS folder changes.
 *
 *   await OpenDevvModules.app.harnessLiveTest()
 */
export async function harnessLiveTest({ strategy = 'harness', prompt = 'Make the button increase the number shown in #count by one on every click. Keep it in app.js.' }: { strategy?: string; prompt?: string } = {}) {
  const opfs: any = await navigator.storage.getDirectory();
  const folderName = 'opendevv-live-' + Date.now().toString(36);
  const root: any = await opfs.getDirectoryHandle(folderName, { create: true });
  const t0 = Date.now();
  const events: any[] = [];
  let res: any = null;
  let error = '';
  let ws: any = null;
  try {
    await put(root, 'index.html', '<!doctype html>\n<html>\n<body>\n  <h1>Counter</h1>\n  <div id="count">0</div>\n  <button id="inc">+1</button>\n  <script src="app.js"></script>\n</body>\n</html>\n');
    await put(root, 'app.js', '// counter logic goes here\n');
    ws = await localFromHandle(root, { remember: false });
    const eng: any = new Engine({
      settings: { provider: 'builtin', model: 'claude-haiku-5-5', maxRounds: 2, threshold: 7, enh: {} },
      ws,
      preview: null,
      mcp: [],
      native: null,
      emit: (ev: any) => events.push(ev),
      approve: async () => 'all',
    });
    try {
      res = await eng.run({ prompt, strategy, mode: 'auto' });
    } catch (e: any) {
      error = String((e && e.message) || e);
    }
    const graph = events.filter((e) => e.type === 'graph').pop();
    const last: Record<string, string> = {};
    for (const e of events) if (e.type === 'node') last[e.id] = e.state;
    const changes = ws.changes();
    const disk: string[] = [];
    for (const c of changes) {
      const now = await raw(root, c.path);
      disk.push(`${c.status} ${c.path}: ${c.status === 'deleted' ? (now === null ? 'gone' : 'STILL THERE') : now === c.after ? 'on disk' : 'DIFFERS'}`);
    }
    return {
      ok: !error,
      error,
      seconds: Math.round((Date.now() - t0) / 1000),
      strategy,
      verdict: res && res.verdict,
      text: res && String(res.text || '').slice(0, 400),
      graph: graph ? graph.nodes.map((n: any) => `${Array.isArray(n) ? n[0] : n.id}: ${last[Array.isArray(n) ? n[0] : n.id] || 'never ran'}`) : [],
      usage: eng.usage,
      model: eng.client.model,
      types: Array.from(new Set(events.map((e) => e.type))).join(' '),
      disk,
      app: await raw(root, 'app.js'),
      // Why the evaluator decided as it did: each round's scores and non-passing findings, plus the enhancement events.
      rounds: events.filter((e) => e.type === 'score').map((e) => ({ round: e.round, verdict: e.verdict, threshold: e.threshold, scores: e.scores, summary: String(e.summary || '').slice(0, 300), fails: (e.findings || []).filter((f: any) => f.status !== 'PASS').map((f: any) => `${f.criterion}: ${String(f.detail || '').slice(0, 160)}`) })),
      enh: events.filter((e) => e.type === 'enh').map((e) => `${e.id}: ${String(e.text || e.note || e.summary || '').slice(0, 120)}`),
    };
  } finally {
    await opfs.removeEntry(folderName, { recursive: true }).catch(() => undefined);
  }
}
