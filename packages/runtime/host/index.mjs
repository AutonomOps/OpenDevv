import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { workspaceFiles } from './files.mjs'
import { gateway } from './gateway.mjs'
import { detect, execute, runRuntime } from './processes.mjs'
import { createStore } from './store.mjs'

/** One host per desktop window or authenticated browser session. Inputs to
 * pickFolder and confirm are supplied by trusted host code, never an RPC. */
export function createHost({ pickFolder, confirm, vault, transport, home = path.join(os.homedir(), '.opendevv') }) {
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

  const request = gateway(approve, transport)
  async function job(requestId = randomUUID(), run) {
    if (typeof requestId !== 'string' || !requestId || requestId.length > 128 || jobs.has(requestId)) {
      throw new Error('Invalid or duplicate request ID.')
    }
    if (jobs.size >= 32) throw new Error('Too many operations in progress.')
    const controller = new AbortController()
    jobs.set(requestId, controller)
    try {
      return await run(AbortSignal.any([controller.signal, signal, AbortSignal.timeout(1_200_000)]))
    } finally { jobs.delete(requestId) }
  }

  const methods = {
    ...createStore(home, vault, signal),
    pickFolder: files.pickFolder,
    projectId: files.projectId,
    scan: files.scan,
    readFile: files.readFile,
    writeFile: files.writeFile,
    deleteFile: files.deleteFile,
    detect,
    exec: (root, command, id) => job(id, s => execute(files, approve, root, command, s)),
    run: (kind, options) => job(options?.requestId, s => runRuntime(files, approve, kind, options, s)),
    fetch: (url, options = {}) => job(options.requestId, s => request(url, options, s)),
    cancel(id) {
      const controller = jobs.get(id)
      if (controller) controller.abort()
      return !!controller
    },
  }
  return {
    async invoke(method, args) {
      signal.throwIfAborted()
      if (typeof method !== 'string' || !Object.hasOwn(methods, method) || !Array.isArray(args) || args.length > 3) {
        throw new Error('Unsupported native operation.')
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
