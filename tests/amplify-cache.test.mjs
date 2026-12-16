import test from 'node:test'
import assert from 'node:assert/strict'
import { AmplifyController } from '../packages/extras/src/amplify/controller.ts'
import { toFile } from '../packages/extras/src/files.ts'

// Skip the automatic sample load. All changes below are in-memory, just as
// they are after the picker has supplied a new selection to the controller.
class OfflineAmplify extends AmplifyController {
  async boot() {}
}

function setup(t) {
  globalThis.window = {}
  t.after(() => { delete globalThis.window })
  const app = new OfflineAmplify(() => {}, { createRef: () => ({ current: null }) })
  app.prefs = { ...app.prefs, format: 'json', repoMap: true }
  function load(name, text, other = 'foo.ts') {
    const file = toFile('src/main.ts', text)
    app.proj.setProject({ name, kind: 'files', skipped: 0, files: [file, toFile(other, '')] }, false, false)
    app.proj.selected.add(file.path)
    return file
  }
  const read = () => JSON.parse(app.prompt().text)
  return { app, load, read }
}

test('Amplify refreshes the preview after an equal-length edit to the same path', t => {
  const { load, read } = setup(t)
  load('demo', 'retry(1)')
  assert.equal(read().files[0].content, 'retry(1)')
  load('demo', 'retry(2)')
  assert.equal(read().files[0].content, 'retry(2)')
})

test('Amplify refreshes the project name even when the selection is identical', t => {
  const { load, read } = setup(t)
  load('east', 'run()')
  assert.equal(read().project, 'east')
  load('west', 'run()')
  assert.equal(read().project, 'west')
  assert.match(read().file_map, /^west\n/)
})

test('Amplify updates the repository map when an unselected path changes', t => {
  const { load, read } = setup(t)
  load('demo', 'run()', 'foo.ts')
  assert.match(read().repo_map, /foo\.ts/)
  load('demo', 'run()', 'bar.ts')
  assert.match(read().repo_map, /bar\.ts/)
  assert.doesNotMatch(read().repo_map, /foo\.ts/)
})

test('Amplify reparses equal-length symbols when switching projects', t => {
  const { app, load } = setup(t)
  const first = load('east', 'export function alpha() {}')
  assert.deepEqual(app.plus.syms(first).map(s => s.name), ['alpha'])
  const second = load('west', 'export function bravo() {}')
  assert.deepEqual(app.plus.syms(second).map(s => s.name), ['bravo'])
})
