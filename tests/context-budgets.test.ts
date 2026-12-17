import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { CONTEXT_LIMIT, prepareContext } from '../packages/harness/src/context/context'
import { combineInstructions, loadInstructions, nestedInstructionFiles } from '../packages/harness/src/context/instructions'
import {
  contextLimit, DEFAULT_PROFILE, instructionLimit, mentionBlock, mentionBudget, modelProfile, transcriptLimit,
} from '../packages/harness/src/context/profile'
import { CONTEXT_WINDOW } from '../packages/harness/src/models'
import { contextMeterView, windowLabel } from '../packages/renderer/src/app/views/contextMeter'
import { Workspace } from '../packages/workspaces/src/Workspace'

const small = { window: 8192, maxOut: 2048, local: true }

test('the model profile keeps today\u2019s defaults and reads hosted engines and connection settings', () => {
  assert.equal(CONTEXT_WINDOW, 200000)
  assert.equal(CONTEXT_LIMIT, 6000)
  assert.deepEqual(modelProfile(), DEFAULT_PROFILE)
  assert.deepEqual(modelProfile({ provider: 'anthropic', model: 'claude-sonnet-4-5' }), { window: 200000, maxOut: 12000, local: false })
  assert.deepEqual(modelProfile({ provider: 'ollama', model: 'qwen3.8:27b' }), { window: 64000, maxOut: 12000, local: true })
  assert.equal(modelProfile({ provider: 'vllm' }).window, 65536)
  // A window recorded by the connection test (or set by the user) wins over the engine guide.
  const tested = modelProfile({ provider: 'ollama', contextWindow: 4096, toolMode: 'json' })
  assert.deepEqual(tested, { window: 4096, maxOut: 1024, local: true, toolMode: 'json' })
  assert.equal(modelProfile({ provider: 'llamacpp', contextWindow: 'not a number' }).window, 65536)
  assert.equal(modelProfile({ provider: 'openai', contextWindow: 1048576, maxOutput: 32000 }).maxOut, 32000)
})

test('budgets stay at today\u2019s values on large windows and shrink on small ones', () => {
  for (const profile of [DEFAULT_PROFILE, modelProfile({ provider: 'ollama' })]) {
    assert.equal(contextLimit(profile), 6000)
    assert.equal(instructionLimit(profile), 6000)
    assert.equal(transcriptLimit(profile), 60000)
  }
  assert.deepEqual(mentionBudget(DEFAULT_PROFILE), { total: 120000, perFile: 20000 })
  assert.equal(contextLimit(small), Math.floor(8192 * 4 * 0.04))
  assert.equal(transcriptLimit(small), 16384)
  assert.deepEqual(mentionBudget(small), { total: 4915, perFile: 4915 })
  // Floors keep every section usable on a tiny window.
  const tiny = { window: 2048, maxOut: 1024, local: true }
  assert.equal(contextLimit(tiny), 1200)
  assert.equal(mentionBudget(tiny).total, 4000)

  // The prepared context honours a small limit and still names each section.
  const prepared = prepareContext({
    graph: 'g'.repeat(5000),
    memories: [{ id: 'm', kind: 'note', text: 'n'.repeat(3000) }],
    limit: contextLimit(small),
  })
  assert.ok(prepared.text.length <= contextLimit(small))
  assert.ok(prepared.sections.memory?.text.startsWith('## Project memory'))
})

test('mention blocks mark truncation and spent budgets', () => {
  assert.deepEqual(mentionBlock('a.ts', 'short', 100), { text: '\n\n<file path="a.ts">\nshort\n</file>', shown: 5 })
  const cut = mentionBlock('big.ts', 'x'.repeat(30000), 20000)
  assert.equal(cut.shown, 20000)
  assert.match(cut.text, /\[Truncated: showing 20,000 of 30,000 characters\. Read the rest of big\.ts with read_file\.\]/)
  assert.ok(cut.text.includes('x'.repeat(20000)) && !cut.text.includes('x'.repeat(20001)))
  const spent = mentionBlock('later.ts', null, 0)
  assert.equal(spent.shown, 0)
  assert.match(spent.text, /mention budget is used up\. Read later\.ts with read_file/)
  // A cut never leaves half of a surrogate pair behind.
  const emoji = mentionBlock('e.md', '🧭'.repeat(10), 5)
  assert.doesNotMatch(emoji.text, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u)
})

test('instruction files are read together, deduplicated and fitted with per-file sizes', () => {
  const shared = 'Run pnpm test before every commit and keep changes focused on one concern.'
  const found = [
    { path: 'AGENTS.md', text: `# Agents\n\n${shared}\n\nUse TypeScript strict mode everywhere in this repository.` },
    { path: 'CLAUDE.md', text: `@AGENTS.md\n\n${shared}\n\nPrefer small pull requests with a clear description.` },
    { path: '.cursorrules', text: `# Agents\n\n${shared}\n\nUse TypeScript strict mode everywhere in this repository.` },
    { path: '.github/copilot-instructions.md', text: 'Write tests next to the code they cover.' },
  ]
  const { text, files } = combineInstructions(found, 6000)
  assert.deepEqual(files.map(f => [f.path, f.note || 'full']), [
    ['AGENTS.md', 'full'], ['CLAUDE.md', 'full'], ['.cursorrules', 'duplicate'], ['.github/copilot-instructions.md', 'full'],
  ])
  assert.equal(text.split(shared).length - 1, 1, 'a repeated paragraph appears once')
  assert.ok(!text.includes('@AGENTS.md'), 'a pointer to a file already read adds nothing')
  assert.ok(text.includes('### CLAUDE.md\nPrefer small pull requests'))
  assert.deepEqual(files[0], { path: 'AGENTS.md', size: found[0].text.length, used: found[0].text.length })

  // Over budget, each file gets a fair share and a note that names it.
  const long = combineInstructions([
    { path: 'AGENTS.md', text: 'A'.repeat(5000) },
    { path: 'CLAUDE.md', text: 'B'.repeat(5000) },
  ], 6000)
  assert.deepEqual(long.files.map(f => [f.used, f.note]), [[3000, 'truncated'], [3000, 'truncated']])
  assert.match(long.text, /\[AGENTS\.md is cut here to fit the model's window: 3000 of 5000 characters shown\./)
})

test('nested instruction files are found for touched directories', () => {
  const ws = { has: (path: string) => ['src/AGENTS.md', 'src/app/CLAUDE.md', 'docs/AGENTS.md'].includes(path) }
  assert.deepEqual(nestedInstructionFiles(ws, ['src/app/page.tsx', './src/lib/x.ts', 'README.md']), ['src/AGENTS.md', 'src/app/CLAUDE.md'])
})

test('the engine reads every instruction file, budgets by profile and reports each file', async () => {
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  await ws.write('AGENTS.md', 'Use pnpm.')
  await ws.write('CLAUDE.md', 'Use pnpm.')
  await ws.write('.cursorrules', 'Prefer named exports.')
  const events: any[] = []
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, emit: (e: any) => events.push(e), approve: async () => 'no' })
  const text = await engine.instructions()
  assert.equal(text, '### AGENTS.md\nUse pnpm.\n\n### .cursorrules\nPrefer named exports.')
  assert.deepEqual(engine.instructionFiles.map(f => [f.path, f.used, f.note]), [
    ['AGENTS.md', 9, undefined], ['CLAUDE.md', 0, 'duplicate'], ['.cursorrules', 21, undefined],
  ])

  const loaded = await loadInstructions(ws, instructionLimit(small))
  assert.equal(loaded.files.length, 3)
  // A small local window gets a smaller instruction budget.
  const big = new Workspace({ kind: 'local', name: 'big', source: {} })
  await big.write('AGENTS.md', 'Z'.repeat(5000))
  const local = new Engine({ settings: { provider: 'ollama', model: 'm', contextWindow: 8192 }, ws: big, emit() {}, approve: async () => 'no' })
  await local.instructions()
  assert.deepEqual(local.instructionFiles, [{ path: 'AGENTS.md', size: 5000, used: instructionLimit(small), note: 'truncated' }])
  assert.equal(events.length, 0)
})

test('the modern context meter measures against the real window', () => {
  assert.deepEqual([200000, 64000, 65536, 8192, 1048576].map(windowLabel), ['200k', '64k', '64k', '8k', '1M'])
  const run = { context: { parts: { system: 1000, instructions: 500, tools: 1500, history: 1000, files: 0 }, actual: null } }
  const wide = contextMeterView(run, 200000)
  assert.equal(wide.pct, '2.0%')
  assert.equal(wide.label, '4.0k / 200k')
  const narrow = contextMeterView(run, 8192)
  assert.equal(narrow.pct, '48.8%')
  assert.equal(narrow.label, '4.0k / 8k')
  assert.deepEqual(narrow.legend.map(l => l.label), ['System prompt', 'Instructions', 'Tool schemas', 'Conversation', 'Files & tool results'])
  const over = contextMeterView({ context: { parts: { system: 9000 }, actual: null } }, 4096)
  assert.equal(over.pct, '100.0%')
  assert.doesNotMatch(over.ring, /\b(?:[1-9]\d{3}|[2-9]\d{2}|1[1-9]\d|10[1-9])\.\d\d%/)
  assert.equal(contextMeterView(null, 8192).has, false)
})
