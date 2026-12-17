/**
 * tools/bench/lib/files.mjs
 *
 * File helpers shared by the benchmark: list a tree, copy one (skipping caches and dependencies), hash one and write a
 * file atomically. Paths returned by listFiles are relative and always use forward slashes.
 */
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Directories a sandbox or scoring copy never carries over: dependencies, caches and version control. */
export const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', '.pytest_cache', '.mypy_cache', '.venv', 'venv', '.cache']);

/** Every regular file under `root`, relative, sorted. Symbolic links and skipped directories are left out. */
export async function listFiles(root, { skip = SKIP_DIRS } = {}) {
  const out = [];
  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!skip.has(entry.name)) await walk(path.join(dir, entry.name), rel);
      } else if (entry.isFile()) out.push(rel);
    }
  }
  await walk(root, '');
  return out.sort();
}

/** Copies the regular files of `from` into `to` (created as needed). Existing files at the same paths are replaced. */
export async function copyTree(from, to, { skip = SKIP_DIRS } = {}) {
  const files = await listFiles(from, { skip });
  for (const rel of files) {
    const dest = path.join(to, ...rel.split('/'));
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(path.join(from, ...rel.split('/')), dest);
  }
  if (!files.length) await mkdir(to, { recursive: true });
  return files;
}

/** Removes a directory tree; a missing tree is not an error. */
export async function removeTree(dir) {
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
}

/** SHA-256 over the relative paths and bytes of every file under `root`, in sorted order. */
export async function hashTree(root) {
  const hash = createHash('sha256');
  for (const rel of await listFiles(root, { skip: new Set() })) {
    hash.update(rel + '\0');
    hash.update(await readFile(path.join(root, ...rel.split('/'))));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Writes through a temporary sibling and renames it into place, so readers never see a half-written file. */
export async function writeAtomic(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, text);
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** True when `child` is `parent` or lies inside it (both absolute, already resolved). */
export function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}
