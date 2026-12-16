import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Memory } from '../packages/harness/src/context/memory.ts'
import { loadSkillBody, matchSkills, sourceRepo } from '../packages/harness/src/context/skills.ts'
import { composeSkill, facetsFor, PLAYBOOKS, repairCatalog } from '../packages/skills/src/index.ts'

const catalog = JSON.parse(readFileSync(new URL('../packages/skills/data/skills.json', import.meta.url), 'utf8'))
const guide = catalog.skills.find(s => s.name === 'systematic-debugging')
const memoryKey = 'opendevv.memory.left'
const neighbor = 'opendevv.memory.right'
const item = { id: 'a', kind: 'note', text: 'trace sign-in', at: 1, uses: 0, source: 'you' }

// Exercise the same instance of each module across the outage. In particular,
// the skill caches must not substitute old data while a catalog is missing.
function scenario(name, exercise, expected, unavailable, expectedWrites = []) {
  test(name, async t => {
    const globals = ['window', 'localStorage', 'fetch']
    const originals = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key))
    t.after(() => globals.forEach((key, i) => {
      if (originals[i]) Object.defineProperty(globalThis, key, originals[i])
      else delete globalThis[key]
    }))
    const values = new Map([[neighbor, JSON.stringify([{ ...item, text: 'other project' }])]])
    const writes = new Set()
    const storage = {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) {
        writes.add(key)
        values.set(key, value)
      },
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
    globalThis.window = {}
    let requests = 0
    globalThis.fetch = async () => { requests++; throw new Error('Unexpected remote instructions') }

    const results = {}
    for (const stage of ['normal', 'unavailable', 'recovery']) {
      const available = stage !== 'unavailable'
      const original = JSON.stringify([item])
      values.set(memoryKey, available ? original : '{}')
      window.OPENDEVV_SKILLS = available ? structuredClone(catalog) : undefined
      const actual = await exercise(available)
      results[stage] = { actual, expected: available ? expected : unavailable }
      assert.deepEqual(actual, results[stage].expected, stage)
      if (!available) assert.equal(values.get(memoryKey), '{}')
    }
    const changed = [...writes]
    results.writes = {
      expected: [expectedWrites, 'other project', 0],
      actual: [changed, JSON.parse(values.get(neighbor))[0].text, requests],
    }
    assert.deepEqual(results.writes.actual, results.writes.expected)
    t.diagnostic(JSON.stringify({ name, results }))
  })
}

scenario('Project memory stays separate', () => {
  const left = new Memory('left')
  const right = new Memory('right')
  return [left.items.map(m => m.text), right.items.map(m => m.text)]
}, [['trace sign-in'], ['other project']], [[], ['other project']])

scenario('Recall matching notes', () => {
  const memory = new Memory('left')
  return memory.recall('trace').map(note => [note.id, note.uses, new Memory('left').items[0].uses])
}, [['a', 1, 1]], [], [memoryKey])

scenario('Catalog categories account for every entry', () => {
  const data = window.OPENDEVV_SKILLS
  repairCatalog(data)
  if (!data) return matchSkills('debugging')
  const complete = data.categories.every(c => data.skills.filter(s => s.category === c.id).length === c.count)
  return [complete, data.skills.length > 0, data.skills.length === data.total, data.skills.every(s => !!PLAYBOOKS[s.category])]
}, [true, true, true, true], [])

scenario('Skill IDs survive classification and reordering', () => {
  const data = window.OPENDEVV_SKILLS
  if (!data) return matchSkills('debugging')
  data.skills.reverse()
  repairCatalog(data)
  const indexed = new Map(data.skills.map(s => [s.id, s.name]))
  return [indexed.size === data.total, catalog.skills.every(s => !!s.id && indexed.get(s.id) === s.name)]
}, [true, true], [])

scenario('Bundled workflow and verification steps', async present => {
  const entry = present ? guide : undefined
  const brief = await loadSkillBody(entry)
  if (!brief) return null
  const doc = composeSkill(entry, sourceRepo(entry))
  return [brief.includes('Steps:'), brief.length <= 1800, doc.sections.some(s => s.id === 'verify' && s.items.length > 0)]
}, [true, true, true], null)

scenario('Technology facets follow encounter order', present =>
  facetsFor(present ? 'React CSS Python' : '', 2).map(f => f.id), ['react', 'css'], [])

scenario('Rank debugging guidance with a selection limit', () =>
  matchSkills('debugging performance', 1).map(r => [r.skill.name, r.why]), [['systematic-debugging', ['debugging']]], [])

scenario('Resolve the pinned skill from local sources', () => {
  const matches = matchSkills('', 4, { prefer: [guide.name] })
  return matches.map(({ skill }) => [skill.id, sourceRepo(skill)])
}, [[guide.id, catalog.sources.find(s => s.id === guide.source).repo]], [])

test('a zero selection budget attaches no skill', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else delete globalThis.window
  })
  globalThis.window = { OPENDEVV_SKILLS: structuredClone(catalog) }
  assert.deepEqual(matchSkills('debugging', 0), [])
})

test('updated metadata replaces a cached document with the same ID', () => {
  const first = composeSkill(guide, 'team/one')
  const next = composeSkill({ ...guide, desc: 'Examine React traces' }, 'team/two')
  assert.equal(first.source, 'team/one')
  assert.equal(next.source, 'team/two')
  assert.match(next.summary, /Examine React traces/)
  assert.ok(next.facets.includes('React'))
})

test('native hydration filters invalid notes and merges each ID once', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  const mirror = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => mirror.get(key),
    setItem: (key, value) => mirror.set(key, value),
  } })
  const memory = new Memory('merge')
  memory.native = { load: async () => [null, {}, item, item, { ...item, id: 'b', text: 1 }] }
  await memory.hydrate()
  assert.deepEqual(memory.items, [item])
  assert.deepEqual(new Memory('merge').items, [item])
})
