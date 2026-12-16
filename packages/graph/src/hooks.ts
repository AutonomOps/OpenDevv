/**
 * opendevv-graph/hooks.ts
 *
 * Git hooks keep OpenDevv-Graph in step with the repository outside the browser. Browsers cannot mark files
 * executable, so OpenDevv does not write hooks into a folder itself: the Node launcher installs them
 * (tools/opendevv-graph-mcp.mjs --install-hooks). This module writes the guide that Settings → OpenDevv-Graph → Git
 * hooks downloads; docs/git-hooks.md is generated from the same text.
 */
export function gitHooksGuide(repoName: string): string {
  const cmd = 'node /path/to/opendevv/tools/opendevv-graph-mcp.mjs';
  return [
    `# Git hooks for ${repoName}`,
    '',
    'Run these at the root of the repository (Node 20 or newer, git 2.9 or newer). Replace /path/to/opendevv with the folder of the OpenDevv checkout, for example /path/to/OpenDevv.',
    '',
    '```bash',
    `${cmd} --repo . --install-hooks            # warn on risky commits`,
    `${cmd} --repo . --install-hooks --strict   # block commits with critical findings`,
    `${cmd} --repo . --hook-status              # what is installed, and whether it is current`,
    `${cmd} --repo . --uninstall-hooks          # remove OpenDevv's part, keep yours`,
    '```',
    '',
    '| Hook | What it does |',
    '|---|---|',
    '| pre-commit | Reviews the staged change with the graph: callers outside the change, untested symbols, data flows from input to a sink, response fields clients still read, contracts other repositories use. Prints the findings; with --strict, critical findings stop the commit. |',
    '| post-commit | Re-indexes in the background (the commit returns at once) and writes .opendevv/graph.json, .opendevv/GRAPH_REPORT.md and .opendevv/contracts.json. Skipped while a rebase or merge is in progress and for commits that only touched .opendevv/. |',
    '| post-merge, post-checkout | The same re-index after a merge or a branch switch (not after checking out single files). |',
    '| post-rewrite | The same re-index once a rebase finishes (the commits it replays are skipped by post-commit). |',
    '',
    'How it fits with your setup:',
    '',
    '- The hooks go where git runs them (`git rev-parse --git-path hooks`), so `core.hooksPath` and linked worktrees work. With Husky (`core.hooksPath=.husky/_`) the block goes into `.husky/<hook>`, the file Husky runs, never into its generated `_` folder.',
    '- A hooks folder outside the repository (a machine-wide `core.hooksPath`) is refused unless you add `--force`, because every repository using it would get the hooks.',
    "- Each hook gets one marked block (`# >>> opendevv-graph` … `# <<< opendevv-graph`), appended to a hook you already have and updated in place when you install again. Your own lines are kept; the block runs in a subshell, so it never ends your hook early. A hook written in another language (a Python shebang) is left alone and the installer prints the line to add.",
    '- node and the launcher are pinned by absolute path (falling back to `node` on PATH), which matters for git GUIs that start with a short PATH.',
    '- Skip once: `git commit --no-verify` (pre-commit only). Skip everything: `OPENDEVV_SKIP_HOOK=1 git …`.',
    '- The parse cache lives in .opendevv/cache, so the pre-commit review and re-indexes only parse files whose content changed. .opendevv/ ignores itself (its own .gitignore).',
    '- Background re-indexes write to ~/.cache/opendevv-hooks.log and take a lock (.opendevv/index.lock), so two never run at once.',
    '',
    'Cross-repository contracts: set OPENDEVV_REGISTRY to the other repositories (separated by `:` on macOS and Linux, `;` on Windows). The pre-commit review then reads their .opendevv/contracts.json and names consumers a removed route, tool or event, a dropped response field or a package version outside their range would break.',
    '',
    '```bash',
    'export OPENDEVV_REGISTRY=~/code/web-app:~/code/billing-service',
    '```',
  ].join('\n');
}
