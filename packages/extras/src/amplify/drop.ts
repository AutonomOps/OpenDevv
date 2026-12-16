/**
 * extras/amplify/drop.ts
 *
 * Files dropped on a page, as project entries: folders are walked (Chromium and Safari expose dropped folders through
 * webkitGetAsEntry), plain file drops and constructed DataTransfers fall back to the flat file list.
 */

/** Every file in a drop with its path inside the dropped folders ('src/a.ts' for a dropped 'src' folder). */
export async function entriesFromDrop(dt: DataTransfer): Promise<{ path: string; file: File }[]> {
  const entries: { path: string; file: File }[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      entries.push({ path: prefix + entry.name, file });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[] = [];
      do {
        batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await walk(e, prefix + entry.name + '/');
      } while (batch.length);
    }
  };
  const roots = Array.from(dt.items || [])
    .map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null))
    .filter((e): e is FileSystemEntry => !!e);
  if (roots.length) for (const r of roots) await walk(r, '');
  else Array.from(dt.files || []).forEach((f) => entries.push({ path: f.name, file: f }));
  return entries;
}
