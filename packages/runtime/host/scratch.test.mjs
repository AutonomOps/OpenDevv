import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHost } from './index.mjs'
import { scratchFiles, sweepScratch } from './scratch.mjs'

// These commands use POSIX sh features. Windows hosts run cmd.exe instead.
const posix = { skip: process.platform === 'win32' }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function setup(t, limits = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-spill-')))
  const project = path.join(root, 'workspace')
  await mkdir(project)
  const host = createHost({ pickFolder: async () => project, confirm: async () => true, home: path.join(root, 'home'), limits })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  return { token: await call('pickFolder'), call, host, project }
}

async function until(check) {
  for (let i = 0; i < 400; i++) {
    if (await check()) return
    await wait(25)
  }
  throw new Error('The condition was not met in time.')
}

const gone = file => stat(file).then(() => false, () => true)
const mode = async file => (await stat(file)).mode & 0o777

test('long command output is saved whole to a private scratch file outside the project', posix, async t => {
  const { token, call, host, project } = await setup(t, { spill: 64 })
  const small = await call('exec', token, 'printf short')
  assert.deepEqual(small, { code: 0, stdout: 'short', stderr: '' })

  const long = await call('exec', token, "printf '%0100d' 0; printf 'oops' >&2; exit 4")
  assert.equal(long.code, 4)
  assert.equal(long.stdout, '0'.repeat(100), 'the reply still carries the output')
  // The reply names the file through a variable the next commands get, never by its host path.
  assert.equal(long.spill, '$OPENDEVV_SCRATCH/run-1.txt')
  assert.equal((await call('exec', token, `cat "${long.spill}"`)).stdout, '0'.repeat(100) + '\n[stderr]\noops')
  const folder = (await call('exec', token, 'printf %s "$OPENDEVV_SCRATCH"')).stdout
  assert.equal(path.dirname(folder), path.resolve(os.tmpdir()))
  assert.match(path.basename(folder), /^opendevv-scratch-\w{6}$/)
  assert.equal(path.relative(project, folder).startsWith('..'), true)
  assert.equal(await mode(folder), 0o700)
  assert.equal(await mode(path.join(folder, 'run-1.txt')), 0o600)
  assert.deepEqual(await readdir(project), [])

  // A second spill gets its own file in the same folder; closing the host removes the folder at once.
  const again = await call('exec', token, "printf '%0100d' 1")
  assert.notEqual(again.spill, long.spill)
  assert.equal(await readFile(path.join(folder, path.basename(again.spill)), 'utf8'), '0'.repeat(99) + '1')
  host.close()
  assert.equal(existsSync(folder), false)
})

test('a background job past the limit streams its whole output to a scratch file', posix, async t => {
  const { token, call } = await setup(t, { spill: 16, head: 32, tail: 32 })
  const quiet = await call('jobStart', token, 'printf quiet')
  await until(async () => !(await call('jobRead', quiet.id, 0)).running)
  assert.equal('spill' in await call('jobRead', quiet.id, 0), false)

  const job = await call('jobStart', token, "printf 'start-'; sleep 0.1; printf '%0200d' 0; printf '%s' -end")
  let done
  await until(async () => !(done = await call('jobRead', job.id, 0)).running)
  assert.equal(done.bytes, 210)
  assert.equal(done.omitted, 146, 'the reply keeps only the head and tail')
  assert.equal(done.spill, '$OPENDEVV_SCRATCH/job-1.txt')
  const file = path.join((await call('exec', token, 'printf %s "$OPENDEVV_SCRATCH"')).stdout, 'job-1.txt')
  await until(async () => (await readFile(file, 'utf8')).length === 210)
  assert.equal(await readFile(file, 'utf8'), 'start-' + '0'.repeat(200) + '-end')
  assert.equal(await mode(file), 0o600)
  // Background commands get the variable too.
  const probe = await call('jobStart', token, 'test -f "$OPENDEVV_SCRATCH/job-1.txt" && printf found')
  let seen
  await until(async () => !(seen = await call('jobRead', probe.id, 0)).running)
  assert.equal(seen.output, 'found')
  assert.deepEqual((await call('jobList')).map(entry => entry.spill), [undefined, done.spill, undefined])
})

test('scratch files stop at their size limit and the oldest are forgotten', async t => {
  const lifetime = new AbortController()
  t.after(() => lifetime.abort())
  const scratch = scratchFiles(lifetime.signal, { keep: 2, max: 8 })
  const copy = scratch.append('job')
  copy.write(Buffer.from('12345'))
  copy.write(Buffer.from('67890'))
  copy.write(Buffer.from('more'))
  copy.end()
  await until(async () => /size limit/.test(await readFile(copy.file, 'utf8').catch(() => '')))
  assert.match(await readFile(copy.file, 'utf8'), /^12345678\n\[OpenDevv stopped saving the output here/)
  const second = await scratch.save('run', 'two')
  await scratch.save('run', 'three')
  await until(() => gone(copy.file))
  assert.equal(await readFile(second, 'utf8'), 'two')
  lifetime.abort()
  await assert.rejects(scratch.save('run', 'late'), /abort/i)
  await until(() => gone(path.dirname(second)))
})

test('the scratch folder goes as soon as the session closes, or with a process that ends without closing it', async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-close-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const lifetime = new AbortController()
  const folder = path.dirname(await scratchFiles(lifetime.signal, { root }).save('run', 'TOKEN=secret'))
  lifetime.abort()
  assert.equal(existsSync(folder), false, 'gone before abort returns')
  // A process that quits, or dies of an uncaught error, with its session still open.
  for (const end of ['process.exit(0)', 'setTimeout(() => { throw new Error("crash") })']) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', [
      `import { scratchFiles } from ${JSON.stringify(new URL('./scratch.mjs', import.meta.url).href)}`,
      `const scratch = scratchFiles(new AbortController().signal, { root: ${JSON.stringify(root)} })`,
      `console.log(await scratch.save('run', 'TOKEN=secret'))`,
      end,
    ].join('\n')], { encoding: 'utf8' })
    const saved = child.stdout.trim()
    assert.equal(path.dirname(path.dirname(saved)), root, end)
    assert.equal(existsSync(path.dirname(saved)), false, end)
  }
})

test('a new session removes the scratch folders that killed sessions left behind, and nothing else', async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-sweep-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const now = Date.now() / 1000
  const old = now - 2 * 24 * 60 * 60
  const plant = async (name, age, inner) => {
    const dir = path.join(root, name)
    await mkdir(dir)
    if (inner) {
      await writeFile(path.join(dir, inner.name), 'TOKEN=secret')
      await utimes(path.join(dir, inner.name), inner.age, inner.age)
    }
    await utimes(dir, age, age)
    return dir
  }
  const left = await plant('opendevv-scratch-Left01', old, { name: 'run-1.txt', age: old })
  const kept = [
    await plant('opendevv-scratch-Open02', now), // a session still running
    await plant('opendevv-scratch-Busy03', old, { name: 'job-1.txt', age: now }), // a job still writing
    await plant('another-app-Left04', old), // another program's folder
    await plant('opendevv-scratch-NotMkdtemp', old), // not a name mkdtemp gives
  ]
  await writeFile(path.join(root, 'opendevv-scratch-File05'), 'x')
  await utimes(path.join(root, 'opendevv-scratch-File05'), old, old)
  await symlink(kept[2], path.join(root, 'opendevv-scratch-Link06'))
  kept.push(path.join(root, 'opendevv-scratch-File05'), path.join(root, 'opendevv-scratch-Link06'))
  const present = file => lstat(file).then(() => true, () => false)

  // Another user's folder stays: the same folder, as someone else would see it.
  if (process.getuid) {
    await sweepScratch(root, { uid: process.getuid() + 1 })
    assert.equal(await present(left), true)
  }
  await sweepScratch(root)
  assert.equal(await present(left), false)
  for (const file of kept) assert.equal(await present(file), true, file)

  // Starting a session sweeps the folder it saves into.
  const again = await plant('opendevv-scratch-Left07', old, { name: 'run-9.txt', age: old })
  const lifetime = new AbortController()
  t.after(() => lifetime.abort())
  scratchFiles(lifetime.signal, { root })
  await until(async () => !(await present(again)))
})
