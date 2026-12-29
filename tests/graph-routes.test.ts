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
    ['unknown.ts', "apiGet('/api/v1/accounts/7/' + tab)"],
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

test('a dynamic item identifier cannot stand in for a collection route', async t => {
  const files = new Map([
    ['routes.ts', "router.get('/orders/:id', getOrder)\nrouter.post('/orders', createOrder)"],
    ['history.ts', "apiGet('/api/orders/' + id)"],
    ['detail.ts', "fetch('/api/v1/orders/' + id)"],
    ['lookup.ts', "axios.get('/api/orders/' + id)"],
    ['create.ts', "apiPost('/api/v1/orders', data)"],
    ['query.ts', "fetch('/api/orders?filter=' + filter, { method: 'POST' })"],
  ])
  const ws = {
    id: 'orders', name: 'Orders', kind: 'local',
    list: () => Array.from(files, ([path, source]) => ({ path, size: source.length })),
    has: (path: string) => files.has(path),
    read: async (path: string) => files.get(path)!,
  }
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => setKvBackend(null))
  const graph = new CodeGraph(ws.id, ws.name, ws.kind)
  await graph.index(ws)
  const consumers = Object.fromEntries(routeMap(graph).data.routes.map(r => [r.name, r.consumers.sort()]))
  assert.deepEqual(consumers['GET /orders/:id'], ['detail.ts', 'history.ts', 'lookup.ts'])
  assert.deepEqual(consumers['POST /orders'], ['create.ts', 'query.ts'])
})

test('Python routes use the handler defined inside each app factory', async t => {
  const files = new Map([
    ['web.py', `from flask import Flask

def create_app():
    app = Flask(__name__)

    @app.route("/health")
    def health():
        return "ok"

    return app

def create_admin():
    app = Flask(__name__)

    @app.route("/admin/health")
    def health():
        return "admin"

    return app
`],
    ['jobs.py', 'def health():\n    return "job runner"\n'],
  ])
  const ws = {
    id: 'factories', name: 'Factories', kind: 'local',
    list: () => Array.from(files, ([path, source]) => ({ path, size: source.length })),
    has: (path: string) => files.has(path),
    read: async (path: string) => files.get(path)!,
  }
  setKvBackend({ async get() {}, async set() {} })
  t.after(() => setKvBackend(null))
  const graph = new CodeGraph(ws.id, ws.name, ws.kind)
  await graph.index(ws)
  const handlers = (path: string) => graph.outgoing('web.py#route:GET ' + path, ['HANDLES']).map(edge => {
    const node = graph.node(edge.to)!
    return [node.file, node.name, node.line]
  })
  assert.deepEqual(handlers('/health'), [['web.py', 'health', 7]])
  assert.deepEqual(handlers('/admin/health'), [['web.py', 'health', 16]])
})
