import { exercise } from './assertions.mjs'
import { STUDIOS, StudioController } from '../../packages/extras/src/studio'
import { health, studioPower } from '../../packages/extras/src/studio/power'
import { docHealth, missingOf } from '../../packages/extras/src/studio/docHealth'
import { apiReference, brokenExamples, changelogFrom, endpointDrift, parseReflog, patchesFrom } from '../../packages/extras/src/studio/docTools'
import { brokenLinks, codeowners, docsSite, jsdocIssues, openApiFromExpress, staleCommands } from '../../packages/extras/src/studio/plus2Tools'
import { ribbonView } from '../../packages/extras/src/studio/ribbon'
import { DocLibraryController } from '../../packages/extras/src/library/docLibrary'
import { zipFiles } from '../../packages/extras/src/zip'

const file = (path, text = '') => ({ path, text })
const source = 'export function getProfile() {}'
const documented = '/** Fetch a profile. */\n' + source
const missing = '/*  Fetch a profile. */\n' + source
const routes = [file('server.js', '\napp.get("/profiles/:id", getProfile)')]
const readme = file('README.md', 'GET /profiles/{id}\nDELETE /old')
const cfg = STUDIOS.docforge
function controller(files = []) {
  return Object.assign(Object.create(StudioController.prototype), {
    cfg, featureId: cfg.id, input: '', opts: { doc: 'readme' }, output: null, history: [], historyQuery: '',
    proj: { files }, suite: { docs: [] }, versions: [], vIndex: -1, ask: '', changed() {},
  })
}

// Keep the same controller, project size and file object across all three
// phases. A normal reload would discard the cache and obscure a stale score.
function rescan(field, observe) {
  const entry = file('api.ts', documented)
  const ctl = controller([entry])
  return value => {
    entry[field] = value
    return observe(health(ctl))
  }
}

const languages = [
  ['ts', 'js', documented],
  ['py', 'py', 'def profile():\n    """Load the profile."""'],
  ['go', 'go', '// Profile returns a profile.\nfunc Profile() {}'],
  ['java', 'java', '/** Name. */\n@Override\npublic String name() { return "x"; }'],
  ['kt', 'kotlin', '/** Name. */\nfun name() = "x"'],
  ['cs', 'csharp', '/// Name\npublic class Profile {}'],
  ['rs', 'rust', '/// Profile.\npub struct Profile {}'],
  ['rb', 'ruby', '# Profile.\nclass Profile\nend'],
  ['php', 'php', '/** Name. */\nfunction name() {}'],
]

const library = new DocLibraryController(() => {})
library.entries = [
  { key: 'docforge:auth', title: 'Profile', input: 'Login', output: 'Retry requests', tool: 'docforge' },
  { key: 'docforge:roles', title: 'Profile', input: 'Login', output: 'List roles', tool: 'docforge' },
]

export async function run() {
  return exercise([
    ['DocForge updates coverage after a same-length edit', rescan('text', h => [h.score, h.documented, h.total]),
      documented, missing, [100, 1, 1], [0, 0, 1]],
    ['DocForge drops public symbols on a file rename', rescan('path', h => h.files.map(f => f.path)),
      'api.ts', 'api.md', ['api.ts'], []],
    ['DocForge selects a document and handles a missing choice', doc => {
      const view = ribbonView({ cfg, opts: { doc } })
      return [view.ribbonCount, view.ribbonTitle, view.runLabel]
    }, 'api', '', ['11 document types', 'API reference', 'Write the docs'], ['11 document types', 'README', 'Write the docs']],
    ['DocForge filters recent documents by title', query => {
      const ctl = controller()
      ctl.history = [{ id: 'one', title: 'Server overview', data: { action: 'generate' }, at: Date.now() }]
      studioPower(ctl).onHistoryQuery({ target: { value: query } })
      const view = studioPower(ctl)
      return [view.historyEmpty, view.history.map(h => h.key)]
    }, 'SERVER', 'client', [false, ['one']], [true, []]],
    ['DocForge counts public declarations outside test files', files => {
      const h = docHealth(files)
      return [h.score, h.total, h.documented, h.target]
    }, [file('api.ts', documented + '\nexport const port = 123'), file('api.test.ts', source)], [], [50, 2, 1, 80], [100, 0, 0, 80]],
    ['DocForge orders the weakest files and identifies lines', files => {
      const v = studioPower(controller(files))
      return [v.hasGaps, v.healthFiles.map(f => [f.path, f.missing])]
    }, [file('api.ts', documented), file('routes.ts', missing)], [],
      [true, [['routes.ts', 'getProfile (function, line 2)'], ['api.ts', 'All documented']]], [false, []]],
    ['DocForge restores prior versions without erasing revisions', i => {
      const ctl = controller()
      ctl.addVersion('First', 'Draft')
      ctl.addVersion('Edited', 'Revision')
      studioPower(ctl).versionChips[i]?.onClick()
      return [ctl.currentText(), ctl.versions.length, ctl.vIndex]
    }, 0, 8, ['First', 2, 0], ['Edited', 2, 1]],
    ['DocForge identifies stale links and missing anchors', files => brokenLinks(files).map(i => [i.kind, i.text]),
      [file('docs/help.md', '# Start\n[Start](#start) [Read](../README.md) [Lost](#lost) [Gone](gone.md)'), readme], [],
      [['anchor', '#lost matches no heading.'], ['link', 'gone.md does not exist.']], []],
    ['DocForge finds malformed JavaScript examples', async files => {
      const { checked, issues } = await brokenExamples(files)
      return [checked, issues.map(i => [i.doc, i.line, i.lang, !!i.error])]
    }, [file('guide.md', '```js\nconst x = 1\n```\n```js\nconst x =\n```')], [], [2, [['guide.md', 5, 'js', true]]], [0, []]],
    ['DocForge generates an API reference from actual routes', files => apiReference(files).split('\n').filter(s => s.startsWith('| GET')),
      routes, [readme], ['| GET | `/profiles/:id` | `id` | server.js:2 |'], []],
    ['DocForge groups change history by date and type', text => changelogFrom(parseReflog(text)).split('\n').filter(s => /^##|^-/.test(s)),
      'a'.repeat(40) + ' ' + 'b'.repeat(40) + ' Dev <dev@example.org> 1704067200 +0000\tcommit: fix(login): retry',
      'incomplete', ['## 2024-01-01', '### Fixed', '- retry'], []],
    ['DocForge maps ownership to unique project folders', files => codeowners(files).split('\n').filter(s => s.startsWith('/')),
      [file('api/users.ts'), file('api/profile.ts'), file('docs/index.md')], [readme], ['/api/ @api-owner', '/docs/ @docs-owner'], []],
    ['DocForge reads nine source languages and excludes test folders', dir =>
      docHealth(languages.map(([ext, , text]) => file(dir + 'profile.' + ext, text))).files.map(f => [f.lang, f.documented]).sort(),
      'src/', 'tests/', languages.map(([, name]) => [name, 1]).sort(), []],
    ['DocForge limits the visible gaps in a large project', count => {
      const files = Array.from({ length: count }, (_, i) => file('f' + i + '.ts', missing))
      const ctl = controller(files)
      return [health(ctl)?.total ?? 0, studioPower(ctl).healthFiles.length]
    }, 2001, 0, [2001, 8], [0, 0]],
    ['DocForge searches generated documents across title and output', query => {
      library.view().onQ({ target: { value: query } })
      return library.view().items.map(item => item.key)
    }, 'retry PROFILE', 'retry stale', ['docforge:auth'], []],
    ['DocForge ignores route parameter notation when checking drift', files =>
      endpointDrift(files).stale.map(s => [s.method, s.path, s.doc]),
      [...routes, readme], [readme], [['DELETE', '/old', 'README.md']], []],
    ['DocForge flags removed scripts in project instructions', files => staleCommands(files).map(i => i.text),
      [file('package.json', '{"scripts":{"test":"node test.js"}}'), file('README.md', 'pnpm test\npnpm start')], [readme],
      ['"pnpm start" is documented but package.json has no "start" script.'], []],
    ['DocForge reports argument names that changed', files => jsdocIssues(files).map(i => i.text),
      [file('api.ts', '/** @param token */\nexport function login(name) {}')], [],
      ['login(): undocumented name; @param for missing token'], []],
    ['DocForge identifies missing return docs', files => jsdocIssues(files).map(i => i.text),
      [file('api.js', '/** Port */\nexport function port() { return 123 }')], [],
      ['port() returns a value but has no @returns.'], []],
    ['DocForge generates required OpenAPI path parameters', files => openApiFromExpress(files).split('\n').map(s => s.trim()).filter(s => /^\/|^- name:|^required:/.test(s)),
      routes, [readme], ['/profiles/{id}:', '- name: id', 'required: true'], []],
    ['DocForge matches suggested comments to attached source', files =>
      patchesFrom('## api.ts\n```ts\n' + documented + '\n```', files).map(p => [p.path, p.before, p.after, p.added, p.removed]),
      [file('api.ts', source)], [file('other.ts', source)], [['api.ts', source, documented, 1, 0]], []],
    ['DocForge preserves script line numbers in component files', files => docHealth(files).files.map(f => missingOf(f)),
      ['Vue.vue', 'Svelte.svelte'].map(path => file(path, '<script>\n' + source + '\n</script>\nexport const text = 1')), [],
      [['getProfile (function, line 2)'], ['getProfile (function, line 2)']], []],
    ['DocForge packages the site navigation and pages', async docs => {
      const body = await zipFiles(docsSite(docs, 'Profiles')).text()
      return [body.startsWith('PK'), body.includes('docs/index.md'), body.includes('mkdocs.yml'),
        body.includes('docs/api-guide.md'), body.includes('  - API guide: api-guide.md'), body.includes('Read the profile')]
    }, [{ label: 'API guide', text: 'Read the profile' }], [], [true, true, true, true, true, true], [true, true, true, false, false, false]],
  ])
}
