import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  McpOAuth, OAuthError, bearerChallenge, createPkce, discoverResource, discoverServer, loopbackRedirectUri, parseChallenges,
  pkceChallenge, readCallback, registerClient, resourceMatches, resourceMetadataUrls, secureUrl, serverMetadataUrls,
  type ServerMetadata, type TokenStore,
} from '../packages/harness/src/mcp/oauth'

const MCP = 'https://mcp.fixture.test/mcp'
const ISSUER = 'https://auth.fixture.test/tenant'
const RESOURCE_DOC = 'https://mcp.fixture.test/.well-known/oauth-protected-resource/mcp'
const REDIRECT = 'http://127.0.0.1:53682/callback'
const CIMD = 'https://opendevv.example/oauth/client.json'
const CHALLENGE = `Bearer realm="mcp", resource_metadata="${RESOURCE_DOC}", scope="read"`

interface FixtureOptions {
  cimd?: boolean
  dcr?: boolean
  iss?: 'right' | 'wrong' | 'missing'
  issSupported?: boolean
  pkce?: string[] | null
  resource?: string
  metadataAt?: 'oauth' | 'oidc-insert' | 'oidc-append'
  rotate?: boolean
  offline?: boolean
}

type Call = { url: string; method: string; form: URLSearchParams; json?: any }

/**
 * An in-process authorization server and MCP resource metadata host. `fetch` answers the HTTP endpoints, and
 * `openBrowser` plays the user agent: it checks the authorization request like a real server would and delivers the
 * redirect to whatever `awaitCallback` armed. Codes are single use and PKCE is verified with node:crypto.
 */
function fixture(options: FixtureOptions = {}) {
  const o = {
    cimd: false, dcr: true, iss: 'right', issSupported: true, pkce: ['S256'], resource: MCP, metadataAt: 'oauth', rotate: true, offline: false,
    ...options,
  }
  const calls: Call[] = []
  const clients = new Map<string, string[]>([['manual-client', [REDIRECT]]])
  const codes = new Map<string, { clientId: string; redirectUri: string; challenge: string; resource: string; scope: string }>()
  const grants = new Map<string, { clientId: string; resource: string; scope: string }>()
  const vault = new Map<string, string>()
  let issued = 0
  let deliver = (_url: string) => {}
  const metadata = {
    issuer: ISSUER,
    authorization_endpoint: `${ISSUER}/authorize`,
    token_endpoint: `${ISSUER}/token`,
    ...(o.dcr ? { registration_endpoint: `${ISSUER}/register` } : {}),
    ...(o.pkce ? { code_challenge_methods_supported: o.pkce } : {}),
    client_id_metadata_document_supported: o.cimd,
    authorization_response_iss_parameter_supported: o.issSupported,
    ...(o.offline ? { scopes_supported: ['read', 'write', 'offline_access'] } : {}),
  }
  const metadataUrl = {
    oauth: 'https://auth.fixture.test/.well-known/oauth-authorization-server/tenant',
    'oidc-insert': 'https://auth.fixture.test/.well-known/openid-configuration/tenant',
    'oidc-append': 'https://auth.fixture.test/tenant/.well-known/openid-configuration',
  }[o.metadataAt]
  const fail = (error: string, status = 400) => Response.json({ error, error_description: `Fixture refused: ${error}.` }, { status })
  const issue = (grant: { clientId: string; resource: string; scope: string }, withRefresh = true) => {
    issued++
    if (withRefresh) grants.set(`refresh-${issued}`, grant)
    const refresh = withRefresh ? { refresh_token: `refresh-${issued}` } : {}
    return Response.json({ access_token: `access-${issued}`, token_type: 'bearer', expires_in: 3600, scope: grant.scope, ...refresh })
  }
  const token = (form: URLSearchParams) => {
    if (form.get('grant_type') === 'authorization_code') {
      const grant = codes.get(form.get('code') ?? '')
      codes.delete(form.get('code') ?? '')
      if (!grant || form.get('client_id') !== grant.clientId || form.get('redirect_uri') !== grant.redirectUri) return fail('invalid_grant')
      const verifier = form.get('code_verifier') ?? ''
      if (createHash('sha256').update(verifier).digest('base64url') !== grant.challenge) return fail('invalid_grant')
      if (form.get('resource') !== grant.resource) return fail('invalid_target')
      return issue(grant)
    }
    if (form.get('grant_type') === 'refresh_token') {
      const grant = grants.get(form.get('refresh_token') ?? '')
      if (!grant || form.get('client_id') !== grant.clientId) return fail('invalid_grant')
      if (form.get('resource') !== grant.resource) return fail('invalid_target')
      if (o.rotate) grants.delete(form.get('refresh_token')!)
      return issue(grant, o.rotate)
    }
    return fail('unsupported_grant_type')
  }
  async function fetch(url: string, init: RequestInit = {}) {
    const text = typeof init.body === 'string' ? init.body : ''
    const json = text.startsWith('{') ? JSON.parse(text) : undefined
    calls.push({ url, method: init.method ?? 'GET', form: new URLSearchParams(json ? '' : text), json })
    if (url === RESOURCE_DOC) return Response.json({ resource: o.resource, authorization_servers: [ISSUER], scopes_supported: ['read', 'write'] })
    if (url === metadataUrl) return Response.json(metadata)
    if (url === `${ISSUER}/register` && o.dcr) {
      const id = `dynamic-${clients.size}`
      clients.set(id, json.redirect_uris)
      return Response.json({ client_id: id, redirect_uris: json.redirect_uris, token_endpoint_auth_method: 'none' }, { status: 201 })
    }
    if (url === `${ISSUER}/token`) return token(calls[calls.length - 1].form)
    return new Response('Not found', { status: 404 })
  }
  const openBrowser = (href: string) => {
    const query = new URL(href).searchParams
    calls.push({ url: href, method: 'BROWSER', form: query })
    const clientId = query.get('client_id')!
    const redirectUri = query.get('redirect_uri')!
    assert.ok(clientId === CIMD ? o.cimd : clients.get(clientId)?.includes(redirectUri), 'the client and redirect URI are registered')
    assert.equal(query.get('response_type'), 'code')
    assert.equal(query.get('code_challenge_method'), 'S256')
    const code = `code-${codes.size + issued + 1}`
    codes.set(code, { clientId, redirectUri, challenge: query.get('code_challenge')!, resource: query.get('resource')!, scope: query.get('scope') ?? '' })
    const back = new URL(redirectUri)
    back.searchParams.set('code', code)
    back.searchParams.set('state', query.get('state')!)
    if (o.iss !== 'missing') back.searchParams.set('iss', o.iss === 'wrong' ? 'https://other.fixture.test' : ISSUER)
    deliver(back.href)
  }
  const awaitCallback = () => new Promise<string>(resolve => {
    deliver = resolve
  })
  const store: TokenStore = {
    async get(key) {
      return vault.get(key) ?? ''
    },
    async set(key, value) {
      if (value) vault.set(key, value)
      else vault.delete(key)
    },
  }
  const clock = { now: 1_700_000_000_000 }
  const client = (extra: Partial<ConstructorParameters<typeof McpOAuth>[0]> = {}) => new McpOAuth({
    serverId: 'fixture', serverUrl: MCP, redirectUri: REDIRECT, fetch, store, openBrowser, awaitCallback, now: () => clock.now, ...extra,
  })
  const posts = (path: string) => calls.filter(call => call.method === 'POST' && call.url === `${ISSUER}${path}`)
  const browser = () => calls.filter(call => call.method === 'BROWSER')
  return { calls, clock, client, fetch, metadata: metadata as ServerMetadata, posts, browser, vault, openBrowser, awaitCallback }
}

const response = (status: number, challenge: string) => ({ status, headers: new Headers({ 'www-authenticate': challenge }) })
async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof OAuthError && error.code === code)
}

test('challenges keep quoted commas and escapes, and each scheme keeps its own parameters', () => {
  const header = 'Basic realm="a, b", Bearer error="insufficient_scope", scope="files:read files:write", '
    + `resource_metadata="${RESOURCE_DOC}", error_description="needs \\"write\\""`
  const [basic, bearer] = parseChallenges(header)
  assert.deepEqual(basic, { scheme: 'basic', params: { realm: 'a, b' } })
  assert.equal(bearer.params.error_description, 'needs "write"')
  assert.deepEqual(bearerChallenge(header), {
    resourceMetadata: RESOURCE_DOC, scope: 'files:read files:write', error: 'insufficient_scope', description: 'needs "write"',
  })
  assert.deepEqual(bearerChallenge(null), { resourceMetadata: undefined, scope: undefined, error: undefined, description: undefined })
})

test('discovery tries the challenge hint, then path-aware and root well-known URIs, in the spec order', () => {
  assert.deepEqual(resourceMetadataUrls(MCP, 'https://meta.fixture.test/prm'), [
    'https://meta.fixture.test/prm',
    'https://mcp.fixture.test/.well-known/oauth-protected-resource/mcp',
    'https://mcp.fixture.test/.well-known/oauth-protected-resource',
  ])
  assert.deepEqual(resourceMetadataUrls('https://mcp.fixture.test/'), ['https://mcp.fixture.test/.well-known/oauth-protected-resource'])
  assert.deepEqual(serverMetadataUrls(ISSUER), [
    'https://auth.fixture.test/.well-known/oauth-authorization-server/tenant',
    'https://auth.fixture.test/.well-known/openid-configuration/tenant',
    'https://auth.fixture.test/tenant/.well-known/openid-configuration',
  ])
  assert.deepEqual(serverMetadataUrls('https://auth.fixture.test'), [
    'https://auth.fixture.test/.well-known/oauth-authorization-server',
    'https://auth.fixture.test/.well-known/openid-configuration',
  ])
})

test('authorization server metadata falls back to OpenID discovery and checks issuer, endpoints and S256', async () => {
  const oidc = fixture({ metadataAt: 'oidc-append' })
  assert.equal((await discoverServer(oidc.fetch, ISSUER)).issuer, ISSUER)
  assert.deepEqual(oidc.calls.map(call => call.url), serverMetadataUrls(ISSUER))
  await rejects(discoverServer(fixture({ pkce: null }).fetch, ISSUER), 'pkce_unsupported')
  await rejects(discoverServer(fixture({ pkce: ['plain'] }).fetch, ISSUER), 'pkce_unsupported')
  const other = fixture()
  await rejects(discoverServer(async () => Response.json({ ...other.metadata, issuer: 'https://evil.fixture.test/tenant' }), ISSUER), 'issuer_mismatch')
  await rejects(discoverServer(async () => Response.json({ ...other.metadata, issuer: `${ISSUER}/` }), ISSUER), 'issuer_mismatch')
  await rejects(discoverServer(async () => Response.json({ ...other.metadata, token_endpoint: 'http://auth.fixture.test/token' }), ISSUER), 'insecure_url')
  await rejects(discoverServer(async () => new Response('', { status: 404 }), ISSUER), 'no_metadata')
})

test('resource metadata must describe the server it was fetched for', async () => {
  assert.equal((await discoverResource(fixture().fetch, MCP, RESOURCE_DOC)).resource, MCP)
  assert.equal((await discoverResource(fixture({ resource: 'https://mcp.fixture.test' }).fetch, MCP)).authorization_servers[0], ISSUER)
  await rejects(discoverResource(fixture({ resource: 'https://other.fixture.test/mcp' }).fetch, MCP), 'invalid_metadata')
  await rejects(discoverResource(fixture({ resource: 'https://mcp.fixture.test/mcp-admin' }).fetch, MCP), 'invalid_metadata')
  await rejects(discoverResource(fixture().fetch, MCP, 'http://meta.fixture.test/prm'), 'insecure_url')
  assert.equal(resourceMatches(`${MCP}/readonly`, MCP), true)
  assert.equal(resourceMatches('foo:a', 'foo:a'), false)
})

test('registration prefers a pre-registered client, then a metadata document, then dynamic registration', async () => {
  const base = { clientName: 'OpenDevv', redirectUri: REDIRECT }
  const cimd = fixture({ cimd: true })
  const configured = { ...base, metadataDocumentUrl: CIMD, clientId: 'manual-client', clientSecret: 'fixture-secret' }
  assert.deepEqual(await registerClient(cimd.fetch, cimd.metadata, configured), {
    client_id: 'manual-client', client_secret: 'fixture-secret', how: 'pre-registered',
  })
  assert.equal(cimd.calls.length, 0, 'a configured client sends no registration request')
  assert.deepEqual(await registerClient(cimd.fetch, cimd.metadata, { ...base, metadataDocumentUrl: CIMD }), {
    client_id: CIMD, how: 'metadata-document',
  })
  assert.equal(cimd.posts('/register').length, 0)
  const dynamic = fixture()
  const registered = await registerClient(dynamic.fetch, dynamic.metadata, { ...base, metadataDocumentUrl: CIMD })
  assert.equal(registered.how, 'dynamic', 'dynamic registration runs only when the server cannot use the metadata document')
  assert.deepEqual(dynamic.posts('/register')[0].json, {
    client_name: 'OpenDevv', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'], token_endpoint_auth_method: 'none', application_type: 'native',
  })
  assert.equal(await registerClient(dynamic.fetch, dynamic.metadata, { ...base, saved: registered }), registered)
  assert.equal(dynamic.posts('/register').length, 1, 'a saved registration for the same redirect URI is reused')
  const withClient = await registerClient(dynamic.fetch, dynamic.metadata, { ...base, saved: registered, clientId: 'manual-client' })
  assert.equal(withClient.client_id, 'manual-client', 'a configured client replaces a saved dynamic registration')
  const refused = { ...dynamic.metadata, registration_endpoint: `${ISSUER}/closed` }
  await rejects(registerClient(dynamic.fetch, refused, base), 'registration_failed')
  const manual = fixture({ dcr: false })
  await rejects(registerClient(manual.fetch, manual.metadata, { ...base, metadataDocumentUrl: CIMD }), 'no_client')
  for (const bad of ['https://opendevv.example/', 'https://opendevv.example/a/../client.json', 'https://opendevv.example/client.json#x']) {
    await rejects(registerClient(cimd.fetch, cimd.metadata, { ...base, metadataDocumentUrl: bad }), 'invalid_client')
  }
})

test('PKCE uses S256 and matches the RFC 7636 example', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  const pkce = await createPkce()
  assert.match(pkce.verifier, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(pkce.challenge, createHash('sha256').update(pkce.verifier).digest('base64url'))
  assert.equal(pkce.method, 'S256')
})

test('a 401 runs the browser flow with resource, PKCE and state, and stores tokens bound to the server', async () => {
  const f = fixture()
  const auth = f.client()
  assert.equal(await auth.handle(response(401, CHALLENGE)), 'sign-in', 'no window opens unless the caller allows it')
  assert.equal(f.browser().length, 0)
  assert.equal(await auth.handle(response(401, CHALLENGE), true), 'retry')
  const request = f.browser()[0].form
  assert.equal(request.get('resource'), MCP)
  assert.equal(request.get('scope'), 'read')
  assert.equal(request.get('code_challenge_method'), 'S256')
  assert.match(request.get('state')!, /^[A-Za-z0-9_-]{43}$/)
  const exchange = f.posts('/token')[0].form
  assert.equal(exchange.get('resource'), MCP)
  assert.equal(exchange.get('redirect_uri'), REDIRECT)
  assert.equal(await auth.header(), 'Bearer access-1')
  assert.deepEqual(JSON.parse(f.vault.get('mcp:oauth:fixture')!).tokens, {
    accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: f.clock.now + 3_600_000, scope: 'read',
  })
  const moved = f.client({ serverUrl: 'https://other.fixture.test/mcp' })
  assert.equal(await moved.header(), null, 'a record saved for another URL is never sent')
  await auth.signOut()
  assert.equal(await auth.signedIn(), false)
})

test('sign-in uses a configured client id first, then the metadata document, with no registration request', async () => {
  const f = fixture({ cimd: true })
  await f.client({ metadataDocumentUrl: CIMD }).signIn(CHALLENGE)
  assert.equal(f.browser()[0].form.get('client_id'), CIMD)
  assert.equal(f.posts('/register').length, 0)
  assert.equal(f.posts('/token')[0].form.get('client_id'), CIMD)
  const manual = fixture({ cimd: true })
  await manual.client({ clientId: 'manual-client', metadataDocumentUrl: CIMD }).signIn(CHALLENGE)
  assert.equal(manual.browser()[0].form.get('client_id'), 'manual-client')
  assert.equal(manual.posts('/register').length, 0)
  assert.equal(manual.posts('/token')[0].form.get('client_id'), 'manual-client')
  assert.equal(JSON.parse(manual.vault.get('mcp:oauth:fixture')!).client.how, 'pre-registered')
})

test('offline_access joins a requested scope only when the server lists it', async () => {
  const f = fixture({ offline: true })
  await f.client().signIn(CHALLENGE)
  assert.equal(f.browser()[0].form.get('scope'), 'read offline_access')
  const plain = fixture()
  await plain.client().signIn(CHALLENGE)
  assert.equal(plain.browser()[0].form.get('scope'), 'read')
})

test('the iss parameter is checked before the code reaches the token endpoint', async () => {
  const wrong = fixture({ iss: 'wrong' })
  await rejects(wrong.client().signIn(CHALLENGE), 'issuer_mismatch')
  assert.equal(wrong.posts('/token').length, 0)
  const missing = fixture({ iss: 'missing' })
  await rejects(missing.client().signIn(CHALLENGE), 'issuer_mismatch')
  assert.equal(missing.posts('/token').length, 0)
  const legacy = fixture({ iss: 'missing', issSupported: false })
  assert.equal((await legacy.client().signIn(CHALLENGE)).accessToken, 'access-1')
})

test('callbacks are checked for address, state, issuer and errors in that order', () => {
  const check = { redirectUri: REDIRECT, state: 'expected', issuer: ISSUER, issRequired: true }
  const at = (query: string) => () => readCallback(`${REDIRECT}?${query}`, check)
  const code = (expected: string) => (error: unknown) => error instanceof OAuthError && error.code === expected
  assert.equal(at(`code=abc&state=expected&iss=${encodeURIComponent(ISSUER)}`)(), 'abc')
  assert.throws(at(`code=abc&state=expected&iss=${encodeURIComponent(`${ISSUER}/`)}`), code('issuer_mismatch'))
  assert.throws(() => readCallback(`http://127.0.0.1:1/other?code=a&state=expected&iss=${ISSUER}`, check), code('invalid_callback'))
  assert.throws(at(`code=abc&state=forged&iss=${ISSUER}`), code('state_mismatch'))
  assert.throws(at('error=access_denied&state=expected&iss=https://other.fixture.test'), code('issuer_mismatch'))
  assert.throws(at(`error=access_denied&error_description=Declined&state=expected&iss=${ISSUER}`), (error: unknown) =>
    error instanceof OAuthError && error.code === 'access_denied' && error.message === 'Declined')
  assert.throws(at(`state=expected&iss=${ISSUER}`), code('invalid_callback'))
})

test('expiring tokens refresh once with the resource, keep rotation, and sign out on invalid_grant', async () => {
  const f = fixture()
  const auth = f.client()
  await auth.signIn(CHALLENGE)
  f.clock.now += 3_600_000 - 30_000
  const [first, second] = await Promise.all([auth.header(), auth.header()])
  assert.equal(first, 'Bearer access-2')
  assert.equal(second, 'Bearer access-2')
  const refreshes = f.posts('/token').filter(call => call.form.get('grant_type') === 'refresh_token')
  assert.equal(refreshes.length, 1, 'concurrent requests share one refresh')
  assert.equal(refreshes[0].form.get('resource'), MCP)
  assert.equal(refreshes[0].form.get('refresh_token'), 'refresh-1')
  assert.equal(JSON.parse(f.vault.get('mcp:oauth:fixture')!).tokens.refreshToken, 'refresh-2')
  f.clock.now += 3_600_000
  const saved = JSON.parse(f.vault.get('mcp:oauth:fixture')!)
  f.vault.set('mcp:oauth:fixture', JSON.stringify({ ...saved, tokens: { ...saved.tokens, refreshToken: 'revoked' } }))
  assert.equal(await auth.header(), null)
  assert.equal(f.vault.has('mcp:oauth:fixture'), false)
})

test('a 401 for a token refreshes once, and a second 401 for the new token asks for sign-in', async () => {
  const f = fixture()
  const auth = f.client()
  await auth.signIn(CHALLENGE)
  assert.equal(await auth.handle(response(401, CHALLENGE)), 'retry')
  assert.equal(await auth.header(), 'Bearer access-2')
  assert.equal(await auth.handle(response(401, CHALLENGE)), 'sign-in')
  assert.equal(await auth.handle(response(500, '')), 'denied')
})

test('403 insufficient_scope steps up with the union of scopes and does not loop', async () => {
  const f = fixture()
  const auth = f.client()
  await auth.signIn(CHALLENGE)
  const forbidden = response(403, `Bearer error="insufficient_scope", scope="write", resource_metadata="${RESOURCE_DOC}"`)
  assert.equal(await auth.handle(forbidden), 'sign-in')
  assert.equal(await auth.handle(forbidden, true), 'retry')
  assert.equal(f.browser()[1].form.get('scope'), 'read write')
  assert.equal(await auth.header(), 'Bearer access-2')
  assert.equal(await auth.handle(forbidden, true), 'denied', 'no new scope means no new prompt')
  assert.equal(await auth.handle(response(403, 'Bearer error="invalid_token"'), true), 'denied')
  assert.equal(f.browser().length, 2)
})

test('loopback redirect URIs use the IP literal and reject bad ports', () => {
  assert.equal(loopbackRedirectUri(53682), REDIRECT)
  assert.equal(loopbackRedirectUri(8080, '/oauth/mcp'), 'http://127.0.0.1:8080/oauth/mcp')
  for (const port of [0, 65536, 1.5, Number.NaN]) assert.throws(() => loopbackRedirectUri(port), OAuthError)
  assert.throws(() => loopbackRedirectUri(8080, 'callback'), OAuthError)
  assert.equal(secureUrl('http://127.0.0.1:9000/token', 'Token').port, '9000')
  assert.throws(() => secureUrl('http://auth.fixture.test/token', 'Token'), OAuthError)
  assert.throws(() => secureUrl('https://user:pass@auth.fixture.test/token', 'Token'), OAuthError)
})
