import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chmod, mkdtemp, readdir, readFile, rename, rm, stat, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createIdentity, IDENTITY_PATH, stateDir, verifyIdentity } from '../lib/identity.mjs'

// Every key goes to a disposable folder, never to the user's state folder.
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'opendevv-state-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function call(identity, { url, method = 'GET', remoteAddress = '127.0.0.1' }) {
  let status, headers, body
  const handled = identity.handle({ url, method, socket: { remoteAddress } }, {
    writeHead(code, values) { status = code; headers = values },
    end(text) { body = JSON.parse(text) },
  })
  return { handled, status, headers, body }
}

const nonce = 'ab'.repeat(32)
const posix = process.platform !== 'win32'

test('the state folder is OPENDEVV_STATE_DIR, else a per-user folder for each platform', () => {
  assert.equal(stateDir({ OPENDEVV_STATE_DIR: '/tmp/state' }, 'linux', '/home/a'), '/tmp/state')
  assert.equal(stateDir({}, 'linux', '/home/a'), join('/home/a', '.local', 'state', 'opendevv-launcher'))
  assert.equal(stateDir({ XDG_STATE_HOME: '/state' }, 'linux', '/home/a'), join('/state', 'opendevv-launcher'))
  assert.equal(stateDir({ XDG_STATE_HOME: 'state' }, 'linux', '/home/a'), join('/home/a', '.local', 'state', 'opendevv-launcher'))
  assert.equal(stateDir({}, 'darwin', '/Users/a'), join('/Users/a', 'Library', 'Application Support', 'OpenDevv Launcher'))
  assert.equal(stateDir({ LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' }, 'win32', 'C:\\Users\\a'),
    join('C:\\Users\\a\\AppData\\Local', 'OpenDevv Launcher'))
})

test('the server answers loopback GET challenges with a proof and never sends or saves its key early', async t => {
  const dir = await folder(t)
  const identity = createIdentity({ port: 3005, mode: 'browser-only', version: '2.0.0', dir })
  for (const url of ['/', '/__opendevv/identity.json', 'http://[']) assert.equal(call(identity, { url }).handled, false, url)
  const challenge = IDENTITY_PATH + '?nonce=' + nonce
  assert.equal(call(identity, { url: challenge, remoteAddress: '192.0.2.1' }).status, 403)
  assert.equal(call(identity, { url: challenge, method: 'POST' }).status, 405)
  for (const bad of ['', 'short', 'AB'.repeat(32), 'g'.repeat(64), nonce + '00']) {
    assert.equal(call(identity, { url: IDENTITY_PATH + '?nonce=' + bad }).status, 400, bad)
  }
  const answer = call(identity, { url: challenge })
  assert.deepEqual([answer.handled, answer.status, answer.headers['Cache-Control']], [true, 200, 'no-store'])
  assert.deepEqual(Object.keys(answer.body).sort(), ['mode', 'proof', 'version'])
  assert.deepEqual([answer.body.mode, answer.body.version], ['browser-only', '2.0.0'])
  assert.match(answer.body.proof, /^[a-f0-9]{64}$/)
  // Nothing is saved until the server owns its port and publishes.
  assert.deepEqual(await readdir(dir), [])
  await identity.publish()
  const file = join(dir, '3005.key')
  const key = (await readFile(file, 'utf8')).trim()
  assert.match(key, /^[a-f0-9]{64}$/)
  assert.ok(!JSON.stringify(call(identity, { url: challenge }).body).includes(key))
  assert.deepEqual(await readdir(dir), ['3005.key'])
  if (posix) assert.equal((await stat(file)).mode & 0o777, 0o600)

  // A new folder is created for the user alone.
  const nested = join(dir, 'nested', 'state')
  await createIdentity({ port: 3006, mode: 'companion', version: '2.0.0', dir: nested }).publish()
  if (posix) assert.equal((await stat(nested)).mode & 0o777, 0o700)
})

test('an answer proves the key only for its own nonce, port, mode and version', async t => {
  const dir = await folder(t)
  const identity = createIdentity({ port: 3005, mode: 'companion', version: '1.0.0', dir })
  await identity.publish()
  const { body: answer } = call(identity, { url: IDENTITY_PATH + '?nonce=' + nonce })
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer }), true)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce: 'cd'.repeat(32), answer }), false)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer: { ...answer, mode: 'browser-only' } }), false)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer: { ...answer, version: '9.9.9' } }), false)
  // A listener on another port that relays the challenge gains nothing, even
  // where an earlier OpenDevv left a key for its port.
  assert.equal(await verifyIdentity({ dir, port: 3006, nonce, answer }), false)
  await createIdentity({ port: 3006, mode: 'companion', version: '1.0.0', dir }).publish()
  assert.equal(await verifyIdentity({ dir, port: 3006, nonce, answer }), false)
  for (const bad of [null, 'proof', [], { ...answer, proof: 'zz' }, { ...answer, proof: answer.proof.slice(2) }, { mode: 'companion' }]) {
    assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer: bad }), false, JSON.stringify(bad))
  }
  assert.equal(await verifyIdentity({ dir: join(dir, 'missing'), port: 3005, nonce, answer }), false)
})

test('a key that others can read, or that is not a plain file, proves nothing', { skip: !posix }, async t => {
  const dir = await folder(t)
  const identity = createIdentity({ port: 3005, mode: 'companion', version: '1.0.0', dir })
  await identity.publish()
  const { body: answer } = call(identity, { url: IDENTITY_PATH + '?nonce=' + nonce })
  const file = join(dir, '3005.key')
  await chmod(file, 0o644)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer }), false)
  await chmod(file, 0o600)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer }), true)
  await rename(file, join(dir, 'elsewhere'))
  await symlink(join(dir, 'elsewhere'), file)
  assert.equal(await verifyIdentity({ dir, port: 3005, nonce, answer }), false)
})

test('a stopping server removes its key only while the key is still its own', async t => {
  const dir = await folder(t)
  const file = join(dir, '3005.key')
  const first = createIdentity({ port: 3005, mode: 'companion', version: '1.0.0', dir })
  await first.publish()
  const next = createIdentity({ port: 3005, mode: 'companion', version: '1.0.0', dir })
  await next.publish()
  await first.remove()
  assert.ok(existsSync(file))
  await next.remove()
  assert.ok(!existsSync(file))
  await next.remove()
})
