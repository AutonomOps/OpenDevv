import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import {
  COMPACT_AT, compactHistory, fitHistory, historyTokens, KEEP_MESSAGES, recentHistory, splitHistory, SUMMARY_PREFIX,
  summaryPair, transcript,
} from '../packages/harness/src/context/compaction'
import { Workspace } from '../packages/workspaces/src/Workspace'

// Turn n: a user request and the reply, each `size` characters (size / 4 tokens).
const turn = (n: number, size = 400) => [
  { role: 'user', content: `request ${n} `.padEnd(size, 'u') },
  { role: 'assistant', content: `reply ${n} `.padEnd(size, 'a') },
]
const turns = (count: number, size?: number) => Array.from({ length: count }, (_, i) => turn(i + 1, size)).flat()

test('/compact keeps the newest text when the session is longer than the summariser reads', async () => {
  const history = turns(40, 2000)
  const text = transcript(history, 10000)
  assert.equal(text.length, 10000)
  assert.ok(text.startsWith('[Earlier turns omitted]\n\n'))
  assert.ok(text.includes('reply 40 '), 'the newest reply is kept')
  assert.ok(!text.includes('request 1 '), 'the oldest request is dropped')
  assert.equal(transcript(turn(1, 10), 1000), 'USER: request 1 \n\nASSISTANT: reply 1 aa')

  // Through the engine: the summariser receives the newest 60,000 characters at the default window.
  const ws = new Workspace({ kind: 'local', name: 'sample', source: {} })
  const engine = new Engine({ settings: { provider: 'builtin', model: 'test' }, ws, emit() {}, approve: async () => 'no' })
  const sent: string[] = []
  engine.client.complete = async ({ messages }: any) => {
    sent.push(messages[0].content)
    return { text: 'Summary text', usage: { in: 1, out: 1 } }
  }
  assert.equal(await engine.compact(history), 'Summary text')
  assert.equal(sent[0].length, 60000)
  assert.ok(sent[0].endsWith(history.at(-1)!.content as string))
  assert.ok(!sent[0].includes('request 1 '))
})

test('splitting keeps the newest turns, starting at a request', () => {
  const history = turns(10)
  const { older, newer } = splitHistory(history, 300)
  assert.equal(newer.length, 2, 'only the last turn fits 300 tokens')
  assert.equal(newer[0].content, history.at(-2)!.content)
  assert.deepEqual([...older, ...newer], history, 'order is preserved')
  // KEEP_MESSAGES caps the kept part even with room to spare.
  assert.equal(splitHistory(history, 1e9).newer.length, KEEP_MESSAGES)
  // The last turn stays even when it alone is over the budget.
  assert.equal(splitHistory(turns(3, 4000), 10).newer.length, 2)
  // A reply is never kept without its request.
  const odd = [{ role: 'assistant', content: 'x' }, ...turns(1)]
  assert.equal(splitHistory(odd, 1e9).newer[0].role, 'user')
})

test('automatic compaction waits for 70% of the window, then summarises the oldest turns', async () => {
  const profile = { window: 8192, maxOut: 2048, local: true }
  const below = turns(5, 2000) // 5000 tokens, under 0.7 x 8192
  assert.ok(historyTokens(below) <= profile.window * COMPACT_AT)
  const summarise = async () => assert.fail('no summary below the threshold')
  assert.equal(await compactHistory(below, profile, summarise), null)

  // The system prompt and tools count toward the threshold.
  const seen: unknown[][] = []
  const done = await compactHistory(below, profile, async older => {
    seen.push(older)
    return 'Goal: a counter. Files: app.js.'
  }, 1000)
  assert.ok(done)
  assert.deepEqual(seen[0], below.slice(0, 8), 'the oldest turns go to the summariser, in order')
  assert.deepEqual(done.history, [...summaryPair('Goal: a counter. Files: app.js.'), ...below.slice(8)])
  assert.equal(done.summarised, 8)
  assert.ok(done.after < done.before)
  assert.ok((done.history[0].content as string).startsWith(SUMMARY_PREFIX))

  // An empty summary or nothing older than the kept turns leaves history alone.
  assert.equal(await compactHistory(below, profile, async () => '  ', 1000), null)
  assert.equal(await compactHistory(turn(1, 40000), profile, summarise), null)
  // A lone earlier summary is not summarised again.
  const compacted = [...summaryPair('x'.repeat(30000)), ...turn(2, 100)]
  assert.equal(await compactHistory(compacted, profile, summarise), null)
})

test('a run keeps the summary in front of its recent messages', () => {
  const plain = turns(6)
  assert.deepEqual(recentHistory(plain), plain.slice(-8))
  const compacted = [...summaryPair('Earlier work'), ...turns(6)]
  const recent = recentHistory(compacted)
  assert.equal(recent.length, 8)
  assert.deepEqual(recent.slice(0, 2), compacted.slice(0, 2))
  assert.deepEqual(recent.slice(2), compacted.slice(-6))
  assert.deepEqual(recentHistory(compacted, 2), compacted.slice(0, 2))
})

test('a small window drops the oldest history before a run', () => {
  const history = turns(4, 4000) // 8 messages of 1000 tokens
  assert.equal(fitHistory(history, 70000), history, 'unchanged when it fits')
  const fitted = fitHistory(history, 2867)
  assert.deepEqual(fitted, history.slice(-2))
  assert.deepEqual(fitHistory(history, 4000), history.slice(-4))
  assert.equal(fitHistory(history, 0).length, 2, 'the last turn always stays')
})

test('a run keeps the compaction summary at the start of the history it sends', async () => {
  const { runsMethods } = await import('../packages/renderer/src/store/runs')
  const summary = [{ role: 'user', content: 'Summary of the session so far:\nold work' }, { role: 'assistant', content: 'Noted.' }]
  const turns = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'turn ' + i }))
  const plain = runsMethods.historyFor.call({} as any, { history: turns })
  assert.deepEqual(plain, turns.slice(-8))
  const kept = runsMethods.historyFor.call({} as any, { history: [...summary, ...turns] })
  assert.equal(kept.length, 8)
  assert.deepEqual(kept.slice(0, 2), summary)
})
