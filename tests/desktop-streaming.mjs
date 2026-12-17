import { once } from 'node:events'
import { createServer } from 'node:http'
import { installStream } from './desktop-services.mjs'

const delta = content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\r\n\r\n'

// Do not close the first HTTP response until the actual renderer acknowledges
// the first event. Replaying a buffered answer on a timer cannot pass this test.
export async function checkStreaming(app, page, check) {
  const attempts = []
  const disconnected = Promise.withResolvers()
  let first
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions' || req.headers.authorization) {
      res.writeHead(400).end()
      return
    }
    let body = ''
    for await (const chunk of req) body += chunk
    const { stream, model, messages } = JSON.parse(body)
    const prompt = messages.at(-1).content
    attempts.push([prompt, stream, model])
    if (prompt === 'unavailable') return res.writeHead(503).end('Unavailable')
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (prompt === 'first') first = res
    if (prompt === 'stop') res.once('close', () => disconnected.resolve(!res.writableEnded))
    res.write(delta('Ready → '))
    if (prompt === 'interrupted') res.end()
    if (prompt === 'again') res.end(delta('again') + 'data: [DONE]\n\n')
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    await app.evaluate(({ dialog }, origin) => {
      dialog.showMessageBox = async (_win, options) => ({
        response: options.message === 'Allow this service for the current session?' &&
          options.defaultId === 0 && JSON.parse(options.detail).origin === origin ? 1 : 0,
      })
    }, origin)
    await installStream(page)
    const start = async prompt => {
      await page.evaluate(({ origin, prompt }) => {
        const state = window.streamCheck = { updates: [], controller: new AbortController() }
        state.result = window.runStream({
          system: 'Repeat the request.', prompt, signal: state.controller.signal,
          onDelta: text => state.updates.push(text),
        }, { provider: 'custom', model: 'fixture', apiKey: '', baseUrl: origin + '/v1' })
          .then(answer => answer.text, error => error.name === 'AbortError' ? error.name : error.message)
          .finally(() => { state.finished = true })
      }, { origin, prompt })
      await page.waitForFunction(() => window.streamCheck.updates.length || window.streamCheck.finished,
        undefined, { timeout: 10000 })
    }
    const finish = async () => {
      await page.waitForFunction(() => window.streamCheck.finished, undefined, { timeout: 10000 })
      return page.evaluate(async () => [await window.streamCheck.result, window.streamCheck.updates])
    }
    await start('first')
    check('native delta before HTTP completion', [first?.writableEnded, await page.evaluate(() =>
      [!!window.streamCheck.finished, window.streamCheck.updates])], [false, [false, ['Ready → ']]])
    first.end(delta('first') + 'data: [DONE]\n\n')
    check('native stream complete', await finish(), ['Ready → first', ['Ready → ', 'Ready → first']])

    await start('stop')
    await page.evaluate(() => window.streamCheck.controller.abort())
    check('native abort after delta', await finish(), ['AbortError', ['Ready → ']])
    check('native transport closed before EOF', await Promise.race([disconnected.promise,
      new Promise(resolve => setTimeout(() => resolve(false), 5000).unref())]), true)

    await start('unavailable')
    const [error, updates] = await finish()
    check('native stream unavailable', [error.includes('503'), updates], [true, []])
    await start('interrupted')
    check('native incomplete stream', await finish(), ['Chat stream interrupted.', ['Ready → ']])
    await start('again')
    check('native stream recovered', await finish(), ['Ready → again', ['Ready → ', 'Ready → again']])
    check('native stream attempts', attempts, ['first', 'stop', 'unavailable', 'interrupted', 'again']
      .map(prompt => [prompt, true, 'fixture']))
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
