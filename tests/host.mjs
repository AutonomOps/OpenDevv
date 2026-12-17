import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, _electron as electron } from 'playwright'

// Keep every cross-host check isolated from the developer's profile.
export async function exerciseHost(host, check) {
  assert.ok(['web', 'desktop'].includes(host), 'Pass web or desktop')
  const profile = await mkdtemp(join(tmpdir(), 'opendevv-host-'))
  const desktop = resolve('apps/desktop')
  let driver
  try {
    driver = host === 'web'
      ? await chromium.launch({ channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome' })
      : await electron.launch({
          executablePath: createRequire(join(desktop, 'package.json'))('electron'),
          args: [desktop, '--user-data-dir=' + profile],
          env: { ...process.env, HOME: profile, USERPROFILE: profile },
        })
    const page = host === 'web' ? await driver.newPage() : await driver.firstWindow()
    if (host === 'web') await page.goto('http://127.0.0.1:3001/')
    await page.waitForFunction(() => window.__opendevv?.ready)
    assert.equal(await page.evaluate(() => !!window.opendevvNative?.isElectron), host === 'desktop')
    await check(page, host, driver)
  } finally {
    try { await driver?.close() } finally { await rm(profile, { recursive: true, force: true }) }
  }
}
