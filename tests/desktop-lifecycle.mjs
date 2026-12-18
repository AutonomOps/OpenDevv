// Run after the regular desktop smoke test. An optional executable tests the
// unpacked distribution. Every path, window and grant belongs to this run.
import assert from 'node:assert/strict'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { ENTRY } from '../apps/desktop/protocol.mjs'
import { defaultWindowSize } from '../apps/desktop/window-size.mjs'
import { checkStore, checkTransport, installTransport } from './desktop-services.mjs'
import { checkStreaming } from './desktop-streaming.mjs'

const desktop = resolve(import.meta.dirname, '../apps/desktop')
const binary = process.argv[2]
const profile = await realpath(await mkdtemp(join(tmpdir(), 'opendevv-windows-')))
const state = join(profile, 'size.json')
const folders = ['left', 'right'].map(side => join(profile, side, 'project'))
const expected = { 'left/project/file.txt': 'first', 'right/project/file.txt': 'second' }
let app

// Emit only non-sensitive, structured results. Never put an opaque grant,
// profile location or credential into the log, including on assertion failure.
function check(name, actual, expected) {
  console.info(JSON.stringify({ name, actual, expected }))
  assert.deepEqual(actual, expected, name)
}

async function unchanged(name) {
  const files = {}
  for (const side of ['left', 'right']) {
    for (const file of await readdir(join(profile, side), { recursive: true, withFileTypes: true })) {
      if (file.isDirectory()) continue
      assert.ok(file.isFile())
      const folder = file.parentPath.slice(profile.length + 1).replaceAll('\\', '/')
      files[folder + '/' + file.name] = await readFile(join(file.parentPath, file.name), 'utf8')
    }
  }
  check(name, files, expected)
}

async function ready(page) {
  await page.waitForFunction(() => window.__opendevv?.ready)
  await page.getByTitle('AI Coding', { exact: true }).waitFor()
}

async function inspectWindow(page, stage) {
  const handle = await app.browserWindow(page)
  try {
    const info = await handle.evaluate(win => {
      const normal = win.getNormalBounds()
      const outer = win.getBounds()
      const content = win.getContentBounds()
      return {
        size: { width: normal.width, height: normal.height },
        min: win.getMinimumSize(),
        title: win.getTitle().startsWith('OpenDevv'),
        inset: content.y - outer.y,
        contained: content.x >= outer.x && content.y >= outer.y &&
          content.x + content.width <= outer.x + outer.width && content.y + content.height <= outer.y + outer.height,
      }
    })
    const reachable = await page.getByTitle('AI Coding', { exact: true }).evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })
    check(stage + ' identity', [info.title, page.url(), await page.evaluate(() => window.opendevvNative.isElectron)],
      [true, ENTRY, true])
    check(stage + ' titlebar', [info.contained, process.platform !== 'darwin' || info.inset > 0, reachable, info.min],
      [true, true, true, [900, 600]])
    return info.size
  } finally {
    await handle.dispose()
  }
}

async function menuWindow(stage) {
  const [page, { shortcut, workArea }] = await Promise.all([
    app.waitForEvent('window', { timeout: 15000 }),
    app.evaluate(({ Menu, screen }) => {
      const file = Menu.getApplicationMenu().items.find(item => item.label === 'File')
      const next = file.submenu.items.find(item => item.label === 'New Window')
      if (!next.enabled) throw Error('New Window unavailable')
      // The available height can change between launches, even on the same
      // screen. Sample it in the same main-process task as window creation.
      const workArea = screen.getPrimaryDisplay().workAreaSize
      next.click()
      return { shortcut: next.accelerator, workArea }
    }),
  ])
  await ready(page)
  check(stage + ' menu', [shortcut, app.windows().length], ['CmdOrCtrl+Shift+N', 2])
  return { page, workArea }
}

async function pick(page, folder) {
  // Replace only the platform dialog. The real preload, IPC validation,
  // window-specific host and filesystem checks stay on the request path.
  const handle = await app.browserWindow(page)
  try {
    const id = await handle.evaluate(win => win.id)
    await app.evaluate(({ dialog }, { folder, id }) => {
      dialog.showOpenDialog = async (win, options) => {
        if (win.id !== id || !options.properties.includes('openDirectory')) throw Error('Wrong native picker')
        return folder ? { canceled: false, filePaths: [folder] } : { canceled: true, filePaths: [] }
      }
    }, { folder, id })
    return await page.evaluate(() => window.opendevvNative.pickFolder())
  } finally {
    await handle.dispose()
  }
}

async function fileAccess(first, second) {
  const left = await pick(first, folders[0])
  const read = (page, grant) => page.evaluate(id => window.opendevvNative.readFile(id, 'file.txt'), grant)
  check('first folder', [left.endsWith('/project'), left.includes(profile), await read(first, left)], [true, false, 'first'])
  check('cancel picker', await pick(second, null), null)
  const right = await pick(second, folders[1])
  const keys = await Promise.all([first, second].map((page, i) =>
    page.evaluate(id => window.opendevvNative.projectId(id), i ? right : left)))
  check('second folder', [right !== left, keys[0] !== keys[1], await read(second, right)], [true, true, 'second'])

  const denied = []
  for (const [page, foreign] of [[first, right], [second, left]]) {
    const refused = error => error.message.includes('grant access')
    denied.push(await read(page, foreign).then(() => false, refused))
    denied.push(await page.evaluate(id => window.opendevvNative.writeFile(id, 'file.txt', 'foreign'), foreign)
      .then(() => false, refused))
  }
  check('foreign reads and writes denied', denied, [true, true, true, true])
  check('independent grants', [await read(first, left), await read(second, right)], ['first', 'second'])
  await unchanged('cross-window protection')

  // The documentation is a valid application route. Like every other
  // non-workspace page, it must fail the main process sender check.
  await second.goto('app://opendevv/docs/Docs.dc.html')
  const refused = await second.evaluate(() => window.opendevvNative.scan('unused')
    .then(() => false, e => e.message.includes('Untrusted native caller')))
  check('documentation sender', refused, true)
  await second.goto(ENTRY)
  await ready(second)
  const stale = await read(second, right).then(() => false, e => e.message.includes('grant access'))
  const fresh = await pick(second, folders[1])
  check('navigation invalidates grant', [stale, fresh !== right], [true, true])
  check('workspace sender', [await read(second, fresh), await read(first, left)], ['second', 'first'])
  await unchanged('navigation file integrity')
  return left
}

async function keyboard(page) {
  const button = page.getByText('Connect a model', { exact: true }).first()
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  async function dismiss() {
    await button.click()
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    return [await button.isVisible(), await dialog.count()]
  }
  check('close connection dialog', await dismiss(), [true, 0])
  await page.keyboard.press('Escape')
  check('escape without dialog', [await dialog.count(), app.windows().length], [0, 1])
  check('reopen and dismiss', await dismiss(), [true, 0])
  await unchanged('keyboard file integrity')
}

async function launch() {
  return electron.launch({
    executablePath: binary ? resolve(binary) : createRequire(join(desktop, 'package.json'))('electron'),
    args: [...(binary ? [] : [desktop]), '--user-data-dir=' + profile],
    env: { ...process.env, HOME: profile, USERPROFILE: profile },
  })
}

// The npx launcher passes a stop signal on to the app, and on a slow machine it
// can arrive while a window still loads its page. Quitting closes that window
// and aborts the load. The app must exit as for any other quit, not report a
// failed start in a modal box that nobody answers. The main process sends the
// signal as a new window starts loading, so it always lands during the load.
async function stopWhileLoading() {
  app = await launch()
  await ready(await app.firstWindow())
  const exited = new Promise(resolve => app.process().once('exit', (code, signal) => resolve(signal ?? code)))
  // Signal in a later task, so this evaluation returns before the app quits.
  await app.evaluate(({ app: main, Menu }) => {
    main.once('browser-window-created', (_, win) => win.webContents.once('did-start-loading', () =>
      setTimeout(() => process.kill(process.pid, 'SIGTERM'))))
    Menu.getApplicationMenu().items.find(item => item.label === 'File').submenu.items
      .find(item => item.label === 'New Window').click()
  })
  let timer
  const ended = await Promise.race([exited, new Promise(resolve => { timer = setTimeout(resolve, 5000, 'running') })])
  clearTimeout(timer)
  if (ended === 'running') app.process().kill('SIGKILL')
  else app = undefined
  // A clean quit releases the profile lock; a killed app leaves it behind.
  const locked = await lstat(join(profile, 'SingletonLock')).then(() => true, () => false)
  check('stop while a window loads', [ended, locked], [0, false])
}

try {
  for (const folder of folders) await mkdir(folder, { recursive: true })
  for (const [file, text] of Object.entries(expected)) await writeFile(join(profile, file), text)
  app = await launch()
  const first = await app.firstWindow()
  await ready(first)
  const environment = await app.evaluate(({ app }, root) => ({
    platform: process.platform, arch: process.arch, electron: process.versions.electron,
    name: app.getName(), packaged: app.isPackaged,
    privateProfile: app.getPath('userData') === root && process.getBuiltinModule('node:os').homedir() === root,
  }), profile)
  console.info(JSON.stringify({ environment }))
  check('application identity', [environment.name, environment.packaged, environment.privateProfile], ['OpenDevv', !!binary, true])
  const initial = await inspectWindow(first, 'initial')
  await keyboard(first)

  await writeFile(state, '{bad json')
  const { page: second, workArea } = await menuWindow('damaged preferences')
  const fallback = await inspectWindow(second, 'damaged preferences')
  check('invalid state falls back', fallback, defaultWindowSize(workArea))
  check('no eager rewrite', await readFile(state, 'utf8'), '{bad json')
  const left = await fileAccess(first, second)
  const handle = await app.browserWindow(second)
  const chosen = await handle.evaluate(win => {
    win.setSize(960, 640, false)
    const { width, height } = win.getNormalBounds()
    return { width, height }
  })
  check('resize window', chosen, { width: 960, height: 640 })
  // Use BrowserWindow.close so the main process receives the close event.
  // Closing only the target over the debugging protocol bypasses that event.
  await Promise.all([second.waitForEvent('close'), handle.evaluate(win => win.close())])
  await handle.dispose()
  check('close one window', [app.windows().length, await first.evaluate(id =>
    window.opendevvNative.readFile(id, 'file.txt'), left)], [1, 'first'])
  check('size persisted', JSON.parse(await readFile(state, 'utf8')), chosen)
  await checkStreaming(app, first, check)
  await unchanged('stream file integrity')
  await installTransport(app)
  const { page: restored } = await menuWindow('restored')
  check('size restored', await inspectWindow(restored, 'restored'), chosen)
  check('original window retained', await inspectWindow(first, 'survivor'), initial)
  check('state retained', JSON.parse(await readFile(state, 'utf8')), chosen)
  await checkTransport(app, restored, check)
  await unchanged('service file integrity')
  await checkStore(app, restored, profile, check)

  // Verify the startup path independently of the New Window command. If a
  // crash interrupted a preference write, a later launch must still work.
  await app.close()
  app = undefined
  await writeFile(state, '{bad json')
  app = await launch()
  const reopened = await app.firstWindow()
  await ready(reopened)
  const restarted = await inspectWindow(reopened, 'restart')
  // A cold launch may have a different work area too. The recovery contract
  // is a usable default, no eager rewrite and persistence of this window.
  check('damaged startup', [await readFile(state, 'utf8'), restarted.width >= 900 && restarted.height >= 600],
    ['{bad json', true])
  await app.close()
  app = undefined
  check('startup repairs preferences', JSON.parse(await readFile(state, 'utf8')), restarted)
  // Windows has no stop signal to handle: the launcher's TERM ends the app at once.
  if (process.platform !== 'win32') await stopWhileLoading()
  await unchanged('final file integrity')
} finally {
  try { await app?.close() }
  finally { await rm(profile, { recursive: true, force: true }) }
}
