/**
 * OpenDevv-v0/store/mcpAuth.ts
 *
 * OAuth for remote MCP servers in the desktop app and the paired companion. The host runs the approved one-shot
 * callback on 127.0.0.1 and opens the system browser (runtime/host/oauth.mjs); harness/src/mcp/oauth.ts does the
 * discovery, client registration (pre-registered client, metadata document, then dynamic registration), PKCE with
 * `resource`, the `iss` check, the code exchange, refresh and step-up. Tokens live in the host vault under
 * `mcp:oauth:<server id>`, bound to the server URL; nothing here touches localStorage.
 */
import type { McpClient } from '../../../harness/src/mcp';
import { McpOAuth, type OAuthFetch } from '../../../harness/src/mcp/oauth';
import { catalogById } from '../../../harness/src/mcp/catalog';
import { xfetch } from '../../../workspaces/src/net';

/** The host's sign-in methods (bridge.ts `oauth`) and its vault, or null where there is no such host. */
export function oauthHost(native: any): any {
  return native?.oauth?.listen && native?.opendevv?.secret ? native : null;
}

/** The paired companion keeps its vault in memory only, so a sign-in there does not outlast the session. */
export const SESSION_ONLY =
  'The paired companion keeps this sign-in only for this session: it ends when the companion stops, is paired again or sits idle for 30 minutes.';

/** True where sign-ins last only for the session: the paired companion, as opposed to the desktop app's vault. */
export function sessionOnlySignIn(native: any): boolean {
  return !!oauthHost(native) && native.isElectron === false;
}

/** Discovery, registration and token requests go through the host's network path, which has no CORS limit. */
const fetcher: OAuthFetch = (url, init = {}) => xfetch(url, init as Record<string, any>) as Promise<Response>;

/** A header name: an RFC 9110 token. */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
/** Names a credential line may not set: the browser or the host owns them. The same list as the host gateway's. */
export const RESERVED_HEADER = /^(?:host|cookie2?|connection|content-length|transfer-encoding|upgrade|origin|referer|forwarded|te|trailer|via|expect|sec-.*|proxy-.*|x-forwarded-.*)$/i;

/**
 * The request headers in a server's credential text, one per line. "Name: value" sets a header when Name is a valid
 * header name. Any other line (a raw token, "Bearer …", or a colon after something that is not a header name) is the
 * Authorization value. Throws on a reserved name, or a CR or NUL inside a line.
 */
export function credentialHeaders(text?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const raw of String(text || '').split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (!line.trim()) continue;
    if (/[\r\0]/.test(line)) throw new Error('An auth header cannot contain a line break or a NUL character.');
    const i = line.indexOf(':');
    const name = i > 0 ? line.slice(0, i).trim() : '';
    if (!name || !HEADER_NAME.test(name) || /^\s*bearer\b/i.test(line)) {
      headers.Authorization = line.trim();
      continue;
    }
    if (RESERVED_HEADER.test(name)) throw new Error(`An auth header cannot set ${name}.`);
    headers[name] = line.slice(i + 1).trim();
  }
  return headers;
}

/** True when the record's credential lines already carry an Authorization value (a token instead of sign-in). */
export function hasToken(header?: string): boolean {
  try {
    return Object.keys(credentialHeaders(header)).some((name) => name.toLowerCase() === 'authorization');
  } catch {
    return false;
  }
}

/** An added server that signs in with OAuth: a catalog OAuth server connected without a token. */
export function usesOAuth(record: { transport?: string; catalogId?: string; header?: string }): boolean {
  return record.transport !== 'stdio' && catalogById(record.catalogId || '')?.auth === 'oauth' && !hasToken(record.header);
}

/** Vault names of the OAuth client a user registered with the publisher, for servers without registration. */
export function clientNames(catalogId?: string): { id?: string; secret?: string } {
  const secrets = catalogById(catalogId || '')?.secrets || [];
  return { id: secrets.find((s) => s.oauth === 'client-id')?.name, secret: secrets.find((s) => s.oauth === 'client-secret')?.name };
}

export interface OAuthClient {
  clientId?: string;
  clientSecret?: string;
}

/** A 401 or 403 reply kept for the sign-in it asks for. The challenge names scopes and metadata, never a token. */
export interface OAuthReply {
  status: number;
  challenge: string | null;
}
const response = (reply: OAuthReply) => ({
  status: reply.status,
  headers: { get: (name: string) => (/^www-authenticate$/i.test(name) ? reply.challenge : null) },
});

/** Token sources by host, then by server id and address. */
const sources = new WeakMap<object, Map<string, McpOAuth>>();

/**
 * The token source for one server. Without a listener it can refresh but never opens a browser, and every
 * connection of the server in this window shares one, so they share one refresh. Refreshes in other windows wait
 * for the host's vault lease on the same key.
 */
export function mcpOAuth(
  native: any, serverId: string, serverUrl: string,
  options: OAuthClient & { redirectUri?: string; listener?: string; exists?: () => boolean } = {},
) {
  const shared = !options.listener;
  const name = `${serverId}\n${serverUrl}`;
  const known = shared ? sources.get(native)?.get(name) : undefined;
  if (known) return known;
  const vault = native.opendevv.secret;
  const lock = vault.lock && vault.unlock
    ? async (key: string) => {
      const lease = await vault.lock(key);
      return () => vault.unlock(key, lease);
    }
    : undefined;
  const auth = new McpOAuth({
    serverId,
    serverUrl,
    clientName: 'OpenDevv',
    fetch: fetcher,
    store: { get: (key) => vault.get(key), set: (key, value) => vault.set(key, value), lock },
    redirectUri: options.redirectUri || 'http://127.0.0.1/callback',
    clientId: options.clientId || undefined,
    clientSecret: options.clientSecret || undefined,
    openBrowser: (url) => native.oauth.open(options.listener, url),
    awaitCallback: () => native.oauth.wait(options.listener),
    exists: options.exists,
  });
  if (shared) {
    if (!sources.has(native)) sources.set(native, new Map());
    sources.get(native)!.set(name, auth);
  }
  return auth;
}

/** Removes a server's tokens and this window's token sources for it, whatever its auth was when it was added. */
export function forgetOAuth(native: any, serverId: string): Promise<unknown> {
  const known = native ? sources.get(native) : undefined;
  for (const name of [...(known?.keys() ?? [])]) if (name.startsWith(`${serverId}\n`)) known!.delete(name);
  return Promise.resolve(native?.opendevv?.secret?.set(`mcp:oauth:${serverId}`, '')).catch(() => {});
}

/**
 * The browser sign-in: the host asks the operator and opens a callback listener, then the flow runs against it. A
 * kept 403 reply steps up to the union of the granted and required scopes; anything else signs in from the start.
 * The listener is closed on every outcome.
 */
export async function signInOAuth(
  native: any, server: { id: string; url: string; name: string }, client: OAuthClient = {}, reply?: OAuthReply | null,
  exists?: () => boolean,
) {
  const { id, redirectUri } = await native.oauth.listen(server.name, server.url);
  try {
    const auth = mcpOAuth(native, server.id, server.url, { ...client, redirectUri, listener: id, exists });
    if (reply?.status === 403) {
      if ((await auth.handle(response(reply), true)) === 'denied') throw new Error('The server refused more access for this sign-in.');
    } else {
      await auth.signIn(reply?.challenge);
    }
  } finally {
    void Promise.resolve(native.oauth.close(id)).catch(() => {});
  }
}

/**
 * Runs one request with the server's OAuth token. A 401 refreshes once and a 403 insufficient_scope asks for more
 * scope; either retries once. A needed browser sign-in is never opened from here: the error carries the reply as
 * `oauth`, for the drawer's Sign in button.
 */
export async function withOAuth<T>(auth: McpOAuth, request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error: any) {
    if (error?.status !== 401 && error?.status !== 403) throw error;
    const reply: OAuthReply = { status: error.status, challenge: typeof error.challenge === 'string' ? error.challenge : null };
    const sent = /^Bearer\s+(\S+)$/i.exec(String(error.sentAuthorization ?? ''))?.[1];
    const outcome = await auth.handle(response(reply), false, sent);
    if (outcome === 'retry') return request();
    throw Object.assign(
      new Error(outcome === 'sign-in' ? 'Sign in to use this server.' : 'The server refused this sign-in.'),
      { oauth: outcome === 'sign-in' ? reply : undefined },
    );
  }
}

/** Tool calls on a connected client get the same refresh and step-up; `onSignIn` keeps a reply that needs the browser. */
export function guardToolCalls(client: McpClient, auth: McpOAuth, onSignIn: (reply: OAuthReply) => void): McpClient {
  const callTool = client.callTool.bind(client);
  client.callTool = (name, args, options) =>
    withOAuth(auth, () => callTool(name, args, options)).catch((error: any) => {
      if (error?.oauth) onSignIn(error.oauth);
      throw error;
    });
  return client;
}
