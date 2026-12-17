import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { alreadyRunning, devProfile } from './profile.mjs'

test('a development run gets its own profile, installed runs and explicit profiles keep theirs', () => {
  const appData = path.join('/Users', 'a', 'Library', 'Application Support')
  assert.equal(devProfile({ installed: false, customProfile: false, appData }), path.join(appData, 'OpenDevv Dev'))
  assert.equal(devProfile({ installed: true, customProfile: false, appData }), undefined)
  assert.equal(devProfile({ installed: false, customProfile: true, appData }), undefined)
  assert.equal(devProfile({ installed: true, customProfile: true, appData }), undefined)
})

test('a launch that finds its profile in use says which one and how to test this build', () => {
  const installed = alreadyRunning({ installed: true, profile: '/profiles/OpenDevv' })
  assert.equal(installed, 'OpenDevv · OpenDevv is already running with the profile in /profiles/OpenDevv. Its window is now in front.')
  const dev = alreadyRunning({ installed: false, profile: '/profiles/OpenDevv Dev' }).split('\n')
  assert.equal(dev[0], 'OpenDevv · OpenDevv is already running with the profile in /profiles/OpenDevv Dev. Its window is now in front.')
  assert.match(dev[1], /Quit that copy to test this build, or start this build with --user-data-dir=<folder>\.$/)
})

test('the main process picks the profile before it takes the lock and reports a lost lock', async () => {
  const main = await readFile(new URL('./main.mjs', import.meta.url), 'utf8')
  const chosen = main.indexOf("app.setPath('userData', profile)")
  assert.ok(chosen > 0 && chosen < main.indexOf('app.requestSingleInstanceLock()'))
  assert.match(main, /if \(!primary\) \{\n {2}console\.error\(alreadyRunning\(\{ installed, profile: app\.getPath\('userData'\) \}\)\)\n {2}app\.quit\(\)/)
})
