/**
 * packages/harness/src/verify/detect.ts
 *
 * The project's own verify command, found in files the project already has (first match wins):
 *   package.json    a "verify" script alone, otherwise the typecheck, lint and test scripts (build when none of them
 *                   exists), run with the package manager that packageManager or the lockfile names
 *   pyproject.toml  ruff, mypy and pytest when the file configures or depends on them, through uv, poetry or pdm when
 *                   the project is locked with one of them, otherwise with the project's .venv Python when it has one
 *   Cargo.toml      cargo test (it compiles every target first)
 *   Makefile        a verify or check target alone, otherwise its lint, typecheck and test targets
 * The steps join into one command line (`a && b`), so one approval covers a round and the first failing step ends
 * it. settings.verifyCommand (the app passes the command saved for the workspace) replaces detection.
 */
import type { Settings } from '../../../protocol/src/domain';

export type VerifyKind = 'typecheck' | 'lint' | 'test' | 'build' | 'check';

export interface VerifyStep {
  kind: VerifyKind;
  command: string;
}

export interface VerifyPlan {
  /** The command line one round runs; '' when there is nothing to run. */
  command: string;
  steps: VerifyStep[];
  /** 'settings' for a saved or passed command, the manifest it was read from, or 'none'. */
  source: 'settings' | 'package.json' | 'pyproject.toml' | 'Cargo.toml' | 'Makefile' | 'none';
}

/** The part of a workspace detection reads. */
export interface VerifyWorkspace {
  has(path: string): boolean;
  read(path: string): Promise<string>;
  list(): { path: string }[];
}

export const DEFAULT_VERIFY_ROUNDS = 2;
export const MAX_VERIFY_ROUNDS = 5;
export const DEFAULT_VERIFY_TIMEOUT = 300;

/** Verify runs unless Settings switch it off. */
export const verifyEnabled = (settings?: Partial<Settings> | null) => settings?.verify !== false;

/** Solo's fix rounds after a failed verify: 0 to 5, 2 when unset. */
export function verifyRounds(settings?: Partial<Settings> | null): number {
  const n = Number(settings?.verifyRounds);
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_VERIFY_ROUNDS, Math.floor(n))) : DEFAULT_VERIFY_ROUNDS;
}

/** Seconds one verify command may run (10 s to 1 h, 300 s when unset). */
export function verifyTimeout(settings?: Partial<Settings> | null): number {
  const n = Number(settings?.verifyTimeout);
  return Number.isFinite(n) && n > 0 ? Math.max(10, Math.min(3600, Math.floor(n))) : DEFAULT_VERIFY_TIMEOUT;
}

const joinSteps = (steps: VerifyStep[]) => steps.map((s) => s.command).join(' && ');

const readText = async (ws: VerifyWorkspace, path: string) => {
  if (!ws.has(path)) return null;
  try {
    return String((await ws.read(path)) ?? '');
  } catch {
    return null;
  }
};

/* ───────────── package.json ───────────── */

const TYPECHECK_SCRIPTS = ['typecheck', 'type-check', 'check-types', 'types', 'tsc', 'check'];
// npm init writes this placeholder test script; running it only fails.
const PLACEHOLDER = /no test specified/i;

/** The package manager a project uses: packageManager in package.json, then its lockfile, then npm. */
export function packageManager(pkg: any, ws: Pick<VerifyWorkspace, 'has'>): 'pnpm' | 'yarn' | 'bun' | 'npm' {
  const declared = String(pkg?.packageManager || '').split('@')[0];
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'bun' || declared === 'npm') return declared;
  if (ws.has('pnpm-lock.yaml')) return 'pnpm';
  if (ws.has('yarn.lock')) return 'yarn';
  if (ws.has('bun.lockb') || ws.has('bun.lock')) return 'bun';
  return 'npm';
}

/** Steps from package.json scripts. */
export function packageSteps(pkg: any, pm: string): VerifyStep[] {
  const scripts = pkg && typeof pkg.scripts === 'object' && pkg.scripts ? pkg.scripts : {};
  const usable = (name: string) => typeof scripts[name] === 'string' && !!scripts[name].trim() && !PLACEHOLDER.test(scripts[name]);
  const run = (name: string) => `${pm} run ${name}`;
  if (usable('verify')) return [{ kind: 'check', command: run('verify') }];
  const steps: VerifyStep[] = [];
  const typecheck = TYPECHECK_SCRIPTS.find(usable);
  if (typecheck) steps.push({ kind: 'typecheck', command: run(typecheck) });
  if (usable('lint')) steps.push({ kind: 'lint', command: run('lint') });
  if (usable('test')) steps.push({ kind: 'test', command: run('test') });
  if (!steps.length && usable('build')) steps.push({ kind: 'build', command: run('build') });
  return steps;
}

/* ───────────── package scripts a command runs ───────────── */

const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);

/** Script names a command line runs through a package manager: `npm run test`, `pnpm lint`, `npm test`. */
function scriptCalls(command: string): string[] {
  const words = String(command || '').split(/[\s;&|()]+/).filter(Boolean);
  const names: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!PACKAGE_MANAGERS.has(words[i].replace(/^.*\//, ''))) continue;
    let j = i + 1;
    while (j < words.length && words[j].startsWith('-')) j++;
    if (words[j] === 'run' || words[j] === 'run-script') {
      j++;
      while (j < words.length && words[j].startsWith('-')) j++;
    }
    if (j < words.length) names.push(words[j]);
  }
  return names;
}

/**
 * The package.json scripts a command line runs, each with its pre and post hooks and the scripts it runs in turn:
 * what the approval card shows beside the command, so a script body cannot hide behind `npm run test`. {} when none.
 * The host resolves the same list from the folder for its own prompt (runtime/host/processes.mjs packageScripts).
 */
export function scriptBodies(command: string, pkg: any): Record<string, string> {
  const scripts = pkg && typeof pkg.scripts === 'object' && pkg.scripts ? pkg.scripts : {};
  const out: Record<string, string> = {};
  const queue = scriptCalls(command);
  for (let n = 0; n < queue.length && n < 50; n++) {
    for (const name of [`pre${queue[n]}`, queue[n], `post${queue[n]}`]) {
      if (Object.hasOwn(out, name) || !Object.hasOwn(scripts, name) || typeof scripts[name] !== 'string') continue;
      out[name] = scripts[name];
      queue.push(...scriptCalls(scripts[name]));
    }
  }
  return out;
}

/* ───────────── pyproject.toml ───────────── */

/**
 * Steps from pyproject.toml: the tools it configures or depends on. `venv` says the project has a .venv (scans skip
 * it, so the caller asks the host); its Python then runs the tools rather than the one on PATH.
 */
export function pythonSteps(text: string, ws: VerifyWorkspace, platform = '', venv = false): VerifyStep[] {
  const runner = ws.has('uv.lock') ? 'uv run ' : ws.has('poetry.lock') ? 'poetry run ' : ws.has('pdm.lock') ? 'pdm run ' : '';
  const local = platform === 'win32' ? '.venv\\Scripts\\python.exe -m ' : '.venv/bin/python -m ';
  const python = runner || (venv ? local : `${platform === 'win32' ? 'python' : 'python3'} -m `);
  const uses = (tool: string) => new RegExp(`\\[tool\\.${tool}\\b|["'\\s]${tool}\\b`, 'i').test(text);
  const steps: VerifyStep[] = [];
  if (uses('ruff')) steps.push({ kind: 'lint', command: `${python}ruff check .` });
  if (/\[tool\.mypy\b/i.test(text)) steps.push({ kind: 'typecheck', command: `${python}mypy .` });
  const tests = ws.list().some((f) => /(^|\/)(tests?\/[^/]+\.py|test_[^/]+\.py|[^/]+_test\.py)$/.test(f.path));
  if (uses('pytest') || tests) steps.push({ kind: 'test', command: `${python}pytest -q` });
  return steps;
}

/* ───────────── Makefile ───────────── */

/** Steps from Makefile targets. */
export function makeSteps(text: string): VerifyStep[] {
  const targets = new Set([...text.matchAll(/^([A-Za-z0-9_.-]+)\s*:(?![:=])/gm)].map((m) => m[1]));
  const one = ['verify', 'check'].find((t) => targets.has(t));
  if (one) return [{ kind: 'check', command: `make ${one}` }];
  const steps: VerifyStep[] = [];
  if (targets.has('lint')) steps.push({ kind: 'lint', command: 'make lint' });
  const typecheck = ['typecheck', 'types'].find((t) => targets.has(t));
  if (typecheck) steps.push({ kind: 'typecheck', command: `make ${typecheck}` });
  if (targets.has('test')) steps.push({ kind: 'test', command: 'make test' });
  return steps;
}

/* ───────────── detection ───────────── */

/** Whether a project file exists that scans skip, such as .venv/pyvenv.cfg; asked of the host that runs commands. */
export type VerifyProbe = (path: string) => Promise<boolean>;

/** The verify steps of the project at the workspace root, and the manifest they came from. */
export async function detectVerify(ws: VerifyWorkspace, platform = '', probe?: VerifyProbe): Promise<VerifyPlan> {
  const found = (source: VerifyPlan['source'], steps: VerifyStep[]): VerifyPlan => ({ command: joinSteps(steps), steps, source });
  const pkgText = await readText(ws, 'package.json');
  if (pkgText !== null) {
    let pkg: any = null;
    try {
      pkg = JSON.parse(pkgText);
    } catch {
      pkg = null;
    }
    const steps = packageSteps(pkg, packageManager(pkg, ws));
    if (steps.length) return found('package.json', steps);
  }
  const pyproject = await readText(ws, 'pyproject.toml');
  if (pyproject !== null) {
    const venv = probe ? await probe('.venv/pyvenv.cfg').catch(() => false) : false;
    const steps = pythonSteps(pyproject, ws, platform, venv);
    if (steps.length) return found('pyproject.toml', steps);
  }
  if (ws.has('Cargo.toml')) return found('Cargo.toml', [{ kind: 'test', command: 'cargo test' }]);
  const makefile = (await readText(ws, 'Makefile')) ?? (await readText(ws, 'makefile'));
  if (makefile !== null) {
    const steps = makeSteps(makefile);
    if (steps.length) return found('Makefile', steps);
  }
  return { command: '', steps: [], source: 'none' };
}

/** The command a run verifies with: settings.verifyCommand when set, otherwise what detection finds. */
export async function resolveVerify(ws: VerifyWorkspace, settings?: Partial<Settings> | null, platform = '', probe?: VerifyProbe): Promise<VerifyPlan> {
  const saved = typeof settings?.verifyCommand === 'string' ? settings.verifyCommand.trim() : '';
  if (saved) return { command: saved, steps: [{ kind: 'check', command: saved }], source: 'settings' };
  return detectVerify(ws, platform, probe);
}
