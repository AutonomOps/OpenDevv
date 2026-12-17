import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host) => {
  const nav = name => page.getByTitle(name, { exact: true }).first().click()
  const type = async (field, value) => {
    await field.clear()
    // A single fill event hides controlled fields restoring an earlier value
    // between keystrokes. Check again after the next render and focus change.
    await field.pressSequentially(value)
    assert.equal(await field.inputValue(), value)
    await field.blur()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await field.inputValue(), value)
  }
  await nav('Skills')
  await page.waitForFunction(() => window.OPENDEVV_SKILLS?.total)
  await type(page.getByPlaceholder(/^Describe a task to see/), 'Test a webapp in the browser with Playwright')
  await page.getByText('What OpenDevv would load for this task').waitFor()

  await nav('Ask Code')
  // Indexing is on by default, so the repository indexes by itself and the opt-in button stays away.
  assert.equal(await page.getByText('Index this repository', { exact: true }).count(), 0)
  await page.getByText(/3 files · \d+ symbols · \d+ relations/).waitFor()
  await type(page.getByRole('textbox', { name: 'Question', exact: true }), 'Who uses the profile after sign-in?')
  await nav('Settings')
  await page.getByRole('button', { name: 'Include current repository' }).click()
  await type(page.getByLabel('Search included repositories'), 'getProfile')

  await nav('Home')
  await nav('Model and provider')
  const dialog = page.getByRole('dialog', { name: 'Connect a model' })
  await dialog.getByText('Classic', { exact: true }).click()
  const card = dialog.locator('[data-connect-card="openai"]')
  await type(card.getByLabel('Model', { exact: true }), 'sample-model:8b')
  await type(card.locator('input[type=password]'), 'draft-only')
  const local = dialog.locator('[data-connect-card="ollama"]')
  await local.getByText('Set up and connect', { exact: true }).click()
  await type(local.getByLabel('Server URL'), 'http://127.0.0.1:11434/v1')
  await dialog.getByLabel('Close', { exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => window.__opendevv.eui.keyDraft), {})
  assert.ok(!await page.evaluate(() => localStorage.getItem('opendevv.settings')?.includes('draft-only')))
  console.log(host, 'rapid input preserved in Skills, Ask Code, repository search and model settings')
})
