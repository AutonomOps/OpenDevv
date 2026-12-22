/**
 * opendevv/app/views/mcpCatalogModel.ts
 *
 * The MCP page's view model without the store: catalog search and category chips, card badges and the host
 * requirement, the connect drawer's draft (placeholders, named secrets, the read-only switch and the workspace
 * switches) turned into the input `addMcpServer` takes, the tool list with read-only badges and per-tool trust, and
 * the counts behind the status chip. Plain functions over plain data, so the unit tests run them without a browser.
 *
 * Secret values only pass through here on their way to the store, which keeps HTTP credentials with the existing
 * credential path (host vault, or this tab's session storage in a browser) and local-server secrets in the host vault.
 */
import {
  MCP_CATALOG,
  catalogCategories,
  catalogPlaceholders,
  resolveCatalogEntry,
  type McpAuth,
  type McpCatalogEntry,
  type McpCategory,
  type McpSecret,
  type McpTransport,
  type McpTrust,
} from '../../../../harness/src/mcp/catalog';
import { isReadOnlyMcpTool } from '../../../../harness/src/mcp/client';
import { isEnabledIn, toolTrust, type McpServerRecord, type ToolTrust } from '../../../../harness/src/mcp/records';

/** Category colours, the same rims the glossy tiles carry (assets/3d/opendevv-gl-mcp.js). */
export const CATEGORY_COLOR: Record<McpCategory, string> = {
  reference: '#6366F1',
  'source-control': '#F2711C',
  databases: '#2563EB',
  cloud: '#0EA5E9',
  deploy: '#334155',
  containers: '#7C3AED',
  ci: '#C026D3',
  observability: '#DB2777',
  security: '#1E3A8A',
  work: '#0D9488',
  browsers: '#0891B2',
  search: '#9333EA',
  apis: '#4F46E5',
  health: '#15803D',
};

export const TRANSPORT_LABEL: Record<McpTransport, string> = { http: 'Remote (HTTP)', stdio: 'Local (stdio)' };
export const AUTH_LABEL: Record<McpAuth, string> = { none: 'No sign-in', header: 'Access token', oauth: 'OAuth sign-in' };
export const TRUST_LABEL: Record<McpTrust, string> = { builtin: 'Built in', reference: 'Reference', vendor: 'Publisher', community: 'Community' };
/** The badge on stdio and OAuth servers when the page runs without the desktop app or the paired companion. */
export const HOST_NEEDED = 'Needs the desktop app or companion';

/** Who maintains the server, for the trust badge's tooltip. */
export function trustNote(entry: Pick<McpCatalogEntry, 'trust' | 'publisher'>): string {
  if (entry.trust === 'builtin') return 'Ships with OpenDevv';
  if (entry.trust === 'reference') return 'Reference server from the Model Context Protocol project';
  if (entry.trust === 'vendor') return `Maintained by ${entry.publisher}`;
  return 'Maintained by the community';
}

/** Stdio servers need a process host and OAuth needs a loopback callback: neither exists in a plain browser tab. */
export function needsNativeHost(entry: Pick<McpCatalogEntry, 'transport' | 'auth'>, native: boolean): boolean {
  return !native && (entry.transport === 'stdio' || entry.auth === 'oauth');
}

/** "Repositories, issues, pull requests and actions" from the entry's tags. */
export function useLine(entry: Pick<McpCatalogEntry, 'tags'>): string {
  const tags = (entry.tags || []).filter(Boolean);
  if (!tags.length) return '';
  const text = tags.length > 1 ? `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}` : tags[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const LABELS = new Map(catalogCategories().map((c) => [c.id, c.label]));
export const categoryLabel = (id: McpCategory) => LABELS.get(id) || id;

const haystack = (entry: McpCatalogEntry) =>
  [entry.name, entry.id, entry.publisher, categoryLabel(entry.category), TRANSPORT_LABEL[entry.transport], AUTH_LABEL[entry.auth], ...entry.tags]
    .join(' ')
    .toLowerCase();

/**
 * Entries matching every word of the query, within one category ('all' for every category). Name matches come first;
 * otherwise the catalog order (grouped by category) is kept.
 */
export function filterCatalog(query: string, category: string, entries: readonly McpCatalogEntry[] = MCP_CATALOG): McpCatalogEntry[] {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hits = entries.filter((entry) => (category === 'all' || entry.category === category) && words.every((w) => haystack(entry).includes(w)));
  if (!words.length) return hits;
  const rank = (entry: McpCatalogEntry) => (words.some((w) => entry.name.toLowerCase().includes(w)) ? 0 : 1);
  return hits.map((entry, i) => ({ entry, i })).sort((a, b) => rank(a.entry) - rank(b.entry) || a.i - b.i).map((x) => x.entry);
}

/** Chips for 'all' and each category, counting the entries the current query matches. */
export function categoryChips(query: string, entries: readonly McpCatalogEntry[] = MCP_CATALOG) {
  const hits = filterCatalog(query, 'all', entries);
  return [
    { id: 'all', label: 'All', count: hits.length, color: '' },
    ...catalogCategories().map((c) => ({ id: c.id as string, label: c.label, count: hits.filter((e) => e.category === c.id).length, color: CATEGORY_COLOR[c.id] })),
  ];
}

/* ───────────── connect drawer ───────────── */

/** What the drawer holds while the user fills it in. Kept in memory only, never persisted. */
export interface McpDraft {
  id: string;
  params: Record<string, string>;
  secrets: Record<string, string>;
  readOnly: boolean;
  /** On in the open workspace. */
  here: boolean;
  /** On by default in every other workspace. */
  everywhere: boolean;
  error?: string;
  /** Set while Connect waits for the store. */
  busy?: boolean;
}

/** A fresh draft: read-only on where the server supports it, on in this workspace only. */
export function newDraft(entry: McpCatalogEntry): McpDraft {
  return { id: entry.id, params: {}, secrets: {}, readOnly: !!entry.readOnly, here: true, everywhere: false };
}

/** Secrets the drawer asks for. OAuth client registrations only matter for a browser sign-in. */
export function draftSecrets(entry: McpCatalogEntry, signIn: boolean): McpSecret[] {
  return entry.secrets.filter((s) => (s.oauth ? signIn : true));
}

/** The placeholder fields, in template order, with their labels and defaults. */
export function draftParams(entry: McpCatalogEntry) {
  const params = new Map((entry.params || []).map((p) => [p.name, p]));
  return catalogPlaceholders(entry).map((name) => {
    const p = params.get(name);
    return { name, label: p?.label || name, kind: p?.kind || 'text', placeholder: p?.default || (p?.kind === 'origin' ? 'https://' : p?.kind === 'path' ? '/path/to/folder' : '') };
  });
}

/** Input for the store's addMcpServer. */
export interface ConnectInput {
  name: string;
  url?: string;
  header?: string;
  stdio?: { command: string; args: string[]; env: Record<string, string>; secrets: string[] };
  secretValues?: Record<string, string>;
  catalogId: string;
  trustHints: boolean;
  /** "On in other workspaces": the default for workspaces without their own setting. */
  enabled: boolean;
  /** "On in <workspace>": the open workspace's own setting, so the store connects only where the server is on. */
  enabledIn?: Record<string, boolean>;
}

export type ConnectPlan =
  | { ok: true; input: ConnectInput; client: { clientId?: string; clientSecret?: string } }
  | { ok: false; error: string };

/**
 * Checks the draft and builds the server input. HTTP servers carry their token and any read-only header as header
 * lines ("Name: value", one per line); stdio servers name their secrets, whose values go to the host vault.
 * An OAuth server connects with an access token that replaces signing in, or, with `signIn`, through a browser
 * sign-in (desktop app or companion) with the client the user registered, when the server needs one.
 */
export function connectPlan(entry: McpCatalogEntry, draft: McpDraft, host: { native: boolean; workspaceId?: string | null; signIn?: boolean }): ConnectPlan {
  const value = (s: McpSecret) => String(draft.secrets[s.name] || '').trim();
  let resolved;
  try {
    resolved = resolveCatalogEntry(entry, draft.params, draft.readOnly && !!entry.readOnly);
  } catch (error: any) {
    return { ok: false, error: String(error?.message || error) };
  }
  const missing = entry.secrets.find((s) => !s.optional && !s.oauth && !value(s));
  if (missing) return { ok: false, error: `Enter ${missing.label} (${missing.name}).` };
  const scope = {
    catalogId: entry.id,
    trustHints: true,
    enabled: draft.everywhere || !host.workspaceId,
    ...(host.workspaceId ? { enabledIn: { [host.workspaceId]: draft.here } } : {}),
  };
  const client = {
    clientId: entry.secrets.filter((s) => s.oauth === 'client-id').map(value).find(Boolean),
    clientSecret: entry.secrets.filter((s) => s.oauth === 'client-secret').map(value).find(Boolean),
  };
  if (resolved.transport === 'http') {
    const signIn = !!host.signIn && host.native && entry.auth === 'oauth';
    const unregistered = signIn && entry.secrets.find((s) => s.oauth && !s.optional && !value(s));
    if (unregistered) return { ok: false, error: `Enter ${unregistered.label} (${unregistered.name}).` };
    const tokens = signIn ? [] : entry.secrets.filter((s) => s.header && !s.oauth && value(s));
    if (entry.auth === 'oauth' && !tokens.length && !signIn) {
      return { ok: false, error: host.native ? 'Sign in, or enter an access token.' : `Signing in ${HOST_NEEDED.toLowerCase()}. Enter an access token instead.` };
    }
    const lines = tokens.map((s) => `${s.header}: ${s.prefix || ''}${value(s)}`);
    for (const [name, v] of Object.entries(resolved.headers)) lines.push(`${name}: ${v}`);
    return { ok: true, client, input: { name: entry.name, url: resolved.url, header: lines.join('\n'), ...scope } };
  }
  if (!host.native) return { ok: false, error: `${entry.name} runs on this computer. It ${HOST_NEEDED.toLowerCase()}.` };
  const secretValues: Record<string, string> = {};
  for (const s of entry.secrets) if (!s.oauth && value(s)) secretValues[s.name] = value(s);
  const stdio = { command: resolved.command, args: resolved.args, env: resolved.env, secrets: Object.keys(secretValues) };
  return { ok: true, client, input: { name: entry.name, stdio, secretValues, ...scope } };
}

/* ───────────── added servers ───────────── */

export type ServerState = 'connected' | 'connecting' | 'failed' | 'off' | 'idle';
const STATE_LABEL: Record<ServerState, string> = {
  connected: 'Connected',
  connecting: 'Connecting',
  failed: 'Failed',
  off: 'Off in this workspace',
  idle: 'Not connected',
};
const STATE_COLOR: Record<ServerState, string> = {
  connected: 'var(--e-green)',
  connecting: 'var(--e-amber)',
  failed: 'var(--e-red)',
  off: 'var(--e-text-4)',
  idle: 'var(--e-text-4)',
};

/** A server's state in the open workspace: off when switched off here, otherwise its connection's state. */
export function serverState(record: Partial<McpServerRecord>, live: any, workspaceId?: string | null) {
  const state: ServerState = !isEnabledIn(record, workspaceId)
    ? 'off'
    : (['connected', 'connecting', 'failed'] as const).find((s) => s === live?.status) || 'idle';
  return { state, label: STATE_LABEL[state], color: STATE_COLOR[state], tools: state === 'connected' ? (live?.tools || []).length : 0 };
}

/** One row of the drawer's tool list. Read-only tools never ask; the rest ask unless trusted in this workspace. */
export interface ToolRow {
  name: string;
  title: string;
  desc: string;
  readOnly: boolean;
  trust: ToolTrust;
}

export function toolList(record: Partial<McpServerRecord>, tools: any[], workspaceId?: string | null): ToolRow[] {
  return (tools || []).map((tool) => ({
    name: String(tool?.name || ''),
    title: String(tool?.title || tool?.annotations?.title || ''),
    desc: String(tool?.description || '').trim(),
    readOnly: record.trustHints !== false && isReadOnlyMcpTool(tool || {}),
    trust: toolTrust(record, workspaceId, String(tool?.name || '')),
  }));
}

/** Connected servers that are on in this workspace, and their tools: the numbers on the status chip. */
export function liveSummary(records: Partial<McpServerRecord>[], live: Record<string, any>, workspaceId?: string | null) {
  let servers = 0;
  let tools = 0;
  for (const record of records || []) {
    const l = record.id ? live?.[record.id] : null;
    if (l?.status !== 'connected' || !isEnabledIn(record, workspaceId)) continue;
    servers++;
    tools += (l.tools || []).length;
  }
  return { servers, tools };
}

/** The status chip: "2 MCP · 14 tools", or "no MCP". */
export function liveChip({ servers, tools }: { servers: number; tools: number }): string {
  return servers ? `${servers} MCP · ${tools} ${tools === 1 ? 'tool' : 'tools'}` : 'no MCP';
}
