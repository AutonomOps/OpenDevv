/**
 * The tool belt as the model sees it: for each kind of run, every tool's name, description and input schema, in the
 * order the engine offers them, and its read-only flag (the approval gates and the parallel reads depend on it).
 * The snapshot in fixtures/tool-belt.json was taken before the tools moved onto the registry (harness/src/registry.ts),
 * so any difference is a change the model would notice. After a deliberate change, regenerate it with
 * UPDATE_SNAPSHOTS=1 node --import tsx --test tests/tool-belt.test.ts and review the diff.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { openLocalFolder } from '../packages/workspaces/src/sources'
import { dropGraph, ensureGraph, graphConfig, setGraphConfig } from '../packages/graph/src/indexer'
import { setKvBackend } from '../packages/workspaces/src/kv'

const SNAPSHOT = path.join(import.meta.dirname, 'fixtures', 'tool-belt.json')
const settings = { provider: 'builtin', model: 'test' }
const small = { provider: 'ollama', model: 'qwen3.8:27b', baseUrl: 'http://localhost:11434/v1', apiKey: '' }

/** What the model sees of each tool, plus the read-only flag exactly as set (absent stays absent). */
const shape = (tools: any[]) => tools.map((t) => ({
  name: t.name,
  ...(Object.hasOwn(t, 'readOnly') && { readOnly: t.readOnly }),
  description: t.description,
  input_schema: t.input_schema,
  run: typeof t.run,
}))

const engine = (ws: Workspace, options: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  new Engine({ settings: { ...settings, ...extra }, ws, emit() {}, approve: async () => 'yes', ...options })

async function workspace(files: Record<string, string> = { 'src/app.ts': 'export const answer = 42\n' }) {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  for (const [file, text] of Object.entries(files)) await ws.write(file, text)
  return ws
}

const preview = (sized: boolean) => ({
  logs: [], dialogs: [], seq: 0, reported: 0, viewport: null,
  ...(sized && { onViewport() {} }),
  load: async () => ({ ok: true, logs: [] }),
  evaluate: async () => '{}',
})

const servers = () => [
  {
    name: 'Docs', slug: 'docs', client: { call: async () => 'ok' },
    tools: [
      { name: 'lookup', description: 'Look up a page', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
      { name: 'publish', description: 'Publish a page', inputSchema: { type: 'object', properties: { id: { type: 'string' } } } },
    ],
  },
  {
    name: 'Tracker', slug: 'tracker', trustHints: false, client: { call: async () => 'ok' },
    names: new Map([['search', 'mcp__tracker__find']]), trusted: (name: string) => name === 'close',
    tools: [
      { name: 'search', annotations: { readOnlyHint: true } },
      { name: 'close', description: 'Close an issue' },
    ],
  },
]

/** A desktop project whose host runs commands, background jobs, git history and images. */
async function nativeEngine(t: any) {
  const original = (globalThis as any).window
  t.after(() => {
    if (original) (globalThis as any).window = original
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const e = engine(await workspace())
  e.native = {
    isElectron: false,
    async pickFolder() { return 'grant/project' },
    async projectId() { return 'native:' + '1'.repeat(64) },
    async scan() { return [] },
    async cancel() { return true },
    async exec() { return { code: 0, stdout: '', stderr: '' } },
    async jobStart() { return {} },
    async jobRead() { return {} },
    async jobKill() { return true },
    async jobList() { return [] },
    async gitLog() { return { commits: [], more: false } },
    async readImage() { return {} },
  } as any
  Object.assign(globalThis, { window: { opendevvNative: e.native } })
  e.ws = await openLocalFolder()
  return e
}

async function belts(t: any) {
  const out: Record<string, unknown> = {}
  const plain = engine(await workspace())
  out['browser · write'] = shape(plain.tools('write'))
  out['browser · read'] = shape(plain.tools('read'))
  out['browser · qa'] = shape(plain.tools('write', { qa: true }))
  out['browser · owned files'] = shape(plain.tools('write', { owns: ['src'] }))
  out['ask_user on'] = shape(engine(await workspace(), {}, { askUser: true }).tools('write'))

  const page = { 'index.html': '<h1>Hi</h1>' }
  out['preview · sized · write'] = shape(engine(await workspace(page), { preview: preview(true) }).tools('write'))
  out['preview · classic · qa'] = shape(engine(await workspace(page), { preview: preview(false) }).tools('read', { qa: true }))

  const native = await nativeEngine(t)
  out['desktop · write'] = shape(native.tools('write'))
  out['desktop · read'] = shape(native.tools('read'))

  const mcp = engine(await workspace(), { mcp: servers() })
  out['mcp · write'] = shape(mcp.tools('write'))
  out['mcp · read'] = shape(mcp.tools('read'))

  const tiny = engine(await workspace(), {}, small)
  out['small model · explore'] = shape(tiny.tools('read'))
  out['small model · edit'] = shape(tiny.tools('write'))
  out['small model · verify'] = shape(tiny.tools('write', { qa: true }))
  out['small model · write, explore phase'] = shape(tiny.tools('write', { phase: 'explore' }))

  const ws = await workspace({ 'profile.ts': 'export function loadProfile() { return 1 }\n' })
  const previous = { ...graphConfig }
  setGraphConfig({ enabled: true, tools: true })
  setKvBackend({ async get() {}, async set() {} })
  try {
    await ensureGraph(ws)
    const graphed = engine(ws)
    out['graph · write'] = shape(graphed.tools('write'))
    out['graph · read'] = shape(graphed.tools('read'))
  } finally {
    dropGraph(ws.id)
    setGraphConfig(previous)
    setKvBackend(null)
  }
  return out
}

/**
 * The belts as one line per belt (tool keys in order) and one line per distinct tool shape. A tool whose shape differs
 * between belts (a compact description for small models, say) gets a key with a suffix: read_file~2.
 */
function snapshot(all: Record<string, any[]>) {
  const tools = new Map<string, string>()
  const keys = new Map<string, string>()
  const belts: Record<string, string[]> = {}
  for (const [belt, list] of Object.entries(all)) {
    belts[belt] = list.map((tool) => {
      const json = JSON.stringify(tool)
      let key = keys.get(json)
      if (!key) {
        let n = 1
        while (tools.has(n === 1 ? tool.name : `${tool.name}~${n}`)) n++
        key = n === 1 ? tool.name : `${tool.name}~${n}`
        keys.set(json, key)
        tools.set(key, json)
      }
      return key
    })
  }
  const lines = (entries: [string, string][]) => entries.map(([k, v]) => `    ${JSON.stringify(k)}: ${v}`).join(',\n')
  return `{\n  "belts": {\n${lines(Object.entries(belts).map(([k, v]) => [k, JSON.stringify(v)]))}\n  },\n  "tools": {\n${lines([...tools])}\n  }\n}\n`
}

test('the tool belt offers the same tools, descriptions, schemas and read-only flags in every kind of run', async (t) => {
  const actual = snapshot(JSON.parse(JSON.stringify(await belts(t))))
  if (process.env.UPDATE_SNAPSHOTS) fs.writeFileSync(SNAPSHOT, actual)
  const expected = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'))
  const got = JSON.parse(actual)
  assert.deepEqual(Object.keys(got.belts), Object.keys(expected.belts))
  for (const belt of Object.keys(expected.belts)) assert.deepEqual(got.belts[belt], expected.belts[belt], belt)
  for (const key of Object.keys(expected.tools)) assert.deepEqual(got.tools[key], expected.tools[key], key)
  assert.deepEqual(Object.keys(got.tools), Object.keys(expected.tools))
})
