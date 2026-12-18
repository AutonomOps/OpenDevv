/**
 * OpenDevv-v0/workspace/sources.ts
 *
 * Workspace sources: the in-browser cloud sandbox (IndexedDB), a local folder through the File System Access API,
 * a read-only import from a plain file input, and the desktop app's native file system.
 */
import { Workspace } from './Workspace';
import { kv } from './kv';
import { assertWritable, decodeText, encodeText, exportText, fsAccessSource, nativeSource, writeExclusive, type TextFormat } from './localfs';
import { normPath, skipPath } from './paths';
import { TEMPLATES } from './templates';
import type { NativeBridge } from '../../protocol/src/domain';

/** The project id can be saved. Only the live workspace holds a grant, bound
 * to the host that issued it and never exposed by describe() or Recent. */
export type NativeProject = Readonly<{ bridge: NativeBridge; root: string }>;
const nativeProjects = new WeakMap<Workspace, NativeProject>();
export function nativeProject(ws?: Workspace | null): NativeProject | undefined {
  return ws ? nativeProjects.get(ws) : undefined;
}

export async function createCloud(name = 'Untitled sandbox', template = 'web') {
  const files = ((TEMPLATES as any)[template] || TEMPLATES.web).files;
  const ws = new Workspace({ kind: 'cloud', name, source: memorySource({}) });
  for (const [p, t] of Object.entries(files)) ws.cur.set(p, t);
  try {
    await ws.persist();
  } catch (error) {
    // The first-run UI can still show the starter when storage is blocked.
    // Mutations must later commit successfully before reporting a save.
    if (!(error instanceof DOMException)) throw error;
    console.warn('[opendevv-v0] could not persist starter sandbox', error);
  }
  return ws;
}

export async function loadCloud(id?: any) {
  const rec = await kv.get('ws:' + id);
  if (!rec || !id || rec.id !== id || rec.kind !== 'cloud' || !rec.files) return null;
  const ws = new Workspace({
    id: rec.id,
    kind: 'cloud',
    name: rec.name,
    source: memorySource({}),
    meta: rec.meta || {},
  });
  for (const [p, t] of Object.entries(rec.files || {})) ws.cur.set(p, t);
  if (typeof rec.revision === 'string') ws.revision = rec.revision;
  return ws;
}

function memorySource(files?: any) {
  return {
    scan: async () => Object.entries(files).map(([path, t]: any) => ({ path, size: t.length })),
    load: async (p?: any) => {
      if (!(p in files)) throw new Error('missing ' + p);
      return files[p];
    },
  };
}

export const canPickDirectory = () =>
  typeof window !== 'undefined' && (!!window.opendevvNative?.pickFolder || 'showDirectoryPicker' in window);

/** File System Access API: read + write straight to disk (Chromium, Electron). */
export async function openLocalFolder() {
  if (window.opendevvNative?.pickFolder) return openNativeFolder();
  const handle = await window.showDirectoryPicker!({ mode: 'readwrite' });
  return localFromHandle(handle);
}

// A directory handle read from IndexedDB is a clone, so comparing entries
// takes an asynchronous call. Serialize that check and deletion with writers
// in other tabs, or with this document's writes on hosts without Web Locks.
let lastFolderTask = Promise.resolve();
function withLastFolderLock(task: () => Promise<void>): Promise<void> {
  const run = async () => {
    const locks = globalThis.navigator?.locks;
    if (locks) await locks.request('opendevv.local:last', task);
    else await task();
  };
  lastFolderTask = lastFolderTask.then(run).catch(() => {
    // Restricted origins can deny locks as well as persistent storage.
  });
  return lastFolderTask;
}

/** Forget only the last-folder shortcut owned by this project. */
export function forgetLastFolder(handle: FileSystemDirectoryHandle): Promise<void> {
  return withLastFolderLock(async () => {
    const last = await kv.get<FileSystemDirectoryHandle>('local:last');
    if (last && await handle.isSameEntry(last)) await kv.del('local:last');
  });
}

/**
 * Opens a folder handle as a live workspace: every agent write goes to disk through localfs.ts (atomic swap-file
 * writes, conflict detection, CRLF / BOM round-trip, no writes inside .git). Call it from a click: a handle restored
 * from IndexedDB usually comes back as 'prompt' and requestPermission() needs the user's gesture.
 * `remember: false` keeps it out of "re-open last folder" (self-tests use a private OPFS folder).
 */
export async function localFromHandle(handle?: any, { remember = true }: { remember?: boolean } = {}) {
  const perm = await handle.queryPermission?.({ mode: 'readwrite' });
  if (perm && perm !== 'granted') {
    const r = await handle.requestPermission({ mode: 'readwrite' });
    if (r !== 'granted') throw new Error('Write permission was not granted for ' + handle.name);
  }
  const source = fsAccessSource(handle);
  const ws = new Workspace({ kind: 'local', name: handle.name, source, meta: { access: 'fs-access' } });
  try {
    await ws.scan();
  } catch (e) {
    if (e && (e as any).name === 'NotFoundError')
      throw Object.assign(new Error(`The folder "${handle.name}" is no longer where it was (moved, renamed or deleted). Choose it again or remove it from OpenDevv.`), { name: 'NotFoundError' });
    throw e;
  }
  ws.meta.scannedAt = Date.now();
  ws.meta.capped = ws.paths.size >= 4000;
  Object.defineProperty(ws, 'handle', { value: handle, enumerable: false }); // for the store's per-folder save
  if (remember) await withLastFolderLock(() => kv.set('local:last', handle));
  return ws;
}

/* ───────────── folder access rules (File System Access API) ───────────── */

/** True when this page runs inside a frame from another origin (pickers throw SecurityError there). */
export function inForeignFrame(): boolean {
  try {
    if (window.top === window) return false;
    return !window.top!.location.href; // same-origin parents are readable
  } catch {
    return true;
  }
}

/**
 * Why read-write folder access is not available here, or '' when it is. Browsers only show folder pickers in secure
 * contexts (https, http://localhost, file://), at top level or in same-origin frames, and only during a click.
 */
export function folderAccessBlock(): '' | 'native' | 'insecure' | 'unsupported' | 'frame' {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.opendevvNative?.pickFolder) return '';
  if (!window.isSecureContext) return 'insecure';
  if (typeof window.showDirectoryPicker !== 'function') return 'unsupported';
  if (inForeignFrame()) return 'frame';
  return '';
}

/** Compare actual entries, including older name-based ids. A gap in Recent
 * must not hide another match or let a new folder inherit an evicted id. */
export async function localIdFor(handle: FileSystemDirectoryHandle, known: { id: string; kind: string; meta?: { access?: string } }[]): Promise<string> {
  for (const { id, kind, meta } of known) {
    if (kind !== 'local' || !id.startsWith('local:') || (meta?.access && meta.access !== 'fs-access')) continue;
    const saved = await kv.get('handle:' + id);
    try {
      if (saved && await handle.isSameEntry(saved)) return id;
    } catch {
      continue;
    }
  }
  return 'local:' + crypto.randomUUID();
}

/**
 * Read-only imports: writes the workspace's changes into a folder the user picks (changed and new files written,
 * deleted files removed). The folder must have the imported folder's name unless `anyName` is set.
 */
export async function saveChangesToFolder(ws: Workspace, anyName = false): Promise<{ folder: string; written: number; removed: number; failed: string[] }> {
  if (typeof window.showDirectoryPicker !== 'function') throw new Error('This browser cannot write to folders. Download the zip or patch instead.');
  const root: any = await window.showDirectoryPicker({ mode: 'readwrite' });
  if (!anyName && root.name !== ws.name) throw Object.assign(new Error(`You picked "${root.name}", but this project was imported from "${ws.name}". Pick that folder (nothing was written).`), { name: 'WrongFolder' });
  let written = 0;
  let removed = 0;
  const failed: string[] = [];
  const fmtOf = (p: string): TextFormat | null => (ws.source && ws.source.formatOf ? ws.source.formatOf(p) : null);
  // Compare the original bytes as strict UTF-8, including BOM and mixed
  // line endings. Editor text alone would hide an external format change.
  const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for (const c of ws.changes()) {
    const parts = normPath(c.path).split('/');
    const file = parts.pop() as string;
    try {
      assertWritable(c.path);
      // A File from a folder import can expire before its first read.
      // Never encode an unknown baseline as an empty destination file.
      if (c.status !== 'added' && typeof c.before !== 'string') {
        failed.push(c.path + ' (original could not be read)');
        continue;
      }
      const fmt = fmtOf(c.path);
      if (fmt?.lossy) {
        failed.push(c.path + ' (not UTF-8)');
        continue;
      }
      let dir = root;
      for (const seg of parts) dir = await dir.getDirectoryHandle(seg, { create: c.status !== 'deleted' });
      // The file must still be what was imported: never overwrite an edit made on disk since.
      let disk: string | null = null;
      try {
        disk = raw.decode(await (await (await dir.getFileHandle(file)).getFile()).arrayBuffer());
      } catch (error) {
        if (error.name !== 'NotFoundError') throw error;
      }
      if (c.status === 'added' ? disk !== null : disk !== exportText(c.path, c.before, fmt, true)) {
        failed.push(c.path + ' (changed on disk)');
        continue;
      }
      if (c.status === 'deleted') {
        if (disk != null) await dir.removeEntry(file);
        removed++;
      } else {
        const handle = await dir.getFileHandle(file, { create: disk === null });
        await writeExclusive(handle, encodeText(c.after, fmt || undefined), async () => {
          const current = await handle.getFile();
          if (disk === null && current.size === 0) return;
          if (raw.decode(await current.arrayBuffer()) !== disk) throw new Error('File changed on disk');
        });
        written++;
      }
    } catch {
      failed.push(c.path);
    }
  }
  return { folder: root.name, written, removed, failed };
}

/** <input webkitdirectory> fallback: read-only import; edits are exported as a zip / patch. */
export async function localFromFileList(fileList?: any) {
  const files = [...fileList];
  if (!files.length) throw new Error('No files selected');
  const root = (files[0].webkitRelativePath || files[0].name).split('/')[0];
  const map = new Map();
  const all = new Set<string>();
  for (const f of files) {
    const p = normPath((f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name);
    all.add(p);
    if (!skipPath(p)) map.set(p, f);
  }
  const formats = new Map<string, TextFormat>();
  const source = {
    scan: async () => [...map.entries()].map(([path, f]: any) => ({ path, size: f.size })),
    /** Binary files (images) the scan leaves out: Workspace.exists looks them up. */
    exists: async (p: string) => all.has(p),
    loadForExport: async (p: string) => new Uint8Array(await map.get(p).arrayBuffer()),
    load: async (p?: any) => {
      const f = map.get(p);
      if (!f) throw new Error('missing ' + p);
      const { text, format } = decodeText(await f.arrayBuffer());
      formats.set(p, format);
      return text;
    },
    // Save to folder writes each file back in its own format (localfs.ts encodeText).
    formatOf: (p: string) => formats.get(p) || null,
  };
  // A FileList has no directory handle to verify on a subsequent import.
  const ws = new Workspace({ id: 'import:' + crypto.randomUUID(), kind: 'local', name: root, source, meta: { access: 'import' } });
  await ws.scan();
  return ws;
}

/** Electron: native fs through the preload bridge (read, write, delete, and shell commands). */
export async function openNativeFolder(expectedId?: string) {
  const n = window.opendevvNative;
  if (!n?.projectId) throw new Error('Reconnect the local companion or reopen the desktop app to choose this folder.');
  const root = await n.pickFolder();
  if (!root) throw new Error('No folder selected');
  const id = await n.projectId(root);
  if (!/^native:[0-9a-f]{64}$/.test(id)) throw new Error('Invalid project identity. Reopen the folder.');
  if (expectedId && expectedId !== id) throw new Error('This is a different folder. Use Choose folder to open it as a separate project.');
  // Same guarantees as the browser source: conflict check, CRLF / BOM round-trip, no writes inside .git.
  const source = nativeSource(n, root);
  const ws = new Workspace({
    id,
    kind: 'local',
    name: root.split('/').pop(),
    source,
    meta: { access: 'native' },
  });
  await ws.scan();
  nativeProjects.set(ws, Object.freeze({ bridge: n, root }));
  return ws;
}
