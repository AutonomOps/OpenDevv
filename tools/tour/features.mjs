// Capture populated views using the same standalone tools as the workspace.
// Run after pnpm build, with the OpenDevv server on port 3001 or at
// OPENDEVV_BASE. Add --check to exercise the interactions in CI without
// replacing the published PNGs.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { origin as base } from './origin.mjs'

const folder = join(import.meta.dirname, '../../docs/tour/features')
const capture = !process.argv.includes('--check')
const button = (page, name) => page.getByRole('button', { name, exact: true })
const visible = (page, text) => page.getByText(text, { exact: true }).first().waitFor()

// Leave room for the output alongside its inputs. The schema designer stacks
// its diagram, table editor and SQL vertically even on a wide screen.
const viewports = {
  codeviz: { width: 1456, height: 950 },
  'flow-iq': { width: 1248, height: 2196 },
  docforge: { width: 1248, height: 1380 },
  codeinsights: { width: 1248, height: 1000 },
  'file-compare': { width: 1424, height: 960 },
  amplify: { width: 1248, height: 870 },
  experts: { width: 1248, height: 776 },
}

// Each scripted response goes through the real streaming client and output
// renderer. Match the submitted prompt so a missing context fails the shoot.
const responses = {
  blueprint: {
    expect: /Async standup bot/i,
    text: `# Team standups
Collect updates privately each morning. Post a single digest in the team channel.

## Architecture
1. **Scheduler** queues one job per team and local business day.
2. **Slack worker** sends the prompt and records replies by member and date.
3. **Digest worker** groups blockers first and posts once per channel.

## Observability
Track response rate, time to publish and failed sends. Alert on a missed digest. Keep message text out of logs.`,
  },
  docforge: {
    expect: /Document the Express API/i,
    text: `# Products API
Use \`GET /products\` to load the catalogue in alphabetical order. This route takes no parameters and requires no token.

## Response
| Field | Type | Description |
| --- | --- | --- |
| id | UUID | Product identifier |
| name | string | Display name |
| priceCents | integer | Price in cents |
| image | string or null | Optional image URL |

An empty catalogue returns an empty array.`,
  },
  codeinsights: {
    expect: /src\/App\.tsx/,
    text: `# Bundle analysis
## 1. Defer the drawer
\`src/App.tsx\` imports \`CartDrawer\` at startup. Mount it only when opened, then try a dynamic import with a loading state.

## 2. Check unused dependencies
The manifest lists \`zod\`, but the sample source does not import it. Check the build output before attributing any bytes to it.

## Measure the change
Compare initial compressed JavaScript and time to first interaction before and after the split.`,
  },
  experts: {
    expect: /webhook processing idempotent/i,
    text: `Use the provider’s **event ID** as the deduplication key. Two deliveries can arrive at the same time, so let the database decide which one wins.

\`\`\`sql
INSERT INTO webhook_inbox (source, event_id, payload)
VALUES ($1, $2, $3)
ON CONFLICT (source, event_id) DO NOTHING
RETURNING event_id;
\`\`\`

Add a unique constraint on (source, event_id). Verify the signature first, then commit the inbox row before acknowledging delivery.

**Test it** by submitting the same event twice in parallel. Expect two acknowledgements, one inbox row and one business action.`,
  },
}

async function inspectClient(page) {
  await button(page, 'Fan-in heat').click()
  await button(page, /^client\.ts\./).click()
  await visible(page, /Used by · 4/i)
  await visible(page, 'src/hooks/useCart.ts')
}

async function excludeEnvironment(page) {
  await button(page, '16 files attached').click()
  await button(page, '.env.example').click()
  await button(page, 'Done').click()
  await button(page, '15 files attached').waitFor()
}

const features = [
  ['codeviz', 'CodeViz AI', async page => {
    await inspectClient(page)
    // Pan the dependency tree clear of the open client.ts inspector.
    await button(page, 'Zoom out').click()
    await page.mouse.move(520, 421)
    await page.mouse.down()
    await page.mouse.move(353, 421, { steps: 15 })
    await page.mouse.up()
    await visible(page, 'src/hooks/useCart.ts')
  }],
  ['flow-iq', 'Flow IQ', async page => {
    await button(page, 'From project code').click()
    await button(page, 'orders 5').click()
    assert.equal(await page.getByLabel('Table name').inputValue(), 'orders')
    await button(page, 'Schema code').click()
    await button(page, 'PostgreSQL').click()
    await button(page, 'Zoom out').click()
    await visible(page, /3 tables · 13 columns/)
    await visible(page, /CREATE TABLE orders/)
  }],
  ['testpilot', 'TestPilot AI', async page => {
    await page.getByRole('row', { name: /^Whole project/ }).click()
    await visible(page, '12 targets in 11 files')
    assert.equal(await page.getByRole('checkbox', { name: 'POST /login' }).isChecked(), true)
  }],
  ['blueprint', 'Blueprint AI', async page => {
    await button(page, 'Team standups').click()
    await button(page, /^02 Technical design/).click()
    await button(page, 'MVP').click()
    await page.locator('select').filter({ has: page.locator('option[value="observability"]') }).selectOption('observability')
    await button(page, 'Generate document').click()
    await visible(page, /Alert on a missed digest/)
  }],
  ['docforge', 'DocForge AI', async page => {
    await button(page, 'Document the sample API').click()
    await excludeEnvironment(page)
    await button(page, 'Write the docs').click()
    await visible(page, /public symbols without a doc comment/)
    await visible(page, 'Products API')
  }],
  ['codeinsights', 'CodeInsights AI', async page => {
    await button(page, /^P1 Bundle analysis/).click()
    await excludeEnvironment(page)
    await page.getByLabel('Anything specific to check? (optional)').fill('What can we move off the initial render path?')
    await button(page, 'Run analysis').click()
    await visible(page, /Defer the drawer/)
    await visible(page, /hits before the model reads anything/)
  }],
  ['file-compare', 'File Compare', async page => {
    await button(page, 'Hide inputs').click()
    await visible(page, /5 hunks · 5 changed/)
    await visible(page, /Risk medium: SQL/)
  }],
  ['amplify', 'CodeViz AI', async page => {
    await inspectClient(page)
    await button(page, 'Open in Amplify').click()
    await button(page, 'Got it').click()
    await button(page, /32K · local models/).click()
    await page.getByLabel('Instructions', { exact: true }).fill(
      'Review src/api/client.ts and its callers. Return a diff that handles failed requests without changing the public API.')
    await page.getByLabel('Test command').fill('npm test')
    await button(page, 'Markdown').click()
    await visible(page, /5 selected/)
    await visible(page, /Review src\/api\/client\.ts and its callers/)
  }],
  ['prompt-lab', 'Prompt Lab', async page => {
    await button(page, 'Framework Builder').click()
    await button(page, /CO-STAR/).click()
    const values = [
      'Our API now sorts search results by date. Older clients expect relevance first.',
      'Explain how to keep the previous order.',
      'A changelog with one request example.',
      'Friendly and direct.',
      'Developers who maintain search integrations.',
      'Markdown with a migration checklist.',
    ]
    const fields = page.locator('textarea')
    assert.equal(await fields.count(), values.length)
    for (const [index, value] of values.entries()) await fields.nth(index).fill(value)
    await fields.last().blur()
    await visible(page, '6/6 filled')
    await visible(page, /Markdown with a migration checklist/)
  }],
  ['experts', 'Experts Chat', async page => {
    await button(page, /Backend Architect/).click()
    await button(page, 'Deep dive').click()
    await page.getByLabel('Message', { exact: true }).fill('How do I make webhook processing idempotent?')
    await button(page, 'Send').click()
    await visible(page, /one inbox row and one business action/)
    await visible(page, /INSERT INTO webhook_inbox/)
  }],
]

async function render(browser, slug, tool, prepare) {
  const page = await browser.newPage({
    viewport: viewports[slug] ?? { width: 1248, height: 900 }, deviceScaleFactor: capture ? 2 : 1,
    locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block',
  })
  page.setDefaultTimeout(15_000)
  const errors = []
  const response = responses[slug]
  let calls = 0
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  try {
    // Only the four shots with illustrative model output need a connection.
    // Use a fresh profile and intercept the exact same-origin URL before it
    // reaches the server. Never read a real account or forward project files.
    if (response) await page.addInitScript(() => {
      localStorage.setItem('opendevv.settings', JSON.stringify({
        provider: 'ollama', bases: { ollama: location.origin + '/v1' }, models: { ollama: 'Local demo' },
      }))
    })
    await page.context().route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === base && request.method() === 'GET') return route.continue()
      if (response && url.href === base + '/v1/chat/completions' && request.method() === 'POST') {
        const { messages, stream, model } = request.postDataJSON()
        const prompt = messages.at(-1).content
        if (model === 'Local demo' && stream && response.expect.test(prompt)) {
          calls++
          const delta = { content: response.text }
          return route.fulfill({
            contentType: 'text/event-stream',
            body: 'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\ndata: [DONE]\n\n',
          })
        }
      }
      errors.push('Unexpected ' + request.method() + ' to ' + url.pathname)
      return route.abort()
    })
    await page.goto(base + '/' + encodeURIComponent('Extras - ' + tool + '.dc.html'))
    await prepare(page)
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(Array.from(document.images, img => img.decode()))
      window.scrollTo(0, 0)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
    assert.equal(await page.locator('.sc-logic-error, [role=alert]:visible').count(), 0)
    assert.equal(calls, response ? 1 : 0)
    const png = await page.screenshot({ animations: 'disabled' })
    assert.deepEqual(errors, [])
    console.info('PASS', slug)
    return png
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
const shots = new Map()
try {
  for (const [slug, tool, prepare] of features) shots.set(slug, await render(browser, slug, tool, prepare))
} finally {
  await browser.close()
}

// Keep the last good gallery intact if a single feature fails to load.
if (capture) {
  await mkdir(folder, { recursive: true })
  for (const [slug, png] of shots) await writeFile(join(folder, slug + '.png'), png)
}
