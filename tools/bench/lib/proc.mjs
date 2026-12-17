/**
 * tools/bench/lib/proc.mjs
 *
 * Runs one command for scoring or validation: no shell, a small fixed environment, its own process group (so a test
 * that leaves children behind is stopped with them) and a hard timeout. `node` always means the Node binary running
 * the benchmark, so every check uses the same version.
 */
import { spawn } from 'node:child_process';

const windows = process.platform === 'win32';
const KEEP = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'PATHEXT', 'USERPROFILE'];
const MAX_OUTPUT = 4 * 1024 * 1024;

/** The environment for checks: the essentials of this process plus `extra`. No bytecode caches, no colour codes. */
export function checkEnvironment(extra = {}) {
  const env = {};
  for (const key of KEEP) if (process.env[key]) env[key] = process.env[key];
  return { ...env, PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1', NO_COLOR: '1', FORCE_COLOR: '0', ...extra };
}

function stopGroup(child) {
  if (!child.pid) return;
  try {
    if (windows) child.kill('SIGKILL');
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

/**
 * Runs `argv` in `cwd`. Resolves (never rejects for a failing command) with the exit code, both streams (the newest
 * 4 MiB of each), whether the timeout stopped it and how long it took. A command that cannot start resolves with
 * code null and the error text in stderr.
 */
export function runCommand(argv, { cwd, timeoutMs = 60_000, env = checkEnvironment(), signal } = {}) {
  const [bin, ...args] = argv;
  const file = bin === 'node' ? process.execPath : bin;
  const started = Date.now();
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(file, args, { cwd, env, detached: !windows, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolve({ code: null, signal: null, stdout: '', stderr: String(error.message || error), timedOut: false, ms: 0 });
      return;
    }
    const out = { stdout: [], stderr: [], bytes: { stdout: 0, stderr: 0 } };
    const keep = (name) => (chunk) => {
      out[name].push(chunk);
      out.bytes[name] += chunk.length;
      while (out.bytes[name] > MAX_OUTPUT && out[name].length > 1) out.bytes[name] -= out[name].shift().length;
    };
    child.stdout.on('data', keep('stdout'));
    child.stderr.on('data', keep('stderr'));
    let timedOut = false;
    let failed = '';
    const timer = setTimeout(() => {
      timedOut = true;
      stopGroup(child);
    }, timeoutMs);
    const abort = () => stopGroup(child);
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', (error) => {
      failed = String(error.message || error);
    });
    child.once('close', (code, sig) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      // A test runner can leave background children; the group goes with it.
      stopGroup(child);
      resolve({
        code: failed ? null : code,
        signal: sig,
        stdout: Buffer.concat(out.stdout).toString('utf8'),
        stderr: (failed ? failed + '\n' : '') + Buffer.concat(out.stderr).toString('utf8'),
        timedOut,
        ms: Date.now() - started,
      });
    });
  });
}

/**
 * Settles `promise` or rejects after `ms` with an error marked `timeout: true`. `onTimeout` runs first, so the caller
 * can stop the work it started (abort a run, kill a process).
 */
export function withTimeout(promise, ms, label, onTimeout) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try {
        onTimeout?.();
      } finally {
        reject(Object.assign(new Error(`${label} timed out after ${Math.round(ms / 1000)} s`), { timeout: true }));
      }
    }, ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}
