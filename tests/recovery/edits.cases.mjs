import { exercise } from './assertions.mjs'
import {
  diffModel, hunkLines, hunkPatch, merge, paint, splitRows, unifiedRows, wordDiff,
} from '../../packages/extras/src/compare/hunks.ts'
import {
  factsNote, hunksForModel, moves, parseIntents, reviewRefs, riskOf, sha256, sniffBytes, textInfo,
} from '../../packages/extras/src/compare/analysis.ts'
import { compareBinaries, compareFolders, compareFoldersAsync } from '../../packages/extras/src/compare/folders.ts'
import { merge3, parseConflicts, render } from '../../packages/extras/src/compare/merge3.ts'
import { parseStructured, parseUnifiedDiff, structuralDiff } from '../../packages/extras/src/compare/structure.ts'
import { htmlReport, markdownReport } from '../../packages/extras/src/compare/report.ts'
import { diffSvg, drawRows, pdfLines, textPdf } from '../../packages/extras/src/compare/exportDiff.ts'

// Keep the two edits separated by an unchanged line. A regression that
// merges unrelated hunks would apply both edits when accepting just one.
const original = 'retry = 1\nlisten()\nport = 80'
const revised = 'retry = 2\nlisten()\nport = 81'
const change = diffModel(original, revised)
const reportFile = { path: 'src/a&b.js', before: 'port = 80', after: 'port = 81', status: 'modified' }
const patch = '--- a/run.js\n+++ b/run.js\n@@ -3,1 +3,1 @@\n-port = 80\n+port = 81\n'
const marker = 'pre\n<<<<<<< mine\nlocal\n||||||| base\nbase\n=======\nremote\n>>>>>>> theirs\npost'
const conflict = merge3('pre\nbase\npost', 'pre\nlocal\npost', 'pre\nremote\npost')
const source = (path, text) => ({ path, text, size: new TextEncoder().encode(text).length })
const oldFile = source('old.js', original)
const newFile = source('new.js', original)
const folders = (right, renames = true) => compareFolders([oldFile], right, { renames, ignore: 'dist/', ignoreWs: false })
const foldKeys = rows => rows.filter(r => r.type === 'fold').map(r => r.key)
const headerIds = rows => rows.filter(r => r.type === 'hunk').map(r => r.hunk.id)
const warnings = (a, b) => factsNote(textInfo(a), textInfo(b))
const decoded = bytes => sniffBytes(Uint8Array.from(bytes).buffer)
const comparison = [
  ['File Compare builds file rows with original line numbers', files => files.map(f =>
    splitRows(diffModel(f.before, f.after), 1).filter(r => r.type === 'line').map(r => [f.path, r.left.num, r.right.num])),
    [reportFile], [], [[['src/a&b.js', '1', '1']]], []],
  ['File Compare keeps paired edits together only in split view', after => {
    const m = diffModel('a', after)
    return [splitRows(m, 1).map(r => r.type), unifiedRows(m, 1).map(r => r.side?.kind || r.type)]
  }, 'b', 'a', [['hunk', 'line'], ['hunk', '-', '+']], [['fold'], ['fold']]],
  ['File Compare matches reindented moved blocks', tail => moves(diffModel(
    'one\ntwo\nthree\na\nb\nc\nd', 'a\nb\nc\nd' + tail)),
    '\n  one\n  two\n  three', '\n  one\n  two', [{ from: 0, to: 1, lines: 3 }], []],
  ['File Compare selects only the requested hunk', id => hunkLines(change, id),
    1, 5, [['port = 80'], ['port = 81']], [[], []]],
  ['File Compare highlights the changed word', after => wordDiff('return old()', after)
    .map(parts => parts.filter(p => p.changed).map(p => p.text)),
    'return next()', 'return old()', [['old'], ['next']], [[], []]],
  ['File Compare preserves changed flags through syntax coloring', lang =>
    paint([{ text: 'return', changed: true }], lang, true).map(p => [p.text, p.kind, p.changed]),
    'javascript', '', [['return', 'kw', true]], [['return', 'plain', true]]],
  ['File Compare distinguishes renames from deletions', files => folders(files).entries
    .map(e => [e.oldPath ?? null, e.path, e.status]), [newFile], [], [['old.js', 'new.js', 'renamed']], [[null, 'old.js', 'removed']]],
  ['File Compare detects renamed files with edits', file => {
    const { renamed, added, removed, add, del } = folders([file]).stats
    return [renamed, added, removed, add, del]
  }, source('new.js', original + '\nstart()'), source('new.md', original), [1, 0, 0, 1, 0], [0, 1, 1, 3, 3]],
  ['File Compare pairs each rename once and ignores build artifacts', rename =>
    folders([source('dist/build.js', original), newFile, source('other.js', original + '\nextra')], rename)
      .entries.map(e => [e.path, e.status]),
    true, false, [['new.js', 'renamed'], ['other.js', 'added']], [['new.js', 'added'], ['old.js', 'removed'], ['other.js', 'added']]],
  ['File Compare combines filters without dropping substantive changes', options => {
    const m = diffModel('Run() // one\nlimit=1', '   run() // two\nlimit=2', options)
    return [m.add, m.del, hunkLines(m, 0)]
  }, { ignoreWs: true, ignoreCase: true, ignoreComments: true }, {},
  [1, 1, [['limit=1'], ['limit=2']]], [2, 2, [['Run() // one', 'limit=1'], ['   run() // two', 'limit=2']]]],
  ['File Compare reports each batch against the total path count', async count => {
    const files = Array.from({ length: count }, (_, i) => source(i + '.js', 'x'))
    const progress = []
    await compareFoldersAsync([], files, { ignore: '', renames: false }, (i, n) => progress.push([i, n]))
    return progress
  }, 41, 0, [[40, 41], [41, 41]], []],
  ['File Compare cancels long folder comparisons after one batch', async cancel => {
    const signal = new AbortController()
    const files = Array.from({ length: 85 }, (_, i) => source(i + '.js', 'x'))
    const progress = []
    try {
      const { stats } = await compareFoldersAsync([], files, { ignore: '', renames: false }, i => {
        progress.push(i)
        if (cancel) signal.abort()
      }, signal.signal)
      return [progress, stats.total]
    } catch (error) {
      if (error.name !== 'AbortError') throw error
      return [progress, error.name]
    }
  }, false, true, [[40, 80, 85], 85], [[40], 'AbortError']],
  ['File Compare distinguishes identical sizes from matching binary digests', async bytes => {
    const row = size => [{ path: 'cover.bin', reason: 'binary', size }]
    const [{ status }] = compareBinaries(row(3), row(bytes.length))
    const digest = await sha256(Uint8Array.from(bytes).buffer)
    return [status, digest]
  }, [97, 98, 99], [], ['same size', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['size changed', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855']],
  ['File Compare keeps hidden comment locations', ignoreComments => {
    const m = diffModel('// old\na', '// new\nb', { ignoreComments })
    return [m.hidden, m.hunks[0].aStart, merge(m, new Set([0]))]
  }, true, false, [2, 2, '// old\nb'], [0, 1, '// new\nb']],
  ['File Compare folds case only on request', ignoreCase =>
    diffModel('READY', 'ready', { ignoreCase }).hunks.length, true, false, 0, 1],
  ['File Compare ignores reordered shared imports but retains new imports', extra =>
    hunkLines(diffModel('import a\nimport b', 'import b\nimport a' + extra, { ignoreImports: true }), 0),
    '\nimport c', '', [[], ['import c']], [[], []]],
  ['File Compare discards unknown hunks from intent groups', groups => parseIntents({ groups }, 2),
    [{ intent: 'retry', hunks: [1, 3] }, { intent: 'port', hunks: [2] }], [{ hunks: [0, 3] }],
    [{ intent: 'retry', summary: '', hunks: [0] }, { intent: 'port', summary: '', hunks: [1] }], []],
  ['File Compare escapes the HTML report and handles empty results', files => {
    const html = htmlReport('A < B', files, false)
    return [html.includes('<title>A &lt; B</title>'), html.includes('src/a&amp;b.js'), html.includes('<mark>81</mark>'), html.includes('No differences.')]
  }, [reportFile], [], [true, true, true, false], [true, false, false, true]],
  ['File Compare exports both sides into HTML and Markdown', files => {
    const html = htmlReport('Review', files, false)
    return [html.includes('<mark>80</mark>'), html.includes('<mark>81</mark>'),
      markdownReport('Review', files, false).includes('@@ -1,1 +1,1 @@\n-port = 80\n+port = 81')]
  }, [reportFile], [], [true, true, true], [false, false, false]],
  ['File Compare distinguishes value changes from missing or malformed documents', text => {
    const parsed = parseStructured(text)
    return parsed && structuralDiff({ retries: 2 }, parsed.data)
  }, '{"retries":"2"}', '{"retries"', [{ path: 'retries', kind: 'type', before: '2', after: '"2"' }], null],
  ['File Compare compares YAML to JSON by nested keys', yaml => {
    const parsed = parseStructured(yaml, 'config.yml')
    return parsed && structuralDiff(parseStructured('{"api":{"ports":[80,81]}}').data, parsed.data)
  }, 'api:\n  ports: [80, 82]', '', [{ path: 'api.ports[1]', kind: 'changed', before: '81', after: '82' }], null],
  ['File Compare keeps conflict markers until resolved', choice => render(conflict.chunks, choice, true),
    { 0: 'theirs' }, {}, 'pre\nremote\npost', marker],
  ['File Compare merges independent edits and marks overlaps', other => {
    const { chunks, conflicts } = merge3(original, 'retry = 2\nlisten()\nport = 80', other)
    return [conflicts, render(chunks, { 0: 'base' })]
  }, 'retry = 1\nlisten()\nport = 81', 'retry = 3\nlisten()\nport = 80', [0, revised], [1, original]],
  ['File Compare can keep both edits or restore the ancestor', choice =>
    render(conflict.chunks, { 0: choice }), 'both', 'base', 'pre\nlocal\nremote\npost', 'pre\nbase\npost'],
  ['File Compare reconstructs all conflict sides with shared context', parseConflicts,
    marker, 'pre\npost', { mine: 'pre\nlocal\npost', theirs: 'pre\nremote\npost', base: 'pre\nbase\npost', count: 1 }, null],
  ['File Compare imports patches with line counts and a filename', parseUnifiedDiff, patch, 'port = 80',
    [{ path: 'run.js', oldPath: 'run.js', before: 'port = 80', after: 'port = 81', add: 1, del: 1 }], []],
  ['File Compare renders both sides of a pasted patch', text => parseUnifiedDiff(text).map(f =>
    drawRows(diffModel(f.before, f.after), 'unified', 3, 20).map(row => row.text)),
    patch, '', [['@@ -1,1 +1,1 @@', 'port = 80', 'port = 81']], []],
  ['File Compare exports visible changes as escaped SVG text', after => {
    const svg = diffSvg(drawRows(diffModel('old', after), 'split', 3, 20), 'File <a>', true)
    return [svg.includes('File &lt;a&gt;'), svg.includes('&lt;new&gt;'), svg.includes('@@ -1,1 +1,1 @@')]
  }, '<new>', 'old', [true, true, true], [true, false, false]],
  ['File Compare includes the unified additions in a PDF report', async models => {
    const lines = pdfLines(models.map(model => ({ path: 'run.js', status: 'edited', model })), [])
    const pdf = textPdf('Review', lines)
    const text = await pdf.text()
    return [pdf.type, text.startsWith('%PDF-1.4'), text.endsWith('%%EOF'), text.includes('+ port = 81')]
  }, [change], [], ['application/pdf', true, true, true], ['application/pdf', true, true, false]],
  ['File Compare exports only the selected patch', id => hunkPatch(change, id, 'run.js'), 1, -1, patch, ''],
  ['File Compare attributes risk to auth, SQL and billing edits', riskOf, ['login()', 'SELECT amount FROM invoices'], [],
    { score: 75, level: 'high', areas: ['auth', 'SQL', 'money'] }, { score: 0, level: 'low', areas: [] }],
  ['File Compare agrees on hunk numbers across both views and the prompt', after => {
    const m = diffModel(original, after)
    return [headerIds(splitRows(m, 1)), headerIds(unifiedRows(m, 1)), hunksForModel(m).match(/Hunk \d+/g) || []]
  }, revised, original, [[0, 1], [0, 1], ['Hunk 1', 'Hunk 2']], [[], [], []]],
  ['File Compare expands only the selected fold', keys =>
    foldKeys(splitRows(change, 0, 10, new Set(keys))), ['f2'], [], [], ['f2']],
  ['File Compare translates line numbers around inserted lines', after =>
    diffModel('one\ntwo', after).hunks, 'one\nnew\ntwo', 'one\ntwo', [{ id: 0, aStart: 2, bStart: 2, del: 0, add: 1 }], []],
  ['File Compare maps review references to the nearest file edit', review =>
    reviewRefs(review, change, 'src/run.js'), 'src/run.js:3 and line 3', 'worker.js:3',
    [{ label: 'run.js:3', line: 3, hunk: 1 }], []],
  ['File Compare accepts only selected changes while retaining original line endings', selected =>
    merge(diffModel(original.replaceAll('\n', '\r\n'), revised), new Set(selected)),
    [0], [], 'retry = 2\r\nlisten()\r\nport = 80', original.replaceAll('\n', '\r\n')],
  ['File Compare ignores stale hunk IDs when merging', ids => merge(change, new Set(ids)),
    [0, 1], [5], revised, original],
  ['File Compare explains line ending differences', text => warnings('a\r\n', text), 'a\n', 'a\r\n',
    ['Line endings differ: left CRLF, right LF. Lines are compared without them.'], []],
  ['File Compare reports trailing whitespace without counting blank lines', text => warnings('a \n', text),
    'a\n \n', 'a \n', ['Trailing whitespace: 1 line on the left, 0 on the right.'], []],
  ['File Compare reports a change from tabs to spaces', text => warnings('\ta', text),
    '  a', 'a', ['Indentation differs: left uses tabs, right uses spaces.'], []],
  ['File Compare flags the text fallback for invalid UTF-8', bytes => decoded(bytes).encoding,
    [0xc3, 0xa9], [0xe9], 'UTF-8', 'Windows-1252 (not valid UTF-8)'],
  ['File Compare distinguishes Unicode byte order marks from binary data', sides =>
    sides.map(bytes => { const file = decoded(bytes); return [file.encoding, file.text] }),
    [[255, 254, 65, 0], [254, 255, 0, 66]], [[0], []], [['UTF-16 LE', 'A'], ['UTF-16 BE', 'B']], [['binary', ''], ['UTF-8', '']]],
  ['File Compare totals changed files and lines without ignored paths', files => {
    const s = folders(files).stats
    return [s.total, s.modified, s.removed, s.add, s.del, s.changedPct]
  }, [source('old.js', revised), source('dist/copy.js', original)], [], [1, 1, 0, 2, 2, 100], [1, 0, 1, 0, 3, 100]],
  ['File Compare computes similarity from shared lines', text => {
    const m = diffModel(original, text)
    return [m.add, m.del, m.hunks.length, m.similarity]
  }, revised, original, [2, 2, 2, 1 / 3], [0, 0, 0, 1]],
]

import { decodeBytes, readEntries, sampleProject, toFile } from '../../packages/extras/src/files.ts'
import { ProjectState } from '../../packages/extras/src/project.ts'
import { rankFiles } from '../../packages/extras/src/rank.ts'
import { openUrl } from '../../packages/extras/src/studio/openIn.ts'
import { AmplifyPlus } from '../../packages/extras/src/amplify/plus.ts'
import { QuickOpen } from '../../packages/extras/src/amplify/quickOpen.ts'
import { buildPrompt, compactText } from '../../packages/extras/src/amplify/format.ts'
import { DECORATORS, detectIntents } from '../../packages/extras/src/amplify/library.ts'
import {
  colorSegments, connectionBudget, costRows, duplicateGroups, lineChanges, lintInstructions, mentionedSymbols,
  promptScore, reconcile, sliceText, splitInTwo, symbolsOf, trimToFit,
} from '../../packages/extras/src/amplify/power.ts'

const login = toFile('src/login.ts', 'export function login() {}')
const helper = toFile('src/api.ts', 'fetchProfile()')
const projectFiles = [login, helper]
const paths = files => files.map(f => f.path)
// Assign an in-memory project directly. Opening the picker would also update
// recent workspaces, which is outside these ranking and selection checks.
function picker(files = projectFiles) {
  const p = new ProjectState(() => {}, { createRef: () => ({ current: null }) })
  p.project = { name: 'auth', kind: 'files', files, skipped: 0 }
  return p
}

function prepare(files = projectFiles) {
  const proj = picker(files)
  proj.setAll(true)
  return new AmplifyPlus({ proj, prefs: { orderByRelevance: true, repoMap: true } }, () => {})
}

const parts = { instructions: 'Check login', projectName: 'auth', decorators: [], includeFiles: true, includeMap: false }
const snippets = 'import x from "x"\nfunction retryLogin() {\n  return x()\n}\nfunction logout() {\n  return null\n}'
const lint = text => lintInstructions(text, { files: 1, testCommand: '', criteria: '' })
const goal = 'Return a patch for login.ts only, and verify the result with tests.'
const contexts = [{ path: 'src/a', tokens: 6 }, { path: 'src/b', tokens: 4 }, { path: 'test/a', tokens: 10 }]
const looseFile = (path, text) => ({ path, file: new File([text], path) })
const amplification = [
  ['Amplify expands a project folder to its children', files => {
    const p = picker(files)
    p.tree = true
    p.view().fileRows[0]?.onCaret()
    return p.view().fileRows.map(f => f.name)
  }, projectFiles, [], ['src/', 'api.ts', 'login.ts'], []],
  ['Amplify exposes checked file rows', path => {
    const p = picker()
    p.tree = true
    p.expanded.add('src')
    p.view().fileRows.find(f => f.key === path)?.onToggle()
    return p.view().fileRows.filter(f => f.checked).map(f => f.key)
  }, login.path, 'gone.ts', [login.path], []],
  ['Amplify keeps partial and full folder selections distinct', folder => {
    const p = picker()
    p.tree = true
    p.toggle(login.path)
    const before = p.view().fileRows[0].mixed
    p.toggleFolder(folder)
    return [before, p.view().fileRows[0].checked, p.files.length]
  }, 'src', 'missing', [true, true, 2], [true, false, 1]],
  ['Amplify totals tokens in a collapsed folder', files => {
    const p = picker(files)
    p.tree = true
    return p.view().fileRows.map(f => f.tokens)
  }, projectFiles, [], ['13'], []],
  ['Amplify includes a names-only project tree in the prompt', files =>
    JSON.parse(buildPrompt({ ...parts, ...prepare(files).extras(), includeFiles: false, files }, 'json')).repo_map,
    projectFiles, [], 'auth\n└── src\n    ├── api.ts\n    └── login.ts', 'auth'],
  ['Amplify previews a quick open match', query => {
    const q = new QuickOpen(picker(), () => {})
    q.show()
    q.view().onQoQuery({ target: { value: query } })
    return [q.view().qoPreviewPath, q.view().qoPreviewCode]
  }, 'api', 'missing', [helper.path, helper.text], ['', '']],
  ['Amplify strips comments from selected files only', path => {
    const x = prepare([toFile('a.ts', '// note\nrun()'), toFile('b.ts', '// keep\nrun()')])
    x.strip.add(path)
    return x.promptFiles().map(f => f.text)
  }, 'a.ts', 'missing', ['run()', '// keep\nrun()'], ['// note\nrun()', '// keep\nrun()']],
  ['Amplify ranks exact path matches before incidental mentions', query => paths(rankFiles([
    toFile('readme.md', 'login login login'), helper, login], query)), 'login', 'unrelated', [login.path, 'readme.md'], []],
  ['Amplify selects ranked files from a task', task => {
    const p = picker()
    return [p.smartPick(task, 1), paths(p.files)]
  }, 'Fix login', 'Fix it', [1, [login.path]], [0, []]],
  ['Amplify reports matching identifiers without common instruction words', query => {
    const p = picker()
    p.smartPick(query)
    return [...p.matched]
  }, 'Please update fetchProfile', 'Please update files', [[helper.path, ['fetch', 'profile']]], []],
  ['Amplify normalizes the best relevance score and observes the result cap', limit =>
    rankFiles(projectFiles, 'login api', limit).map(f => f.relevance), 1, 0, [1], []],
  ['Amplify sample matches include the login route and a test', query => {
    const top = paths(rankFiles(sampleProject().files, query, 3))
    return [top.length, top.includes('server/routes/auth.ts'), top.some(p => p.startsWith('tests/'))]
  }, 'Add rate limiting to the login route and write tests for it.', '', [2, true, true], [0, false, false]],
  ['Amplify renders custom templates with empty file blocks', files =>
    buildPrompt({ ...parts, files, template: '{{project}} {{#files}}[{{path}}]{{/files}} {{instructions}}' }, 'custom'),
    projectFiles, [], 'auth [src/login.ts][src/api.ts] Check login', 'auth  Check login'],
  ['Amplify pairs Gemini request parts with file metadata', files => {
    const { request, metadata } = JSON.parse(buildPrompt({ ...parts, files }, 'gemini'))
    return [metadata.project, paths(metadata.files), request.contents[0].role, request.contents[0].parts.length]
  }, [login], [], ['auth', [login.path], 'user', 2], ['auth', [], 'user', 1]],
  ['Amplify matches the performance intent with optional guidance', task =>
    detectIntents(task).map(i => [i.group, i.guidance]), 'Reduce login latency', '', [['Optimization', 'Give current numbers and the target.']], []],
  ['Amplify ranks intent matches by frequency', task => detectIntents(task).map(i => i.id),
    'Explain why login fails with an error', 'login', ['fix_bug', 'explain_code'], []],
  ['Amplify appends only selected reasoning styles', ids => {
    const decorators = DECORATORS.filter(d => ids.includes(d.id))
    const text = buildPrompt({ ...parts, decorators, files: [] }, 'plain')
    return [text.includes('findings ranked by severity'), text.includes('Focus on performance')]
  }, ['review'], [], [true, false], [false, false]],
  ['Amplify omits the prompt from unsupported chat links', id => {
    const link = openUrl(id, 'A&B')
    return [link.prefilled, new URL(link.url).searchParams.get('q')]
  }, 'chatgpt', 'gemini', [true, 'A&B'], [false, null]],
  ['Amplify encodes prefill queries and omits oversized prompts', text =>
    ['claude', 'chatgpt', 'perplexity'].map(id => new URL(openUrl(id, text).url).searchParams.get('q')),
    'a&b', 'z'.repeat(12001), ['a&b', 'a&b', 'a&b'], [null, null, null]],
  ['Amplify trims low relevance context first and keeps pins under pressure', limit => {
    const drop = trimToFit(contexts, limit, { pinned: new Set(['src/a']), relevance: new Map([['test/a', 1]]) })
    return [drop, splitInTwo(contexts.filter(f => !drop.includes(f.path)))]
  }, 16, 0, [['src/b'], [['test/a'], ['src/a']]], [['src/b', 'test/a'], [['src/a'], []]]],
  ['Amplify splits context without separating a fitting folder', splitInTwo,
    contexts, [], [['src/a', 'src/b'], ['test/a']], [[], []]],
  ['Amplify references images without embedding their data', attachments => {
    const x = prepare()
    x.attachments = attachments
    return x.extras().finish
  }, [{ name: 'screenshot.png', dims: '300×200', size: 100 }], [],
  'Images (attached separately in this chat):\n- screenshot.png (300×200)', ''],
  ['Amplify slices selected symbols while preserving imports', task => {
    const keep = mentionedSymbols(symbolsOf('main.ts', snippets), task)
    const result = sliceText('main.ts', snippets, keep)
    return [result.startsWith('import x'), result.includes('retryLogin'), result.includes('logout'), result.includes('left out')]
  }, 'Check retry login', 'missing', [true, true, false, true], [true, true, true, false]],
  ['Amplify limits the prompt to a named function', instructions => {
    const x = prepare([toFile('main.ts', snippets)])
    x.c.instructions = instructions
    x.c.prefs.onlyMentioned = true
    const [f] = x.promptFiles()
    return [f.text.includes('retryLogin'), f.text.includes('logout')]
  }, 'Check logout', '', [false, true], [true, true]],
  ['Amplify exposes top-level function boundaries for partial includes', text =>
    symbolsOf('main.ts', text).map(s => [s.name, s.line, s.end]), snippets, '', [['retryLogin', 2, 4], ['logout', 5, 7]], []],
  ['Amplify recognizes complete instructions and actionable fixes', task => lint(task).filter(i => i.fix)
    .map(i => [i.id, i.fix.kind]), goal, 'improve it', [], [['format', 'append'], ['constraints', 'append'], ['finish', 'criteria']]],
  ['Amplify identifies vague requests missing constraints and output format', task => lint(task).map(i => i.id),
    'make it work', '', ['vague', 'short', 'format', 'constraints', 'finish'], []],
  ['Amplify highlights XML tags separately from content', text => {
    const runs = colorSegments(text, 'xml')
    return [runs.map(r => r.t), new Set(runs.map(r => r.c)).size]
  }, '<file>login</file>', 'login', [['<file>', 'login', '</file>'], 2], [['login'], 1]],
  ['Amplify counts duplicate lines in prompt revisions', text => lineChanges('a\na\nb', text),
    'a\nb\nc', 'a\na\nb', { added: 1, removed: 1 }, { added: 0, removed: 0 }],
  ['Amplify compact text removes Python notes and preserves the shebang', path =>
    compactText('#!/bin/python\n# note\n\n\nrun()', path), 'run.py', 'run.txt',
    '#!/bin/python\n\nrun()', '#!/bin/python\n# note\n\nrun()'],
  ['Amplify lists binary and large files separately', async names => {
    const result = await readEntries(names.map(path => looseFile(path, path.endsWith('ts') ? 'a'.repeat(1_100_000) : '')), 'demo')
    return [paths(result.files), result.excluded.map(f => f.reason)]
  }, ['logo.png', 'big.ts'], [], [[], ['binary', 'large']], [[], []]],
  ['Amplify applies nested ignore patterns only beneath their folder', async patterns => {
    const p = await readEntries([looseFile('src/.gitignore', patterns), looseFile('src/a.log', 'a'), looseFile('a.log', 'b')], 'demo')
    return paths(p.excluded)
  }, '*.log', '', ['src/a.log'], []],
  ['Amplify keeps pinned files even with no smart matches', task => {
    const p = picker()
    p.togglePin(helper.path)
    p.smartPick(task)
    return paths(p.files)
  }, 'login', '', [login.path, helper.path], [helper.path]],
  ['Amplify shows the estimated input price for a recognized model', id =>
    costRows(1_000_000, id).filter(r => r.mine).map(r => r.text), 'deepseek-flash', 'unpriced', ['$0.300'], []],
  ['Amplify switches context class for a local connection', provider =>
    connectionBudget('model-mini', provider), 'ollama', '', 'local', 'mini'],
  ['Amplify respects the content toggle in four copy formats', includeFiles =>
    ['plain', 'xml', 'compact', 'json'].map(f => buildPrompt({ ...parts, files: [helper], includeFiles }, f).includes(helper.text)),
    true, false, [true, true, true, true], [false, false, false, false]],
  ['Amplify keeps user instructions outside file contents across formats', instructions => {
    const input = { ...parts, files: [helper], instructions }
    return [buildPrompt(input, 'xml').includes('<instructions>'), buildPrompt(input, 'markdown').includes('## Instructions'),
      JSON.parse(buildPrompt(input, 'json')).instructions ?? null, buildPrompt(input, 'compact').includes('TASK')]
  }, 'List tests', '', [true, true, 'List tests', true], [false, false, null, false]],
  ['Amplify produces stable text for each core format', instructions =>
    ['plain', 'xml', 'compact', 'json'].map(f => buildPrompt({ ...parts, files: [], instructions }, f)),
    'Run', '', ['INSTRUCTIONS\nRun', '<instructions>\nRun\n</instructions>', 'TASK\nRun', '{\n  "project": "auth",\n  "instructions": "Run"\n}'],
    ['', '', '', '{\n  "project": "auth"\n}']],
  ['Amplify retains readable files when another read fails', async blocked => {
    const bad = { path: 'lost.ts', file: { size: 4, arrayBuffer: async () => { throw new Error('Unavailable') } } }
    const result = await readEntries([looseFile('ok.ts', 'a'), blocked ? bad : looseFile('lost.ts', 'b')], 'demo')
    return [paths(result.files), result.errors]
  }, false, true, [['lost.ts', 'ok.ts'], []], [['ok.ts'], [{ path: 'lost.ts', error: 'Unavailable' }]]],
  ['Amplify orders the final prompt by relevance', task => {
    const p = picker()
    p.smartPick(task)
    p.setAll(true)
    return paths(new AmplifyPlus({ proj: p, prefs: { orderByRelevance: true } }, () => {}).promptFiles())
  }, 'fetch profile', '', [helper.path, login.path], [login.path, helper.path]],
  ['Amplify follows unambiguous renames and leaves conflicts missing', files =>
    reconcile(['a.ts', 'b.ts'], files), ['src/a.ts', 'b.ts'], ['src/a.ts', 'lib/a.ts'],
    { keep: ['b.ts'], moved: [{ from: 'a.ts', to: 'src/a.ts' }], missing: [] }, { keep: [], moved: [], missing: ['a.ts', 'b.ts'] }],
  ['Amplify finds matching lines when contents are searchable', enabled => {
    const p = picker()
    p.filter = 'fetchProfile'
    p.searchContents = enabled
    return p.view().fileRows.map(row => row.hit)
  }, true, false, ['L1: fetchProfile()'], []],
  ['Amplify returns a filter error for incomplete expressions', pattern => {
    const p = picker()
    p.filter = pattern
    p.regex = true
    return [paths(p.visible()), p.view().hasFilterError]
  }, '/(api|util)\\.ts$', '(', [[helper.path], false], [[], true]],
  ['Amplify respects exclusion globs even for pinned files', rules => {
    const p = picker()
    p.togglePin(helper.path)
    p.setExclude(rules)
    p.smartPick('login')
    return paths(p.files)
  }, ['**/api.ts'], [], [login.path], [login.path, helper.path]],
  ['Amplify applies globs to current selection and visible files', rules => {
    const p = picker()
    p.setAll(true)
    p.setExclude(rules)
    return [p.files.length, p.visible().length]
  }, ['src/*.ts'], [], [0, 0], [2, 2]],
  ['Amplify retains carriage returns and flags the byte order mark', bytes => {
    const d = decodeBytes(Uint8Array.from(bytes).buffer)
    const file = toFile('test.ts', d.text, d)
    return [file.text, picker([file]).view().fileRows[0].flags]
  }, [239, 187, 191, 97, 13, 10], [97, 10], ['a\r\n', 'CRLF · BOM'], ['a\n', '']],
  ['Amplify warns about lossy text decoding', bytes => {
    const d = decodeBytes(Uint8Array.from(bytes).buffer)
    return picker([toFile('test.ts', d.text, d)]).view().fileRows[0].flags
  }, [97], [255], '', 'not UTF-8'],
  ['Amplify virtualizes long lists while scrolling to the final row', count => {
    const p = picker(Array.from({ length: count }, (_, i) => toFile(i + '.ts', 'x')))
    const first = p.view()
    p.onListScroll({ currentTarget: { scrollTop: count * 34 } })
    const last = p.view()
    return [first.fileRows.length, first.padBottom, last.fileRows.at(-1)?.name ?? null, last.padBottom]
  }, 5000, 0, [60, '167960px', '4999.ts', '0px'], [0, '0px', null, '0px']],
  ['Amplify distinguishes duplicate content from unrelated files', files =>
    duplicateGroups(files), [login, toFile('lib/login.ts', login.text)], projectFiles, [[login.path, 'lib/login.ts']], []],
  ['Amplify preserves both versions of a dropped file with a conflicting path', text => {
    const p = picker([login])
    const { renamed } = p.addFiles([toFile(login.path, text)])
    return [renamed, paths(p.files), p.project.files.find(f => f.path === login.path).text]
  }, 'other', login.text, [1, ['dropped/src/login.ts'], login.text], [0, [login.path], login.text]],
  ['Amplify appends the test command only when specified', command => {
    const x = prepare()
    x.testCommand = command
    return JSON.parse(buildPrompt({ ...parts, files: [], ...x.extras() }, 'json')).instructions
  }, 'pnpm test', '', 'Check login\n\nWhen you are done, run \x60pnpm test\x60; it must pass.', 'Check login'],
  ['Amplify scores clarity, context and constraints and supplies fixes', task => {
    const issues = lint(task)
    return [promptScore(task, issues, { files: 1, maps: true, mentionsFiles: true, overBudget: false }), issues.filter(i => i.fix).length]
  }, goal, 'improve it', [{ total: 100, clarity: 100, context: 100, constraints: 100 }, 0],
  [{ total: 60, clarity: 55, context: 100, constraints: 25 }, 3]],
]

import { detectStack, frameworkFor, testPathFor } from '../../packages/extras/src/testpilot/detect.ts'
import { parseCoverage } from '../../packages/extras/src/testpilot/coverage.ts'
import { parseOutput, mergeResults, renderResult, planRows } from '../../packages/extras/src/testpilot/output.ts'
import { analyzeQuality } from '../../packages/extras/src/testpilot/quality.ts'
import {
  badgeSvg, badImports, ciSnippet, flaky, gapSentence, learnStyle, mergeInto,
  monorepoPackages, mutationEstimate, parseJUnit, smells, testPilotPlus,
} from '../../packages/extras/src/testpilot/plus.ts'

// Exercise the actual view models and handlers with no connected provider,
// project handles, or generated code execution.
function pilot(files = []) {
  return {
    proj: { project: { files } }, stack: detectStack(files), focus: '', history: [], runPlans: [],
    plans: () => [], targets: () => [], agents: () => [], testedShare: () => 0, module: () => null,
    framework: () => 'vitest', paint() {}, moduleLabel: id => id,
  }
}
function focusChip(id, text) {
  const model = pilot()
  const chip = testPilotPlus(model).tpChips.find(row => row.key === id)
  chip?.onClick()
  chip?.onClick()
  return [model.focus.includes(text), model.focus.split('\n').length, testPilotPlus(model).tpChips.some(row => row.on)]
}
function convention(files, text) {
  const model = pilot(files)
  const view = testPilotPlus(model)
  view.onTpConvention()
  return [view.tpHasConvention, model.focus.includes(text)]
}
function destination(path, occupied) {
  const stack = detectStack([toFile(path, '')])
  return testPathFor(path, { stack, framework: stack.framework, type: 'unit', location: 'convention', used: p => p === occupied })
}
const suite = 'it("signs in", () => expect(login()).toBe(1))'
const unit = { name: 'login', id: 'login.ts#login', effects: [], reasons: [], kind: 'function', line: 2, branches: 1 }
const generated = code => ({ path: 'login.test.js', code, agent: 'unit', fence: 'js', done: true })
const batch = { plan: '| login | signs in | unit |', files: [generated(suite)], notes: 'Run tests', truncated: false }
const manifest = framework => JSON.stringify({ devDependencies: { [framework]: '1' } })
const packages = [toFile('apps/site/package.json', manifest('jest')), toFile('libs/auth/package.json', manifest('vitest'))]
const reports = [
  'SF:/repo/src/login.ts\nDA:1,1\nDA:2,0\nend_of_record',
  '{"login.ts":{"statementMap":{"1":{"start":{"line":1}}},"s":{"1":1}}}',
  '{"total":{"lines":{}},"login.ts":{"lines":{"pct":75}}}',
  'mode: set\nservice/login.go:1.1,2.3 2 1\nservice/login.go:3.1,4.3 2 0',
  '<coverage><class filename="login.ts"><line number="4" hits="0"/></class></coverage>',
  '<report><package name="auth"><sourcefile name="Login.java"><line nr="5" ci="4"/></sourcefile></package></report>',
]
function importReports(paths) {
  return reports.map(raw => {
    try { return parseCoverage('results', raw, paths) }
    catch (e) {
      if (!e.message.includes('files match this project')) throw e
      return null
    }
  })
}
const reportPaths = ['src/login.ts', 'service/login.go', 'auth/Login.java']
const junit = '<testsuite name="api"><testcase name="sign in" time="0.4"/><testcase name="retry" time="2"><failure message="offline"/></testcase></testsuite>'
const emptyReport = '<testsuite/>'
const testPilot = [
  ['TestPilot resolves relative imports and directories from the test path', files =>
    badImports({ path: 'tests/api.test.ts', code: 'import { login } from "../src/login.js"\nrequire("../lib")' }, new Set(files)),
    ['src/login.ts', 'lib/index.js'], [], [], ['../src/login.js', '../lib']],
  ['TestPilot recognizes a coverage report and rejects an unknown JSON shape', raw => {
    try { return parseCoverage('login', raw, reportPaths).total }
    catch (e) { return e.message }
  }, reports[0], '{}', 50, 'login is JSON but not an Istanbul coverage file.'],
  ['TestPilot imports six report formats and rejects unrelated sources', paths =>
    importReports(paths).map(r => r?.format ?? null), reportPaths, [], ['lcov', 'istanbul', 'summary', 'go', 'cobertura', 'jacoco'], Array(6).fill(null)],
  ['TestPilot measures coverage percentages with each parser', paths =>
    importReports(paths).map(r => r?.total ?? null), reportPaths, ['login.go'], [50, 100, 75, 50, 0, 100], [null, null, null, 50, null, null]],
  ['TestPilot maps report paths to the closest project suffix', paths =>
    importReports(paths).map(r => r && [...r.files.keys()][0]), reportPaths, ['src/renamed.ts'],
    ['src/login.ts', 'src/login.ts', 'src/login.ts', 'service/login.go', 'src/login.ts', 'auth/Login.java'], Array(6).fill(null)],
  ['TestPilot updates coverage after reimport', raw => {
    const c = pilot()
    c.coverage = parseCoverage('first', reports[0], reportPaths)
    testPilotPlus(c)
    c.coverage = parseCoverage('next', raw, reportPaths)
    return testPilotPlus(c).tpDelta
  }, reports[1], reports[0], 'Coverage 50% → 100% (+50.0)', ''],
  ['TestPilot suggests a coverage threshold from the imported total', coverage =>
    testPilotPlus({ ...pilot(), coverage }).tpGate, { total: 72 }, null,
    'Suggested gate: 70% now, raise by 5 points a month toward 80%.', 'Suggested gate: start at 0% of units tested.'],
  ['TestPilot marks targets with insufficient concrete assertions', code => mutationEstimate(code, [unit]),
    suite + '\nexpect(login()).toEqual(1)', suite, { pct: 100, weak: [] }, { pct: 0, weak: ['login'] }],
  ['TestPilot appends streamed batches without repeating headers or notes', code => {
    const result = mergeResults(batch, parseOutput(code, true), true)
    return [paths(result.files), planRows(result.plan).map(r => r.name), result.notes]
  }, '## Plan\n| target | name |\n| --- | --- |\n| retry | retries |\n### FILE: retry.test.js · unit\n\x60\x60\x60js\nretry()\n\x60\x60\x60\n## Notes\nRun tests', '',
  [['login.test.js', 'retry.test.js'], ['signs in', 'retries'], 'Run tests'], [['login.test.js'], ['signs in'], 'Run tests']],
  ['TestPilot marks truncated output and retains the unfinished file', text => {
    const r = parseOutput(text, true)
    return [r.plan, r.files.map(f => [f.path, f.agent, f.done]), r.truncated]
  }, renderResult(batch), renderResult(batch).split('\n\x60\x60\x60\n')[0],
  [batch.plan, [['login.test.js', 'unit', true]], false], [batch.plan, [['login.test.js', 'unit', false]], true]],
  ['TestPilot counts tests and reports missing targets', files => {
    const q = analyzeQuality({ ...batch, files }, [unit])
    return [q.tests, q.assertions, q.covered, q.missed]
  }, batch.files, [], [1, 1, [unit.id], []], [0, 0, [], [unit.id]]],
  ['TestPilot reports a focused test at the correct line', code =>
    analyzeQuality({ ...batch, files: [generated(code)] }, [unit]).issues.map(i => [i.level, i.line, i.fix]),
    suite, suite + '\nit.only("bad", () => {})', [], [['error', 2, 'Remove .only.']]],
  ['TestPilot routes Go tests next to the source and avoids collisions', used =>
    destination('cmd/api.go', used), '', 'cmd/api_test.go', 'cmd/api_test.go', 'cmd/api_test2.go'],
  ['TestPilot recognizes an installed runner and mirrored test layout', files => {
    const s = detectStack(files)
    return [s.framework, s.detected, s.convention, s.testWord]
  }, [toFile('package.json', manifest('jest')), toFile('tests/api/login.spec.ts', suite)],
  [toFile('package.json', '{')], ['jest', true, 'tests-mirror', 'spec'], ['vitest', false, 'colocated', 'test']],
  ['TestPilot follows an existing test path convention', files => {
    const stack = detectStack(files)
    return testPathFor('src/pages/login.tsx', { stack, framework: stack.framework, type: 'unit', location: 'convention', used: () => false })
  }, [toFile('tests/pages/home.spec.tsx', suite)], [], 'tests/pages/login.spec.tsx', 'src/pages/login.test.tsx'],
  ['TestPilot stack detection distinguishes installed pytest from a default', files => {
    const s = detectStack(files)
    return [s.lang, s.framework, s.detected, s.libs]
  }, [toFile('api.py', ''), toFile('requirements.txt', 'pytest\nhypothesis')], [toFile('api.py', '')],
  ['py', 'pytest', true, ['Hypothesis']], ['py', 'pytest', false, []]],
  ['TestPilot uses the installed browser framework for journeys', files =>
    frameworkFor('e2e', detectStack(files)), [toFile('package.json', manifest('cypress'))], [], 'cypress', 'playwright'],
  ['TestPilot detects package runners independently', files =>
    monorepoPackages(files), packages, [], [{ dir: 'apps/site', framework: 'jest' }, { dir: 'libs/auth', framework: 'vitest' }], []],
  ['TestPilot ignores the root manifest when selecting package frameworks', files =>
    testPilotPlus(pilot(files)).tpMono.map(m => m.label), [toFile('package.json', manifest('mocha')), ...packages],
    [toFile('package.json', manifest('mocha'))], ['apps/site · jest', 'libs/auth · vitest'], []],
  ['TestPilot learns the existing test naming and setup style', learnStyle,
    [toFile('test.js', 'beforeEach(reset)\nit("should retry", run)')], [],
    "Match the existing tests' style: use it() inside describe(), names start with \"should\", shared setup in beforeEach.", ''],
  ['TestPilot warns about network calls, randomness and real timers', flaky,
    'fetch(url); setTimeout(run); Math.random()', 'vi.useFakeTimers(); setTimeout(run); mock(fetch(url))',
    ['real timers (use fake timers)', 'randomness (seed it or stub Math.random)', 'real network calls'], []],
  ['TestPilot flags skipped or vacuous assertions', smells, 'import { it } from "vitest"\nit("a", run)\nit.skip("b", run)', suite,
    ['1 test without assertions', '.only / .skip left in'], []],
  ['TestPilot warns about duplicate generated names', code => {
    const c = pilot()
    c.result = { files: [generated(code)] }
    return testPilotPlus(c).tpDups
  }, suite + '\n' + suite, suite, 'Duplicate test names: signs in', ''],
  ['TestPilot preserves existing tests while deduplicating imports', code => {
    const result = mergeInto('import { test } from "vitest"\ntest("a", run)', code)
    return [result.split('import { test }').length - 1, result.includes('test("a"'), result.includes('test("b"')]
  }, 'import { test } from "vitest"\ntest("b", run)', '', [1, true, true], [1, true, false]],
  ['TestPilot shows branch counts on uncovered functions', branches =>
    gapSentence({ ...unit, branches }).includes('3 branches, so cover each path'), 3, 1, true, false],
  ['TestPilot provides a gap explanation for each untested target', tested =>
    testPilotPlus({ ...pilot(), targets: () => [{ ...unit, tested }] }).tpGaps.map(g => g.text),
    false, true, ['login (function, line 2) is untested: it has no test that calls it. One happy-path test and one failure case cover it.'], []],
  ['TestPilot explains coverage gaps without inventing extra reasons', reasons =>
    gapSentence({ ...unit, reasons }).split(': ')[1].split('.')[0], ['writes to storage'], [], 'writes to storage', 'it has no test that calls it'],
  ['TestPilot switches the completion state at eighty percent', share =>
    testPilotPlus({ ...pilot(), testedShare: () => share }).tpHero, 80, 79, 'done', 'idle'],
  ['TestPilot exposes the rounded share on its SVG badge', pct => badgeSvg('tested', pct).match(/aria-label="([^"]+)"/)[1],
    89.9, 0, 'tested: 90%', 'tested: 0%'],
  ['TestPilot selects CI installation steps from the testing framework', framework => {
    const text = ciSnippet('', 80, framework)
    return [text.includes('setup-go'), text.includes('npm ci')]
  }, 'go', '', [true, false], [false, true]],
  ['TestPilot includes the run command and coverage floor in CI', command =>
    ciSnippet(command, 75, command ? 'pytest' : '').trim().split('\n').at(-1).trim(),
    'pytest', '', '- run: pytest --cov --cov-fail-under=75', '- run: npm test'],
  ['TestPilot reads durations and failed cases from JUnit XML', xml => parseJUnit(xml).map(c => [c.name, c.ms, c.failed]),
    junit, emptyReport, [['sign in', 400, false], ['retry', 2000, true]], []],
  ['TestPilot sorts slowest test cases first', async xml => {
    const c = { ...pilot(), flash() {} }
    await testPilotPlus(c).onTpJUnit({ target: { files: [new File([xml], 'report.xml')] } })
    return testPilotPlus(c).tpSlow.map(t => [t.label, t.ms])
  }, junit, emptyReport, [['api › retry', '2000 ms'], ['api › sign in', '400 ms']], []],
  ['TestPilot identifies invalid JUnit XML without retaining a failure message as a result', xml => {
    try { return parseJUnit(xml).map(c => c.message) }
    catch (e) { return e.message }
  }, junit, '<invalid>', ['', 'offline'], 'That is not valid XML.'],
  ['TestPilot adds builders guidance once', id => focusChip(id, 'builder function'),
    'builders', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds mocks guidance once', id => focusChip(id, 'Mock every external call'),
    'mocks', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds contract guidance once', id => focusChip(id, 'contract tests'),
    'contract', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds k6 guidance once', id => focusChip(id, 'k6 load test script'),
    'k6', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds e2e guidance once', id => focusChip(id, 'Playwright end-to-end'),
    'e2e', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds naming guidance once', id => focusChip(id, 'should <expected behaviour>'),
    'naming', '', [true, 1, true], [false, 1, false]],
  ['TestPilot adds aaa guidance once', id => focusChip(id, '// Arrange'),
    'aaa', '', [true, 1, true], [false, 1, false]],
  ['TestPilot offers conftest.py conventions for .py files', files => convention(files, 'conftest.py'),
    [toFile('Main.py', '')], [], [true, true], [false, false]],
  ['TestPilot offers JUnit 5 with Mockito conventions for .java files', files => convention(files, 'JUnit 5 with Mockito'),
    [toFile('Main.java', '')], [], [true, true], [false, false]],
  ['TestPilot offers table-driven conventions for .go files', files => convention(files, 'table-driven'),
    [toFile('Main.go', '')], [], [true, true], [false, false]],
  ['TestPilot offers #[cfg(test)] conventions for .rs files', files => convention(files, '#[cfg(test)]'),
    [toFile('Main.rs', '')], [], [true, true], [false, false]],
  ['TestPilot offers xUnit conventions for .cs files', files => convention(files, 'xUnit'),
    [toFile('Main.cs', '')], [], [true, true], [false, false]],
  ['TestPilot offers RSpec conventions for .rb files', files => convention(files, 'RSpec'),
    [toFile('Main.rb', '')], [], [true, true], [false, false]],
  ['TestPilot offers Kotest conventions for .kt files', files => convention(files, 'Kotest'),
    [toFile('Main.kt', '')], [], [true, true], [false, false]],
  ['TestPilot offers XCTest conventions for .swift files', files => convention(files, 'XCTest'),
    [toFile('Main.swift', '')], [], [true, true], [false, false]],
  ['TestPilot offers PHPUnit conventions for .php files', files => convention(files, 'PHPUnit'),
    [toFile('Main.php', '')], [], [true, true], [false, false]],
  ['TestPilot offers flutter_test conventions for .dart files', files => convention(files, 'flutter_test'),
    [toFile('Main.dart', '')], [], [true, true], [false, false]],
]

export function run() {
  return exercise([...comparison, ...amplification, ...testPilot])
}
