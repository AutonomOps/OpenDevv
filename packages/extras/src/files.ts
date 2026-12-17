/**
 * extras/files.ts
 *
 * Projects for the Extras tools: a local folder (File System Access API, read-only), files picked with a plain file
 * input (works everywhere), the OpenDevv cloud sandbox, or the bundled sample project for an instant demo.
 * Every project is loaded into memory as text files with token estimates, skipping dependency folders, binaries and
 * anything larger than the per-file cap, exactly like the OpenDevv workspaces do.
 */
import { BINARY, MAX_FILE, SKIP_DIRS, langOf } from '../../workspaces/src/paths';
import { kv } from '../../workspaces/src/kv';
import { loadCloud } from '../../workspaces/src/sources';
import { estimateTokens } from './tokens';
import { SAMPLE_FILES, SAMPLE_NAME } from './sample';
import { IgnoreSet } from './ignore';

export interface XFile {
  path: string;
  text: string;
  size: number;
  tokens: number;
  lang: string;
  /** The file starts with a UTF-8 byte-order mark (kept out of `text`). */
  bom?: boolean;
  /** Line endings as found on disk when they are not plain LF; `text` keeps them unchanged. */
  eol?: 'crlf' | 'mixed';
  /** Not valid UTF-8: decoded with replacement characters, so `text` may differ from the file. */
  lossy?: boolean;
}

/** Why a file was left out of a project. */
export type ExcludeReason = 'binary' | 'large' | 'cap' | 'ignored';

export interface XProject {
  name: string;
  kind: 'folder' | 'files' | 'sandbox' | 'sample';
  /** Local identity for reopening a verified project. Never a path or an access grant. */
  projectId?: string;
  files: XFile[];
  /** Files left out because of the caps below. */
  skipped: number;
  /** Every file left out on purpose, with the reason (ignored folders are listed once, with a trailing slash). */
  excluded?: { path: string; reason: ExcludeReason; size?: number }[];
  /** Files that could not be read (permissions, removed while reading); the rest of the project still loads. */
  errors?: { path: string; error: string }[];
  /** The folder handle, kept so a page can read the folder again or ask for access again. */
  handle?: FileSystemDirectoryHandle;
}

/** Caps that keep a browser tab responsive on large repositories. */
export const LIMITS = { files: 1500, totalBytes: 12_000_000 };
export type Limits = typeof LIMITS;

const isSkippedDir = (name: string) => SKIP_DIRS.has(name) || name.startsWith('.');
const isBinary = (path: string) => BINARY.test(path);

/** An XFile for a path and its text; `flags` carries what decodeBytes found (BOM, CRLF, invalid UTF-8). */
export const toFile = (path: string, text: string, flags?: { bom?: boolean; lossy?: boolean }): XFile => {
  const f: XFile = { path, text, size: text.length, tokens: estimateTokens(text), lang: langOf(path) };
  const eol = eolOf(text);
  if (eol !== 'lf') f.eol = eol;
  if (flags && flags.bom) f.bom = true;
  if (flags && flags.lossy) f.lossy = true;
  return f;
};

/** 'crlf' when every line ends in CR LF, 'mixed' when both kinds occur, else 'lf'. */
export function eolOf(text: string): 'lf' | 'crlf' | 'mixed' {
  const crlf = (text.match(/\r\n/g) || []).length;
  if (!crlf) return 'lf';
  const lf = (text.match(/\n/g) || []).length - crlf;
  return lf ? 'mixed' : 'crlf';
}

/**
 * Decodes file bytes as UTF-8. A byte-order mark is noted and left out of the text; bytes that are not valid UTF-8 are
 * replaced (U+FFFD) and the file is flagged `lossy`, so pages can warn that the text may differ from the file.
 */
export function decodeBytes(buf: ArrayBuffer): { text: string; bom: boolean; lossy: boolean } {
  const u8 = new Uint8Array(buf);
  const bom = u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf;
  const body = bom ? u8.subarray(3) : u8;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body), bom, lossy: false };
  } catch {
    return { text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(body), bom, lossy: true };
  }
}

async function readOne(file: File, path: string): Promise<XFile> {
  const d = decodeBytes(await file.arrayBuffer());
  return toFile(path, d.text, d);
}

type RememberedFolder = { handle: FileSystemDirectoryHandle; projectId?: string };
const openFolders = new WeakMap<FileSystemDirectoryHandle, string>();

/** Legacy records store the handle directly. Keep them reopenable, but never
 * infer that their previous name-only selections belong to a new folder. */
export async function rememberedFolder(name: string): Promise<RememberedFolder | undefined> {
  const saved = await kv.get<RememberedFolder | FileSystemDirectoryHandle>('xhandle:' + name);
  return saved && ('handle' in saved ? saved : { handle: saved });
}

async function folderIdentity(root: FileSystemDirectoryHandle): Promise<string> {
  const active = openFolders.get(root);
  if (active) return active;
  if (typeof root.isSameEntry === 'function') {
    const saved = await rememberedFolder(root.name);
    try {
      if (saved?.projectId && await root.isSameEntry(saved.handle)) {
        openFolders.set(root, saved.projectId);
        return saved.projectId;
      }
    } catch { /* A missing or inaccessible old entry cannot prove identity. */ }
  }
  const id = crypto.randomUUID();
  openFolders.set(root, id);
  return id;
}

/** Reads a folder the user picks (Chromium browsers and the desktop app). */
export async function openFolder(limits: Limits = LIMITS): Promise<XProject> {
  if (!window.showDirectoryPicker) throw new Error('This browser cannot open folders. Use "Pick files" instead.');
  const root = await window.showDirectoryPicker({ mode: 'read' });
  return readFolder(root, limits);
}

/**
 * Reads a folder handle into a project. Dependency folders are skipped; `.gitignore` rules (in any folder) are
 * honoured; binaries, oversized files and files over the caps are listed in `excluded` with the reason; a file that
 * cannot be read is listed in `errors` instead of failing the whole read. Losing access to the folder itself throws.
 */
export async function readFolder(root: FileSystemDirectoryHandle, limits: Limits = LIMITS): Promise<XProject> {
  const files: XFile[] = [];
  const excluded: NonNullable<XProject['excluded']> = [];
  const errors: NonNullable<XProject['errors']> = [];
  const ignore = new IgnoreSet();
  let skipped = 0;
  let bytes = 0;
  const walk = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    // A .gitignore applies to its own folder and everything below it.
    try {
      const gi = await dir.getFileHandle('.gitignore');
      ignore.add(await (await gi.getFile()).text(), prefix ? prefix + '/' : '');
    } catch {
      /* no .gitignore in this folder */
    }
    for await (const [name, handle] of dir.entries()) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        if (isSkippedDir(name)) continue;
        if (ignore.ignored(path, true)) {
          excluded.push({ path: path + '/', reason: 'ignored' });
          continue;
        }
        await walk(handle as FileSystemDirectoryHandle, path);
        continue;
      }
      if (ignore.ignored(path)) {
        excluded.push({ path, reason: 'ignored' });
        continue;
      }
      try {
        const file = await (handle as FileSystemFileHandle).getFile();
        if (isBinary(path)) {
          excluded.push({ path, reason: 'binary', size: file.size });
          continue;
        }
        if (file.size > MAX_FILE || files.length >= limits.files || bytes + file.size > limits.totalBytes) {
          skipped++;
          excluded.push({ path, reason: file.size > MAX_FILE ? 'large' : 'cap', size: file.size });
          continue;
        }
        bytes += file.size;
        files.push(await readOne(file, path));
      } catch (e) {
        errors.push({ path, error: String((e && (e as Error).message) || e) });
      }
    }
  };
  await walk(root, '');
  return { name: root.name, kind: 'folder', projectId: await folderIdentity(root), files: sortFiles(files), skipped, excluded, errors, handle: root };
}

/** Reads files from an <input type="file" webkitdirectory multiple> change event. */
export async function fromFileList(list: FileList | File[], limits: Limits = LIMITS): Promise<XProject> {
  const all = Array.from(list as ArrayLike<File>);
  const entries = all.map((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const parts = rel.split('/');
    return { path: parts.length > 1 ? parts.slice(1).join('/') : rel, dirs: parts.slice(0, -1), file: f };
  });
  const name = all.length ? ((all[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '').split('/')[0] || 'Picked files' : 'Picked files';
  return readEntries(entries, name, limits);
}

/**
 * Reads loose files with their project paths (a picked folder, or files dropped on a page). `dirs` are the folder
 * names above the file, used to skip dependency folders. `.gitignore` files among the entries are honoured.
 */
export async function readEntries(entries: { path: string; dirs?: string[]; file: File }[], name: string, limits: Limits = LIMITS): Promise<XProject> {
  const files: XFile[] = [];
  const excluded: NonNullable<XProject['excluded']> = [];
  const errors: NonNullable<XProject['errors']> = [];
  const ignore = new IgnoreSet();
  let skipped = 0;
  let bytes = 0;
  for (const e of entries) {
    if (/(^|\/)\.gitignore$/.test(e.path)) ignore.add(await e.file.text(), e.path.slice(0, e.path.length - '.gitignore'.length));
  }
  for (const { path, dirs, file: f } of entries) {
    if ((dirs || path.split('/').slice(0, -1)).some(isSkippedDir)) continue;
    if (ignore.ignored(path)) {
      excluded.push({ path, reason: 'ignored' });
      continue;
    }
    if (isBinary(path)) {
      excluded.push({ path, reason: 'binary', size: f.size });
      continue;
    }
    if (f.size > MAX_FILE || files.length >= limits.files || bytes + f.size > limits.totalBytes) {
      skipped++;
      excluded.push({ path, reason: f.size > MAX_FILE ? 'large' : 'cap', size: f.size });
      continue;
    }
    try {
      files.push(await readOne(f, path));
      bytes += f.size;
    } catch (err) {
      errors.push({ path, error: String((err && (err as Error).message) || err) });
    }
  }
  return { name, kind: 'files', files: sortFiles(files), skipped, excluded, errors };
}

/** The most recent OpenDevv cloud sandbox (the AI Coding page's default workspace), or null when there is none. */
export async function openSandbox(): Promise<XProject | null> {
  const list = ((await kv.get('workspaces')) || []) as { id: string; kind: string; name: string }[];
  const rec = list.find((w) => w.kind === 'cloud');
  if (!rec) return null;
  const ws: any = await loadCloud(rec.id);
  if (!ws) return null;
  const paths: string[] = ws.list().map((x: any) => (typeof x === 'string' ? x : x.path));
  const files: XFile[] = [];
  for (const p of paths) {
    const text = await ws.read(p);
    if (typeof text === 'string') files.push(toFile(p, text));
  }
  return { name: rec.name || 'Sandbox', kind: 'sandbox', projectId: rec.id, files: sortFiles(files), skipped: 0 };
}

/** The bundled sample project: a small React + Express + Postgres shop used for demos. */
export function sampleProject(): XProject {
  return { name: SAMPLE_NAME, kind: 'sample', files: sortFiles(SAMPLE_FILES.map(([p, t]) => toFile(p, t))), skipped: 0 };
}

/** Folders first at each level, then files, alphabetically; a stable order for trees and copies. */
export function sortFiles(files: XFile[]): XFile[] {
  return files.slice().sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

/** A nested tree for display: folders with children and aggregate token counts. */
export interface TreeNode {
  name: string;
  path: string;
  dir: boolean;
  tokens: number;
  children: TreeNode[];
}

export function buildTree(files: XFile[]): TreeNode {
  const root: TreeNode = { name: '', path: '', dir: true, tokens: 0, children: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/');
      const leaf = i === parts.length - 1;
      let child = node.children.find((c) => c.name === part && c.dir === !leaf);
      if (!child) {
        child = { name: part, path, dir: !leaf, tokens: 0, children: [] };
        node.children.push(child);
      }
      child.tokens += f.tokens;
      node = child;
    });
    root.tokens += f.tokens;
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}
