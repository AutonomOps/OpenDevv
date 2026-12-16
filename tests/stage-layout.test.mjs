import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { stageLayout } from '../tools/stage-layout.mjs'

test('renderer layouts share directories but cannot overwrite a page', async t => {
  const root = await mkdtemp(join(tmpdir(), 'opendevv-layout-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const output = join(root, 'output')
  for (const area of ['studio', 'graph']) {
    const source = join(root, area)
    await mkdir(join(source, 'docs'), { recursive: true })
    await writeFile(join(source, 'docs', area + '.html'), area)
    await stageLayout(source, output)
  }

  const conflict = join(root, 'other')
  await mkdir(join(conflict, 'docs'), { recursive: true })
  await writeFile(join(conflict, 'docs', 'studio.html'), 'other')
  await assert.rejects(stageLayout(conflict, output), { code: 'EEXIST' })
  assert.equal(await readFile(join(output, 'docs', 'studio.html'), 'utf8'), 'studio')
  assert.equal(await readFile(join(output, 'docs', 'graph.html'), 'utf8'), 'graph')
})
