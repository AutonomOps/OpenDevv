import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { ENVIRONMENT, HARDENED } from './git.mjs'
import { createHost } from './index.mjs'

// The repositories are made with the git on this machine; Windows hosts are covered by the same code paths elsewhere.
const posix = { skip: process.platform === 'win32' }

async function setup(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-git-')))
  const project = path.join(root, 'workspace')
  await mkdir(project)
  let chosen = project
  const asked = []
  const host = createHost({
    pickFolder: async () => chosen,
    confirm: async (...request) => { asked.push(request); return false },
    home: path.join(root, 'home'),
  })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  const open = dir => { chosen = dir; return call('pickFolder') }
  return { root, project, call, open, asked }
}

// The test's own git, kept away from the developer's configuration, hooks and signing.
function git(cwd, args, input) {
  const env = {
    PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_DATE: '2026-01-02T03:04:05Z', GIT_COMMITTER_DATE: '2026-01-02T03:04:05Z',
  }
  const settings = ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main']
  return execFileSync('git', [...settings, ...args], { cwd, env, input, encoding: 'utf8' })
}

async function commit(dir, file, subject) {
  await writeFile(path.join(dir, file), subject + '\n')
  git(dir, ['add', file])
  git(dir, ['commit', '-q', '-m', subject])
}

async function repository(dir, ...subjects) {
  await mkdir(dir, { recursive: true })
  git(dir, ['init', '-q'])
  for (const [i, subject] of subjects.entries()) await commit(dir, i % 2 ? 'b.txt' : 'a.txt', subject)
}

const subjects = log => log.commits.map(c => c.subject)

test('git log pages through commits newest first, by path, without asking', posix, async t => {
  const { project, call, open, asked } = await setup(t)
  await repository(project, 'first', 'second', 'third')
  const token = await open(project)
  const page = await call('gitLog', token, { count: 2 })
  assert.deepEqual(subjects(page), ['third', 'second'])
  assert.equal(page.more, true)
  assert.match(page.commits[0].hash, /^[0-9a-f]{7,40}$/)
  assert.deepEqual([page.commits[0].author, page.commits[0].date], ['Ada', '2026-01-02'])
  assert.deepEqual(await call('gitLog', token, { count: 2, skip: 2 }).then(subjects), ['first'])
  assert.equal((await call('gitLog', token, { count: 2, skip: 2 })).more, false)
  assert.deepEqual(await call('gitLog', token, { path: 'a.txt' }).then(subjects), ['third', 'first'])
  assert.deepEqual(await call('gitLog', token, { path: 'missing/' }).then(subjects), [])
  assert.deepEqual(await call('gitLog', token).then(subjects), ['third', 'second', 'first'])
  assert.equal(asked.length, 0)
})

test('git log checks its options and reports a repository without commits as empty', posix, async t => {
  const { project, call, open } = await setup(t)
  const token = await open(project)
  await assert.rejects(call('gitLog', token), /not the top of a Git repository/)
  git(project, ['init', '-q'])
  assert.deepEqual(await call('gitLog', token), { commits: [], more: false })
  for (const count of [0, 101, 1.5, '5']) await assert.rejects(call('gitLog', token, { count }), /count from 1 to 100/)
  await assert.rejects(call('gitLog', token, { skip: -1 }), /skip from 0/)
  for (const name of ['../x', '/etc/passwd', '.git', 'src/.env', 'a\0b', ':(exclude)a', 7]) {
    await assert.rejects(call('gitLog', token, { path: name }), /Invalid or protected/, String(name))
  }
  await assert.rejects(call('gitLog', 'unknown-token'), /grant access/)
})

test('git log reads only the folder\'s own repository or a linked worktree of it', posix, async t => {
  const { root, project, call, open } = await setup(t)
  const other = path.join(root, 'other')
  await repository(other, 'private history')
  const refused = async (dir, label) =>
    assert.rejects(call('gitLog', await open(dir)), /not the top of a Git repository/, label)

  // A folder inside another repository: Git would search above the grant.
  await mkdir(path.join(other, 'inner'))
  await refused(path.join(other, 'inner'), 'subfolder')
  // A .git file that points at another repository.
  await writeFile(path.join(project, '.git'), 'gitdir: ' + path.join(other, '.git') + '\n')
  await refused(project, '.git file')
  // A worktree administrative directory forged inside the project, borrowing the other repository.
  const forged = path.join(project, 'fake', 'worktrees', 'x')
  await mkdir(forged, { recursive: true })
  await writeFile(path.join(project, '.git'), 'gitdir: fake/worktrees/x\n')
  await writeFile(path.join(forged, 'gitdir'), path.join(project, '.git') + '\n')
  await writeFile(path.join(forged, 'commondir'), path.join(other, '.git') + '\n')
  await refused(project, 'forged worktree')
  // A .git directory with a commondir file.
  const borrowed = path.join(root, 'borrowed')
  await mkdir(borrowed)
  git(borrowed, ['init', '-q'])
  await writeFile(path.join(borrowed, '.git', 'commondir'), path.join(other, '.git') + '\n')
  await refused(borrowed, 'commondir')

  // A real linked worktree reads its repository.
  const linked = path.join(root, 'linked')
  git(other, ['worktree', 'add', '-q', '--detach', linked])
  assert.deepEqual(await call('gitLog', await open(linked)).then(subjects), ['private history'])
})

test('git log ignores repository settings that would run another program', posix, async t => {
  const { root, project, call, open } = await setup(t)
  await repository(project, 'first')
  const marker = path.join(root, 'ran.txt')
  const script = path.join(root, 'hook.sh')
  await writeFile(script, `#!/bin/sh\necho ran >> '${marker}'\nexit 1\n`)
  await chmod(script, 0o755)
  // A commit with a signature, so showing signatures would call gpg.program.
  const tree = git(project, ['write-tree']).trim()
  const signed = git(project, ['hash-object', '-t', 'commit', '-w', '--stdin'], `tree ${tree}
author Ada <ada@example.com> 1767323045 +0000
committer Ada <ada@example.com> 1767323045 +0000
gpgsig -----BEGIN PGP SIGNATURE-----
 
 iQEzBAABCAAdFiEE
 -----END PGP SIGNATURE-----

signed \x1b[31mred\u202e text
`).trim()
  git(project, ['update-ref', 'HEAD', signed])
  for (const [key, value] of [['log.showSignature', 'true'], ['gpg.program', script], ['core.fsmonitor', script]]) {
    git(project, ['config', key, value])
  }
  // The control: Git without the host's settings runs the script.
  git(project, ['log', '--format=%s'])
  assert.match(await readFile(marker, 'utf8'), /ran/)
  await rm(marker)

  const log = await call('gitLog', await open(project))
  assert.deepEqual(subjects(log), ['signed  [31mred  text'])
  await assert.rejects(readFile(marker), { code: 'ENOENT' })
})

test('git log refuses a partial clone, and no repository setting opens a transport', posix, async t => {
  const { root, project, call, open } = await setup(t)
  await repository(project, 'first')
  const marker = path.join(root, 'ran.txt')
  const script = path.join(root, 'fetch.sh')
  await writeFile(script, `#!/bin/sh\necho ran >> '${marker}'\nexit 1\n`)
  await chmod(script, 0o755)
  // A promisor remote whose URL runs a command, a repository that allows it, and a branch at a commit it lacks.
  for (const [key, value] of [['extensions.partialClone', 'origin'], ['remote.origin.url', 'ext::' + script],
    ['remote.origin.promisor', 'true'], ['protocol.ext.allow', 'always']]) git(project, ['config', key, value])
  await writeFile(path.join(project, '.git', 'refs', 'heads', 'main'), '1234567890123456789012345678901234567890\n')
  // The control: protocol.allow=never on the command line does not stop the lazy fetch.
  assert.throws(() => git(project, ['-c', 'protocol.allow=never', 'log', '--format=%s']))
  assert.match(await readFile(marker, 'utf8'), /ran/)
  await rm(marker)

  // Git before 2.44 ignores GIT_NO_LAZY_FETCH; the rest of the host's settings still open no transport.
  const older = Object.fromEntries(Object.entries(ENVIRONMENT).filter(([key]) => key !== 'GIT_NO_LAZY_FETCH'))
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', ...older }
  const direct = spawnSync('git', ['--git-dir=' + path.join(project, '.git'), ...HARDENED, 'log', '--format=%s'],
    { cwd: project, env, encoding: 'utf8' })
  assert.notEqual(direct.status, 0)
  assert.match(direct.stderr, /transport 'ext' not allowed/)
  await assert.rejects(readFile(marker), { code: 'ENOENT' })

  // The host does not run git log on a partial clone, nor when an include file declares the promisor remote.
  await assert.rejects(call('gitLog', await open(project)), /does not read a partial clone/)
  git(project, ['config', '--unset', 'extensions.partialClone'])
  git(project, ['config', '--unset', 'remote.origin.promisor'])
  await writeFile(path.join(root, 'promisor.cfg'), '[remote "origin"]\n\tpromisor = true\n')
  git(project, ['config', 'include.path', path.join(root, 'promisor.cfg')])
  await assert.rejects(call('gitLog', await open(project)), /does not read a partial clone/)
  await assert.rejects(readFile(marker), { code: 'ENOENT' })
})

test('git log refuses a repository that takes its history from another one', posix, async t => {
  const { root, call, open } = await setup(t)
  const other = path.join(root, 'other')
  await repository(other, 'private history')
  git(other, ['repack', '-a', '-d', '-q'])
  git(other, ['pack-refs', '--all', '--no-prune'])
  const theirs = path.join(other, '.git')
  const head = git(other, ['rev-parse', 'HEAD']).trim()
  const swap = async (link, to) => { await rm(link, { recursive: true, force: true }); await symlink(to, link) }
  const borrowed = async (label, build, init = true) => {
    const dir = path.join(root, label)
    await mkdir(dir)
    if (init) git(dir, ['init', '-q'])
    await build(dir)
    // The control: Git itself reads the other repository's history from here.
    assert.equal(git(dir, ['log', '--format=%s']).trim(), 'private history', label)
    await assert.rejects(call('gitLog', await open(dir)), /links to history outside it/, label)
  }

  await borrowed('objects and packed-refs', async dir => {
    await swap(path.join(dir, '.git', 'objects'), path.join(theirs, 'objects'))
    await symlink(path.join(theirs, 'packed-refs'), path.join(dir, '.git', 'packed-refs'))
  })
  await borrowed('alternates', async dir => {
    await writeFile(path.join(dir, '.git', 'objects', 'info', 'alternates'), path.join(theirs, 'objects') + '\n')
    await writeFile(path.join(dir, '.git', 'refs', 'heads', 'main'), head + '\n')
  })
  await borrowed('one level down', async dir => {
    await swap(path.join(dir, '.git', 'refs', 'heads'), path.join(theirs, 'refs', 'heads'))
    await swap(path.join(dir, '.git', 'objects', 'pack'), path.join(theirs, 'objects', 'pack'))
  })
  // A worktree of a repository inside the project, whose own objects and branches link to the other one.
  await borrowed('worktree', async dir => {
    const inner = path.join(dir, 'inner')
    await mkdir(inner)
    git(inner, ['init', '-q'])
    const admin = path.join(inner, '.git', 'worktrees', 'x')
    await mkdir(admin, { recursive: true })
    await writeFile(path.join(admin, 'gitdir'), path.join(dir, '.git') + '\n')
    await writeFile(path.join(admin, 'commondir'), '../..\n')
    await writeFile(path.join(admin, 'HEAD'), 'ref: refs/heads/main\n')
    await writeFile(path.join(dir, '.git'), 'gitdir: inner/.git/worktrees/x\n')
    await swap(path.join(inner, '.git', 'objects'), path.join(theirs, 'objects'))
    await symlink(path.join(theirs, 'packed-refs'), path.join(inner, '.git', 'packed-refs'))
  }, false)

  // A symbolic link elsewhere in .git, such as a shared hook, does not lend history.
  const own = path.join(root, 'own')
  await repository(own, 'own history')
  await mkdir(path.join(own, '.git', 'hooks'), { recursive: true })
  await symlink(path.join(root, 'hook.sh'), path.join(own, '.git', 'hooks', 'pre-commit'))
  assert.deepEqual(await call('gitLog', await open(own)).then(subjects), ['own history'])
})
