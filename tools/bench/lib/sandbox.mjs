/**
 * tools/bench/lib/sandbox.mjs
 *
 * The per-task sandbox and the operator that answers every approval during a run.
 *
 * A sandbox is a fresh temporary folder holding a copy of the task's starting repo and nothing else: hidden tests and
 * the reference solution stay in tools/bench. The host grants the agent this one folder.
 *
 * The operator approves an action only when it stays inside the sandbox:
 *   - shell commands run with the sandbox as their folder, name no path outside it, do not climb out with `..`, `~`
 *     or $HOME, and do not reach the network, install packages, raise privileges or control other processes;
 *   - network access is allowed for the model endpoint's origin only;
 *   - handing the task to an external CLI, starting MCP servers and anything else the host asks about are refused.
 * This is a guard against accidents, not an operating-system sandbox; docs/benchmarks/README.md says so.
 */
import { mkdtemp, readFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { copyTree, isInside, removeTree } from './files.mjs';

/** Program folders a command may name by absolute path (to run a program, never as a work folder). */
const SYSTEM_DIRS = ['/usr/bin/', '/bin/', '/usr/local/bin/', '/opt/homebrew/bin/', '/usr/sbin/', path.dirname(process.execPath) + '/'];
/** Device files a command may name exactly. */
const SYSTEM_FILES = new Set(['/dev/null', '/dev/stdout', '/dev/stderr']);

/** Programs that reach the network, raise privileges, control other processes or install software, by word. */
const DENIED = new Map([
  ...['curl', 'wget', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'netcat', 'telnet', 'ftp'].map((w) => [w, 'network access']),
  ...['sudo', 'su', 'doas', 'chown', 'launchctl', 'systemctl', 'crontab', 'osascript', 'open'].map((w) => [w, 'privileged or system command']),
  ...['kill', 'killall', 'pkill', 'shutdown', 'reboot', 'halt'].map((w) => [w, 'process control']),
  ...['npx', 'bunx', 'pnpx', 'brew', 'apt', 'apt-get', 'yum', 'dnf', 'ollama', 'docker', 'podman'].map((w) => [w, 'package or container tool']),
]);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const INSTALLS = new Set(['i', 'install', 'add', 'ci', 'update', 'upgrade', 'publish', 'exec', 'dlx', 'create', 'link']);
const PYTHON_INSTALLERS = new Set(['pip', 'pip3', 'uv', 'poetry', 'pipx', 'conda']);
const PYTHON_INSTALLS = new Set(['install', 'add', 'sync', 'download']);
const GIT_NETWORK = new Set(['push', 'pull', 'fetch', 'clone', 'remote', 'submodule']);

/** The words of a command line without quotes, each reduced to its last path segment (/usr/bin/curl is curl). */
const words = (command) =>
  command
    .split(/[\s;&|()`<>]+/)
    .map((w) => w.replace(/^['"]+|['"]+$/g, '').split('/').pop())
    .filter(Boolean);

/** Why the words of `command` reach outside the sandbox, or null. Checks every word, so `xargs curl` counts too. */
function deniedWords(command) {
  const list = words(command);
  for (let i = 0; i < list.length; i++) {
    const [word, next, third, fourth] = list.slice(i, i + 4);
    if (DENIED.has(word)) return `${DENIED.get(word)} (${word})`;
    if (PACKAGE_MANAGERS.has(word) && INSTALLS.has(next)) return `package installation (${word} ${next})`;
    if (PYTHON_INSTALLERS.has(word) && PYTHON_INSTALLS.has(next)) return `package installation (${word} ${next})`;
    if (/^python(?:3(?:\.\d+)?)?$/.test(word) && next === '-m' && PYTHON_INSTALLERS.has(third) && PYTHON_INSTALLS.has(fourth)) {
      return `package installation (${third} ${fourth})`;
    }
    if (word === 'git' && GIT_NETWORK.has(next)) return `network git command (git ${next})`;
  }
  return null;
}

/** Why `command` may not run in the sandbox at `root`, or null when it may. */
export function commandProblem(command, root) {
  if (typeof command !== 'string' || !command.trim()) return 'empty command';
  if (/(?:^|[\s/'"=:(])\.\.(?=$|[\s/'"):;|&])/.test(command)) return 'leaves the sandbox through ..';
  if (/(?:^|[\s'"=:(])~(?=$|[\s/'"])/.test(command) || /\$\{?(?:HOME|TMPDIR|OLDPWD|USER)\b/.test(command)) return 'refers to a folder outside the sandbox';
  const denied = deniedWords(command);
  if (denied) return denied;
  for (const match of command.matchAll(/(?:^|[\s'"=:(<>])(\/[^\s'"();|&<>]*)/g)) {
    const named = match[1].replace(/\/+$/, '') || '/';
    if (root && isInside(root, named)) continue;
    if (SYSTEM_FILES.has(named) || SYSTEM_DIRS.some((dir) => named.startsWith(dir))) continue;
    return `names ${named}, which is outside the sandbox`;
  }
  return null;
}

/** The project name the agent sees: the package or project name of the starting repo, else "project". */
async function repoName(task) {
  const read = async (file) => {
    try {
      return await readFile(path.join(task.repoDir, file), 'utf8');
    } catch {
      return '';
    }
  };
  const pkg = await read('package.json');
  let name = '';
  try {
    name = pkg ? JSON.parse(pkg).name || '' : '';
  } catch {
    name = '';
  }
  if (!name) name = ((await read('pyproject.toml')).match(/^name\s*=\s*"([^"]+)"/m) || [])[1] || '';
  return /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(name) ? name : 'project';
}

/**
 * Creates the sandbox for one task under `root` (a per-run temporary folder). Returns the resolved folder, the name the
 * agent sees and a cleanup function.
 */
export async function createSandbox(task, { root = os.tmpdir() } = {}) {
  const base = await mkdtemp(path.join(root, `${task.id}-`));
  const name = await repoName(task);
  await copyTree(task.repoDir, path.join(base, name));
  const dir = await realpath(path.join(base, name));
  return { dir, base, name, cleanup: () => removeTree(base) };
}

/**
 * The operator for one run. `confirm` answers the host's prompts (createHost); `approve` answers the engine's approval
 * requests. Every decision is kept in `decisions` for the results.
 */
export function createOperator({ sandboxDir, modelOrigin }) {
  const decisions = [];
  const decide = (kind, allowed, detail, reason = null) => {
    decisions.push({ kind, allowed, detail: String(detail ?? '').slice(0, 300), ...(reason ? { reason } : {}) });
    return allowed;
  };

  async function confirm(title, details = {}) {
    if (title === 'Allow this service for the current session?') {
      const origin = String(details.origin || '');
      return decide('network', origin === modelOrigin, origin, origin === modelOrigin ? null : 'not the model endpoint');
    }
    if (title === 'Run this shell command once?' || title === 'Start this background command?') {
      let cwd = String(details.cwd || '');
      try {
        cwd = await realpath(cwd);
      } catch {
        return decide('command', false, details.command, 'unknown folder');
      }
      if (!isInside(sandboxDir, cwd)) return decide('command', false, details.command, 'runs outside the sandbox');
      // The host lists the package.json scripts the command runs (with their pre and post hooks): each is screened too.
      let problem = commandProblem(details.command, sandboxDir);
      for (const [name, body] of Object.entries(details.scripts && typeof details.scripts === 'object' ? details.scripts : {})) {
        const found = problem ? null : commandProblem(String(body), sandboxDir);
        if (found) problem = `script ${name}: ${found}`;
      }
      return decide('command', !problem, details.command, problem);
    }
    return decide('host', false, title, 'not part of a benchmark run');
  }

  async function approve(request = {}) {
    if (request.tool === 'run_command') {
      const problem = commandProblem(request.command, sandboxDir);
      // The host asks again with the folder; this answer only screens the command text.
      return problem ? (decide('command', false, request.command, problem), 'no') : 'yes';
    }
    if (typeof request.path === 'string') {
      const rel = request.path.replace(/\\/g, '/');
      const ok = !!rel && !rel.startsWith('/') && !rel.split('/').includes('..');
      return decide('file', ok, rel, ok ? null : 'path outside the sandbox') ? 'yes' : 'no';
    }
    decide(request.tool || 'unknown', false, request.label || request.command || '', 'not part of a benchmark run');
    return 'no';
  }

  return { confirm, approve, decisions };
}
