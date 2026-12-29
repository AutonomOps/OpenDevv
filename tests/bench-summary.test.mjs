import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { lineNumbers, smallModel } from '../packages/harness/src/context/profile.ts'
import { ENHANCEMENTS } from '../packages/harness/src/enhance.ts'
import { DEFAULT_VERIFY_ROUNDS, verifyEnabled, verifyRounds } from '../packages/harness/src/verify/detect.ts'
import { ENHANCEMENT_IDS, FEATURES, LADDER, planAblations, probeFeatures, settingsFor, strategyFor, VERIFY_ROUNDS } from '../tools/bench/lib/ablations.mjs'
import { parseSeeds } from '../tools/bench/lib/commands.mjs'
import { apiRoot, installedModels, missingModels, seededTransport } from '../tools/bench/lib/ollama.mjs'
import { aggregate, renderSummary } from '../tools/bench/lib/summary.mjs'

const manifest = {
  id: 'run-1',
  models: ['small'],
  seeds: [1, 2],
  machine: { node: 'v22', platform: 'test' },
  server: { endpoint: 'http://127.0.0.1:11434/v1', version: null },
  ablations: [
    { id: 'tools', label: 'Tools only', skip: null },
    { id: '+enhance', label: '+ prompt enhancement', skip: null },
    { id: '+verify', label: '+ verify stage', skip: 'the engine has no verify stage yet' },
  ],
  tasks: [
    { id: 'fix-js-a', category: 'bugfix', language: 'js', hash: 'h' },
    { id: 'feat-ts-b', category: 'feature', language: 'ts', hash: 'h' },
  ],
}
const cell = (ablation, seed, task, patch = {}) => ({
  model: 'small', ablation, seed, task, taskHash: 'h', commit: 'abcdef1234567890',
  category: task.startsWith('fix') ? 'bugfix' : 'feature', status: 'completed', pass: true,
  tokens: { total: 1000 }, wallMs: 60_000, toolCalls: { total: 4, failed: 1, rejected: 0 }, ...patch,
})
const cells = [
  cell('tools', 1, 'fix-js-a'),
  cell('tools', 1, 'feat-ts-b', { pass: false }),
  cell('tools', 2, 'fix-js-a'),
  cell('tools', 2, 'feat-ts-b', { pass: false, status: 'timeout', hidden: { pass: true } }),
  cell('+enhance', 1, 'fix-js-a'),
  cell('+enhance', 1, 'feat-ts-b'),
  cell('+enhance', 2, 'fix-js-a'),
  cell('+enhance', 2, 'feat-ts-b', { pass: false, status: 'setup-error', error: 'could not copy the repo' }),
  cell('tools', 3, 'fix-js-a', { taskHash: 'older' }),
]

test('pass rates are averaged over seeds; step failures and stale cells are left out', () => {
  const data = aggregate(manifest, cells)
  assert.equal(data.stale, 1)
  const [tools, enhance] = data.groups
  assert.equal(tools.measured, 4)
  assert.equal(tools.passRate.mean, 0.5)
  assert.deepEqual([tools.passRate.min, tools.passRate.max, tools.passRate.sd], [0.5, 0.5, 0])
  assert.equal(tools.timeouts, 1)
  assert.equal(tools.passedAfterStop, 1)
  assert.deepEqual(tools.byCategory, { bugfix: 1, feature: 0 })
  assert.equal(enhance.measured, 3)
  assert.equal(enhance.stepErrors, 1)
  assert.equal(enhance.passRate.mean, 1)
  assert.equal(enhance.deltaVsFirst, 0.5)
  assert.equal(tools.toolCalls.failedShare, 0.25)
  assert.deepEqual(data.skipped, [{ ablation: '+verify', reason: 'the engine has no verify stage yet' }])
  assert.equal(data.stepFailures.length, 1)
  assert.deepEqual(data.tasks.find((t) => t.id === 'fix-js-a').results.small.tools, { passes: 2, runs: 2 })
})

test('the Markdown summary shows the tables, the skipped rungs and the step failures', () => {
  const text = renderSummary(manifest, aggregate(manifest, cells))
  assert.match(text, /^# Benchmark run run-1/)
  assert.match(text, /\| small \| Tools only \| 50\.0% \| 50\.0% to 50\.0% \(2\) \|/)
  assert.match(text, /\| small \| \+ prompt enhancement \| 100\.0% \|.*\| \+50\.0 pp \|/)
  assert.match(text, /\| fix-js-a \| bugfix \| js \| 2\/2 \| 2\/2 \|/)
  assert.match(text, /`\+verify`: the engine has no verify stage yet\./)
  assert.match(text, /setup-error \(could not copy the repo\)/)
  assert.doesNotMatch(text, /NaN|undefined/)
  assert.match(renderSummary(manifest, aggregate(manifest, [])), /No cells have been measured yet/)
})

test('the ladder adds one feature per rung and skips features the engine lacks', () => {
  const support = { verify: { supported: false, reason: 'no verify stage yet' }, profile: { supported: true, reason: null }, lite: { supported: true, reason: null } }
  const plan = planAblations(support)
  assert.deepEqual(plan.map((r) => r.id), ['tools', '+enhance', '+graph', '+skills', '+method', '+verify', '+profile', '+lite'])
  assert.deepEqual(plan.map((r) => r.id), LADDER.map((r) => r.id))
  assert.deepEqual(plan[0].features, { enhance: false, graph: false, skills: false, method: false, verify: false, profile: false, lite: false })
  assert.deepEqual(plan[3].features, { enhance: true, graph: true, skills: true, method: false, verify: false, profile: false, lite: false })
  assert.equal(plan[5].skip, 'no verify stage yet')
  assert.equal(plan[6].skip, null)
  assert.deepEqual(plan[6].features, { enhance: true, graph: true, skills: true, method: true, verify: false, profile: true, lite: false })
  assert.deepEqual(plan[7].features, { enhance: true, graph: true, skills: true, method: true, verify: false, profile: true, lite: true })
  assert.deepEqual(plan.map((r) => strategyFor(r.features, support)), ['solo', 'solo', 'solo', 'solo', 'solo', 'solo', 'solo', 'lite'])
  assert.equal(strategyFor(plan[7].features, { ...support, lite: { supported: false } }), 'solo')
  const subset = planAblations(support, ['tools', '+skills'])
  assert.deepEqual(subset.map((r) => r.id), ['tools', '+skills'])
  assert.equal(subset[1].features.graph, true)
  assert.throws(() => planAblations(support, ['+everything']), /Unknown ablations: \+everything/)
})

test('settings switch every harness enhancement off and pass every feature setting, off unless supported', () => {
  assert.deepEqual([...ENHANCEMENT_IDS].sort(), ENHANCEMENTS.map((e) => e.id).sort())
  const missing = { verify: { supported: false }, profile: { supported: false } }
  const plain = settingsFor({ provider: 'ollama', model: 'm' }, { verify: true, profile: true }, missing)
  assert.ok(Object.values(plain.enh).every((on) => on === false))
  // Left out, verify would run and the profile would switch itself on for the local engine.
  assert.deepEqual([plain.verify, plain.smallModel, plain.readLineNumbers], [false, 'off', false])
  const both = { verify: { supported: true }, profile: { supported: true } }
  const flagged = settingsFor({ provider: 'ollama', model: 'm', stepBudget: 40 }, { verify: true, profile: false }, both)
  assert.deepEqual([flagged.verify, flagged.verifyRounds, flagged.smallModel, flagged.readLineNumbers], [true, VERIFY_ROUNDS, 'off', false])
  assert.equal(flagged.stepBudget, 40)
  assert.equal(VERIFY_ROUNDS, DEFAULT_VERIFY_ROUNDS)
})

test("every rung's settings mean to the engine exactly what the rung says, for a local engine", () => {
  const support = { verify: { supported: true }, profile: { supported: true }, lite: { supported: true } }
  for (const rung of planAblations(support)) {
    const settings = settingsFor({ provider: 'ollama', model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' }, rung.features, support)
    assert.equal(verifyEnabled(settings), rung.features.verify, rung.id)
    assert.equal(smallModel(settings), rung.features.profile, rung.id)
    assert.equal(lineNumbers(settings), rung.features.profile, rung.id)
    assert.equal(verifyRounds(settings), DEFAULT_VERIFY_ROUNDS, rung.id)
  }
})

test('feature support follows the engine modules on disk and the helpers they export', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'opendevv-bench-features-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const write = async (name, text) => {
    await mkdir(dirname(join(root, FEATURES[name].module)), { recursive: true })
    await writeFile(join(root, FEATURES[name].module), text)
  }
  await write('verify', 'export const resolveVerify = () => null\nexport function detectVerify() {}\n')
  await write('profile', 'export const smallModel = () => false\n')
  const support = await probeFeatures(root)
  assert.equal(support.verify.supported, true)
  assert.equal(support.profile.supported, false)
  assert.match(support.profile.reason, /lacks fitTools \(packages\/harness\/src\/context\/profile\.ts\)/)
  assert.equal(support.lite.supported, false)
  assert.match(support.lite.reason, /lite\.ts is missing/)
  // This checkout has all three.
  const here = await probeFeatures()
  assert.deepEqual(Object.values(here).map((s) => s.supported), [true, true, true], JSON.stringify(here))
})

test('seeds are a count or an explicit list', () => {
  assert.deepEqual(parseSeeds('3'), [1, 2, 3])
  assert.deepEqual(parseSeeds('4,7,4'), [4, 7])
  assert.throws(() => parseSeeds('0'), /--seeds/)
  assert.throws(() => parseSeeds('1,x'), /--seeds/)
})

test('the transport adds the seed to chat completions only and times them', async () => {
  const sent = []
  const fetchImpl = async (url, init = {}) => {
    sent.push({ url: String(url), body: init.body })
    return new Response('{}', { status: 200 })
  }
  const timings = []
  const transport = seededTransport({ seed: 7, endpoint: 'http://127.0.0.1:11434/v1/', fetchImpl, onRequest: (r) => timings.push(r) })
  await transport('http://127.0.0.1:11434/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'm', messages: [] }) })
  await transport('http://127.0.0.1:11434/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'm', seed: 1 }) })
  await transport('http://127.0.0.1:11434/api/tags', { method: 'GET' })
  assert.equal(JSON.parse(sent[0].body).seed, 7)
  assert.equal(JSON.parse(sent[1].body).seed, 1)
  assert.equal(sent[2].body, undefined)
  assert.equal(timings.length, 2)
  assert.ok(timings.every((r) => r.ok && r.status === 200))
})

test('installed models come from the server; a bare name matches its latest tag', async () => {
  assert.equal(apiRoot('http://127.0.0.1:11434/v1/'), 'http://127.0.0.1:11434')
  const tags = { models: [{ name: 'qwen3:latest', details: { parameter_size: '8B', quantization_level: 'Q4_K_M' } }, { name: 'llama3.2:3b' }] }
  const fetchImpl = async (url) => (String(url).endsWith('/api/tags') ? Response.json(tags) : new Response('', { status: 404 }))
  const models = await installedModels('http://127.0.0.1:11434/v1', { fetchImpl })
  assert.deepEqual(models.map((m) => m.name), ['qwen3:latest', 'llama3.2:3b'])
  assert.equal(models[0].parameters, '8B')
  assert.deepEqual(missingModels(['qwen3', 'llama3.2:3b', 'llama3.2', 'other:1b'], models), ['llama3.2', 'other:1b'])
  const compatible = async (url) => (String(url).endsWith('/v1/models') ? Response.json({ data: [{ id: 'served-model' }] }) : new Response('', { status: 404 }))
  assert.deepEqual((await installedModels('http://127.0.0.1:8080/v1', { fetchImpl: compatible })).map((m) => m.name), ['served-model'])
  const down = async () => {
    throw new Error('connect ECONNREFUSED')
  }
  await assert.rejects(installedModels(undefined, { fetchImpl: down }), /No model server answered.*ollama serve/)
})
