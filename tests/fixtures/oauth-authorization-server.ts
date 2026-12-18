import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { McpOAuth, type ServerMetadata, type TokenStore } from '../../packages/harness/src/mcp/oauth'

/* The local OAuth fixture shared by tests/mcp-oauth.test.ts and tests/mcp-signin.test.ts. No request leaves the process. */
export const MCP = 'https://mcp.fixture.test/mcp'
export const ISSUER = 'https://auth.fixture.test/tenant'
export const RESOURCE_DOC = 'https://mcp.fixture.test/.well-known/oauth-protected-resource/mcp'
export const REDIRECT = 'http://127.0.0.1:53682/callback'
export const CIMD = 'https://opendevv.example/oauth/client.json'
export const CHALLENGE = `Bearer realm="mcp", resource_metadata="${RESOURCE_DOC}", scope="read"`

export interface FixtureOptions {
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
export function fixture(options: FixtureOptions = {}) {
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
