import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host) => {
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  const card = dialog.locator('[data-connect-card="openai"]')
  const protocol = card.getByRole('combobox', { name: 'OpenAI protocol' })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('opendevv.settings') || '{}'))
  const open = async () => {
    await page.getByTitle('Model and provider').click()
    await dialog.getByText('Classic', { exact: true }).click()
    await protocol.waitFor()
    assert.equal(await dialog.getByLabel('OpenAI protocol').count(), 1)
    assert.equal(await protocol.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true)
  }
  await open()
  assert.equal(await protocol.inputValue(), 'chat')
  await protocol.selectOption('responses')
  assert.equal((await saved()).openaiResponses, true)
  await page.keyboard.press('Escape')
  await page.reload()
  await page.waitForFunction(() => window.__opendevv?.ready)
  await open()
  assert.equal(await protocol.inputValue(), 'responses')

  // Only the isolated browser profile submits a probe. Intercept all OpenAI
  // traffic before entering a draft. The desktop host would bypass page routes.
  if (host === 'web') {
    const paths = []
    await page.route('https://api.openai.com/**', async route => {
      const url = new URL(route.request().url())
      paths.push(url.pathname)
      if (url.pathname === '/v1/models') return route.fulfill({ json: { data: [{ id: 'sample' }] } })
      if (url.pathname !== '/v1/responses') return route.abort()
      const response = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'OK' }] }] }
      await route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ type: 'response.completed', response }) + '\n\n' })
    })
    await card.locator('input[type=password]').fill('draft-only')
    await card.getByLabel('Model', { exact: true }).fill('sample')
    await card.getByRole('button', { name: 'Test', exact: true }).click()
    await card.getByText('Answers a prompt', { exact: true }).waitFor()
    assert.deepEqual(paths, ['/v1/models', '/v1/responses'])
    assert.equal(await page.evaluate(() => window.__opendevv.eui.doctor.openai.ok), true)
    assert.ok(!JSON.stringify(await saved()).includes('draft-only'))
  }
  await protocol.selectOption('chat')
  assert.equal((await saved()).openaiResponses, false)
  await card.getByText('Answers a prompt', { exact: true }).waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  console.log(host, 'OpenAI protocol default, opt-in, reload and reset passed')
})
