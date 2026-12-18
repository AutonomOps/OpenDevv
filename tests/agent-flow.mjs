import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const origin = 'http://127.0.0.1:3001'
const endpoint = 'https://api.openai.com/v1/chat/completions'
const key = 'offline-test-only'
const model = 'fixture-model'
const heading = 'Ship the next release'
const prompt = 'Change the index.html heading to "' + heading + '". Verify in preview.'
const title = 'Homepage heading'
const summary = 'Preview confirms the heading update.'
const criterion = { id: 'C1', text: 'Show the new heading', verify: 'Inspect the main heading in the preview.' }
const check = 'return document.querySelector("main h1").textContent === ' + JSON.stringify(heading)
const json = value => ({ content: JSON.stringify(value) })
const guide = {
  id: 'heading', name: 'Preview heading', tags: ['heading'], instructions: 'Verify heading changes in the live preview.',
  automation: 'full', steps: [{ id: 'step1', instructions: 'Never include this follow-up.' }],
}

async function connect(page) {
  await page.getByTitle('Model and provider').click()
  await page.getByText('Bring your API key', { exact: true }).first().click()
  const card = page.locator('[data-connect-card="openai"]')
  const keyField = card.locator('input[type=password]')
  await keyField.waitFor({ state: 'visible', timeout: 45_000 })
  await keyField.fill(key)
  await card.locator('input[list]').fill(model)
  await card.getByRole('button', { name: 'Connect', exact: true }).click()
  await card.waitFor({ state: 'detached' })
}

async function trustGuide(page, button) {
  await page.evaluate(workflow => {
    localStorage.setItem('opendevv.extras.workflows', JSON.stringify({ v: 2, workflows: [workflow] }))
  }, guide)
  await page.getByTitle('Settings', { exact: true }).click()
  const toggle = page.getByRole('switch', { name: 'Automatic workflow lookup' })
  assert.equal(await toggle.getAttribute('aria-checked'), 'false')
  await toggle.click()
  await button('Review saved workflows').click()
  await page.getByText(guide.name, { exact: true }).click()
  await button('Trust in this workspace').click()
  await button('Remove trust').waitFor()
  await page.getByTitle('Home', { exact: true }).click()
}

// Exercise the real provider, tool loop and workspace. Only outbound HTTP is simulated.
// Each response depends on what the app actually supplied to this turn of the model.
function completion({ messages, tools }, steps, original) {
  const system = messages[0].content
  const last = messages.at(-1)
  const names = tools?.map(tool => tool.function.name) ?? []
  function call(name, args) {
    assert.ok(names.includes(name), 'Agent lacks tool ' + name)
    steps.push(name)
    return { content: null, tool_calls: [
      { id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } },
    ] }
  }
  if (last.role === 'tool') {
    const previous = messages.at(-2).tool_calls[0]
    assert.equal(last.tool_call_id, previous.id)
    switch (previous.function.name) {
      case 'read_file':
        assert.equal(last.content, original)
        return call('edit_file', { path: 'index.html', old_string: 'Ready when you are', new_string: heading })
      case 'edit_file':
        assert.match(last.content, /^Edited index\.html /)
        return call('check_preview', { entry: 'index.html' })
      case 'check_preview': {
        // Preserve the tool's actual failure instead of masking it as JSON syntax.
        assert.doesNotMatch(last.content, /^Error:/, last.content)
        const result = JSON.parse(last.content)
        assert.equal(result.loaded, true)
        assert.deepEqual(result.errors, [])
        assert.deepEqual(result.snapshot.headings, [heading])
        // The agent checks at a desktop viewport whatever the size of the person's preview card, and at a phone width
        // when it asks for one.
        if (!JSON.parse(previous.function.arguments).width) {
          assert.equal(result.snapshot.viewport, '1280x800')
          return call('check_preview', { entry: 'index.html', width: 390 })
        }
        assert.equal(result.snapshot.viewport, '390x844')
        steps.push('finish')
        return { content: summary + '\nSTATUS: DONE' }
      }
      default: assert.fail('Unexpected tool result')
    }
  }
  assert.equal(last.role, 'user')
  if (system.includes('prompt enhancer')) {
    steps.push('enhance')
    assert.ok(last.content.includes(prompt))
    return json({ title, enhanced: 'Change only the main heading. Check the rendered page.' })
  }
  if (system.includes('the planner in')) {
    steps.push('plan')
    assert.ok(last.content.includes(prompt))
    return json({ title, overview: prompt, features: [{ name: title, stories: [criterion.text] }], tech: 'HTML' })
  }
  if (last.content.includes('Proposed contract:')) {
    steps.push('agree')
    assert.ok(last.content.includes(criterion.text))
    return json({ approved: true, criteria: [{ ...criterion, check }], notes: 'Check the heading in the live DOM.' })
  }
  if (last.content.includes('propose a sprint contract')) {
    steps.push('propose')
    assert.ok(last.content.includes(title))
    return json({ criteria: [criterion] })
  }
  if (system.includes('skeptical QA engineer')) {
    steps.push('review')
    assert.ok(!names.includes('edit_file') && !names.includes('write_file'), 'The evaluator must be read-only')
    assert.match(last.content, /C1: PASS \(passed\)/)
    return json({
      scores: { product_depth: 10, functionality: 10, visual_design: 10, code_quality: 10 },
      findings: [{ criterion: 'C1', status: 'PASS', detail: 'Heading matched the DOM check.' }],
      spec: [{ feature: title, status: 'present' }], verdict: 'PASS', summary: 'Heading verified.',
    })
  }
  assert.ok(last.content.includes(prompt))
  return call('read_file', { path: 'index.html' })
}

async function exercise(browser, strategy) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 970 }, serviceWorkers: 'block' })
  // A software compositor can take several frames to mount the provider map.
  page.setDefaultTimeout(process.env.CI ? 30_000 : 10_000)
  const steps = []
  const errors = []
  let before
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', line => { if (line.type() === 'error') errors.push(line.text()) })
  await page.context().route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin && request.method() === 'GET') return route.continue()
    try {
      // No background requests for third-party skill instructions are permitted.
      assert.equal(url.href, endpoint)
      assert.equal(request.method(), 'POST')
      assert.ok(request.headers().authorization === 'Bearer ' + key, 'Unexpected provider credential')
      const body = request.postDataJSON()
      assert.equal(body.model, model)
      const system = body.messages[0].content
      const shouldAttach = strategy === 'Harness' && !system.includes('prompt enhancer')
      assert.equal(system.includes('## Workflow guidance'), shouldAttach)
      assert.equal(system.includes(guide.instructions), shouldAttach)
      assert.equal(system.includes(guide.steps[0].instructions), false)
      const message = { role: 'assistant', ...completion(body, steps, before['index.html']) }
      return route.fulfill({ json: { choices: [{ message }], usage: { prompt_tokens: 32, completion_tokens: 16 } } })
    } catch (error) {
      errors.push(error.message)
      return route.fulfill({ status: 400, body: 'Unexpected request in offline test' })
    }
  })

  const button = name => page.getByRole('button', { name, exact: true })
  const snapshot = () => page.evaluate(() => Object.fromEntries(window.__opendevv.ws.snapshot()))
  const preview = name => page.frameLocator('iframe[title="Preview"]').getByRole('heading', { name, exact: true })
  const checkLocalStorage = async () => {
    const leaked = await page.evaluate(secret => JSON.stringify(localStorage).includes(secret), key)
    assert.equal(leaked, false, 'Provider key found in localStorage')
  }
  try {
    // Observe writes across navigations, including a transient leak erased before a snapshot.
    const storage = await page.context().newCDPSession(page)
    const inspectWrite = ({ storageId, key: name, newValue }) => {
      if (storageId.isLocalStorage && (name.includes(key) || newValue.includes(key))) {
        errors.push('Provider key written to localStorage')
      }
    }
    storage.on('DOMStorage.domStorageItemAdded', inspectWrite)
    storage.on('DOMStorage.domStorageItemUpdated', inspectWrite)
    await storage.send('DOMStorage.enable')

    await page.goto(origin)
    await page.waitForFunction(() => window.__opendevv?.ready)
    before = await snapshot()
    assert.match(before['index.html'], /<h1>Ready when you are<\/h1>/)
    const edited = { ...before, 'index.html': before['index.html'].replace('Ready when you are', heading) }

    await connect(page)
    await checkLocalStorage()
    // Solo exercises the first connection. Harness must recover the same token from
    // this tab without asking for it again. The HTTP fixture checks every bearer.
    if (strategy === 'Harness') {
      await page.reload()
      await page.waitForFunction(() => window.__opendevv?.ready && window.__opendevv.connected())
      assert.deepEqual(await snapshot(), before)
      await trustGuide(page, button)
    }
    await button('Ask').click()
    await button(strategy).click()
    await page.getByPlaceholder('Describe a task').fill(prompt)
    await page.getByTitle('Send (Enter)').click()

    // Planning, contract negotiation and generation involve several turns.
    // Give the whole sequence its own deadline, separate from a single click.
    await button('Approve').waitFor({ timeout: 45_000 })
    if (strategy === 'Harness') {
      await page.locator('[data-preparation="workflow"]').click()
      const inspector = page.locator('[data-preparation-inspector="workflow"]')
      await inspector.getByText(guide.name, { exact: true }).first().waitFor()
      await inspector.locator('summary').click()
      assert.ok((await inspector.locator('pre').innerText()).includes(guide.instructions))
      await inspector.getByLabel('Close', { exact: true }).click()
    } else {
      assert.equal(await page.locator('[data-preparation="workflow"]').count(), 0)
    }
    await page.getByText('<h1>' + heading + '</h1>', { exact: true }).waitFor()
    assert.deepEqual(await snapshot(), before, 'Edits must wait for permission')
    await button('Approve').click()

    if (strategy === 'Harness') {
      // The generated receipt needs separate permission even after the edit was approved.
      // Preview, the DOM check and evaluation all precede this second prompt.
      await page.waitForFunction(() => {
        const app = window.__opendevv
        return !app.running || app.session.blocks.some(block =>
          block.type === 'approval' && block.state === 'pending' && block.req.path === 'RECEIPT.md')
      }, undefined, { timeout: 45_000 })
      assert.deepEqual(errors, [])
      assert.ok(await page.evaluate(() => window.__opendevv.running), 'Harness stopped before receipt approval')
      await page.getByText(/^(Create|Change) RECEIPT\.md$/).waitFor()
      await page.getByText('**Estimated token cost:** Unpriced').waitFor()
      assert.deepEqual(await snapshot(), edited, 'Receipt was written without approval')
      await button('Reject').click()
    }
    await page.waitForFunction(() => !window.__opendevv.running)
    assert.equal(await page.evaluate(() => window.__opendevv.session.status), 'done')
    const usage = await page.evaluate(() => window.__opendevv.session.usage)
    assert.equal(usage.unpriced, true)
    assert.equal(usage.in + usage.out, steps.length * 48)
    const expected = ['read_file', 'edit_file', 'check_preview', 'check_preview', 'finish']
    assert.deepEqual(steps, strategy === 'Harness'
      ? ['enhance', 'plan', 'propose', 'agree', ...expected, 'review']
      : ['enhance', ...expected])
    assert.deepEqual(await snapshot(), edited)
    await page.getByText(summary, { exact: true }).waitFor()
    assert.equal(await page.getByText(/STATUS: DONE/).count(), 0)
    // Receipt approval can outlast the temporary preview. Exercise the same
    // explicit summary controls that remain available after it folds.
    if (strategy === 'Harness') await button('Preview').filter({ hasText: /^Preview$/ }).waitFor({ timeout: 20_000 })
    await button('Review changes').click()
    await page.getByText('Changes', { exact: true }).waitFor()
    await button('Close').click()
    await button('Open preview').click()
    await page.waitForFunction(() => window.__opendevv.eui.dock === 'preview')
    await preview(heading).waitFor()
    await button('Close').click()

    await page.getByTitle('Undo the last request (/undo)').click()
    await page.getByText('Files restored to before this request.', { exact: true }).waitFor()
    assert.deepEqual(await snapshot(), before)
    await button('Preview').and(page.getByTitle('Preview', { exact: true })).click()
    await preview('Ready when you are').waitFor()
    await checkLocalStorage()
    assert.deepEqual(errors, [])
    console.info('PASS', strategy, '·', steps.join(' → '), '→ undo')
  } catch (error) {
    console.error(strategy, steps, errors, await page.locator('body').innerText())
    throw error
  } finally {
    await page.context().close()
  }
}

// The verify loop: the built-in gates fail on a syntax error, the builder fixes it in a fix round and the gates pass.
// This browser-only server cannot run the project's verify command (npm run test), so the run says it needs the
// desktop app or the companion instead of running it.
const verifyPrompt = 'Add a greet(name) function to app.js and a test script to package.json.'
const broken = "console.log('starter ready');\nfunction greet(name) {\n  return 'Hello, ' + name;\n"
const pkg = JSON.stringify({ name: 'starter', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n'

function verifyCompletion({ messages, tools }, steps) {
  const system = messages[0].content
  const last = messages.at(-1)
  const names = tools?.map(tool => tool.function.name) ?? []
  function call(name, args) {
    assert.ok(names.includes(name), 'Agent lacks tool ' + name)
    steps.push(name)
    return { content: null, tool_calls: [
      { id: name + steps.length, type: 'function', function: { name, arguments: JSON.stringify(args) } },
    ] }
  }
  if (last.role === 'tool') {
    const previous = messages.at(-2).tool_calls[0]
    assert.equal(last.tool_call_id, previous.id)
    const args = JSON.parse(previous.function.arguments)
    if (previous.function.name === 'write_file' && args.path === 'package.json') return call('write_file', { path: 'app.js', content: broken })
    if (previous.function.name === 'write_file') {
      steps.push('finish')
      return { content: 'Added greet to app.js.\nSTATUS: DONE' }
    }
    assert.equal(previous.function.name, 'edit_file')
    assert.match(last.content, /^Edited app\.js /)
    steps.push('fixed')
    return { content: 'Closed the greet function.\nSTATUS: DONE' }
  }
  assert.equal(last.role, 'user')
  if (system.includes('prompt enhancer')) {
    steps.push('enhance')
    return json({ title: 'Greeting', enhanced: 'Add greet(name) to app.js and a test script to package.json.' })
  }
  if (last.content.includes("Your changes did not pass the project's checks.")) {
    // The fix round gets what the gates found, then the original request.
    assert.match(last.content, /This is fix round 1 of \d+\./)
    assert.match(last.content, /Built-in checks:\n- app\.js: Unexpected token \(4:0\)/)
    assert.match(last.content, /Original request: /)
    return call('edit_file', { path: 'app.js', old_string: "  return 'Hello, ' + name;\n", new_string: "  return 'Hello, ' + name;\n}\n" })
  }
  assert.ok(last.content.includes(verifyPrompt))
  return call('write_file', { path: 'package.json', content: pkg })
}

async function verifyLoop(browser, strategy) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 970 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(process.env.CI ? 30_000 : 10_000)
  const steps = []
  const errors = []
  // The broken app.js fails to parse in the preview until the fix round; that error is the point of the scenario.
  const expected = text => /Unexpected end of input/.test(text)
  page.on('pageerror', error => { if (!expected(error.message)) errors.push(error.message) })
  page.on('console', line => { if (line.type() === 'error' && !expected(line.text())) errors.push(line.text()) })
  await page.context().route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin && request.method() === 'GET') return route.continue()
    try {
      assert.equal(url.href, endpoint)
      assert.equal(request.method(), 'POST')
      assert.ok(request.headers().authorization === 'Bearer ' + key, 'Unexpected provider credential')
      const body = request.postDataJSON()
      assert.equal(body.model, model)
      const message = { role: 'assistant', ...verifyCompletion(body, steps) }
      return route.fulfill({ json: { choices: [{ message }], usage: { prompt_tokens: 32, completion_tokens: 16 } } })
    } catch (error) {
      errors.push(error.message)
      return route.fulfill({ status: 400, body: 'Unexpected request in offline test' })
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  try {
    await page.goto(origin)
    await page.waitForFunction(() => window.__opendevv?.ready)
    await connect(page)
    await button('Auto').click()
    await button(strategy).click()
    await page.getByPlaceholder('Describe a task').fill(verifyPrompt)
    await page.getByTitle('Send (Enter)').click()
    await page.getByText('Builder · fix round 1', { exact: false }).first().waitFor({ timeout: 45_000 })
    await page.getByText('Verify · npm run test not run. Verify commands run in the desktop app or with the companion.', { exact: false }).waitFor({ timeout: 45_000 })
    await page.waitForFunction(() => !window.__opendevv.running)
    const run = await page.evaluate(() => {
      const s = window.__opendevv.session
      const summary = s.blocks.findLast(block => block.type === 'summary')
      return { status: s.status, verify: s.run.verify, gates: s.run.enh?.gates, verdict: summary?.verdict ?? null }
    })
    assert.equal(run.status, 'done')
    assert.deepEqual([run.verify.state, run.verify.command], ['unavailable', 'npm run test'])
    // The last gates result is the fix round's: nothing left to report.
    assert.deepEqual([run.gates.round, run.gates.issues], [2, []])
    assert.equal(run.verdict, strategy === 'Lite' ? 'PASS' : null)
    assert.deepEqual(steps, ['enhance', 'write_file', 'write_file', 'finish', 'edit_file', 'fixed'])
    const files = await page.evaluate(() => Object.fromEntries(window.__opendevv.ws.snapshot()))
    assert.equal(files['app.js'], broken + '}\n')
    assert.equal(files['package.json'], pkg)
    assert.deepEqual(errors, [])
    console.info('PASS', strategy, 'verify ·', steps.join(' → '))
  } catch (error) {
    console.error(strategy, 'verify', steps, errors, await page.locator('body').innerText())
    throw error
  } finally {
    await page.context().close()
  }
}

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
try {
  for (const strategy of ['Solo', 'Harness']) await exercise(browser, strategy)
  for (const strategy of ['Solo', 'Lite']) await verifyLoop(browser, strategy)
} finally {
  await browser.close()
}
