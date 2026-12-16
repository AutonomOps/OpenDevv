import assert from 'node:assert/strict'
import test from 'node:test'
import { routeMap } from '../packages/graph/src/api'
import { CodeGraph } from '../packages/graph/src/indexer'
import { setKvBackend } from '../packages/workspaces/src/kv'

test('route consumers match complete segments through at most two mount prefixes', async t => {
  const files = new Map([
    ['routes.ts', "export function showProfile() {}\napp.get('/accounts/:id/profile', showProfile)"],
    ['direct.ts', "fetch('/accounts/7/profile')"],
    ['mounted.ts', "fetch('/api/accounts/7/profile')"],
    ['versioned.ts', "fetch('/api/v1/accounts/7/profile')"],
    ['deep.ts', "fetch('/internal/api/v1/accounts/7/profile')"],
    ['other.ts', "fetch('/api/v1/accounts/7/profiles')"],
    ['partial.ts', "fetch('/api/v1/subaccounts/7/profile')"],
    ['short.ts', "fetch('/api/accounts/profile')"],
    ['nested.ts', "fetch('/api/v1/accounts/7/profile/photos')"],
  ])
  const ws = {
    id: 'account', name: 'Account', kind: 'local',
    list: () => Array.from(files, ([path, source]) => ({ path, size: source.length })),
    has: (path: string) => files.has(path),
    read: async (path: string) => files.get(path)!,
  }
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => setKvBackend(null))
  const graph = new CodeGraph(ws.id, ws.name, ws.kind)
  await graph.index(ws)
  function consumers() {
    const { routes } = routeMap(graph).data
    assert.equal(routes.length, 1)
    assert.equal(routes[0].name, 'GET /accounts/:id/profile')
    assert.equal(routes[0].handler, 'showProfile')
    return routes[0].consumers.sort()
  }
  const matches = ['direct.ts', 'mounted.ts', 'versioned.ts']
  assert.deepEqual(consumers(), matches)
  const original = files.get('versioned.ts')!
  files.delete('versioned.ts')
  await graph.refresh(ws, ['versioned.ts'])
  assert.deepEqual(consumers(), ['direct.ts', 'mounted.ts'])
  files.set('versioned.ts', original)
  await graph.refresh(ws, ['versioned.ts'])
  assert.deepEqual(consumers(), matches)
})
