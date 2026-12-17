import assert from 'node:assert/strict'
import test from 'node:test'
import { CODE_STUDIOS } from '../packages/extras/src/studio/code'
import type { StudioController } from '../packages/extras/src/studio/controller'
import { ribbonView } from '../packages/extras/src/studio/ribbon'

function fixture(feature = 'insights') {
  const cfg = CODE_STUDIOS.find(tool => tool.id === feature)!
  const writes: string[] = []
  const ctl = {
    cfg, opts: { pp: 'P7' }, filterByStack: false, busy: false,
    setOpt(key: string, value: string) {
      assert.equal(key, 'pp')
      writes.push(value)
      this.opts.pp = value
    },
    changedNow() {},
  }
  const view = () => ribbonView(ctl as unknown as StudioController)
  const select = (label: string) => view().stackFilters.find(item => item.label === label)!.onClick()
  return { ctl, writes, view, select }
}

test('CodeInsights filters the dashboard list and keeps the analysis target visible', () => {
  const { ctl, writes, view, select } = fixture()
  const keys = () => view().ribbonItems.map(item => item.key)
  const all = keys()
  assert.equal(all.length, 31)
  select('Frontend')
  assert.deepEqual(keys(), all.slice(0, 10))
  assert.equal(view().activeKey, 'P7')
  assert.deepEqual(writes, [])
  select('Spring Boot')
  assert.deepEqual(keys(), all.slice(10))
  assert.equal(view().activeKey, 'P11')
  assert.match(ctl.cfg.system(ctl.opts, 'analyze'), /P11 Dependency hell/)
  view().ribbonItems.at(-1)!.onClick()
  assert.equal(view().activeKey, 'P31')
  select('All stacks')
  assert.deepEqual(keys(), all)
  assert.equal(view().activeKey, 'P31')
  assert.deepEqual(writes, ['P11', 'P31'])
})

test('A blocked change, an example from another stack and stale settings recover safely', () => {
  const { ctl, writes, view, select } = fixture()
  ctl.busy = true
  select('Spring Boot')
  assert.equal(view().activeKey, 'P7')
  assert.deepEqual(writes, [])
  ctl.busy = false
  select('Spring Boot')
  ctl.opts.pp = 'P9'
  assert.equal(view().stackFilters.find(f => f.on)?.label, 'Frontend')
  assert.equal(view().activeKey, 'P9')
  ctl.opts.pp = 'missing'
  assert.equal(view().ribbonItems.length, 31)
  select('Frontend')
  assert.equal(view().activeKey, 'P1')
  assert.deepEqual(writes, ['P11', 'P1'])
  assert.equal(fixture('whisper').view().hasStackFilters, false)
})
