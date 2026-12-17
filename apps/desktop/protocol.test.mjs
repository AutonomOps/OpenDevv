import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { ENTRY, localPath, prepareRenderer, trustedPage } from './protocol.mjs'

test('only the main application pages are native callers', () => {
  assert.ok(trustedPage(ENTRY))
  assert.ok(trustedPage('app://opendevv/OpenDevv.dc.html?tab=files'))
  assert.ok(trustedPage('app://opendevv/OpenDevv-v0.dc.html#new'))
  assert.equal(localPath('app://opendevv/Design%20Library.dc.html'), '/Design Library.dc.html')
  assert.ok(!trustedPage('app://opendevv/Features.dc.html'))
  for (const url of [
    'file:///index.html', 'app://foreign/index.html', 'app://opendevv.evil/index.html',
    'app://user@opendevv/index.html', 'app://opendevv/..%2fprivate',
    'app://opendevv/..%5cprivate', 'app://opendevv/%zz', 'app://opendevv/.env',
  ]) assert.equal(localPath(url), null)
})

test('a partial distribution fails startup, links are rejected and documents get the application policy', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'opendevv-renderer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const net = { fetch: async () => new Response('page') }
  await writeFile(path.join(root, 'routes.json'), '["OpenDevv.dc.html"]')
  await assert.rejects(prepareRenderer(root, net))
  await mkdir(path.join(root, 'vendor'))
  await mkdir(path.join(root, 'dist'))
  for (const name of ['index.html', 'OpenDevv.dc.html', 'dist/opendevv.js', 'vendor/react.js', 'vendor/react-dom.js', 'vendor/connection.js']) {
    await writeFile(path.join(root, name), 'page')
  }
  await symlink(path.join(root, 'vendor'), path.join(root, 'alias'), 'junction')
  const renderer = await prepareRenderer(root, net)
  assert.ok(renderer.canNavigate(ENTRY))
  assert.ok(!renderer.canNavigate('app://opendevv/vendor/react.js'))
  const res = await renderer.handle({ method: 'GET', url: ENTRY })
  assert.equal(await res.text(), 'page')
  assert.match(res.headers.get('content-security-policy'), /script-src 'self' blob: 'wasm-unsafe-eval';/)
  await writeFile(path.join(root, 'preview.html'), 'preview')
  const preview = 'app://opendevv/preview.html'
  assert.equal(renderer.canNavigate(preview), false)
  assert.equal(trustedPage(preview), false)
  const frame = await renderer.handle({ method: 'GET', url: preview })
  assert.match(frame.headers.get('content-security-policy'), /^sandbox allow-scripts allow-forms; default-src 'none';.*form-action 'none'/)
  assert.equal((await renderer.handle({ method: 'POST', url: ENTRY })).status, 403)
  assert.equal((await renderer.handle({ method: 'GET', url: 'app://opendevv/alias/react.js' })).status, 404)
})
