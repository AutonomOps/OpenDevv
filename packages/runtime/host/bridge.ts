/** Every native capability must have an explicit argument and reply type here. */
export type Runtime = 'claude-code' | 'codex'
export type Store = 'context' | 'memory' | 'sessions'
export type RuntimeResult = { ok: true; text: string } | { ok: false; error: string }
/** A command that ran out of time reports code 124 with `timedOut` and the output it printed. Output past 30 KiB is
 * also saved whole to a scratch file outside the project, named in `spill` through a variable that later commands get
 * ($OPENDEVV_SCRATCH/run-1.txt; %OPENDEVV_SCRATCH%\run-1.txt on Windows), never by its host path. */
export type CommandResult = { code: number; stdout: string; stderr: string; timedOut?: true; spill?: string }
/** A background shell job. Byte counts cover stdout and stderr together, in arrival order. */
export type JobInfo = {
  id: string
  command: string
  running: boolean
  killed: boolean
  code: number | null
  signal: string | null
  bytes: number
  started: number
  ended: number | null
  /** The scratch file that holds the whole output, once it passes 30 KiB, named as in CommandResult. */
  spill?: string
}
/** Output from a byte offset up to `next`. Bytes the host no longer keeps, or that
 * did not fit in one read, are counted in `omitted` and marked in `output`. */
export type JobOutput = JobInfo & { offset: number; next: number; omitted: number; output: string }
/** An image file's bytes in base64, typed by its leading bytes. Files over 3.5 MiB are refused. */
export type ImageFile = { mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; data: string; bytes: number }
export type GitLogOptions = { count?: number; skip?: number; path?: string }
/** A ripgrep shortlist (host/search.mjs): `under` is a folder of the project, `skip` folder names to leave out. */
export type GrepFilesOptions = { pattern: string; under?: string; ignoreCase?: boolean; skip?: string[] }
/** Newest commits first, at most 100 per page. `more` says whether older ones remain. */
export type GitLog = { commits: { hash: string; date: string; author: string; subject: string }[]; more: boolean }
export type NetworkOptions = {
  method?: string
  headers?: Record<string, string>
  body?: string
  requestId?: string
}
export type NetworkReply = { status: number; headers: Record<string, string>; body: string }
/** A local MCP server to start. Secrets are environment variable names; the host reads their values from its vault. */
export type McpLaunch = {
  server: string
  command: string
  args?: string[]
  env?: Record<string, string>
  secrets?: string[]
  root?: string
}
export type McpExit = { code: number | null; signal: string | null; error?: string; stderr: string }
export type McpRead = { lines: string[]; exit: McpExit | null }
/** An approved one-shot OAuth callback listener on 127.0.0.1 (runtime/host/oauth.mjs). */
export type OAuthListener = { id: string; redirectUri: string }

export interface Operations {
  pickFolder(): string | null
  projectId(root: string): string
  scan(root: string): { path: string; size: number }[]
  readFile(root: string, path: string): string
  readImage(root: string, path: string): ImageFile
  writeFile(root: string, path: string, text: string): true
  deleteFile(root: string, path: string): true
  exec(root: string, command: string, requestId?: string): CommandResult
  jobStart(root: string, command: string, requestId?: string): JobInfo
  /** `limit` reads one stretch of up to that many bytes in order; without it a read shows the start and newest end. */
  jobRead(id: string, offset?: number, limit?: number): JobOutput
  jobKill(id: string): boolean
  jobList(): JobInfo[]
  gitLog(root: string, options?: GitLogOptions): GitLog
  /** Files that may match `pattern`, found with ripgrep; null when rg is missing or cannot read the pattern. */
  grepFiles(root: string, options: GrepFilesOptions): string[] | null
  fetch(url: string, options?: NetworkOptions): NetworkReply
  openStream(url: string, options: NetworkOptions & { requestId: string }): Omit<NetworkReply, 'body'> & { hasBody: boolean }
  readStream(requestId: string): Uint8Array | null
  cancel(requestId: string): boolean
  load(project: string, store: Store): unknown
  save(project: string, store: Store, data: unknown): true
  setSecret(key: string, value: string): true
  getSecret(key: string): string
  /** Waits for the key's vault lease, shared by every window of the host; returns it for unlockSecret. */
  lockSecret(key: string): string
  unlockSecret(key: string, lease: string): boolean
  detect(): Record<Runtime, boolean>
  run(kind: Runtime, options: { prompt: string; root: string; requestId?: string }): RuntimeResult
  mcpStart(spec: McpLaunch): { id: string; executable: string }
  mcpSend(id: string, message: string): true
  mcpRead(id: string, waitMs?: number): McpRead
  mcpStop(id: string): boolean
  /** Asks the operator, then listens for one sign-in callback on 127.0.0.1 for at most five minutes. */
  /** Asks the operator, naming the server and its address, before a callback port opens. */
  oauthListen(label: string, address?: string): OAuthListener
  /** Opens the authorization URL in the system browser; its redirect_uri must be the listener's. */
  oauthOpen(id: string, url: string): true
  /** The callback URL, once the browser returns with the expected state. */
  oauthWait(id: string): string
  oauthClose(id: string): boolean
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
    readImage: bind('readImage'),
    writeFile: bind('writeFile'),
    deleteFile: bind('deleteFile'),
    exec: bind('exec'),
    jobStart: bind('jobStart'),
    jobRead: bind('jobRead'),
    jobKill: bind('jobKill'),
    jobList: bind('jobList'),
    gitLog: bind('gitLog'),
    grepFiles: bind('grepFiles'),
    fetch: bind('fetch'),
    ...(isElectron && { openStream: bind('openStream'), readStream: bind('readStream') }),
    cancel: bind('cancel'),
    opendevv: Object.freeze({
      load: bind('load'),
      save: bind('save'),
      secret: Object.freeze({
        set: bind('setSecret'), get: bind('getSecret'), lock: bind('lockSecret'), unlock: bind('unlockSecret'),
      }),
    }),
    runtime: Object.freeze({ detect: bind('detect'), run: bind('run') }),
    mcp: Object.freeze({ start: bind('mcpStart'), send: bind('mcpSend'), read: bind('mcpRead'), stop: bind('mcpStop') }),
    oauth: Object.freeze({ listen: bind('oauthListen'), open: bind('oauthOpen'), wait: bind('oauthWait'), close: bind('oauthClose') }),
  })
}

export type NativeBridge = ReturnType<typeof createBridge>
