import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { transform } from 'esbuild'
import { compileTemplate } from './template.mjs'

const quote = JSON.stringify
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const suffix = '.dc.html'
const runtime = 'vendor/templates.js'
const script = src => ({ tag: 'script', attrs: { src } })
const style = text => ({ tag: 'style', attrs: {}, text })
const relative = (file, asset) => path.relative(path.dirname(file), asset).split(path.sep).join('/')
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16)

const print = `@media print {
  @page { margin: .5cm }
  figure, table { break-inside: avoid }
  #dc-root, #dc-root > .sc-host { height: auto !important }
  *, *::before, *::after {
    print-color-adjust: exact; -webkit-print-color-adjust: exact;
    backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
    animation-delay: -99s !important; animation-duration: .001s !important;
    animation-iteration-count: 1 !important; animation-fill-mode: both !important;
    animation-play-state: running !important; transition-duration: 0s !important;
  }
}`

function markup({ tag, attrs, text }) {
  const props = Object.entries(attrs).map(([k, v]) => ` ${k}="${escape(v)}"`).join('')
  switch (tag) {
    case 'script': return `<script defer${props}></script>`
    case 'meta':
    case 'link': return `<${tag}${props}>`
    case 'title': return `<title>${escape(text)}</title>`
    case 'style': return `<style${props}>${text.replace(/<\/style/gi, '<\\/style')}</style>`
    default: throw new SyntaxError(`Unsupported head element: ${tag}`)
  }
}

// Paths in imports are resolved from the page, including for nested documents.
// Keep all generated files and executable module dependencies within the stage.
function local(file, reference) {
  if (!reference || /^(?:[a-z]+:|[\\/])|[?#]/i.test(reference)) {
    throw new Error(`Expected a local path: ${reference}`)
  }
  const normalized = path.join(path.dirname(file), reference)
  if (normalized === '..' || normalized.startsWith('..' + path.sep)) {
    throw new Error(`Path escapes template root: ${reference}`)
  }
  return normalized
}

function renderDocument(file, page, react, reactDOM) {
  const full = page.fullPage ? 'html,body{height:100%;margin:0}#dc-root,#dc-root>.sc-host{height:100%}' : ''
  const head = [style(full + print), ...[react, reactDOM, runtime].map(url => script(relative(file, url))), ...page.head]
  if (!head.some(entry => entry.tag === 'title')) head.push({ tag: 'title', attrs: {}, text: page.name })
  if (!head.some(entry => entry.tag === 'meta' && entry.attrs.name === 'viewport')) {
    head.push({ tag: 'meta', attrs: { name: 'viewport', content: 'width=device-width, initial-scale=1' } })
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
${head.map(markup).join('\n')}
<script defer data-root src="${escape(encodeURIComponent(page.name))}.dc.js"></script>
</head>
<body><div id="dc-root"></div></body>
</html>
`
}

function pageScript(page) {
  // Keep the controller lexical environment separate from compiler helpers.
  // Even if a controller has its own local "r" binding the renderer is stable.
  return `((r, React) => {
  const Logic = ((DCLogic, StreamableLogic) => {
${page.controller}
    return ${page.controller.trim() ? 'Component' : 'DCLogic'}
  })(r.DCLogic, r.DCLogic)
  r.define(${quote(page.name)}, {
    Logic,
    defaults: ${quote(page.defaults)},
    head: ${quote(page.head)},
    render: ${page.render}
  })
})(window.OpenDevvTemplates, window.React)
`
}

async function prepareHead(root, file, page, output) {
  const head = []
  const scripts = new Set()
  function generated(source) {
    const asset = 'vendor/template-' + hash(source) + '.js'
    output.set(asset, source)
    return relative(file, asset)
  }
  if (page.css) head.push(style(page.css))
  for (const item of page.head) {
    if (item.tag !== 'script') {
      head.push(item)
      continue
    }
    // Resource manifests for offline packagers are inert; the web build
    // stages their payloads as ordinary files.
    if (item.attrs.type && !/^(?:text|application)\/javascript$/.test(item.attrs.type)) continue
    const url = item.attrs.src || generated(item.text)
    const key = local(file, url)
    if (scripts.has(key)) continue
    scripts.add(key)
    head.push(script(url))
  }
  for (const [url, named] of page.modules) {
    const key = local(file, url)
    if (scripts.has(key)) continue
    scripts.add(key)
    if (!named && !/\.[jt]sx$/.test(url)) {
      head.push(script(url))
      continue
    }
    const source = await readFile(path.join(root, key), 'utf8')
    const loader = path.extname(url).slice(1)
    const { code } = await transform(source, {
      loader, sourcefile: key, format: 'cjs', target: 'es2022', legalComments: 'inline'
    })
    head.push(script(generated(`((React, module) => {
  const exports = module.exports;
  ${code}
  window.OpenDevvTemplates.modules.set(${quote(url)}, module.exports)
})(window.React, { exports: {} })
`)))
  }
  page.head = head
}

function validateGraph(pages) {
  const complete = new Set()
  const active = new Set()
  function verify(file) {
    if (complete.has(file)) return
    if (active.has(file)) throw new Error(`Circular import: ${[...active, file].join(' -> ')}`)
    const page = pages.get(file)
    if (!page) throw new Error(`Missing sibling: ${[...active, file].join(' -> ')}`)
    active.add(file)
    for (const sibling of page.siblings) verify(local(file, sibling + suffix))
    active.delete(file)
    complete.add(file)
  }
  for (const file of pages.keys()) verify(file)
}

/**
 * Compile trusted repository templates. Supply an isolated stage when writing
 * in place. The caller provides assets and the React 18 UMD distributions.
 * Parse and link the entire page graph before writing any generated files.
 */
export async function compileTemplates({
  root, outDir = root, files, react = 'vendor/react.js', reactDOM = 'vendor/react-dom.js'
}) {
  const targets = files || (await readdir(root, { recursive: true })).filter(f => f.endsWith(suffix))
  const pages = new Map()
  const output = new Map([[runtime, await readFile(new URL('runtime.js', import.meta.url), 'utf8')]])
  for (const input of targets) {
    const file = local('.', input)
    if (!file.endsWith(suffix)) throw new Error(`Expected a ${suffix} page: ${file}`)
    try {
      const source = await readFile(path.join(root, file), 'utf8')
      const page = compileTemplate(source, path.basename(file, suffix))
      await prepareHead(root, file, page, output)
      pages.set(file, page)
      output.set(file, renderDocument(file, page, react, reactDOM))
      const js = file.slice(0, -5) + '.js'
      const { code } = await transform(pageScript(page), {
        sourcefile: file, target: 'es2022', minifyWhitespace: true, legalComments: 'inline'
      })
      output.set(js, code)
    } catch (error) {
      throw new Error(`${file}${error.line ? ':' + error.line : ''}: ${error.message}`, { cause: error })
    }
  }
  validateGraph(pages)
  await Promise.all([...output].map(async ([file, source]) => {
    const dest = path.join(outDir, file)
    await mkdir(path.dirname(dest), { recursive: true })
    await writeFile(dest, source)
  }))
  return [...pages.keys()]
}
