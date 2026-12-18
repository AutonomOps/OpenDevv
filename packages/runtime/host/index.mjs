import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { workspaceFiles } from './files.mjs'
import { gateway } from './gateway.mjs'
import { gitLog } from './git.mjs'
import { grepFiles } from './search.mjs'
import { mcpProcesses } from './mcp.mjs'
import { oauthCallbacks } from './oauth.mjs'
import { detect, execute, runRuntime, shellJobs } from './processes.mjs'
import { scratchFiles } from './scratch.mjs'
import { createStore } from './store.mjs'

/** One host per desktop window or authenticated browser session. Inputs to
 * pickFolder and confirm are supplied by trusted host code, never an RPC.
 * `limits` (also trusted) can shorten the command timeout, the background
 * job caps and the output size saved to a scratch file: { timeout, jobs,
 * kept, head, tail, chunk, spill }. A companion passes its own
 * `companionPort` so the network relay never targets it. `openExternal`
 * (trusted) opens an OAuth sign-in page in the system browser; `limits.oauth`
 * shortens the sign-in callback's five-minute timeout. */
export function createHost({ pickFolder, confirm, vault, transport, streaming = false, home = path.join(os.homedir(), '.opendevv'), limits = {}, companionPort, openExternal }) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const files = workspaceFiles(pickFolder, signal)
  const jobs = new Map()

  async function approve(title, details, cancelSignal) {
    cancelSignal.throwIfAborted()
    const answer = await confirm(title, details, cancelSignal)
    cancelSignal.throwIfAborted()
    if (answer !== true) throw new Error('The operator declined this request.')
  }

  const request = gateway(approve, transport, companionPort)
  const scratch = scratchFiles(signal)
  const shell = shellJobs(files, approve, signal, limits, scratch)
  function reserve(requestId) {
    if (typeof requestId !== 'string' || !requestId || requestId.length > 128 || jobs.has(requestId)) {
      throw new Error('Invalid or duplicate request ID.')
    }
    if (jobs.size >= 32) throw new Error('Too many operations in progress.')
    const controller = new AbortController()
    const entry = {
      controller,
      signal: AbortSignal.any([controller.signal, signal, AbortSignal.timeout(1_200_000)]),
      release() {
        if (jobs.get(requestId) !== entry) return
        jobs.delete(requestId)
        entry.signal.removeEventListener('abort', entry.release)
        // A buffered write can hold pipeThrough's abort until the next pull.
        // Release backpressure even when the renderer stops reading entirely.
        if (entry.signal.aborted) void entry.reader?.cancel().catch(() => {})
      },
    }
    jobs.set(requestId, entry)
    return entry
  }

  async function job(requestId = randomUUID(), run) {
    const entry = reserve(requestId)
    try {
      return await run(entry.signal)
    } finally { entry.release() }
  }

  // A desktop request owns one job slot until EOF, cancellation or window
  // teardown. Pulling one chunk per invocation keeps IPC backpressure bounded.
  async function openStream(url, options) {
    const entry = reserve(options?.requestId)
    try {
      const { head, reader } = await request(url, options, entry.signal, true)
      entry.reader = reader
      entry.signal.throwIfAborted()
      if (reader) {
        entry.signal.addEventListener('abort', entry.release, { once: true })
      } else entry.release()
      return { ...head, hasBody: !!reader }
    } catch (error) {
      entry.release()
      throw error
    }
  }

  async function readStream(id) {
    const entry = jobs.get(id)
    if (!entry?.reader || entry.reading) throw new Error('Unknown or busy network stream.')
    entry.reading = true
    try {
      const { value, done } = await entry.reader.read()
      entry.signal.throwIfAborted()
      // Never expose the rest of a pooled backing buffer over IPC.
      if (!done) return Uint8Array.from(value)
      entry.release()
      return null
    } catch (error) {
      entry.release()
      throw error
    } finally { entry.reading = false }
  }

  const store = createStore(home, vault, signal)
  // Local MCP servers read their secrets from the same vault, by name, inside the host.
  const mcp = mcpProcesses({ approve, secret: store.getSecret, files, signal })
  // OAuth sign-in for remote MCP servers: an approved one-shot callback on 127.0.0.1 and the system browser.
  const oauth = oauthCallbacks({ approve, openExternal, signal, timeout: limits.oauth })
  const methods = {
    ...store,
    pickFolder: files.pickFolder,
    projectId: files.projectId,
    scan: files.scan,
    readFile: files.readFile,
    readImage: files.readImage,
    writeFile: files.writeFile,
    deleteFile: files.deleteFile,
    detect,
    exec: (root, command, id) => job(id, s => execute(files, approve, root, command, s, { request: id, timeout: limits.timeout, scratch, spill: limits.spill })),
    // Starting a job holds an operation slot only until it is running, so the
    // request ID can cancel the approval. The job itself lives until it exits,
    // is stopped, or the host closes.
    jobStart: (root, command, id) => job(id, s => shell.start(root, command, id, s)),
    jobRead: shell.read,
    jobKill: shell.kill,
    jobList: shell.list,
    gitLog: (root, options) => job(undefined, s => gitLog(files, root, options, s)),
    grepFiles: (root, options) => job(undefined, s => grepFiles(files, root, options, s)),
    run: (kind, options) => job(options?.requestId, s => runRuntime(files, approve, kind, options, s)),
    fetch: (url, options = {}) => job(options.requestId, s => request(url, options, s)),
    ...(streaming && { openStream, readStream }),
    cancel(id) {
      const entry = jobs.get(id)
      entry?.controller.abort()
      return !!entry
    },
    ...mcp,
    ...oauth,
  }
  return {
    async invoke(method, args) {
      signal.throwIfAborted()
      // A call no host operation can take is the caller's mistake, apart from an operation that ran and failed (a file
      // that does not exist yet, a declined approval): `request` marks it, and a companion answers it with HTTP 400.
      if (typeof method !== 'string' || !Object.hasOwn(methods, method) || !Array.isArray(args) || args.length > 3) {
        const name = typeof method === 'string' ? method.replace(/[^\w-]/g, '').slice(0, 40) : ''
        throw Object.assign(new Error(`Unsupported native operation${name ? ' ' + name : ''}: ${
          Array.isArray(args) && args.length > 3 ? 'at most 3 arguments' : 'no such operation, or its arguments are not a list'}.`), { request: true })
      }
      try {
        const result = await methods[method](...args)
        signal.throwIfAborted()
        return result
      } catch (error) {
        // Node system errors contain absolute host paths and, for some network
        // operations, URL details. Do not relay those to the renderer.
        if (error.path || error.syscall) throw new Error('Local operation failed (' + error.code + ').')
        throw error
      }
    },
    close: () => lifetime.abort(),
  }
}
