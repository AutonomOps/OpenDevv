import assert from 'node:assert/strict'
import test from 'node:test'
import { loadReport, takeUnread } from '../packages/harness/src/tools/previewReport'
import type { PreviewDialog } from '../packages/workspaces/src/preview'
import { drivenPreview } from './fixtures/preview-page'

// PreviewHost keeps the last 300 console entries. run_in_preview used to note how many entries there were before its
// script and read from that position afterwards, so once the log was full every new line fell outside the slice and
// the agent saw no console output at all. Each entry now has a sequence number that keeps counting.

test('run_in_preview returns the console lines its script caused after the log is full', async t => {
  const { host, run } = await drivenPreview(t, {
    onLoad: page => { for (let i = 1; i <= 310; i++) page.console.log(`starting ${i}`) },
  })
  assert.equal(host.logs.length, 300)
  const reply = await run("console.warn('Saved Ann'); console.error('Grades failed to load'); return 1")
  assert.equal(reply.result, 1)
  assert.deepEqual(reply.console, ['warn: Saved Ann', 'error: Grades failed to load'])
  // The page logged those lines before this run started, so they are not this run's to report.
  assert.equal(reply.earlier, undefined)
  const again = await run("console.warn('Saved Bo'); return 2")
  assert.deepEqual(again.console, ['warn: Saved Bo'])
})

test('console entries keep their order and sequence across a full log and a reset', async t => {
  const { host, page } = await drivenPreview(t, {
    onLoad: page => { for (let i = 1; i <= 305; i++) page.console.log(`line ${i}`) },
  })
  const seqs = host.logs.map(entry => entry.seq)
  assert.deepEqual([seqs[0], seqs.at(-1)], [6, 305])
  assert.ok(seqs.every((seq, i) => i === 0 || seq === seqs[i - 1] + 1))
  host.reset(false)
  assert.equal(host.seq, 305, 'a reset clears the log, not the count')
  page.console.log('late line from the old page')
  assert.deepEqual(host.logs, [], 'the old page is no longer heard')
})

test('the line about dropped entries counts every kind of entry, and says so', async t => {
  const { run } = await drivenPreview(t)
  // 305 console entries and a dialog: the host keeps the last 300 console entries, so the first 5 are gone.
  const reply = await run("for (let i = 1; i <= 305; i++) console.log('row ' + i); alert('Done'); return 1")
  assert.deepEqual(reply.console, ['… 5 earlier entries were dropped before they could be read'])
  assert.deepEqual(reply.dialogs, ['alert("Done")'])
  const one = await run("for (let i = 1; i <= 301; i++) console.log('row ' + i); return 1")
  assert.deepEqual(one.console, ['… 1 earlier entry was dropped before it could be read'])
})

// A click that sets a timer, and the timer opens a confirm after the script returned: run_in_preview's report was built
// by then, and the next one only looked at what came after its own start, so the dialog was never reported.
test('what the page reports after a script returned goes into the next report, once', async t => {
  const { page, run } = await drivenPreview(t)
  const first = await run('return 1')
  assert.equal(first.earlier, undefined)
  page.confirm('Delete Ann?')
  page.console.error('Grades failed to load')
  const next = await run("console.warn('Saved'); return 2")
  assert.deepEqual(next.console, ['warn: Saved'])
  assert.deepEqual(next.earlier, {
    console: ['error: Grades failed to load'],
    dialogs: [`confirm("Delete Ann?") answered false (not during an agent's script: the browser's answer)`],
  })
  assert.equal((await run('return 3')).earlier, undefined)
})

test('a report takes what came after the last one, split at the point it names', () => {
  const dialog = (seq: number): PreviewDialog => ({ dialog: 'alert', args: ['Saved'], answer: null, how: 'browser', at: 0, seq })
  // Entries 1 to 9: the log no longer holds 3 and 4; 1 and 2 were reported before.
  const host = {
    seq: 9, reported: 2, dialogs: [dialog(6)],
    logs: [5, 7, 8, 9].map(seq => ({ level: seq === 5 ? 'error' : 'warn', text: `line ${seq}`, seq })),
  }
  const before = takeUnread(host, 6)
  assert.deepEqual([before.logs.map(l => l.seq), before.dialogs.map(d => d.seq), before.dropped], [[5], [6], 2])
  const after = takeUnread(host)
  assert.deepEqual([after.logs.map(l => l.seq), after.dialogs, after.dropped, host.reported], [[7, 8, 9], [], 0, 9])
  assert.deepEqual(takeUnread(host), { logs: [], dialogs: [], dropped: 0 })
  // check_preview lists what the previous page reported after the last report under "earlier", apart from the new page.
  const report = loadReport('index.html', { ok: true, logs: [] }, {}, before)
  assert.deepEqual(report.earlier, { console: ['error: line 5', '… 2 earlier entries were dropped before they could be read'], dialogs: ['alert("Saved") (not during an agent\'s script)'] })
  assert.equal('earlier' in loadReport('index.html', { ok: true, logs: [] }, {}, { logs: [], dialogs: [], dropped: 0 }), false)
})
