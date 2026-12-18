/**
 * OpenDevv-v0/engine/tools/git.ts
 *
 * git_status and git_diff: what changed in this workspace since it was opened (files added, modified or deleted
 * through OpenDevv), with +/− line counts and a unified diff that apply_patch and `git apply` accept. Both read
 * Workspace.changes(), so they work in every host, with or without a git repository. git_log reads the commit history
 * through the desktop app or the companion (runtime/host/git.mjs), so it exists only for a native project.
 */
import type { Engine } from '../Engine';
import type { GitLog, GitLogOptions } from '../../../runtime/host/bridge';
import { toPatch } from '../../../workspaces/src/diff';
import { normPath } from '../../../workspaces/src/paths';
import { nativeProject, type NativeProject } from '../../../workspaces/src/sources';
import { filesUnder } from './glob';
import { clampInt } from './tree';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';

/** Diff text returned per call; whole files are added until the next one would pass this. */
const MAX_DIFF_CHARS = 40000;
const MAX_LISTED = 20;
const LETTER: Record<string, string> = { added: 'A', modified: 'M', deleted: 'D' };

const pathSchema = (description: string) => ({
  type: 'object',
  properties: { path: { type: 'string', description } },
});

const none = (pre: string) => `No changes${pre ? ' under ' + pre : ''} since the workspace was opened.`;

export function gitStatusTool({ self }: ToolContext): ToolSpec {
  return {
    name: 'git_status',
    kind: 'git',
    readOnly: true,
    description:
      'List files changed in this workspace since it was opened: A added, M modified, D deleted, with +/− line counts. Works with or without git. Use git_diff to see the changes.',
    input_schema: pathSchema('Only changes under this folder or file.'),
    run: async ({ path }: any = {}) => {
      const pre = normPath(path || '');
      const changes = filesUnder(self.ws.changes(), pre);
      if (!changes.length) return none(pre);
      let add = 0;
      let del = 0;
      const rows = changes.map((c) => {
        add += c.stats.add;
        del += c.stats.del;
        return `${LETTER[c.status] || '?'} ${c.path}  +${c.stats.add} −${c.stats.del}`;
      });
      const n = changes.length;
      return `${n} changed file${n === 1 ? '' : 's'} (+${add} −${del})\n${rows.join('\n')}`;
    },
  };
}

export function gitDiffTool({ self }: ToolContext): ToolSpec {
  return {
    name: 'git_diff',
    kind: 'git',
    readOnly: true,
    description:
      'Show a unified diff of the changes made in this workspace since it was opened, for one file, a folder or everything. Works with or without git.',
    input_schema: pathSchema('File or folder to diff. Omit for all changes.'),
    run: async ({ path }: any = {}) => {
      const pre = normPath(path || '');
      const changes = filesUnder(self.ws.changes(), pre);
      if (!changes.length) return none(pre);
      let out = '';
      let shown = 0;
      for (const c of changes) {
        const one = toPatch([{ path: c.path, before: c.before, after: c.after }]);
        if (shown && out.length + one.length > MAX_DIFF_CHARS) break;
        out += one;
        shown++;
      }
      // a single file larger than the budget is cut; the note says so
      if (out.length > MAX_DIFF_CHARS) out = out.slice(0, MAX_DIFF_CHARS) + `\n[diff cut at ${MAX_DIFF_CHARS} characters]\n`;
      const rest = changes.slice(shown).map((c) => c.path);
      if (!rest.length) return out;
      const names = rest.slice(0, MAX_LISTED).join(', ') + (rest.length > MAX_LISTED ? ', …' : '');
      return `${out}[${rest.length} more changed file${rest.length === 1 ? '' : 's'} not shown: ${names}. Pass path to see one.]`;
    },
  };
}

/** The history method of the native bridge. Hosts released before git_log lack it. */
type HistoryBridge = NativeProject['bridge'] & { gitLog?(root: string, options?: GitLogOptions): Promise<GitLog> };

/** git_log for an engine that drives a native project on a host that offers it; null anywhere else. */
export function gitLogTool(self: Engine): ToolSpec | null {
  const project = nativeProject(self.ws);
  const bridge = project?.bridge as HistoryBridge | undefined;
  if (!project || self.native !== project.bridge || !bridge?.gitLog) return null;
  return {
    name: 'git_log',
    kind: 'git',
    readOnly: true,
    description:
      "Show the project's Git commit history, newest first: short hash, date, author and subject. Pass path for the commits that touched one file or folder, and skip to page back.",
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Only commits that touched this file or folder.' },
        count: { type: 'number', description: 'Commits to show, 1 to 50. Default 20.' },
        skip: { type: 'number', description: 'Newer commits to skip, to page back.' },
      },
    },
    run: async ({ path, count, skip }: any = {}) => {
      const pre = normPath(path || '');
      const n = clampInt(count, 1, 50, 20);
      const from = clampInt(skip, 0, 100000, 0);
      const log = await bridge.gitLog!(project.root, { count: n, skip: from, ...(pre && { path: pre }) });
      self.checkAbort();
      if (!log.commits.length) return from ? `No commits past the newest ${from}.` : pre ? `No commits touched ${pre}.` : 'No commits yet.';
      const rows = log.commits.map((c) => `${c.hash} ${c.date} ${c.author}: ${c.subject}`);
      const more = log.more ? `\n[Older commits remain. Call git_log with skip: ${from + log.commits.length} for the next page.]` : '';
      return rows.join('\n') + more;
    },
  };
}
