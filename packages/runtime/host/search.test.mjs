import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access, chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

// A stand-in rg first on PATH, read when processes.mjs loads: it records its arguments and folder, then prints the
// reply and exits with the code the test wrote. The child gets no custom variables, so the files are named in the script.
const posix = { skip: process.platform === 'win32' }
const temp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-rg-')))
const bin = path.join(temp, 'bin')
const log = path.join(temp, 'args.txt')
const reply = path.join(temp, 'reply.txt')
const code = path.join(temp, 'code.txt')
await mkdir(bin)
await writeFile(path.join(bin, 'rg'), `#!/bin/sh\npwd > '${log}'\nprintf '%s\\n' "$@" >> '${log}'\ncat '${reply}'\nexit $(cat '${code}')\n`)
await chmod(path.join(bin, 'rg'), 0o755)
process.env.PATH = bin + path.delimiter + (process.env.PATH || '')
const { createHost } = await import('./index.mjs')

async function setup(t) {
  const project = path.join(temp, 'project-' + Math.random().toString(36).slice(2, 8))
  await mkdir(project)
  const host = createHost({
    pickFolder: async () => project,
    confirm: async () => false,
    home: path.join(temp, 'home'),
  })
  t.after(() => host.close())
  const call = (name, ...args) => host.invoke(name, args)
  const token = await call('pickFolder')
  const answer = async (stdout, exit) => {
    await writeFile(reply, stdout)
    await writeFile(code, String(exit))
  }
  return { project, call, token, answer }
}

test.after(() => rm(temp, { recursive: true, force: true }))

test('grepFiles asks rg for matching file names in the project and returns them with forward slashes', posix, async t => {
  const { project, call, token, answer } = await setup(t)
  await answer('./src/a.ts\0src/b.ts\0src/b.ts\0', 0)
  const found = await call('grepFiles', token, { pattern: '-e answer', under: 'src', ignoreCase: true, skip: ['node_modules', '.git'] })
  assert.deepEqual(found, ['src/a.ts', 'src/b.ts'])
  const [cwd, ...args] = (await readFile(log, 'utf8')).trim().split('\n')
  assert.equal(await realpath(cwd), project)
  // --no-config first: a configuration file could otherwise add --pre, which runs a program for every file. --crlf: $
  // matches before CRLF, as in the tools' lines; --null: names end in NUL, not CRLF. Skipped names end in a slash, so
  // only folders are left out. The second pattern names files with characters past U+FFFF, two characters in JavaScript.
  assert.deepEqual(args, [
    '--no-config', '--files-with-matches', '--null', '--no-messages', '--no-ignore', '--hidden', '--crlf', '--max-filesize', '1M',
    '--ignore-case', '--glob', '!.git/', '--glob', '!node_modules/', '--regexp', '-e answer', '--regexp', '[\\x{10000}-\\x{10FFFF}]',
    '--', 'src',
  ])
  await call('grepFiles', token, { pattern: 'answer' })
  const plain = (await readFile(log, 'utf8')).trim().split('\n')
  assert.deepEqual(plain.slice(plain.indexOf('--case-sensitive')), [
    '--case-sensitive', '--glob', '!.git/', '--regexp', 'answer', '--regexp', '[\\x{10000}-\\x{10FFFF}]', '--', '.',
  ])
})

test('grepFiles leaves a pattern that rg reads otherwise than JavaScript to the tools, without running rg', posix, async t => {
  const { call, token, answer } = await setup(t)
  await answer('a.ts\0', 0)
  const ran = async pattern => {
    await rm(log, { force: true })
    const found = await call('grepFiles', token, { pattern })
    return { found, ran: await access(log).then(() => true, () => false) }
  }
  // Unicode-aware classes and boundaries (\bfoo does not match "éfoo" in rg), escapes with a meaning in rg only, word
  // boundaries \< \>, set syntax in a class, and [] [^], which open a class holding ] in rg.
  for (const pattern of [
    '\\bfoo', 'a\\B', '\\w+', '\\W', '\\d', '\\D', ';\\s$', '\\S', '\\p{L}', '\\P{L}', 'Array\\<string\\>', '\\Aimport',
    'end\\z', '\\a', '\\x{e9}', '\\u{e9}', '\\U0001F600', '(a)\\1', '\\cA', '\\0', '[[:alpha:]]', '[a&&b]', '[!--]',
    '[a~~b]', '[]a]', '[^]a]', 'x\\',
  ]) assert.deepEqual(await ran(pattern), { found: null, ran: false }, pattern)
  // Escaped punctuation, control characters, \xHH and \uHHHH, ranges and a single & - ~ in a class read alike.
  for (const pattern of ['a\\.b\\/c', '\\[x\\]', '\\t\\r\\f\\v', '\\x41', '\\u00e9', '[a-z_&~]+', '[\\]\\\\]', 'a&&b', '\\\\w']) {
    assert.deepEqual(await ran(pattern), { found: ['a.ts'], ran: true }, pattern)
  }
})

test('grepFiles returns no files when rg finds none, and null when rg fails or cannot read the pattern', posix, async t => {
  const { call, token, answer } = await setup(t)
  await answer('', 1)
  assert.deepEqual(await call('grepFiles', token, { pattern: 'missing' }), [])
  assert.equal((await readFile(log, 'utf8')).trim().split('\n').at(-1), '.')
  await answer('src/a.ts\0', 2)
  assert.equal(await call('grepFiles', token, { pattern: '(?<=a)b' }), null)
})

test('grepFiles refuses folders outside the project and skip entries that are not plain folder names', posix, async t => {
  const { call, token, answer } = await setup(t)
  await answer('', 1)
  for (const options of [
    { pattern: '' }, { pattern: 'x'.repeat(1001) }, { pattern: 'a', under: '../other' }, { pattern: 'a', under: '/etc' },
    { pattern: 'a', under: 'src/../..' }, { pattern: 'a', skip: ['a/b'] }, { pattern: 'a', skip: ['*'] }, { pattern: 'a', skip: '..' },
  ]) await assert.rejects(call('grepFiles', token, options), /pattern|inside the project|by name only/, JSON.stringify(options))
})
