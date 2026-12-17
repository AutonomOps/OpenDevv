import { createWriteStream, mkdtempSync, rmSync } from 'node:fs'
import { lstat, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/* Command output too long for one tool result is also saved whole, so the agent can read any part of it with its own
 * commands instead of running the command again. The files live in a private folder under the OS temp directory, one
 * folder per host session, removed when the host closes or the process exits. A session that never got that far (a
 * crash, a forced quit) leaves its folder behind; the next session to start removes it once it is a day old.
 *
 * Not in the project, not even in an ignored folder: output can carry secrets, and a file in the project can be
 * committed, synced, zipped or served by a dev server, and wakes watchers that may rebuild in a loop. A project can
 * also plant a symbolic link or a file where the folder would go. The temp folder gets an unpredictable name and mode
 * 0700, each file mode 0600, and a file is never opened through an existing name.
 *
 * Replies name a file through SCRATCH_VARIABLE ($OPENDEVV_SCRATCH/run-1.txt), which every command the host runs after
 * the first save carries, so neither the page nor the model sees a host path (on Windows, the temp path holds the
 * user's name). */
export const SCRATCH_VARIABLE = 'OPENDEVV_SCRATCH'
const FOLDER = /^opendevv-scratch-[A-Za-z0-9]{6}$/
const DAY = 24 * 60 * 60 * 1000

/** Removes a folder before the process can exit. Windows refuses while a file in it is still open: then it tries again
 * once the handles close. */
function remove(dir) {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    void rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
}

// The folders of this process's open sessions. A process that ends without closing its hosts (a quit, an uncaught
// error) runs no abort handler, so one exit handler removes what is left.
const folders = new Set()
process.on('exit', () => { for (const dir of folders) remove(dir) })

/** Removes the scratch folders that sessions left behind: folders in `root` with this module's name pattern, owned by
 * this user, in which nothing has changed for a day. A running session touches its folder with every new file, and a
 * job still writing keeps its own file's time fresh. Links, files and other people's folders are left alone. `uid`
 * is only for the tests. */
export async function sweepScratch(root = os.tmpdir(), { uid = process.getuid?.() } = {}) {
  for (const name of await readdir(root).catch(() => [])) {
    if (!FOLDER.test(name)) continue
    const dir = path.join(root, name)
    const info = await lstat(dir).catch(() => null)
    // Windows has no owner ids; its temp folder belongs to the user.
    if (!info?.isDirectory() || (uid !== undefined && info.uid !== uid)) continue
    let newest = info.mtimeMs
    for (const file of await readdir(dir).catch(() => [])) {
      newest = Math.max(newest, (await lstat(path.join(dir, file)).catch(() => null))?.mtimeMs ?? 0)
    }
    if (newest < Date.now() - DAY) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/** `root` (the OS temp directory) is only for the tests. */
export function scratchFiles(lifetime, { keep = 32, max = 64 * 1024 * 1024, root = os.tmpdir() } = {}) {
  let dir = null
  let serial = 0
  const files = []
  const open = new Set()
  void sweepScratch(root).catch(() => {})

  lifetime.addEventListener('abort', () => {
    for (const out of open) out.destroy()
    if (!dir) return
    folders.delete(dir)
    remove(dir)
  }, { once: true })

  function next(kind) {
    lifetime.throwIfAborted()
    if (!dir) {
      dir = mkdtempSync(path.join(root, 'opendevv-scratch-'))
      folders.add(dir)
    }
    const file = path.join(dir, `${kind}-${++serial}.txt`)
    files.push(file)
    // Forget the oldest files. A job still writing to one keeps its own handle.
    while (files.length > keep) void rm(files.shift(), { force: true }).catch(() => {})
    return file
  }

  /** Save finished output to a new file and return its path. */
  async function save(kind, text) {
    const file = next(kind)
    await writeFile(file, text, { flag: 'wx', mode: 0o600 })
    return file
  }

  /** A new file for output that keeps arriving. Its path is known at once; writes wait until it is open. It stops at
   * `max` bytes with a note. A failed write loses the copy, never the command. */
  function append(kind) {
    const file = next(kind)
    const out = createWriteStream(file, { flags: 'wx', mode: 0o600 })
    open.add(out)
    out.once('close', () => open.delete(out))
    out.on('error', () => open.delete(out))
    let size = 0
    return {
      file,
      write(bytes) {
        if (size >= max || out.writableEnded || out.destroyed) return
        const room = max - size
        size += bytes.length
        out.write(bytes.length > room ? bytes.subarray(0, room) : bytes)
        if (size >= max) out.end('\n[OpenDevv stopped saving the output here: the file reached its size limit.]\n')
      },
      end() {
        if (!out.writableEnded && !out.destroyed) out.end()
      },
    }
  }

  /** How a reply names a scratch file: through the variable, never by its host path. */
  function name(file) {
    const base = path.basename(file)
    return process.platform === 'win32' ? `%${SCRATCH_VARIABLE}%\\${base}` : `$${SCRATCH_VARIABLE}/${base}`
  }

  /** The variable for a command's environment, once the folder exists. */
  const environment = () => (dir ? { [SCRATCH_VARIABLE]: dir } : {})

  return { save, append, name, environment }
}
