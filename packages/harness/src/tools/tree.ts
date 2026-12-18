/**
 * OpenDevv-v0/engine/tools/tree.ts
 *
 * The tree tool: an indented outline of the folders and files under a path, with sizes. Folders below `depth`
 * collapse into a one-line summary (file count and total size), and the outline stops after `max_entries` lines with
 * a count of what was left out. Folders come first, then files, each sorted by name.
 */
import { normPath } from '../../../workspaces/src/paths';
import { filesUnder, relTo } from './glob';
import type { ToolContext } from './index';
import type { ToolSpec } from '../registry';

const DEFAULT_DEPTH = 3;
const MAX_DEPTH = 12;
const DEFAULT_ENTRIES = 200;
const MAX_ENTRIES = 1000;

interface Folder {
  folders: Map<string, Folder>;
  files: { name: string; size: number }[];
  count: number;
  bytes: number;
}

const folder = (): Folder => ({ folders: new Map(), files: [], count: 0, bytes: 0 });

/** Bytes as a short, readable size: "512 B", "3.4 KB", "1.2 MB". */
export const formatSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

const summary = (f: Folder) => `${f.count} file${f.count === 1 ? '' : 's'}, ${formatSize(f.bytes)}`;

/** A whole number from a model argument, clamped to [min, max]; anything else gives the default. */
export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

/** Outline lines for one folder's contents; `level` 1 is the first level below the root. */
function outline(dir: Folder, depth: number, level: number, indent: string, out: string[]) {
  const byName = (a: string, b: string) => a.localeCompare(b);
  for (const name of [...dir.folders.keys()].sort(byName)) {
    const sub = dir.folders.get(name)!;
    out.push(`${indent}${name}/  (${summary(sub)})`);
    if (level < depth) outline(sub, depth, level + 1, indent + '  ', out);
  }
  for (const f of [...dir.files].sort((a, b) => byName(a.name, b.name))) out.push(`${indent}${f.name}  ${formatSize(f.size)}`);
}

export function treeTool({ self }: ToolContext): ToolSpec {
  return {
    name: 'tree',
    kind: 'read',
    readOnly: true,
    description:
      'Show the folder tree under a path with file sizes. Folders deeper than depth collapse to a file count and total size. Use it to get the layout of a project or folder before reading files.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Folder to show. Omit for the workspace root.' },
        depth: { type: 'number', description: `Folder levels to expand, default ${DEFAULT_DEPTH}.` },
        max_entries: { type: 'number', description: `Most lines to return, default ${DEFAULT_ENTRIES}.` },
      },
    },
    run: async ({ path, depth, max_entries }: any = {}) => {
      const pre = normPath(path || '');
      const levels = clampInt(depth, 1, MAX_DEPTH, DEFAULT_DEPTH);
      const cap = clampInt(max_entries, 1, MAX_ENTRIES, DEFAULT_ENTRIES);
      const files = filesUnder(self.ws.list(), pre);
      if (!files.length) return `No files under ${pre || 'the workspace root'}. Use glob to find a file by name.`;
      if (files.length === 1 && files[0].path === pre) return `${pre} is a file (${formatSize(files[0].size)}).`;
      const root = folder();
      for (const f of files) {
        const parts = relTo(f.path, pre).split('/');
        const name = parts.pop()!;
        let dir = root;
        root.count++;
        root.bytes += f.size;
        for (const part of parts) {
          if (!dir.folders.has(part)) dir.folders.set(part, folder());
          dir = dir.folders.get(part)!;
          dir.count++;
          dir.bytes += f.size;
        }
        dir.files.push({ name, size: f.size });
      }
      const lines: string[] = [];
      outline(root, levels, 1, '  ', lines);
      const head = `${pre ? pre + '/' : './'}  (${summary(root)})`;
      if (lines.length <= cap) return [head, ...lines].join('\n');
      return [head, ...lines.slice(0, cap)].join('\n') +
        `\n[${lines.length - cap} more entries. Lower depth, raise max_entries or pass a subfolder as path.]`;
    },
  };
}
