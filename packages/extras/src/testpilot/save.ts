/**
 * extras/testpilot/save.ts
 *
 * Where generated tests can go (OpenDevv's SaveTestModal, extended):
 *   writeToFolder()  into a folder on disk through the File System Access API (Chromium browsers and the desktop
 *                    app). Folders are created as needed; files that already exist are skipped unless overwrite is on.
 *   addToSandbox()   into OpenDevv's cloud sandbox, where AI Coding can run them.
 * Every file gets a status (written, skipped or failed, with the reason), so nothing is lost silently. Paths are
 * sanitised: absolute paths and "." / ".." segments are refused.
 */
import { kv } from '../../../workspaces/src/kv';
import { loadCloud } from '../../../workspaces/src/sources';

export interface SaveStatus {
  path: string;
  status: 'written' | 'skipped' | 'failed';
  detail: string;
}

interface OutFile {
  path: string;
  text: string;
}

/** Path segments, or null when the path tries to leave the chosen folder. */
function segments(path: string): string[] | null {
  if (/^([a-z]:)?[\\/]/i.test(path)) return null;
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts.length && !parts.some((p) => p === '.' || p === '..') ? parts : null;
}

/** Asks for a folder (the project root) with write access and writes the files into it. */
export async function writeToFolder(files: OutFile[], overwrite: boolean): Promise<{ folder: string; statuses: SaveStatus[] }> {
  if (!window.showDirectoryPicker) throw new Error('This browser cannot write to folders. Download the .zip instead.');
  const root = await window.showDirectoryPicker({ mode: 'readwrite' });
  const statuses: SaveStatus[] = [];
  for (const f of files) {
    const parts = segments(f.path);
    if (!parts) { statuses.push({ path: f.path, status: 'failed', detail: 'unsafe path' }); continue; }
    try {
      const name = parts.pop() as string;
      let dir: FileSystemDirectoryHandle = root;
      for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
      let exists = true;
      try { await dir.getFileHandle(name); } catch { exists = false; }
      if (exists && !overwrite) { statuses.push({ path: f.path, status: 'skipped', detail: 'already exists' }); continue; }
      const handle = await dir.getFileHandle(name, { create: true });
      // createWritable is part of the File System Access API; older DOM typings do not declare it.
      const writable = await (handle as any).createWritable();
      await writable.write(f.text);
      await writable.close();
      statuses.push({ path: f.path, status: 'written', detail: exists ? 'replaced' : 'created' });
    } catch (e) {
      statuses.push({ path: f.path, status: 'failed', detail: String((e as Error).message || e) });
    }
  }
  return { folder: root.name, statuses };
}

/** Writes the files into the most recent OpenDevv cloud sandbox (the one AI Coding opens by default). */
export async function addToSandbox(files: OutFile[]): Promise<{ name: string; statuses: SaveStatus[] }> {
  const list = ((await kv.get('workspaces')) || []) as { id: string; kind: string; name: string }[];
  const rec = list.find((w) => w.kind === 'cloud');
  if (!rec) throw new Error('There is no OpenDevv sandbox yet. Open AI Coding once to create one, or download the .zip.');
  const ws: any = await loadCloud(rec.id);
  if (!ws) throw new Error('The sandbox could not be opened.');
  const statuses: SaveStatus[] = [];
  for (const f of files) {
    if (!segments(f.path)) { statuses.push({ path: f.path, status: 'failed', detail: 'unsafe path' }); continue; }
    try {
      await ws.write(f.path, f.text);
      statuses.push({ path: f.path, status: 'written', detail: 'in the sandbox' });
    } catch (e) {
      statuses.push({ path: f.path, status: 'failed', detail: String((e as Error).message || e) });
    }
  }
  return { name: rec.name || 'Sandbox', statuses };
}
