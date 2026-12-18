// Only the provider is simulated. Ask Code, the workspace, graph, preview,
// approval and review use the same application code as an interactive session.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { origin } from '../origin.mjs'

export const project = join(import.meta.dirname, 'search')
const original = Object.fromEntries(readdirSync(project).sort().map(path =>
  [path, readFileSync(join(project, path), 'utf8')]))
const file = 'results.js'
const oldLine = '    return a.date.localeCompare(b.date)'
const newLine = '    return b.date.localeCompare(a.date)'
assert.equal(original[file].split('\n')[2], oldLine)
const edited = { ...original, [file]: original[file].replace(oldLine, newLine) }
export const question = 'Where do we sort search results?'
export const task = 'Show the newest search results first.'
export const model = 'qwen3:8b'
export const finding = 'Check the order of releases with the same date'
const title = 'Newest results first'
const criterion = { id: 'C1', text: 'Keep all three export results in descending date order.', verify: 'Inspect the dates in the release notes.' }
const check = `return Array.from(document.querySelectorAll('time'), date => date.dateTime).join(',') ===
  '2026-03-27,2026-03-19,2026-03-04'`

// Derive the pasted diff from the file observed after approval. Abort on an
// unexpected write, including a change to any file outside the intended edit.
export async function checkFiles(page, approved) {
  const actual = await page.evaluate(async () => {
    const ws = window.__opendevv.ws
    return Object.fromEntries(await Promise.all(ws.list().map(async ({ path }) => [path, await ws.read(path)])))
  })
  assert.deepEqual(actual, approved ? edited : original)
  if (!approved) return
  const [start, sort, changed, end, close] = actual[file].split('\n')
  return [
    'diff --git a/results.js b/results.js', '--- a/results.js', '+++ b/results.js',
    '@@ -1,5 +1,5 @@', ' ' + start, ' ' + sort, '-' + oldLine, '+' + changed, ' ' + end, ' ' + close,
  ].join('\n')
}

function reply({ messages, tools }, audit) {
  const system = messages[0].content
  const last = messages.at(-1)
  const json = value => ({ content: JSON.stringify(value) })
  function call(name, args) {
    assert.ok(tools.some(tool => tool.function.name === name), name)
    return { content: null, tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }
  }
  if (last.role === 'tool') {
    switch (last.tool_call_id) {
      case 'read_file':
        assert.equal(last.content, original[file])
        return call('edit_file', { path: file, old_string: oldLine, new_string: newLine })
      case 'edit_file':
        assert.match(last.content, /^Edited results\.js/)
        return call('check_preview', { entry: 'index.html' })
      case 'check_preview': {
        assert.doesNotMatch(last.content, /^Error:/)
        const result = JSON.parse(last.content)
        assert.ok(result.loaded)
        assert.deepEqual(result.errors, [])
        return { content: 'Release notes now show the newest matching items first.\nSTATUS: DONE' }
      }
      default: assert.fail('Unexpected tool')
    }
  }
  if (system.includes('prompt enhancer')) return json({
    title, enhanced: 'Sort matching releases by date, newest first. Keep search filtering intact and verify the ordering in Preview.',
    goal: title, acceptance: [criterion.text, 'Preserve the original list of releases.'],
    keywords: ['sortResults', 'searchReleases', 'updateResults', 'javascript', 'feature', 'spec', 'frontend'],
  })
  if (system.includes('the planner in')) {
    audit.context = JSON.stringify(messages)
    return json({ title, overview: task, features: [{ name: title, stories: [criterion.text] }], tech: 'JavaScript' })
  }
  if (last.content.includes('Proposed contract:')) return json({ approved: true, criteria: [{ ...criterion, check }] })
  if (last.content.includes('propose a sprint contract')) return json({ criteria: [criterion] })
  if (system.includes('skeptical QA engineer')) {
    assert.match(last.content, /C1: PASS/)
    audit.checked = true
    return json({
      scores: { product_depth: 10, functionality: 10, visual_design: 10, code_quality: 10 },
      findings: [{ criterion: 'C1', status: 'PASS', detail: 'All three export dates appear in descending order.' }],
      spec: [{ feature: title, status: 'present' }], verdict: 'PASS', summary: 'Newest releases appear first.',
    })
  }
  if (system.includes('walkthrough')) {
    assert.ok(last.content.includes(newLine.trim()))
    audit.reviewed = true
    return json({
      summary: 'The date comparison is reversed. Cover ties before merging.',
      walkthrough: [{ file, change: 'Order matching releases from newest to oldest.' }],
      effort: 1, risk: 'low', comments: [{
        file, line: 3, category: 'test', severity: 'minor', title: finding,
        body: 'Add two releases with the same date. Assert that they keep their original order and both appear before older results.',
      }],
    })
  }
  if (JSON.stringify(messages).includes(question)) {
    assert.match(JSON.stringify(messages), /results\.js/)
    audit.asked = true
    return { content: 'The `sortResults` function in results.js:1 places older releases first. ' +
      '`searchReleases` filters the list before calling it. `updateResults` in search.js:17 renders the matches.\n\n' +
      '```js\n' + original[file].split('\n\n')[0] + '\n```' }
  }
  assert.ok(last.content.includes(task))
  audit.generator = JSON.stringify(messages)
  return call('read_file', { path: file })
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
      if (body.messages[0].content.includes('the planner in')) await audit.planner
      const message = { role: 'assistant', ...reply(body, audit) }
      if (body.stream) {
        const chunks = message.content.match(/[\s\S]{1,18}/g).map(content =>
          'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
        return route.fulfill({ contentType: 'text/event-stream', body: chunks.join('') + 'data: [DONE]\n\n' })
      }
      return route.fulfill({ json: { choices: [{ message }], usage: { prompt_tokens: 320, completion_tokens: 85 } } })
    } catch (error) {
      audit.errors.push(error.message)
      return route.fulfill({ status: 400, body: 'Unexpected demo request' })
    }
  })
}
