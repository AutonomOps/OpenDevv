import assert from 'node:assert/strict'
import test from 'node:test'
import { blockView } from '../packages/renderer/src/classic/blocks'
import { approvalCards } from '../packages/renderer/src/app/views/approvals'

const approval = (id: string, req: Record<string, unknown>, state = 'pending') =>
  ({ type: 'approval', id, agent: 'builder', state, req })

/** The OpenDevv card for each block: the OpenDevv-v0 view plus the approval overrides. */
function cards(st: any, blocks: any[]) {
  const s = { blocks }
  const views = blocks.map(b => blockView(st, s, b))
  approvalCards(st, s, views)
  return views
}

const store = () => ({ ui: { expanded: {}, hold: null }, answers: [] as unknown[][], changed() {},
  answer(...args: unknown[]) { this.answers.push(args) } })

test('a command card names the request that the host prompt shows', () => {
  const [run, older, call, edit] = cards(store(), [
    approval('a1', { tool: 'run_command', command: 'npm test', label: 'Request 1a2b3c4d' }),
    approval('a2', { tool: 'run_command', command: 'ls' }),
    approval('a3', { tool: 'mcp', command: '{}', label: 'docs · search' }),
    approval('a4', { tool: 'edit_file', path: 'a.ts', before: 'a', after: 'b' }),
  ])
  assert.equal(run.title, 'Run a command · Request 1a2b3c4d')
  assert.equal(run.command, 'npm test')
  assert.equal(run.needsHold, true)
  assert.equal(older.title, 'Run a command', 'a card saved before labels keeps its title')
  assert.equal(call.title, 'Call docs · search')
  assert.equal(edit.title, 'Change a.ts')
})

test('a question card offers its options, a typed answer and Skip instead of approve and reject', () => {
  const st = store()
  const question = approval('q1', { tool: 'ask_user', kind: 'question', question: 'Which database?', options: ['SQLite', 'Postgres'] })
  let [card] = cards(st, [question])
  assert.deepEqual(
    [card.isQuestion, card.asking, card.pending, card.isCmd, card.hasDiff, card.resolved],
    [true, true, false, false, false, false],
  )
  assert.deepEqual([card.title, card.headerLabel, card.questionMore], ['Which database?', 'Builder has a question', false])
  assert.deepEqual(card.questionOptions.map((o: any) => o.label), ['SQLite', 'Postgres'])
  card.questionOptions[1].onPick()
  assert.deepEqual(st.answers, [['q1', { answer: 'Postgres' }]])

  // A typed answer survives re-renders and is sent with Enter, but not mid-composition or with Shift.
  card.onAnswerInput({ target: { value: '  MySQL 8 ' } })
  ;[card] = cards(st, [question])
  assert.equal(card.answerDraft, '  MySQL 8 ')
  card.onAnswerKey({ key: 'Enter', shiftKey: true })
  card.onAnswerKey({ key: 'Enter', isComposing: true })
  assert.equal(st.answers.length, 1)
  let prevented = false
  card.onAnswerKey({ key: 'Enter', preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  assert.deepEqual(st.answers.at(-1), ['q1', { answer: 'MySQL 8' }])
  ;[card] = cards(st, [question])
  assert.equal(card.answerDraft, '', 'the draft is cleared once sent')
  card.onAnswerSend()
  assert.equal(st.answers.length, 2, 'an empty answer is not sent')
  card.onAnswerSkip()
  assert.deepEqual(st.answers.at(-1), ['q1', 'no'])
})

test('an answered, skipped or expired question shows how it ended', () => {
  const st = store()
  const long = 'Should the importer keep rows that fail validation, or drop them and report each one at the end?'
  const [answered, skipped, expired] = cards(st, [
    { ...approval('q1', { tool: 'ask_user', kind: 'question', question: long }, 'approved'), answer: 'Drop them' },
    approval('q2', { tool: 'ask_user', kind: 'question', question: 'Proceed?' }, 'rejected'),
    approval('q3', { tool: 'ask_user', kind: 'question', question: 'Proceed?' }, 'expired'),
  ])
  assert.deepEqual([answered.asking, answered.resolved, answered.resolvedLabel], [false, true, 'Answered: Drop them'])
  assert.deepEqual([answered.headerLabel, answered.questionMore, answered.questionText], ['Builder asked', true, long])
  assert.equal(answered.resolvedColor, 'var(--ok-ink)')
  assert.deepEqual([skipped.resolvedLabel, expired.resolvedLabel], ['Skipped', 'Expired'])
  skipped.onAnswerSkip()
  skipped.questionOptions.forEach((o: any) => o.onPick())
  assert.deepEqual(st.answers, [], 'a settled question takes no more answers')
})
