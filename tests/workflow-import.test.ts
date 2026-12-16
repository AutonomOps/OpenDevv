import test from 'node:test'
import assert from 'node:assert/strict'
import { matchFiles, normalCategory, parseStore } from '../packages/extras/src/workspace/workflows'
import { validateImport, resolveFiles } from '../packages/extras/src/workspace/workflowTools'

const guide = { name: 'Profile lookup', instructions: 'Trace both consumer calls.' }

test('workflow imports retain valid history when some entries are unreadable', () => {
  const history = [null, 'broken', 0, [], { id: 'first', at: 10, note: 'Checked' }]
  const versions = [...history, { at: 20, name: 'Later', steps: [null, { title: 'Inspect', instructions: 'Verify.' }] }]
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
