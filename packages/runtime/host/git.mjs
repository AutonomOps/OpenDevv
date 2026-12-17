import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { validName } from './files.mjs'
import { executable, runChild } from './processes.mjs'

/* The commit history of a granted folder, for the git_log tool. It asks no question, like reading a file: Git's own
 * log command runs from the trusted PATH with fixed arguments and no shell. A project's .git/config is as untrusted as
 * the rest of the folder (an archive can ship one), so the settings that could start another program are switched off
 * on the command line, which outranks every configuration file. protocol.allow is not enough on its own: a repository's
 * protocol.<name>.allow outranks it, and a lazy fetch of a missing object could run an ext:: command. So the
 * environment also closes every transport (GIT_ALLOW_PROTOCOL names none, whatever the configuration says), Git 2.44
 * and later skip lazy fetches (GIT_NO_LAZY_FETCH; older versions ignore it), and a partial clone is refused before git
 * log runs. HARDENED and ENVIRONMENT are exported for the tests. */
export const HARDENED = Object.freeze([
  '-c', 'core.fsmonitor=false', // no file-system monitor hook
  '-c', 'log.showSignature=false', // no gpg.program
  '-c', 'protocol.allow=never',
  '-c', 'i18n.logOutputEncoding=UTF-8',
])
export const ENVIRONMENT = Object.freeze({
  LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_OPTIONAL_LOCKS: '0',
})
// A partial clone, or a remote Git fetches missing objects from. An include file can declare the remote, so Git itself
// reads the configuration.
const PROMISOR = '^extensions\\.partialclone$|^remote\\..*\\.promisor$'
// Where Git finds the commits and branches, and how many folder levels below each are checked for symbolic links:
// refs nests by branch name; objects holds pack, info and one folder per hash prefix.
const HISTORY = [['HEAD', 0], ['commondir', 0], ['packed-refs', 0], ['refs', Infinity], ['reftable', 1], ['objects', 2]]
const FORMAT = '--format=%h%x1f%ad%x1f%an%x1f%s'
const MAX_COUNT = 100
const MAX_SKIP = 100_000
const TIMEOUT = 15_000

// One line of repository text, without control or bidirectional characters.
const clean = (text, max) => String(text ?? '').replace(/[\0-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, max)
const exists = file => lstat(file).then(() => true, () => false)
const target = (dir, file) => readFile(path.join(dir, file), 'utf8').then(text => realpath(path.resolve(dir, text.trim()))).catch(() => '')

/** The folder's own repository as { dir, common }, or null. Git would otherwise search the folders above the grant, and
 * a .git file or a commondir file can borrow any other repository on the machine. A linked worktree counts when its
 * administrative directory, <repository>/worktrees/<name>, names this folder back and that repository as its common
 * directory, which holds the objects and branches. */
async function repositoryOf(root) {
  const dotgit = path.join(root, '.git')
  const info = await lstat(dotgit).catch(() => null)
  if (info?.isDirectory()) return await exists(path.join(dotgit, 'commondir')) ? null : { dir: dotgit, common: dotgit }
  if (!info?.isFile() || info.size > 4096) return null
  const link = /^gitdir: *(.+?)\s*$/m.exec(await readFile(dotgit, 'utf8'))
  const admin = link ? await realpath(path.resolve(root, link[1])).catch(() => '') : ''
  if (!admin || path.basename(path.dirname(admin)) !== 'worktrees') return null
  const [back, common, own] = await Promise.all([target(admin, 'gitdir'), target(admin, 'commondir'), realpath(dotgit)])
  return back === own && common === path.dirname(path.dirname(admin)) ? { dir: admin, common } : null
}

/** Whether `file` is a symbolic link, or a folder with one inside, at most `depth` folder levels down. */
async function linked(file, depth) {
  const info = await lstat(file).catch(() => null)
  if (!info?.isDirectory() || depth < 1) return !!info?.isSymbolicLink()
  for (const entry of await readdir(file, { withFileTypes: true }).catch(() => [])) {
    if (entry.isSymbolicLink() || (entry.isDirectory() && await linked(path.join(file, entry.name), depth - 1))) return true
  }
  return false
}

/** Whether a repository folder takes its history from another one. Git follows a symbolic link where it reads commits
 * or branches, and an alternates file, to any repository on the machine, so the log would show that one's history. */
async function borrows(dir) {
  if (await exists(path.join(dir, 'objects', 'info', 'alternates'))) return true
  for (const [name, depth] of HISTORY) if (await linked(path.join(dir, name), depth)) return true
  return false
}

function parse({ count = 20, skip = 0, path: name } = {}) {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) throw new Error('Provide a count from 1 to 100.')
  if (!Number.isSafeInteger(skip) || skip < 0 || skip > MAX_SKIP) throw new Error('Provide a skip from 0 to 100,000.')
  if (name == null || name === '') return { count, skip, name: '' }
  const trimmed = typeof name === 'string' ? name.replace(/\/+$/, '') : ''
  if (!trimmed || trimmed.length > 4096 || !trimmed.split('/').every(validName)) {
    throw new Error('Invalid or protected workspace path.')
  }
  return { count, skip, name: trimmed }
}

/** Newest commits first, one page of at most 100. `more` says whether older ones remain. */
export async function gitLog(files, token, options, signal) {
  const { count, skip, name } = parse(options ?? {})
  const root = await files.rootFor(token)
  const repository = await repositoryOf(root)
  if (!repository) throw new Error('The project folder is not the top of a Git repository.')
  const { dir, common } = repository
  if (await borrows(dir) || (common !== dir && await borrows(common))) {
    throw new Error('OpenDevv does not read a repository that links to history outside it (a symbolic link or an alternates file).')
  }
  const git = await executable('git')
  if (!git) throw new Error('Install Git to read the history.')
  const run = args => runChild(git, [
    '--no-pager', '--literal-pathspecs', '--git-dir=' + dir, '--work-tree=' + root, ...HARDENED, ...args,
  ], root, '', signal, TIMEOUT, false, ENVIRONMENT)
  // Exit 1: no such setting.
  const promisor = await run(['config', '--get-regexp', PROMISOR])
  if (promisor.code === 0) throw new Error('OpenDevv does not read a partial clone: Git would fetch the commits it lacks.')
  if (promisor.code !== 1) throw new Error('Git could not read the history (exit ' + promisor.code + ').')
  const result = await run([
    'log', '--no-color', '--no-notes', '--no-ext-diff', '--no-textconv', '--date=short', FORMAT,
    '--max-count=' + (count + 1), '--skip=' + skip, '--', ...(name ? [name] : []),
  ])
  if (result.code !== 0) {
    // A repository without commits has no history yet. Git's own messages can name host paths, so none is relayed.
    if (/does not have any commits yet|bad default revision 'HEAD'/.test(result.stderr)) return { commits: [], more: false }
    throw new Error('Git could not read the history (exit ' + result.code + ').')
  }
  const commits = result.stdout.split('\n').filter(Boolean).map(line => {
    const [hash, date, author, ...subject] = line.split('\x1f')
    return { hash: clean(hash, 40), date: clean(date, 10), author: clean(author, 120), subject: clean(subject.join(' '), 300) }
  })
  return { commits: commits.slice(0, count), more: commits.length > count }
}
