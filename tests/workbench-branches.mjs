import assert from 'node:assert/strict'
import { exerciseHost } from './host.mjs'

await exerciseHost(process.argv[2], async (page, host, driver) => {
  const hash = letter => letter.repeat(40)
  const file = (path, sha, mode = '100644') => ({ type: 'blob', path, size: 8, sha: hash(sha), mode })
  const ref = (name, sha) => ({ ref: 'refs/heads/' + name, object: { type: 'commit', sha: hash(sha) } })
  const root = '/repos/example/demo'
  const endpoints = {
    '': { default_branch: 'main' },
    '/commits/main?per_page=1': { sha: hash('a'), commit: { tree: { sha: hash('b') } } },
    '/git/ref/heads/main': ref('main', 'a'),
    '/git/ref/heads/patch/retry': ref('patch/retry', 'c'),
    ['/git/commits/' + hash('a')]: { sha: hash('a'), tree: { sha: hash('b') } },
    ['/git/commits/' + hash('c')]: { sha: hash('c'), tree: { sha: hash('d') } },
    ['/git/trees/' + hash('b') + '?recursive=1']: {
      sha: hash('b'), truncated: false, tree: [file('job.sh', '1'), file('old.ts', '2'), file('run.ts', '3')],
    },
    ['/git/trees/' + hash('d') + '?recursive=1']: {
      sha: hash('d'), truncated: false, tree: [file('job.sh', '1', '100755'), file('new.ts', '4'), file('run.ts', '5')],
    },
  }
  const entries = Object.entries(endpoints).map(([suffix, value]) => ['https://api.github.com' + root + suffix, value])
  // Install at the network boundary. A navigation gives Electron a fresh
  // transport so both hosts exercise the same GitHub client and store.
  const configure = async entries => {
    if (host === 'desktop') {
      await driver.evaluate((_, entries) => {
        globalThis.routes = new Map(entries)
        globalThis.fetch = async (url, init) => {
          if (init.method !== 'GET') throw Error('Unexpected write')
          const data = globalThis.routes.get(decodeURIComponent(String(url)))
          return Response.json(data || { message: 'Missing branch' }, { status: data ? 200 : 404 })
        }
      }, entries)
    } else {
      await page.unroute('https://api.github.com/**')
      await page.route('https://api.github.com/**', route => {
        assert.equal(route.request().method(), 'GET')
        const data = new Map(entries).get(decodeURIComponent(route.request().url()))
        return route.fulfill({ status: data ? 200 : 404, json: data || { message: 'Missing branch' } })
      })
    }
  }
  await configure(entries)
  await page.reload()
  await page.waitForFunction(() => window.__opendevv?.ready)
  page.setDefaultTimeout(process.env.CI ? 30_000 : 7000)
  const start = await page.evaluate(async () => {
    const s = window.__opendevv
    s.setE('graph', false)
    await s.connectGitHub('example/demo')
    if (s.gh.error) throw Error(s.gh.error)
    s.goE('code')
    s.openDock('changes')
    return [s.ws.id, s.ws.revision, s.ws.meta.headSha, s.ws.changes()]
  })
  await page.getByText('Compare GitHub branches', { exact: true }).click()
  const input = page.getByLabel('Head branch')
  await input.pressSequentially('patch/retry')
  assert.equal(await input.inputValue(), 'patch/retry')
  const compare = page.getByRole('button', { name: 'Compare', exact: true })
  const verify = async () => {
    await page.getByText('aaaaaaaaaa → cccccccccc · 4 changed paths').waitFor()
    for (const [path, status] of [['job.sh', 'Mode'], ['new.ts', 'Added'], ['old.ts', 'Deleted'], ['run.ts', 'Modified']]) {
      assert.equal(await page.locator('code').filter({ hasText: path }).locator('..').locator(':scope > span').innerText(), status)
    }
  }
  await compare.click()
  await verify()
  await configure(entries.filter(([url]) => !url.endsWith('/patch/retry')))
  await compare.click()
  await page.getByText(/GitHub 404.*Missing branch/).waitFor()
  assert.equal(await page.getByText('job.sh', { exact: true }).count(), 0)
  await configure(entries)
  await compare.click()
  await verify()
  assert.deepEqual(await page.evaluate(() => {
    const { ws } = window.__opendevv
    return [ws.id, ws.revision, ws.meta.headSha, ws.changes()]
  }), start)
  console.log(host, 'four changes, missing branch, restored comparison, pinned workspace unchanged')
})
