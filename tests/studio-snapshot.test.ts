import assert from 'node:assert/strict'
import test from 'node:test'
import { StudioController } from '../packages/extras/src/studio/controller'
import { studioPlus3 } from '../packages/extras/src/studio/plus3'
import { toFile } from '../packages/extras/src/files'

function embeddedStudio(feature: string) {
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
  const ctl = new StudioController(feature, () => {}, { createRef: () => ({ current: null }) })
  const select = (name: string, pp?: string) => {
    ctl.proj.setProject({ kind: 'files', name, skipped: 0, files: [toFile('app.ts', 'export const count = 42')] }, true, false)
    if (pp) ctl.setOpt('pp', pp)
  }
  return { ctl, requests, select }
}

test('running and refining a report retain the selected dashboard and project at send time', async () => {
  const { ctl, requests, select } = embeddedStudio('insights')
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

function checkLibrary(ctl: StudioController, project: string) {
  const workshop = studioPlus3(ctl)
  assert.equal(workshop.p3Project, project)
  assert.equal(workshop.p3HasProject, !!project)
  const url = new URL(workshop.p3LibraryHref!, location.href)
  assert.equal(url.searchParams.get('project'), project || null)
}

test('DocForge links each version and restored document to its saved project', async () => {
  const { ctl, select } = embeddedStudio('docforge')
  select('Docs & API')
  const run = ctl.run('generate')
  select('Library')
  await run
  assert.equal(ctl.error, '')
  const original = ctl.history[0]
  assert.equal(original.data.project, 'Docs & API')
  checkLibrary(ctl, 'Docs & API')

  const revision = ctl.refine('Add a quick start', 'Quick start')
  select('Next project')
  await revision
  assert.equal(ctl.error, '')
  assert.equal(ctl.history[0].data.project, 'Library')
  checkLibrary(ctl, 'Library')
  ctl.showVersion(0)
  checkLibrary(ctl, 'Docs & API')
  ctl.showVersion(1)
  checkLibrary(ctl, 'Library')
  ctl.restore(original.id)
  checkLibrary(ctl, 'Docs & API')
  assert.equal(ctl.projectName(), 'Next project')
})

test('Blueprint links suites to their project and leaves project-free documents unfiltered', async () => {
  const { ctl, select } = embeddedStudio('blueprint')
  ctl.input = 'Build a calendar'
  const run = ctl.run('generate')
  select('Calendar')
  await run
  assert.equal(ctl.error, '')
  checkLibrary(ctl, '')

  ctl.setOpt('doc', 'suite')
  const suite = ctl.run('generate')
  select('Next project')
  await suite
  assert.equal(ctl.error, '')
  assert.equal(ctl.history[0].data.project, 'Calendar')
  checkLibrary(ctl, 'Calendar')
  delete ctl.history[1].data.project // Older entries predate the saved project field.
  ctl.restore(ctl.history[1].id)
  checkLibrary(ctl, '')
  assert.equal(ctl.projectName(), 'Next project')
})
