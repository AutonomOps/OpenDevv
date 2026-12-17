import assert from 'node:assert/strict'
import test from 'node:test'
import {
  argsError, checkInput, coerceInput, describeFields, fingerprint, inputProblems, RepeatGuard, REPEAT_NUDGE, REPEAT_STOP,
} from '../packages/harness/src/tools/validate'

const readFile = {
  type: 'object',
  properties: { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } },
  required: ['path'],
}
const todos = {
  type: 'object',
  properties: {
    todos: {
      type: 'array',
      items: {
        type: 'object',
        properties: { content: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } },
        required: ['content', 'status'],
      },
    },
  },
  required: ['todos'],
}

test('required fields, primitive types and the input itself are checked', () => {
  assert.deepEqual(inputProblems(readFile, { path: 'a.ts', offset: 2, limit: 10 }), [])
  assert.deepEqual(inputProblems(readFile, {}), ['path is required'])
  assert.deepEqual(inputProblems(readFile, { path: 7 }), ['path must be a string, got number'])
  assert.deepEqual(inputProblems(readFile, { path: 'a', limit: '10' }), ['limit must be a number, got string'])
  assert.deepEqual(inputProblems(readFile, []), ['input must be an object, got array'])
  assert.deepEqual(inputProblems(readFile, null), ['input must be an object, got null'])
  assert.deepEqual(inputProblems({ type: 'object', properties: { n: { type: 'integer' } } }, { n: 1.5 }), ['n must be an integer, got number'])
  assert.deepEqual(inputProblems({ type: 'object', properties: { on: { type: 'boolean' } } }, { on: 'true' }), ['on must be a boolean, got string'])
  assert.deepEqual(inputProblems({ type: 'object', properties: { v: { type: ['string', 'null'] } }, required: ['v'] }, { v: null }), [])
  assert.deepEqual(inputProblems({ type: 'object', properties: { v: { type: ['string', 'number'] } } }, { v: true }), ['v must be a string or a number, got boolean'])
})

test('an optional field sent as null counts as left out, a required one does not', () => {
  assert.deepEqual(inputProblems(readFile, { path: 'a.ts', offset: null, limit: null }), [])
  assert.deepEqual(inputProblems(readFile, { path: null }), ['path must be a string, got null'])
})

test('enums, constants, array items and nested objects report the exact field', () => {
  const ok = { todos: [{ content: 'Plan', status: 'pending' }] }
  assert.deepEqual(inputProblems(todos, ok), [])
  assert.deepEqual(inputProblems(todos, { todos: [{ content: 'Plan', status: 'pending' }, { content: 'Ship', status: 'done' }] }),
    ['todos[1].status must be one of "pending", "in_progress", "completed", got "done"'])
  assert.deepEqual(inputProblems(todos, { todos: [{ status: 'pending' }] }), ['todos[0].content is required'])
  assert.deepEqual(inputProblems(todos, { todos: 'Plan' }), ['todos must be an array, got string'])
  assert.deepEqual(inputProblems({ type: 'object', properties: { kind: { const: 'diff' } } }, { kind: 'patch' }), ['kind must be "diff", got "patch"'])
  assert.deepEqual(inputProblems({ type: 'array', items: { type: 'string' } }, ['a', 2]), ['input[1] must be a string, got number'])
})

test('unknown fields are refused only when the schema closes the object', () => {
  const closed = { type: 'object', properties: { path: { type: 'string' } }, additionalProperties: false }
  assert.deepEqual(inputProblems(closed, { path: 'a', mode: 'x' }), ['mode is not a known field'])
  assert.deepEqual(inputProblems(readFile, { path: 'a', mode: 'x' }), [])
})

test('keywords outside the subset, missing schemas and inherited properties never block a call', () => {
  assert.deepEqual(inputProblems(undefined, { anything: 1 }), [])
  assert.deepEqual(inputProblems({}, 'text'), [])
  assert.deepEqual(inputProblems({ type: 'string', pattern: '^x', minLength: 4 }, 'y'), [])
  assert.deepEqual(inputProblems({ anyOf: [{ type: 'string' }], properties: { a: { type: 'custom' } } }, { a: 1 }), [])
  const schema = { type: 'object', properties: { apply: { type: 'boolean' } } }
  assert.deepEqual(inputProblems(schema, Object.create({ apply: 'yes' })), [])
})

test('at most five problems are reported', () => {
  const wide = { type: 'object', properties: {}, required: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }
  assert.equal(inputProblems(wide, {}).length, 5)
})

test('the E_ARGS text names the problem and every field the tool takes', () => {
  assert.equal(describeFields(readFile), 'path (string, required), offset (number), limit (number)')
  assert.equal(describeFields(todos), 'todos (array, required)')
  assert.equal(describeFields({ type: 'object', properties: { direction: { type: 'string', enum: ['up', 'down'] } } }), 'direction (one of "up" | "down")')
  assert.equal(describeFields({ type: 'object' }), 'a JSON object')
  assert.equal(describeFields(undefined), 'a JSON object')
  const many = { type: 'object', properties: Object.fromEntries(Array.from({ length: 80 }, (_, i) => ['field_' + i, { type: 'string' }])) }
  assert.ok(describeFields(many).length <= 600)
  assert.equal(checkInput(readFile, { path: 'a' }), '')
  assert.equal(checkInput(readFile, { offset: 'x' }),
    'Error [E_ARGS]: path is required; offset must be a number, got string. Expected: path (string, required), offset (number), limit (number)')
  assert.equal(argsError('read_file arguments must be one JSON object', readFile),
    'Error [E_ARGS]: read_file arguments must be one JSON object. Expected: path (string, required), offset (number), limit (number)')
})

test('the repeat guard nudges on the third identical result and refuses the fifth call', () => {
  assert.equal(REPEAT_NUDGE, 3)
  assert.equal(REPEAT_STOP, 5)
  const guard = new RepeatGuard()
  const notes: string[] = []
  for (let i = 0; i < 4; i++) {
    assert.equal(guard.before('k', 'read_file'), '')
    notes.push(guard.after('k', 'same text'))
  }
  assert.deepEqual(notes.map(Boolean), [false, false, true, true])
  assert.match(notes[2], /returned the same result 3 times/)
  assert.match(guard.before('k', 'read_file'), /^Error \[E_LOOP\]: read_file was called 5 times with these exact arguments/)
  // The refusal clears the count: the next identical call runs, and the count starts again.
  assert.equal(guard.before('k', 'read_file'), '')
  assert.equal(guard.after('k', 'same text'), '')
  assert.equal(guard.before('other', 'read_file'), '')
})

test('a different result starts the repeat count again', () => {
  const guard = new RepeatGuard()
  for (const result of ['one', 'one', 'two', 'two', 'one', 'one']) {
    assert.equal(guard.before('k', 'snapshot'), '')
    assert.equal(guard.after('k', result), '')
  }
  assert.notEqual(fingerprint('count: 1'), fingerprint('count: 2'))
  assert.equal(fingerprint('same'), fingerprint('same'))
})

test('near misses from smaller models are repaired before the check, and valid input is passed through untouched', () => {
  const schema = {
    type: 'object',
    properties: {
      offset: { type: 'number' },
      all: { type: 'boolean' },
      targets: { type: 'array', items: { type: 'string' } },
      edits: { type: 'array', items: { type: 'object', properties: { replace_all: { type: 'boolean' } } } },
      direction: { type: 'string', enum: ['upstream', 'downstream'] },
      opts: { type: 'object' },
    },
  }
  const fixed: any = coerceInput(schema, {
    offset: ' 40 ', targets: 'src/a.ts', edits: '[{"replace_all": true}]', direction: 'UPSTREAM', opts: '{"a": 1}',
  })
  assert.deepEqual(fixed, {
    offset: 40, targets: ['src/a.ts'], edits: [{ replace_all: true }], direction: 'upstream', opts: { a: 1 },
  })
  assert.equal(checkInput(schema, fixed), '')
  // A switch is never guessed from text.
  assert.equal((coerceInput(schema, { all: 'true' }) as any).all, 'true')
  assert.match(checkInput(schema, { all: 'true' }), /all must be a boolean, got string/)
  const valid = { offset: 3, targets: ['a'] }
  assert.equal(coerceInput(schema, valid), valid)
  // What does not read as the type stays as it was, for the check to report.
  const bad: any = coerceInput(schema, { offset: '4O', all: 'yes', targets: '[a, b]', direction: 'sideways' })
  assert.deepEqual(bad, { offset: '4O', all: 'yes', targets: '[a, b]', direction: 'sideways' })
  assert.match(checkInput(schema, bad), /offset must be a number, got string/)
  assert.equal(coerceInput({ type: 'object', properties: { line: { type: 'integer' } } }, { line: '2.5' }).line, '2.5')
})
