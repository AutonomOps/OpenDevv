import test from 'node:test'
import assert from 'node:assert/strict'
import { exportWorkflows, matchFiles, normalCategory, parseStore } from '../packages/extras/src/workspace/workflows'
import { WorkflowsController } from '../packages/extras/src/workspace/workflowsController'
import { validateImport, resolveFiles } from '../packages/extras/src/workspace/workflowTools'

const guide = { name: 'Profile lookup', instructions: 'Trace both consumer calls.' }

test('workflow imports retain valid history when some entries are unreadable', () => {
  const history = [null, 'broken', 0, [], { id: 'first', at: 10, note: 'Checked' }]
  const versions = [...history, { at: 10, ...guide },
    { at: 20, name: 'Later', instructions: 'Review.', steps: [null, { title: 'Inspect', instructions: 'Verify.' }] }]
  const text = JSON.stringify([{ ...guide, versions, runs: history }, { ...guide, name: 'Next' }])
  const checked = validateImport(text)
  assert.deepEqual(checked.errors, [])
  for (const items of [checked.items, parseStore(text).list]) {
    assert.deepEqual(items.map(w => w.name), ['Profile lookup', 'Next'])
    assert.deepEqual(items[0].runs.map(r => r.id), ['first'])
    assert.deepEqual(items[0].versions.map(v => v.at), [10, 20])
    assert.deepEqual(items[0].versions[1].steps.map(s => s.title), ['Inspect'])
  }
})

test('only restorable versions count toward the ten-version limit and survive reload', () => {
  const invalid = [{ name: 'Missing' }, { instructions: 'No name' }, { ...guide, instructions: '  ' },
    { ...guide, name: ' '.repeat(200) + 'truncated' }]
  const versions = [...invalid, ...Array.from({ length: 11 }, (_, i) => ({ name: 'Revision ' + i, instructions: 'Review ' + i }))]
  const text = JSON.stringify([{ ...guide, id: 'profile', versions }])
  for (const list of [validateImport(text).items, parseStore(text).list]) {
    assert.deepEqual(list[0].versions.map(v => v.name), Array.from({ length: 10 }, (_, i) => 'Revision ' + i))
    const controller = Object.assign(Object.create(WorkflowsController.prototype), {
      list, toast() {}, persist(next: typeof list) { this.list = parseStore(exportWorkflows(next)).list },
    })
    controller.restoreVersion('profile', 0)
    assert.equal(controller.list[0].name, 'Revision 0')
    assert.equal(controller.list[0].instructions, 'Review 0')
    assert.equal(controller.list[0].versions[0].name, guide.name)
    assert.equal(controller.list[0].versions[0].instructions, guide.instructions)
  }
})

test('malformed history fields cannot prevent usable siblings and steps from loading', () => {
  const broken = { toString: 1 }
  const steps = [{ instructions: broken }, { title: broken, instructions: 'Keep this step.' }]
  const versions = [{ ...guide, name: broken }, { ...guide, at: broken, files: [broken, 'README.md'], steps }]
  const runs = [{ id: 'one', tokens: broken, missing: [broken], vars: { Module: 'api', Ticket: broken } }]
  const text = JSON.stringify([{ ...guide, steps, versions, runs }, { ...guide, name: 'Next' }])
  for (const items of [validateImport(text).items, parseStore(text).list]) {
    assert.deepEqual(items.map(w => w.name), [guide.name, 'Next'])
    assert.deepEqual(items[0].versions.map(v => v.files), [['README.md']])
    for (const entry of [items[0], items[0].versions[0]]) {
      assert.deepEqual(entry.steps.map(s => [s.title, s.instructions]), [['', 'Keep this step.']])
    }
    assert.deepEqual(items[0].runs[0].vars, { Module: 'api' })
    assert.equal(items[0].runs[0].tokens, 0)
    assert.deepEqual(items[0].runs[0].missing, [])
  }
})

test('workflow category lookup accepts only declared aliases', () => {
  for (const key of ['constructor', '__proto__', 'Unknown']) assert.equal(normalCategory(key), 'Custom')
  assert.equal(normalCategory('Documentation'), 'Docs')
  assert.equal(normalCategory('bug FIX'), 'Bug fix')
  assert.equal(normalCategory(''), 'Feature')
})

test('workflow paths resolve brace alternatives without requiring a wildcard', () => {
  const paths = ['src/app.ts', 'src/app.js', 'src/app.tsx', 'src/apps.ts', 'src/lib/app.ts', 'src/app.{draft}']
  assert.deepEqual(resolveFiles(paths, ['src/app.{js,ts}', 'src/{a,b}.md']), {
    matched: ['src/app.ts', 'src/app.js'], missing: ['src/{a,b}.md'],
  })
  assert.deepEqual(matchFiles(paths, { files: ['src/app.{draft}'] }), ['src/app.{draft}'])
  assert.deepEqual(matchFiles(paths, { files: ['src/**/*.{ts,js}'] }), [paths[0], paths[1], paths[3], paths[4]])
  assert.deepEqual(matchFiles(paths, { files: ['src/{*.js,app.ts}'] }), [paths[0], paths[1]])
})

test('unreadable bundle metadata and branches cannot hide valid workflows', () => {
  const invalid = { toString: 0 }
  const text = JSON.stringify({
    kind: 'opendevv.workflows.bundle', v: invalid, team: invalid, author: invalid,
    workflows: [
      { name: invalid, instructions: 'Bad name' },
      { ...guide, category: invalid, automation: invalid, createdAt: invalid, uses: invalid,
        branches: [{ stack: invalid, instructions: 'Bad branch' }, { stack: 'ts', instructions: 'Run checks' }] },
    ],
  })
  const imported = validateImport(text)
  assert.equal(imported.errors.length, 1)
  for (const list of [imported.items, parseStore(text).list]) {
    assert.deepEqual(list.map(w => w.name), [guide.name])
    assert.equal(list[0].automation, 'manual')
    assert.equal(list[0].uses, 0)
    assert.deepEqual(list[0].branches.map(b => b.stack), ['ts'])
  }
})

test('workflow alternatives keep directory and recursive matching semantics', () => {
  const paths = ['README.md', 'README.md.bak', 'src/file.ts', 'src/deep/file.ts', 'src/other/nested/file.ts', 'lib/file.ts']
  assert.deepEqual(matchFiles(paths, { files: ['{README.md,src/}'] }), [paths[0], ...paths.slice(2, 5)])
  assert.deepEqual(matchFiles(paths, { files: ['src/{**,deep}/file.ts'] }), paths.slice(2, 5))
  assert.deepEqual(matchFiles(paths, { files: ['{src,lib}/{file,other}.ts'] }), [paths[2], paths[5]])
  assert.deepEqual(matchFiles(paths, { files: ['{src,lib}/'] }), paths.slice(2))
})
