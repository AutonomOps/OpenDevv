/**
 * packages/harness/src/context/nested.ts
 *
 * Nested instruction files: the AGENTS.md files in the folders a run works in (instructions.ts
 * nestedInstructionFiles). The paths named at run start (the request with its @mentions, and the prepared context) and
 * the paths each tool call reads, lists or writes bring in the files of their folders and parent folders. Each file
 * joins the run once and shares the profile's instruction budget with the root files: the run's files are fitted again
 * together (combineInstructions), so the next system prompt gives every file its share.
 *
 * A model call's system prompt stays fixed while its client runs the tool loop, so a file found during the call goes
 * back with the first tool result that touched its folder, cut to what the call's budget has left. Later calls carry it
 * in their system prompt (Engine.sys and loop.ts call). Each conversation keeps track of the files it holds (Held), so
 * none is sent twice, and agents that run side by side each get a file once.
 */
import { normPath } from '../../../workspaces/src/paths';
import { INSTRUCTIONS_FOLLOW } from '../../../providers/src/clients/toolCalls';
import { parsePatch } from '../tools/patch';
import {
  combineInstructions, instructionSection, NESTED_INSTRUCTION_FILES, nestedInstructionFiles, readInstructionFiles,
  type InstructionFile,
} from './instructions';

interface Files {
  has(path: string): boolean;
  list(): { path: string; size?: number }[];
}

interface Readable extends Files {
  read(path: string): Promise<string>;
}

/** Most paths one request and its prepared context name; a pasted log can name hundreds. */
const MAX_NAMED = 40;

/**
 * Share of the instruction budget kept free for the workspace's nested files that the run has not read yet, at most
 * their size. A system prompt holds the root files; without this room a root AGENTS.md as long as the budget leaves
 * nothing for a nested file found during the model call ("0 of 59 characters shown").
 */
export const NESTED_SHARE = 0.25;
/** Where a path ends in prose, markup and code: whitespace, quotes, brackets, separators, ":12" and "#anchor". */
const BREAK = /[\s"'`()<>[\]{},;|*!?=:#]+/;

/** Every folder that holds a file of `ws`, parents included. */
function folders(ws: Files) {
  const all = new Set<string>();
  for (const { path } of ws.list()) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) all.add(parts.slice(0, i).join('/'));
  }
  return all;
}

/** Shallowest first, then by name, as nestedInstructionFiles lists them. */
const byDepth = (a: { path: string }, b: { path: string }) =>
  a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path);

/**
 * Workspace paths `text` names: @mentions, <file path="…"> blocks, and paths in prose, code spans and lists. A file
 * counts as itself, a folder as "folder/", and a file still to be created (a name with an extension) as itself when
 * its folder exists. Text that is no workspace path (a URL, "and/or", an import relative to another file) names
 * nothing. In the order they first appear, MAX_NAMED at most.
 */
export function namedPaths(text: string, ws: Files): string[] {
  const named = new Set<string>();
  let dirs: Set<string> | null = null;
  for (const raw of String(text ?? '').split(BREAK)) {
    if (named.size >= MAX_NAMED) break;
    if (!raw.includes('/') || raw.startsWith('..')) continue;
    const path = normPath(raw.replace(/^@/, '').replace(/\.+$/, ''));
    if (!path) continue;
    dirs ||= folders(ws);
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (ws.has(path)) named.add(path);
    else if (dirs.has(path)) named.add(path + '/');
    else if (parent && dirs.has(parent) && /\.\w+$/.test(path)) named.add(path);
  }
  return [...named];
}

/**
 * The paths a tool call read, listed or wrote: its `path` (check_preview's `entry`), the files of an apply_patch diff
 * and the file a write reports. A folder counts as "folder/", so its own instruction file comes too.
 */
export function touchedPaths(ws: Files, input: unknown, out?: { diff?: { path?: unknown } | null } | null): string[] {
  const named: unknown[] = [];
  if (input && typeof input === 'object') {
    const fields = input as Record<string, unknown>;
    named.push(fields.path, fields.entry);
    if (typeof fields.patch === 'string') for (const file of parsePatch(fields.patch)) named.push(file.oldPath, file.newPath);
  }
  named.push(out?.diff?.path);
  const paths = [...new Set(named.filter((p): p is string => typeof p === 'string').map(normPath).filter(Boolean))];
  let dirs: Set<string> | null = null;
  return paths.map((path) => {
    if (ws.has(path)) return path;
    dirs ||= folders(ws);
    return dirs.has(path) ? path + '/' : path;
  });
}

/** What one conversation (a model call and the tool loop its client runs) holds of the run's nested files. */
export interface Held {
  /** Nested files whose text the conversation has, in its system prompt or with a tool result. */
  shown: Set<string>;
  /** Characters of the instruction budget the conversation has left. */
  room: number;
}

/**
 * A run's instruction files: the root files, then the nested files of the folders it works in, fitted together to
 * `limit` characters of file text. `text` and `files` are the current fit: what a new system prompt carries and what
 * the context inspector lists. `onChange` is told when nested files joined the fit.
 */
export class RunInstructions {
  text = '';
  files: InstructionFile[] = [];
  onChange?: () => void;
  private root: { path: string; text: string }[] = [];
  private nested: { path: string; text: string }[] = [];
  private bodies: string[] = [];
  /** Nested files read or being read, by path: each is read once per run. */
  private reads = new Map<string, Promise<void>>();
  /** Nested files in the current fit. */
  private fitted = 0;
  /** Every nested instruction file in the workspace, with its size (Infinity when the list gives none). */
  private present = new Map<string, number>();

  constructor(private ws: Readable, readonly limit: number) {}

  /** Reads the root files and the nested files for the paths named at run start, and fits them. */
  async load(named: string[] = []) {
    for (const { path, size } of this.ws.list()) {
      const name = path.slice(path.lastIndexOf('/') + 1);
      if (path.includes('/') && NESTED_INSTRUCTION_FILES.includes(name))
        this.present.set(path, typeof size === 'number' && size >= 0 ? size : Infinity);
    }
    this.root = await readInstructionFiles(this.ws);
    await Promise.all(nestedInstructionFiles(this.ws, named).map((path) => this.read(path)));
    this.fit();
    return this;
  }

  /** Reads a nested file once, however many tool calls touch its folder at the same time. One that cannot be read is
   * left out, like a root file. */
  private read(path: string) {
    let read = this.reads.get(path);
    if (!read) {
      read = Promise.resolve()
        .then(() => this.ws.read(path))
        .then((text) => void this.nested.push({ path, text: String(text) }), () => {});
      this.reads.set(path, read);
    }
    return read;
  }

  private fit() {
    this.fitted = this.nested.length;
    // Room for the nested files not read yet (NESTED_SHARE), so one found during a model call is not cut to nothing.
    let unread = 0;
    for (const [path, size] of this.present) if (!this.reads.has(path)) unread += size;
    const reserve = Math.min(Math.floor(this.limit * NESTED_SHARE), unread);
    const fit = combineInstructions([...this.root, ...[...this.nested].sort(byDepth)], this.limit - reserve);
    this.text = fit.text;
    this.files = fit.files;
    this.bodies = fit.bodies;
  }

  /** A new conversation. A system prompt built with the current fit holds its nested files and leaves the budget it
   * did not use; any other prompt holds no instructions. */
  held(inPrompt: boolean): Held {
    if (!inPrompt) return { shown: new Set(), room: this.limit };
    const used = this.files.reduce((n, f) => n + f.used, 0);
    return { shown: new Set(this.files.slice(this.root.length).map((f) => f.path)), room: Math.max(0, this.limit - used) };
  }

  /**
   * The text to send with a tool result that touched `touched`: the nested files of those folders that `held` does not
   * have yet, shallowest first, each cut to its share of the fit and to the room the conversation has left. A file
   * that repeats files the run already has adds nothing. '' when there is nothing to add.
   */
  async forResult(touched: string[], held: Held): Promise<string> {
    const paths = nestedInstructionFiles(this.ws, touched);
    if (!paths.length) return '';
    await Promise.all(paths.map((path) => this.read(path)));
    if (this.fitted !== this.nested.length) {
      this.fit();
      this.onChange?.();
    }
    const sections: string[] = [];
    for (const path of paths) {
      const i = this.files.findIndex((f) => f.path === path);
      if (i < 0 || held.shown.has(path)) continue;
      held.shown.add(path);
      if (!this.bodies[i]) continue;
      const { text, used } = instructionSection(path, this.bodies[i], Math.min(this.files[i].used, held.room));
      held.room -= used;
      sections.push(text);
    }
    return sections.length ? `\n\n${INSTRUCTIONS_FOLLOW}\n${sections.join('\n\n')}` : '';
  }
}
