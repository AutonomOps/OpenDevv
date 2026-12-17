import assert from 'node:assert/strict'
import test from 'node:test'
import { StudioController } from '../packages/extras/src/studio/controller'
import { studioPlus3 } from '../packages/extras/src/studio/plus3'
import { studioPower } from '../packages/extras/src/studio/power'
import { toFile } from '../packages/extras/src/files'

function embeddedStudio(feature: string, answer = () => 'Report') {
  const requests: string[] = []
  const parent = {
    postMessage(message: { options: { system: string } }, origin: string, [port]: MessagePort[]) {
      assert.equal(origin, location.origin)
      requests.push(message.options.system)
      port.postMessage({ accepted: true })
      port.postMessage({ result: { text: answer(), model: 'fixture', ms: 20 } })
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

test('Blueprint versions keep the reader, shared content and project together', async () => {
  let answer = 'First draft'
  const { ctl, select } = embeddedStudio('blueprint', () => answer)
  ctl.input = 'Build a calendar'
  ctl.setOpt('doc', 'suite')
  ctl.suitePick = ['prd', 'api']
  select('First')
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  ctl.suite.select('api')
  ctl.suite.setText('api', 'GET /first')

  answer = 'Second draft'
  select('Second')
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  ctl.suite.select('prd')
  studioPower(ctl).versionChips[0].onClick()
  checkLibrary(ctl, 'First')
  assert.equal(studioPower(ctl).suiteCurText, 'GET /first')
  assert.equal(ctl.suite.current?.id, 'api')
  assert.equal(ctl.suite.current?.prev, 'First draft')
  assert.equal(studioPlus3(ctl).p3HasApi, true)
  assert.equal(ctl.currentText(), ctl.suite.combined())
  assert.equal(ctl.projectName(), 'Second')

  let saves = 0
  ctl.onSuiteSave = () => { saves++ }
  ctl.suite.setText('api', 'GET /updated')
  assert.equal(saves, 0, 'older edits must not overwrite the current resume snapshot')
  ctl.showVersion(1)
  checkLibrary(ctl, 'Second')
  assert.equal(studioPower(ctl).suiteCurText, 'Second draft')
  assert.equal(ctl.suite.current?.id, 'prd')
  assert.equal(studioPlus3(ctl).p3HasApi, false)
  assert.equal(ctl.currentText(), ctl.suite.combined())
  ctl.suite.setText('prd', 'Updated draft')
  assert.equal(saves, 1)
  assert.equal(ctl.currentText(), ctl.suite.combined())
  ctl.showVersion(0)
  assert.equal(ctl.suite.current?.text, 'GET /updated')

  answer = '# PRD\n\nRevised draft\n\n---\n\n# API spec\n\nGET /revised'
  await ctl.refine('Revise the whole suite', 'Revision')
  assert.equal(ctl.error, '')
  ctl.suite.select('api')
  assert.equal(ctl.suite.current?.text, 'GET /revised')
  ctl.showVersion(0)
  assert.equal(ctl.suite.current?.text, 'GET /updated')
  ctl.showVersion(2)
  assert.equal(ctl.suite.current?.text, 'GET /revised')
})

test('DocForge clears suite actions for single documents and reopens a restored suite', async () => {
  let answer = 'GET /guide'
  const { ctl, select } = embeddedStudio('docforge', () => answer)
  select('Docs')
  ctl.setOpt('doc', 'diataxis')
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  ctl.restore(ctl.history[0].id)
  const original = ctl.currentText()

  answer = 'Release notes'
  ctl.setOpt('doc', 'changelog')
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  assert.equal(studioPlus3(ctl).p3IsSuiteDoc, false)
  assert.equal(studioPlus3(ctl).p3HasApi, false)
  ctl.showVersion(0)
  assert.equal(studioPower(ctl).showSuite, true)
  assert.equal(studioPower(ctl).suiteCurText, 'GET /guide')
  assert.equal(ctl.suite.current?.id, 'guide')
  assert.equal(ctl.suite.combined(), original)
  ctl.showVersion(1)
  assert.equal(studioPower(ctl).showSuite, false)
  assert.equal(ctl.suite.docs.length, 0)
  assert.equal(ctl.currentText(), 'Release notes')
})

test('resuming a suite keeps the previous version independent of later edits', async () => {
  const { ctl } = embeddedStudio('blueprint')
  ctl.input = 'Release checklist'
  ctl.setOpt('doc', 'suite')
  ctl.suitePick = ['prd', 'api']
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  ctl.suite.setText('prd', 'Original plan')
  ctl.suiteResume = true
  await ctl.run('generate')
  assert.equal(ctl.error, '')
  assert.equal(ctl.suite.current?.text, 'Original plan')
  ctl.suite.setText('prd', 'New plan')
  ctl.showVersion(0)
  ctl.suite.select('prd')
  assert.equal(ctl.suite.current?.text, 'Original plan')
  ctl.showVersion(1)
  assert.equal(ctl.suite.current?.text, 'New plan')
})

for (const [reason, markdown] of [
  ['a partial parse', '## PRD\n\nCritical release notice\n\n---\n\n# API spec\n\nGET /me'],
  ['duplicate document IDs', '# API spec\n\nGET /me\n\n---\n\n# API\n\nPATCH /me'],
]) {
  test(`Blueprint preserves the full Markdown after ${reason}`, async () => {
    let answer = 'Original'
    const { ctl } = embeddedStudio('blueprint', () => answer)
    ctl.input = 'Profile endpoint'
    ctl.setOpt('doc', 'suite')
    ctl.suitePick = ['prd', 'api']
    await ctl.run('generate')
    assert.equal(ctl.error, '')
    answer = markdown
    await ctl.refine('Revise the suite', 'Revision')
    assert.equal(ctl.error, '')
    const revision = ctl.history[0]
    const checkAnswer = () => {
      // Copy, download and send to coding all read currentText().
      assert.equal(ctl.currentText(), markdown)
      assert.equal(studioPower(ctl).showSuite, false)
      assert.equal(ctl.suite.docs.length, 0)
      assert.equal(revision.data.output, markdown)
    }
    ctl.showVersion(0)
    assert.equal(studioPower(ctl).showSuite, true)
    ctl.showVersion(1)
    checkAnswer()
    ctl.restore(revision.id)
    ctl.showVersion(0)
    checkAnswer()
  })
}
