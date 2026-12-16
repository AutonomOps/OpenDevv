import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { compileTemplates } from './index.mjs'
import { attribute, inlineStyle, lookup, pseudoRule } from './bindings.mjs'
import { compileTemplate } from './template.mjs'

async function fixture(t, entries) {
  const root = await mkdtemp(join(tmpdir(), 'opendevv-templates-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const [file, body] of Object.entries(entries)) {
    await mkdir(dirname(join(root, file)), { recursive: true })
    await writeFile(join(root, file), body)
  }
  return root
}

test('attribute expressions retain callback, array and boolean identity', () => {
  assert.equal(attribute('{{ item.click }}'), 'v["item"]?.["click"]')
  assert.equal(attribute('{{ choices[$index] }}'), 'v["choices"]?.[v["$index"]]')
  assert.equal(attribute('{{ false }}'), 'false')
  assert.equal(attribute('{{ a }}-{{ b }}'), '["",v["a"],"-",v["b"],""].join("")')
  assert.equal(lookup("!(kind === 'local')"), '!(((v["kind"] === "local")))')
  assert.throws(() => lookup('row.click()'), /Unsupported template binding/)
  assert.throws(() => lookup('value = true'), /Unsupported template binding/)
  assert.throws(() => lookup('rows[1'), /Unsupported template binding/)
})

test('CSS preserves quoted delimiters, host layout and interaction specificity', () => {
  const css = 'position:fixed;z-index:7;color:red;--icon:url("data:image/png;base64,AA==")'
  assert.deepEqual(JSON.parse(inlineStyle(css)), {
    position: 'fixed', zIndex: '7', color: 'red', '--icon': 'url("data:image/png;base64,AA==")'
  })
  assert.deepEqual(JSON.parse(inlineStyle(css, true)), { position: 'fixed', zIndex: '7' })
  assert.equal(pseudoRule('a', 'hover', 'color:red;opacity:1!important;'),
    '.a:hover{color:red !important;opacity:1!important}')
  assert.equal(pseudoRule('a', 'before', 'content:"a;b"'), '.a::before{content:"a;b"}')
})

test('HTML parsing preserves control flow inside selects and tables', () => {
  const page = compileTemplate(`<x-dc>
    <select onChange="{{ pick }}"><sc-for list="{{ choices }}" as="choice">
      <option value="{{ choice.id }}">{{ choice.name }}</option>
    </sc-for></select>
    <table><tbody><sc-if value="{{ show }}"><tr><td>Cell</td></tr></sc-if></tbody></table>
    <svg viewBox="0 0 10 10"><path stroke-width="2"></path></svg>
  </x-dc>`, 'Demo')
  assert.match(page.render, /"onChange":v\["pick"\]/)
  assert.match(page.render, /r\.each\(\d+,v,v\["choices"\],"choice"/)
  assert.match(page.render, /v\["show"\] \? r\.fragment/)
  assert.match(page.render, /"viewBox":"0 0 10 10"/)
  assert.match(page.render, /"strokeWidth":"2"/)
})

test('nested pages emit local scripts and retain defaults and named imports', async t => {
  const root = await fixture(t, {
    'docs/Two words.dc.html': `<x-dc><helmet>
      <title>Tools &amp; reports</title><script>window.ready = true</script>
      <script src="./shared.js"></script><link rel="stylesheet" href="shared.css">
      <style>.panel{display:flex}</style>
    </helmet>
    <dc-import name="Panel" on-close="{{ close }}" />
    <x-import component="Label" from="label.jsx" aria-label="User" />
    <span style-hover="color:blue">{{ title }}</span></x-dc>
    <script data-dc-script data-props='{"title":{"default":"Tools"},"$preview":{"width":100}}'>
      class Component extends DCLogic { renderVals() { return { close: () => 42 } } }
    </script>`,
    'docs/Panel.dc.html': '<x-dc><button onClick="{{ onClose }}">Close</button></x-dc>',
    'docs/shared.js': 'window.shared = true',
    'docs/label.jsx': '(() => { module.exports.Label = () => <strong>user</strong> })()'
  })
  const outDir = join(root, 'dist')
  const pages = await compileTemplates({ root, outDir })
  assert.deepEqual(pages.sort(), ['docs/Panel.dc.html', 'docs/Two words.dc.html'])
  const html = await readFile(join(outDir, 'docs/Two words.dc.html'), 'utf8')
  const script = await readFile(join(outDir, 'docs/Two words.dc.js'), 'utf8')
  assert.match(html, /<title>Tools &amp; reports<\/title>/)
  assert.match(html, /href="shared.css"/)
  assert.match(html, /src="\.\.\/vendor\/react-dom.js"/)
  assert.match(html, /src="Two%20words\.dc.js"/)
  assert.match(html, /:hover\{color:blue !important\}/)
  assert.doesNotMatch(html, /<x-dc|<script[^>]*>[^<]|\$preview|#dc-root>.sc-host\{height:100%\}/)
  assert.doesNotMatch(script, /\beval\(|new Function\(/)
  assert.match(script, /"onClose":v\["close"\]/)
  assert.match(script, /"aria-label":"User"/)

  // Run the emitted files through the real module loader. This also catches
  // concatenation bugs when an imported module starts with a parenthesis.
  let registered
  const runtime = {
    modules: new Map(),
    DCLogic: class {},
    define(name, definition) { registered = { name, ...definition } }
  }
  globalThis.window = { OpenDevvTemplates: runtime }
  t.after(() => { delete globalThis.window })
  for (const [, src] of html.matchAll(/src="(\.\.\/vendor\/template-[a-f0-9]+\.js)"/g)) {
    await import(pathToFileURL(join(outDir, 'docs', src)))
  }
  await import(pathToFileURL(join(outDir, 'docs/Two words.dc.js')))
  assert.equal(window.ready, true)
  assert.equal(typeof runtime.modules.get('label.jsx').Label, 'function')
  assert.equal(registered.name, 'Two words')
  assert.deepEqual(registered.defaults, { title: 'Tools' })
  assert.equal(new registered.Logic().renderVals().close(), 42)
})

test('broken graphs fail before in-place compilation overwrites a source', async t => {
  const main = '<x-dc><dc-import name="Panel" /></x-dc>'
  const root = await fixture(t, { 'Main.dc.html': main })
  await assert.rejects(compileTemplates({ root }), /Missing sibling.*Panel/)
  await writeFile(join(root, 'Panel.dc.html'), '<x-dc><dc-import name="Main" /></x-dc>')
  await assert.rejects(compileTemplates({ root }), /Circular import/)
  assert.equal(await readFile(join(root, 'Main.dc.html'), 'utf8'), main)
})

test('loader paths must resolve inside the stage', async t => {
  const root = await fixture(t, {
    'Remote.dc.html': '<x-dc><helmet><script src="https://example.org/x.js"></script></helmet></x-dc>',
    'Escape.dc.html': '<x-dc><x-import component="Bad" from="../private.js" /></x-dc>'
  })
  await assert.rejects(compileTemplates({ root, files: ['Remote.dc.html'] }), /Expected a local path/)
  await assert.rejects(compileTemplates({ root, files: ['Escape.dc.html'] }), /escapes template root/)
  await assert.rejects(compileTemplates({ root, files: ['../bad.dc.html'] }), /escapes template root/)
})
