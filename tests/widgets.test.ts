import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { WIDGETS, widgetById, widgetCatalogText } from '../packages/ask-code/src/widgets'
import { codeWidgetGallery, type GalleryItem } from '../packages/presentations/src/gallery'
import { setKvBackend } from '../packages/workspaces/src/kv'
import { cases } from './widget-cases'

const gallery = new Map<string, GalleryItem>()
const catalog = widgetCatalogText().split('\n')

before(async () => {
  // Use the real indexer, knowledge layer, review fixture and widget builders.
  // Only the browser's IndexedDB cache is replaced for Node.
  const cache = new Map<string, unknown>()
  setKvBackend({
    async get(key) { return cache.get(key) },
    async set(key, value) { cache.set(key, value) },
  })
  try {
    const { items } = await codeWidgetGallery()
    for (const item of items) gallery.set(item.id, item)
  } finally {
    setKvBackend(null)
  }
})

for (const [id, type, behavior, check] of cases) {
  test(`Ask Code · ${id} · ${behavior}`, () => {
    const widget = widgetById(id)
    assert.equal(widget?.id, id)
    assert.ok(catalog.some(line => line.trim().startsWith(id + ': ')), 'missing from the model catalog')
    const item = gallery.get(id)
    assert.ok(item?.spec, 'the gallery could not build this widget')
    assert.equal(item.cat, id.split('.')[0])
    assert.equal(item.spec.type, type)
    check(item.spec.data)
  })
}

test('each registered widget has exactly one gallery regression case', () => {
  const ids = cases.map(([id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(ids.sort(), WIDGETS.map(widget => widget.id).sort())
})
