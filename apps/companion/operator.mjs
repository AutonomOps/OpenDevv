import { createInterface } from 'node:readline/promises'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { browserCommand } from '../cli/lib/open-browser.mjs'

const run = promisify(execFile)
let queued = Promise.resolve()

// Native file dialogs and approval prompts share one queue. Concurrent calls
// must never read one another's responses from the controlling terminal.
function queue(task) {
  const next = queued.then(task, task)
  queued = next.catch(() => {})
  return next
}

async function question(label, signal) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Start the companion in an interactive terminal.')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const stop = new AbortController()
  rl.once('SIGINT', () => stop.abort())
  try {
    return await rl.question(label, { signal: AbortSignal.any([signal, stop.signal, AbortSignal.timeout(120_000)]) })
  } finally { rl.close() }
}

export function confirm(title, details, signal) {
  return queue(async () => {
    signal.throwIfAborted()
    // JSON escapes terminal controls. Also escape directional overrides that
    // can disguise the executable or command the operator is asked to approve.
    const shown = JSON.stringify(details, null, 2).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,
      char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
    const answer = await question('\nOpenDevv · ' + title + '\n' + shown + '\nType yes to approve > ', signal)
    return answer.trim() === 'yes'
  })
}

export function pickFolder(signal) {
  return queue(async () => {
    signal.throwIfAborted()
    if (process.platform === 'darwin') {
      try {
        const result = await run('/usr/bin/osascript', [
          '-e', 'POSIX path of (choose folder with prompt "Give OpenDevv read and write access to this project")',
        ], { signal, timeout: 120_000 })
        return result.stdout.replace(/\n$/, '')
      } catch (error) {
        if (error.stderr?.includes('(-128)')) return null
        throw error
      }
    }
    const dir = await question('Give OpenDevv read and write access to a project. Enter its full path or leave blank to cancel > ', signal)
    if (!dir) return null
    if (!path.isAbsolute(dir)) throw new Error('Enter an absolute project path.')
    return dir
  })
}

/** Opens an OAuth sign-in page in the default browser. The host passes only URLs bound to an approved callback.
 * The opener runs without a shell (see apps/cli/lib/open-browser.mjs), so the URL is never parsed as a command. */
export function openExternal(url, platform = process.platform) {
  let command, args
  try {
    ({ command, args } = browserCommand(new URL(url).href, platform))
  } catch {
    return Promise.resolve(false)
  }
  return new Promise(resolve => {
    let child
    try {
      child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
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
