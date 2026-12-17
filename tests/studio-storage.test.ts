import assert from 'node:assert/strict'
import test from 'node:test'
import { KEYS, store } from '../packages/extras/src/studio3d/store'
import { Studio3DController } from '../packages/extras/src/studio3d/controller'

// The getter itself can throw in a sandbox. A full origin still allows
// reads, so it can hide a failed write behind the previous value.
function storage() {
  const data = new Map<string, string>()
  const io = {
    denied: false, full: false,
    getItem(key: string) { return data.get(key) ?? null },
    setItem(key: string, value: string) {
      if (io.full) throw new DOMException('Full', 'QuotaExceededError')
      data.set(key, value)
    },
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() {
    if (io.denied) throw new DOMException('Blocked', 'SecurityError')
    return io
  } })
  return io
}

for (const failure of ['denied', 'full'] as const) {
  test('Studio retains edits in the document with storage ' + failure, () => {
    const io = storage()
    const messages: string[] = []
    const c = Object.assign(Object.create(Studio3DController.prototype) as Studio3DController, {
      say(text: string) { messages.push(text) }, onChange() {}, colDraft: 'Robots', open: 'planner',
      req: { title: 'New clip', kind: 'Robot', priority: 'Normal', detail: 'Walk' },
    })
    io.setItem(KEYS.favs, '["old"]')
    io.setItem(KEYS.appMascot, 'old')
    io[failure] = true
    c.toggleFav()
    assert.deepEqual(store.favs(), failure === 'full' ? ['planner', 'old'] : ['planner'])
    assert.equal(io.getItem(KEYS.favs), '["old"]')
    c.newCollection(true)
    const col = store.collections()[0]
    assert.deepEqual(col.ids, ['planner'])
    col.ids.push('unsaved')
    c.toggleInCollection(col.id, 'ship')
    assert.deepEqual(store.collections()[0].ids, ['planner', 'ship'])
    c.tagDraft = 'UI, ui, Build'
    c.addTag()
    assert.deepEqual(store.tagsOf('planner'), ['ui', 'build'])
    c.removeTag('ui')
    assert.deepEqual(store.tagsOf('planner'), ['build'])
    c.setGroupBy('family')
    c.setSettings({budget: 'mobile'})
    assert.equal(store.settings().groupBy, 'family')
    c.setToolRobot('review', 'ship')
    assert.deepEqual(store.robots(), { review: 'ship' })
    c.setAppMascot(null)
    assert.equal(store.appMascot(), '')
    c.addRequest()
    assert.equal(store.requests()[0].title, 'New clip')
    assert.equal(messages.length, 10)
    for (const message of messages) assert.match(message, /temporary/)
    for (let i = 0; i < 15; i++) store.touch(String(i))
    assert.equal(store.recent().length, 12)
    assert.equal(store.recent()[0], '14')

    const request = store.requests()[0]
    c.removeRequest(request.id)
    assert.deepEqual(store.requests(), [])
    assert.equal(messages.length, 11)
    assert.match(messages.at(-1)!, /temporary/)
    io[failure] = false
    if (failure === 'full') io.setItem(KEYS.favs, '["remote"]')
    c.toggleFav('ship')
    assert.deepEqual(store.favs(), ['ship', failure === 'full' ? 'remote' : 'old'])
    assert.deepEqual(JSON.parse(io.getItem(KEYS.favs)!), store.favs())
    assert.equal(messages.at(-1), 'Added to favourites')
    assert.equal(store.temporary('favs'), false)
    assert.equal(store.temporary('collections'), true)
    assert.equal(io.getItem(KEYS.collections), null)
    io.setItem(KEYS.favs, '["another-tab"]')
    assert.deepEqual(store.favs(), ['another-tab'])
    store.removeCollection(col.id)
    store.removeRequest(request.id)
    store.setSettings({brandOn: true})
    store.setTags('planner', [])
    store.setRobot('review', null)
    store.setAppMascot('ship')
    store.touch('planner')
    assert.equal(io.getItem(KEYS.collections), '[]')
    assert.equal(io.getItem(KEYS.requests), '[]')
    assert.equal(io.getItem(KEYS.robots), '{}')
    assert.equal(io.getItem(KEYS.tags), '{}')
    assert.equal(io.getItem(KEYS.appMascot), 'ship')
    assert.equal(store.settings().budget, failure === 'full' ? 'mobile' : 'web')
    for (const key of Object.keys(KEYS) as (keyof typeof KEYS)[]) assert.equal(store.temporary(key), false)
  })
}

test('Studio rejects malformed storage while retaining valid fields and tags', () => {
  const io = storage()
  io.setItem(KEYS.favs, '{}')
  io.setItem(KEYS.recent, '{')
  io.setItem(KEYS.collections, '[null,{"ids":[]}]')
  io.setItem(KEYS.requests, '[null,{"created":1e20}]')
  io.setItem(KEYS.tags, '{"planner":["build",5,"constructor"],"ship":false}')
  io.setItem(KEYS.robots, '{"review":null,"code":"planner"}')
  io.setItem(KEYS.settings, '{"brand":false,"groupBy":42,"budget":"ar","brandOn":"no"}')
  assert.deepEqual(store.favs(), [])
  assert.deepEqual(store.recent(), [])
  assert.deepEqual(store.collections(), [])
  assert.deepEqual(store.requests(), [])
  assert.deepEqual(store.allTags(), [{tag:'build', n:1}, {tag:'constructor', n:1}])
  assert.deepEqual(store.robots(), {code:'planner'})
  assert.deepEqual(store.settings(), {brand:'#2F6BFF', brandOn:false, budget:'ar', greeted:false, groupBy:'kit'})
  assert.equal(io.getItem(KEYS.favs), '{}')
})

test('A quota failure preserves edits only while the stored snapshot matches', () => {
  const io = storage()
  io.setItem(KEYS.favs, '["original"]')
  io.full = true
  store.toggleFav('pending')
  io.full = false
  store.toggleFav('next')
  assert.deepEqual(JSON.parse(io.getItem(KEYS.favs)!), ['next', 'pending', 'original'])
  assert.equal(store.temporary('favs'), false)
})
