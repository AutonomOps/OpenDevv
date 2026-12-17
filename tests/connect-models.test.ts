/**
 * tests/connect-models.test.ts
 *
 * Load models on a provider card whose curated list is short (Google Gemini). The recorded Gemini answer
 * (tests/fixtures/gemini/models.json, GET {base}/models) lists 73 models; the card shows 14 as chips and says the rest
 * are in the model field, so the field and its list must be there to pick one of them.
 */
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { connectMethods } from '../packages/renderer/src/app/connect'
import { connectModal } from '../packages/renderer/src/app/views/connectModal'

const recorded = readFileSync(new URL('./fixtures/gemini/models.json', import.meta.url), 'utf8')
const key = 'offline-test-only'

function storage() {
  const data = new Map<string, string>()
  return {
    getItem(name: string) { return data.get(name) ?? null },
    setItem(name: string, value: string) { data.set(name, value) },
    removeItem(name: string) { data.delete(name) },
  }
}

function store() {
  return {
    ...connectMethods, es: { keys: {}, models: {}, provider: '', testMode: false, connectView: 'classic' }, settings: {},
    eui: { keyDraft: { gemini: key }, doctor: {}, discover: {}, connect: { trialChecked: true }, connectMode: 'key' },
    resolvedTheme: () => 'light',
    changed() {}, onChange() {}, notify() {}, saveE() {},
  } as any
}

const geminiCard = (app: any) =>
  connectModal({ st: app, e: app.eui } as any)!.sections.flatMap((s: any) => s.groups).flatMap((g: any) => g.cards).find((c: any) => c.id === 'gemini')

beforeEach(() => {
  const win = new EventTarget()
  Object.assign(globalThis, {
    localStorage: storage(), sessionStorage: storage(), window: Object.assign(win, { parent: win }),
    location: new URL('http://127.0.0.1:3001/'), document: { baseURI: 'http://127.0.0.1:3001/' },
  })
})

test('Load models on the Gemini card offers every listed model in the model field', async () => {
  const app = store()
  const urls: string[] = []
  globalThis.fetch = (async (url: string, init?: any) => {
    urls.push(url)
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + key)
    return new Response(recorded, { status: 200, headers: { 'content-type': 'application/json' } })
  }) as any
  assert.equal(geminiCard(app).freeModel, false, 'the curated chips are enough before Load models')
  await geminiCard(app).onDiscover()
  assert.deepEqual(urls, ['https://generativelanguage.googleapis.com/v1beta/openai/models'])
  const card = geminiCard(app)
  assert.equal(card.discoverLabel, 'Reload (73)')
  assert.equal(card.chips.length, 14)
  assert.equal(card.moreChips, '+59 more in the model field')
  // The field the hint points to is shown, and its list holds the models the chips leave out.
  assert.equal(card.freeModel, true)
  const listed = card.discovered.map((m: any) => m.id)
  assert.equal(listed.length, 73)
  assert.ok(listed.includes('gemini-3.1-flash-lite'))
  assert.ok(!card.chips.some((c: any) => c.key === 'gemini-3.1-flash-lite'))
  card.onModel({ target: { value: ' gemini-3.1-flash-lite ' } })
  assert.equal(app.es.models.gemini, 'gemini-3.1-flash-lite')
  assert.equal(geminiCard(app).modelValue, 'gemini-3.1-flash-lite')
})
