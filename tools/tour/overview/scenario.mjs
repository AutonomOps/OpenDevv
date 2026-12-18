// Only the provider is simulated. The workspace, preparation, tool calls,
// preview tests, code graph and review use the same application code as an
// interactive session. The scripted run fails a test first, fixes the code
// and passes, and the rehearsal asserts both states.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { origin } from '../origin.mjs'
import { writeStorefront } from './storefront.mjs'

// The checkout files sit inside a larger storefront, written under the
// ignored .opendevv folder, so the first index shows the graph building up.
export const project = writeStorefront(join(import.meta.dirname, 'checkout'),
  join(import.meta.dirname, '../../../.opendevv/tour/overview-sample'))
const original = Object.fromEntries(readdirSync(project, { recursive: true }).sort()
  .filter(path => statSync(join(project, path)).isFile())
  .map(path => [path, readFileSync(join(project, path), 'utf8')]))
const file = 'cart.js'
const tests = 'cart.test.js'
const oldLine = '  return subtotal > FREE_SHIPPING ? 0 : 499'
const newLine = '  return subtotal >= FREE_SHIPPING ? 0 : 499'
assert.equal(original[file].split('\n')[3], oldLine)
const edited = { ...original, [file]: original[file].replace(oldLine, newLine) }
export const task = 'Orders of $50 should ship free. Make the cart tests pass.'
export const question = 'Where is shippingFor used?'
export const model = 'qwen3:8b'
export const finding = 'Check the total at exactly $50'
// The test page reports these states. The rehearsal reads them in the preview.
export const failing = '1 of 3 failed'
export const passing = '3 of 3 passed'
const failure = 'ships free from $50: expected 0, received 499'
const title = 'Free shipping from $50'

// Derive the reviewed diff from the files observed after the run. Abort on an
// unexpected write, including a change to any file outside the intended edit.
export async function checkFiles(page, fixed) {
  const actual = await page.evaluate(async () => {
    const ws = window.__opendevv.ws
    return Object.fromEntries(await Promise.all(ws.list().map(async ({ path }) => [path, await ws.read(path)])))
  })
  assert.deepEqual(actual, fixed ? edited : original)
  if (!fixed) return
  const lines = actual[file].split('\n')
  const at = lines.indexOf(newLine)
  const hunk = lines.slice(0, at + 4)
  return [
    'diff --git a/cart.js b/cart.js', '--- a/cart.js', '+++ b/cart.js',
    `@@ -1,${hunk.length} +1,${hunk.length} @@`,
    ...hunk.map((line, i) => i === at ? '-' + oldLine + '\n+' + line : ' ' + line),
  ].join('\n')
}

// One model response may hold several calls. The harness runs read-only
// calls from the same response together, which the graph draws as lanes.
function calls(tools, ...list) {
  for (const [, name] of list) assert.ok(tools.some(tool => tool.function.name === name), name)
  return {
    content: null,
    tool_calls: list.map(([id, name, args]) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })),
  }
}

function reply({ messages, tools }, audit) {
  const system = messages[0].content
  const last = messages.at(-1)
  // A short request log for failure reports.
  audit.requests = [...audit.requests ?? [], String(system).slice(0, 90) + ' | ' + last.role + ' ' + (last.tool_call_id ?? '')]
  const json = value => ({ content: JSON.stringify(value) })
  const result = id => messages.find(message => message.role === 'tool' && message.tool_call_id === id)?.content
  if (last.role === 'tool') {
    switch (last.tool_call_id) {
      case 'search_callers':
        assert.match(result('read_cart'), /subtotal > FREE_SHIPPING/)
        assert.match(result('read_tests'), /ships free from \$50/)
        assert.match(last.content, /checkout\.js/)
        return calls(tools, ['load_tests', 'check_preview', { entry: 'tests.html' }])
      case 'load_tests':
        assert.doesNotMatch(last.content, /^Error:/)
        return calls(tools, ['run_tests', 'run_in_preview', { script: 'return runTests()' }])
      case 'run_tests':
        // The first run must fail on the threshold before any file changes.
        assert.ok(last.content.includes(failure), last.content)
        audit.failed = true
        return calls(tools, ['fix_cart', 'edit_file', { path: file, old_string: oldLine, new_string: newLine }])
      case 'fix_cart':
        assert.match(last.content, /^Edited cart\.js/)
        return calls(tools, ['reload_tests', 'check_preview', { entry: 'tests.html' }])
      case 'reload_tests':
        assert.doesNotMatch(last.content, /^Error:/)
        return calls(tools, ['rerun_tests', 'run_in_preview', { script: 'return runTests()' }])
      case 'rerun_tests':
        assert.ok(last.content.includes(passing), last.content)
        audit.passed = true
        return { content: 'Orders of exactly $50 now ship free, and all 3 cart tests pass.\nSTATUS: DONE' }
      default: assert.fail('Unexpected tool ' + last.tool_call_id)
    }
  }
  if (system.includes('prompt enhancer')) return json({
    title, enhanced: 'Charge no shipping when the subtotal is $50 or more. Run the cart tests before and after the change.',
    goal: title, acceptance: ['An order of exactly $50 ships free.', 'Orders below $50 still pay $4.99 shipping.'],
    keywords: ['shippingFor', 'totalFor', 'FREE_SHIPPING', 'cart', 'tests', 'javascript', 'bugfix'],
  })
  if (system.includes('walkthrough')) {
    assert.ok(last.content.includes(newLine.trim()))
    audit.reviewed = true
    return json({
      summary: 'Orders of $50 now ship free. Cover the total at the threshold too.',
      walkthrough: [{ file, change: 'Include the threshold in the free-shipping rule.' }],
      effort: 1, risk: 'low', comments: [{
        file, line: 4, category: 'test', severity: 'minor', title: finding,
        body: 'Add a totalFor test with a subtotal of exactly $50. Assert that the total has no shipping charge.',
      }],
    })
  }
  if (JSON.stringify(messages).includes(question)) {
    assert.match(JSON.stringify(messages), /cart\.js/)
    audit.asked = true
    return { content: '`shippingFor` in cart.js:3 picks the rate. `totalFor` in cart.js:7 calls it, ' +
      'and `renderSummary` in checkout.js:7 shows the result.\n\n```js\n' + original[file].split('\n\n')[1] + '\n```' }
  }
  assert.ok(last.content.includes(task))
  audit.agent = JSON.stringify(messages)
  return calls(tools,
    ['read_cart', 'read_file', { path: file }],
    ['read_tests', 'read_file', { path: tests }],
    ['search_callers', 'grep', { pattern: 'shippingFor|totalFor' }])
}

// Streamed responses carry text in small deltas and each call whole.
function stream(message) {
  const deltas = message.tool_calls
    ? message.tool_calls.map((call, index) => ({ tool_calls: [{ index, ...call }] }))
    : message.content.match(/[\s\S]{1,18}/g).map(content => ({ content }))
  const finish = message.tool_calls ? 'tool_calls' : 'stop'
  return [...deltas.map(delta => ({ choices: [{ index: 0, delta }] })),
    { choices: [{ index: 0, delta: {}, finish_reason: finish }] }]
    .map(chunk => 'data: ' + JSON.stringify(chunk) + '\n\n').join('') + 'data: [DONE]\n\n'
}

export async function isolate(page, audit) {
  await page.context().route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    try {
      if (url.origin === origin && request.method() === 'GET') return route.continue()
      assert.equal(url.href, 'http://localhost:11434/v1/chat/completions')
      assert.equal(request.method(), 'POST')
      const body = request.postDataJSON()
      assert.equal(body.model, model)
      // The rehearsal holds the run at a step until it has captured that state.
      const last = body.messages.at(-1)
      await (last.role === 'tool' ? audit.holds[last.tool_call_id] : body.tools?.length && audit.holds.start)
      const message = { role: 'assistant', ...reply(body, audit) }
      if (body.stream) return route.fulfill({ contentType: 'text/event-stream', body: stream(message) })
      const finish_reason = message.tool_calls ? 'tool_calls' : 'stop'
      return route.fulfill({ json: { choices: [{ index: 0, message, finish_reason }], usage: { prompt_tokens: 320, completion_tokens: 85 } } })
    } catch (error) {
      audit.errors.push(error.message)
      return route.fulfill({ status: 400, body: 'Unexpected demo request' })
    }
  })
}
