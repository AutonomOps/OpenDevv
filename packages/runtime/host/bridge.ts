/** Every native capability must have an explicit argument and reply type here. */
export type Runtime = 'claude-code' | 'codex'
export type Store = 'context' | 'memory' | 'sessions'
export type RuntimeResult = { ok: true; text: string } | { ok: false; error: string }
export type CommandResult = { code: number; stdout: string; stderr: string }
export type NetworkOptions = {
  method?: string
  headers?: Record<string, string>
  body?: string
  requestId?: string
}
export type NetworkReply = { status: number; headers: Record<string, string>; body: string }

export interface Operations {
  pickFolder(): string | null
  projectId(root: string): string
  scan(root: string): { path: string; size: number }[]
  readFile(root: string, path: string): string
  writeFile(root: string, path: string, text: string): true
  deleteFile(root: string, path: string): true
  exec(root: string, command: string, requestId?: string): CommandResult
  fetch(url: string, options?: NetworkOptions): NetworkReply
  openStream(url: string, options: NetworkOptions & { requestId: string }): Omit<NetworkReply, 'body'> & { hasBody: boolean }
  readStream(requestId: string): Uint8Array | null
  cancel(requestId: string): boolean
  load(project: string, store: Store): unknown
  save(project: string, store: Store, data: unknown): true
  setSecret(key: string, value: string): true
  getSecret(key: string): string
  detect(): Record<Runtime, boolean>
  run(kind: Runtime, options: { prompt: string; root: string; requestId?: string }): RuntimeResult
}

export type Invoke = <K extends keyof Operations>(
  method: K, ...args: Parameters<Operations[K]>
) => Promise<ReturnType<Operations[K]>>

/** Only Electron supports pulling response bytes. The transport and underlying
 * IPC primitives never cross the isolation boundary. */
export function createBridge(invoke: Invoke, platform: string, isElectron: boolean) {
  function bind<K extends keyof Operations>(name: K) {
    return (...args: Parameters<Operations[K]>) => invoke(name, ...args)
  }
  return Object.freeze({
    isElectron, platform,
    pickFolder: bind('pickFolder'),
    projectId: bind('projectId'),
    scan: bind('scan'),
    readFile: bind('readFile'),
    writeFile: bind('writeFile'),
    deleteFile: bind('deleteFile'),
    exec: bind('exec'),
    fetch: bind('fetch'),
    ...(isElectron && { openStream: bind('openStream'), readStream: bind('readStream') }),
    cancel: bind('cancel'),
    opendevv: Object.freeze({
      load: bind('load'),
      save: bind('save'),
      secret: Object.freeze({ set: bind('setSecret'), get: bind('getSecret') }),
    }),
    runtime: Object.freeze({ detect: bind('detect'), run: bind('run') }),
  })
}

export type NativeBridge = ReturnType<typeof createBridge>
