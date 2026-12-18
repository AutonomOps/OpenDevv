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

/** Discovery, registration and token requests go through the host's network path, which has no CORS limit. */
const fetcher: OAuthFetch = (url, init = {}) => xfetch(url, init as Record<string, any>) as Promise<Response>;

/** A header name: an RFC 9110 token. */
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
/** Names a credential line may not set: the browser or the host owns them. */
const RESERVED = new Set(['host', 'cookie', 'origin', 'content-length', 'transfer-encoding', 'connection']);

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
    if (RESERVED.has(name.toLowerCase())) throw new Error(`An auth header cannot set ${name}.`);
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

/** The token source for one server. Without a listener it can refresh but never opens a browser. */
export function mcpOAuth(native: any, serverId: string, serverUrl: string, options: OAuthClient & { redirectUri?: string; listener?: string } = {}) {
  const vault = native.opendevv.secret;
  return new McpOAuth({
    serverId,
    serverUrl,
    clientName: 'OpenDevv',
    fetch: fetcher,
    store: { get: (key) => vault.get(key), set: (key, value) => vault.set(key, value) },
    redirectUri: options.redirectUri || 'http://127.0.0.1/callback',
    clientId: options.clientId || undefined,
    clientSecret: options.clientSecret || undefined,
    openBrowser: (url) => native.oauth.open(options.listener, url),
    awaitCallback: () => native.oauth.wait(options.listener),
  });
}

/**
 * The browser sign-in: the host asks the operator and opens a callback listener, then the flow runs against it. A
 * kept 403 reply steps up to the union of the granted and required scopes; anything else signs in from the start.
 * The listener is closed on every outcome.
 */
export async function signInOAuth(native: any, server: { id: string; url: string; name: string }, client: OAuthClient = {}, reply?: OAuthReply | null) {
  const { id, redirectUri } = await native.oauth.listen(server.name);
  try {
    const auth = mcpOAuth(native, server.id, server.url, { ...client, redirectUri, listener: id });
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
    const outcome = await auth.handle(response(reply));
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
