import { spawn } from 'node:child_process'

/** The command that hands a URL to the default browser on each platform.
 * Each runs without a shell, so the URL is never parsed as a command. Explorer
 * still splits its command line at commas and reads backslash paths, so on
 * Windows a URL with a comma, backslash, quote, caret or space is refused. */
export function browserCommand(url, platform = process.platform) {
  if (platform === 'darwin') return { command: 'open', args: [url] }
  if (platform === 'win32') {
    if (/[,\\"^\s]/.test(url)) throw new Error('This address cannot be opened safely on Windows.')
    return { command: 'explorer.exe', args: [url] }
  }
  return { command: 'xdg-open', args: [url] }
}

/** Opens a local OpenDevv address without waiting for the browser to exit.
 * Resolves false when no opener could start, so the caller can print the
 * address instead. Only http://127.0.0.1 addresses are accepted. */
export function openBrowser(url, { platform = process.platform, run = spawn } = {}) {
  const target = new URL(url)
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') {
    return Promise.reject(new Error('Only local OpenDevv addresses can be opened.'))
  }
  const { command, args } = browserCommand(target.href, platform)
  return new Promise(resolve => {
    let child
    try {
      child = run(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    } catch {
      return resolve(false)
    }
    child.once('error', () => resolve(false))
    child.once('spawn', () => {
      child.unref()
      resolve(true)
    })
  })
}
