/**
 * tools/opendevv-git.mjs
 *
 * Git helpers for the Node tools: the changes of a commit range or of the staged index as OpenDevv change inputs
 * ({ path, status, before, after } with both file texts), and the lines GitHub accepts review comments on.
 */
import { execFileSync } from 'node:child_process';

export function git(args, cwd) {
  return execFileSync('git', args, {
    cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    // Do not trigger an implicit remote fetch in a partial clone.
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
}
const show = (cwd, spec) => {
  try {
    return git(['show', spec], cwd);
  } catch {
    return null;
  }
};
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|svelte|py|go|java|kt|kts|cs|rs|php|rb|c|h|cc|cpp|hpp|swift|dart|m|mm|zig|r|cbl|cob|cpy|md|mdx|json|ya?ml|toml|sql|html|css|scss)$/i;

/** NUL-delimited paths preserve tabs, line breaks and non-ASCII names. */
function nameStatus(out) {
  const fields = out.split('\0');
  const changes = [];
  for (let i = 0; i < fields.length && fields[i];) {
    const st = fields[i++][0];
    const from = fields[i++];
    const to = st === 'R' || st === 'C' ? fields[i++] : from;
    changes.push({ st, from, to });
  }
  return changes;
}

/** Changes between two commits (three dots: what the head branch added since it left the base). */
export function rangeChanges(cwd, base, head) {
  // Use the merge base for the file contents as well as the set of paths.
  const ancestor = git(['merge-base', '--', base, head], cwd).trim();
  return nameStatus(git(['diff', '--no-ext-diff', '--no-textconv', '--name-status', '-z', '-M', ancestor, head, '--'], cwd))
    .filter((c) => TEXT.test(c.to))
    .slice(0, 400)
    .map((c) => ({
      path: c.to,
      status: c.st === 'A' ? 'added' : c.st === 'D' ? 'deleted' : c.st === 'R' ? 'renamed' : 'modified',
      before: c.st === 'A' ? null : show(cwd, `${ancestor}:${c.from}`),
      after: c.st === 'D' ? null : show(cwd, `${head}:${c.to}`),
    }));
}

/** Staged changes (pre-commit): HEAD against the index. */
export function stagedChanges(cwd) {
  let hasHead = true;
  try {
    git(['rev-parse', '--verify', 'HEAD'], cwd);
  } catch {
    hasHead = false; // the first commit of a repository
  }
  return nameStatus(git(['diff', '--no-ext-diff', '--no-textconv', '--cached', '--name-status', '-z', '-M'], cwd))
    .filter((c) => TEXT.test(c.to))
    .map((c) => ({
      path: c.to,
      status: c.st === 'A' ? 'added' : c.st === 'D' ? 'deleted' : c.st === 'R' ? 'renamed' : 'modified',
      before: c.st === 'A' || !hasHead ? null : show(cwd, `HEAD:${c.from}`),
      after: c.st === 'D' ? null : show(cwd, `:${c.to}`),
    }));
}

/**
 * path → lines a review comment may point at: every new-side line inside a hunk of `git diff -U3` (changed lines and
 * the three context lines GitHub shows around them). GitHub refuses other lines with a 422.
 */
export function commentableLines(cwd, base, head) {
  const out = new Map();
  let file = '';
  for (const ln of git(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--dst-prefix=b/', '-U3', `${base}...${head}`, '--'], cwd).split('\n')) {
    const f = ln.match(/^\+\+\+ b\/(.+?)\t?$/);
    if (f) {
      file = f[1];
      if (!out.has(file)) out.set(file, new Set());
      continue;
    }
    if (ln.startsWith('+++ /dev/null')) {
      file = '';
      continue;
    }
    const h = ln.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (h && file) {
      const a = Number(h[1]);
      const n = h[2] === undefined ? 1 : Number(h[2]);
      for (let i = 0; i < n; i++) out.get(file).add(a + i);
    }
  }
  return out;
}
