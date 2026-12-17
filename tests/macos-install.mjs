// Run on macOS with a trusted local OpenDevv DMG. This exercises the copy
// installation and packaged app, independently of signing and notarization.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { _electron as electron } from 'playwright'
import { ENTRY } from '../apps/desktop/protocol.mjs'

assert.equal(process.platform, 'darwin', 'The DMG check requires macOS.')
assert.ok(process.argv[2]?.endsWith('.dmg'), 'Run node tests/macos-install.mjs path/to/OpenDevv.dmg')
const image = await realpath(process.argv[2])
assert.ok((await lstat(image)).isFile())
const { version, build } = JSON.parse(await readFile(new URL('../apps/desktop/package.json', import.meta.url)))
const bundle = build.productName + '.app'
const temp = await realpath(tmpdir())
const root = await mkdtemp(join(temp, 'opendevv-install-'))
const profile = join(root, 'profile')
const installed = join(root, bundle)
const executablePath = join(installed, 'Contents', 'MacOS', build.productName)

async function checksum(path) {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('hex')
}

const disk = (...args) => execFileSync('/usr/bin/hdiutil', args, { stdio: 'pipe', timeout: 120_000 })
async function install(source) {
  disk('verify', '-quiet', source)
  // Keep the mount outside the recursive cleanup tree, even if detach fails.
  const mount = await mkdtemp(join(temp, 'opendevv-mount-'))
  try {
    disk('attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, source)
    try {
      const app = join(mount, bundle)
      assert.ok((await lstat(app)).isDirectory())
      const plist = join(app, 'Contents', 'Info.plist')
      const field = key => execFileSync('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', plist], { encoding: 'utf8' }).trim()
      assert.equal(field('CFBundleIdentifier'), build.appId)
      assert.equal(field('CFBundleShortVersionString'), version)
      assert.equal(field('CFBundleExecutable'), build.productName)
      execFileSync('/usr/bin/ditto', [app, installed])
      assert.equal(await realpath(executablePath), executablePath)
      assert.equal(await checksum(executablePath), await checksum(join(app, 'Contents', 'MacOS', build.productName)))
    } finally {
      disk('detach', mount)
    }
  } finally {
    // macOS can remove the empty mountpoint during detach.
    await rmdir(mount).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

async function launch(previousTheme) {
  const app = await electron.launch({
    executablePath, args: ['--user-data-dir=' + profile],
    env: { ...process.env, HOME: profile, USERPROFILE: profile },
  })
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => window.__opendevv?.ready)
    await page.getByTitle('AI Coding', { exact: true }).waitFor()
    assert.equal(page.url(), ENTRY)
    assert.equal(await page.evaluate(() => window.opendevvNative.isElectron), true)
    const identity = await app.evaluate(({ app }) => ({
      name: app.getName(), packaged: app.isPackaged, version: app.getVersion(),
      profile: app.getPath('userData'), executablePath: process.execPath,
    }))
    assert.deepEqual(identity, { name: build.productName, packaged: true, version, profile, executablePath })
    const theme = await page.evaluate(() => document.documentElement.dataset.theme)
    if (previousTheme) {
      assert.equal(theme, previousTheme)
      return theme
    }
    const changed = theme === 'dark' ? 'light' : 'dark'
    await page.getByLabel('Switch to ' + changed + ' theme', { exact: true }).click()
    await page.waitForFunction(value => document.documentElement.dataset.theme === value, changed)
    return changed
  } finally {
    await app.close()
  }
}

try {
  const sha256 = await checksum(image)
  const partial = join(root, 'incomplete.dmg')
  await pipeline(createReadStream(image, { end: 127 }), createWriteStream(partial, { flags: 'wx' }))
  await assert.rejects(install(partial), error => error.status > 0 && error.message.includes('hdiutil verify'))
  await assert.rejects(lstat(installed), { code: 'ENOENT' })

  await install(image)
  await mkdir(profile)
  const theme = await launch()
  await launch(theme)
  await rm(installed, { recursive: true })
  await assert.rejects(lstat(installed), { code: 'ENOENT' })
  assert.ok((await lstat(profile)).isDirectory())
  assert.equal(await checksum(image), sha256)
  console.info(JSON.stringify({ appId: build.appId, version, sha256, theme, rejectedPartial: true, launches: 2, removed: true }))
} finally {
  await rm(root, { recursive: true, force: true })
}
