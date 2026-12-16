import { exercise } from './assertions.mjs'
import { setKvBackend } from '../../packages/workspaces/src/kv'
import { WorkflowRunner } from '../../packages/extras/src/amplify/wfRun'
import { WorkspacesController } from '../../packages/extras/src/workspace/workspacesController'
import { workspacesView } from '../../packages/extras/src/workspace/workspacesView'
import { COMPARE_HANDOFF_KEY } from '../../packages/extras/src/compare/controller'
import { DRAFT_KEY, WorkflowsController } from '../../packages/extras/src/workspace/workflowsController'
import * as insights from '../../packages/extras/src/workspace/insights'
import * as registry from '../../packages/extras/src/workspace/registry'
import * as flows from '../../packages/extras/src/workspace/workflows'
import * as tools from '../../packages/extras/src/workspace/workflowTools'

const day = 86_400_000
const now = Date.now()
const file = (path, text = '', tokens = 0, lang = 'text') => ({ path, text, size: text.length, tokens, lang })
const sources = [
  file('src/login.ts', '/** Fetch the user. */\nexport function profile() { return "profile" }', 32, 'typescript'),
  file('src/ui.ts', 'export function greet() { return "welcome" }', 16, 'typescript'),
  file('README.md', '# Accounts\n\n![status](status.svg)\n\nSign in using **accounts**.', 8, 'markdown'),
  file('package.json', '{"dependencies":{"react":"18"},"devDependencies":{"vitest":"2"},"license":"MIT"}', 20, 'json'),
  file('.github/workflows/tests.yml', 'name: tests', 4, 'yaml'),
  file('pnpm-lock.yaml', '', 0, 'yaml'),
]
const manifests = [
  file('Cargo.toml'), file('pyproject.toml', '[tool.poetry]'), file('go.mod'), file('Billing.csproj'),
  file('Gemfile', 'gem "rails"'), file('composer.json', '{"require":{"laravel/framework":"12"}}'),
  file('pom.xml'), file('build.gradle.kts'),
]
const stacks = ['Cargo', 'Poetry', 'Go modules', '.NET', 'Rails', 'Laravel', 'Maven', 'Gradle']
const account = registry.normalizeRecord({
  name: 'accounts', kind: 'folder', files: 6, tokens: 80, opens: 3, lastOpened: now,
  paths: sources.map(f => f.path), languages: [['typescript', .75], ['json', .25]],
  insights: insights.projectInsights(sources), frameworks: registry.detectFrameworks(sources),
  tags: ['auth'], notes: 'User lookup', lastTool: 'amplify', toolUse: { amplify: 2, codeviz: 1 },
  events: [{ at: now, tool: 'amplify' }, { at: now - day, tool: 'codeviz' }],
  weeks: { [registry.weekKey(now)]: 2, [registry.weekKey(now - 7 * day)]: 1 },
})
const api = registry.normalizeRecord({
  name: 'api', kind: 'sandbox', files: 2, tokens: 120, opens: 4, lastOpened: now - day / 2,
  frameworks: ['React'], languages: [['typescript', 1]], toolUse: { codeviz: 4 },
  events: [{ at: now - day / 2, tool: 'codeviz' }],
})
const projects = [api, account]
const keys = entries => entries.map(e => e.key)
const names = entries => entries.map(e => e.name)
const cards = view => view.groups.flatMap(group => group.cards)
const field = value => ({ target: { value } })

// The view functions read controller state and return the card fields and handlers.
// Keep their output local. These checks do not open project folders or navigate.
function workspace(projects, state = {}) {
  const controller = {
    projects, proj: { view: () => ({}) }, query: '', pins: [], selected: new Set(), busy: {}, access: {},
    prefs: {}, appWorkspaces: [], changedNow() {}, ...state,
  }
  return workspacesView(controller, true)
}
const first = projects => cards(workspace(projects))[0]
const totals = projects => workspace(projects).kpis.map(x => x.value)

// Isolate the exact storage keys touched by a synchronous action in the
// disposable renderer profile. exercise also checks all other storage keys.
function withStorage(keys, read) {
  const previous = keys.map(key => localStorage.getItem(key))
  try {
    keys.forEach(key => localStorage.removeItem(key))
    return read()
  } finally {
    keys.forEach((key, i) => {
      if (previous[i] == null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous[i])
    })
  }
}
const projectKey = 'opendevv.extras.projects'
const registryCase = read => input => withStorage([projectKey], () => read(input))

function forgetThenUndo(keys) {
  registry.saveProjects(projects)
  const controller = Object.assign(Object.create(WorkspacesController.prototype), {
    projects: registry.loadProjects(), changed() {}, toast() {},
  })
  controller.forget(keys)
  const removed = names(registry.loadProjects())
  controller.undoForget()
  return [removed, names(registry.loadProjects()), controller.undo]
}

function projectCases() {
  const badge = projects => first(projects).frameworks.map(f => f.label)
  const old = { title: 'Archive', fileCount: 7, tokenCount: 21, lastAccessed: 280, framework: 'React' }
  const indexed = age => [{ ...account, indexedAt: now - age * day }]
  const older = { ...account, kind: 'files', opens: 1, firstOpened: now - day, lastOpened: now - day }
  return [
    ['Project registry lists sources by recency', list => cards(workspace(list.map(registry.normalizeRecord).filter(Boolean))).map(c => [c.key, c.kind]),
      projects, [{ name: '' }, null], [['folder:accounts', 'Local folder'], ['sandbox:api', 'OpenDevv sandbox']], []],
    ['Project list excludes stale records with no name', list => names(cards(workspace(list.map(registry.normalizeRecord).filter(Boolean)))),
      [account, null, api], [false, {}], ['accounts', 'api'], []],
    ['Language mix labels and widths', list => first(list).langs.map(l => [l.label, l.pct, l.w]),
      [account], [api], [['typescript', '75%', '75%'], ['json', '25%', '25%']], [['typescript', '100%', '100%']]],
    ['Workspace totals', totals, projects, [], ['2', '8', '200', '7', 'React'], ['0', '0', '0', '0', '—']],
    ['Detect a stack from a damaged or complete manifest', files => tools.stacksOf({ files }),
      sources, [file('package.json', '{')], ['React', 'Vitest'], ['Node.js']],
    ['Most used stack and project counts', list => workspace(list).kpis.map(k => [k.key, k.value]),
      [api], [], [['p', '1'], ['f', '2'], ['t', '120'], ['o', '4'], ['w', 'React']],
      [['p', '0'], ['f', '0'], ['t', '0'], ['o', '0'], ['w', '—']]],
    ['Per-project stack labels', badge, [account], [{ ...account, frameworks: [] }], ['React', 'Vitest'], []],
    ['Stack filters keep counts for other stacks', stackFilter => {
      const v = workspace(projects, { stackFilter })
      return [v.stackChips.map(c => c.label), names(cards(v)), v.noMatches]
    }, 'Vitest', 'Rust', [['React 2', 'Vitest 1'], ['accounts'], false], [['React 2', 'Vitest 1'], [], true]],
    ['Independent stack manifests', files => files.map(f => insights.detectMore([f])),
      manifests, [file('Gemfile'), file('pyproject.toml'), file('composer.json')], stacks.map(s => [s]), [[], [], []]],
    ['Sort projects after filtering by language', query => names(cards(workspace(projects, { query, prefs: { sort: 'size' } }))),
      'TypeScript', 'Java', ['api', 'accounts'], []],
    ['Recent, popular and largest project ordering', list => ['recent', 'opens', 'size'].map(sort =>
      names(cards(workspace(list, { prefs: { sort } })))),
      projects, [], [['accounts', 'api'], ['api', 'accounts'], ['api', 'accounts']], [[], [], []]],
    ['Detect additional ecosystems without duplicates', insights.detectMore,
      [...manifests, file('nested/pom.xml')], [file('pom.xml.bak')], stacks, []],
    ['Search by project, kind, stack and language', list => ['ACCOUNTS', 'sandbox', 'vitest', 'JSON'].map(query =>
      names(cards(workspace(list, { query })))),
      projects, [], [['accounts'], ['api'], ['accounts'], ['accounts']], [[], [], [], []]],
    ['Pinned projects stay first in every order', list => ['recent', 'size', 'name'].map(sort =>
      names(cards(workspace(list, { pins: ['sandbox:api'], prefs: { sort } })))),
      projects, [account], [['api', 'accounts'], ['api', 'accounts'], ['api', 'accounts']], [['accounts'], ['accounts'], ['accounts']]],
    ['Last used tools', list => cards(workspace(list)).map(c => [c.hasLastTool, c.lastTool]),
      projects, [], [[true, 'last in Amplify Prompt'], [false, '']], []],
    ['Last tool label on reopen', tool => first([{ ...api, lastTool: tool }]).lastTool,
      'codeviz', '', 'last in CodeViz AI', ''],
    ['Opens per week scale to the busiest week', list => first(list).weekBars.map(w => w.h),
      [account], [api], [...Array(6).fill('0%'), '50%', '100%'], Array(8).fill('0%')],
    ['Groups use the first tag and put untagged projects last', list => workspace(list, { prefs: { groupByTag: true } }).groups.map(g => [g.title, names(g.cards)]),
      projects, [api], [['#auth', ['accounts']], ['Untagged', ['api']]], [['Untagged', ['api']]]],
    ['Tool use across projects', list => workspace(list).toolTotals.map(t => [t.key, t.value]),
      projects, [], [['codeviz', '5'], ['amplify', '2']], []],
    ['Project deletion and undo restore original order', registryCase(forgetThenUndo),
      ['sandbox:api'], ['sandbox:gone'], [['accounts'], ['api', 'accounts'], null], [['api', 'accounts'], ['api', 'accounts'], null]],
    ['Forget requires a matching name and source', registryCase(kind => {
      registry.saveProjects(projects)
      return names(registry.forgetProject(account.name, kind))
    }), 'folder', 'files', ['api'], ['api', 'accounts']],
    ['Bulk forget removes only selected projects', registryCase(list => forgetThenUndo(list)[0]),
      ['sandbox:api', 'folder:accounts'], [], [], ['api', 'accounts']],
    ['Undo restores multiple forgotten projects', registryCase(keys => forgetThenUndo(keys).slice(0, 2)),
      ['sandbox:api', 'folder:accounts'], ['folder:gone'], [[], ['api', 'accounts']], [['api', 'accounts'], ['api', 'accounts']]],
    ['Activity combines projects in time order', list => workspace(list).timeline.map(e => [e.name, e.tool]),
      projects, [], [['accounts', 'Amplify Prompt'], ['api', 'CodeViz AI'], ['accounts', 'CodeViz AI']], []],
    ['Pinned card labels and precedence', pins => cards(workspace(projects, { pins })).map(c => [c.name, c.pinned]),
      ['sandbox:api'], [], [['api', true], ['accounts', false]], [['accounts', false], ['api', false]]],
    ['Project import merges metadata or explains a rejected file', registryCase(text => {
      registry.saveProjects([api])
      try {
        return names(registry.importProjects(text).list)
      } catch (error) {
        return [error.message, names(registry.loadProjects())]
      }
    }), registry.exportProjects([account]), 'invalid', ['accounts', 'api'], ['That file is not JSON.', ['api']]],
    ['Activity timeline retains ten newest events', events => workspace([{ ...api, events }]).timeline.map(e => e.tool),
      Array.from({ length: 12 }, (_, i) => ({ at: now - i, tool: 'tool-' + i })), [],
      Array.from({ length: 10 }, (_, i) => 'tool-' + i), []],
    ['Project notes and tags contribute to search', query => cards(workspace(projects, { query })).map(c => [c.notes, c.tagText]),
      'lookup', 'absent', [['User lookup', 'auth']], []],
    ['Monorepo detection sorts package folders', files => insights.detectMonorepo(files),
      [file('pnpm-workspace.yaml'), file('packages/ui/package.json'), file('packages/auth/package.json')],
      [file('packages/ui/package.json')], { tool: 'pnpm workspaces', packages: ['packages/auth', 'packages/ui'] }, null],
    ['Notes stay on their project card', list => cards(workspace(list)).map(c => c.notes), projects, [api], ['User lookup', ''], ['']],
    ['Tag filters isolate matching project cards', tagFilter => cards(workspace(projects, { tagFilter })).map(c => c.tags.map(t => t.label)),
      'auth', 'missing', [['#auth']], []],
    ['README summary skips status badges', insights.readmeSummary,
      sources, [file('README.md', '# Title\n\n![status](badge.svg)')], 'Sign in using accounts.', ''],
    ['Test gap estimate from source analysis', files => insights.projectInsights(files).testGap,
      sources, [], { units: 4, tested: 0 }, null],
    ['Git metadata on project cards', git => {
      const card = first([{ ...account, git }])
      return [card.hasGit, card.gitLine]
    }, { branch: 'main', commit: 'aabbccd', message: 'Share profile' }, null, [true, 'main @ aabbccd · Share profile'], [false, '']],
    ['Project metadata export omits path lists', list => {
      const out = JSON.parse(registry.exportProjects(list))
      return [out.kind, out.projects.map(p => [p.name, Object.hasOwn(p, 'paths')])]
    }, projects, [], ['opendevv.workspaces', [['api', false], ['accounts', false]]], ['opendevv.workspaces', []]],
    ['Branch, reference and last commit from a directory handle', async entries => {
      // Model only the read side of a directory. An unavailable child rejects
      // just as a FileSystemDirectoryHandle would for an absent repository.
      function directory(prefix) {
        return {
          async getDirectoryHandle(name) { return directory(prefix + name + '/') },
          async getFileHandle(name) {
            if (!(prefix + name in entries)) throw new Error('Missing file')
            return { getFile: async () => ({ text: async () => entries[prefix + name] }) }
          },
        }
      }
      return insights.gitInfo(directory(''))
    }, {
      '.git/HEAD': 'ref: refs/heads/topic/profile\n',
      '.git/refs/heads/topic/profile': 'abc12341234\n',
      '.git/logs/HEAD': '0000000 abc1234 dev <dev@example.org> 1777777777 +0000\tcommit: Share lookup',
    }, {}, { branch: 'topic/profile', commit: 'abc1234', message: 'Share lookup', at: 1777777777000 }, null],
    ['CI detection ignores disabled workflows', insights.detectCi,
      [file('.github/workflows/check.yaml'), file('.gitlab-ci.yml'), file('Jenkinsfile')], [file('.github/workflows/check.yaml.bak')],
      ['GitHub Actions', 'GitLab CI', 'Jenkins'], []],
    ['Project health reflects lost dependencies and tests', files => insights.projectInsights(files).health.score, sources, [sources[1]], 100, 10],
    ['Project health explains missing checks', files => insights.projectInsights(files).health.parts.filter(p => !p.ok).map(p => p.label),
      sources, [sources[1]], [], ['Tests', 'README', 'Documented code', 'CI', 'Licence']],
    ['Public symbol documentation score', files => insights.projectInsights(files).docScore, sources, [], 50, null],
    ['Suggest next step from missing checks', files => insights.suggest(insights.projectInsights(files)).tool,
      [file('tests/login.test.ts')], [], 'docforge', 'testpilot'],
    ['Token map areas reflect folder weights', files => insights.treemap(insights.projectInsights(files).folders).map(r => [r.key, Math.round(r.w * r.h)]),
      sources, [], [['src', 6000], ['(root)', 3500], ['.github', 500]], []],
    ['Token map labels reflect shares', list => first(list).tree.map(r => r.title),
      [account], [api], ['src: 60% of tokens', '(root): 35% of tokens', '.github: 5% of tokens'], []],
    ['Legacy project details survive migration', input => {
      const p = registry.normalizeRecord(input)
      return p && [p.name, p.files, p.tokens, p.lastOpened, p.frameworks]
    }, old, {}, ['Archive', 7, 21, 280, ['React']], null],
    ['Project rename preserves folder name', display => {
      const card = first([{ ...account, display }])
      return [card.name, card.realName]
    }, 'Identity', '', ['Identity', 'accounts'], ['accounts', '']],
    ['Source filter distinguishes repositories from picked files', sourceFilter =>
      names(cards(workspace([{ ...api, kind: 'files', name: 'team/api@main' }, { ...api, kind: 'files' }], { sourceFilter }))),
      'github', 'folder', ['team/api@main'], []],
    ['Duplicate detection across folder sources', list => registry.duplicateGroups(list).map(g => g.map(p => p.kind)),
      [older, account, api], [{ ...older, tokens: 1 }, account], [['files', 'folder']], []],
    ['Record migration before listing', input => {
      const valid = input.map(registry.normalizeRecord).filter(Boolean)
      return cards(workspace(valid)).map(c => [c.name, c.files, c.tokens, c.kind])
    }, [old, { title: ' ' }], [false], [['Archive', '7', '21', 'Picked folder']], []],
    ['Registry omits file source text', registryCase(files => {
      registry.recordProject({ name: 'registry', kind: 'folder', files })
      const text = localStorage.getItem(projectKey)
      return [JSON.parse(text)[0].files, text.includes('private source')]
    }), [file('src/private.ts', 'private source')], [], [1, false], [0, false]],
    ['Broken cards remain removable', bad => {
      const item = first([bad])
      return [item.broken, typeof item.onForget]
    }, account, { ...account, files: null }, [false, 'function'], [true, 'function']],
    ['Workspace actions follow hover and expansion', key => {
      const row = first([account])
      const view = cards(workspace([account], { hovered: key }))[0]
      return [row.hovered, view.hovered, keys(view.openItems)]
    }, 'folder:accounts', 'folder:gone', [false, true, ['amplify', 'codeviz', 'testpilot', 'docforge']],
    [false, false, ['amplify', 'codeviz', 'testpilot', 'docforge']]],
    ['Licence file takes precedence over package metadata', insights.detectLicence,
      [...sources, file('LICENSE', 'Apache License Version 2.0')], [], 'Apache-2.0', ''],
    ['Workspace skeletons track the folder reader', busy => workspace([], { proj: { busy, view: () => ({}) } }).showSkeletons,
      true, false, true, false],
    ['Registry bounds saved projects and path lists', registryCase(n => {
      registry.saveProjects(Array.from({ length: n }, (_, i) => ({ ...account, name: 'project-' + i })))
      const list = registry.loadProjects()
      return [list.length, list.filter(p => !!p.paths).length, list.at(-1)?.name || '']
    }), 305, 0, [300, 20, 'project-299'], [0, 0, '']],
    ['Recent project handoff expires and can only be consumed once', age => withStorage([registry.HANDOFF.project], () => {
      localStorage.setItem(registry.HANDOFF.project, JSON.stringify({ kind: 'folder', name: 'accounts', at: now - age }))
      return [registry.takeProjectHandoff()?.name ?? null, registry.takeProjectHandoff()]
    }), 1000, day, ['accounts', null], [null, null]],
    ['App recents retain source and order', appWorkspaces => workspace([], { appWorkspaces }).appWorkspaces.map(w => [w.key, w.kind]),
      [{ id: 'a', kind: 'cloud' }, { id: 'b', kind: 'local' }, { id: 'c', kind: 'github' }], [],
      [['a', 'Sandbox'], ['b', 'Local folder'], ['c', 'GitHub']], []],
    ['Five largest files by tokens', files => insights.projectInsights(files).largest,
      sources, [], [['src/login.ts', 32], ['package.json', 20], ['src/ui.ts', 16], ['README.md', 8], ['.github/workflows/tests.yml', 4]], []],
    ['Workspace index freshness', list => {
      const c = first(list)
      return [c.indexOld, c.indexWarn]
    }, indexed(8), [api], [true, 'The graph index is over a week old.'], [false, '']],
    ['Index status label distinguishes never indexed', list => first(list).indexLabel,
      indexed(2), [api], 'Graph indexed 2d ago', 'Graph not indexed'],
    ['Week-old index threshold', list => first(list).indexOld, indexed(10), indexed(6), true, false],
    ['Manifest insights on workspace cards', files => first([{ ...api, insights: insights.projectInsights(files) }]).checks
      .filter(c => ['lic', 'tests', 'ci'].includes(c.key)).map(c => c.value),
      sources, [], ['Vitest', 'GitHub Actions', 'MIT'], Array(3).fill('none found')],
    ['List mode columns and switch label', layout => {
      const v = workspace(projects, { prefs: { layout } })
      return [v.layoutLabel, v.gridCols]
    }, 'list', 'grid', ['Grid', '1fr'], ['List', 'repeat(auto-fill,minmax(330px,1fr))']],
    ['Token totals by language', list => workspace(list).langTotals.map(l => [l.key, l.value]),
      projects, [], [['typescript', '180'], ['json', '20']], []],
    ['Optional project summaries respect cached descriptions', aiLine => {
      const c = first([{ ...account, aiLine }])
      return [c.summary, c.summaryIsAi]
    }, 'Single sign-on.', '', ['Single sign-on.', true], ['Sign in using accounts.', false]],
    ['Aggregated values round only after summation', list => totals(list).slice(1, 4),
      [{ ...account, tokens: 950 }, api], [api], ['8', '1.1K', '7'], ['2', '120', '4']],
    ['Density controls alter label and card width', density => {
      const v = workspace([], { prefs: { density } })
      return [v.compact, v.densityLabel, v.gridCols]
    }, 'compact', undefined, [true, 'Comfortable', 'repeat(auto-fill,minmax(260px,1fr))'], [false, 'Compact', 'repeat(auto-fill,minmax(330px,1fr))']],
    ['Compact cards limit stack labels', density => cards(workspace([{ ...account, frameworks: stacks }], { prefs: { density } }))[0].frameworks.length,
      'compact', 'comfortable', 3, 8],
    ['Project merge preserves the latest archive flag', registryCase(list => {
      const saved = registry.mergeDuplicates(list)
      return [saved.length, cards(workspace(registry.loadProjects())).length]
    }), [older, { ...account, archived: true }], [older], [1, 0], [1, 1]],
    ['Language count and file types', files => {
      const i = insights.projectInsights(files)
      return [i.langCount, i.fileTypes[0] ?? null]
    }, sources, [], [4, ['.ts', 2]], [0, null]],
    ['Test detection across mixed source files', insights.detectTests,
      [...sources, file('test_auth.py'), file('auth_test.go')], [file('auth.go')], ['Vitest', 'pytest', 'go test'], []],
    ['Archived projects stay hidden until requested', showArchived =>
      names(cards(workspace([{ ...account, archived: true }, api], { showArchived }))), true, false, ['accounts', 'api'], ['api']],
    ['Merge duplicates retains latest fields and sums opens', registryCase(list =>
      registry.mergeDuplicates(list).map(p => [p.kind, p.opens, p.tags])), [older, account], [account],
      [['folder', 4, ['auth']]], [['folder', 3, ['auth']]]],
    ['Language accent follows the first language', langs => first([{ ...account, languages: langs }]).accent,
      [['typescript', 1]], [], '#3178C6', '#94A3B8'],
    ['Weekly summary counts only active projects', list => workspace(list).weekSummary, projects, [api],
      '2 opens across 1 project this week · 80 tokens in play', 'No projects opened this week yet.'],
  ]
}

const sample = { name: 'accounts', kind: 'sample', files: sources }
const trace = flows.normalizeWorkflow({
  id: 'trace', name: 'Trace profile', category: 'Review', instructions: 'Trace [Module] calls.',
  files: ['src/[Module].ts', 'tests/'], uses: 3, lastUsed: now - day, tags: ['profile', 'review'],
  author: 'Tools', notes: 'Check retries', format: 'markdown', budget: 'local', updatedAt: now - day,
  steps: [{ id: 'log', title: 'Log', instructions: 'Log [Module] timing.' },
    { id: 'verify', title: 'Verify', instructions: 'Verify [Ticket].' }],
  branches: [{ id: 'web', stack: 'React', instructions: 'Trace React [Module] calls.' }],
  runs: [{ id: 'new', prompt: 'Trace login', at: now, vars: { Module: 'login' } },
    { id: 'old', prompt: 'Trace logout', at: now - 7 * day, vars: { Module: 'logout' } }],
})
const debug = flows.normalizeWorkflow({
  id: 'debug', name: 'Debug', category: 'Testing', instructions: 'Test retries after a failure.',
  files: ['src/ui.ts'], updatedAt: now, tags: ['profile', 'tests'],
})
const list = [debug, trace]
const values = { Module: 'login', Ticket: 'QA-7' }
const graphProject = { name: 'profile', kind: 'files', files: [
  file('src/profile.ts', 'export function loadProfile() { return "profile" }'),
  file('src/header.ts', 'import { loadProfile } from "./profile"\nexport function header() { return loadProfile() }'),
] }

// Exercise the production controller with the host boundaries kept in memory.
// The constructor opens a user's saved project and can migrate browser storage.
function workflows(entries = list, state = {}) {
  return Object.assign(Object.create(WorkflowsController.prototype), {
    list: entries, sample, shown: 60, picked: new Set(), runPick: [], search: '', sort: 'recent',
    changed() {}, open() {}, persist(next) { this.list = next },
    proj: { selected: new Set(), view: () => ({}), setProject() { this.selected.clear() } },
    ...state,
  })
}

const draft = (state = {}) => {
  const c = workflows(list, state)
  c.startWizard(trace)
  return c
}

function applyOnce(c) {
  return withStorage([registry.HANDOFF.workflow], () => {
    const w = c.byId('trace')
    if (w) c.go(w, values)
    return JSON.parse(localStorage.getItem(registry.HANDOFF.workflow))
  })
}

async function applyToAmplify(handoff, project) {
  const c = {
    proj: { project, files: project?.files ?? [] }, prefs: { format: 'xml', budget: 'legacy' },
    setPrefs(patch) { this.prefs = { ...this.prefs, ...patch } }, toast() {},
  }
  const runner = new WorkflowRunner(c, () => {})
  await runner.start(handoff)
  return { runner, c }
}

function libraryCases() {
  const visible = (entries, state) => cards(workflows(entries, state).view())
  const categories = ['Feature', 'Bug fix', 'Refactor', 'Docs', 'Testing', 'Analysis', 'Deployment', 'Configuration', 'Migration', 'Custom']
  const invalid = JSON.stringify([debug, null, { name: 'Draft' }, { ...debug, files: 'file' }])
  const past = { id: 'old', name: 'Original', instructions: 'Confirm the caller.', files: ['src/login.ts'], steps: [] }
  const template = { title: 'Import', prompt: 'Check both loaders.', category: 'Documentation', selectedFiles: ['src/ui.ts'] }
  return [
    ['Workflow categories and card colors', entries => visible(entries).map(w => [w.category, w.color]),
      list, [], [['Testing', '#16A34A'], ['Review', '#F59E0B']], []],
    ['Workflow category chips count all matches', entries => {
      const c = workflows(entries)
      const cats = c.view().cats
      cats.find(t => t.key === 'Review')?.onClick()
      return [cats.map(x => [x.label, x.count]), names(cards(c.view()))]
    }, list, [], [[['All', 2], ['Testing', 1], ['Review', 1]], ['Trace profile']], [[['All', 0]], []]],
    ['Contrast of all category fills on white', categories =>
      categories.filter(c => flows.contrastOnWhiteText(flows.categoryInk(c.id)) >= 4.5).length,
      flows.WORKFLOW_CATEGORIES, [], 14, 0],
    ['Sort workflows alphabetically by category', entries => names(visible(entries, { sort: 'category' })),
      list, [], ['Trace profile', 'Debug'], []],
    ['Workflow groups show only populated categories', entries => workflows(entries, { group: true }).view().groups.map(g => [g.label, g.count]),
      list, [], [['Testing', '1 workflow'], ['Review', '1 workflow']], []],
    ['Workflow import retains valid siblings and item numbers', text => {
      const result = tools.validateImport(text)
      return [names(result.items), result.errors]
    }, flows.exportWorkflows(list), invalid, [['Debug', 'Trace profile'], []],
    [['Debug'], ['Item 2: not an object.', 'Item 3 (“Draft”): no instructions.', 'Item 4 (“Debug”): "files" should be a list of paths.']]],
    ['Workflow sort by recent, popularity and name', entries =>
      ['recent', 'popular', 'name'].map(sort => names(visible(entries, { sort }))),
      list, [], [['Debug', 'Trace profile'], ['Trace profile', 'Debug'], ['Debug', 'Trace profile']], [[], [], []]],
    ['Workflow export round trip retains settings', entries =>
      tools.validateImport(flows.exportWorkflows(entries)).items.map(w => [w.name, w.format, w.tags, w.budget]),
      [trace], [], [['Trace profile', 'markdown', ['profile', 'review'], 'local']], []],
    ['Category aliases normalize when importing workflows', entries => tools.validateImport(JSON.stringify(
      entries.map(category => ({ ...template, category })))).items.map(w => w.category),
      ['Feature Implementation', 'Bug Fix', 'Refactoring', 'Documentation', 'Tests', 'Analysis', 'Deploy', 'Config', 'Migration', 'Other'],
      ['constructor'], categories, ['Custom']],
    ['Wrong export type redirects to Prompt Lab', text => tools.validateImport(text).errors,
      JSON.stringify([template]), '{"kind":"opendevv.prompts"}', [], ['This is a Prompt Lab export. Import it in Prompt Lab.']],
    ['Invalid JSON returns a readable import error', text => tools.validateImport(text).errors.map(e => e.startsWith('The file is not JSON')),
      JSON.stringify(list), '{', [], [true]],
    ['Wizard keeps entered data while validating the name', name => {
      const c = workflows()
      c.startWizard(undefined, { name, instructions: 'Write a regression test.' })
      c.next()
      return [c.wizard.step, c.wizard.instructions, c.view().hasWzNameErr]
    }, 'Retry', '', [2, 'Write a regression test.', false], [1, 'Write a regression test.', true]],
    ['New workflow wizard restores a retained draft', data => withStorage([DRAFT_KEY], () => {
      if (data) localStorage.setItem(DRAFT_KEY, JSON.stringify(data))
      const c = workflows()
      c.startWizard()
      return [c.wizard.name, c.wizard.restored]
    }), { wizard: { name: 'Retry', patterns: '' }, files: [] }, null, ['Retry', true], ['', false]],
    ['Editing preserves previous versions on valid saves only', instructions => {
      const c = draft()
      c.setWizard({ instructions })
      c.saveWizard()
      return [c.byId('trace').instructions, c.byId('trace').versions.length, !!c.wizard]
    }, 'Explain both requests.', '', ['Explain both requests.', 1, false], ['Trace [Module] calls.', 0, true]],
    ['Escape asks before discarding edits', dirty => {
      const c = draft()
      if (dirty) c.setWizard({ name: 'Changed' })
      c.key({ key: 'Escape' })
      return c.wizard?.confirmClose ?? null
    }, true, false, true, null],
    ['Preview and apply agree on the selected files', async project => {
      const plan = await tools.planApply(trace, project, values)
      const { runner, c } = await applyToAmplify(applyOnce(workflows()), project)
      return [plan.files, [...c.proj.selected], runner.missing, c.instructions === plan.steps[0].text]
    }, sample, null, [['src/login.ts'], ['src/login.ts'], ['tests/'], true], [[], [], ['src/login.ts', 'tests/'], true]],
    ['Workflow handoff carries the resolved prompt', entries => {
      const payload = applyOnce(workflows(entries))
      return payload && [payload.id, payload.instructions, payload.steps.map(s => s.text)]
    }, list, [], ['trace', 'Trace login calls.', ['Log login timing.', 'Verify QA-7.']], null],
    ['Workflow variables fill prompts, steps, paths and queries', vars => {
      const wf = tools.fillWorkflow({ ...trace, graph: 'callers of [Module]' }, vars)
      return [wf.instructions, wf.steps[1].instructions, wf.files[0], wf.graph, tools.variablesOf(wf)]
    }, values, {}, ['Trace login calls.', 'Verify QA-7.', 'src/login.ts', 'callers of login', []],
    ['Trace [Module] calls.', 'Verify [Ticket].', 'src/[Module].ts', 'callers of [Module]', ['Module', 'Ticket']]],
    ['Missing files do not block usable workflow paths', files => tools.resolveFiles(files, ['src/ui.ts', 'tests/']),
      ['src/ui.ts'], [], { matched: ['src/ui.ts'], missing: ['tests/'] }, { matched: [], missing: ['src/ui.ts', 'tests/'] }],
    ['Apply preview exposes branch, paths, tokens and unfilled values', async vars => {
      const plan = await tools.planApply(trace, sample, vars)
      return [plan.steps[0].branch, plan.files, plan.missing, plan.tokens, plan.unfilled]
    }, values, {}, ['React', ['src/login.ts'], ['tests/'], 39, []], ['React', [], ['src/[Module].ts', 'tests/'], 9, ['Module', 'Ticket']]],
    ['Double apply increments usage just once', applying => withStorage([registry.HANDOFF.workflow], () => {
      const c = workflows(list, { applying })
      c.go(trace, values)
      c.go(trace, values)
      return [c.byId('trace').uses, c.byId('trace').runs.length]
    }), false, true, [4, 3], [3, 2]],
    ['Usage chart totals exclude old runs', entries => workflows(entries).view().weeksTotal,
      [trace], [{ ...trace, runs: [{ at: now - 90 * day }] }], '2 applies in 8 weeks', '0 applies in 8 weeks'],
    ['Workflow card shows usage and last application', entries => visible(entries).map(c => [c.uses, c.last]),
      [trace], [debug], [['3 uses', '1d ago']], [['0 uses', 'never']]],
    ['Deleting a workflow and undo restores its position', id => {
      const c = workflows()
      c.remove(id)
      const before = names(c.list)
      c.undo()
      return [before, names(c.list)]
    }, 'debug', 'gone', [['Trace profile'], names(list)], [names(list), names(list)]],
    ['Tag suggestions respect prefix, frequency and selection', prefix => tools.tagSuggestions(list, prefix, ['review']),
      '', 'zzz', ['profile', 'tests'], []],
    ['Delete closes its detail and offers undo', id => {
      const c = workflows(list, { detail: 'trace' })
      c.remove(id)
      const undo = c.canUndo
      c.undo()
      return [c.detail, undo, names(c.list)]
    }, 'trace', 'none', [null, true, names(list)], ['trace', false, names(list)]],
    ['Workflow imports merge by identity or undo replacement', entries => {
      const c = workflows(list, { importCheck: { items: entries, mode: 'replace' } })
      const merged = tools.applyImport(c.list, entries, 'merge')
      c.confirmImport()
      const replaced = names(c.list)
      c.undo()
      return [names(merged), replaced, names(c.list)]
    }, [{ ...debug, name: 'New' }], [], [['New', 'Trace profile'], ['New'], names(list)], [names(list), names(list), names(list)]],
    ['Older workflow storage migrates to version two', raw => {
      const db = new Map([[flows.KEY, raw]])
      const entries = flows.loadWorkflows({ getItem: k => db.get(k), setItem: (k, v) => db.set(k, v) })
      return [entries.map(e => [e.name, e.category, e.files]), JSON.parse(db.get(flows.KEY)).v || null]
    }, JSON.stringify([template]), '{"v":2,"workflows":[]}', [[['Import', 'Docs', ['src/ui.ts']]], 2], [[], 2]],
    ['Workflow search highlights names and instructions', query => {
      const v = visible([trace], { search: query })[0]
      return v ? [v.nameSegs, v.lineSegs].map(parts => parts.filter(s => s.hit).map(s => s.text)) : []
    }, 'TRACE', 'missing', [['Trace'], ['Trace']], []],
    ['Restoring a previous workflow keeps the replaced version', versions => {
      const c = workflows([{ ...trace, versions }])
      c.restoreVersion('trace', 0)
      return [c.list[0].name, names(c.list[0].versions)]
    }, [past], [], ['Original', ['Trace profile']], ['Trace profile', []]],
    ['Edits keep the most recent ten definitions', count => {
      const c = workflows()
      for (let i = 0; i < count; i++) {
        c.startWizard(c.byId('trace'))
        c.setWizard({ name: 'Version ' + i })
        c.saveWizard()
      }
      const versions = c.byId('trace').versions
      return [versions.length, versions[0]?.name, versions.at(-1)?.name]
    }, 12, 0, [10, 'Version 10', 'Version 1'], [0, null, null]],
    ['Weekly workflow usage aligns to Monday', runs => tools.weeklyApplies([{ runs }], 3, new Date(2026, 0, 7).getTime()).map(w => w.count),
      [{ at: new Date(2026, 0, 4, 12).getTime() }, { at: new Date(2026, 0, 5, 12).getTime() }], [], [0, 1, 1], [0, 0, 0]],
    ['Ordered steps retain edits when moving backward', async steps => {
      const { runner, c } = await applyToAmplify({ ...applyOnce(workflows()), steps }, sample)
      c.instructions = 'Updated prompt'
      runner.go(1)
      const next = c.instructions
      runner.go(-1)
      return [next, c.instructions]
    }, [{ title: 'Check', text: 'Check timing' }], [], ['Check timing', 'Updated prompt'], ['Updated prompt', 'Updated prompt']],
    ['Amplify walks follow-up prompts in order', async entries => {
      const payload = applyOnce(workflows(entries))
      if (!payload) return []
      const { runner, c } = await applyToAmplify(payload, sample)
      const prompts = [c.instructions]
      for (let i = 0; i < payload.steps.length; i++) {
        runner.go(1)
        prompts.push(c.instructions)
      }
      return prompts
    }, list, [], ['Trace React login calls.', 'Log login timing.', 'Verify QA-7.'], []],
    ['Project-open offer respects project names', name => names(tools.onOpenWorkflows(
      [{ ...debug, trigger: { onOpen: true, project: 'ACCount' } }, trace], name)), 'accounts-service', 'billing', ['Debug'], []],
    ['Wizard drag reorder ignores missing steps', id => {
      const c = draft()
      c.moveStep(id, 0)
      return c.wizard.steps.map(s => s.id)
    }, 'verify', 'gone', ['verify', 'log'], ['log', 'verify']],
    ['Wizard progress permits earlier steps only', key => {
      const c = draft()
      c.next()
      const v = c.view()
      v.wzSteps.find(s => s.key === key).onClick()
      return [keys(v.wzSteps), c.wizard.step]
    }, 'Basics', 'Review', [['Basics', 'Prompt', 'Files', 'Review'], 1], [['Basics', 'Prompt', 'Files', 'Review'], 2]],
    ['Graph query selects callers as extra workflow files', async graph => {
      const result = await tools.planApply({ ...trace, files: ['src/profile.ts'], graph }, graphProject, values)
      return [result.files, result.graphFiles, !!result.graphNote]
    }, 'callers of loadProfile', 'callers of unknown', [['src/profile.ts', 'src/header.ts'], ['src/header.ts'], false], [['src/profile.ts'], [], true]],
    ['Workflow file globs and explicit paths deduplicate', files =>
      flows.matchFiles(files, { files: ['src/**/*.{ts,js}', 'docs/', 'index.?s', 'src/login.ts'] }),
      ['src/login.ts', 'src/utils/a.js', 'docs/a.md', 'index.ts'], ['index.tsx', 'src/a.java'],
      ['src/login.ts', 'src/utils/a.js', 'docs/a.md', 'index.ts'], []],
    ['Graph file picks include call and import relationships', async project => Promise.all(
      ['callers of loadProfile', 'callees of header', 'imports of header.ts', 'importers of profile.ts'].map(async q =>
        (await tools.graphFiles(project, q)).files)), graphProject, { ...graphProject, files: [] },
      [['src/header.ts'], ['src/profile.ts'], ['src/profile.ts'], ['src/header.ts']], [[], [], [], []]],
    ['Wizard identifies each invalid field', patch => {
      const c = draft()
      return Object.keys(c.errors({ ...c.wizard, ...patch }))
    }, {}, { name: 'debug', instructions: '', steps: [{ instructions: '' }], branches: [{ stack: '' }],
      graph: 'bad', onOpen: true, schedule: 'daily' }, [], ['name', 'instructions', 'steps', 'branches', 'graph', 'trigger']],
    ['Prompt comparison orders runs by time', runPick => withStorage([COMPARE_HANDOFF_KEY], () => {
      const c = workflows(list, { runPick })
      c.compareRuns('trace')
      const h = JSON.parse(localStorage.getItem(COMPARE_HANDOFF_KEY))
      return h && [h.left, h.right]
    }), ['new', 'old'], ['new'], ['Trace logout', 'Trace login'], null],
  ]
}

function workflowCases() {
  const detail = (entries, id = 'trace') => workflows(entries, { detail: id }).view()
  const share = tools.encodeShare({ ...trace, name: 'Profile · 日' })
  const schedule = (id, days) => ({ id, lastUsed: now - days * day, trigger: { schedule: id } })
  const source = { at: now, data: { instructions: 'Test retries.', files: ['src/ui.ts'], format: 'markdown' } }
  const stale = { ...trace, files: ['old/login.ts', 'src/u.ts', 'src/*.ts'] }
  const paths = sources.map(f => f.path)
  return [
    ['Starter library creates a fresh unused workflow', index => {
      const c = workflows([])
      c.addTemplate(index)
      return c.list.map(w => [w.category, w.uses, w.lastUsed, w.instructions.length > 0])
    }, 6, 100, [['Performance', 0, null, true]], []],
    ['Starter library has ten distinct usable recipes', templates => {
      const entries = templates.map(t => flows.fromTemplate(t))
      return [new Set(names(entries)).size, entries.filter(w => flows.normalizeWorkflow(w)).length]
    }, flows.TEMPLATES, [], [10, 10], [0, 0]],
    ['Shared links retain Unicode and remove run history', token => {
      const w = tools.decodeShare('https://local.invalid/#wf=' + token)
      return w && [w.name, w.uses, w.runs.length, w.lastUsed, w.files]
    }, share, 'broken', ['Profile · 日', 0, 0, null, trace.files], null],
    ['Encoded workflow can be reopened with a fresh identity', token => {
      const w = tools.decodeShare(token)
      return w && [w.id !== trace.id, w.steps[0].title, w.author, w.budget]
    }, share, '!', [true, 'Log', 'Tools', 'local'], null],
    ['Only overdue daily and weekly schedules are offered', entries => tools.dueWorkflows(entries, now).map(w => w.id),
      [schedule('daily', 1), schedule('weekly', 7), debug], [schedule('daily', 0), schedule('weekly', 6)], ['daily', 'weekly'], []],
    ['Branch editor selects the active stack', node => {
      const c = draft()
      c.setWizard({ node })
      const v = c.view()
      return [v.wzMainOn, v.wzBranchOn, v.wzBranchStack]
    }, 'web', 'unknown', [false, true, 'React'], [true, false, '']],
    ['Stack resolution chooses a prompt only on a matching project', project =>
      tools.pickBranch(trace, tools.stacksOf(project))?.instructions ?? null, sample, null, 'Trace React [Module] calls.', null],
    ['Builder shows files, prompt, ordered step nodes and branches', entries => {
      const c = workflows(entries)
      c.startWizard(entries[0])
      const v = c.view()
      return [keys(v.wzNodes), v.wzBranches.map(b => b.stack)]
    }, [trace], [debug], [['files', 'main', 'log', 'verify'], ['React']], [['files', 'main'], []]],
    ['Estimates include only matched workflow files', project =>
      tools.estimateFor(debug, project), sample, null, 24, 8],
    ['Empty workflow list offers all starter templates', entries => {
      const v = workflows(entries).view()
      return v.isEmpty ? v.emptyTemplates.length : 0
    }, [], list, 10, 0],
    ['Keyboard shortcut opens detail or selects a workflow', selecting => {
      const c = workflows(list, { selecting })
      cards(c.view())[0].onKey({ key: 'Enter', preventDefault() {} })
      return [c.detail || null, [...c.picked]]
    }, false, true, ['debug', []], [null, ['debug']]],
    ['Workflow cards expose token estimates', entries => cards(workflows(entries).view()).map(c => c.meta),
      [debug], [], ['1 path · ~24 tokens'], []],
    ['Cards show the first prompt line and path count', entries => cards(workflows(entries).view()).map(c =>
      [c.lineSegs[0].text, c.meta.split(' · ')[0]]),
      [{ ...debug, instructions: 'First line.\nThen another.' }], [], [['First line.', '1 path']], []],
    ['Workflow hover text includes follow-up prompts', entries => cards(workflows(entries).view()).map(c =>
      c.full.includes('3. Verify: Verify [Ticket].')), [trace], [debug], [true], [false]],
    ['Wizard only shows the active label at narrow widths', narrow => {
      const c = draft({ narrow })
      c.next()
      return keys(c.view().wzSteps.filter(s => s.showLabel))
    }, true, false, ['Prompt'], ['Basics', 'Prompt', 'Files', 'Review']],
    ['Narrow wizard updates visible step on back', narrow => {
      const c = draft({ narrow })
      c.next()
      c.next()
      const count = c.view().wzSteps.filter(s => s.showLabel).length
      c.back()
      return [count, c.view().wzSteps.find(s => s.current === 'step').key]
    }, true, false, [1, 'Prompt'], [4, 'Prompt']],
    ['Wizard draft keeps a project file after closing', name => withStorage([DRAFT_KEY], () => {
      const c = workflows()
      c.startWizard()
      c.proj.selected.add('src/login.ts')
      c.setWizard({ name })
      c.closeWizard(true)
      c.startWizard()
      return [c.wizard.restored, c.wizard.name, c.wizardFiles()]
    }), 'Timing', '', [true, 'Timing', ['src/login.ts']], [false, '', []]],
    ['Wizard review includes the selected source and prompt', step => {
      const c = workflows()
      c.startWizard(debug)
      c.setWizard({ step }, false)
      const prompt = c.view().wzPrompt
      return [prompt.includes(debug.instructions), prompt.includes('function greet'), prompt.includes('function profile')]
    }, 4, 3, [true, true, false], [false, false, false]],
    ['Back and next preserve an edited name', name => {
      const c = draft()
      c.setWizard({ name })
      c.next()
      c.back()
      c.next()
      return [c.wizard.name, c.wizard.step]
    }, 'Check timing', '', ['Check timing', 2], ['', 1]],
    ['Storage overflow switches to the isolated key-value backend', async available => {
      const db = new Map()
      const location = flows.saveWorkflows(list, {
        getItem: key => db.get(key), setItem(key, value) {
          if (!available && key === flows.KEY) throw new DOMException('full', 'QuotaExceededError')
          db.set(key, value)
        },
      })
      const rows = location === 'idb' ? await flows.loadWorkflowsIdb() : flows.parseStore(db.get(flows.KEY)).list
      return [location, db.get(flows.WHERE_KEY) ?? null, names(rows)]
    }, true, false, ['local', null, names(list)], ['idb', 'idb', names(list)]],
    ['Damaged workflow library keeps the source while resetting', raw => {
      const storage = new Map([[flows.KEY, raw]])
      const entries = flows.loadWorkflows({ getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) })
      const c = workflows(entries, { broken: storage.has(flows.BROKEN_KEY) })
      const banner = c.view().isBroken
      if (banner) c.resetBroken()
      return [banner, c.list.length, storage.get(flows.BROKEN_KEY) ?? null, c.view().isBroken]
    }, flows.exportWorkflows(list), '{bad', [false, 2, null, false], [true, 4, '{bad', false]],
    ['Repeated Amplify setup becomes a suggestion', entries => tools.suggestFromHistory([], entries).map(s => [s.name, s.count]),
      [source, source], [source], [['Test retries.', 2]], []],
    ['Search finds workflow details by note and author', search => {
      const c = workflows(list, { search })
      cards(c.view())[0]?.onOpen()
      const view = c.view()
      return [view.hasDetail, view.dNotes ?? null]
    }, 'Tools Check retries', 'absent', [true, 'Check retries'], [false, null]],
    ['Workflow search is case insensitive', search => names(cards(workflows(list, { search }).view())),
      'DeBUG', 'not present', ['Debug'], []],
    ['Prompt library draft retains placeholders and category', entries => entries.map(p => {
      const wf = flows.normalizeWorkflow(tools.fromPrompt(p))
      return [wf.category, tools.variablesOf(wf)]
    }), [{ title: 'Trace', category: 'Debugging', body: 'Trace [Module].', tags: [] }], [], [['Bug fix', ['Module']]], []],
    ['List shortcuts leave focused inputs alone', tagName => withStorage([DRAFT_KEY], () => {
      let focused = false
      const c = workflows(list, { searchRef: { current: { focus() { focused = true } } } })
      c.key({ key: '/', target: { tagName } })
      c.key({ key: 'n', target: { tagName } })
      return [focused, !!c.wizard]
    }), 'DIV', 'TEXTAREA', [true, true], [false, false]],
    ['Detail drawer resets selection on close', id => {
      const c = workflows(list, { detail: id, runPick: ['old'] })
      const v = c.view()
      v.onDetailClose?.()
      return [v.dName ?? null, c.view().hasDetail, c.runPick]
    }, 'trace', 'gone', ['Trace profile', false, []], [null, false, ['old']]],
    ['Workflow notes appear in edit and detail', notes => {
      const c = draft()
      c.view().onWzNotes(field(notes))
      c.saveWizard()
      return detail(c.list).dNotes
    }, 'Retry twice', '', 'Retry twice', ''],
    ['Search matches a workflow path and a follow-up prompt', entries =>
      ['src/ui.ts', 'timing'].map(search => names(cards(workflows(entries, { search }).view()))), list, [], [['Debug'], ['Trace profile']], [[], []]],
    ['Category and tag both constrain search results', tag =>
      names(cards(workflows(list, { search: 'profile', cat: 'Review', tag }).view())), 'review', 'tests', ['Trace profile'], []],
    ['Bulk edits touch only selected workflows', picked => {
      const c = workflows(list, { picked: new Set(picked), bulkTag: 'Release' })
      c.bulkAddTag()
      c.bulkDelete()
      const result = names(c.list)
      c.undo()
      return [result, c.list.map(w => w.tags.includes('release'))]
    }, ['debug'], [], [['Trace profile'], [true, false]], [names(list), [false, false]]],
    ['Team library preserves individual author overrides', entries => tools.validateImport(flows.exportWorkflows(entries, { author: 'Team' })).items.map(i => i.author),
      list, [], ['Team', 'Tools'], []],
    ['Bulk tag trims and deduplicates names', bulkTag => {
      const c = workflows(list, { picked: new Set(['debug', 'trace']), bulkTag })
      c.bulkAddTag()
      return c.list.map(w => w.tags)
    }, ' Review ', ' ', [['profile', 'tests', 'review'], trace.tags], [debug.tags, trace.tags]],
    ['Bulk delete is undoable only with selected items', picked => {
      const c = workflows(list, { picked: new Set(picked) })
      c.bulkDelete()
      const removed = [c.list.length, c.canUndo]
      c.undo()
      return [removed, names(c.list)]
    }, ['debug', 'trace'], [], [[0, true], names(list)], [[2, false], names(list)]],
    ['Large workflow collections render in pages of sixty', count => {
      const c = workflows(Array.from({ length: count }, (_, n) => ({ ...debug, id: 'flow-' + n })))
      const v = c.view()
      v.onMore()
      return [cards(v).length, v.hasMore, cards(c.view()).length]
    }, 500, 0, [60, true, 120], [0, false, 0]],
    ['Workflow storage round trip rejects malformed entries', text => flows.parseStore(text).list.map(w => w.id),
      flows.exportWorkflows(list), '[null,{},{"name":"No prompt"}]', ['debug', 'trace'], []],
    ['Run comparison requires exactly two selections', count => {
      const c = workflows(list, { detail: 'trace' })
      for (let i = 0; i < count; i++) c.view().dRuns[i].onPick()
      return [c.runPick, c.view().canCompareRuns]
    }, 2, 1, [['new', 'old'], true], [['new'], false]],
    ['Per-run ratings and notes stay scoped to the chosen run', id => {
      const c = workflows()
      c.rateRun('trace', id, { ok: false, note: 'Timeout' })
      return detail(c.list).dRuns.map(r => [r.badPressed, r.note])
    }, 'new', 'unknown', [[true, 'Timeout'], [false, '']], [[false, ''], [false, '']]],
    ['Rerun restores the previous values in preview', id => {
      const c = workflows()
      c.rerun('trace', id)
      return c.preview?.vars ?? null
    }, 'old', 'unknown', { Module: 'logout' }, null],
    ['Repair stale workflow paths against available source', files => {
      const c = workflows([stale], { sample: { ...sample, files } })
      c.fixPaths('trace')
      return c.list[0].files
    }, sources, [], ['src/login.ts', 'src/ui.ts', 'src/*.ts'], stale.files],
    ['Detail marks stale paths with a warning color', entries => detail(entries).dFiles.filter(f => f.stale).map(f => [f.path, f.fg]),
      [stale], [trace], [['old/login.ts', 'var(--e-red-ink)'], ['src/u.ts', 'var(--e-red-ink)']], [['tests/', 'var(--e-red-ink)']]],
    ['Fuzzy repair prefers a moved basename over a near miss', candidates => tools.fuzzyFix('old/login.ts', candidates),
      ['old/logi.ts', ...paths], ['irrelevant/file.json'], 'src/login.ts', null],
    ['Markdown playbook includes steps and optional notes', wf => {
      const md = tools.toPlaybook(wf)
      return ['## Steps', '### 2. Log', '## Notes', '## By stack'].map(heading => md.includes(heading))
    }, trace, debug, [true, true, true, true], [true, false, false, false]],
    ['Team export restores team and author metadata', meta => {
      const imported = tools.validateImport(flows.exportWorkflows(list, meta))
      return [imported.kind, imported.team, imported.author, imported.items.length]
    }, { team: 'Mobile', author: 'Library' }, {}, ['bundle', 'Mobile', 'Library', 2], ['list', '', '', 2]],
    ['Workflow export can be imported into an empty collection', entries =>
      names(tools.applyImport([], tools.validateImport(flows.exportWorkflows(entries)).items, 'merge')), list, [], names(list), []],
    ['Playbook exports source paths and required variables', wf => {
      const md = tools.toPlaybook(wf)
      return [md.includes('src/[Module].ts'), md.includes('**Ticket**'), md.includes('Review · #profile')]
    }, trace, debug, [true, true, true], [false, false, false]],
    ['Command export substitutes argument positions', wf => {
      const cmd = tools.toClaudeCommand(wf)
      return [cmd.name, cmd.text.includes('argument-hint: [Module] [Ticket]'), cmd.text.includes('Verify $2.'), cmd.text.includes('@src/ui.ts')]
    }, trace, debug, ['trace-profile.md', true, true, false], ['debug.md', false, false, true]],
    ['Duplicating workflows resets use and run history', id => {
      const c = workflows()
      c.duplicate(id)
      return [c.list.length, c.list[0].name, c.list[0].uses, c.list[0].runs.length]
    }, 'trace', 'absent', [3, 'Trace profile (copy)', 0, 0], [2, 'Debug', 0, 0]],
    ['Draft from latest Amplify copy retains file selection', history => {
      const key = 'opendevv.extras.amplify.history'
      return withStorage([key], () => {
        localStorage.setItem(key, JSON.stringify(history))
        const wf = tools.fromAmplify()
        return wf && [wf.name, wf.files, wf.format]
      })
    }, [source], [null], ['Test retries.', ['src/ui.ts'], 'markdown'], null],
    ['Workflow format menu covers seven export formats', open => {
      const c = open ? draft() : workflows()
      return keys(c.view().wzFormats ?? [])
    }, true, false, ['xml', 'markdown', 'plain', 'json', 'compact', 'gemini', 'custom'], []],
    ['Model budget survives application to Amplify', async budget =>
      (await applyToAmplify({ ...applyOnce(workflows()), budget }, sample)).c.prefs.budget, 'local', 'missing', 'local', 'legacy'],
    ['Most applied statistic opens the correct detail', entries => {
      const c = workflows(entries)
      c.view().stats.find(s => s.label === 'Most applied').onClick()
      return c.detail || null
    }, list, [debug], 'trace', null],
    ['Run history retains ten newest runs', runs => flows.normalizeWorkflow({ ...trace, runs }).runs.map(r => r.id),
      Array.from({ length: 11 }, (_, i) => ({ id: 'r' + i, at: now - i })), [], Array.from({ length: 10 }, (_, i) => 'r' + i), []],
  ]
}

export async function run() {
  // The graph uses its normal parser. Keep its disposable cache out of IndexedDB.
  const cache = new Map()
  setKvBackend({ get: async key => cache.get(key), set: async (key, value) => cache.set(key, value) })
  try {
    return await exercise([...projectCases(), ...libraryCases(), ...workflowCases()])
  } finally {
    setKvBackend(null)
  }
}
