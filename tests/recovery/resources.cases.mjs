import { exercise } from './assertions.mjs'
import { STUDIOS, StudioController } from '../../packages/extras/src/studio'
import { studioExtra } from '../../packages/extras/src/studio/extra'
import { ribbonView } from '../../packages/extras/src/studio/ribbon'
import { DocLibraryController, LIB_TOOLS } from '../../packages/extras/src/library/docLibrary'
import { loadDashboard } from '../../packages/extras/src/review/dashboard'

// Observe the URL of the actual download link and the Blob that backs it,
// without prompting the renderer to save a file or requesting a blob URL.
async function download(click) {
  const create = URL.createObjectURL
  const blobs = new Map()
  let link
  function capture(event) {
    if (event.target instanceof HTMLAnchorElement && event.target.download) {
      event.preventDefault()
      event.stopImmediatePropagation()
      link = event.target
    }
  }
  document.addEventListener('click', capture, true)
  URL.createObjectURL = blob => {
    const url = create.call(URL, blob)
    blobs.set(url, blob)
    return url
  }
  try { click() } finally {
    URL.createObjectURL = create
    document.removeEventListener('click', capture, true)
    for (const url of blobs.keys()) URL.revokeObjectURL(url)
  }
  if (!link) return null
  const blob = blobs.get(link.href)
  return [link.download, blob.type, await blob.text()]
}

// Use a controlled project selection instead of loading the sample workspace.
// Keep one controller through each selection, removal and reattachment cycle.
function insights() {
  return Object.assign(Object.create(StudioController.prototype), {
    cfg: STUDIOS.insights, featureId: 'insights', opts: { pp: 'P7' }, input: '',
    proj: { files: [], view: () => ({}) }, signals: [], signalKey: '', chats: {},
    versions: [], vIndex: -1, history: [], historyQuery: '', ask: '', suite: { docs: [] },
    changed() {}, flash() {},
  })
}

function findings(inspect) {
  const controller = insights()
  return files => {
    controller.proj.files = files
    return inspect(controller.view())
  }
}

const rules = () => findings(view => view.signals.map(signal => signal.key))
const frontend = [{ path: 'View.tsx', text: '<img src="logo.svg" />\n<div onClick={send} />' }]
const server = [{ path: 'server.ts', text: 'fetch("/status")\nconst options = { expiresIn: "45d" }' }]

async function reportExport(text) {
  const controller = insights()
  if (text) controller.addVersion(text, 'Accessibility')
  const file = await download(studioExtra(controller).onDownloadHtml)
  if (!file) return null
  const [name, type, html] = file
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return [/^insights-\d{4}-\d{2}-\d{2}\.html$/.test(name), type, doc.title,
    doc.querySelector('h2')?.textContent, doc.querySelector('code')?.textContent]
}

const guide = {
  id: 'guide/2', at: Date.UTC(2026, 0, 2), title: 'Setup guide',
  data: { input: 'Explain boot', output: '## Startup\nLoad config', action: 'explain', opts: {} },
}
const older = { ...guide, id: 'guide/1', at: Date.UTC(2026, 0, 1), data: { ...guide.data, output: 'Read defaults' } }
const summary = { id: 'check', at: Date.UTC(2026, 0, 3), title: 'Review', data: { output: 'Check startup' } }
const docs = { insights: [summary], whisper: [guide, older] }
const draft = 'opendevv.extras.whisper.draft'

// Check the seeded values *before* cleanup. Otherwise an accidental write to
// a history key would disappear when restoring the renderer's original state.
function library(records, inspect, expectedDraft = null) {
  const entries = LIB_TOOLS.map(tool => ['opendevv.extras.' + tool + '.history', JSON.stringify(records[tool] || [])])
  entries.push(['opendevv.extras.library.tags', '{}'])
  const before = [...entries, [draft]].map(([key]) => [key, localStorage.getItem(key)])
  try {
    for (const [key, value] of entries) localStorage.setItem(key, value)
    localStorage.removeItem(draft)
    const result = inspect(new DocLibraryController(() => {}))
    for (const [key, value] of [...entries, [draft, expectedDraft]]) {
      if (localStorage.getItem(key) !== value) throw new Error('Unexpected value for ' + key)
    }
    return result
  } finally {
    for (const [key, value] of before) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
  }
}

function reuse(records) {
  return library(records, ctl => {
    ctl.view().items.find(item => item.key === 'whisper:guide/2')?.onPreview()
    const href = ctl.view().openHref
    const target = new StudioController('whisper', () => {}, { createRef: () => ({ current: null }) })
    const id = new URL(href, location.href).searchParams.get('restore')
    if (id) target.restore(id)
    return [href, target.input, target.currentText(), target.output?.action || '']
  }, records.whisper ? 'Explain boot' : null)
}

const pull = {
  number: 17, title: 'Update guide', state: 'open', base: { sha: 'c'.repeat(40) }, head: { ref: 'docs', sha: 'a'.repeat(40) },
  html_url: 'https://github.com/shop/catalog/pull/17',
}
const next = { ...pull, head: { ...pull.head, sha: 'b'.repeat(40) } }
const repo = 'shop/catalog'
const green = { total_count: 1, state: 'success' }

// Stub only the GitHub responses. The production loader catches per-PR API
// failures, so verify every request separately, even if the result looks empty.
async function dashboard({ pulls = [pull], checks = green, reviews = [], error = 0, source = repo }) {
  const routes = new Map([['pulls?state=open&sort=updated&direction=desc&per_page=12', error || pulls]])
  if (!error) for (const pr of pulls) {
    routes.set('pulls/' + pr.number, { ...pr, changed_files: 0 })
    routes.set('pulls/' + pr.number + '/files?per_page=100', [])
    routes.set('pulls/' + pr.number + '/reviews?per_page=100', reviews)
    routes.set('commits/' + pr.head.sha + '/status', checks)
  }
  const requests = new Map([...routes].map(([path, response]) => ['https://api.github.com/repos/' + repo + '/' + path, response]))
  const original = window.fetch
  const unexpected = []
  window.fetch = async (url, options) => {
    if (!requests.has(url) || (options.method || 'GET') !== 'GET' || new Headers(options.headers).has('authorization')) {
      unexpected.push(url)
      throw new Error('Unexpected dashboard request')
    }
    const data = requests.get(url)
    requests.delete(url)
    return typeof data === 'number' ? new Response('{}', { status: data }) : new Response(JSON.stringify(data))
  }
  try {
    return await loadDashboard(source, '')
  } finally {
    window.fetch = original
    if (unexpected.length || requests.size) throw new Error('Unexpected or missing requests ' + [...unexpected, ...requests.keys()].join(', '))
  }
}

export async function run() {
  return exercise([
    ['CodeInsights clears static signals when files are detached', findings(v => [v.hasSignals, v.signalsTotal, v.signals.map(s => s.key)]),
      [{ path: 'store.ts', text: 'const x: any = 1\nconsole.log(x)' }], [],
      [true, 2, ['any', 'console']], [false, 0, []]],
    ['CodeInsights flags missing image descriptions and clickable divs', rules(), frontend, [], ['img-alt', 'div-click'], []],
    ['CodeInsights reports unhandled requests and long token lifetimes', rules(), server, [], ['floating-promise', 'long-token'], []],
    ['CodeInsights report catalog selects the requested dashboard', pp => {
      const v = ribbonView({ cfg: STUDIOS.insights, opts: { pp } })
      return [v.ribbonCount, v.ribbonCode, v.ribbonTitle, v.runLabel]
    }, 'P31', '', ['31 dashboards', 'P31', 'JPA / Hibernate', 'Run analysis'], ['31 dashboards', 'P1', 'Bundle analysis', 'Run analysis']],
    ['CodeInsights finding details retain file and line references', findings(v => v.signals.map(s => [s.label, s.count, s.where])),
      [{ path: 'start.ts', text: '\nconsole.log(1)' }, { path: 'end.js', text: 'console.log(2)\nconsole.log(3)' }], [],
      [['console.log left in code', 3, 'start.ts:2, end.js:1']], []],
    ['CodeInsights prioritizes severity then hit count', rules(),
      [{ path: 'List.tsx', text: '<div onClick={go} />\n<img />\n<div onClick={save} />\nconsole.log(1)\nconsole.log(2)\nconsole.log(3)' }],
      [], ['div-click', 'img-alt', 'console'], []],
    ['CodeInsights HTML export preserves report evidence', reportExport,
      '## Accessibility\n\nCheck `View.tsx:2`', '', [true, 'text/html', 'Insights', 'Accessibility', 'View.tsx:2'], null],

    ['Document Library indexes completed runs newest first', records => library(records, ctl => {
      const v = ctl.view()
      return [v.total, v.empty, v.items.map(item => item.key)]
    }), { ...docs, blueprint: [{ ...guide, data: { output: '  ' } }] }, {},
      ['3 saved documents', false, ['insights:check', 'whisper:guide/2', 'whisper:guide/1']], ['0 saved documents', true, []]],
    ['Document Library search combines title request and answer', value => library(docs, ctl => {
      ctl.view().onQ({ target: { value } })
      const v = ctl.view()
      return [v.count, v.items.map(item => item.key)]
    }), 'GUIDE boot config', 'guide boot missing', ['1 shown', ['whisper:guide/2']], ['0 shown', []]],
    ['Document Library distinguishes older runs with the same title', records => library(records, ctl => {
      const titles = ctl.view().items.map(item => item.title)
      ctl.view().items.find(item => item.key === 'whisper:guide/1')?.onPreview()
      return [titles, ctl.view().openText]
    }), { whisper: [older, guide] }, { whisper: [guide] }, [['Setup guide', 'Setup guide'], 'Read defaults'], [['Setup guide'], '']],
    ['Document Library preview opens and clears the selected text', records => library(records, ctl => {
      ctl.view().items[0]?.onPreview()
      const open = ctl.view()
      open.onClose()
      const closed = ctl.view()
      return [open.hasOpen, open.openTitle, open.openText, closed.hasOpen, closed.openText]
    }), { whisper: [guide] }, {}, [true, 'Setup guide', '## Startup\nLoad config', false, ''], [false, '', '', false, '']],
    ['Document Library downloads the original Markdown', records => download(() => library(records, ctl => ctl.view().items[0]?.onDownload())),
      { whisper: [guide] }, {}, ['whisper-2026-01-02.md', 'text/markdown', '## Startup\nLoad config'], null],
    ['Document Library restores the selected run in CodeWhisper', reuse, docs, { insights: [summary] },
      ['Extras%20-%20CodeWhisper.dc.html?restore=guide%2F2', 'Explain boot', '## Startup\nLoad config', 'explain'], ['#', '', '', '']],

    ['PR Dashboard clears rows and merge order for an empty repository', async pulls => {
      const d = await dashboard({ pulls })
      return [d.total, d.rows.map(row => row.number), d.order, d.collisions]
    }, [pull], [], [1, [17], [17], []], [0, [], [], []]],
    ['PR Dashboard reads status from the current head commit', async checks => {
      const first = (await dashboard({})).rows[0]
      const updated = (await dashboard({ pulls: [next], checks })).rows[0]
      return [first.sha, first.ci, updated.sha, updated.ci]
    }, { total_count: 1, state: 'pending' }, 503, [pull.head.sha, 'success', next.head.sha, 'pending'], [pull.head.sha, 'success', next.head.sha, 'none']],
    ['PR Dashboard distinguishes running failed successful and missing checks', async statuses => {
      const values = []
      for (const checks of statuses) {
        const row = (await dashboard({ checks })).rows[0]
        values.push([row.ci, row.reasons])
      }
      return values
    }, ['success', 'pending', 'failure', 'error'].map(state => ({ total_count: 1, state })), [{ total_count: 0, state: 'pending' }, 503],
      [['success', []], ['pending', []], ['failure', ['CI failing']], ['failure', ['CI failing']]], [['none', []], ['none', []]]],
    ['PR Dashboard counts the latest decision per reviewer', async reviews => {
      const row = (await dashboard({ reviews })).rows[0]
      return [row.approved, row.changesRequested, row.reasons]
    }, [{ user: { login: 'first' }, state: 'CHANGES_REQUESTED' }, { user: { login: 'first' }, state: 'APPROVED' },
      { user: { login: 'first' }, state: 'COMMENTED' }, { user: { login: 'second' }, state: 'CHANGES_REQUESTED' }],
      503, [1, 1, ['changes requested']], [0, 0, []]],
    ['PR Dashboard resolves a pull request link and retains its destination', async pulls => {
      const d = await dashboard({ source: pull.html_url, pulls })
      return [d.repo, d.rows.map(row => row.url)]
    }, [pull], [], ['shop/catalog', ['https://github.com/shop/catalog/pull/17']], ['shop/catalog', []]],
    ['PR Dashboard refresh recovers after repository access fails', async error => {
      try {
        const d = await dashboard({ error })
        return [d.repo, d.rows.map(row => row.title)]
      } catch (failure) { return failure.message }
    }, 0, 404, ['shop/catalog', ['Update guide']], 'Repository not found, or it is private: add a token with read access.'],
  ])
}
