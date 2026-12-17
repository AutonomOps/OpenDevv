import assert from 'node:assert/strict'
import test from 'node:test'
import { StudioController } from '../packages/extras/src/studio/controller'
import { toFile } from '../packages/extras/src/files'

test('running and refining a report retain the selected dashboard and project at send time', async () => {
  const requests: string[] = []
  const parent = {
    postMessage(message: { options: { system: string } }, origin: string, [port]: MessagePort[]) {
      assert.equal(origin, location.origin)
      requests.push(message.options.system)
      port.postMessage({ accepted: true })
      port.postMessage({ result: { text: 'Report', model: 'fixture', ms: 20 } })
      port.close()
    },
  }
  const saved = new Map<string, string>()
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { parent }),
    location: new URL('https://app.example/tool?embed=1'),
    fetch: () => assert.fail('Unexpected request'),
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  } })
  const ctl = new StudioController('insights', () => {}, { createRef: () => ({ current: null }) })
  const select = (name: string, pp: string) => {
    ctl.proj.setProject({ kind: 'files', name, skipped: 0, files: [toFile('app.ts', 'export const count = 42')] }, true, false)
    ctl.setOpt('pp', pp)
  }
  select('profiles', 'P11')
  const run = ctl.run('analyze')
  select('header', 'P9')
  await run
  assert.equal(ctl.error, '')
  assert.match(requests[0], /P11 /)
  assert.equal(ctl.output?.opts?.pp, 'P11')
  assert.equal(ctl.history[0].data.project, 'profiles')
  assert.equal(ctl.history[0].data.opts.pp, 'P11')
  assert.equal(ctl.opts.pp, 'P9')
  const revision = ctl.refine('Identify the caller', 'Caller')
  select('workspace', 'P31')
  await revision
  assert.equal(ctl.error, '')
  assert.match(requests[1], /P9 /)
  assert.equal(ctl.output?.opts?.pp, 'P9')
  assert.equal(ctl.history[0].data.project, 'header')
  assert.equal(ctl.history[0].data.opts.pp, 'P9')
  assert.equal(ctl.opts.pp, 'P31')
})
