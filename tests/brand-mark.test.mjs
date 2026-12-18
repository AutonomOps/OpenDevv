import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// The OpenDevv mark: the open ring and dot the rail and the web pages draw on the blue tile.
const MARK = 'M17.7 8A7 7 0 1 0 17.7 16M19 12h.01'

/** Every .dc.html page under a folder, recursively. */
const pages = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith('.dc.html') ? [join(dir, e.name)] : [])

test('no page still draws the old "E" glyph as the brand', () => {
  const all = [...pages('packages/renderer/src/pages'), ...pages('apps/web/src/pages')]
  assert.ok(all.length > 20, 'the page folders were found')
  const glyph = all.filter(file => />E<\/span>/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(glyph, [])
})

test('the Beat Boredom header links home with the current mark', () => {
  const html = readFileSync('packages/renderer/src/pages/Beat Boredom.dc.html', 'utf8')
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
  const home = header.slice(header.indexOf('<a href="OpenDevv.dc.html"'), header.indexOf('</a>'))
  assert.ok(home.includes(`<path d="${MARK}">`), 'the home link draws the mark')
  assert.match(home, /linear-gradient\(160deg,#4C84FF,#1F4FE0\)/, 'on the rail\'s tile')
  assert.ok(home.includes('>OpenDevv</span>'), 'next to the name')
})
