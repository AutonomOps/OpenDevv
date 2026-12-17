import assert from 'node:assert/strict'
import test from 'node:test'
import { capLines, CONSOLE_LINES, DIALOG_LINES, loadReport } from '../packages/harness/src/tools/previewReport'
import type { PreviewDialog } from '../packages/workspaces/src/preview'
import { drivenPreview, previewPage } from './fixtures/preview-page'

/** The dialog records the page posted to the host, without the bridge's envelope (and in this realm: postMessage would
 * copy them across). */
const records = (posted: any[]) => posted.filter(m => m.kind === 'dialog').map(({ dialog, args, answer, how }) => ({ dialog, args: [...args], answer, how }))

test('dialogs an agent\'s script causes go to the host as their own records, not as console lines', async () => {
  const { posted, evaluate, note } = previewPage()
  const reply = await evaluate(`return JSON.stringify([confirm('Delete Ann?'), prompt('Name?', 'Ann'), prompt('Age?'), alert('Saved'), print()])`)
  assert.deepEqual(JSON.parse(reply.result), [true, 'Ann', '', null, null])
  assert.deepEqual(posted.filter(m => m.kind === 'console'), [])
  assert.deepEqual(records(posted), [
    { dialog: 'confirm', args: ['Delete Ann?'], answer: true, how: 'auto' },
    { dialog: 'prompt', args: ['Name?', 'Ann'], answer: 'Ann', how: 'auto' },
    { dialog: 'prompt', args: ['Age?'], answer: '', how: 'auto' },
    { dialog: 'alert', args: ['Saved'], answer: null, how: 'auto' },
    { dialog: 'print', args: [], answer: null, how: 'auto' },
  ])
  assert.equal(note(), null, 'the agent\'s own dialogs leave the page as it was')
  // The host only takes messages that carry the frame's ticket.
  assert.ok(posted.every(m => m.__opendevv === 1 && m.ticket === 'ticket'))
})

test('answers queued with __opendevv.answer go to the dialogs they fit, in order', async () => {
  const { posted, evaluate } = previewPage()
  const reply = await evaluate(`window.__opendevv.answer(false, 'Bo', null); alert('Alerts take no answer');
    return JSON.stringify([confirm('Delete Ann?'), prompt('Name?', 'Ann'), prompt('Name?', 'Ann'), confirm('Delete Bo?')])`)
  assert.deepEqual(JSON.parse(reply.result), [false, 'Bo', null, true])
  assert.deepEqual(records(posted).map(d => [d.dialog, d.answer, d.how]), [
    ['alert', null, 'auto'], ['confirm', false, 'queued'], ['prompt', 'Bo', 'queued'], ['prompt', null, 'queued'], ['confirm', true, 'auto'],
  ])
})

test('a dialog the page opens on its own gets the browser\'s answer and a note a person can read', () => {
  const { page, posted, note } = previewPage()
  // Page load, a timer, or a handler that runs after the agent's script ended: no script is driving the page.
  assert.equal(page.confirm('Delete Ann?'), false)
  assert.equal(note(), 'This page asked "Delete Ann?". Dialogs cannot open in the preview, so the answer was Cancel.')
  assert.equal(page.prompt('Name?', 'Ann'), null)
  assert.equal(page.alert('Welcome'), undefined)
  assert.equal(note(), 'This page said "Welcome". Dialogs cannot open in the preview.')
  page.print()
  assert.equal(note(), 'This page asked to print. Printing is not available in the preview.')
  assert.deepEqual(records(posted).map(d => [d.dialog, d.answer, d.how]), [
    ['confirm', false, 'browser'], ['prompt', null, 'browser'], ['alert', null, 'browser'], ['print', null, 'browser'],
  ])
  // Answers queued outside a script are for no one: the next dialog still gets the browser's answer.
  page.__opendevv.answer(true)
  assert.equal(page.confirm('Delete Bo?'), false)
})

// The browser keeps a page "user-activated" for about 5 seconds after a real click. Read as "a person is here", that
// window made an agent's script that started just after a click a person's, and a person's click during a script that
// ran past the window the agent's. A person is now a trusted click or key press after the script started.
test('a person\'s click during a script gets the browser\'s answer from then on, and a click before it changes nothing', async () => {
  const { page, posted, evaluate, note, input, tick } = previewPage()
  input(true)
  page.navigator.userActivation = { isActive: true }
  assert.equal((await evaluate("return confirm('Delete Ann?')")).result, 'true')
  const mixed = await evaluate("const a = confirm('Save Ann?'); personClicks(); return JSON.stringify([a, confirm('Delete Bo?'), prompt('Name?', 'Bo')])")
  assert.deepEqual(JSON.parse(mixed.result), [true, false, null])
  assert.equal(note(), 'This page asked "Name?". Dialogs cannot open in the preview, so the answer was Cancel.')
  // The agent's helpers dispatch untrusted events, which never count as a person's.
  assert.equal((await evaluate("agentClicks(); return confirm('Delete Cy?')")).result, 'true')
  // Outside a script, a dialog right after a person's click is labelled theirs, a later one the page's own; both get the
  // browser's answer.
  input(true)
  page.confirm('Delete Dee?')
  tick(5001)
  page.confirm('Delete Eve?')
  assert.deepEqual(records(posted).filter(d => d.dialog !== 'unused').map(d => [d.args[0], d.answer, d.how]), [
    ['Delete Ann?', true, 'auto'], ['Save Ann?', true, 'auto'], ['Delete Bo?', false, 'person'], ['Name?', null, 'person'],
    ['Delete Cy?', true, 'auto'], ['Delete Dee?', false, 'person'], ['Delete Eve?', false, 'browser'],
  ])
})

test('run_in_preview lists dialogs apart from page warnings, each repeat once', async t => {
  const { run, shown } = await drivenPreview(t)
  const reply = await run(`for (let i = 0; i < 5; i++) confirm('Delete Ann?'); alert('Saved'); console.warn('confirm("Delete Ann?") answered true'); return 1`)
  assert.equal(reply.result, 1)
  assert.deepEqual(reply.dialogs, ['confirm("Delete Ann?") answered true ×5', 'alert("Saved")'])
  // A page's own warning stays a console line, however much it looks like a dialog.
  assert.deepEqual(reply.console, ['warn: confirm("Delete Ann?") answered true'])
  // The preview's own console shows a person each dialog as an information line.
  assert.deepEqual(shown.filter(e => e.level === 'info').map(e => e.text).slice(-2), ['Dialog: confirm("Delete Ann?") answered true', 'Dialog: alert("Saved")'])
})

test('run_in_preview returns at most 20 console lines, errors first, and counts the rest', async t => {
  const { run } = await drivenPreview(t)
  const reply = await run(`for (let i = 1; i <= 30; i++) console.warn('Slow image ' + i); for (let i = 0; i < 40; i++) console.warn('Retrying'); console.error('Grades failed to load'); return 1`)
  assert.equal(reply.console.length, CONSOLE_LINES + 1)
  assert.deepEqual(reply.console.slice(0, 2), ['warn: Slow image 1', 'warn: Slow image 2'])
  assert.equal(reply.console[CONSOLE_LINES - 1], 'error: Grades failed to load')
  assert.equal(reply.console.at(-1), '… 51 more lines not shown')
  assert.equal(reply.dialogs, undefined)
})

test('capped lists count repeats once and say how many lines and errors were left out', () => {
  assert.deepEqual(capLines(['warn: a', 'warn: a', 'error: b', 'warn: c', 'error: d', 'error: d'], 2), ['error: b', 'error: d ×2', '… 3 more lines not shown'])
  assert.deepEqual(capLines(['error: a', 'error: b', 'error: c'], 2), ['error: a', 'error: b', '… 1 more lines not shown, 1 of them errors'])
  const many = Array.from({ length: DIALOG_LINES + 2 }, (_, i) => `alert("Step ${i}")`)
  assert.deepEqual(capLines(many, DIALOG_LINES, 'dialogs').at(-1), '… 2 more dialogs not shown')
})

test('check_preview lists the dialogs a page opened while loading, apart from its warnings', () => {
  const alert = (text: string, seq: number): PreviewDialog => ({ dialog: 'alert', args: [text], answer: null, how: 'browser', at: 0, seq })
  const report = loadReport('index.html', {
    ok: true,
    logs: [{ level: 'warn', text: 'Slow image' }, { level: 'error', text: 'x is not defined' }, { level: 'log', text: 'ready' }],
    dialogs: [alert('Welcome', 1), alert('Welcome', 2)],
  }, { title: 'School' })
  assert.deepEqual(report, {
    entry: 'index.html', loaded: true, errors: ['x is not defined'], warnings: ['Slow image'], dialogs: ['alert("Welcome") (not during an agent\'s script) ×2'], snapshot: { title: 'School' },
  })
  assert.equal('dialogs' in loadReport('index.html', { ok: true, logs: [] }, {}), false)
})

test('typed answers go to the dialog they name, and a script\'s answers end with the script', async () => {
  const { posted, evaluate } = previewPage()
  const first = await evaluate(`window.__opendevv.answer({ prompt: 'Bo' }, { confirm: false }); return JSON.stringify([prompt('Name?', 'Ann'), confirm('Delete Bo?'), confirm('Delete Cy?')])`)
  assert.deepEqual(JSON.parse(first.result), ['Bo', false, true])
  // Answers a script queued but no dialog used do not carry over to the next script, and are reported.
  await evaluate(`window.__opendevv.answer(false, 'Bo')`)
  const next = await evaluate(`return confirm('Delete Ann?')`)
  assert.equal(next.result, 'true')
  assert.deepEqual(records(posted).filter(d => d.dialog === 'unused'), [{ dialog: 'unused', args: ['confirm false', 'prompt "Bo"'], answer: null, how: 'queued' }])
})

test('answer() reads "false" as confirm false and refuses what fits no dialog', async () => {
  const { evaluate } = previewPage()
  const confirms = await evaluate(`window.__opendevv.answer('false', 'False ', { confirm: 'true' }); return JSON.stringify([confirm('a'), confirm('b'), confirm('c')])`)
  assert.deepEqual(JSON.parse(confirms.result), [false, false, true])
  const prompts = await evaluate(`window.__opendevv.answer({ prompt: 'false' }, 42, null); return JSON.stringify([prompt('a'), prompt('b'), prompt('c')])`)
  assert.deepEqual(JSON.parse(prompts.result), ['false', '42', null])
  for (const bad of ['undefined', '{}', "{ confirm: 'Bo' }", '[false]']) {
    const reply = await evaluate(`window.__opendevv.answer(${bad})`)
    assert.equal(reply.ok, false, bad)
    assert.match(reply.result, /^answer\(\) takes true or false for confirm, text or null for prompt/, bad)
  }
  // A refused call queues none of its answers.
  const atomic = await evaluate(`try { window.__opendevv.answer(false, {}) } catch {} return confirm('Delete Ann?')`)
  assert.equal(atomic.result, 'true')
})

test('run_in_preview reports the answers its script queued that no dialog used', async t => {
  const { run } = await drivenPreview(t)
  const reply = await run(`window.__opendevv.answer(false, 'Bo'); return 1`)
  assert.deepEqual(reply.dialogs, ['queued answers not used: confirm false, prompt "Bo"'])
  const later = await run(`return confirm('Delete Ann?')`)
  assert.deepEqual(later.dialogs, ['confirm("Delete Ann?") answered true'])
})

test('a script that throws still reports the dialogs and console lines it caused', async t => {
  const { engine } = await drivenPreview(t)
  const tool = engine.tools('read', { qa: true }).find((t: any) => t.name === 'run_in_preview')!
  const run = (script: string) => engine.runTool('evaluator', tool, { script })
  await assert.rejects(run("confirm('Delete Ann?'); console.error('Grades failed to load'); throw new Error('No row was removed')"), {
    message: 'No row was removed\nWhat the page reported: {"console":["error: Grades failed to load"],"dialogs":["confirm(\\"Delete Ann?\\") answered true"]}',
  })
  // With nothing to report, the error stays as it was.
  await assert.rejects(run("throw new Error('No table')"), { message: 'No table' })
})

// Swarm workers share one preview. Two scripts in the page at once took each other's queued answers, and the second
// one's start cleared the first one's queue.
test('scripts sent to the preview together run one after the other, each with its own answers', async t => {
  const { host } = await drivenPreview(t)
  const [first, second] = await Promise.all([
    host.evaluate("window.__opendevv.answer(false); await null; await null; return confirm('Delete Ann?')"),
    host.evaluate("return confirm('Delete Bo?')"),
  ])
  assert.deepEqual([first, second], ['false', 'true'])
  assert.deepEqual(host.dialogs.map(d => [d.args[0], d.answer, d.how]), [['Delete Ann?', false, 'queued'], ['Delete Bo?', true, 'auto']])
  // A script waiting for its turn does not run in a page loaded after it was sent.
  const running = host.evaluate('await new Promise(() => {})', 1000)
  const waiting = host.evaluate("return confirm('Delete Cy?')")
  host.reset(false)
  await assert.rejects(running, /Preview was replaced/)
  await assert.rejects(waiting, /Preview was replaced/)
  assert.equal(host.dialogs.length, 0)
})

// A script that never settles left the page answering dialogs for the agent: the host gave up on it after its time
// limit, but the page kept counting it as running, so the page's own dialogs, and a person's, got the agent's answers.
test('a script the host gave up on no longer has the page\'s dialogs answered for it', async t => {
  const { host, page } = await drivenPreview(t)
  await assert.rejects(host.evaluate('await new Promise(() => {})', 20), /timed out after 0.02s/)
  assert.equal(page.confirm('Delete Ann?'), false)
  // The next script gets the agent's answers, and once it ends the page's dialogs are its own again.
  assert.equal(await host.evaluate("return confirm('Delete Bo?')"), 'true')
  assert.equal(page.confirm('Delete Cy?'), false)
  assert.deepEqual(host.dialogs.map(d => [d.args[0], d.how]), [['Delete Ann?', 'browser'], ['Delete Bo?', 'auto'], ['Delete Cy?', 'browser']])
})

test('a script that never settles stops counting as the agent\'s after its time limit, even if the host never says so', async () => {
  const { page, parent, dispatch, tick } = previewPage()
  dispatch('message', { source: parent, data: { __opendevvEval: 1, id: 'hung', ticket: 'ticket', script: 'await new Promise(() => {})', timeout: 5000 } })
  await new Promise(resolve => setImmediate(resolve))
  // While it runs, a dialog counts as the script's (a timer it set, say).
  assert.equal(page.confirm('Delete Ann?'), true)
  tick(6001)
  assert.equal(page.confirm('Delete Bo?'), false)
})

// The bridge cannot tell a timer the script set from one the page set: both count as the script's while it runs.
test('run_in_preview tells the model that timers firing while its script runs count as the script\'s', async t => {
  const { engine } = await drivenPreview(t)
  const tool = engine.tools('read', { qa: true }).find((t: any) => t.name === 'run_in_preview')!
  assert.match(tool.description, /Timers that fire while the script runs count as the script's, the page's own included, so await \.wait\(ms\)/)
  assert.match(tool.description, /Outside a script \(page load, timers after it returned, a person's clicks\) dialogs get the browser's answer/)
})
