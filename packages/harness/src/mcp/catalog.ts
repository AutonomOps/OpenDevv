/**
 * opendevv/harness/mcp/catalog.ts
 *
 * The bundled MCP server catalog behind the MCP page. Each entry pins its publisher's recommended transport (a
 * hosted Streamable HTTP URL where one is offered, otherwise the documented stdio command), names the secrets it
 * needs without holding any values, and records the primary source it was checked against and when. `{name}`
 * placeholders in a URL, argument or environment template are filled from the connect drawer by
 * `resolveCatalogEntry`; secrets are injected later by name from the vault.
 *
 * The data lives in catalog-dev.ts and catalog-ops.ts. Those files import only types from here, so there is no
 * runtime import cycle.
 *
 * Product names, logos and other marks belong to their owners. A listing does not mean the publisher endorses
 * OpenDevv.
 */
import { DEV_SERVERS } from './catalog-dev';
import { OPS_SERVERS } from './catalog-ops';

export type McpCategory =
  | 'reference' | 'source-control' | 'databases' | 'cloud' | 'deploy' | 'containers' | 'ci'
  | 'observability' | 'security' | 'work' | 'browsers' | 'search' | 'apis' | 'health';

export type McpTransport = 'http' | 'stdio';

/**
 * none: nothing to sign in with. header: a key or token the user pastes; HTTP servers receive it in a request
 * header and stdio servers as an environment variable. oauth: browser sign-in through mcp/oauth.ts; any header
 * secrets listed on an oauth entry are an alternative to signing in.
 */
export type McpAuth = 'none' | 'header' | 'oauth';

/** builtin ships with OpenDevv, reference is the MCP project's own, vendor is the product's publisher. */
export type McpTrust = 'builtin' | 'reference' | 'vendor' | 'community';

/**
 * Where a server can run. stdio needs a process host. The vendor HTTP servers here do not document CORS for app
 * origins, so they also go through the desktop app or the companion.
 */
export type McpHost = 'desktop' | 'companion' | 'browser';

export interface McpSecret {
  /** Vault key and, for stdio servers, the environment variable name. */
  name: string;
  label: string;
  /** Page where the user creates or copies the value. */
  where: string;
  /** HTTP servers: the request header that carries the value, after `prefix` (such as "Bearer "). */
  header?: string;
  prefix?: string;
  /**
   * HTTP servers without dynamic registration: the OAuth client the user registered with the publisher. It is
   * passed to mcp/oauth.ts as the pre-registered `clientId` or `clientSecret`, never sent as a header.
   */
  oauth?: 'client-id' | 'client-secret';
  /** The server starts without it, or it replaces signing in. */
  optional?: boolean;
}

/** A value for a `{name}` placeholder. `origin` takes a URL such as https://gitlab.example.com. */
export interface McpParam {
  name: string;
  label: string;
  kind?: 'text' | 'origin' | 'path';
  /** Used when the field is left empty. */
  default?: string;
}

/**
 * How a server is switched to read-only. The connect drawer offers it and turns it on by default. `arg` inserts its
 * flags at index `at` (default: the end), so they can precede positional arguments.
 */
export type McpReadOnly =
  | { kind: 'url'; url: string }
  | { kind: 'query'; name: string; value: string }
  | { kind: 'header'; name: string; value: string }
  | { kind: 'arg'; args: string[]; at?: number }
  | { kind: 'env'; name: string; value: string };

interface McpEntryBase {
  id: string;
  name: string;
  category: McpCategory;
  publisher: string;
  homepage: string;
  auth: McpAuth;
  secrets: McpSecret[];
  params?: McpParam[];
  readOnly?: McpReadOnly;
  trust: McpTrust;
  hosts: readonly McpHost[];
  tags: string[];
  /** The primary source the entry was checked against: the publisher's docs or repository. */
  source: string;
  verifiedAt: string;
  /** One plain line for the connect drawer, such as a plan or install requirement. */
  note?: string;
}

export interface McpHttpEntry extends McpEntryBase {
  transport: 'http';
  url: string;
}

export interface McpStdioEntry extends McpEntryBase {
  transport: 'stdio';
  command: string;
  args: string[];
  /** Non-secret environment values; secrets are added by name from the vault. */
  env?: Record<string, string>;
}

export type McpCatalogEntry = McpHttpEntry | McpStdioEntry;

/** Chip labels, in display order. */
const CATEGORY_LABELS: Record<McpCategory, string> = {
  reference: 'Built-in and reference',
  'source-control': 'Source control',
  databases: 'Databases',
  cloud: 'Cloud',
  deploy: 'Deploy',
  containers: 'Containers and IaC',
  ci: 'CI/CD',
  observability: 'Observability',
  security: 'Security',
  work: 'Work and docs',
  browsers: 'Browsers',
  search: 'Docs and search',
  apis: 'APIs',
  health: 'Health',
};
const ORDER = Object.keys(CATEGORY_LABELS) as McpCategory[];

/** Shown under the catalog. */
export const CATALOG_NOTICE = 'Product names and logos belong to their owners. A listing does not mean the publisher endorses OpenDevv.';

/** Every entry, grouped by category in display order. */
export const MCP_CATALOG: readonly McpCatalogEntry[] = [...DEV_SERVERS, ...OPS_SERVERS].sort(
  (a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category),
);

const BY_ID = new Map(MCP_CATALOG.map(entry => [entry.id, entry]));

export function catalogById(id: string): McpCatalogEntry | undefined {
  return BY_ID.get(id);
}

export function catalogCategories(): { id: McpCategory; label: string; count: number }[] {
  return ORDER.map(id => ({ id, label: CATEGORY_LABELS[id], count: MCP_CATALOG.filter(entry => entry.category === id).length }));
}

/* ───────────── templates ───────────── */
const PLACEHOLDER = /\{([A-Za-z]\w*)\}/g;

/** Placeholder names used in an entry's URL, arguments, environment and read-only URL. */
export function catalogPlaceholders(entry: McpCatalogEntry): string[] {
  const swap = entry.readOnly?.kind === 'url' ? [entry.readOnly.url] : [];
  const texts = entry.transport === 'http' ? [entry.url, ...swap] : [...entry.args, ...Object.values(entry.env ?? {})];
  return [...new Set(texts.flatMap(text => Array.from(text.matchAll(PLACEHOLDER), match => match[1])))];
}

export type ResolvedServer =
  | { transport: 'http'; url: string; headers: Record<string, string> }
  | { transport: 'stdio'; command: string; args: string[]; env: Record<string, string> };

/**
 * Fills the placeholders and applies the read-only switch when asked. An `origin` value must be an HTTPS origin
 * (plain HTTP only on loopback); any other value inside a URL must be one plain segment, so it cannot change the
 * host or path. Secrets are not part of the result.
 */
export function resolveCatalogEntry(entry: McpCatalogEntry, values: Record<string, string> = {}, readOnly = false): ResolvedServer {
  const fill = (template: string, inUrl: boolean) =>
    template.replace(PLACEHOLDER, (_, name: string) => {
      const param = entry.params?.find(item => item.name === name);
      const label = param?.label ?? name;
      const value = (values[name] || param?.default || '').trim();
      if (!value) throw new Error(`${label} is required.`);
      if (param?.kind === 'origin') {
        const url = URL.canParse(value) ? new URL(value) : null;
        const loopback = url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (!url || (url.protocol !== 'https:' && !loopback) || url.username || url.password) {
          throw new Error(`${label} must be an HTTPS address.`);
        }
        return url.origin;
      }
      if (inUrl ? !/^[\w.~-]+$/.test(value) : /[\0\r\n]/.test(value)) throw new Error(`${label} contains characters that are not allowed.`);
      return value;
    });
  const swap = readOnly ? entry.readOnly : undefined;
  if (entry.transport === 'http') {
    const url = new URL(fill(swap?.kind === 'url' ? swap.url : entry.url, true));
    const headers: Record<string, string> = {};
    if (swap?.kind === 'query') url.searchParams.set(swap.name, swap.value);
    if (swap?.kind === 'header') headers[swap.name] = swap.value;
    return { transport: 'http', url: url.href, headers };
  }
  const args = entry.args.map(arg => fill(arg, false));
  const env = Object.fromEntries(Object.entries(entry.env ?? {}).map(([name, value]) => [name, fill(value, false)]));
  if (swap?.kind === 'arg') args.splice(swap.at ?? args.length, 0, ...swap.args);
  if (swap?.kind === 'env') env[swap.name] = swap.value;
  return { transport: 'stdio', command: entry.command, args, env };
}
