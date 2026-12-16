import JSZip from 'jszip'
import { StudioController } from '../../packages/extras/src/studio/controller'
import { ribbonView } from '../../packages/extras/src/studio/ribbon'
import { studioPlus2 } from '../../packages/extras/src/studio/plus2'
import { studioPlus3 } from '../../packages/extras/src/studio/plus3'
import { Suite } from '../../packages/extras/src/studio/suite'
import { exercise } from './assertions.mjs'

const studio = () => new StudioController('blueprint', () => {}, { createRef: () => ({ current: null }) })
const ids = ['prd', 'tdd', 'arch', 'api', 'db', 'stories', 'test', 'launch']
const cfg = studio().cfg
const steps = cfg.suite.steps.map(id => cfg.options.find(x => x.id === 'doc').choices.find(x => x.id === id))
const generate = (suite, list, ask, options = {}) =>
  suite.run(cfg, 'Group booking', [], { stage: 'mvp' }, 'doc', list, { ask, ...options })

// A real reader and workshop with isolated draft storage. Reject any attempt
// to change unrelated keys rather than clearing all storage in the fixture.
function withEditor(read) {
  const saved = new Map()
  const write = Storage.prototype.setItem
  Storage.prototype.setItem = function (key, value) {
    if (this !== localStorage || !['opendevv.extras.blueprint.prefs', 'opendevv.extras.blueprint.draft', 'opendevv.extras.profile'].includes(key)) {
      throw new Error('Unexpected editor preference')
    }
    if (!saved.has(key)) saved.set(key, this.getItem(key))
    write.call(this, key, value)
  }
  try {
    return read(studio())
  } finally {
    Storage.prototype.setItem = write
    for (const [key, value] of saved) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
  }
}

// Inspect the generated file bytes without opening a download dialog.
async function archive(entries) {
  const suite = new Suite(() => {})
  suite.load(entries)
  const click = HTMLAnchorElement.prototype.click
  let url
  try {
    HTMLAnchorElement.prototype.click = function () {
      url = this.href
      this.remove()
    }
    suite.downloadZip()
  } finally {
    HTMLAnchorElement.prototype.click = click
  }
  if (!url) return []
  try {
    const data = await (await fetch(url)).arrayBuffer()
    const zip = await JSZip.loadAsync(data, { checkCRC32: true })
    return Promise.all(Object.keys(zip.files).sort().map(async path =>
      [path, await zip.file(path).async('string')]))
  } finally {
    URL.revokeObjectURL(url)
  }
}

const docs = [{ id: 'prd', label: 'PRD', text: 'Group booking' }, { id: 'api', label: 'API spec', text: 'GET /groups' }]
const combined = '# PRD\n\nGroup booking\n\n---\n\n# API spec\n\nGET /groups'
const cases = [
  ['Blueprint selects a document and follows its hint', id => withEditor(c => {
    const choices = ribbonView(c).ribbonItems
    choices.find(x => x.key === id)?.onClick()
    const view = ribbonView(c)
    return [choices.length, view.activeKey, view.ribbonTitle, choices.every(x => x.hasHint)]
  }), 'api', 'missing', [9, 'api', 'API spec', true], [9, 'prd', 'PRD', true]],

  ['Blueprint scopes the request to the selected product stage', stage => withEditor(c => {
    const picker = ribbonView(c).restOptions.find(o => o.key === 'stage')
    picker.choices.find(x => x.key === stage)?.onClick()
    const system = cfg.system(c.opts)
    return [picker.choices.map(x => x.label), system.includes('many customers'), system.includes('"Later"')]
  }), 'scale', '', [['MVP', 'Version 1', 'Scale-up'], true, false], [['MVP', 'Version 1', 'Scale-up'], false, true]],

  ['Blueprint passes the first finished document to dependent writers', async available => {
    const suite = new Suite(() => {})
    const contexts = []
    await generate(suite, steps, async ({ prompt }) => {
      contexts.push(prompt.includes('<first_document title="PRD">\nGroup booking\n</first_document>'))
      if (contexts.length === 1 && !available) throw new Error('Offline')
      return { text: 'Group booking' }
    })
    return [suite.docs.map(d => d.id), suite.done, contexts]
  }, true, false, [ids, 8, [false, ...Array(7).fill(true)]], [ids, 7, Array(8).fill(false)]],

  ['Blueprint reader shows writing progress and failed documents', async available => {
    const c = studio()
    const rings = () => studioPlus3(c, { suiteDocs: [{}, {}] }).suiteDocs.map(x => x.ringLabel)
    let writing
    await generate(c.suite, steps.slice(0, 2), async ({ onDelta }) => {
      if (c.suite.done) {
        onDelta('x'.repeat(4500))
        writing = rings()
        if (!available) throw new Error('Offline')
      }
      return { text: 'Done' }
    })
    // The completion notice clears the saved snapshot. Read the persisted
    // states outside that transient notice so unrelated drafts stay intact.
    c.suite.finishedAt = 0
    return [writing, rings()]
  }, true, false,
  [['PRD: written', 'Technical design: 50% written'], ['PRD: written', 'Technical design: written']],
  [['PRD: written', 'Technical design: 50% written'], ['PRD: written', 'Technical design: failed']]],

  ['Blueprint suite archive contains each document and the combined manuscript', archive, docs, [],
    [['blueprint/00-complete-suite.md', combined + '\n'], ['blueprint/01-prd.md', '# PRD\n\nGroup booking\n'],
      ['blueprint/02-api.md', '# API spec\n\nGET /groups\n']], []],

  ['Blueprint revisions retain the prior document for comparison', id => {
    const c = studio()
    c.suite.load(docs)
    c.suite.setText(id, 'Bookings')
    return [c.suite.current.prev ?? '', c.suite.current.text, studioPlus3(c).p3CanCompare]
  }, 'prd', 'missing', ['Group booking', 'Bookings', true], ['', 'Group booking', false]],

  ['Blueprint rewrites a single document or rolls back an interrupted revision', async available => {
    const s = new Suite(() => {})
    await generate(s, steps.slice(0, 2), async ({ prompt, onDelta }) => {
      if (!prompt.includes('Rewrite it: Shorter')) return { text: 'Draft' }
      onDelta('Halfway')
      if (!available) throw new Error('Network lost')
      return { text: 'Short' }
    })
    await s.refineDoc('tdd', 'Shorter', cfg, {}, 'doc')
    return [s.docs[0].text, s.docs[1].text, s.docs[1].prev ?? '', s.running]
  }, true, false, ['Draft', 'Short', 'Draft', false], ['Draft', 'Draft', '', false]],

  ['Blueprint previews a template before applying it', use => withEditor(c => {
    c.input = 'Existing idea'
    studioPlus3(c).p3Templates.find(t => t.key === 'apiprod').onPreview()
    const preview = studioPlus3(c)
    if (use) preview.onP3TplUse()
    else preview.onP3TplClose()
    return [preview.p3TplOpen, preview.p3Tpl.label, c.input === preview.p3Tpl.text, c.opts.doc, studioPlus3(c).p3TplOpen]
  }), true, false, [true, 'API product', true, 'api', false], [true, 'API product', false, 'prd', false]],

  ['Blueprint applies a company profile only when enabled', enabled => withEditor(c => {
    const p = studioPlus3(c)
    p.p3ProfileFields.find(f => f.key === 'company').onInput({ target: { value: 'Orbit' } })
    if (p.p3Profile.on !== enabled) studioPlus3(c).onP3ProfileOn()
    return [c.extraSystem().includes('Company: Orbit'), studioPlus3(c).p3Profile.company]
  }), true, false, [true, 'Orbit'], [false, 'Orbit']],

  ['Blueprint forwards an edited outline only when selected', text => {
    const c = studio()
    const view = studioPlus3(c)
    view.onP3OutlineInput({ target: { value: text } })
    view.onP3UseOutline()
    return [studioPlus3(c).p3HasOutline, c.extraPrompt([]).includes('## Accessibility')]
  }, '## Accessibility', ' ', [true, true], [false, false]],

  ['Blueprint identifies cross-document database and uptime differences', second => {
    const c = studio()
    c.suite.load([{ id: 'prd', label: 'PRD', text: 'PostgreSQL 99.9%' }, { id: 'db', label: 'Database', text: second }])
    return studioPlus2(c).p2Consistency.map(row => row.text)
  }, 'MySQL 99.95%', '', ['database: PRD says Postgres; Database says MySQL', 'uptime: PRD says 99.9%; Database says 99.95%'], []],

  ['Blueprint positions launch milestones on the timeline', text => {
    const c = studio()
    c.addVersion(text, 'Launch plan')
    const view = studioPlus2(c)
    return [view.p2HasMilestones, view.p2Milestones.map(m => [m.name, m.when, m.left])]
  }, '- Preview: Week 1\n- Launch: Week 3', '- Launch: unknown', [true, [['Preview', 'Week 1', '0%'], ['Launch', 'Week 3', '90%']]], [false, []]],

  ['Blueprint adds data retention instructions only on request', extra => {
    const system = cfg.system({ doc: 'db', extra })
    return [system.includes('data retention: what is stored'), system.includes('deletion and export')]
  }, 'retention', 'none', [true, true], [false, false]],

  ['Blueprint resumes two missing documents without rewriting the saved brief', async available => {
    const suite = new Suite(() => {})
    suite.restoreSnapshot(steps.slice(0, 3).map((d, i) => ({ ...d, status: i ? 'stopped' : 'done', text: i ? 'partial' : 'Original' })))
    let peak = 0, active = 0, calls = 0
    await generate(suite, steps.slice(0, 3), async ({ prompt }) => {
      calls++
      peak = Math.max(peak, ++active)
      await Promise.resolve()
      active--
      if (!available) throw new Error('Offline')
      return { text: prompt.includes('Original') ? 'Grounded' : 'Missing' }
    }, { parallel: true, resume: true })
    return [peak, calls, suite.docs.map(d => [d.status, d.text])]
  }, true, false, [2, 2, [['done', 'Original'], ['done', 'Grounded'], ['done', 'Grounded']]],
  [2, 2, [['done', 'Original'], ['failed', ''], ['failed', '']]]],

  ['Blueprint document library links encode the active project', project => {
    const c = studio()
    c.proj.project = project
    const view = studioPlus3(c)
    return [view.p3HasProject, view.p3LibraryHref]
  }, { name: 'Roads & Rail', files: [] }, null,
  [true, 'Extras - Document Library.dc.html?project=Roads%20%26%20Rail'], [false, 'Extras - Document Library.dc.html']],

  ['Blueprint reader restores combined Markdown from recent runs', output => withEditor(c => {
    c.history = [{ id: 'recent', at: Date.now(), data: { action: 'suite', input: 'Booking', opts: {}, output } }]
    c.restore('recent')
    return [c.suite.current?.label ?? '', c.suite.docs.map(d => d.text)]
  }), combined, 'not a suite', ['PRD', ['Group booking', 'GET /groups']], ['', []]],
]

export const run = () => exercise(cases)
