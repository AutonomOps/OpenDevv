import assert from 'node:assert/strict'
import test from 'node:test'
import { StudioController } from '../packages/extras/src/studio/controller'
import { studioExtra } from '../packages/extras/src/studio/extra'
import { issueUrl } from '../packages/extras/src/studio/guard'
import { openIn, openInMenu, openUrl, PREFILL_LIMIT } from '../packages/extras/src/studio/openIn'

// No test touches a real clipboard or navigates to a chat service.
function browser() {
  const copies: string[] = []
  const launches: string[][] = []
  const io = { copies, launches, clipboard: true, popup: 'null' }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { async writeText(text: string) {
      if (!io.clipboard) throw new Error('Permission denied')
      copies.push(text)
    } },
  } })
  Object.assign(globalThis, { window: {
    open(...args: string[]) {
      launches.push(args)
      if (io.popup === 'throw') throw new Error('Navigation denied')
      return io.popup === 'handle' ? {} : null
    },
  } })
  return io
}

test('a null noopener handle gives paste guidance without claiming either success or blockage', async () => {
  const io = browser()
  const text = 'Why is x > 7? #42 & résumé'
  const msg = await openIn('chatgpt', text)
  assert.match(msg, /Text copied.*ChatGPT.*paste/i)
  assert.doesNotMatch(msg, /blocked|opened/i)
  assert.deepEqual(io.launches, [['https://chatgpt.com/?q=' + encodeURIComponent(text), '_blank', 'noopener']])
  assert.deepEqual(io.copies, [text])

  io.clipboard = false
  for (const popup of ['null', 'handle']) {
    io.popup = popup
    const denied = await openIn('chatgpt', text)
    assert.match(denied, /clipboard unavailable.*copy.*manually/i)
    assert.doesNotMatch(denied, /copied|blocked|opened/i)
  }
  assert.deepEqual(io.copies, [text])
  io.popup = 'throw'
  assert.match(await openIn('gemini', text), /couldn't open Gemini.*copy.*manually/i)
  io.clipboard = true
  assert.match(await openIn('gemini', text), /couldn't open Gemini.*copied/i)
  io.popup = 'null'
  assert.equal(await openIn('gemini', text), 'Text copied. Paste it in Gemini.')
  assert.deepEqual(io.launches.at(-1), ['https://gemini.google.com/app', '_blank', 'noopener'])
})

test('blank or unknown actions preserve the clipboard and long prompts use paste only', async () => {
  const io = browser()
  assert.match(await openIn('chatgpt', '  \n '), /add some text/i)
  assert.match(await openIn('constructor', 'draft'), /valid chat/i)
  assert.deepEqual([io.copies, io.launches], [[], []])
  const limit = 'a'.repeat(PREFILL_LIMIT)
  assert.equal(openUrl('chatgpt', limit).prefilled, true)
  await openIn('chatgpt', limit + 'b')
  assert.deepEqual(io.copies, [limit + 'b'])
  assert.deepEqual(io.launches, [['https://chatgpt.com/', '_blank', 'noopener']])
})

test('Studio shares the menu and confirms the exact sensitive answer and destination once', async t => {
  const io = browser()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = new StudioController('whisper', () => {}, { createRef: () => ({ current: null }) })
  const messages: string[] = []
  c.flash = msg => { messages.push(msg) }
  c.addVersion('first@example.org', 'Answer')
  const menu = () => studioExtra(c).openInItems
  const metadata = ({ onClick, ...item }: ReturnType<typeof openInMenu>[number]) => item
  assert.deepEqual(menu().map(metadata), openInMenu(() => {}).map(metadata))
  const click = async (id: string) => menu().find(item => item.key === id)!.onClick()
  await click('chatgpt')
  assert.match(messages.at(-1)!, /email address.*Click ChatGPT again/)
  assert.doesNotMatch(messages.at(-1)!, /first@example/)
  c.addVersion('second@example.org', 'Revision')
  await click('chatgpt')
  await click('gemini')
  t.mock.timers.tick(8001)
  await click('gemini')
  assert.deepEqual([io.copies, io.launches], [[], []])
  await click('gemini')
  await click('gemini')
  assert.deepEqual(io.copies, ['second@example.org'])
  assert.deepEqual(io.launches, [['https://gemini.google.com/app', '_blank', 'noopener']])
})

test('a selection cut through an emoji can still be copied without a prefill URL', async () => {
  const io = browser()
  const text = 'Answer ' + '🙂'.slice(0, 1)
  for (const id of ['perplexity', 'chatgpt', 'claude']) {
    const url = openUrl(id, text)
    assert.equal(url.prefilled, false)
    assert.equal(new URL(url.url).search, '')
    assert.match(await openIn(id, text), /text copied.*paste/i)
    assert.deepEqual(io.launches.at(-1), [url.url, '_blank', 'noopener'])
    assert.equal(io.copies.at(-1), text)
  }
})

test('an earlier warning cannot expire a later confirmation for the same destination', async t => {
  const io = browser()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ctl = new StudioController('whisper', () => {}, { createRef: () => ({ current: null }) })
  ctl.flash = () => {}
  const click = () => studioExtra(ctl).openInItems.find(item => item.key === 'gemini')!.onClick()
  ctl.addVersion('first@example.org', 'First')
  await click()
  t.mock.timers.tick(6000)
  ctl.addVersion('second@example.org', 'Second')
  await click()
  assert.deepEqual(io.copies, [])
  t.mock.timers.tick(2100)
  await click()
  assert.deepEqual(io.copies, ['second@example.org'])
})

test('a remembered issue repository leaves Open in available for split Unicode', async () => {
  const io = browser()
  const ctl = new StudioController('mind', () => {}, { createRef: () => ({ current: null }) })
  ctl.flash = () => {}
  ctl.setOpt('format', 'spec')
  ctl.addVersion('Initial spec', 'Spec')
  studioExtra(ctl).onIssueRepo({ target: { value: 'team/app' } })

  ctl.setOpt('format', 'post')
  const text = 'Review \uDC00 and \uD83D'
  ctl.addVersion(text, 'Post')
  const post = studioExtra(ctl)
  assert.equal(post.hasIssue, false)
  assert.equal(post.issueRepo, 'team/app')
  await post.openInItems.find(item => item.key === 'chatgpt')!.onClick()
  assert.deepEqual(io.copies, [text])
  assert.deepEqual(io.launches, [['https://chatgpt.com/', '_blank', 'noopener']])

  ctl.setOpt('format', 'spec')
  const spec = studioExtra(ctl)
  assert.equal(spec.hasIssue, true)
  assert.equal(spec.issueDisabled, false)
  spec.onIssue()
  const issue = new URL(io.launches[1][0])
  assert.equal(issue.pathname, '/team/app/issues/new')
  assert.equal(issue.searchParams.get('title'), 'Review \uFFFD and \uFFFD')
  assert.equal(issue.searchParams.get('body'), 'Review \uFFFD and \uFFFD')
  assert.equal(ctl.currentText(), text)
})

test('issue fields keep complete emoji and stop before a pair crossing either size limit', () => {
  const title = 'a'.repeat(119)
  const prefix = ('# ' + title + '🙂 & more\n').padEnd(5999, 'b')
  const truncated = new URL(issueUrl('team/app', prefix + '🙂')).searchParams
  assert.equal(truncated.get('title'), title)
  assert.equal(truncated.get('body'), prefix + '\n\n…(shortened; the full spec is in OpenDevv)')

  const fullTitle = 'a'.repeat(118) + '🙂'
  const fullBody = ('# ' + fullTitle + '\n').padEnd(5998, 'b') + '🙂'
  const exact = new URL(issueUrl('team/app', fullBody)).searchParams
  assert.equal(exact.get('title'), fullTitle)
  assert.equal(exact.get('body'), fullBody)
})
