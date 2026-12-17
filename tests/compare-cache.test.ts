import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { CompareController } from '../packages/extras/src/compare/controller'
import { compareView } from '../packages/extras/src/compare/view'

function controller(t: TestContext) {
  // Prevent the Recent timer from running after the test.
  t.mock.timers.enable({ apis: ['setTimeout'] })
  return new CompareController(() => {}, { createRef: () => ({ current: null }) })
}

function installGlobal(t: TestContext, name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else Reflect.deleteProperty(globalThis, name)
  })
  Object.defineProperty(globalThis, name, { configurable: true, value })
}

test('a one-character edit in either large input invalidates the displayed comparison', t => {
  const c = controller(t)
  const original = 'A'.repeat(8200)
  const changed = 'AB' + original.slice(2)
  c.setSide('left', original)
  c.setSide('right', original)
  const initial = c.model()
  assert.equal(initial.hunks.length, 0)
  assert.equal(c.model(), initial)

  c.setSide('right', changed)
  assert.equal(c.model().hunks.length, 1)
  c.setAll(true)
  assert.equal(c.merged(), changed)
  c.setSide('left', changed)
  assert.equal(c.model().hunks.length, 0)
  assert.equal(c.accepted.size, 0)
})

test('the report cache distinguishes equal-length revisions of a folder entry', t => {
  const c = controller(t)
  const file = {
    path: 'count.ts', status: 'modified' as const, before: 'one', after: 'two',
    sizeL: 3, sizeR: 3, add: 1, del: 1, similarity: 0,
  }
  const first = c.modelFor(file)
  assert.equal(c.modelFor({ ...file }), first)
  assert.deepEqual(c.modelFor({ ...file, after: 'six' }).B, ['six'])
  assert.deepEqual(c.modelFor({ ...file, before: 'ten', after: 'six' }).A, ['ten'])
})

test('a superseded worker cannot leave a synchronous diff busy or finish a newer request', async t => {
  const c = controller(t)
  installGlobal(t, 'window', {})
  installGlobal(t, 'document', { documentElement: { getAttribute: () => null } })
  // Queue identical jobs and control reply order independently of CPU speed.
  const replies: (() => void)[] = []
  class DeferredWorker {
    onmessage!: (event: { data: string }) => void
    postMessage({ A }: { A: string[] }) {
      replies.push(() => this.onmessage({ data: ' '.repeat(A.length) }))
    }
    terminate() {}
  }
  installGlobal(t, 'Worker', DeferredWorker)
  const large = 'same line of input\n'.repeat(12000)
  const start = () => {
    c.setSide('left', large)
    c.setSide('right', large)
    c.model()
    assert.equal(c.computing, true)
    const pending = compareView(c)
    assert.equal(pending.identical, false)
    assert.doesNotMatch(pending.bandSub, /% similar/)
  }
  start()
  c.setSide('left', 'one')
  c.setSide('right', 'two')
  assert.equal(c.model().hunks.length, 1)
  assert.equal(c.computing, false)
  start()
  assert.equal(replies.length, 2)
  replies[0]()
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(c.computing, true)
  replies[1]()
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(c.computing, false)
  assert.equal(c.model().A.length, 12001)
  assert.equal(c.model().hunks.length, 0)
  assert.equal(compareView(c).identical, true)
})

test('ignoring a change cannot transfer its approval to a different hunk', t => {
  const c = controller(t)
  const gap = 'unchanged\n'.repeat(15)
  const before = 'a\n' + gap + 'original'
  c.setSide('left', before)
  c.setSide('right', 'a  \n' + gap + 'not reviewed')
  assert.equal(c.model().hunks.length, 2)
  c.toggleAccept(0)
  c.jump(1)
  c.setPref('view', 'unified')
  c.setPref('ignoreWs', false)
  assert.equal(c.merged(), 'a  \n' + gap + 'original')
  assert.equal(c.active, 1)

  c.setPref('ignoreWs', true)
  assert.equal(c.model().hunks.length, 1)
  assert.equal(c.merged(), before)
  assert.equal(c.active, 0)
  assert.equal(c.accepted.size, 0)
  c.toggleAccept(0)
  assert.equal(c.merged(), 'a\n' + gap + 'not reviewed')
  c.setPref('ignoreWs', false)
  assert.equal(c.merged(), before)
})
