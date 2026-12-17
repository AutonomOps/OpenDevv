import { test } from 'node:test'
import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHost } from './index.mjs'
import { MAX_IMAGE_BYTES } from './files.mjs'

// A 1×1 transparent PNG, and the leading bytes of the other formats.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1')
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(8)])

async function setup(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'opendevv-image-')))
  const project = path.join(root, 'workspace')
  await mkdir(path.join(project, 'shots'), { recursive: true })
  const host = createHost({ pickFolder: async () => project, confirm: async () => true, home: path.join(root, 'home') })
  t.after(async () => { host.close(); await rm(root, { recursive: true, force: true }) })
  const call = (name, ...args) => host.invoke(name, args)
  return { token: await call('pickFolder'), call, project, root }
}

test('images come back as base64, typed by their bytes rather than their names', async t => {
  const { token, call, project } = await setup(t)
  const files = { 'shots/a.png': PNG, 'b.jpg': JPEG, 'c.gif': GIF, 'd.webp': WEBP, 'e.dat': PNG }
  for (const [name, bytes] of Object.entries(files)) await writeFile(path.join(project, name), bytes)
  const png = await call('readImage', token, 'shots/a.png')
  assert.deepEqual(png, { mime: 'image/png', data: PNG.toString('base64'), bytes: PNG.length })
  assert.equal((await call('readImage', token, 'b.jpg')).mime, 'image/jpeg')
  assert.equal((await call('readImage', token, 'c.gif')).mime, 'image/gif')
  assert.equal((await call('readImage', token, 'd.webp')).mime, 'image/webp')
  assert.equal((await call('readImage', token, 'e.dat')).mime, 'image/png', 'the bytes decide, not the extension')
})

test('other files, oversized images, links and protected paths are refused', async t => {
  const { token, call, project, root } = await setup(t)
  await writeFile(path.join(project, 'fake.png'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  await writeFile(path.join(project, 'empty.png'), '')
  const big = Buffer.alloc(MAX_IMAGE_BYTES + 1)
  PNG.copy(big)
  await writeFile(path.join(project, 'big.png'), big)
  await writeFile(path.join(project, 'edge.png'), Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES - PNG.length)]))
  await writeFile(path.join(root, 'outside.png'), PNG)
  // File symlinks need extra rights on Windows.
  const links = process.platform !== 'win32'
  if (links) await symlink(path.join(root, 'outside.png'), path.join(project, 'link.png'))
  await writeFile(path.join(project, 'one.png'), PNG)
  await link(path.join(project, 'one.png'), path.join(project, 'two.png'))
  await writeFile(path.join(project, '.env.png'), PNG)

  await assert.rejects(call('readImage', token, 'fake.png'), /Only PNG, JPEG, GIF and WebP images/)
  await assert.rejects(call('readImage', token, 'empty.png'), /Only PNG, JPEG, GIF and WebP images/)
  await assert.rejects(call('readImage', token, 'big.png'), /Images up to 3\.5 MiB can be viewed/)
  assert.equal((await call('readImage', token, 'edge.png')).bytes, MAX_IMAGE_BYTES, 'exactly the cap is fine')
  if (links) await assert.rejects(call('readImage', token, 'link.png'), /Only regular, unlinked files/)
  await assert.rejects(call('readImage', token, 'two.png'), /Only regular, unlinked files/)
  await assert.rejects(call('readImage', token, '.env.png'), /Invalid or protected workspace path/)
  await assert.rejects(call('readImage', token, '../outside.png'), /Invalid or protected workspace path/)
  await assert.rejects(call('readImage', token, 'missing.png'), /File does not exist/)
  await assert.rejects(call('readImage', 'not-a-grant', 'a.png'), /Open the project folder again/)
})
