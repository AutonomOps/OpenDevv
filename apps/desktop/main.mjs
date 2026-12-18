import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, safeStorage, screen, session, shell } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { alreadyRunning, devProfile } from './profile.mjs'
import { ENTRY, prepareRenderer, trustedPage } from './protocol.mjs'
import { defaultWindowSize } from './window-size.mjs'

const base = import.meta.dirname
const root = app.isPackaged ? path.join(process.resourcesPath, 'renderer') : path.join(base, '../web/dist')
const hostModule = app.isPackaged
  ? path.join(process.resourcesPath, 'host/index.mjs')
  : path.join(base, '../../packages/runtime/host/index.mjs')
const preload = path.join(base, 'build/preload.cjs')
const windows = new Map()
const mac = process.platform === 'darwin'
// The npx launcher starts this unpackaged app with --opendevv-launcher. Treat
// it as installed: no DevTools menu and reinstall guidance if startup fails.
const installed = app.isPackaged || process.argv.includes('--opendevv-launcher')

app.setName('OpenDevv')
// Choose the profile before the lock, which belongs to the profile folder.
const profile = devProfile({
  installed, customProfile: app.commandLine.hasSwitch('user-data-dir'), appData: app.getPath('appData'),
})
if (profile) app.setPath('userData', profile)
// One process owns each profile. Another launch focuses the running app.
const primary = app.requestSingleInstanceLock()
app.enableSandbox()
protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}])

async function checkVault() {
  if (!(await safeStorage.isAsyncEncryptionAvailable()) ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
    throw new Error('Unlock a supported OS keychain before saving or loading keys.')
  }
}
const vault = {
  async encrypt(text) { await checkVault(); return safeStorage.encryptStringAsync(text) },
  async decrypt(bytes) { await checkVault(); return (await safeStorage.decryptStringAsync(bytes)).result },
}

function dimensions() {
  try {
    const { width, height } = JSON.parse(readFileSync(path.join(app.getPath('userData'), 'size.json'), 'utf8'))
    if (Number.isInteger(width) && Number.isInteger(height) && width >= 900 && height >= 600 &&
        width <= 8192 && height <= 8192) return { width, height }
  } catch { /* No previous window size. */ }
  return defaultWindowSize(screen.getPrimaryDisplay().workAreaSize)
}

function services(win, createHost) {
  return createHost({
    vault,
    streaming: true,
    // OAuth sign-in pages for MCP servers; the host only passes URLs bound to an approved callback.
    openExternal: url => shell.openExternal(url).then(() => true),
    async pickFolder() {
      const selected = await dialog.showOpenDialog(win, {
        title: 'Grant OpenDevv read and write access to a project',
        properties: ['openDirectory', 'createDirectory'],
      })
      return selected.canceled ? null : selected.filePaths[0]
    },
    async confirm(title, details, signal) {
      const result = await dialog.showMessageBox(win, {
        type: 'warning', title: 'OpenDevv', message: title,
        detail: JSON.stringify(details, null, 2).replace(/[\u202a-\u202e\u2066-\u2069]/gu,
          char => '\\u' + char.charCodeAt(0).toString(16)),
        buttons: ['Cancel', 'Allow'], defaultId: 0, cancelId: 0, signal,
      })
      return result.response === 1
    },
  })
}

async function start() {
  if (!existsSync(preload)) throw new Error('Desktop preload is missing.')
  const { createHost } = await import(pathToFileURL(hostModule).href)
  const renderer = await prepareRenderer(root, net)
  protocol.handle('app', renderer.handle)
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_web, _permission, done) => done(false))

  ipcMain.handle('opendevv:invoke', (event, method, args) => {
    const instance = windows.get(event.sender)
    if (!instance || !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !trustedPage(event.senderFrame.url)) throw new Error('Untrusted native caller.')
    return instance.invoke(method, args)
  })

  function openWindow(url = ENTRY) {
    const win = new BrowserWindow({
      ...dimensions(), minWidth: 900, minHeight: 600, show: false,
      title: 'OpenDevv', backgroundColor: '#EEF1F6',
      // Keep native controls outside the workspace's own navigation bar.
      titleBarStyle: 'default',
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
    const web = win.webContents
    function release() {
      windows.get(web)?.close()
      windows.delete(web)
    }
    web.on('did-start-navigation', event => {
      if (!event.isMainFrame || event.isSameDocument) return
      release()
      if (trustedPage(event.url)) windows.set(web, services(win, createHost))
    })
    web.on('render-process-gone', release)
    web.on('will-attach-webview', event => event.preventDefault())
    for (const name of ['will-navigate', 'will-redirect']) {
      web.on(name, event => { if (event.isMainFrame && !renderer.canNavigate(event.url)) event.preventDefault() })
    }
    web.setWindowOpenHandler(({ url: target }) => {
      if (renderer.canNavigate(target)) openWindow(target)
      else if (URL.canParse(target)) {
        const parsed = new URL(target)
        if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
          void dialog.showMessageBox(win, {
            type: 'question', message: 'Open in your default browser?', detail: parsed.href,
            buttons: ['Cancel', 'Open'], defaultId: 0, cancelId: 0,
          }).then(({ response }) => response === 1 && shell.openExternal(parsed.href)).catch(() => {})
        }
      }
      return { action: 'deny' }
    })
    win.once('ready-to-show', () => win.show())
    // Closing a window, as a quit or a stop signal does, aborts a page that is
    // still loading. That load did not fail, and a modal error box would block
    // the quit until someone answers it.
    let closing = false
    win.on('close', () => {
      closing = true
      const { width, height } = win.getNormalBounds()
      try { writeFileSync(path.join(app.getPath('userData'), 'size.json'), JSON.stringify({ width, height })) }
      catch { /* A read-only profile should never prevent closing the app. */ }
    })
    win.once('closed', release)
    win.loadURL(url).catch(error => {
      if (closing || win.isDestroyed()) return
      dialog.showErrorBox('Could not open OpenDevv', error.message)
      win.destroy()
    })
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => openWindow() },
      { type: 'separator' }, { role: 'close' }, ...(!mac ? [{ role: 'quit' }] : []),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' },
      ...(!installed ? [{ role: 'toggleDevTools' }] : []),
    ] },
    { role: 'windowMenu' },
  ]))
  openWindow()
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow() })
  app.on('second-instance', () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    if (!win) return openWindow()
    if (win.isMinimized()) win.restore()
    win.focus()
  })
}

if (!primary) {
  console.error(alreadyRunning({ installed, profile: app.getPath('userData') }))
  app.quit()
} else app.whenReady().then(start).catch(error => {
  const recovery = installed ? 'Reinstall OpenDevv to restore the application files.' : 'Run pnpm build and try again.'
  dialog.showErrorBox('OpenDevv could not start', error.message + '\n' + recovery)
  app.exit(1)
})
app.on('window-all-closed', () => { if (!mac) app.quit() })
