/**
 * Placeholder text a person would see, found by the built-in gates (harness verify/placeholders.ts). In a live Gemini
 * run Solo ended "done" with two of its views rendering `<p>Working on it...</p>`: no console error, no syntax error,
 * so every check passed. The gates now hand such text back as unfinished work, and leave alone what a person does not
 * see, the words inside a real sentence, text the file had before, and what the request asked for.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { runGates } from '../packages/harness/src/enhance'
import { Engine } from '../packages/harness/src/Engine'
import { placeholderIssue, visibleLines } from '../packages/harness/src/verify/placeholders'
import { Workspace } from '../packages/workspaces/src/Workspace'
import { base } from './fixtures/verify-host'

/** app.js as the recorded Solo run wrote it (write_file, response 004 of round 2), shortened. */
const recorded = [
  'const views = {',
  '    students: () => `',
  '        <h2>Students</h2>',
  '        <div class="card">',
  '            <input type="text" id="stuName" placeholder="Name">',
  '            <button onclick="addStudent()">Add</button>',
  '        </div>',
  '        <tbody>${state.students.map((s, i) => `<tr><td>${s.name}</td><td><button onclick="deleteStudent(${i})">Delete</button></td></tr>`).join(\'\')}</tbody>',
  '    `,',
  '    teachers: () => `<h2>Teachers</h2><p>Working on it...</p>`,',
  '    classes: () => `<h2>Classes</h2><p>Working on it...</p>`',
  '};',
  'function addStudent() {',
  "    const name = document.getElementById('stuName').value;",
  '}',
].join('\n')

const issue = (text: string) => `Shows placeholder text a person would see: ${text}. This is unfinished work: build what it stands in for.`

test("the recorded Solo views that render \"Working on it...\" are unfinished work", () => {
  // The Delete button sits in a table cell: table data is never placeholder text.
  assert.deepEqual(visibleLines('app.js', recorded), ['Students', 'Add', 'Teachers', 'Working on it...', 'Classes', 'Working on it...'])
  assert.equal(placeholderIssue('app.js', recorded), issue('"Working on it..." (2 places)'))
})

test('placeholder text in a page, and in the markup a script builds, is found', () => {
  const cases: [string, string, string][] = [
    ['index.html', '<section><h2>Fees</h2><p>Coming soon</p></section>', '"Coming soon"'],
    ['index.html', '<h2>The reports page is coming soon</h2>', '"The reports page is coming soon"'],
    ['index.html', '<p>This page is under construction.</p>', '"This page is under construction."'],
    ['index.html', '<div class="empty">Attendance is not implemented yet</div>', '"Attendance is not implemented yet"'],
    ['index.html', '<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.</p>', '"Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempo…"'],
    ['index.html', '<div class="chart">Chart goes here</div>', '"Chart goes here"'],
    ['index.html', '<main></main><script>main.innerHTML = "<h2>Fees</h2><p>Still working on it</p>"</script>', '"Still working on it"'],
    ['index.html', '<p hidden>x<div>Coming soon</div>', '"Coming soon"'], // the div ends the hidden paragraph
    ['app.js', "render('<div class=\"panel\"><h3>Grades</h3><em>Coming soon!</em></div>')", '"Coming soon!"'],
  ]
  for (const [path, text, found] of cases) assert.equal(placeholderIssue(path, text), issue(found), text)
})

test('what a person does not see, and the words inside a real sentence, are left alone', () => {
  const pages = [
    // attributes, comments and code
    '<input placeholder="Coming soon" title="Not implemented"><img alt="Lorem ipsum" src="a.png">',
    '<!-- Working on it --><p>Welcome</p><!-- TODO: grades -->',
    '<script>const status = "Working on it"; console.log("Coming soon") // TODO: later</script><style>.x::after{content:"Coming soon"}</style>',
    // real sentences, also when an inline tag splits them
    '<p>Final exams are coming soon, so revise the timetable.</p>',
    '<p>We are <em>working on it</em> together with parents to improve attendance across the school.</p>',
    '<p>The lorem ipsum generator in this tool creates sample text for designers.</p>',
    // a task board's column and items, a date to be set, notes a tracker shows
    '<h3>TODO</h3><h3>Done</h3><li>Todo: buy chalk</li><td>TBD</td>',
    '<h2>TODO — <span>3</span></h2><li><b>TODO</b>: Write report</li><li>TODO: grades per subject</li><li>FIXME wire the fee form</li>',
    // hidden until a script shows it, or a region that reports progress as it changes
    '<p id="busy" hidden aria-live="polite">Working on it…</p><div aria-hidden="true">Coming soon</div><p inert>Coming soon</p>',
    '<p style="color: red; display: none">Coming soon</p><div style="visibility:hidden"><p>Under construction</p></div>',
    '<p role="status">Working on it</p><div aria-live="assertive">Working on it</div><section aria-busy="true"><p>Coming soon</p></section>',
    '<dialog><p>Coming soon</p></dialog><template><p>Coming soon</p></template>',
    // beside a loading indicator, or in one
    '<p><span class="spin"></span> Working on it...</p><div><div class="spinner"></div><p>Working on it</p></div><div id="loadingMsg">Coming soon</div>',
    '<i class="fa fa-spinner fa-spin"></i> Working on it',
    // a label: a planned thing named in a list, a badge, a table cell, a choice, code
    '<li>Dark mode (coming soon)</li><h2>Reports &mdash; coming soon</h2><li>Exports: coming soon</li>',
    '<span class="badge">Coming soon</span><span class="tag-new">Coming soon</span><td>Not implemented</td>',
    '<select><option>Coming soon</option></select><pre>TODO: coming soon</pre><code>Not implemented</code>',
  ]
  for (const page of pages) assert.equal(placeholderIssue('index.html', page), '', page)
  const code = [
    "throw new Error('Not implemented')",
    "el.textContent = 'Coming soon'",
    '// Working on it\n/* TODO: grades */\nconst views = { teachers: () => renderTeachers() }',
    'const broken = `<p>Coming soon</p>', // a syntax error is the syntax gate's to report
    // the message a script shows while data loads
    "out.innerHTML = '<p class=\"muted\">Working on it…</p>'; out.innerHTML = render(await summarize(text))",
    'busy.innerHTML = `<span class="spin"></span> Working on it...`',
  ]
  for (const script of code) assert.equal(placeholderIssue('app.js', script), '', script)
  assert.equal(placeholderIssue('styles.css', '.x::after { content: "Coming soon" }'), '')
})

test('only placeholder text the change added counts, and what the request asks for is wanted', () => {
  const before = '<p>Coming soon</p>'
  assert.equal(placeholderIssue('index.html', '<h1>Bakery</h1><p>Coming soon</p>', before), '', 'The file had it before')
  assert.equal(placeholderIssue('index.html', '<p>Coming soon</p><p>Coming soon</p>', before), issue('"Coming soon"'))
  assert.equal(placeholderIssue('index.html', '<h1>Coming soon</h1>', null, 'Make a Coming Soon page for my bakery'), '')
  assert.equal(placeholderIssue('index.html', '<h1>Coming soon</h1><p>Working on it</p>', null, 'Make a coming soon page'), issue('"Working on it"'))
  assert.equal(placeholderIssue('index.html', '<li>TODO: buy milk</li>', null, 'Build a todo list app'), '')
})

test('the request names a placeholder in any spelling', () => {
  const page = '<p>Coming soon</p><p>Placeholder text</p>'
  for (const request of ['Add a Coming-Soon badge', 'add a coming_soon banner', 'a comingSoon page', 'COMING SOON page']) {
    assert.equal(placeholderIssue('index.html', '<p>Coming soon</p>', null, request), '', request)
  }
  assert.equal(placeholderIssue('index.html', page, null, 'Fill the cards with placeholders and a coming soon note'), '')
  assert.equal(placeholderIssue('index.html', page, null, 'Comings soonish'), issue('"Coming soon", "Placeholder text"'))
})

test('the scan reads a file in time proportional to its size', () => {
  // A tag the file never ends made the old attribute pattern backtrack: 24 attributes took over a second, each one
  // more doubled it. A large page is read once.
  const attrs = Array.from({ length: 26 }, (_, i) => `a${i}="v"`).join(' ')
  let t0 = performance.now()
  assert.deepEqual(visibleLines('index.html', `<p>Shown</p><div ${attrs} \n`), ['Shown'])
  assert.ok(performance.now() - t0 < 250, `${Math.round(performance.now() - t0)} ms`)
  const big = '<div class="card" data-id="1"><h3>Item</h3><p>Some text here &amp; more</p><a href="#">Link</a></div>\n'.repeat(4000)
  t0 = performance.now()
  assert.equal(placeholderIssue('index.html', big + '<p>Coming soon</p>', big), issue('"Coming soon"'))
  assert.ok(performance.now() - t0 < 2000, `${Math.round(performance.now() - t0)} ms`)
})

test('the built-in checks report placeholder text in each changed file, against the text it had before', async () => {
  const files: Record<string, string> = {
    'app.js': recorded,
    'index.html': '<h1>School</h1><p>Coming soon</p><p>Coming soon</p>',
  }
  const target = {
    changes: () => [
      { path: 'app.js', status: 'added', before: null, after: files['app.js'] },
      { path: 'index.html', status: 'modified', before: '<h1>School</h1><p>Coming soon</p>', after: files['index.html'] },
    ],
    read: async (path: string) => files[path],
  }
  const gates = await runGates(target, [])
  assert.deepEqual(gates.issues, [
    { file: 'app.js', kind: 'placeholder', message: issue('"Working on it..." (2 places)') },
    { file: 'index.html', kind: 'placeholder', message: issue('"Coming soon"') },
  ])
  assert.deepEqual((await runGates(target, [], { request: 'a page with a coming soon note' })).issues.map(i => i.file), ['app.js'])
})

/** Harness's planner, contract and evaluator answers: one view to build, and an evaluator that passes it. */
function judges(engine: Engine) {
  const criteria = [{ id: 'C1', text: 'Each view lists its records', verify: 'Read app.js' }]
  const turns: any[] = [{ title: 'School', features: [{ name: 'Views' }] }, { criteria }, { approved: true, criteria }]
  const qa = { scores: { product_depth: 8, functionality: 8, visual_design: 8, code_quality: 8 }, verdict: 'PASS', findings: [{ criterion: 'C1', status: 'PASS', detail: 'listed' }], spec: [{ feature: 'Views', status: 'present' }] }
  engine.json = async () => (turns.length ? turns.shift() : qa)
}

/** A run on a browser-only host whose builder writes `first`, then `fixed` in a fix round. */
async function build(strategy: string, prompt: string, first: string, fixed: string, settings: Record<string, unknown> = {}) {
  const ws = new Workspace({ kind: 'local', name: 'school', source: {} })
  const events: any[] = []
  const engine = new Engine({ settings: { ...base, verifyCommand: undefined, maxRounds: 2, ...settings }, ws, emit: (e: any) => events.push(e), approve: async () => 'yes' })
  if (strategy === 'harness') judges(engine)
  else engine.json = async (agent: string) => { throw new Error(`${strategy} asked the ${agent} for JSON`) }
  const prompts: string[] = []
  engine.loop = async ({ prompt }: any) => {
    prompts.push(String(prompt))
    await ws.write('app.js', prompts.length === 1 ? first : fixed)
    return 'Built the school app.'
  }
  const result = await engine.run({ strategy, prompt })
  return { result, prompts, app: ws.snapshot().get('app.js'), events, ws }
}

/** The text of the last gates result a run reported. */
const lastGates = (events: any[]) => events.filter(e => e.type === 'enh' && e.kind === 'gates').at(-1)?.text

test('Solo and Lite hand placeholder views back to the builder for another pass', async () => {
  const built = recorded.replace(/<p>Working on it\.\.\.<\/p>/g, '<table id="list"></table>')
  for (const strategy of ['solo', 'lite']) {
    const { result, prompts, app } = await build(strategy, 'Build a school management app', recorded, built)
    assert.equal(prompts.length, 2, strategy)
    assert.match(prompts[1], /fix round 1 of/)
    assert.ok(prompts[1].includes(`- app.js: ${issue('"Working on it..." (2 places)')}`), prompts[1])
    assert.equal(app, built)
    assert.notEqual(result.verdict, 'FAIL', strategy)
  }
})

test('Harness sends placeholder views back to the generator through the gate loopback', async () => {
  const built = recorded.replace(/<p>Working on it\.\.\.<\/p>/g, '<table id="list"></table>')
  const { result, prompts, app } = await build('harness', 'Build a school management app', recorded, built)
  assert.equal(prompts.length, 2)
  assert.ok(prompts[1].includes(`- GATE placeholder: app.js: ${issue('"Working on it..." (2 places)')}`), prompts[1])
  assert.equal(app, built)
  assert.equal(result.verdict, 'PASS')
})

test('a coming soon page the person asked for passes without a fix round', async () => {
  const page = 'document.body.innerHTML = `<h1>Bakery</h1><p>Coming soon</p>`'
  const { prompts } = await build('solo', 'Make a coming soon page for my bakery', page, page)
  assert.equal(prompts.length, 1)
})

test('placeholder text an earlier run was asked for is not unfinished work in a later run that edits the file', async () => {
  // Run 1 asked for the coming soon section; run 2 only recolours the title. The gate judged run 2 against the file as
  // the workspace opened (none), so it found "Coming soon" new: Solo spent two fix rounds and failed, Harness looped.
  const page = 'document.body.innerHTML = `<h1 style="color:red">Bakery</h1><section><h2>Online orders</h2><p>Coming soon</p></section>`'
  for (const strategy of ['solo', 'lite', 'harness']) {
    const ws = new Workspace({ kind: 'local', name: 'bakery', source: {} })
    const run = async (prompt: string, text: string) => {
      const engine = new Engine({ settings: { ...base, verifyCommand: undefined, maxRounds: 2 }, ws, emit: () => {}, approve: async () => 'yes' })
      if (strategy === 'harness') judges(engine)
      else engine.json = async (agent: string) => { throw new Error(`${strategy} asked the ${agent} for JSON`) }
      let passes = 0
      engine.loop = async () => {
        passes++
        await ws.write('app.js', text)
        return 'Done.'
      }
      const result = await engine.run({ strategy, prompt })
      return { passes, verdict: result.verdict }
    }
    assert.equal((await run('Make a bakery page with a coming soon section for online orders', page)).passes, 1, strategy)
    const second = await run('Make the title blue', page.replace('red', 'blue'))
    assert.equal(second.passes, 1, `${strategy}: no fix round for text the first run was asked for`)
    assert.notEqual(second.verdict, 'FAIL', strategy)
  }
})

test('placeholder text the builder leaves after its one fix round is noted, never the reason Solo or Lite fails', async () => {
  // A builder that never replaces its stub views: Solo spent every fix round on them and failed, Lite failed.
  for (const strategy of ['solo', 'lite']) {
    const { result, prompts, events } = await build(strategy, 'Build a school management app', recorded, recorded, { maxRounds: 3 })
    assert.equal(prompts.length, 2, `${strategy}: one fix round for placeholder text`)
    assert.notEqual(result.verdict, 'FAIL', strategy)
    assert.match(lastGates(events), /^Gates passed on 1 changed file · placeholder text noted in 1 file$/, strategy)
    assert.match(events.filter(e => e.type === 'node' && e.id === 'verify').at(-1).sub, /placeholder text noted/, strategy)
  }
})

test('with no fix round to give, placeholder text is noted at once', async () => {
  // Solo with the verify loop off ends at a failed gate: placeholder text alone no longer fails it.
  const { result, prompts, events } = await build('solo', 'Build a school management app', recorded, recorded, { verify: false })
  assert.equal(prompts.length, 1)
  assert.notEqual(result.verdict, 'FAIL')
  assert.match(lastGates(events), /placeholder text noted in 1 file$/)
})

test('Harness gives placeholder text one loopback, then notes it for the evaluator and the receipt', async () => {
  const ws = new Workspace({ kind: 'local', name: 'school', source: {} })
  const engine = new Engine({ settings: { ...base, verifyCommand: undefined, maxRounds: 3 }, ws, emit: () => {}, approve: async () => 'yes' })
  judges(engine)
  const answer = engine.json
  const briefs: string[] = []
  engine.json = async (agent: string, system: string, user: string, ...rest: any[]) => {
    if (agent === 'evaluator') briefs.push(String(user))
    return (answer as any)(agent, system, user, ...rest)
  }
  let passes = 0
  engine.loop = async () => {
    passes++
    await ws.write('app.js', recorded)
    return 'Built the school app.'
  }
  const result = await engine.run({ strategy: 'harness', prompt: 'Build a school management app' })
  assert.equal(passes, 2, 'One loopback for placeholder text')
  assert.equal(result.verdict, 'PASS')
  assert.ok(briefs.at(-1)!.includes(`The gates also noted placeholder text, which the generator had one round to replace (a note, judge it against the request):\n- app.js: ${issue('"Working on it..." (2 places)')}`))
  assert.ok(String(await ws.read('RECEIPT.md')).includes(`- ⚠️ placeholder (noted) · app.js: ${issue('"Working on it..." (2 places)')}`))
})
