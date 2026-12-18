/**
 * opendevv/harness/mcp/oauth.ts
 *
 * OAuth 2.1 client for HTTP MCP servers, used by the desktop app and the companion. It follows the MCP
 * authorization spec: protected resource metadata (RFC 9728) found from a 401 challenge, authorization server
 * metadata (RFC 8414, then OpenID Connect discovery), client registration in the spec's order (a pre-registered
 * client id, then a client ID metadata document, then dynamic registration under RFC 7591 as the deprecated
 * fallback), PKCE S256 (RFC 7636), the `resource` parameter (RFC 8707) on authorization and token requests, the
 * `iss` check (RFC 9207), refresh, and step-up authorization on 403 insufficient_scope.
 *
 * Every step is a plain function. Network, browser, callback listener, clock, randomness and the vault are
 * injected, so nothing in this module opens a connection or a window on its own.
 */

export type OAuthFetch = (url: string, init?: RequestInit) => Promise<Response>;
export type RandomBytes = (size: number) => Uint8Array;

/** One parsed `WWW-Authenticate` challenge: lower-case scheme and parameter names. */
export interface AuthChallenge { scheme: string; params: Record<string, string> }

/** RFC 9728 protected resource metadata after validation; `url` is where it was read. */
export interface ResourceMetadata { resource: string; authorization_servers: string[]; scopes_supported?: string[]; url: string }

/** RFC 8414 authorization server metadata fields this client reads. */
export interface ServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  scopes_supported?: string[];
  code_challenge_methods_supported?: string[];
  client_id_metadata_document_supported?: boolean;
  authorization_response_iss_parameter_supported?: boolean;
}

export interface OAuthClientInfo {
  client_id: string;
  client_secret?: string;
  token_endpoint_auth_method?: string;
  redirect_uris?: string[];
  how: 'metadata-document' | 'dynamic' | 'pre-registered';
}

/** `expiresAt` and `issuedAt` are epoch milliseconds, from `expires_in` and the injected clock. */
export interface OAuthTokens { accessToken: string; refreshToken?: string; expiresAt?: number; issuedAt?: number; scope?: string }

/**
 * The host vault (`opendevv.secret`): get returns '' when nothing is stored, set with '' deletes. `lock` holds the
 * key against every other window until the returned release runs; a vault without it is read again instead.
 */
export interface TokenStore {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  lock?(key: string): Promise<() => unknown>;
}

/** Holders of a vault key in this process, for a vault without its own lock. */
const localLocks = new WeakMap<TokenStore, Map<string, Promise<unknown>>>();

function localLock(store: TokenStore, key: string): Promise<() => void> {
  if (!localLocks.has(store)) localLocks.set(store, new Map());
  const held = localLocks.get(store)!;
  const previous = held.get(key) ?? Promise.resolve();
  let done!: () => void;
  const tail = previous.then(() => new Promise<void>((resolve) => { done = resolve; }));
  held.set(key, tail);
  return previous.then(() => () => {
    done();
    if (held.get(key) === tail) held.delete(key);
  });
}

export class OAuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'OAuthError';
    this.code = code;
  }
}

/* ───────────── challenges and URLs ───────────── */
/** An RFC 9110 token, optionally followed by `=` and a token or a quoted string (commas and escapes allowed). */
const AUTH_ITEM = /([!#$%&'*+\-.^_`|~0-9A-Za-z]+)(?:[ \t]*=[ \t]*("(?:[^"\\]|\\.)*"|[!#$%&'*+\-.^_`|~0-9A-Za-z]*))?/g;
const LOOPBACK = new Set(['127.0.0.1', '[::1]', 'localhost']);
/** The host vault rejects values above 16 KiB. */
const VAULT_LIMIT = 16384;
/** Refresh a token this long before it expires, or half its lifetime when that is shorter. */
const REFRESH_SKEW = 60_000;
/** Step-up attempts per connection before a 403 is final. */
const MAX_STEP_UPS = 2;

/** Parses `WWW-Authenticate` challenges. A token without `=` starts the next challenge; parameters attach to it. */
export function parseChallenges(header?: string | null): AuthChallenge[] {
  const list: AuthChallenge[] = [];
  for (const [, name, value] of String(header ?? '').matchAll(AUTH_ITEM)) {
    const current = list[list.length - 1];
    if (value === undefined) list.push({ scheme: name.toLowerCase(), params: {} });
    else if (current) current.params[name.toLowerCase()] = value.startsWith('"') ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value;
  }
  return list;
}

/** The Bearer challenge parameters a client acts on. */
export function bearerChallenge(header?: string | null) {
  const params = parseChallenges(header).find(item => item.scheme === 'bearer')?.params ?? {};
  return {
    resourceMetadata: params.resource_metadata || undefined,
    scope: params.scope || undefined,
    error: params.error || undefined,
    description: params.error_description || undefined,
  };
}

/** HTTPS, or plain HTTP on a loopback host only. Credentials in the URL are refused. */
export function secureUrl(value: unknown, what: string): URL {
  if (!URL.canParse(String(value))) throw new OAuthError('invalid_metadata', `${what} is not a valid URL.`);
  const url = new URL(String(value));
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK.has(url.hostname))) {
    throw new OAuthError('insecure_url', `${what} must use HTTPS.`);
  }
  if (url.username || url.password) throw new OAuthError('insecure_url', `${what} must not contain credentials.`);
  return url;
}

/**
 * A metadata `resource` covers the server URL when it has the same origin and is a path prefix of it. RFC 9728 asks
 * for identity; the prefix rule matches the MCP SDKs and accepts servers that publish one resource for several paths.
 */
export function resourceMatches(serverUrl: string, resource: string): boolean {
  if (!URL.canParse(serverUrl) || !URL.canParse(resource)) return false;
  const server = new URL(serverUrl);
  const named = new URL(resource);
  const folder = (path: string) => (path.endsWith('/') ? path : `${path}/`);
  // Opaque origins all serialise as "null", so only real origins can match.
  if (named.hash || named.origin === 'null' || server.origin !== named.origin) return false;
  return folder(server.pathname).startsWith(folder(named.pathname));
}

/** Loopback redirect URI for the system browser callback. RFC 8252 section 7.3 prefers the IP literal. */
export function loopbackRedirectUri(port: number, path = '/callback'): string {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new OAuthError('invalid_request', 'The callback port must be a whole number from 1 to 65535.');
  }
  if (!/^\/[\w\-.~/]*$/.test(path)) throw new OAuthError('invalid_request', 'The callback path must start with /.');
  return `http://127.0.0.1:${port}${path}`;
}

const strings = (value: unknown) => (Array.isArray(value) ? value.filter(item => typeof item === 'string') : undefined);

/* ───────────── discovery ───────────── */
async function getJson(fetcher: OAuthFetch, url: string): Promise<Record<string, any> | null> {
  const response = await fetcher(url, { headers: { accept: 'application/json' } });
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
}

/** The challenge's `resource_metadata` first, then the path-aware and root well-known URIs. */
export function resourceMetadataUrls(serverUrl: string, hint?: string): string[] {
  const url = secureUrl(serverUrl, 'Server URL');
  const path = url.pathname.replace(/\/$/, '');
  const list = hint ? [secureUrl(hint, 'Resource metadata URL').href] : [];
  if (path) list.push(`${url.origin}/.well-known/oauth-protected-resource${path}`);
  list.push(`${url.origin}/.well-known/oauth-protected-resource`);
  return [...new Set(list)];
}

/** Finds and validates the server's protected resource metadata. A mismatched `resource` is never used. */
export async function discoverResource(fetcher: OAuthFetch, serverUrl: string, hint?: string): Promise<ResourceMetadata> {
  for (const url of resourceMetadataUrls(serverUrl, hint)) {
    const data = await getJson(fetcher, url);
    if (!data) continue;
    const resource = typeof data.resource === 'string' ? data.resource : '';
    if (!resourceMatches(serverUrl, resource)) {
      throw new OAuthError('invalid_metadata', `The resource metadata at ${url} describes a different server.`);
    }
    const servers = strings(data.authorization_servers) ?? [];
    if (!servers.length) throw new OAuthError('invalid_metadata', 'The resource metadata lists no authorization server.');
    return { resource, authorization_servers: servers, scopes_supported: strings(data.scopes_supported), url };
  }
  throw new OAuthError('no_metadata', 'This server does not publish OAuth resource metadata.');
}

/** RFC 8414 and OpenID Connect discovery URIs, in the MCP spec's order for issuers with and without a path. */
export function serverMetadataUrls(issuer: string): string[] {
  const url = secureUrl(issuer, 'Authorization server');
  const path = url.pathname.replace(/\/$/, '');
  if (!path) return [`${url.origin}/.well-known/oauth-authorization-server`, `${url.origin}/.well-known/openid-configuration`];
  return [
    `${url.origin}/.well-known/oauth-authorization-server${path}`,
    `${url.origin}/.well-known/openid-configuration${path}`,
    `${url.origin}${path}/.well-known/openid-configuration`,
  ];
}

/** Reads authorization server metadata and checks the issuer, the endpoints and S256 support. */
export async function discoverServer(fetcher: OAuthFetch, issuer: string): Promise<ServerMetadata> {
  for (const url of serverMetadataUrls(issuer)) {
    const data = await getJson(fetcher, url);
    if (!data) continue;
    // RFC 8414 section 3.3: identical, with no case, port or trailing-slash normalisation.
    if (data.issuer !== issuer) {
      throw new OAuthError('issuer_mismatch', `The metadata at ${url} belongs to another issuer.`);
    }
    // RFC 6749 section 3.1: endpoint URIs must not include a fragment.
    if (secureUrl(data.authorization_endpoint, 'The authorization endpoint').hash || String(data.authorization_endpoint).includes('#')) {
      throw new OAuthError('invalid_metadata', 'The authorization endpoint must not have a fragment.');
    }
    secureUrl(data.token_endpoint, 'The token endpoint');
    if (data.registration_endpoint !== undefined) secureUrl(data.registration_endpoint, 'The registration endpoint');
    // Without a published S256 method there is no PKCE guarantee, and the MCP spec says to stop.
    if (!strings(data.code_challenge_methods_supported)?.includes('S256')) {
      throw new OAuthError('pkce_unsupported', 'This authorization server does not support PKCE with S256.');
    }
    return data as ServerMetadata;
  }
  throw new OAuthError('no_metadata', `No authorization server metadata was found for ${issuer}.`);
}

/* ───────────── client registration ───────────── */
/** Client metadata for dynamic registration and for the client ID metadata document OpenDevv hosts. */
export function clientMetadata(clientName: string, redirectUris: string[], clientId?: string) {
  return {
    ...(clientId ? { client_id: clientId } : {}),
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'native',
  };
}

export interface RegistrationOptions {
  clientName: string;
  redirectUri: string;
  /** HTTPS URL of OpenDevv's client ID metadata document, used when the server accepts such documents. */
  metadataDocumentUrl?: string;
  /** A client the user registered with the authorization server by hand. It always wins when set. */
  clientId?: string;
  clientSecret?: string;
  /** A dynamic registration saved earlier for the same issuer. */
  saved?: OAuthClientInfo;
}

/**
 * The MCP spec's order: a pre-registered client id, then a client ID metadata document when the server accepts one,
 * then dynamic registration, which the 2026-07-28 revision keeps only as a deprecated fallback.
 */
export async function registerClient(fetcher: OAuthFetch, server: ServerMetadata, options: RegistrationOptions): Promise<OAuthClientInfo> {
  if (options.clientId) return { client_id: options.clientId, client_secret: options.clientSecret, how: 'pre-registered' };
  if (options.metadataDocumentUrl && server.client_id_metadata_document_supported === true) {
    const url = secureUrl(options.metadataDocumentUrl, 'Client metadata document');
    if (url.protocol !== 'https:' || url.pathname === '/' || url.hash || url.href !== options.metadataDocumentUrl) {
      throw new OAuthError('invalid_client', 'A client metadata document URL needs HTTPS, a path and no fragment.');
    }
    return { client_id: url.href, how: 'metadata-document' };
  }
  if (server.registration_endpoint) {
    const saved = options.saved;
    if (saved?.how === 'dynamic' && saved.redirect_uris?.includes(options.redirectUri)) return saved;
    const response = await fetcher(server.registration_endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(clientMetadata(options.clientName, [options.redirectUri])),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && typeof data?.client_id === 'string' && data.client_id) {
      return {
        client_id: data.client_id,
        client_secret: typeof data.client_secret === 'string' ? data.client_secret : undefined,
        token_endpoint_auth_method: data.token_endpoint_auth_method,
        redirect_uris: strings(data.redirect_uris) ?? [options.redirectUri],
        how: 'dynamic',
      };
    }
    const reason = data?.error_description || `Client registration failed (HTTP ${response.status}).`;
    throw new OAuthError(data?.error || 'registration_failed', reason);
  }
  throw new OAuthError('no_client', 'This authorization server needs a client ID. Add one in the server settings.');
}

/* ───────────── PKCE, authorization request and callback ───────────── */
const systemRandom: RandomBytes = size => crypto.getRandomValues(new Uint8Array(size));
const base64url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A URL-safe random string; 32 bytes give a 43-character PKCE verifier. */
export const randomToken = (random: RandomBytes = systemRandom, size = 32) => base64url(random(size));

/** BASE64URL(SHA-256(verifier)), the S256 code challenge. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

export async function createPkce(random: RandomBytes = systemRandom) {
  const verifier = randomToken(random);
  return { verifier, challenge: await pkceChallenge(verifier), method: 'S256' as const };
}

export interface AuthorizationRequest { clientId: string; redirectUri: string; state: string; challenge: string; resource: string; scope?: string }

export function authorizationUrl(server: ServerMetadata, request: AuthorizationRequest): string {
  const url = secureUrl(server.authorization_endpoint, 'The authorization endpoint');
  const params: Record<string, string | undefined> = {
    response_type: 'code',
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    state: request.state,
    code_challenge: request.challenge,
    code_challenge_method: 'S256',
    resource: request.resource,
    scope: request.scope,
  };
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  return url.href;
}

/** `issRequired`: the server sets `authorization_response_iss_parameter_supported`, so `iss` must be present. */
export interface CallbackCheck { redirectUri: string; state: string; issuer: string; issRequired: boolean }

/** Validates the redirect (address, state, then the RFC 9207 `iss`, then errors) and returns the code. */
export function readCallback(callbackUrl: string, check: CallbackCheck): string {
  const url = new URL(callbackUrl);
  const expected = new URL(check.redirectUri);
  if (url.origin !== expected.origin || url.pathname !== expected.pathname) {
    throw new OAuthError('invalid_callback', 'The sign-in response arrived at an unexpected address.');
  }
  const query = url.searchParams;
  if (query.get('state') !== check.state) {
    throw new OAuthError('state_mismatch', 'The sign-in response does not match this request. Try again.');
  }
  const iss = query.get('iss');
  if (iss === null ? check.issRequired : iss !== check.issuer) {
    throw new OAuthError('issuer_mismatch', 'The sign-in response came from a different authorization server.');
  }
  const error = query.get('error');
  if (error) throw new OAuthError(error, query.get('error_description') || `Sign-in failed: ${error}.`);
  const code = query.get('code');
  if (!code) throw new OAuthError('invalid_callback', 'The sign-in response has no authorization code.');
  return code;
}

/* ───────────── token endpoint ───────────── */
async function tokenRequest(
  fetcher: OAuthFetch, server: ServerMetadata, client: OAuthClientInfo, form: Record<string, string>, now: () => number,
): Promise<OAuthTokens> {
  const body = new URLSearchParams(form);
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
  // RFC 7591 defaults a client that received a secret to client_secret_basic.
  const method = client.token_endpoint_auth_method ?? (client.client_secret ? 'client_secret_basic' : 'none');
  if (client.client_secret && method === 'client_secret_basic') {
    headers.authorization = `Basic ${btoa(`${encodeURIComponent(client.client_id)}:${encodeURIComponent(client.client_secret)}`)}`;
  } else {
    body.set('client_id', client.client_id);
    if (client.client_secret && method === 'client_secret_post') body.set('client_secret', client.client_secret);
  }
  const endpoint = secureUrl(server.token_endpoint, 'The token endpoint').href;
  const response = await fetcher(endpoint, { method: 'POST', redirect: 'error', headers, body: body.toString() });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object') {
    throw new OAuthError(data?.error || 'token_error', data?.error_description || `The token request failed (HTTP ${response.status}).`);
  }
  if (typeof data.access_token !== 'string' || !data.access_token) {
    throw new OAuthError('token_error', 'The token response has no access token.');
  }
  if (String(data.token_type).toLowerCase() !== 'bearer') throw new OAuthError('token_error', 'The token response is not a Bearer token.');
  const seconds = Number(data.expires_in);
  const issuedAt = now();
  const lasts = Number.isFinite(seconds) && seconds > 0;
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    expiresAt: lasts ? issuedAt + seconds * 1000 : undefined,
    issuedAt: lasts ? issuedAt : undefined,
    scope: typeof data.scope === 'string' ? data.scope : undefined,
  };
}

export interface CodeExchange { code: string; verifier: string; redirectUri: string; resource: string }

export function exchangeCode(fetcher: OAuthFetch, server: ServerMetadata, client: OAuthClientInfo, exchange: CodeExchange, now = Date.now) {
  const { code, verifier, redirectUri, resource } = exchange;
  const form = { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, resource };
  return tokenRequest(fetcher, server, client, form, now);
}

/** Refreshes with the same `resource`. A server that does not rotate keeps the earlier refresh token and scope. */
export async function refreshTokens(
  fetcher: OAuthFetch, server: ServerMetadata, client: OAuthClientInfo, tokens: OAuthTokens, resource: string, now = Date.now,
): Promise<OAuthTokens> {
  if (!tokens.refreshToken) throw new OAuthError('invalid_grant', 'There is no refresh token. Sign in again.');
  const form = { grant_type: 'refresh_token', refresh_token: tokens.refreshToken, resource };
  const next = await tokenRequest(fetcher, server, client, form, now);
  return { ...next, refreshToken: next.refreshToken ?? tokens.refreshToken, scope: next.scope ?? tokens.scope };
}

/** Space-separated union, keeping first-seen order. */
export function unionScopes(...scopes: (string | undefined)[]): string {
  return [...new Set(scopes.flatMap(scope => (scope ?? '').split(/\s+/)).filter(Boolean))].join(' ');
}

/* ───────────── connection: sign-in, refresh and challenges ───────────── */
export interface McpOAuthOptions extends Omit<RegistrationOptions, 'saved' | 'clientName'> {
  /** Stable server id; tokens are kept in the vault under `mcp:oauth:<serverId>`. */
  serverId: string;
  serverUrl: string;
  clientName?: string;
  fetch: OAuthFetch;
  store: TokenStore;
  /** Opens the system browser at the authorization URL. */
  openBrowser(url: string): unknown;
  /** Resolves with the full URL the loopback listener at `redirectUri` received. Armed before the browser opens. */
  awaitCallback(redirectUri: string): Promise<string>;
  now?: () => number;
  random?: RandomBytes;
  /** False once the server is removed: new tokens are then never stored. Absent for a server not yet added. */
  exists?: () => boolean | Promise<boolean>;
}

/** Vault record, bound to the resource and issuer it was issued for. `scope` is what was requested. */
interface Saved { resource: string; issuer: string; client: OAuthClientInfo; tokens: OAuthTokens; scope?: string }

/** 'retry' the request once; 'sign-in' needs a browser sign-in the caller did not allow; 'denied' is final. */
export type ChallengeOutcome = 'retry' | 'sign-in' | 'denied';
export interface ChallengeResponse { status: number; headers: { get(name: string): string | null } }
const SIGNED_OUT = new Set(['invalid_grant', 'invalid_client', 'unauthorized_client']);

export class McpOAuth {
  private options: McpOAuthOptions;
  private server?: ServerMetadata;
  private refreshing?: Promise<OAuthTokens | null>;
  /** Access token from a refresh that a 401 triggered; another 401 for it goes to sign-in instead. */
  private refreshed?: string;
  private stepUps = 0;

  constructor(options: McpOAuthOptions) {
    this.options = options;
  }

  private now = () => (this.options.now ?? Date.now)();
  private key = () => `mcp:oauth:${this.options.serverId}`;

  /** A record saved for another server URL is ignored, so an edited URL cannot receive these tokens. */
  private async load(): Promise<Saved | null> {
    const raw = await this.options.store.get(this.key());
    try {
      const saved = raw ? (JSON.parse(raw) as Saved) : null;
      return saved?.tokens?.accessToken && resourceMatches(this.options.serverUrl, saved.resource) ? saved : null;
    } catch {
      return null;
    }
  }

  private async save(saved: Saved | null) {
    if (saved && this.options.exists && !(await this.options.exists())) {
      throw new OAuthError('removed', 'This server was removed, so its sign-in was not kept.');
    }
    const text = saved ? JSON.stringify(saved) : '';
    if (text.length > VAULT_LIMIT) throw new OAuthError('token_error', 'The tokens are too large to store.');
    await this.options.store.set(this.key(), text);
  }

  private async metadata(issuer: string) {
    if (this.server?.issuer !== issuer) this.server = await discoverServer(this.options.fetch, issuer);
    return this.server;
  }

  /** A token that lives two minutes or less is refreshed at half its lifetime, not on every request. */
  private expiring = (tokens: OAuthTokens) => {
    if (tokens.expiresAt === undefined) return false;
    const lifetime = tokens.issuedAt === undefined ? Infinity : tokens.expiresAt - tokens.issuedAt;
    return tokens.expiresAt - Math.min(REFRESH_SKEW, lifetime / 2) <= this.now();
  };

  /** Runs `job` holding the vault key against other windows, where the vault offers that. */
  private async locked<T>(job: () => Promise<T>): Promise<T> {
    const { store } = this.options;
    const release = await (store.lock ? store.lock(this.key()) : localLock(store, this.key()));
    try {
      return await job();
    } finally {
      await Promise.resolve(release()).catch(() => {});
    }
  }

  /**
   * One refresh at a time per server: in this window through `refreshing`, across windows through the vault lock.
   * The record is read again first, so tokens another source already refreshed are used instead of spending a
   * rotated refresh token twice. New tokens are saved only over the record they came from, and a refused refresh
   * token signs out only while it is still the stored one.
   */
  private refresh(saved: Saved): Promise<OAuthTokens | null> {
    this.refreshing ??= this.locked(async () => {
      const current = await this.load();
      if (!current) return null;
      const moved = current.tokens.accessToken !== saved.tokens.accessToken;
      if (moved && !this.expiring(current.tokens)) return current.tokens;
      if (!current.tokens.refreshToken) return null;
      const same = (latest: Saved | null) =>
        latest?.tokens.accessToken === current.tokens.accessToken && latest.tokens.refreshToken === current.tokens.refreshToken;
      try {
        const server = await this.metadata(current.issuer);
        const tokens = await refreshTokens(this.options.fetch, server, current.client, current.tokens, current.resource, this.now);
        const latest = await this.load();
        // Signed out or signed in again while the request was out: that record wins.
        if (!same(latest)) return latest?.tokens ?? null;
        await this.save({ ...latest!, tokens });
        return tokens;
      } catch (error) {
        if (!(error instanceof OAuthError && SIGNED_OUT.has(error.code))) throw error;
        const latest = await this.load();
        if (latest && latest.tokens.refreshToken !== current.tokens.refreshToken) return latest.tokens;
        if (latest) await this.save(null);
        return null;
      }
    }).finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  async signedIn() {
    return Boolean(await this.load());
  }

  async signOut() {
    this.refreshed = undefined;
    this.stepUps = 0;
    await this.save(null);
  }

  /** `Bearer <token>` for the next request, refreshed when it expires within a minute. Null when signed out. */
  async header(): Promise<string | null> {
    const saved = await this.load();
    if (!saved) return null;
    if (!this.expiring(saved.tokens)) return `Bearer ${saved.tokens.accessToken}`;
    const tokens = saved.tokens.refreshToken ? await this.refresh(saved) : null;
    return tokens ? `Bearer ${tokens.accessToken}` : null;
  }

  /** The browser flow: discovery, registration, PKCE, the callback checks and the code exchange. */
  async signIn(challenge?: string | null, scope?: string): Promise<OAuthTokens> {
    const { fetch: fetcher, redirectUri } = this.options;
    const bearer = bearerChallenge(challenge);
    const resource = await discoverResource(fetcher, this.options.serverUrl, bearer.resourceMetadata);
    const server = await this.metadata(resource.authorization_servers[0]);
    const previous = await this.load();
    // A client secret the user registered goes only to the authorization server it was first used with.
    if (this.options.clientSecret && previous?.client.how === 'pre-registered' && previous.issuer !== server.issuer) {
      throw new OAuthError('issuer_mismatch', 'This server now signs in somewhere else, so your client secret was not sent. Check its address.');
    }
    const client = await registerClient(fetcher, server, {
      clientName: this.options.clientName ?? 'OpenDevv',
      redirectUri,
      metadataDocumentUrl: this.options.metadataDocumentUrl,
      clientId: this.options.clientId,
      clientSecret: this.options.clientSecret,
      saved: previous?.issuer === server.issuer ? previous.client : undefined,
    });
    // The challenge's scope first, then everything the resource lists, in the MCP spec's order.
    // offline_access only joins a requested scope, so it never replaces the server's default scopes.
    const requested = scope ?? bearer.scope ?? resource.scopes_supported?.join(' ');
    const wanted = requested && server.scopes_supported?.includes('offline_access') ? unionScopes(requested, 'offline_access') : requested;
    const pkce = await createPkce(this.options.random);
    const state = randomToken(this.options.random);
    const callback = this.options.awaitCallback(redirectUri);
    callback.catch(() => {}); // Awaited below; this keeps a failed browser launch from leaving it unhandled.
    const request = { clientId: client.client_id, redirectUri, state, challenge: pkce.challenge, resource: resource.resource, scope: wanted };
    await this.options.openBrowser(authorizationUrl(server, request));
    // RFC 9207 mix-up defence: a sign-in page away from the issuer's origin must name its issuer in the reply.
    const offOrigin = new URL(server.authorization_endpoint).origin !== new URL(server.issuer).origin;
    const issRequired = server.authorization_response_iss_parameter_supported === true || offOrigin;
    const code = readCallback(await callback, { redirectUri, state, issuer: server.issuer, issRequired });
    const exchange = { code, verifier: pkce.verifier, redirectUri, resource: resource.resource };
    const tokens = await exchangeCode(fetcher, server, client, exchange, this.now);
    await this.locked(() => this.save({ resource: resource.resource, issuer: server.issuer, client, tokens, scope: wanted }));
    return tokens;
  }

  /**
   * What to do after a 401 or 403. A 401 refreshes once, then needs sign-in. A 403 insufficient_scope asks for the
   * union of the granted and required scopes, at most twice per connection. Without `interactive`, a needed browser
   * sign-in is returned as 'sign-in' rather than opening a window during a run. Callers retry a request once.
   * `sent` is the access token the refused request carried: when the stored one has changed since (another request,
   * window or sign-in replaced it), the request is retried with it and nothing is refreshed.
   */
  async handle(response: ChallengeResponse, interactive = false, sent?: string): Promise<ChallengeOutcome> {
    const header = response.headers.get('www-authenticate');
    const saved = await this.load();
    if (saved && sent && saved.tokens.accessToken !== sent && (response.status === 401 || response.status === 403)) return 'retry';
    if (response.status === 401) {
      if (saved?.tokens.refreshToken && saved.tokens.accessToken !== this.refreshed) {
        const tokens = await this.refresh(saved);
        this.refreshed = tokens?.accessToken;
        if (tokens) return 'retry';
      }
      if (!interactive) return 'sign-in';
      await this.signIn(header);
      return 'retry';
    }
    const bearer = bearerChallenge(header);
    if (response.status !== 403 || bearer.error !== 'insufficient_scope' || !bearer.scope) return 'denied';
    const granted = saved ? saved.tokens.scope ?? saved.scope : undefined;
    const wanted = unionScopes(granted, bearer.scope);
    if (wanted === unionScopes(granted) || this.stepUps >= MAX_STEP_UPS) return 'denied';
    if (!interactive) return 'sign-in';
    this.stepUps++;
    await this.signIn(header, wanted);
    return 'retry';
  }
}
