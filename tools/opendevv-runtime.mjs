/**
 * tools/opendevv-runtime.mjs
 *
 * Shared by the Node tools (MCP server, git hooks and CodeHawk CI). Loads the OpenDevv-Graph runtime
 * (apps/web/dist/dist/present.js, the same code the app runs in the browser) in a browser-like vm context, reads a repository from
 * disk the way the app reads a folder, and keeps the parse cache in <repo>/.opendevv/cache so later runs only re-parse
 * files whose content changed. Requires Node 22.13+.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const log = (...a) => process.stderr.write('[opendevv] ' + a.map(String).join(' ') + '\n');

/** OpenDevvPresent.graph from dist/present.js (throws with a readable message when it cannot load). */
export function loadRuntime() {
  const bundlePath = path.join(here, '..', 'apps', 'web', 'dist', 'dist', 'present.js');
  if (!fs.existsSync(bundlePath)) throw new Error(`missing ${bundlePath}: run pnpm build first.`);
  const store = new Map();
  const win = {
    console: { log, info: log, warn: log, error: log, debug: () => {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    AbortController,
    MessageChannel,
    Blob,
    atob,
    btoa,
    fetch: async () => { throw new Error('The graph runtime is offline.'); },
    crypto: globalThis.crypto,
    structuredClone,
    navigator: { userAgent: 'node', hardwareConcurrency: 4, language: 'en' },
    location: { href: 'file:///opendevv', search: '', hash: '', origin: 'null' },
    // the contract registry and graph memory use localStorage; keep them in memory for one run
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    requestAnimationFrame: (fn) => setTimeout(() => fn(performance.now()), 16),
    cancelAnimationFrame: (t) => clearTimeout(t),
    requestIdleCallback: (fn) => setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 40 }), 0),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    postMessage: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    React: { createElement: () => null, Component: class {}, Fragment: 'f', useState: (v) => [v, () => {}], useEffect: () => {}, useRef: () => ({ current: null }), useMemo: (f) => f(), useCallback: (f) => f },
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), win, { filename: 'present.js' });
  const G = win.OpenDevvPresent && win.OpenDevvPresent.graph;
  if (!G || !G.createMcpServer) throw new Error('dist/present.js does not expose OpenDevvPresent.graph; rebuild the bundles.');
  return { G, win, version: String(win.OpenDevvPresent.version || '1.0.0') };
}

// Generated paths may already exist in an untrusted checkout. Inspect every
// component, including dangling links, before creating a missing directory.
export function checkDirectory(dir, create = false) {
  const abs = path.resolve(dir);
  let current = path.parse(abs).root;
  for (const part of abs.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let entry = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!entry) {
      if (!create) return false;
      try {
        fs.mkdirSync(current, { mode: 0o700 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      entry = fs.lstatSync(current);
    }
    if (!entry.isDirectory()) throw new Error('Refusing symlink or non-directory: ' + current);
  }
  return true;
}

export function checkFile(file) {
  file = path.resolve(file);
  if (!checkDirectory(path.dirname(file))) return undefined;
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Refusing linked or non-regular file: ' + file);
  return stat;
}

// Only a freshly created, private temporary file is opened for writing.
// Renaming it within the same directory also prevents partial cache reads.
export function writeAtomic(file, text, mode) {
  file = path.resolve(file);
  const existing = checkFile(file);
  const tmp = path.join(path.dirname(file), '.opendevv-' + crypto.randomUUID() + '.tmp');
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, text);
      fs.fchmodSync(fd, mode ?? (existing ? existing.mode & 0o777 : 0o600));
    } finally {
      fs.closeSync(fd);
    }
    checkFile(file);
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

// Job summaries and hook logs must retain their existing inode and data.
// The caller owns the returned descriptor.
export function openAppend(file) {
  file = path.resolve(file);
  checkFile(file);
  const { O_APPEND, O_CREAT, O_WRONLY, O_NOFOLLOW } = fs.constants;
  const fd = fs.openSync(file, O_APPEND | O_CREAT | O_WRONLY | O_NOFOLLOW, 0o600);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Refusing unsafe append: ' + file);
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}

/** The browser indexer does not await persistence. Finish the cache write before CLI exit. */
export function useDiskCache(G, root) {
  const dir = path.join(root, '.opendevv', 'cache');
  const file = (k) => path.join(dir, crypto.createHash('sha1').update(k).digest('hex').slice(0, 20) + '.json');
  checkDirectory(dir, true);
  // The key-value layer normally treats storage errors as cache misses.
  // Fail early if the checkout supplies a linked cache entry.
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.json')) checkFile(path.join(dir, name));
  ensureIgnored(root);
  G.setKvBackend({
    get: async (k) => {
      try {
        if (!checkFile(file(k))) return undefined;
        return JSON.parse(await fs.promises.readFile(file(k), 'utf8'));
      } catch {
        return undefined;
      }
    },
    set: async (k, v) => writeAtomic(file(k), JSON.stringify(v)),
    del: async (k) => { if (checkFile(file(k))) fs.unlinkSync(file(k)); },
  });
}

/** .opendevv/ holds generated files only; its own .gitignore ("*") keeps it out of git status. */
export function ensureIgnored(root) {
  const dir = path.join(root, '.opendevv');
  checkDirectory(dir, true);
  const gi = path.join(dir, '.gitignore');
  if (!checkFile(gi)) fs.writeFileSync(gi, '# generated by OpenDevv-Graph\n*\n', { flag: 'wx' });
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'coverage', 'vendor', '.venv', 'venv', '__pycache__', 'target', '.idea', '.vscode', '.turbo', '.cache', 'Pods', 'DerivedData', '.opendevv', '.husky']);
const MAX_FILES = 20000;

/** A folder on disk as an OpenDevv workspace (list, has, read). The id is stable, so the parse cache is reused. */
export function diskWorkspace(root) {
  const files = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (files.length >= MAX_FILES) return;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !(e.name.startsWith('.') && e.name !== '.github')) walk(p);
      } else if (e.isFile()) {
        try {
          files.push({ path: path.relative(root, p).split(path.sep).join('/'), size: fs.statSync(p).size });
        } catch {
          /* vanished while listing */
        }
      }
    }
  };
  walk(root);
  const set = new Set(files.map((f) => f.path));
  return {
    id: `disk:${root}`,
    name: path.basename(root),
    kind: 'local',
    list: () => files,
    has: (p) => set.has(p),
    read: async (p) => {
      if (!set.has(p)) throw new Error('File is outside the workspace index')
      return diskIO(root).read(p)
    },
  };
}

/** Reads and writes inside `root` only (rename apply). */
export function diskIO(root) {
  const base = fs.realpathSync(root);
  const inside = (p) => {
    const abs = path.resolve(base, p);
    if (!abs.startsWith(base + path.sep) || fs.realpathSync(abs) !== abs || !fs.statSync(abs).isFile()) throw new Error(`outside the repository: ${p}`);
    return abs;
  };
  return {
    read: async (p) => fs.promises.readFile(inside(p), 'utf8'),
    write: async (p, text) => writeAtomic(inside(p), text),
  };
}

/** Indexes a folder: graph + knowledge layer. `force` re-reads every file (watch mode, after a rename). */
export async function indexFolder(G, root, { force = false } = {}) {
  const t0 = Date.now();
  const ws = diskWorkspace(root);
  const g = await G.ensureGraph(ws, { force });
  if (g.status !== 'ready') throw new Error(g.error || 'indexing failed');
  const k = await G.ensureKnowledge(g, (p) => ws.read(p)).catch((e) => (log('knowledge layer:', e.message || e), null));
  log(`indexed ${ws.name}: ${g.stats.files} files, ${g.stats.symbols} symbols, ${g.stats.edges} relations (${g.stats.cached} from cache) in ${Date.now() - t0} ms`);
  return { g, k, ws };
}

/** Same key the app uses for the contract registry (src/opendevv-graph/contracts.ts repoKey). */
export const repoKey = (name) => (String(name || '').trim().split(/[\\/]/).filter(Boolean).pop() || String(name || '')).replace(/\.git$/i, '').toLowerCase();

/**
 * Contract registry for cross-repository checks: every `.opendevv/contracts.json` written by --index-only or the
 * hooks in the folders named by OPENDEVV_REGISTRY (separated by the platform delimiter), plus `extra` folders.
 */
export function readRegistry(extra = []) {
  const reg = { version: 1, repos: {} };
  const dirs = [...(process.env.OPENDEVV_REGISTRY || '').split(path.delimiter).filter(Boolean), ...extra];
  for (const d of dirs) {
    try {
      const file = path.join(fs.realpathSync(d), '.opendevv', 'contracts.json');
      if (!checkFile(file)) continue;
      const r = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (r && Array.isArray(r.contracts)) reg.repos[repoKey(r.name || r.repo || d)] = { ...r, repo: repoKey(r.name || r.repo || d) };
    } catch {
      /* no registry there */
    }
  }
  return reg;
}
