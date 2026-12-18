import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { origin } from './origin.mjs'

export const project = join(import.meta.dirname, 'sign-in')
const original = Object.fromEntries(readdirSync(project).sort().map(path =>
  [path, readFileSync(join(project, path), 'utf8')]))
const oldCode = original['login.js'].split('\n\nconst submit')[0]
const newCode = `async function signIn() {
  const profile = await loadProfile()
  renderHeader(profile)
  renderDashboard(profile)
}`
const edited = { ...original, 'login.js': original['login.js'].replace(oldCode, newCode) }
export const model = 'gpt-4.1-mini'
export const task = 'Fix slow sign-in. We load /api/me twice.'
export const question = 'Who uses the profile after sign-in?'
export const finding = 'Test a failed profile request followed by a retry'
const source = 'login.js:1'
const criterion = { id: 'C1', text: 'One profile request per sign-in', verify: 'Sign in and inspect the network trace.' }
const check = `await document.querySelector('button').onclick()
return document.querySelector('output').textContent === '1 request' &&
  document.querySelector('#account').textContent === 'Account A' &&
  document.querySelector('#welcome').textContent.includes('Account A')`
const title = 'One profile request per sign-in'
const review = {
  summary: 'The header and dashboard now share the same profile. Add coverage for a retry after a failed request.',
  walkthrough: [{ file: 'login.js', change: 'Load the profile once, then render both views.' }],
  effort: 1, risk: 'low', comments: [{
    file: 'login.js', line: 2, category: 'test', severity: 'minor', title: finding,
    body: 'Return 503 on the first GET /api/me. Sign in again and expect one fresh request. Check that both the header and dashboard show the new profile.',
  }],
}

function answer({ messages, tools }, audit) {
  const system = messages[0].content
  const last = messages.at(-1)
  const json = value => ({ content: JSON.stringify(value) })
  const call = (name, args) => {
    assert.ok(tools.some(tool => tool.function.name === name))
    return { content: null, tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }
  }
  if (last.role === 'tool') {
    switch (last.tool_call_id) {
      case 'read_file':
        assert.equal(last.content, original['login.js'])
        return call('edit_file', { path: 'login.js', old_string: oldCode, new_string: newCode })
      case 'edit_file':
        assert.match(last.content, /^Edited login.js/)
        return call('check_preview', { entry: 'index.html' })
      case 'check_preview':
        assert.deepEqual(JSON.parse(last.content).errors, [])
        return { content: 'The header and dashboard now share one profile per sign-in.\nSTATUS: DONE' }
      default: assert.fail('Unexpected tool')
    }
  }
  if (system.includes('prompt enhancer')) return json({
    title, enhanced: 'Trace both profile reads. Load the profile once per sign-in and share it between the header and dashboard.',
    goal: title, acceptance: [criterion.text, 'Both views show the signed-in account.'],
    keywords: ['performance', 'systematic', 'debugging', 'regression', 'authentication', 'loadProfile', 'signIn'],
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
    return json({ scores: { product_depth: 10, functionality: 10, visual_design: 10, code_quality: 10 },
      findings: [{ criterion: 'C1', status: 'PASS', detail: 'One request and both views updated.' }],
      spec: [{ feature: title, status: 'present' }], verdict: 'PASS', summary: 'Sign-in verified.' })
  }
  if (system.includes('walkthrough')) {
    assert.match(last.content, /renderDashboard\(profile\)/)
    audit.reviewed = true
    return json(review)
  }
  if (JSON.stringify(messages).includes(question)) {
    assert.match(JSON.stringify(messages), /login\.js/)
    return { content: 'The `signIn` function at ' + source + ' calls `loadProfile` once. It passes the same result to `renderHeader` and `renderDashboard` in dashboard.js:1. The next sign-in gets a fresh profile.\n\n```js\n' + newCode + '\n```' }
  }
  assert.ok(last.content.includes(task))
  audit.generator = JSON.stringify(messages)
  return call('read_file', { path: 'login.js' })
}

// Build the review from the exact edit approved in the harness. All repository
// reads stay inside this isolated browser context, including the graph worker.
const head = createHash('sha1').update(JSON.stringify(edited)).digest('hex')
const rows = s => s.split('\n')
const patch = [
  `@@ -1,${rows(oldCode).length + 2} +1,${rows(newCode).length + 2} @@`,
  ...rows(oldCode).map(line => '-' + line), ...rows(newCode).map(line => '+' + line),
  ' ', ' const submit = document.querySelector(\'button\')',
].join('\n')
const totals = { additions: rows(newCode).length, deletions: rows(oldCode).length }
export const pull = 'https://github.com/northline/sign-in/pull/42'
export async function isolate(page, audit) {
  await page.context().route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    try {
      if (url.origin === origin && req.method() === 'GET') return route.continue()
      if (url.href === 'https://api.openai.com/v1/chat/completions') {
        const body = req.postDataJSON()
        assert.equal(body.model, model)
        if (body.messages[0].content.includes('the planner in')) await audit.planner
        const message = { role: 'assistant', ...answer(body, audit) }
        if (body.stream) {
          const chunks = message.content.match(/[\s\S]{1,18}/g).map(content =>
            'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
          return route.fulfill({ contentType: 'text/event-stream', body: chunks.join('') + 'data: [DONE]\n\n' })
        }
        return route.fulfill({ json: { choices: [{ message }], usage: { prompt_tokens: 320, completion_tokens: 85 } } })
      }
      assert.equal(req.method(), 'GET')
      if (url.origin === 'https://api.github.com') {
        const root = '/repos/northline/sign-in'
        if (url.pathname === root + '/pulls/42') return route.fulfill({ json: {
          title: 'Reuse the profile across both views on sign-in', body: task, state: 'open', user: { login: 'northline-dev' },
          changed_files: 1, base: { ref: 'main', sha: createHash('sha1').update(JSON.stringify(original)).digest('hex') },
          head: { ref: 'fix/sign-in', sha: head }, html_url: pull, ...totals, commits: 1,
        } })
        if (url.pathname === root + '/pulls/42/files') return route.fulfill({ json: [{ filename: 'login.js', status: 'modified', ...totals, patch }] })
        if (url.pathname === root + '/git/trees/' + head) return route.fulfill({ json: {
          truncated: false,
          tree: Object.entries(edited).map(([path, text]) => ({
            type: 'blob', path, mode: '100644', size: Buffer.byteLength(text),
            sha: createHash('sha1').update('blob ' + Buffer.byteLength(text) + '\0' + text).digest('hex'),
          })),
        } })
      }
      if (url.href.startsWith('https://raw.githubusercontent.com/northline/sign-in/' + head + '/')) {
        const path = url.pathname.split('/').pop()
        assert.ok(Object.hasOwn(edited, path))
        return route.fulfill({ body: edited[path], contentType: 'text/plain' })
      }
      assert.fail('Unexpected URL ' + url.origin + url.pathname)
    } catch (err) {
      console.error(err)
      audit.errors.push(err.message)
      await route.fulfill({ status: 400, body: 'Unexpected demo request' })
    }
  })
}

export async function verifyEdit(page, after) {
  const files = await page.evaluate(async () => {
    const ws = window.__opendevv.ws
    return Object.fromEntries(await Promise.all(ws.list().map(async ({ path }) => [path, await ws.read(path)])))
  })
  assert.deepEqual(files, after ? edited : original)
}
