/**
 * OpenDevv-v0/engine/tools/core.ts
 *
 * The tools every tool set starts with: list_files, read_file and search look at the workspace, update_todos keeps
 * the agent's todo list. They need nothing beyond the Workspace interface, so they work in every host.
 */
import type { Engine } from '../Engine';
import { SKIP_DIRS, normPath, skippedDir } from '../../../workspaces/src/paths';
import { defineTool, type ToolSpec } from '../registry';
import { numberLines } from './edits';
import { ripgrepShortlist } from './ripgrep';

/** @param numbered opt-in line numbers ("  12│text") that let a model address lines and hunks exactly */
export function coreTools(self: Engine, numbered: boolean): ToolSpec[] {
  const ws = self.ws;
  const listFiles = defineTool({
    name: 'list_files',
    kind: 'read',
    readOnly: true,
    description: 'List workspace files (optionally under a directory prefix). Returns one path per line with sizes.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Directory prefix, e.g. "src". Omit for all files.' } },
    },
    run: async ({ path }: any) => {
      const pre = normPath(path || '');
      const f = ws.list().filter((x) => !pre || x.path === pre || x.path.startsWith(pre + '/'));
      const output = f.length
        ? f
            .slice(0, 500)
            .map((x) => `${x.path}  ${x.size}b`)
            .join('\n') + (f.length > 500 ? `\n… ${f.length - 500} more` : '')
        : 'No files' + (pre ? ' under ' + pre : '');
      return { output, meta: { path: pre, files: f.length } };
    },
  });
  const readFile = defineTool({
    name: 'read_file',
    kind: 'read',
    readOnly: true,
    description:
      'Read a text file. Use offset/limit (line numbers, 1-based) for big files.' +
      (numbered ? ' Each line starts with its number and "│", which are not part of the file.' : ''),
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } },
      required: ['path'],
    },
    run: async ({ path, offset, limit }: any) => {
      // fresh: a live folder returns the version on disk, picking up edits made outside OpenDevv.
      const text = await ws.read(path, { fresh: true });
      const lines = text.split('\n');
      const a = Math.max(1, offset || 1);
      const b = Math.min(lines.length, a - 1 + (limit || 1500));
      const body = numbered ? numberLines(lines.slice(a - 1, b), a) : lines.slice(a - 1, b).join('\n');
      const output = b < lines.length || a > 1 ? `${body}\n\n[lines ${a}-${b} of ${lines.length}]` : body;
      return { output, meta: { path: normPath(path), lines: [a, b], total: lines.length } };
    },
  });
  const search = defineTool({
    name: 'search',
    kind: 'search',
    readOnly: true,
    description:
      'Search file contents with a JavaScript regular expression (case-insensitive). Returns path:line: text matches.',
    input_schema: {
      type: 'object',
      properties: { pattern: { type: 'string' }, path: { type: 'string', description: 'Optional directory prefix' } },
      required: ['pattern'],
    },
    run: async ({ pattern, path }: any) => {
      let re;
      try {
        re = new RegExp(pattern, 'i');
      } catch {
        re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      }
      const pre = normPath(path || '');
      const out = [];
      let scanned = 0;
      // The path is a folder boundary: "src" searches src/ but not src2/.
      const files = ws.list().filter((x) => (!pre || x.path === pre || x.path.startsWith(pre + '/')) && x.size < 200000);
      // With the host's ripgrep only the files it names are read, so every file can be searched (tools/ripgrep.ts).
      // rg leaves dependency and build folders out unless the path names one; a file the workspace lists in one
      // (written during the run) is read anyway.
      const named = pre.split('/').some((s) => SKIP_DIRS.has(s));
      const shortlist = await ripgrepShortlist(self, re, pre, !named);
      const limit = shortlist ? files.length : ws.kind === 'github' ? 60 : 400;
      for (const f of files.slice(0, limit)) {
        if (re.test(f.path)) out.push(`${f.path}: (path match)`);
        if (shortlist && !shortlist.has(f.path) && (named || !skippedDir(f.path))) continue;
        let t;
        try {
          t = await ws.read(f.path);
        } catch {
          continue;
        }
        scanned++;
        t.split('\n').forEach((l: any, i: any) => {
          // A line is read without the CR of a CRLF ending, as grep and rg (--crlf) read it: "a;\r" matches ;$.
          const line = l.endsWith('\r') ? l.slice(0, -1) : l;
          if (out.length < 120 && re.test(line)) out.push(`${f.path}:${i + 1}: ${line.trim().slice(0, 160)}`);
        });
        if (out.length >= 120) break;
      }
      const output =
        (out.join('\n') || 'No matches') +
        (files.length > limit ? `\n[searched ${scanned} of ${files.length} files]` : '');
      return { output, meta: { pattern, path: pre, matches: out.length, searched: scanned, ...(shortlist && { ripgrep: true }) } };
    },
  });
  const todos = defineTool({
    name: 'update_todos',
    kind: 'plan',
    description: 'Replace your todo list. Use for multi-step work and keep statuses current.',
    input_schema: {
      type: 'object',
      properties: {
        todos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              content: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
            },
            required: ['content', 'status'],
          },
        },
      },
      required: ['todos'],
    },
    run: async ({ todos }: any, agent?: any) => {
      self.todos[agent] = (todos || []).slice(0, 30);
      self.emit({ type: 'todos', agent, todos: self.todos[agent] });
      const open = self.todos[agent].filter((t: any) => t.status !== 'completed').length;
      return { output: `Todos updated · ${open} open`, meta: { open, total: self.todos[agent].length } };
    },
  });
  return [listFiles, readFile, search, todos];
}
