#!/usr/bin/env node
/**
 * tools/opendevv-graph-mcp.mjs
 *
 * OpenDevv-Graph on the command line. Indexes a folder on disk with the same code OpenDevv runs in the browser
 * (dist/present.js in a Node vm context, tools/opendevv-runtime.mjs) and:
 *
 *   --repo <dir> [--watch]                      stdio MCP server (newline-delimited JSON-RPC)
 *   --repo <dir> --call <tool> '<json args>'    one tool call, then exit
 *   --repo <dir> --index-only                   writes .opendevv/graph.json, GRAPH_REPORT.md, contracts.json
 *   --repo <dir> --install-hooks [--strict] [--force]
 *   --repo <dir> --uninstall-hooks
 *   --repo <dir> --hook-status
 *   --repo <dir> --hook <name>                  what the installed hooks run (pre-commit, post-commit, post-merge,
 *                                               post-checkout, post-rewrite, reindex)
 *
 * Git hooks:
 *   - the directory is the one git uses (`git rev-parse --git-path hooks`: honours core.hooksPath and linked
 *     worktrees). Husky's generated .husky/_ is never touched: the block goes into .husky/<hook>, which Husky runs.
 *     A hooks directory outside the repository (a machine-wide core.hooksPath) is refused unless --force;
 *   - OpenDevv adds one managed block (between "# >>> opendevv-graph" and "# <<< opendevv-graph") to each hook, appended
 *     to an existing hook, updated in place on reinstall, removed on uninstall; the user's own lines are kept. The
 *     block runs in a subshell, so its early exits never end the user's hook;
 *   - pre-commit reviews the staged change (warns; --strict blocks on critical findings). The other hooks start a
 *     detached re-index and return at once. Post-commit skips replays and changes limited to .opendevv/.
 *     OPENDEVV_SKIP_HOOK=1 skips everything.
 *   - node and this script are pinned by absolute path, single-quoted (paths with spaces, $ or quotes work), with a
 *     fallback to `node` on PATH.
 * The MCP server can apply renames (graph_rename with apply: true writes inside --repo only) and checks contracts
 * against the .opendevv/contracts.json of the folders in OPENDEVV_REGISTRY. Logs go to stderr. Requires Node 22.13+.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkDirectory, checkFile, diskIO, indexFolder, loadRuntime, log, openAppend, readRegistry, useDiskCache, writeAtomic } from './opendevv-runtime.mjs';
import { git, stagedChanges } from './opendevv-git.mjs';

const self = fileURLToPath(import.meta.url);
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: {
  help: { type: 'boolean', short: 'h' }, repo: { type: 'string' },
  hook: { type: 'string' }, call: { type: 'string' }, watch: { type: 'boolean' },
  'index-only': { type: 'boolean' }, 'hook-status': { type: 'boolean' },
  'install-hooks': { type: 'boolean' }, 'uninstall-hooks': { type: 'boolean' },
  strict: { type: 'boolean' }, force: { type: 'boolean' },
} });
if (options.help) {
  console.log(`Usage: node tools/opendevv-graph-mcp.mjs [--repo DIR] [mode]

No mode              Serve JSON-RPC over stdio until EOF. Add --watch to reindex after edits.
--call NAME [JSON]   Run one graph tool. graph_rename writes only with apply set to true.
--index-only         Write graph.json, GRAPH_REPORT.md and contracts.json under .opendevv/.
--hook-status        Inspect the five Git hooks without creating any files.
--install-hooks      Add managed shell blocks. Add --strict to block critical findings.
--uninstall-hooks    Remove managed blocks and preserve unrelated hook content.
--force              Allow a hooks directory outside the repository, but never symlinks.
--hook NAME          Run a managed hook or reindex. Set OPENDEVV_SKIP_HOOK=1 to skip.

Run pnpm build first for indexing. Generated parse data lives in .opendevv/cache/.`);
  process.exit(0);
}
const input = path.resolve(options.repo || process.cwd());
const hook = options.hook;
const HOOKS = ['pre-commit', 'post-commit', 'post-merge', 'post-checkout', 'post-rewrite'];
const modes = ['call', 'hook', 'index-only', 'hook-status', 'install-hooks', 'uninstall-hooks', 'watch'];
if (modes.filter(mode => options[mode]).length > 1 || Object.values(options).includes('') ||
    positionals.length > (options.call ? 1 : 0) || (options.strict && !options['install-hooks']) ||
    (options.force && !options['install-hooks'] && !options['uninstall-hooks'] && !options['hook-status']) ||
    (hook && hook !== 'reindex' && !HOOKS.includes(hook))) {
  log('Choose one mode and supply its required arguments. See --help.');
  process.exit(2);
}
if (hook && process.env.OPENDEVV_SKIP_HOOK === '1') process.exit(0);

if (!fs.existsSync(input) || !fs.statSync(input).isDirectory()) {
  log(`not a folder: ${input}`);
  process.exit(2);
}
const root = fs.realpathSync(input);

/* ═════════════ git hooks: install, uninstall, status (no runtime needed) ═════════════ */

const HOOK_VERSION = 2;
const START = '# >>> opendevv-graph';
const END = '# <<< opendevv-graph';
const LEGACY = '# OpenDevv-Graph hook'; // version 1 replaced the whole hook and kept the user's as <hook>.pre-opendevv

/** Single-quoted for sh: safe for spaces, $, backticks and double quotes. */
const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
/** Forward slashes: Git for Windows runs hooks in its sh, which reads C:/x/y. */
const shPath = (p) => p.split(path.sep).join('/');

/**
 * The directory git runs hooks from, and where OpenDevv should write. { dir, note } or { error }.
 */
function hookTarget(force) {
  let raw = '';
  let common = '';
  try {
    raw = git(['rev-parse', '--git-path', 'hooks'], root).trim();
    common = path.resolve(root, git(['rev-parse', '--git-common-dir'], root).trim());
  } catch (e) {
    return { error: `${root} is not a git repository (${String(e.message || e).split('\n')[0]})` };
  }
  if (!raw || /[\r\n\0]/.test(raw)) return { error: `git returned an unexpected hooks path: ${JSON.stringify(raw)}` };
  let dir = path.resolve(root, raw); // relative results are relative to the command's folder (the repository root)
  checkDirectory(dir);
  let note = '';
  const within = (p, base) => p === base || p.startsWith(base + path.sep);
  // Husky v9: core.hooksPath=.husky/_ holds generated stubs that run .husky/<hook>; write the user-owned file
  if (path.basename(dir) === '_' && path.basename(path.dirname(dir)) === '.husky') {
    dir = path.dirname(dir);
    note = 'Husky detected: the block goes into .husky/<hook> (Husky runs it).';
  } else if (path.basename(dir) === '.husky') note = 'Husky detected (core.hooksPath=.husky).';
  if (!within(dir, root) && !within(dir, common)) {
    if (!force) return { error: `git runs hooks from ${dir}, outside this repository (a shared core.hooksPath). Installing there would affect every repository using it. Re-run with --force to install anyway, or point core.hooksPath at a folder in this repository.` };
    note = `Installing into the shared hooks folder ${dir} (--force).`;
  }
  return { dir, note };
}

/** The managed block for one hook. */
function block(name, strict) {
  const node = shPath(process.execPath);
  const launcher = shPath(self);
  const head = [
    `${START} v${HOOK_VERSION} (installed by tools/opendevv-graph-mcp.mjs; remove with --uninstall-hooks)`,
    '(',
    '  [ "${OPENDEVV_SKIP_HOOK:-0}" = "1" ] && exit 0',
    `  NODE=${sq(node)}; [ -x "$NODE" ] || NODE=node`,
    '  TOP=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0',
    '  GIT_DIR=${GIT_DIR:-$(git rev-parse --git-dir 2>/dev/null)}',
  ];
  const run = (hook) => `  "$NODE" ${sq(launcher)} --repo "$TOP" --hook ${hook}`;
  let body = [];
  if (name === 'pre-commit') body = [`  ${strict ? 'OPENDEVV_HOOK_STRICT=1 ' : ''}"$NODE" ${sq(launcher)} --repo "$TOP" --hook pre-commit`];
  else if (name === 'post-commit')
    body = [
      '  # replayed commits during a rebase or merge are covered by post-rewrite / post-merge',
      '  [ -d "$GIT_DIR/rebase-merge" ] || [ -d "$GIT_DIR/rebase-apply" ] || [ -f "$GIT_DIR/MERGE_HEAD" ] && exit 0',
      '  CHANGED=$(git -c core.quotePath=false diff --name-only HEAD~1 HEAD 2>/dev/null || git -c core.quotePath=false diff-tree --no-commit-id --name-only -r HEAD 2>/dev/null)',
      '  [ -z "$CHANGED" ] && exit 0',
      "  printf '%s\\n' \"$CHANGED\" | grep -qv '^\\.opendevv/' || exit 0",
      run('post-commit'),
    ];
  else if (name === 'post-checkout') body = ['  [ "${3:-0}" = "1" ] || exit 0 # branch checkouts only, not single files', '  [ -d "$GIT_DIR/rebase-merge" ] || [ -d "$GIT_DIR/rebase-apply" ] && exit 0', run('post-checkout')];
  else if (name === 'post-merge') body = [run('post-merge')];
  else if (name === 'post-rewrite') body = ['  [ -t 0 ] || cat >/dev/null # git writes the rewritten shas to stdin; drain them', '  [ "${1:-}" = "rebase" ] || exit 0 # an amend was already handled by post-commit', run('post-rewrite')];
  // pre-commit: a failing review (strict mode) must fail the hook; the others never fail a git command
  const tail = name === 'pre-commit' ? [') || exit $?'] : [') || true'];
  return [...head, ...body, ...tail, END].join('\n') + '\n';
}

const read = (f) => (checkFile(f) ? fs.readFileSync(f, 'utf8') : null);
const strip = (text) => {
  const a = text.indexOf(START);
  if (a < 0) return text;
  const b = text.indexOf(END, a);
  if (b < 0) throw new Error('Incomplete managed hook block. Restore the closing marker before updating.');
  const cut = b + END.length + (text[b + END.length] === '\n' ? 1 : 0);
  return text.slice(0, a) + text.slice(cut);
};

if (options['install-hooks'] || options['uninstall-hooks'] || options['hook-status']) {
  const t = hookTarget(options.force);
  if (t.error) {
    log(t.error);
    process.exit(2);
  }
  if (t.note) log(t.note);
  const strict = options.strict;
  const report = [];
  // Preflight all outputs before changing the first hook, including legacy backups.
  for (const name of HOOKS) {
    const file = path.join(t.dir, name);
    const text = read(file);
    if (options['hook-status']) continue;
    checkFile(file + '.pre-opendevv');
    if (text) strip(text);
  }
  for (const name of HOOKS) {
    const file = path.join(t.dir, name);
    const backup = file + '.pre-opendevv';
    let text = read(file);
    // version 1 replaced the hook: put the user's own hook back first
    if (!options['hook-status'] && text && text.includes(LEGACY)) {
      text = read(backup);
      if (text != null) fs.renameSync(backup, file);
      else fs.rmSync(file);
    }
    if (options['hook-status']) {
      const m = text && text.match(/# >>> opendevv-graph v(\d+)/);
      report.push(`${name.padEnd(14)} ${!m ? 'not installed' : Number(m[1]) < HOOK_VERSION ? 'installed, out of date (run --install-hooks)' : 'installed'}${m && /OPENDEVV_HOOK_STRICT=1/.test(text) ? ' (strict)' : ''}`);
      continue;
    }
    if (options['uninstall-hooks']) {
      if (!text || !text.includes(START)) continue;
      const rest = strip(text);
      if (!rest.replace(/^#!.*\n?/, '').trim()) fs.rmSync(file);
      else writeAtomic(file, rest);
      report.push(`removed the block from ${name}`);
      continue;
    }
    // install / update
    const first = text ? text.split('\n')[0] : '';
    if (text && first.startsWith('#!') && !/\b(sh|bash|zsh|dash|ksh)\b/.test(first)) {
      report.push(`skipped ${name}: it is not a shell script (${first}); add this line yourself: node ${sq(shPath(self))} --repo "$(git rev-parse --show-toplevel)" --hook ${name}`);
      continue;
    }
    const base = text ? strip(text) : '#!/bin/sh\n';
    const out = (base.endsWith('\n') ? base : base + '\n') + block(name, strict);
    checkDirectory(t.dir, true);
    writeAtomic(file, out, 0o755);
    report.push(`${text && text.includes(START) ? 'updated' : text ? 'added to' : 'installed'} ${name}${name === 'pre-commit' && strict ? ' (strict: critical findings block the commit)' : ''}`);
  }
  for (const r of report) log(r);
  if (!report.length) log('nothing to do');
  process.exit(0);
}

/* ═════════════ post-* hooks: start a detached re-index, return at once ═════════════ */

if (hook && hook !== 'pre-commit' && hook !== 'reindex') {
  // post-commit / post-merge / post-checkout / post-rewrite: re-index in a detached process and return at once
  const logFile = path.join(fs.realpathSync(os.homedir()), '.cache', 'opendevv-hooks.log');
  checkDirectory(path.dirname(logFile), true);
  const out = openAppend(logFile);
  fs.writeSync(out, `\n[${new Date().toISOString()}] ${hook} in ${root}\n`);
  const child = spawn(process.execPath, [self, '--repo', root, '--hook', 'reindex'], { detached: true, stdio: ['ignore', out, out], windowsHide: true });
  fs.closeSync(out);
  child.unref();
  process.exit(0);
}

/* ═════════════ the runtime ═════════════ */

let R;
try {
  R = loadRuntime();
} catch (e) {
  log(String((e && e.message) || e));
  process.exit(2);
}
const G = R.G;
const out = path.join(root, '.opendevv');
if (options['index-only'] || hook === 'reindex') {
  for (const name of ['.gitignore', 'graph.json', 'GRAPH_REPORT.md', 'contracts.json', 'index.lock']) {
    checkFile(path.join(out, name));
  }
}
useDiskCache(G, root);

/** .opendevv/graph.json, GRAPH_REPORT.md and contracts.json for hooks, CI and other repositories' registries. */
function writeIndex(g, k) {
  writeAtomic(path.join(out, 'graph.json'), G.toNodeLink(g));
  writeAtomic(path.join(out, 'GRAPH_REPORT.md'), G.graphReport(g));
  const contracts = G.contractsOf(g, k);
  writeAtomic(path.join(out, 'contracts.json'), JSON.stringify({ repo: path.basename(root), name: path.basename(root), at: Date.now(), contracts }, null, 2));
  log(`wrote .opendevv/graph.json, GRAPH_REPORT.md, contracts.json (${contracts.length} contracts)`);
}

/** One re-index at a time per repository: a lock with the owner's pid, ignored when stale. */
async function withLock(fn) {
  const lock = path.join(out, 'index.lock');
  if (checkFile(lock)) {
    const [pid, at] = fs.readFileSync(lock, 'utf8').split(' ').map(Number);
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      alive = false;
    }
    if ((alive && Date.now() - at < 15 * 60 * 1000) || Date.now() - at < 5000) {
      log(`another re-index is running (pid ${pid}); skipping`);
      return;
    }
    fs.unlinkSync(lock);
  }
  const owner = `${process.pid} ${Date.now()}`;
  try {
    fs.writeFileSync(lock, owner, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    checkFile(lock);
    log('another re-index is running; skipping');
    return;
  }
  try {
    await fn();
  } finally {
    if (read(lock) === owner) fs.unlinkSync(lock);
  }
}

if (options['index-only'] || hook === 'reindex') {
  await withLock(async () => {
    const { g, k } = await indexFolder(G, root, { force: hook === 'reindex' });
    writeIndex(g, k);
  });
  process.exit(0);
}
if (hook === 'pre-commit') {
  const changes = stagedChanges(root);
  if (!changes.length) process.exit(0);
  const { g, k } = await indexFolder(G, root);
  const r = G.reviewChange(g, k, { changes, registry: readRegistry(), title: 'staged changes' });
  process.stderr.write(`\nOpenDevv-Graph pre-commit: ${r.summary}\n`);
  for (const f of r.findings.slice(0, 12)) process.stderr.write(`  ${f.severity.toUpperCase().padEnd(8)} ${f.file}:${f.line}  ${f.title}\n`);
  if (r.findings.length > 12) process.stderr.write(`  … ${r.findings.length - 12} more\n`);
  if (r.state === 'failure' && process.env.OPENDEVV_HOOK_STRICT === '1') {
    process.stderr.write('Commit blocked: critical findings (strict mode). `git commit --no-verify` skips the check; OPENDEVV_SKIP_HOOK=1 skips every OpenDevv hook.\n\n');
    process.exit(1);
  }
  process.stderr.write('\n');
  process.exit(0);
}

/* ═════════════ MCP server ═════════════ */

const watch = options.watch;
let graph = null;
let dirty = false;
async function build(force) {
  const { g } = await indexFolder(G, root, { force });
  graph = g;
  return g;
}
let building = build(false).catch((e) => {
  log('indexing failed:', e && e.stack ? e.stack : e);
  return null;
});
let watcher;
if (watch) {
  try {
    watcher = fs.watch(root, { recursive: true }, (_ev, file) => {
      if (!file || /(^|[\\/])(node_modules|\.git|dist|build|\.opendevv)([\\/]|$)/.test(String(file))) return;
      dirty = true;
    });
    log('watching for changes');
  } catch (e) {
    log('watch is not available here:', e.message || e);
  }
}

const server = G.createMcpServer({ graph: () => graph, name: 'opendevv-graph', version: R.version, io: diskIO(root), registry: () => readRegistry() });

async function handle(msg) {
  if (!msg || typeof msg.method !== 'string') return msg && msg.id != null ? { jsonrpc: '2.0', id: msg.id, error: { code: -32600, message: 'Invalid request' } } : null;
  const rename = msg.method === 'tools/call' && msg.params?.name === 'graph_rename';
  const apply = rename && msg.params.arguments?.apply;
  if (rename && apply !== undefined && typeof apply !== 'boolean') {
    return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32602, message: 'apply must be a boolean' } };
  }
  const needsIndex = !/^(initialize$|ping$|notifications\/)/.test(msg.method);
  if (dirty && needsIndex) {
    dirty = false;
    building = build(true).catch(() => graph);
  }
  if (needsIndex) await building;
  const r = JSON.parse(JSON.stringify(await server.handle(msg))); // plain objects out of the vm realm
  // a rename that wrote files: re-index before the next call
  if (apply === true) dirty = true;
  return r;
}

const call = options.call;
if (call) {
  const a = positionals[0];
  let parsed = {};
  try {
    parsed = a ? JSON.parse(a) : {};
  } catch {
    log('arguments must be JSON');
    process.exit(2);
  }
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: call, arguments: parsed } });
  const text = r && r.result ? r.result.content.map((c) => c.text).join('\n') : JSON.stringify(r);
  await new Promise(resolve => process.stdout.write(text + '\n', resolve));
  process.exit(r && r.result && !r.result.isError ? 0 : 1);
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
// Serialize requests so piped input can finish before EOF closes the process.
// A write must also finish before a later line can read the updated graph.
async function dispatch(line) {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  try {
    if (Array.isArray(msg)) {
      const replies = [];
      for (const item of msg) {
        const reply = await handle(item);
        if (reply) replies.push(reply);
      }
      if (replies.length) send(replies);
    } else {
      const r = await handle(msg);
      if (r) send(r);
    }
  } catch (e) {
    if (msg && msg.id != null) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String((e && e.message) || e) } });
  }
}
log(`serving ${root} over stdio`);
for await (const line of rl) await dispatch(line);
await building;
watcher?.close();
