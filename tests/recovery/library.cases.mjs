import { exercise } from './assertions.mjs'
import * as catalog from '../../packages/extras/src/library/million'
import * as store from '../../packages/extras/src/library/millionStore'
import { MillionController } from '../../packages/extras/src/library/millionController'
import { t } from '../../packages/extras/src/library/millionView'
import { FRAMEWORKS, compose } from '../../packages/extras/src/library/frameworks'
import * as lab from '../../packages/extras/src/library/labPlus'
import { PromptLabController } from '../../packages/extras/src/library/promptLabController'
import { exportPrompts, fillPlaceholders, importPrompts, loadPrompts, placeholders, savePrompts } from '../../packages/extras/src/library/prompts'

const first = catalog.promptAt(0)
const search = { text: 'security review fastapi' }
const missing = { text: 'zzunavailablezz' }
const filters = { text: '', stack: 'Go', output: 'a unified diff' }
const fields = ['project name', 'paste code, files or details', 'current behaviour']
const headings = text => Array.from(text.matchAll(/^## (.+)$/gm), m => m[1])
const labels = items => items.map(i => i.label)
const keys = items => items.map(i => i.key)
const input = value => ({ target: { value } })

// Supply an in-memory selection without navigating the host or opening a provider.
function browser(query = {}, open = null) {
  const c = new MillionController(() => {})
  c.st = { ...c.st, usage: {}, prefs: { ...c.st.prefs, language: 'English', variant: 'full', framework: '', sort: 'relevance' } }
  c.q = { text: '', role: null, category: null, pack: null, stack: null, output: null, ...query }
  c.open = open
  return c
}

function importCollection(text) {
  try {
    return store.parseCollection(text, catalog.TOTAL)
  } catch (error) {
    return error.message
  }
}

function used(numbers) {
  const state = numbers.reduce((s, n) => store.countUse(s, n, n === 1 ? 'copies' : 'sends', n === 1 ? 'Reviewer' : 'Writer'), { usage: {} })
  return store.usageStats(state)
}

const catalogChecks = [
  // Public numbers are one-based. The first expansion must never change earlier links.

  ['Stable prompt numbers across catalogue extensions', indices => indices.map(index => {
    const { role, task, stack, output } = catalog.promptAt(index)
    return catalog.indexOf(catalog.ALL_ROLES.indexOf(role), catalog.ALL_TASKS.indexOf(task),
      catalog.ALL_STACKS.indexOf(stack), catalog.ALL_OUTPUTS.indexOf(output))
  }), [0, 1199999, 1200000, 2775000, 3825000, 4425000, 4724999], [-1, 4725000],
  [0, 1199999, 1200000, 2775000, 3825000, 4425000, 4724999], [4724999, 0]],

  ['Original role and task combinations', q => catalog.narrow(q).parts[0]?.count ?? 0,
    { text: '' }, missing, 40 * 60 * 25 * 20, 0],

  ['Catalogue search completion', text => labels(browser({ text }).view().suggestions),
    'review kuber', '#123', ['Kubernetes'], []],

  ['Catalogue category selection', category => labels(browser({ category }).view().categories.filter(c => c.pressed)),
    'Debugging', null, ['Debugging'], ['All']],

  ['Catalogue partial stack suggestions', text => labels(browser({ text }).view().suggestions),
    'fasta', 'f', ['Python + FastAPI'], []],

  ['Similar prompts use alternate stacks or tasks', limit => catalog.related(first, limit).map(p => p.index),
    6, 0, [20, 40, 60, 500, 1000, 1500], []],

  ['Catalogue active filters', q => {
    const v = browser(q).view()
    return [v.isFiltered, v.stackValue, v.outputValue, v.countValue]
  }, filters, {}, [true, 'Go', 'a unified diff', 5400], [false, '', '', 4725000]],

  ['Stack and output appear on every result', q => [...new Set(browser(q).view().results.map(p => p.stack + '/' + p.output))],
    filters, { ...filters, output: 'Unavailable format' }, ['Go/a unified diff'], []],

  ['Empty catalogue offers only useful filter changes', q => labels(browser(q).view().relax),
    { ...filters, ...missing }, {}, ['Drop the search words → 5,400'], []],

  ['Catalogue variable fields', p => labels(browser({}, p).view().fields), first, null, fields, []],

  ['Fill repeated variables without erasing empty fields', values => fillPlaceholders('Test [file] in [repo] and inspect [file]', values),
    { file: 'login.js', repo: '  ' }, {}, 'Test login.js in [repo] and inspect login.js', 'Test [file] in [repo] and inspect [file]'],

  ['Prompt drawer exposes text and variable controls', p => {
    const v = browser({}, p).view()
    return [v.isOpen, v.openText.includes('## Constraints'), v.fields.length, v.variants.length, v.languages.length, v.frameworks.length]
  }, first, null, [true, true, 3, 5, 11, 11], [false, false, 0, 5, 11, 11]],

  ['Clearing a remix restores the filled prompt', text => {
    const c = browser({}, first)
    c.values = { 'project name': 'Portal' }
    c.remix = text
    const selected = c.current()
    c.view().onClearRemix()
    return [selected.startsWith('Revised'), c.current().includes('Project: Portal')]
  }, 'Revised draft', '', [true, true], [false, true]],

  ['Local prompt styles and available remix actions', p => {
    const v = browser({}, p).view()
    return [keys(v.remixKinds), v.isOpen && ['short', 'strict', 'junior', 'agent'].map((variant, i) =>
      [/^Context:/m, /Cite file:line/, /define terms/, /\[allowed paths\]/][i].test(catalog.promptText(p, { variant })))]
  }, first, null, [['sharper', 'shorter', 'stricter', 'junior', 'agent'], [true, true, true, true]],
  [['sharper', 'shorter', 'stricter', 'junior', 'agent'], false]],

  ['Remix history keeps the newest ten drafts', versions => {
    const state = versions.reduce((s, v) => store.pushRemix(s, 1, 'strict', String(v)), { remixes: {} })
    return (state.remixes[1] || []).map(r => r.text)
  }, Array.from({ length: 12 }, (_, i) => i), [], ['11', '10', '9', '8', '7', '6', '5', '4', '3', '2'], []],

  ['Role totals ignore the active role only', q => {
    const counts = catalog.roleCounts(q)
    return [counts.size, counts.get(first.role) || 0, [...counts.values()].reduce((a, b) => a + b, 0)]
  }, { ...filters, role: first.role }, missing, [60, 90, 5400], [0, 0, 0]],

  ['Recently opened prompts keep thirty distinct numbers', numbers => {
    const { recent } = numbers.reduce((s, n) => store.touchRecent(s, n), { recent: [] })
    return [recent.length, recent[0]?.n ?? null, recent.at(-1)?.n ?? null]
  }, [...Array.from({ length: 31 }, (_, i) => i + 1), 7], [], [30, 7, 2], [0, null, null]],

  ['Prompt export menu and chat targets', menu => {
    const c = browser({}, first)
    c.menu = menu
    const v = c.view()
    return [v.exportOpen, v.openInOpen, v.openIn.length]
  }, 'export', '', [true, false, 7], [false, false, 7]],

  ['Prompt count follows successive queries', texts => texts.map(text => browser({ text }).view().liveCount),
    ['security', 'security review fastapi'], [missing.text], ['23,625 prompts match', '64 prompts match'], ['0 prompts match']],

  ['Catalogue favourites can be toggled independently', favourites => store.toggleFavourite({ favourites }, 7).favourites,
    [1, 7], [], [1], [7]],

  ['Prompt card density', density => {
    const c = browser()
    c.st.prefs.density = density
    const { compact, densityLabel, cardGap } = c.view()
    return [compact, densityLabel, cardGap]
  }, 'compact', 'comfortable', [true, 'Comfortable', '5px'], [false, 'Compact', '8px']],

  ['Starred cards and drawer agree with the favourites list', favourites => {
    const c = browser({}, first)
    c.library = 'favourites'
    c.st.favourites = favourites
    const v = c.view()
    return [v.favLabel, v.results.map(r => [r.num, r.starLabel])]
  }, [1], [], ['★ Favourite', [['#1', 'Remove from favourites']]], ['☆ Favourite', []]],

  ['Catalogue dimensions and original boundary', q => {
    const n = catalog.narrow(q)
    return [n.roles.length, n.tasks.length, n.stacks.length, n.outputs.length, n.count, catalog.promptAt(1199999).role]
  }, { text: '' }, missing, [60, 90, 35, 25, 4725000, 'Release manager'], [0, 0, 0, 0, 0, 'Release manager']],

  ['Grid and list cannot both be active', mode => {
    const c = browser()
    c.st.prefs.view = mode
    const v = c.view()
    return [v.isGrid, v.isList, keys(v.views.filter(i => i.pressed))]
  }, 'list', 'grid', [false, true, ['list']], [true, false, ['grid']]],

  ['Catalogue search synonyms', text => catalog.queryWords(text).words, 'pg k8s ts e2e', '',
    ['postgresql', 'kubernetes', 'typescript', 'end-to-end'], []],

  ['Prompt quality reflects the verification step', index => catalog.qualityOf(catalog.promptAt(index)),
    4724999, 0, { score: 85, notes: [] }, { score: 60, notes: ['Output format is open', 'No verification step'] }],

  ['Prompt quality explanation in the drawer', p => browser({}, p).view().openQuality,
    first, null, 'Quality 60/100 · Output format is open, No verification step', ''],

  ['Catalogue sorting respects the loaded selection', favourites => ['relevance', 'number', 'quality'].map(sort => {
    const c = browser()
    c.library = 'favourites'
    c.st.favourites = favourites
    c.st.prefs.sort = sort
    return keys(c.view().results)
  }), [1200000, 1, 4725000], [], [['1199999', '0', '4724999'], ['0', '1199999', '4724999'], ['4724999', '1199999', '0']], [[], [], []]],

  ['Framework selection changes the prompt layout', framework => headings(catalog.promptText(first, { framework })),
    'rtf', 'retired', ['Role', 'Task', 'Format'], ['Goal', 'Context', 'Constraints', 'Steps', 'Output', 'Done when']],

  ['Prompt title highlights include matching words only', q => browser(q).view().results[0].titleSegs.filter(s => s.bg !== 'transparent').map(s => s.text),
    search, { text: '' }, ['Review'], []],

  ['Narrowing preserves the role and stack product', role => catalog.narrow({ text: '', role, stack: 'Go' }).count,
    first.role, 'Missing role', 90 * 25, 0],

  ['Pages crossing a numbering boundary never repeat', q => {
    const list = [...catalog.page(q, 1199998, 2), ...catalog.page(q, 1200000, 2)]
    return [list.length, new Set(list.map(p => p.index)).size, list.map(p => p.index)]
  }, { text: '' }, missing, [4, 4, [1199499, 1199999, 1200000, 1200875]], [0, 0, []]],

  ['Placeholder names are ordered and unique', body => placeholders(body),
    '[file] [file] [test suite] [x]', '[two\nlines]', ['file', 'test suite'], []],

  ['Prompt drawer suggests a model for review', p => browser({}, p).view().openHint,
    catalog.promptAt(6000), null, 'Use a long-context model and paste the whole files.', ''],

  ['Prompt collection Markdown round trip', items => importCollection(store.collectionMarkdown({ name: 'Release' }, items)),
    [{ n: 12345, title: 'Check', meta: 'Review', text: 'Check the release.' }], [],
    { name: 'Release', items: [12345] }, 'No "## #123" prompt headings found. Export a collection from this page to see the format.'],

  ['Only the selected collection gains a prompt', id => {
    const s = { collections: [{ id: 'one', items: [1] }, { id: 'two', items: [] }] }
    return store.toggleInCollection(s, id, 2).collections.map(c => c.items)
  }, 'one', 'unknown', [[1, 2], []], [[1], []]],

  ['Markdown export includes the numbered section and full prompt', items => {
    const md = store.collectionMarkdown({ name: 'Tests' }, items)
    return [md.includes('## #12,345 Review'), md.includes('Full instructions')]
  }, [{ n: 12345, title: 'Review', meta: 'Review', text: 'Full instructions' }], [], [true, true], [false, false]],

  ['Collection import rejects unavailable numbers', importCollection,
    '{"name":"Login","items":[1,0,4725000,4725001]}', '{"items":[0,1.5]}',
    { name: 'Login', items: [1, 4725000] }, 'The file has no prompt numbers.'],

  ['Catalogue shortcuts leave editors alone', target => {
    const c = browser()
    const result = ['j', 'j', 'k'].map(key => c.key({ key, target }, 2))
    return [result, c.focusIdx]
  }, null, { tagName: 'INPUT' }, [[true, true, true], 0], [[false, false, false], -1]],

  ['Domain packs return correctly tagged tasks', ids => ids.map(pack => {
    const q = { text: '', pack }
    return [catalog.narrow(q).count, catalog.page(q, 0, 1)[0]?.task.pack || null]
  }), ['security', 'data', 'mobile', 'ml'], ['retired'], [[49000, 'security'], [42875, 'data'], [42000, 'mobile'], [49000, 'ml']], [[0, null]]],

  ['Accessible count and visible result count agree', q => {
    const v = browser(q).view()
    return [v.countLabel, v.liveCount]
  }, search, missing, ['64 of 4,725,000 prompts', '64 prompts match'], ['0 of 4,725,000 prompts', '0 prompts match']],

  ['Category chip counts respect search results', q => browser(q).view().categories.slice(0, 3).map(c => c.count),
    filters, missing, ['5,400', '1,080', '420'], ['0', '0', '0']],

  ['Page requests stay inside catalogue bounds', offset => catalog.page(filters, offset, 3).map(p => p.index),
    5399, -1, [3824377], []],

  ['Catalogue search reaches the extended catalogue', q => catalog.page(q, 60, 5).map(p => p.index),
    search, missing, [3699194, 3700069, 3708819, 3712319], []],

  ['Typo correction explains the original query', text => catalog.queryWords(text).corrected,
    'secuirty', missing.text, [{ from: 'secuirty', to: 'security' }], []],

  ['FastAPI security review results', q => {
    const items = catalog.page(q, 0, 70)
    return [items.length, [...new Set(items.map(p => p.stack))], items.some(p => p.task.title === 'Run a security review')]
  }, search, missing, [64, ['Python + FastAPI'], true], [0, [], false]],

  ['Empty catalogue results preserve the original search', q => {
    const v = browser(q).view()
    return [v.query, v.noResults, v.hasResults, v.results.length]
  }, search, missing, [search.text, false, true, 48], [missing.text, true, false, 0]],

  ['Daily prompt follows local midnight', day => [0, 23].map(hour => catalog.promptOfTheDay(new Date(2026, 1, day, hour)).index),
    1, 2, [3864085, 3864085], [2849846, 2849846]],

  ['Prompt cards retain their public numbers', q => browser(q).view().results.slice(0, 2).map(r => r.num),
    search, missing, ['#246,160', '#246,660'], []],

  ['Full prompt has checks and context', variant => headings(catalog.promptText(first, { variant })),
    'full', 'short', ['Goal', 'Context', 'Constraints', 'Steps', 'Output', 'Done when'], []],

  ['Original prompt layouts follow framework field order', frameworks => frameworks.map(framework =>
    headings(catalog.promptText(first, { framework })).join('/')),
  ['rtf', 'costar', 'risen', 'craft', 'race', 'rice', 'crispe', 'bab'], [],
  ['Role/Task/Format', 'Context/Objective/Style/Tone/Audience/Response', 'Role/Instructions/Steps/End goal/Narrowing',
    'Context/Role/Action/Format/Target', 'Role/Action/Context/Expectation', 'Role/Instructions/Context/Examples',
    'Capacity and role/Insight/Statement/Personality/Experiment', 'Before/After/Bridge'], []],

  ['Prompt language controls headings and response instructions', language => {
    const text = catalog.promptText(first, { language })
    return [headings(text)[0], text.includes('Write your answer in Spanish.'), catalog.LANGUAGES.length]
  }, 'Spanish', '', ['Objetivo', true, 11], ['Goal', false, 11]],

  ['Repeating a prompt rating clears just that rating', ratings => store.rate({ ratings }, 7, -1).ratings,
    { 1: 1, 7: -1 }, {}, { 1: 1 }, { 7: -1 }],

  ['Known prompt combinations survive repeated lookups', index => {
    const a = catalog.promptAt(index)
    return [a.role, a.task.title, catalog.promptText(a) === catalog.promptText(catalog.promptAt(index))]
  }, 1199999, 0, ['Release manager', 'Improve app performance', true], ['Staff software engineer', 'Implement a feature from a spec', true]],

  ['Prompt drawer values reach the selected text', value => {
    const c = browser({}, first)
    c.view().fields[0].onInput(input(value))
    return c.current().match(/^Project: (.+)$/m)[1]
  }, 'Portal', '', 'Portal', '[project name]'],

  ['Structure chip labels match full prompt sections', p => {
    const v = browser({}, p).view()
    return v.isOpen && labels(v.structure)
  }, first, null, ['Role', 'Goal', 'Context', 'Constraints', 'Steps', 'Output', 'Done when'], false],

  ['Split prompts separate constraints from task details', indices => indices.map(index => {
    const { system, user } = catalog.splitSystemUser(catalog.promptAt(index))
    return [system.includes('Rules:'), system.includes('Steps:'), user.includes('Steps:'), user.includes('[project name]')]
  }), [0], [], [[true, false, true, true]], []],

  ['Prompt token estimate follows selected text', remix => {
    const c = browser({}, first)
    c.remix = remix
    return c.view().openTokens
  }, 'Change login', '', '~3 tokens', '~228 tokens'],

  ['Closed prompt has no stale token count', p => browser({}, p).view().openTokens, first, null, '~228 tokens', ''],

  ['Workspace rule export keeps headings under its title', body => {
    const text = catalog.asAgentsSection(first, body)
    return [headings(text), text.includes('### Goal\nLogin')]
  }, '## Goal\nLogin', '', [['Implement a feature from a spec (React + TypeScript)'], true], [['Implement a feature from a spec (React + TypeScript)'], false]],

  ['Combined stack and output filters match the catalogue product', q => catalog.narrow(q).count,
    filters, { ...filters, stack: 'Missing' }, 60 * 90, 0],

  ['Cursor rule exports leave automatic application off', body => {
    const file = catalog.asCursorRule(first, body)
    return [file.name, file.text.includes('alwaysApply: false'), file.text.includes('Check login')]
  }, 'Check login', '', ['implement-a-feature-from-a-spec.mdc', true, true], ['implement-a-feature-from-a-spec.mdc', true, false]],

  ['Local usage totals combine distinct prompts', numbers => used(numbers).total, [1, 1, 2], [], 3, 0],

  ['Command export substitutes the argument slot', body => {
    const file = catalog.asSlashCommand(first, body)
    return [file.name, file.text.includes('$ARGUMENTS'), file.text.includes('[paste code, files or details]')]
  }, 'Inspect [paste code, files or details]', '', ['implement-a-feature-from-a-spec.md', true, false], ['implement-a-feature-from-a-spec.md', false, false]],

  ['Local usage statistics group prompts by role', used, [2, 1, 1], [],
    { total: 3, prompts: 2, roles: [{ role: 'Reviewer', n: 2 }, { role: 'Writer', n: 1 }] }, { total: 0, prompts: 0, roles: [] }],

  ['Role band shows counts for the other filters', q => browser(q).view().roles.slice(0, 2).map(r => r.count),
    filters, missing, ['5,400', '90'], ['0', '0']],

  ['Role counts sum to the filtered result count', q => [...catalog.roleCounts(q).values()].reduce((a, b) => a + b, 0),
    search, missing, 64, 0],

  ['Placeholder onboarding is hidden once acknowledged', hintSeen => {
    const c = browser({}, first)
    c.st.hintSeen = hintSeen
    return c.view().showHint
  }, false, true, true, false],

  ['Role selection changes the catalogue mascot', role => browser({ role }).view().robot,
    'Security engineer', null, 'bot-reviewer', 'bot-librarian'],

  ['Prompt catalogue retry restores a valid query', text => {
    const c = browser({ text })
    const v = c.view()
    if (v.failed) v.onRetry()
    return [v.failed, c.view().failed, c.view().countValue]
  }, search.text, null, [false, false, 64], [true, false, 4725000]],

  ['Task tags disappear for unavailable searches', q => browser(q).view().tags.length, search, missing, 16, 0],

  ['Agent instructions preserve nested headings', body => catalog.asAgentsSection(first, body).includes('### Constraints\nNo dependencies'),
    '## Constraints\nNo dependencies', '', true, false],

  ['Usage chart bar sizes reflect the most used role', numbers => {
    const c = browser()
    c.st = numbers.reduce((s, n) => store.countUse(s, n, 'saves', n === 1 ? 'Reviewer' : 'Writer'), c.st)
    return c.view().statRoles.map(r => [r.label, r.n, r.w])
  }, [1, 2, 1], [], [['Reviewer', '2', '100%'], ['Writer', '1', '50%']], []],

  ['Catalogue UI keys fall back to their spelling', t, 'empty', 'missing.key', 'No prompt matches every word and filter.', 'missing.key'],
]

const promptKey = 'opendevv.extras.prompts'
const expertKey = 'opendevv.extras.lab.experts'
const brief = { title: 'Review sign-in', body: 'Review [file]', category: 'Review', tags: ['login'], author: 'Team' }
const review = {
  ...brief, id: 'review', createdAt: 1, updatedAt: 3, uses: 1, favorite: true, source: 'lab', folder: 'Portal',
}
const docs = {
  id: 'docs', title: 'Document the API', body: 'Explain [endpoint]', category: 'Docs', tags: ['api'],
  createdAt: 1, updatedAt: 2, uses: 3, favorite: false, source: 'lab',
}
const prompts = [review, docs]
const event = key => ({ key, target: null })
const framework = id => FRAMEWORKS.find(f => f.id === id)
const savedDraft = c => {
  const card = c.view().cards[0]
  if (card) card.onOpen()
  return c.view()
}

// Use the real storage adapters in an isolated host profile. Restore only the
// touched library keys and URL, including when a controller assertion fails.
async function withLibrary(read) {
  const previous = [promptKey, expertKey, store.STORE_KEY].map(key => [key, localStorage.getItem(key)])
  const url = location.href
  const state = globalThis.history?.state
  try {
    for (const [key] of previous) localStorage.removeItem(key)
    return await read()
  } finally {
    for (const [key, value] of previous) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
    if (url !== location.href) history.replaceState(state, '', url)
  }
}

function inLab(read, initial = prompts) {
  return data => withLibrary(() => {
    if (initial) savePrompts(initial)
    const c = new PromptLabController(() => {}, { createRef: () => ({ current: null }) })
    return read(c, data)
  })
}

const interactiveCatalogChecks = [

  ['Catalogue appends results without moving the first page', q => {
    const c = browser(q)
    const v = c.view()
    const initial = keys(v.results)
    v.onMore()
    const after = c.view()
    return [initial.length, after.results.length, after.hasMore, initial.every((k, i) => after.results[i].key === k)]
  }, search, missing, [48, 64, false, true], [0, 0, false, true]],

  ['Catalogue back to top becomes available after loading more', q => {
    const c = browser(q)
    const v = c.view()
    v.onMore()
    return [v.showTop, c.view().showTop]
  }, search, missing, [false, true], [false, false]],

  ['Catalogue Enter opens only valid public numbers', text => withLibrary(() => {
    const c = browser({ text })
    c.view().onQueryKey({ key: 'Enter', preventDefault() {} })
    return [c.view().openNum, c.st.recent.length]
  }), '#1,200,000', '#4,725,001', ['#1,200,000', 1], ['', 0]],

  ['Catalogue filter reset optionally preserves search text', all => withLibrary(() => {
    const c = browser({ ...filters, text: 'review' })
    c.reset(all)
    return [c.q.text, c.q.stack, c.q.output]
  }), false, true, ['review', null, null], ['', null, null]],

  ['Saving a catalogue prompt sends the filled version to My Prompts', p => withLibrary(() => {
    savePrompts([])
    const c = browser({}, p)
    c.values = { 'project name': 'Portal' }
    c.saveToLab()
    return loadPrompts().map(item => [item.source, item.body.includes('Project: Portal')])
  }), first, null, [['million', true]], []],

  ['Surprise respects combined filters', q => withLibrary(() => {
    const c = browser(q)
    c.surprise()
    return c.open ? [c.open.stack, c.open.output] : c.flash
  }), filters, missing, ['Go', 'a unified diff'], 'Nothing matches the filters. Reset them first.'],

  ['Daily card opens the advertised prompt', available => withLibrary(() => {
    const c = browser()
    const v = c.view()
    if (available) v.onPotd()
    return [c.view().openNum === v.potdNum, c.view().openTitle === v.potdTitle]
  }), true, false, [true, true], [false, false]],

  ['Invalid catalogue state offers retry', text => {
    const c = browser({ text })
    const v = c.view()
    const retryable = typeof v.onRetry === 'function'
    if (retryable) v.onRetry()
    return [v.failed, retryable, c.view().hasResults]
  }, 'review', {}, [false, false, true], [true, true, true]],
]

const promptChecks = [

  ['Prompt Lab opens each workspace tab', ids => withLibrary(() => ids.map(id => {
    savePrompts([])
    const c = new PromptLabController(() => {}, { createRef: () => ({ current: null }) }, id)
    return keys(c.view().tabs.filter(t => t.on))
  })), ['my-prompts', 'expert-network', 'framework-builder'], ['missing'],
  [['my-prompts'], ['expert-network'], ['framework-builder']], [['my-prompts']]],

  ['Prompt Lab tab labels and active panel', inLab((c, active) => {
    c.view().tabs[active].onClick()
    const v = c.view()
    return [labels(v.tabs), v.isPrompts, v.isNetwork, v.isBuilder]
  }), 2, 0, [['My Prompts', 'Expert Network', 'Framework Builder'], false, false, true],
  [['My Prompts', 'Expert Network', 'Framework Builder'], true, false, false]],

  ['Prompt Lab search survives tab changes', inLab((c, query) => {
    c.view().onSearch(input(query))
    for (const tab of [1, 2, 0]) c.view().tabs[tab].onClick()
    return [c.view().search, keys(c.view().cards)]
  }), 'login', 'unknown', ['login', ['review']], ['unknown', []]],

  ['New prompt stays editable by its original identifier', inLab((c, title) => {
    c.view().onNew()
    c.view().onDraftTitle(input(title))
    c.view().onDraftBody(input('Original'))
    c.view().onDraftSave()
    const saved = loadPrompts()[0]
    if (!saved) return [c.view().hasDraft, c.view().flash]
    c.view().cards[0].onOpen()
    c.view().onDraftBody(input('Edited'))
    c.view().onDraftSave()
    const list = loadPrompts()
    return [Boolean(saved.id), list.length, list[0].id === saved.id, list[0].body, list[0].versions[0].body]
  }, []), 'Login', '  ', [true, 1, true, 'Edited', 'Original'], [true, 'Add a title and a prompt first']],

  ['Prompt Lab cards show category, favourites and uses', inLab((c, text) => {
    c.view().onSearch(input(text))
    return c.view().cards.map(card => [card.category, card.star, card.meta.split(' · ')[0]])
  }), 'login', 'missing', [['Review', '★', '1 uses']], []],

  ['Inline editor guards missing body text', inLab((c, body) => {
    savedDraft(c).onDraftBody(input(body))
    c.view().onDraftSave()
    return [c.view().hasDraft, loadPrompts()[0].body]
  }), 'Check retries', '', [false, 'Check retries'], [true, 'Review [file]']],

  ['Prompt drawer displays the selected card details', inLab((c, query) => {
    c.view().onSearch(input(query))
    const v = savedDraft(c)
    return [v.hasDraft, v.draftTitle, v.draftBody, v.draftTags]
  }), 'login', 'missing', [true, 'Review sign-in', 'Review [file]', 'login'], [false, '', '', '']],

  ['Prompt Lab exposes one field per variable', inLab((c, body) => {
    savedDraft(c).onDraftBody(input(body))
    c.view().vars[0]?.onInput(input('login.js'))
    return c.view().vars.map(v => [v.label, v.value])
  }), '[file] and [file] in [repo]', 'No inputs', [['file', 'login.js'], ['repo', '']], []],

  ['Prompt lint flags missing targets and instructions', body => lab.lintPrompt(body).map(i => i.id),
    'Improve it.', ' ', ['vague', 'format', 'context', 'constraints'], ['empty']],

  ['Core frameworks accept labelled input', ids => ids.map(id => {
    const fw = framework(id)
    return fw ? compose(fw, { [fw.fields[0].key]: 'Login' }) : null
  }), ['rtf', 'costar', 'risen', 'craft', 'race', 'rice', 'crispe', 'bab'], ['missing'],
  ['## Role\nLogin', '## Context\nLogin', '## Role\nLogin', '## Context\nLogin', '## Role\nLogin',
    '## Role\nLogin', '## Capacity and role\nLogin', '## Before\nLogin'], [null]],

  ['Prompt tests require expected traits', inLab((c, expected) => {
    const v = savedDraft(c)
    v.onNewInput(input('  login.js  '))
    v.onNewExpect(input(expected))
    v.onAddTest()
    return c.view().tests.map(t => [t.input, t.expect, t.verdict])
  }), '  reports duplicate requests ', ' ', [['login.js', 'reports duplicate requests', 'Not run']], []],

  ['Prompt lint distinguishes a request with explicit constraints', body => lab.lintPrompt(body).map(i => i.id),
    'Review [file]. Keep the API. Return a diff.', 'This needs improvement. Fix it.',
    [], ['vague', 'format', 'context', 'constraints', 'pronoun']],

  ['Prompt Lab estimates tokens using filled variables', inLab((c, value) => {
    savedDraft(c).vars[0].onInput(input(value))
    return c.view().tokenLine
  }), 'a'.repeat(100), '', '~27 tokens', '~4 tokens'],

  ['Duplicated prompt has its own identity', inLab((c, query) => {
    c.view().onSearch(input(query))
    savedDraft(c).onDraftDuplicate()
    const list = loadPrompts()
    return [list.length, list[0].title, new Set(list.map(p => p.id)).size]
  }), 'login', 'missing', [3, 'Review sign-in (copy)', 3], [2, 'Review sign-in', 2]],

  ['Share links keep Unicode and reject malformed input', p => lab.readShare(p ? lab.shareLink(p) : '#prompt=bad'),
    { ...review, title: 'Review résumé' }, null, { ...brief, title: 'Review résumé' }, null],

  ['Output format belongs to its prompt', inLab((c, text) => {
    savedDraft(c).onFormat(input(text))
    return [c.view().format, loadPrompts()[1].format ?? null]
  }), 'Diff', '', ['Diff', null], ['', null]],

  ['Example output survives drawer reopening', inLab((c, text) => {
    savedDraft(c).onExample(input(text))
    c.view().onDraftClose()
    return savedDraft(c).example
  }), 'GET /api/me', '', 'GET /api/me', ''],

  ['Create edit and delete a prompt without touching siblings', inLab((c, title) => {
    c.key(event('n'))
    c.view().onDraftTitle(input(title))
    c.view().onDraftBody(input('Check'))
    c.view().onDraftSave()
    if (c.view().hasDraft) return [c.flash, loadPrompts().length]
    savedDraft(c).onDraftBody(input('Check twice'))
    c.view().onDraftSave()
    const edited = loadPrompts()[0].body
    savedDraft(c).onDraftDelete()
    return [edited, loadPrompts().map(p => p.id)]
  }), 'Verify', '', ['Check twice', ['review', 'docs']], ['Add a title and a prompt first', 2]],

  ['Quality trend groups only scored runs by version', runs => lab.qualityTrend({ runs }),
    [{ version: 3, score: 1 }, { version: 1, score: 5 }, { version: 3, score: 4 }], [{ version: 1, score: null }],
    [{ version: 1, avg: 5, n: 1 }, { version: 3, avg: 2.5, n: 2 }], []],

  ['Prompt folder selection narrows matching cards', inLab((c, folder) => {
    c.plus.folder = folder
    return keys(c.view().cards)
  }), 'Portal', 'Removed', ['review'], []],

  ['Prompt folders populate filter chips after assignment', inLab((c, text) => {
    savedDraft(c).onPFolder(input(text))
    const v = c.view()
    return [v.hasFolders, labels(v.folders)]
  }), 'Sales', '', [true, ['All folders', 'Sales']], [false, ['All folders']]],

  ['Bulk export retains the chosen prompt subset', inLab((c, ids) => {
    c.view().onSelectMode()
    for (const card of c.view().cards) if (ids.includes(card.key)) card.onPick()
    return JSON.parse(exportPrompts(c.plus.selection())).prompts.map(p => p.title)
  }), ['docs'], [], ['Document the API'], ['Review sign-in', 'Document the API']],

  ['Undo restores the deleted prompt and its original position', inLab((c, query) => {
    c.view().onSearch(input(query))
    savedDraft(c).onDraftDelete()
    const n = loadPrompts().length
    c.view().onUndo()
    return [n, loadPrompts().map(p => p.id), c.view().canUndo]
  }), 'login', 'missing', [1, ['review', 'docs'], false], [2, ['review', 'docs'], false]],

  ['Prompt JSON exports are versioned', list => {
    const data = JSON.parse(exportPrompts(list))
    return [data.kind, data.version, data.prompts.map(p => p.id)]
  }, prompts, [], ['opendevv.prompts', 1, ['review', 'docs']], ['opendevv.prompts', 1, []]],

  ['Team bundle fills missing authors and excludes run history', list => {
    const data = JSON.parse(lab.teamBundle(list, 'Portal', 'Reviewer'))
    return [data.team, data.author, data.prompts.map(p => [p.author, p.runs])]
  }, [{ ...review, runs: [{ output: 'Private' }] }, docs], [],
  ['Portal', 'Reviewer', [['Team', []], ['Reviewer', []]]], ['Portal', 'Reviewer', []]],

  ['Prompt cost estimates show cheapest model classes first', tokens => {
    const rows = lab.costTable(tokens, 0)
    const costs = rows.map(r => r.cost.startsWith('<') ? 0 : Number(r.cost.slice(1)))
    return [new Set(rows.map(r => r.model)).size, costs.every((cost, i) => !i || cost >= costs[i - 1]), costs.some(c => c > 0)]
  }, 1000000, 0, [8, true, true], [8, true, false]],

  ['Expert network highlights only the hovered domains', inLab((c, hover) => {
    const expert = c.view().netExperts.find(e => e.key === hover)
    expert?.onEnter()
    const v = c.view()
    return [v.netEdges.filter(e => e.hot).length, labels(v.netDomains), v.selExpert.label]
  }), 'backend', 'missing', [4, ['apis', 'data models', 'scaling', 'reliability'], 'Frontend Staff Engineer'],
  [4, ['react', 'performance', 'accessibility', 'design systems'], 'Frontend Staff Engineer']],

  ['Expert network has one spoke per expert', inLab((c, hover) => {
    c.hoverExpert = hover
    const v = c.view()
    const spokes = v.netEdges.filter(e => !e.hot)
    return [spokes.length, v.netExperts.every(n => spokes.some(e => e.key === 'you>' + n.key)),
      v.netEdges.filter(e => e.hot)[0].key.split('>')[0]]
  }), 'backend', null, [12, true, 'backend'], [12, true, 'frontend']],

  ['Expert selection updates the chat destination', inLab((c, id) => {
    c.view().netExperts.find(e => e.key === id)?.onClick()
    return c.view().selExpert.chatUrl
  }), 'backend', 'missing', 'Extras - Experts Chat.dc.html?expert=backend', 'Extras - Experts Chat.dc.html?expert=frontend'],

  ['Starter prompts follow the searched expert', inLab((c, q) => {
    c.view().onExpertQuery(input(q))
    return c.view().expertList.map(e => [e.key, e.starters.length])
  }), 'QA Lead', 'missing', [['qa', 3]], []],

  ['Custom expert blank name cannot create an entry', inLab((c, name) => {
    const v = c.view()
    v.onCustomNew()
    v.onCLabel(input(name))
    v.onCBlurb(input('API reliability'))
    v.onCSystem(input('Review latency'))
    v.onCustomSave()
    return lab.allExperts().filter(e => e.custom).map(e => [e.label, e.system, e.starters.length])
  }), 'API Lead', ' ', [['API Lead', 'Review latency', 3]], []],

  ['Expert edits save or cancel without modifying other personas', inLab((c, save) => {
    c.view().expertList.find(e => e.key === 'qa').onEdit()
    const v = c.view()
    v.onEditSystem(input('Build a test plan'))
    if (save) v.onEditSave()
    else v.onEditCancel()
    return lab.loadCustomExperts().edits
  }), true, false, { qa: 'Build a test plan' }, {}],

  ['Expert domain filter intersects the search', inLab((c, domain) => {
    c.view().onExpertQuery(input('QA Lead'))
    c.view().expertDomains.find(d => d.key === domain).onClick()
    return keys(c.view().expertList)
  }), 'Testing', 'Security', ['qa'], []],

  ['Prompt Lab sort modes preserve search bounds', inLab((c, search) => {
    c.view().onSearch(input(search))
    return c.view().sorts.map(s => { s.onClick(); return keys(c.view().cards) })
  }), '', 'missing', [['review', 'docs'], ['docs', 'review'], ['docs', 'review']], [[], [], []]],

  ['Expert domain chips isolate frontend and testing specialists', inLab((c, domain) => {
    c.view().expertDomains.find(d => d.key === domain).onClick()
    return keys(c.view().expertList)
  }), 'Frontend', 'Testing', ['frontend', 'ux'], ['qa']],

  ['Custom expert storage recovers from malformed JSON', raw => withLibrary(() => {
    localStorage.setItem(expertKey, raw)
    return lab.loadCustomExperts().custom.map(e => e.label)
  }), '{"custom":[{"label":"API Lead"}]}', '{', ['API Lead'], []],

  ['Prompt Lab separates system and user content', lab.splitPrompt,
    'Role: QA\n- Always include tests\nCheck login', 'Check login',
    { system: 'Role: QA\n- Always include tests', user: 'Check login' },
    { system: 'You are a careful senior engineer.', user: 'Check login' }],

  ['Expert search ignores case and surrounding spaces', inLab((c, q) => {
    c.view().onExpertQuery(input(q))
    return labels(c.view().expertList)
  }), '   bAckEnd ArchiTECT  ', 'missing', ['Backend Architect'], []],

  ['Expert list provides an alternative to the graph', inLab((c, q) => {
    c.view().onExpertQuery(input(q))
    const v = c.view()
    return [v.netExperts.length, v.expertList.filter(e => e.label && e.blurb && e.domain).length]
  }), '', 'missing', [12, 12], [12, 0]],

  ['Framework builder omits missing values and trims entries', fields => compose(framework('rtf'), fields),
    { role: '  Reviewer ', task: 'Test login', format: ' ' }, {}, '## Role\nReviewer\n\n## Task\nTest login', ''],

  ['Live framework preview and token estimate follow typing', inLab((c, text) => {
    c.addons = []
    c.view().fwFields[1].onInput(input(text))
    const v = c.view()
    return [v.hasComposed, v.hasComposed ? v.composed : null, v.fwATokens]
  }), 'Test login', ' ', [true, '## Task\nTest login', '~5 tokens'], [false, null, '~0 tokens']],

  ['Builder validation lists empty fields', inLab((c, values) => {
    c.fwValues = { rtf: values }
    return c.view().fwMissing
  }), { task: 'Login', role: 'Reviewer', format: 'Diff' }, { role: 'Reviewer' }, '', 'Still empty: Task, Format'],

  ['Only a populated framework saves a library entry', inLab((c, text) => {
    c.addons = []
    c.view().fwFields[1].onInput(input(text))
    c.view().onFwSave()
    return loadPrompts().map(p => [p.source, p.body])
  }, []), 'Check login', '', [['framework', '## Task\nCheck login']], []],

  ['Builder maps a goal and output across frameworks', inLab((c, target) => {
    c.fwValues = { rtf: { task: 'Login', format: 'Diff' } }
    c.view().onFwB(input(target))
    return c.view().fwBText
  }), 'agent', 'missing', '## Mission\nLogin\n\n## Report\nDiff', ''],

  ['Framework use guidance covers every registered layout', ids => ids.filter(id => lab.WHEN_TO_USE[id]?.trim()).length,
    FRAMEWORKS.map(f => f.id), ['missing'], 11, 0],

  ['Context engineering framework includes constraints and checks', values => headings(compose(framework('context'), values)),
    { goal: 'Test', context: 'Login', constraints: 'No writes', tools: 'Tests', output: 'Diff', checks: 'Pass' }, {},
    ['Goal', 'Context', 'Constraints', 'Tools', 'Output', 'Checks'], []],

  ['Agent brief includes stop conditions', values => headings(compose(framework('agent'), values)),
    { mission: 'Test', tools: 'Tests', plan: 'Check', stop: 'Failure', report: 'Diff' }, {},
    ['Mission', 'Tools', 'Plan', 'Stop conditions', 'Report'], []],

  ['Evaluation framework combines rubric, scale and verdict', values => headings(compose(framework('eval'), values)),
    { task: 'Grade', rubric: 'Latency', examples: 'Login', scale: '1-5', verdict: 'JSON' }, {},
    ['Task', 'Rubric', 'Examples', 'Scale', 'Verdict'], []],

  ['Working rules follow assembled framework content', addons => compose(framework('rtf'), { task: 'Read' }, addons),
    ['cite'], ['missing'], '## Task\nRead\n\n## Working rules\n- Cite the files, lines or sources each claim comes from.', '## Task\nRead'],

  ['Framework field hints remain present before entry', inLab((c, value) => {
    c.view().fwFields[1].onInput(input(value))
    const field = c.view().fwFields[1]
    return [field.hint, field.filled]
  }), 'Test', '', ['What to do, concretely', true], ['What to do, concretely', false]],

  ['Prompt author stays with the saved entry', inLab((c, value) => {
    savedDraft(c).onPAuthor(input(value))
    return [c.view().pAuthor, loadPrompts()[0].author]
  }), 'API team', '', ['API team', 'API team'], ['', '']],

  ['Framework comparison keeps the original goal visible', inLab((c, target) => {
    c.fwValues = { rtf: { task: 'Test' } }
    c.addons = []
    c.view().onFwB(input(target))
    const v = c.view()
    return [v.composed, v.hasFwB, v.fwBText]
  }), 'context', '', ['## Task\nTest', true, '## Goal\nTest'], ['## Task\nTest', false, '']],

  ['Starter prompts seed missing storage once', raw => withLibrary(() => {
    if (raw) localStorage.setItem(promptKey, raw)
    const seeded = loadPrompts()
    return [seeded.length, seeded.every((p, i) => loadPrompts()[i].id === p.id)]
  }), null, '[]', [5, true], [0, true]],

  ['Long prompt cards truncate previews but keep the full text', inLab((c, body) => {
    c.prompts = [{ ...review, body }]
    const card = c.view().cards[0]
    return [card.body.length, card.body.endsWith('…'), card.full.length]
  }), 'x'.repeat(250), '', [219, true, 250], [0, false, 0]],

  ['Markdown importer reads front matter and falls back to filename', body => lab.fromMarkdown('Login.md', body),
    '---\r\ntitle: API\r\ncategory: Testing\r\ntags: [Login, UI]\r\n---\r\nCheck',
    '', { title: 'API', body: 'Check', category: 'Testing', tags: ['login', 'ui'], author: '' },
    { title: 'Login', body: '', category: 'Coding', tags: [], author: '' }],

  ['Markdown import reports how many prompts were read', inLab(async (c, text) => {
    await c.plus.importMarkdown([new File([text], 'Login.md')])
    return [c.flash, loadPrompts().length]
  }, []), 'Check', ' ', ['Imported 1 Markdown prompt', 1], ['No prompts found in those files.', 0]],

  ['Import from the catalogue deduplicates saved numbers', inLab((c, numbers) => {
    store.saveState({ favourites: numbers, collections: [{ items: numbers }] })
    c.plus.importFromMillion()
    return loadPrompts().map(p => p.source)
  }, []), [1, 501], [], ['million', 'million'], []],

  ['Markdown heading supplies the prompt title', text => lab.fromMarkdown('Login.md', text).title,
    '# Verify sign-in\nCheck', 'Check', 'Verify sign-in', 'Login'],

  ['JSON export and import retain saved prompt content', list => withLibrary(() => {
    const result = importPrompts([], exportPrompts(list))
    return [result.added, loadPrompts().map(p => [p.id, p.body, p.tags])]
  }), [review], [], [1, [['review', 'Review [file]', ['login']]]], [0, []]],

  ['Prompt shortcuts do not replace typed input', inLab((c, target) => {
    const handled = c.key({ key: 'n', target })
    const opened = c.view().draftIsNew
    const closed = c.key(event('Escape'))
    return [handled, opened, closed, c.view().hasDraft]
  }), null, { tagName: 'TEXTAREA' }, [true, true, true, false], [false, false, false, false]],

  ['Favourites only shows matching starred prompts', inLab((c, query) => {
    c.view().onFavOnly()
    c.view().onSearch(input(query))
    return keys(c.view().cards)
  }), 'login', 'API', ['review'], []],

  ['Missing prompt ids are repaired once and retained on reload', inLab((c, id) => {
    const stale = { ...review, id }
    const first = lab.migratePrompts([stale])
    savePrompts(first.list)
    const again = lab.migratePrompts(loadPrompts())
    return [first.changed, Boolean(first.list[0].id), again.changed, again.list[0].id === first.list[0].id]
  }), 'known', undefined, [0, true, 0, true], [1, true, 0, true]],

  ['Legacy prompt migration preserves fields and normalizes tags', list => {
    const { changed, list: fixed } = lab.migratePrompts(list)
    return [changed, fixed.map(p => [p.tags, p.uses, p.source, p.favorite, p.createdAt > 0, p.updatedAt > 0])]
  }, [{ id: 'old', title: 'Login', body: 'Check', tags: 'login, qa', uses: '2' }], [],
  [1, [[['login', 'qa'], 2, 'lab', false, true, true]]], [0, []]],

  ['Prompt totals and category counts follow deletion', inLab((c, text) => {
    c.search = text
    savedDraft(c).onDraftDelete()
    const v = c.view()
    return [v.libStats, v.cats.find(a => a.key === 'Review').count]
  }), 'login', 'missing', ['1 prompts · 0 favourites · 3 uses', 0], ['2 prompts · 1 favourites · 4 uses', 1]],

  ['Category counts track saved edits', inLab((c, category) => {
    savedDraft(c).onDraftCat(input(category))
    c.view().onDraftSave()
    return c.view().cats.filter(a => a.count > 0).map(a => [a.key, a.count])
  }), 'Docs', 'Review', [['all', 2], ['Docs', 2]], [['all', 2], ['Review', 1], ['Docs', 1]]],

  ['Prompt notes and model route belong only to the selected prompt', inLab((c, text) => {
    savedDraft(c).onNotes(input(text))
    c.view().onRoute(input(text))
    return loadPrompts().map(p => [p.notes, p.route])
  }), 'local', '', [['local', 'local'], [null, null]], [['', ''], [null, null]]],

  ['Prompt card shows tags and test badges', inLab((c, tests) => {
    c.prompts = [{ ...review, tests }]
    const card = c.view().cards[0]
    return [card.body, labels(card.tags), card.testsBadge]
  }), [{ id: 'login' }], [], ['Review [file]', ['login'], '1 tests'], ['Review [file]', ['login'], '']],

  ['Prompt notes survive drawer switching', inLab((c, text) => {
    savedDraft(c).onNotes(input(text))
    c.view().cards[1].onOpen()
    const other = c.view().notes
    return [other, savedDraft(c).notes]
  }), 'Run before merging', '', ['', 'Run before merging'], ['', '']],

  ['Prompt fixture runs expose pass and fail outcomes', inLab((c, runs) => {
    c.prompts = [{ ...review, tests: [{ id: 'one', input: 'Login' }, { id: 'two', input: 'Retry' }], runs }]
    const v = savedDraft(c)
    return [v.testsLine, v.tests.map(t => t.verdict)]
  }), [{ input: 'Login', output: 'OK', pass: true, score: 5 }, { input: 'Retry', output: 'Fail', pass: false, score: 2 }], [],
  ['1 of 2 passed in the last run', ['Pass 5/5', 'Fail 2/5']], ['0 of 2 passed in the last run', ['Not run', 'Not run']]],

  ['Prompt A and B results preserve side-specific metadata', inLab((c, ab) => {
    c.plus.ab = ab
    const v = c.view()
    return [v.hasAB, v.abA, v.abB, v.abAm, v.abBm]
  }), { a: 'Pass', b: 'Retry', am: 'A · 1.2s · $0.0020', bm: 'B · 2.3s' }, null,
  [true, 'Pass', 'Retry', 'A · 1.2s · $0.0020', 'B · 2.3s'], [false, '', '', '', '']],

  ['Best version marker toggles back to the current text', inLab((c, click) => {
    c.prompts = [{ ...review, versions: [{ at: 2, body: 'Older', note: '' }] }]
    const v = savedDraft(c)
    if (click) v.versions[0].onBest()
    const marked = c.view().versions[0].best
    if (marked) c.view().versions[0].onBest()
    return [marked, c.view().currentBest]
  }), true, false, [true, true], [false, true]],

  ['Prompt improvements require a failed run', inLab((c, pass) => {
    c.prompts = [{ ...review, runs: [{ input: 'Login', output: 'Result', pass }] }]
    return savedDraft(c).canSuggest
  }), false, null, true, false],

  ['Received share links stay outside the library until added', inLab((c, hash) => {
    c.plus.incoming = lab.readShare(hash)
    const v = c.view()
    const before = loadPrompts().length
    v.onDismissShare()
    return [v.hasIncoming, before, c.view().hasIncoming, loadPrompts().length]
  }, []), '#prompt=eyJ0aXRsZSI6IlRlc3QiLCJib2R5IjoiUmV2aWV3In0', '#prompt=bad', [true, 0, false, 0], [false, 0, false, 0]],

  ['Framework assembly ignores unrelated fields', values => compose(framework('agent'), values),
    { task: 'Ignored', mission: 'Verify', stop: 'First error' }, { task: 'Ignored' },
    '## Mission\nVerify\n\n## Stop conditions\nFirst error', ''],

  ['Prompt storage restores starter entries after unreadable data', raw => withLibrary(() => {
    localStorage.setItem(promptKey, raw)
    const rows = loadPrompts()
    return [rows.length, rows[0].title, rows[0].id === loadPrompts()[0].id]
  }), JSON.stringify([review]), '{', [1, 'Review sign-in', true], [5, 'Plan before you code', true]],
]

export function run() {
  return exercise([...catalogChecks, ...interactiveCatalogChecks, ...promptChecks])
}
