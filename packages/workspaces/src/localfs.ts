/**
 * OpenDevv-v0/workspace/localfs.ts
 *
 * Safe reads and writes for a folder on the user's disk. Two live sources use it:
 *   - fsAccessSource(handle): the File System Access API in Chromium browsers (a FileSystemDirectoryHandle from
 *     showDirectoryPicker({ mode: 'readwrite' }), or one restored from IndexedDB)
 *   - nativeSource(bridge, root): the desktop app's Node file system through the Electron preload bridge
 * and the read-only import (<input webkitdirectory>) reuses its text helpers.
 *
 * What this layer adds on top of plain createWritable() / fs.writeFile:
 *   1. Text round-trip. Files are decoded as UTF-8 and the byte-order mark is remembered. CRLF files are handed to the
 *      model with LF line ends and written back with CRLF, so a one-line edit stays a one-line diff in Windows repos.
 *      New files follow the line ending most files in the repository use. Files that are not valid UTF-8 can be read
 *      but are never written back (that would corrupt their characters).
 *   2. Conflict detection. Every file OpenDevv reads or writes gets a stamp (lastModified + size + digest; desktop keeps
 *      the raw text). Before a write or delete the stamp is compared with the disk; if the file changed outside
 *      OpenDevv (an editor save, git checkout), nothing is written and ConflictError carries the disk version, so the
 *      workspace shows it and the agent re-reads and re-applies its change.
 *   3. One write at a time. Writes and deletes are queued, so two tool calls never race on one path.
 *   4. Guard rails. Nothing is written inside .git (hooks and config there run code on the next git command).
 *   5. Readable errors. A dropped permission (Chrome's "Allow this time" grant ends when the site's tabs close or stay
 *      in the background), a moved folder, a full disk and a locked file each say what to do next.
 * Atomicity is the platform's: createWritable() writes a swap file and replaces the original only on close() (an
 * aborted stream leaves the original untouched); the desktop app writes a temporary file and renames it over the
 * original (electron/main.js).
 *
 * The full design, with sources, is in tech_docs/local-folder-writes.md.
 */
import { BINARY, SKIP_DIRS, normPath } from './paths';

/** How a file is stored on disk, so OpenDevv can write it back the same way. */
export interface TextFormat {
  eol: '\n' | '\r\n';
  bom: boolean;
  /** Not valid UTF-8: shown to the model with replacement characters, never written back. */
  lossy: boolean;
  /** Only mixed endings lose information when a CRLF file is normalized for editing. */
  mixed?: string;
}

/** What OpenDevv last saw on disk for a file (File System Access API). */
export interface Stamp {
  lastModified: number;
  size: number;
  digest?: string;
}

const LF: TextFormat = { eol: '\n', bom: false, lossy: false };

/** A file changed on disk after OpenDevv read it. `disk` is the current text (LF-normalised), or null when it is gone. */
export class ConflictError extends Error {
  path: string;
  disk: string | null;
  constructor(path: string, disk: string | null) {
    super(
      disk == null
        ? `${path} was deleted on disk after OpenDevv read it (outside OpenDevv). Nothing was written.`
        : `${path} changed on disk after OpenDevv read it (edited outside OpenDevv). OpenDevv loaded the new version and wrote nothing: read the file again and re-apply your change.`,
    );
    this.name = 'ConflictError';
    this.path = path;
    this.disk = disk;
  }
}

/* ───────────── text format ───────────── */

/** Normalises text that is already a string: strips a BOM, and turns CRLF into LF when CRLF is the file's style. */
export function normalizeText(raw: string, bom = false, lossy = false): { text: string; format: TextFormat } {
  let s = String(raw == null ? '' : raw);
  if (!bom && s.charCodeAt(0) === 0xfeff) {
    s = s.slice(1);
    bom = true;
  }
  const crlf = (s.match(/\r\n/g) || []).length;
  const lf = (s.match(/\n/g) || []).length - crlf;
  // Only CRLF-dominant files are converted; a mostly-LF file with a stray CRLF is left exactly as it is.
  const eol: '\n' | '\r\n' = crlf > 0 && crlf >= lf ? '\r\n' : '\n';
  const format: TextFormat = { eol, bom, lossy };
  if (eol === '\r\n' && (lf || s.includes('\r\r\n'))) format.mixed = s;
  return { text: eol === '\r\n' ? s.replace(/\r\n/g, '\n') : s, format };
}

/** Decodes file bytes: UTF-8 (strict first), BOM, line endings. */
export function decodeText(buf: ArrayBuffer | Uint8Array): { text: string; format: TextFormat } {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  let raw: string;
  let lossy = false;
  try {
    // The UTF-8 decoder drops a leading BOM by itself; `bom` remembers it for the write.
    raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    raw = new TextDecoder('utf-8').decode(bytes);
    lossy = true;
  }
  return normalizeText(raw, bom, lossy);
}

/** Turns the model's text back into the file's own format (line endings, BOM). */
export function encodeText(text: string, f: TextFormat = LF): string {
  let out = String(text == null ? '' : text);
  if (f.eol === '\r\n') out = out.replace(/\r?\n/g, '\r\n');
  return f.bom ? '\uFEFF' + out : out;
}

/** Patch baselines must match disk exactly. Edited text follows the same rules as Save. */
export function exportText(path: string, text: string, format?: TextFormat | null, original = false): string {
  if (format?.lossy) throw new Error(`Cannot export edits to ${path}: the original is not UTF-8.`);
  if (original && format?.mixed && format.mixed.replace(/\r\n/g, '\n') === text)
    return (format.bom ? '\uFEFF' : '') + format.mixed;
  return encodeText(text, format ?? LF);
}

/** Paths OpenDevv never writes or deletes. */
export function assertWritable(p: string): void {
  if (normPath(p).split('/').some(segment => /^\.git[. ]*$/i.test(segment)))
    throw new Error(`OpenDevv does not write inside .git (${p}): hooks and config there run code the next time git runs.`);
}

/** The line ending most known files use; new files follow it. */
function dominantEol(formats: Map<string, TextFormat>): '\n' | '\r\n' {
  let crlf = 0;
  let lf = 0;
  for (const f of formats.values()) f.eol === '\r\n' ? crlf++ : lf++;
  return crlf > lf ? '\r\n' : '\n';
}

/** Turns DOMException names into messages that say what to do. */
export function describeFsError(e: any, folder: string, p: string): Error {
  const name = e && e.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return Object.assign(
      new Error(`OpenDevv lost write access to "${folder}" (the browser's permission for this folder ended). Click Reconnect, choose "Allow on every visit", then ask OpenDevv to continue. ${p} was not written.`),
      { name: 'AccessLostError', reconnect: true },
    );
  if (name === 'NotFoundError')
    return Object.assign(new Error(`"${folder}" is no longer where it was (moved, renamed or deleted), so ${p} was not written. Choose the folder again.`), { name: 'NotFoundError' });
  if (name === 'QuotaExceededError') return new Error(`The disk is full: ${p} was not written.`);
  if (name === 'NoModificationAllowedError' || name === 'InvalidStateError')
    return Object.assign(new Error(`${p} is locked by another program or another OpenDevv tab. Close it there and try again.`),
      { name: 'WriteConflictError' });
  if (name === 'TypeError' && /name/i.test(String(e && e.message))) return new Error(`${p} is not a valid file name on this system.`);
  return e instanceof Error ? e : new Error(String(e));
}

/** Runs async jobs one after another (a failed job does not block the next). */
function serialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
}

/* ───────────── File System Access API source ───────────── */

/** A queue covers one source only. Ask the browser for a lock across all
 * handles, then check the original again before publishing the swap file. */
export async function writeExclusive(handle: FileSystemFileHandle, text: string, verify: () => Promise<void>) {
  const options = { mode: 'exclusive', keepExistingData: false } as const;
  const writer = await handle.createWritable(options);
  try {
    await writer.write(text);
    await verify();
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    throw error;
  }
}

/**
 * A workspace source backed by a FileSystemDirectoryHandle. Implements scan / load / save / remove (the Workspace
 * contract) plus changedOnDisk, formatOf and ensureAccess.
 */
export function fsAccessSource(handle: any) {
  const folder = String(handle && handle.name);
  const stamps = new Map<string, Stamp>();
  const formats = new Map<string, TextFormat>();
  const serial = serialQueue();

  // A readable handle can outlive its write grant. Do not let an edit
  // implicitly request access. Only an explicit reconnect may do that.
  const requireWriteAccess = async () => {
    if (handle.queryPermission && await handle.queryPermission({ mode: 'readwrite' }) !== 'granted')
      throw new DOMException('Write access expired', 'NotAllowedError');
  };

  const locate = async (p: string, create: boolean) => {
    const parts = normPath(p).split('/');
    const file = parts.pop() as string;
    let dir = handle;
    for (const seg of parts) dir = await dir.getDirectoryHandle(seg, { create });
    return { dir, file };
  };
  /** The file handle, or null when the file (or a folder on its path) does not exist. */
  const fileHandle = async (p: string): Promise<any | null> => {
    try {
      const { dir, file } = await locate(p, false);
      return await dir.getFileHandle(file);
    } catch (e: any) {
      if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return null;
      throw e;
    }
  };
  const stampOf = (f: File): Stamp => ({ lastModified: f.lastModified, size: f.size });
  const same = (a?: Stamp, b?: Stamp) => !!a && !!b && a.lastModified === b.lastModified && a.size === b.size;
  // Last-modified clocks can be coarse enough for two equal-length saves
  // to look identical. A fingerprint avoids keeping another file copy.
  const digest = async (bytes: BufferSource) =>
    String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  const unchanged = async (expected: Stamp | undefined, file: File, bytes?: ArrayBuffer) =>
    same(expected, stampOf(file)) && expected?.digest === await digest(bytes ?? await file.arrayBuffer());
  /** Reads the disk version, records its stamp and format, and returns a ConflictError carrying it. */
  const conflict = async (p: string, f: File | null) => {
    if (!f) {
      stamps.delete(p);
      return new ConflictError(p, null);
    }
    const bytes = await f.arrayBuffer();
    const { text, format } = decodeText(bytes);
    stamps.set(p, { ...stampOf(f), digest: await digest(bytes) });
    formats.set(p, format);
    return new ConflictError(p, text);
  };

  return {
    kind: 'fs-access' as const,
    handle,
    folder,
    async scan() {
      const out: { path: string; size: number }[] = [];
      const walk = async (dir: any, prefix: string) => {
        for await (const [name, h] of dir.entries()) {
          if (out.length >= 4000) return;
          const p = prefix ? prefix + '/' + name : name;
          if (h.kind === 'directory') {
            if (!SKIP_DIRS.has(name)) await walk(h, p);
          } else if (!BINARY.test(name) && !/\.crswap$/i.test(name)) {
            // Chrome writes <name>.crswap next to a file while a write is open; it is never project content.
            const f = await h.getFile();
            out.push({ path: p, size: f.size });
          }
        }
      };
      await walk(handle, '');
      return out;
    },
    /** Binary files (images) the scan leaves out: Workspace.exists looks them up. */
    async exists(p: string) {
      return !!(await fileHandle(p));
    },
    // Exporting must not accept an external edit as the next write's baseline.
    async loadForExport(p: string) {
      const fh = await fileHandle(p);
      if (!fh) throw new Error('missing ' + p);
      const file = await fh.getFile();
      const bytes = await file.arrayBuffer();
      if (stamps.has(p) && !await unchanged(stamps.get(p), file, bytes)) throw new Error('File changed: ' + p);
      return new Uint8Array(bytes);
    },
    async load(p: string) {
      const fh = await fileHandle(p);
      if (!fh) throw Object.assign(new Error('missing ' + p), { name: 'NotFoundError' });
      const f = await fh.getFile();
      const bytes = await f.arrayBuffer();
      const { text, format } = decodeText(bytes);
      stamps.set(p, { ...stampOf(f), digest: await digest(bytes) });
      formats.set(p, format);
      return text;
    },
    /** True when the file is no longer the version OpenDevv last read or wrote (edited, replaced or deleted). */
    async changedOnDisk(p: string) {
      const known = stamps.get(p);
      if (!known) return false;
      const fh = await fileHandle(p);
      return !fh || !await unchanged(known, await fh.getFile());
    },
    formatOf: (p: string) => formats.get(p) || null,
    save(p: string, text: string, restoreFormat?: TextFormat) {
      return serial(async () => {
        assertWritable(p);
        const current = formats.get(p);
        if (current?.lossy || restoreFormat?.lossy) throw new Error(`OpenDevv will not overwrite ${p}: it is not UTF-8 text, and writing it back would corrupt its characters.`);
        const fmt = restoreFormat ?? current ?? { ...LF, eol: dominantEol(formats) };
        let fh: any;
        try {
          await requireWriteAccess();
          fh = await fileHandle(p);
          if (fh) {
            const f = await fh.getFile();
            // Changed since OpenDevv last saw it, or created outside OpenDevv while OpenDevv thought it was new.
            if (!same(stamps.get(p), stampOf(f))) throw await conflict(p, f);
          } else if (stamps.has(p)) throw await conflict(p, null);
          const existing = !!fh;
          if (!fh) {
            const { dir, file } = await locate(p, true);
            fh = await dir.getFileHandle(file, { create: true });
          }
          const expected = stamps.get(p);
          const output = exportText(p, text, fmt, !!restoreFormat);
          await writeExclusive(fh, output, async () => {
            await requireWriteAccess();
            const latest = await fileHandle(p);
            if (!latest) {
              if (existing) throw await conflict(p, null);
              return;
            }
            const file = await latest.getFile();
            if (existing ? !await unchanged(expected, file) : file.size !== 0) throw await conflict(p, file);
          });
          stamps.set(p, { ...stampOf(await fh.getFile()), digest: await digest(new TextEncoder().encode(output)) });
          formats.set(p, fmt);
        } catch (e: any) {
          if (e instanceof ConflictError) throw e;
          throw describeFsError(e, folder, p);
        }
      });
    },
    remove(p: string) {
      return serial(async () => {
        assertWritable(p);
        if (formats.get(p)?.lossy) throw new Error(`Cannot delete ${p}: the file is not UTF-8.`);
        try {
          const fh = await fileHandle(p);
          if (!fh) {
            stamps.delete(p); // already gone: nothing to do
            return;
          }
          const f = await fh.getFile();
          if (!await unchanged(stamps.get(p), f)) throw await conflict(p, f);
          const { dir, file } = await locate(p, false);
          await requireWriteAccess();
          await dir.removeEntry(file);
          stamps.delete(p);
          formats.delete(p);
        } catch (e: any) {
          if (e instanceof ConflictError) throw e;
          throw describeFsError(e, folder, p);
        }
      });
    },
    /**
     * Makes sure OpenDevv may still write here. With prompt = true it may show the browser's permission prompt, which
     * only works during a click or key press (transient user activation).
     */
    async ensureAccess(prompt = true): Promise<boolean> {
      try {
        const q = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'granted';
        if (q === 'granted') return true;
        if (!prompt || !handle.requestPermission) return false;
        return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
      } catch {
        return false;
      }
    },
    stamps,
    formats,
  };
}

/* ───────────── desktop app (Electron) source ───────────── */

/** The preload bridge's file functions (electron/preload.js). */
export interface NativeFs {
  scan(root: string): Promise<{ path: string; size: number }[]>;
  readFile(root: string, rel: string): Promise<string>;
  writeFile(root: string, rel: string, text: string): Promise<unknown>;
  deleteFile(root: string, rel: string): Promise<unknown>;
}

/**
 * A workspace source for the desktop app. The bridge has no file metadata, so the conflict check compares the raw
 * text on disk with the raw text OpenDevv last read or wrote.
 */
export function nativeSource(n: NativeFs, root: string) {
  const raw = new Map<string, string>();
  const formats = new Map<string, TextFormat>();
  const serial = serialQueue();
  const folder = String(root).split(/[\\/]/).pop() || root;
  const readRaw = async (p: string): Promise<string | null> => {
    try {
      return await n.readFile(root, p);
    } catch {
      return null;
    }
  };
  const conflict = (p: string, now: string | null) => {
    if (now == null) {
      raw.delete(p);
      return new ConflictError(p, null);
    }
    const { text, format } = normalizeText(now);
    raw.set(p, now);
    formats.set(p, format);
    return new ConflictError(p, text);
  };
  return {
    kind: 'native' as const,
    folder,
    scan: () => n.scan(root),
    // The host lists every file, binary ones included (Workspace.exists).
    listsBinaries: true,
    async loadForExport(p: string) {
      const current = await n.readFile(root, p);
      if (raw.has(p) && raw.get(p) !== current) throw new Error('File changed: ' + p);
      return current;
    },
    async load(p: string) {
      const r = await n.readFile(root, p);
      const { text, format } = normalizeText(r);
      raw.set(p, r);
      formats.set(p, format);
      return text;
    },
    async changedOnDisk(p: string) {
      if (!raw.has(p)) return false;
      return (await readRaw(p)) !== raw.get(p);
    },
    formatOf: (p: string) => formats.get(p) || null,
    save(p: string, text: string, restoreFormat?: TextFormat) {
      return serial(async () => {
        assertWritable(p);
        const now = await readRaw(p);
        if (raw.has(p) ? now !== raw.get(p) : now != null) throw conflict(p, now);
        const fmt = restoreFormat ?? formats.get(p) ?? { ...LF, eol: dominantEol(formats) };
        const out = exportText(p, text, fmt, !!restoreFormat);
        await n.writeFile(root, p, out);
        raw.set(p, out);
        formats.set(p, fmt);
      });
    },
    remove(p: string) {
      return serial(async () => {
        assertWritable(p);
        // A denied or undecodable read is not confirmation of deletion.
        const now = await n.readFile(root, p);
        if (!raw.has(p) || now !== raw.get(p)) throw conflict(p, now);
        await n.deleteFile(root, p);
        raw.delete(p);
        formats.delete(p);
      });
    },
    async ensureAccess() {
      return true; // the desktop app has full access to folders the user picked
    },
  };
}
