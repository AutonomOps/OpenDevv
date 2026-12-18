import assert from 'node:assert/strict'

// The shell, navigation and article headings often repeat the same phrases.
// Scope each check to the control or panel that owns the behavior under test.
const visible = locator => locator.waitFor({ state: 'visible' })
const heading = (page, name) => visible(page.getByRole('heading', { name, exact: true }).first())
const control = (page, name, role = 'button') => page.getByRole(role, { name, exact: true }).first()
const text = (page, label) => page.getByText(label, { exact: true }).first()

function reveal(name, result, role = 'button') {
  return async page => {
    const target = text(page, result)
    assert.ok(!await target.isVisible(), 'Already open before selecting ' + name)
    await control(page, name, role).click()
    await visible(target)
  }
}

function compose(title, field, value) {
  return async page => {
    await heading(page, title)
    const input = page.getByLabel(field, { exact: true })
    await input.fill(value)
    await input.blur()
    assert.equal(await input.inputValue(), value, 'Draft was lost after leaving ' + field)
  }
}

// A result already in the unfiltered gallery cannot establish that typing
// works. Exclude it first, then bring it back with a real search term.
function search(field, query, result) {
  return async page => {
    const input = page.getByLabel(field, { exact: true })
    const item = text(page, result)
    await input.fill('no-match-a8dc2f')
    await item.waitFor({ state: 'hidden' })
    await input.fill(query)
    await visible(item)
    assert.equal(await input.inputValue(), query)
  }
}

// The 3D gallery: search works, and every object of the catalog renders. The catalog has 300 explainer objects, and
// the tool and MCP packs add theirs when they load, so the group sizes show a pack that failed to load. The page
// draws only the tiles near the view, so the check draws them all at rest and looks for the object in each picture.
const GALLERY_GROUPS = { section: 100, structure: 100, idea: 100, tool: 20, mcp: 50 }
async function objectsGallery(page) {
  await search('Search objects', 'Rocket', 'Rocket')(page)
  await page.getByLabel('Search objects', { exact: true }).fill('')
  const total = Object.values(GALLERY_GROUPS).reduce((sum, n) => sum + n)
  await page.waitForFunction(n => document.querySelectorAll('canvas[data-obj]').length === n, total, { timeout: 30_000 })
  const listed = await page.evaluate(() => {
    const groups = {}
    for (const [, , group] of window.X3G_CATALOG) groups[group] = (groups[group] || 0) + 1
    const tiles = [...document.querySelectorAll('canvas[data-obj]')].map(c => c.dataset.obj)
    const ids = window.X3G_CATALOG.map(row => row[0])
    return {
      groups, repeated: tiles.length - new Set(tiles).size,
      untiled: ids.filter(id => !tiles.includes(id)), unbuilt: ids.filter(id => !window.X3G.defs[id]),
    }
  })
  assert.deepEqual(listed, { groups: GALLERY_GROUPS, repeated: 0, untiled: [], unbuilt: [] }, 'Gallery objects missing')
  // A tile whose object fails to build stops drawing (and logs the error). A tile also redraws when a late asset
  // arrives (an MCP mark), but only while the page counts it in view. So draw every tile, let late assets land, and
  // check the pictures once a pass ends with every tile drawn, or name the tiles that never were.
  const drawn = () => [...document.querySelectorAll('canvas[data-obj]')].every(c => c.__x3g?.v && !c.__x3g.dirty)
  let blank = null
  for (let pass = 0; pass < 5 && !blank; pass++) {
    await page.evaluate(() => window.X3G.scrubAll(0))
    if (!await page.waitForFunction(drawn, null, { timeout: 120_000, polling: 250 }).then(() => true, () => false)) break
    await page.waitForTimeout(500)
    blank = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('canvas[data-obj]')]
      if (tiles.some(c => c.__x3g.dirty)) return null
      return tiles.filter(c => {
        if (!c.width || !c.height) return true
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        let painted = 0
        for (let i = 3; i < data.length; i += 4) if (data[i] > 8) painted++
        return painted < c.width * c.height * 0.01
      }).map(c => c.dataset.obj)
    })
  }
  blank ??= await page.evaluate(() => [...document.querySelectorAll('canvas[data-obj]')]
    .filter(c => !c.__x3g?.v || c.__x3g.dirty).map(c => c.dataset.obj + ' (not drawn)'))
  assert.deepEqual(blank, [], 'Gallery tiles drawn without their object')
}

function guide(title, step, next) {
  return async page => {
    const article = page.getByRole('article')
    await heading(article, title)
    const button = article.getByRole('button').filter({ has: page.getByText(step, { exact: true }) })
    await button.click()
    await visible(article.getByText(/pinned, click again to replay/))
    await button.click()
    await visible(article.getByText(/click a step · replaying/))
    await visible(article.locator('a[href="' + next + '.dc.html"]').filter({ hasText: /^Next:/ }))
    assert.ok((await article.locator('pre').innerText()).trim(), 'Missing code example for ' + title)
  }
}

async function screenshots(page, count) {
  const images = page.locator('figure img')
  assert.equal(await images.count(), count, 'Unexpected number of documentation figures')
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded()
    await image.evaluate(img => img.decode())
    assert.ok((await image.getAttribute('alt'))?.trim(), 'Screenshot needs a description')
  }
}

async function modelGuide(page) {
  await heading(page, 'Four routes to a model')
  const tabs = page.getByRole('tab')
  assert.equal(await tabs.count(), 4)
  for (const [index, key] of ['test', 'key', 'sub', 'hosted'].entries()) {
    await tabs.nth(index).click()
    await page.waitForURL(url => url.hash === '#' + key)
    const panel = page.getByRole('tabpanel')
    assert.equal(await panel.getAttribute('aria-labelledby'), await tabs.nth(index).getAttribute('id'))
    if (key === 'test') await heading(panel, 'Check trial availability')
    if (key === 'key') {
      for (const name of ['Azure OpenAI', 'Amazon Bedrock', 'Cloudflare Workers AI', 'Cerebras']) {
        await visible(text(panel, name))
      }
    }
    await screenshots(page, [2, 3, 3, 5][index])
  }
  await tabs.last().press('ArrowRight')
  await page.waitForURL(url => url.hash === '#test')
  assert.equal(await tabs.first().getAttribute('aria-selected'), 'true')
}

async function featureTour(page) {
  await heading(page, 'Follow a task from prompt to review')
  await visible(page.locator('a[href="Model_integrations.dc.html"]'))
  await screenshots(page, 10)
}

async function overview(page) {
  await heading(page, 'How the harness works')
  const links = await page.locator('main a[href]').evaluateAll(nodes => nodes.map(a => a.pathname))
  const topics = Object.keys(expectations).filter(name => name.startsWith('docs/') &&
    !['docs/Docs.dc.html', 'docs/DocPage.dc.html'].includes(name))
  assert.deepEqual(links.sort(), topics.map(name => '/' + name).sort(), 'Guide cards and topics differ')
}

async function suggestions(page) {
  // Suggestions are intentionally delayed until a task has run for six seconds.
  await control(page, 'Not now').click({ timeout: 12000 })
  await control(page, 'Show games').click()
  await visible(control(page, 'Suggest another game'))
}

async function launcher(page) {
  await control(page, 'Games').click()
  await control(page, 'Open all games').click()
  await visible(text(page, 'Play while OpenDevv works'))
}

async function glossyGallery(page) {
  await heading(page, 'Glossy 3D assets')
  await visible(text(page, 'Hub sphere'))
  await visible(text(page, 'Route sphere'))
  await page.locator('canvas').first().hover()
}

async function landing(page) {
  for (const [name, href] of [['Features', 'Features.dc.html'], ['Docs', 'docs/Docs.dc.html']]) {
    const link = control(page, name, 'link')
    await visible(link)
    assert.equal(await link.getAttribute('href'), href)
  }
}

async function modelPicker(page) {
  await visible(text(page, 'Connect a model'))
  await visible(control(page, 'Route map'))
  await visible(control(page, 'Classic'))
  await visible(control(page, 'Close'))
}

async function folderPicker(page) {
  for (const name of ['Sample project', 'Pick a folder', 'OpenDevv sandbox']) {
    await visible(control(page, name))
  }
}

// Every standalone entry, including components that also run inside a parent,
// gets its own assertion. Keep keys equal to the build manifest's relative paths.
export const expectations = {
  '3D Assets.dc.html': search('Search 3D assets', 'Laptop', 'Laptop'),
  'Animation Picker.dc.html': search('Search animations', 'Bounce In', 'Bounce In Down'),
  // Shared by the Ask Code page and the graph overlay's Ask drawer; standalone it shows the empty chat.
  'AskChat.dc.html': async page => {
    await visible(text(page, 'Ask about the code'))
    await visible(control(page, 'Send'))
  },
  'Beat Boredom.dc.html': reveal('All games', 'Play while OpenDevv works'),
  'BeatBoredom.dc.html': launcher,
  'BeatBoredomSettings.dc.html': reveal('Reset progress', 'Click again to reset'),
  'BeatBoredomSuggest.dc.html': suggestions,
  'Charts.dc.html': reveal(/^Correlation/, 'Scatter plot with trend line'),
  'Chat Visuals Kitchensink.dc.html': search('Search visuals', 'recipe', 'Recipe steps'),
  'Code Widgets.dc.html': search('Search code widgets', 'impact', 'Changing PaymentService.charge'),
  'ConnectModel.dc.html': modelPicker,
  'Design Library.dc.html': reveal(/^Charts/, 'Correlation', 'tab'),
  'Extras - 1 Million Prompts.dc.html': search('Search prompts', 'security', '23,625 prompts match'),
  'Extras - 3D Studio.dc.html': search('Search assets', 'Planner', 'Planner'),
  'Extras - Amplify Prompt.dc.html': compose('Amplify Prompt', 'Instructions', 'Add keyboard navigation'),
  'Extras - Blueprint AI.dc.html': compose('Blueprint AI', 'Describe the product or feature', 'A shared inbox'),
  'Extras - CodeHawk AI.dc.html': reveal('Paste a diff', 'Use this diff'),
  'Extras - CodeInsights AI.dc.html': reveal(/Bundle analysis/, /P1 · Bundle analysis/i),
  'Extras - CodeViz AI.dc.html': reveal('Call Trees', 'What a function calls, down to the I/O'),
  'Extras - CodeWhisper.dc.html': compose('CodeWhisper', 'Code', 'export const sum = (a, b) => a + b'),
  'Extras - DocForge AI.dc.html': compose('DocForge AI', 'What should the documentation cover?', 'Quick start'),
  'Extras - Document Library.dc.html': compose('Document Library', 'Search documents', 'Release notes'),
  'Extras - Experts Chat.dc.html': reveal(/Backend Architect/, 'Ask the Backend Architect'),
  'Extras - File Compare.dc.html': reveal('Three-way', 'Three-way merge', 'tab'),
  'Extras - Flow IQ.dc.html': reveal(/UML Diagrams/, 'Your UML Diagrams appears here'),
  'Extras - PR Dashboard.dc.html': compose('Pull request dashboard', 'Repository', 'example/project'),
  'Extras - Prompt Lab.dc.html': reveal('Framework Builder', 'CO-STAR'),
  'Extras - Templates.dc.html': search('Search templates', 'SaaS', 'SaaS product'),
  'Extras - TestPilot AI.dc.html': reveal(/^Whole project/, '12 targets in 11 files', 'row'),
  "Extras - What's on Your Mind.dc.html": compose("What's on Your Mind", "What's on your mind?", 'Plan the release'),
  'Extras - Workflows.dc.html': search('Search workflows', 'Refactor', 'Accessibility fixes for components'),
  'Extras - Workspaces.dc.html': reveal('Start with the sample', 'React 1'),
  'ExtrasDiagram.dc.html': reveal(/Sequence Diagram/, 'Your Sequence Diagram appears here'),
  'ExtrasFilePicker.dc.html': folderPicker,
  'ExtrasReview.dc.html': reveal('GitHub PR', 'Load PR'),
  'ExtrasStudio.dc.html': reveal(/State management/, /P2 · State management/i),
  'Features.dc.html': featureTour,
  'Glossy 3D Assets.dc.html': glossyGallery,
  'Graph Guide.dc.html': reveal(/Evidence and context/, 'Trace each answer back to the repository.', 'tab'),
  'Icon Picker.dc.html': search('Search icons', 'airplane', 'airplane-landing'),
  'Keel.dc.html': reveal('Settings', 'Model, harness and appearance'),
  'Model_integrations.dc.html': modelGuide,
  'OpenDevv Landing.dc.html': landing,
  'OpenDevv-v0.dc.html': reveal('MCP servers', 'Add server'),
  'OpenDevv.dc.html': reveal('AI Coding', 'Execution graph'),
  'PresentPanel.dc.html': reveal('PDF summary', 'Quick PDF summary', 'tab'),
  'Studio Widgets Kitchensink.dc.html': reveal(/^Websites/, 'Navigation & banners', 'tab'),
  'Theme Gallery.dc.html': reveal(/^Systems/, 'Glass & light', 'tab'),
  'assets/3d/300_glossy_objects_lab.dc.html': reveal(/^Structures/, 'Array blocks', 'radio'),
  'assets/3d/3d_objects_gallery.dc.html': objectsGallery,
  'docs/Agents.dc.html': guide('Solo, Harness and Swarm', 'Planner', 'Modes'),
  'docs/Checkpoints.dc.html': guide('Checkpoints, undo and fork', 'Restore', 'Sandbox'),
  'docs/Commands.dc.html': guide('Slash commands', '/build', 'Extras'),
  'docs/Context.dc.html': guide('Context assembly', 'Workspace', 'Memory'),
  'docs/Desktop.dc.html': guide('Desktop app', 'Package', 'Commands'),
  'docs/DocPage.dc.html': guide('Prompt enhancement', 'Brief', 'Context'),
  'docs/Docs.dc.html': overview,
  'docs/Extras.dc.html': guide('Extras', 'Create', 'Prompts'),
  'docs/GitHub.dc.html': guide('GitHub repositories', 'Commit & PR', 'Local'),
  'docs/Local.dc.html': guide('Local folders', 'Choose folder', 'Providers'),
  'docs/MCP.dc.html': guide('MCP servers', 'Handshake', 'Tools'),
  'docs/Memory.dc.html': guide('Project memory', 'Recall', 'Skills'),
  'docs/Modes.dc.html': guide('Plan, Ask and Auto', 'Ask', 'Checkpoints'),
  'docs/Planning.dc.html': guide('Plan mode', 'Your approval', 'Agents'),
  'docs/Prompts.dc.html': guide('Prompt enhancement', 'Enhancer call', 'Context'),
  'docs/Providers.dc.html': guide('Connect a model', 'API key', 'Desktop'),
  'docs/Sandbox.dc.html': guide('Browser sandbox and preview', 'Preview', 'GitHub'),
  'docs/Skills.dc.html': guide('Skills', 'Rank', 'MCP'),
  'docs/Tools.dc.html': guide('Tool calling', 'Gate', 'Planning'),
}
