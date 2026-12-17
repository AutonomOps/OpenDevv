import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Only inside the disposable Electron process. Install before opening the
// test window because each window captures its own host transport at creation.
export async function installTransport(app) {
  await app.evaluate(({ dialog }) => {
    const origin = 'https://model.invalid'
    dialog.showMessageBox = async (_win, options) => {
      const allow = options.message === 'Allow this service for the current session?' &&
        options.defaultId === 0 && JSON.parse(options.detail).origin === origin
      return { response: allow ? 1 : 0 }
    }
    globalThis.pendingRequest = Promise.withResolvers()
    globalThis.fetch = async (url, options) => {
      if (url.origin !== origin || options.headers.has('authorization')) throw Error('Unexpected request')
      if (url.pathname === '/pending') {
        return new Promise((_, reject) => {
          const timer = setTimeout(() => reject(Error('Cancellation was never delivered')), 10000)
          options.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(options.signal.reason)
          }, { once: true })
          globalThis.pendingRequest.resolve()
        })
      }
      if (url.pathname === '/ready') return new Response('ready')
      if (url.pathname !== '/v1/chat/completions' || options.method !== 'POST') throw Error('Unexpected endpoint')
      const { messages, model } = JSON.parse(options.body)
      if (model !== 'fixture') throw Error('Unexpected model')
      const text = messages.at(-1).content
      if (text === 'offline') return new Response('Offline', { status: 503 })
      // A server may ignore stream:true and return JSON. Split a multibyte
      // character across transport chunks to verify decoding across IPC.
      const bytes = Buffer.from(JSON.stringify({ choices: [{ message: { content: 'Ready → ' + text } }] }))
      const split = bytes.indexOf('→') + 1
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.subarray(0, split))
          controller.enqueue(bytes.subarray(split))
          controller.close()
        },
      }), { headers: { 'content-type': 'application/json' } })
    }
  })
}

export async function installStream(page) {
  const { outputFiles } = await build({
    entryPoints: [join(import.meta.dirname, '../packages/extras/src/stream.ts')],
    write: false, bundle: true, format: 'iife', globalName: 'Stream',
  })
  await page.evaluate(outputFiles[0].text + '\nwindow.runStream = Stream.askStream;')
}

export async function checkTransport(app, page, check) {
  const id = 'fixture-operation'
  const request = page.evaluate(requestId =>
    window.opendevvNative.fetch('https://model.invalid/pending', { requestId })
      .then(() => false, error => /aborted/i.test(error.message)), id)
  // Cancel only after the transport has acquired the request and its signal.
  await app.evaluate(() => Promise.race([
    globalThis.pendingRequest.promise,
    new Promise((_, reject) => setTimeout(() => reject(Error('Request never reached transport')), 5000)),
  ]))
  const cancel = () => page.evaluate(id => window.opendevvNative.cancel(id), id)
  check('cancel live request', [await cancel(), await request], [true, true])
  check('cancel completed request', await cancel(), false)
  const recovered = await page.evaluate(requestId =>
    window.opendevvNative.fetch('https://model.invalid/ready', { requestId }), id)
  check('reuse request id', [recovered.status, recovered.body], [200, 'ready'])

  await installStream(page)
  const ask = prompt => page.evaluate(async prompt => {
    const updates = []
    try {
      const answer = await window.runStream({
        system: 'Repeat the request.', prompt, onDelta: text => updates.push(text),
      }, { provider: 'custom', model: 'fixture', apiKey: '', baseUrl: 'https://model.invalid/v1' })
      return [answer.text, updates.at(-1), updates.every(line => answer.text.startsWith(line))]
    } catch (error) {
      return [error.message.includes('503'), updates.length]
    }
  }, prompt)
  check('native provider response', await ask('first'), ['Ready → first', 'Ready → first', true])
  check('unavailable provider', await ask('offline'), [true, 0])
  check('native response after retry', await ask('second'), ['Ready → second', 'Ready → second', true])
}

// Exercise the actual store and atomic file replacement. Substitute the OS
// keychain with private, one-process handles so no login vault is touched.
export async function checkStore(app, page, profile, check) {
  await app.evaluate(({ safeStorage }) => {
    const entries = new Map()
    if (process.platform === 'linux') safeStorage.getSelectedStorageBackend = () => 'test'
    safeStorage.isAsyncEncryptionAvailable = async () => true
    safeStorage.encryptStringAsync = async text => {
      const id = process.getBuiltinModule('node:crypto').randomUUID()
      entries.set(id, text)
      return Buffer.from(id)
    }
    safeStorage.decryptStringAsync = async bytes => ({ result: entries.get(bytes.toString()) })
  })
  const path = join(profile, '.opendevv', 'secrets.json')
  const set = value => page.evaluate(text => window.opendevvNative.opendevv.secret.set('test-provider', text), value)
  const get = () => page.evaluate(() => window.opendevvNative.opendevv.secret.get('test-provider'))
  const lock = value => app.evaluate(({ safeStorage }, locked) => {
    safeStorage.isAsyncEncryptionAvailable = async () => !locked
  }, value)
  await set('first-value')
  const saved = await readFile(path, 'utf8')
  check('private handle stored', [await get() === 'first-value', saved.includes('first-value')], [true, false])
  await lock(true)
  const refused = error => /Unlock a supported OS keychain/.test(error.message)
  check('locked store', [await get().then(() => false, refused), await set('replacement').then(() => false, refused)],
    [true, true])
  check('locked file unchanged', await readFile(path, 'utf8') === saved, true)
  await lock(false)
  check('original value recovered', await get() === 'first-value', true)
  await set('')
  check('handle removed', [await get() === '', Object.keys(JSON.parse(await readFile(path, 'utf8'))).length], [true, 0])
}
