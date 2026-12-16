import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { readConfig } from '../src/config.js'
import { connect, migrate, reconcile } from '../src/database.js'
import { createTrialHandler } from '../src/index.js'
import { issue, redeem, revoke } from '../src/invitations.js'
import { reserve, settle } from '../src/ledger.js'
import { digest, session } from '../src/session.js'
import { call, env, prompt } from './helpers.js'
import { ephemeralCluster, skip } from './postgres.js'

const chat = 'v1/chat/completions'
const headers = (cookie: string) => ({
  cookie, 'idempotency-key': randomUUID(), 'x-opendevv-consent': '1'
})

test('trial service on isolated PostgreSQL', { skip, timeout: 60_000 }, async t => {
  const db = ephemeralCluster()
  const pool = connect(db.url)
  const vars = { ...env, OPENDEVV_TRIAL_DATABASE_URL: db.url }
  const config = readConfig(vars)!
  const secret = async () => redeem(pool, config, (await issue(pool)).code, '')
  t.after(async () => { await pool.end(); db.close() })
  await Promise.all([migrate(pool), migrate(pool)])
  assert.equal((await pool.query('SELECT inet_server_addr()')).rows[0].inet_server_addr, null)
  t.beforeEach(async () => {
    await pool.query('TRUNCATE trial_accounts, trial_sessions, trial_signins, trial_requests, trial_invites')
    await pool.query('UPDATE trial_budget SET used_micros = 0, paused = false')
  })

  await t.test('a single-use code creates only one session and revocation terminates access', async () => {
    const invitation = await issue(pool)
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => redeem(pool, config, invitation.code, '')))
    const winners = results.filter(result => result.status === 'fulfilled')
    assert.equal(winners.length, 1)
    assert.ok(await session(pool, config, winners[0]!.value))
    assert.notEqual((await pool.query('SELECT digest FROM trial_invites')).rows[0].digest, invitation.code)
    await revoke(pool, 'invite', invitation.id)
    assert.equal(await session(pool, config, winners[0]!.value), null)
    await assert.rejects(redeem(pool, config, invitation.code, ''))
  })

  await t.test('account reservations are atomic, idempotent and bounded across concurrent requests', async () => {
    const token = await secret()
    const limits = { ...config, concurrent: 10, accountTokens: 1280 }
    const results = await Promise.allSettled(Array.from({ length: 8 }, () =>
      reserve(pool, limits, token, randomUUID(), 256)))
    const winners = results.filter(result => result.status === 'fulfilled')
    assert.equal(winners.length, 1)
    const hold = winners[0]!.value
    assert.equal((await session(pool, config, token))?.used_micros, '1536')
    await assert.rejects(reserve(pool, limits, token, hold.key, 256), { code: 'duplicate_request' })
    assert.equal(await settle(pool, config, hold, { input: 5, output: 3 }), true)
    assert.equal(await settle(pool, config, hold, 'rejected'), false)
    assert.equal((await session(pool, config, token))?.used_micros, '11')
    await assert.rejects(reserve(pool, limits, token, hold.key, 256), { code: 'duplicate_request' })
    await assert.rejects(reserve(pool, { ...config, perMinute: 1 }, token, randomUUID(), 256), { code: 'trial_busy' })
  })

  await t.test('global funding, concurrency, crash recovery and provider overrun stop further spending', async () => {
    const tokens = await Promise.all([secret(), secret(), secret()])
    const limits = { ...config, globalMicros: 1536 }
    const results = await Promise.allSettled(tokens.map(token => reserve(pool, limits, token, randomUUID(), 256)))
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal((await pool.query('SELECT used_micros FROM trial_budget')).rows[0].used_micros, '1536')
    await assert.rejects(reserve(pool, { ...config, globalConcurrent: 1 }, tokens[0]!, randomUUID(), 256),
      { code: 'trial_busy' })
    await pool.query("UPDATE trial_requests SET lease_until = now() - interval '1 hour'")
    assert.equal(await reconcile(pool), 1)
    assert.equal((await pool.query('SELECT state FROM trial_requests')).rows[0].state, 'uncertain')
    const next = await reserve(pool, config, tokens[0]!, randomUUID(), 256)
    await settle(pool, config, next, { input: 1025, output: 1 })
    assert.equal((await pool.query('SELECT paused FROM trial_budget')).rows[0].paused, true)
    await assert.rejects(reserve(pool, config, tokens[1]!, randomUUID(), 256), { code: 'trial_unavailable' })
  })

  await t.test('consent, origin, session, quota, logout and redaction are enforced end to end', async t => {
    let calls = 0
    const trial = await createTrialHandler(vars, async (url, options) => {
      calls++
      assert.equal(String(url), vars.OPENDEVV_TRIAL_ENDPOINT)
      assert.equal(options?.redirect, 'error')
      assert.deepEqual(options?.headers, {
        authorization: 'Bearer ' + vars.OPENDEVV_TRIAL_API_KEY, 'content-type': 'application/json'
      })
      assert.equal(JSON.parse(String(options?.body)).max_tokens, 256)
      if (calls === 2) return new Response('provider error including private details', { status: 400 })
      return Response.json({
        choices: [{ message: { content: 'Done' } }],
        usage: { prompt_tokens: 5, completion_tokens: 3 }
      })
    })
    t.after(() => trial.close())
    const invitation = await issue(pool)
    const signed = await call(trial, 'invite', { code: invitation.code })
    assert.equal(signed.statusCode, 200)
    const cookie = signed.cookies()
    assert.match(String(signed.headers['set-cookie']), /HttpOnly; SameSite=Lax; Max-Age=86400; Secure/)
    assert.equal((await call(trial, chat, prompt, headers(''))).statusCode, 401)
    assert.equal((await call(trial, chat, prompt, { cookie })).statusCode, 403)
    assert.equal((await call(trial, chat, prompt, { ...headers(cookie), origin: 'https://other.example' })).statusCode, 403)
    assert.equal((await call(trial, chat, prompt, { ...headers(cookie), 'x-opendevv-trial': '' })).statusCode, 403)
    assert.equal((await call(trial, chat, prompt, { ...headers(cookie), 'idempotency-key': 'bad' })).statusCode, 400)
    const request = headers(cookie)
    assert.equal((await call(trial, chat, prompt, request)).json().choices[0].message.content, 'Done')
    assert.equal((await call(trial, chat, prompt, request)).statusCode, 409)
    const rejection = await call(trial, chat, prompt, headers(cookie))
    assert.equal(rejection.statusCode, 502)
    assert.doesNotMatch(rejection.text, /private details/)
    const status = (await call(trial, 'status', undefined, { cookie })).json()
    assert.equal(status.remainingTokens, 9992)
    assert.equal(status.remainingMicros, 9989)
    assert.doesNotMatch(JSON.stringify(status), /test-provider-credential|postgres:/)
    assert.doesNotMatch(JSON.stringify((await pool.query('SELECT * FROM trial_requests')).rows), /A private message/)
    assert.equal((await call(trial, 'logout', {}, { cookie })).statusCode, 200)
    assert.equal((await call(trial, chat, prompt, headers(cookie))).statusCode, 401)
    assert.equal(calls, 2)
  })

  await t.test('PKCE binds login to one browser and invitation requires the verified GitHub identity', async t => {
    let verifier: string
    let exchangeCount = 0
    const trial = await createTrialHandler({
      ...vars, OPENDEVV_TRIAL_MODE: 'both',
      OPENDEVV_TRIAL_GITHUB_CLIENT_ID: 'test-client', OPENDEVV_TRIAL_GITHUB_CLIENT_SECRET: 'test-secret'
    }, async (url, options) => {
      if (String(url).endsWith('/access_token')) {
        exchangeCount++
        assert.equal((options?.body as URLSearchParams).get('code_verifier'), verifier)
        return Response.json({ access_token: 'test-access' })
      }
      assert.equal(url, 'https://api.github.com/user')
      return Response.json({ id: 45 })
    })
    t.after(() => trial.close())
    const invitation = await issue(pool)
    assert.equal((await call(trial, 'invite', { code: invitation.code })).statusCode, 401)
    const start = await call(trial, 'github/start')
    const browser = start.cookies()
    verifier = browser.split('=')[1]!
    const auth = new URL(String(start.headers.location))
    assert.equal(auth.searchParams.get('code_challenge'), digest(verifier))
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(auth.searchParams.get('scope'), '')
    const callback = 'github/callback?code=valid&state=' + auth.searchParams.get('state')
    assert.equal((await call(trial, callback)).statusCode, 401)
    const signed = await call(trial, callback, undefined, { cookie: browser })
    assert.equal(signed.statusCode, 303)
    assert.equal(signed.headers.location, '/')
    assert.equal((await call(trial, callback, undefined, { cookie: browser })).statusCode, 401)
    assert.equal(exchangeCount, 1)
    const pending = (await call(trial, 'status', undefined, { cookie: signed.cookies() })).json()
    assert.equal(pending.authenticated, false)
    assert.equal(pending.githubLinked, true)
    const bound = await call(trial, 'invite', { code: invitation.code }, { cookie: signed.cookies() })
    assert.equal(bound.statusCode, 200)
    assert.equal((await call(trial, 'status', undefined, { cookie: bound.cookies() })).json().authenticated, true)
    assert.equal((await call(trial, 'status', undefined, { cookie: signed.cookies() })).json().githubLinked, false)
    await revoke(pool, 'invite', invitation.id)
    assert.equal((await call(trial, 'status', undefined, { cookie: bound.cookies() })).json().authenticated, false)
  })

  await t.test('SSE framing survives split UTF-8 and a truncated stream cannot signal success', async t => {
    let calls = 0
    const trial = await createTrialHandler(vars, async (_, options) => {
      calls++
      assert.equal(JSON.parse(String(options?.body)).stream_options.include_usage, true)
      const text = 'data: {"choices":[{"delta":{"content":"✓"}}]}\r\n\r\n' +
        'data: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":2}}\n\n' +
        (calls === 1 ? 'data: [DONE]\n\n' : '')
      const stream = new ReadableStream({
        start(controller) {
          for (const byte of Buffer.from(text)) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        }
      })
      return new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
    })
    t.after(() => trial.close())
    const cookie = (await call(trial, 'invite', { code: (await issue(pool)).code })).cookies()
    const first = await call(trial, chat, { ...prompt, stream: true }, headers(cookie))
    assert.match(first.text, /✓/)
    assert.match(first.text, /data: \[DONE\]\n\n$/)
    const broken = await call(trial, chat, { ...prompt, stream: true }, headers(cookie))
    assert.equal(broken.destroyed, true)
    assert.doesNotMatch(broken.text, /DONE/)
    assert.deepEqual((await pool.query('SELECT state, micros FROM trial_requests ORDER BY created_at')).rows,
      [{ state: 'billed', micros: '11' }, { state: 'uncertain', micros: '1536' }])
  })

  await t.test('disconnect aborts the provider and releases the lease without guessing usage', async t => {
    const cancel = new AbortController()
    let observed = false
    const trial = await createTrialHandler(vars, async (_, options) => new Promise((_, reject) => {
      options!.signal!.addEventListener('abort', () => { observed = true; reject(new Error('cancelled')) })
      cancel.abort()
    }))
    t.after(() => trial.close())
    const cookie = (await call(trial, 'invite', { code: (await issue(pool)).code })).cookies()
    await call(trial, chat, prompt, headers(cookie), cancel.signal)
    assert.equal(observed, true)
    assert.equal((await pool.query('SELECT state FROM trial_requests')).rows[0].state, 'uncertain')
    assert.equal((await pool.query('SELECT used_micros FROM trial_budget')).rows[0].used_micros, '1536')
  })
})
