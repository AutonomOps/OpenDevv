/**
 * A desktop host for verify-loop tests: files in memory, scripted background jobs, and an engine on it whose memory
 * records lessons. No process runs and no provider is called (the engine uses the built-in provider).
 */
import type { TestContext } from 'node:test'
import { Engine } from '../../packages/harness/src/Engine'
import { Workspace } from '../../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../../packages/workspaces/src/sources'

export const TSC = [
  "src/math.ts:1:14 - error TS2322: Type 'string' is not assignable to type 'number'.",
  '',
  "1 export const total: number = '1'",
  '               ~~~~~',
  '',
  'Found 1 error in src/math.ts:1',
].join('\n')

export type Job = { output: string; code: number | null; hang?: boolean }

/** A desktop host with files in memory and scripted background jobs: each job ends on its second read. */
export function host(files: Record<string, string>, results: Job[]) {
  const fs = new Map(Object.entries(files))
  const started: { command: string; requestId: string }[] = []
  const killed: string[] = []
  const jobs = new Map<string, Job & { reads: number; killed: boolean }>()
  const bridge = {
    isElectron: true,
    platform: 'darwin',
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '2'.repeat(64) },
    async scan() { return [...fs].map(([path, text]) => ({ path, size: text.length })) },
    async readFile(_root: string, path: string) {
      if (!fs.has(path)) throw new Error('ENOENT')
      return fs.get(path)
    },
    async writeFile(_root: string, path: string, text: string) { fs.set(path, text) },
    async deleteFile(_root: string, path: string) { fs.delete(path) },
    async cancel() { return true },
    async jobStart(_root: string, command: string, requestId: string) {
      const id = `job-${started.length + 1}`
      started.push({ command, requestId })
      jobs.set(id, { ...(results.shift() ?? { output: 'ok', code: 0 }), reads: 0, killed: false })
      return { id, command, running: true, killed: false, code: null, signal: null, bytes: 0, started: 1, ended: null }
    },
    async jobRead(id: string, offset = 0) {
      const job = jobs.get(id)!
      job.reads++
      const running = job.hang ? !job.killed : job.reads < 2
      const bytes = running ? 0 : job.output.length
      return {
        id, command: '', running, killed: job.killed, code: running || job.killed ? null : job.code, signal: null, bytes,
        started: 1, ended: running ? null : 2, offset, next: bytes, omitted: 0, output: running ? '' : job.output.slice(offset),
      }
    },
    async jobKill(id: string) {
      killed.push(id)
      jobs.get(id)!.killed = true
      return true
    },
  }
  return { bridge, fs, started, killed }
}

export const base = { provider: 'builtin', model: 'test', maxRounds: 1, threshold: 7, enh: { reask: false }, verifyCommand: 'npm test' }

/** An engine on the desktop host above, with a memory that records lessons. */
export async function nativeEngine(t: TestContext, { results = [] as Job[], settings = {}, answer = 'yes' as string | ((req: any) => string) } = {}) {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const { bridge, fs, started, killed } = host({}, results)
  const events: any[] = []
  const approvals: any[] = []
  const lessons: any[] = []
  const engine = new Engine({
    settings: { ...base, ...settings },
    ws: new Workspace({ kind: 'local', name: 'sample', source: {} }),
    emit: (e: any) => events.push(e),
    approve: async (req: any) => {
      approvals.push(req)
      return (typeof answer === 'function' ? answer(req) : answer) as any
    },
    memory: { add: (kind: string, text: string, source: string) => (lessons.push({ kind, text, source }), { kind, text }) },
  })
  engine.native = bridge as any
  Object.assign(globalThis, { window: { opendevvNative: bridge } })
  engine.ws = await openLocalFolder()
  engine.sleep = async () => {}
  const verifyEvents = () => events.filter(e => e.type === 'verify' && e.source === 'command')
  const node = (id: string) => events.filter(e => e.type === 'node' && e.id === id).at(-1)
  return { engine, events, approvals, lessons, fs, started, killed, verifyEvents, node }
}

/** A builder that writes the bug first and fixes it in every later pass. */
export function builder(engine: Engine) {
  const prompts: string[] = []
  engine.loop = async ({ prompt }: any) => {
    prompts.push(prompt)
    if (prompts.length === 1) {
      await engine.ws.write('src/math.ts', "export const total: number = '1'\n")
      return 'Added the total.'
    }
    await engine.ws.write('src/math.ts', 'export const total: number = 1\n')
    return 'Converted the string literal to a number.\nSTATUS: DONE'
  }
  return prompts
}
