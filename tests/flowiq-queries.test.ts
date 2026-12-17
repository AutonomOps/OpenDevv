import assert from 'node:assert/strict'
import test from 'node:test'
import { DIALECTS, FlowIQController, isSqlDialect } from '../packages/extras/src/flowiq/controller'

type EmbeddedRequest = {
  type: string
  stream: boolean
  options: { system: string, prompt: string }
}

// Use the real streaming path through an embedded tool. The host records the
// outgoing request and sends a local response without opening a connection.
function connect() {
  const requests: EmbeddedRequest[] = []
  const parent = {
    postMessage(message: EmbeddedRequest, origin: string, [port]: MessagePort[]) {
      assert.equal(origin, location.origin)
      requests.push(message)
      port.postMessage({ accepted: true })
      port.postMessage({ delta: 'Query ready' })
      port.postMessage({ result: { text: 'Query ready' } })
      port.close()
    },
  }
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { parent }),
    location: new URL('https://app.example/Extras%20-%20Flow%20IQ.dc.html?embed=1'),
    localStorage: { getItem: () => null },
    fetch: () => assert.fail('Unexpected network request'),
  })
  const controller = new FlowIQController(() => {}, { createRef: () => ({ current: null }) }, 'db-schema')
  controller.schema = {
    name: 'Orders',
    tables: [{
      name: 'customers', indexes: [],
      columns: [{ name: 'id', type: 'uuid', pk: true }, { name: 'name', type: 'text' }, { name: 'orders', type: 'int' }],
    }],
  }
  return { controller, requests }
}

test('Flow IQ requests bound parameters in the selected dialect for every query target', async () => {
  const { controller, requests } = connect()
  const markers = { postgres: '$1, $2', mysql: '?, ?', sqlite: '?, ?', mssql: '@p1, @p2', oracle: ':1, :2' }
  const question = "Find customers named O'Connor with at least 3 orders"
  controller.queryText = question
  for (const { id, lang } of DIALECTS) {
    controller.dialect = id
    await controller.runQuery()
    assert.equal(controller.error, '')
    assert.equal(controller.queryBusy, false)
    assert.equal(controller.queryOut, 'Query ready')
    assert.equal(requests.length, 1)
    const { type, stream, options: { system, prompt } } = requests.shift()!
    assert.equal(type, 'opendevv:ask')
    assert.equal(stream, true)
    assert.match(system, /parameterized queries only/i)
    assert.match(system, /never inline, interpolate or concatenate/i)
    assert.match(system, /identifiers from the schema/i)
    assert.match(system, /type and purpose/i)
    assert.ok(system.includes('language ' + lang))
    assert.doesNotMatch(system, /O'Connor/)
    assert.ok(prompt.includes('CREATE TABLE customers'))
    assert.ok(prompt.endsWith('Question: ' + question))
    if (isSqlDialect(id)) {
      assert.ok(system.includes(markers[id]), id)
      assert.match(system, /unquoted placeholders/i)
    } else if (id === 'mongodb') {
      assert.match(system, /validated scalar variables/i)
      assert.match(system, /operator/i)
    } else {
      assert.match(system, /typed variables/i)
      assert.match(system, /avoid raw SQL/i)
    }
  }
})

test('Flow IQ skips incomplete queries, suppresses duplicate requests and recovers', async () => {
  const { controller, requests } = connect()
  const schema = controller.schema
  controller.queryText = '  '
  await controller.runQuery()
  controller.queryText = 'Find orders for a customer'
  controller.schema = null
  await controller.runQuery()
  assert.equal(requests.length, 0)
  controller.schema = schema
  const first = controller.runQuery()
  assert.equal(controller.queryBusy, true)
  await controller.runQuery()
  await first
  assert.equal(requests.length, 1)
  assert.equal(controller.queryBusy, false)
  assert.equal(controller.queryOut, 'Query ready')
})
