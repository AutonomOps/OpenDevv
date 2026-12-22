/**
 * opendevv/harness/mcp/catalog-dev.ts
 *
 * Catalog data for building software: the built-in graph server, the MCP reference servers, source control,
 * databases, work tracking and docs, browsers, documentation search, developer APIs and health. Every entry was checked
 * against the publisher's own docs or repository (`source`) on `verifiedAt`. Types come from catalog.ts; this file
 * imports nothing at runtime.
 *
 * Product names, logos and other marks belong to their owners.
 */
import type { McpCatalogEntry, McpHost, McpSecret } from './catalog';

const VERIFIED = '2026-12-17';
const NATIVE: readonly McpHost[] = ['desktop', 'companion'];
const REFERENCE = 'https://github.com/modelcontextprotocol/servers/tree/main/src/';

/** A key or token sent as `Authorization: Bearer <value>`. */
const bearer = (name: string, label: string, where: string, optional = false): McpSecret => ({
  name, label, where, header: 'Authorization', prefix: 'Bearer ', optional,
});

/** A secret passed to a stdio server as an environment variable. */
const variable = (name: string, label: string, where: string, optional = false): McpSecret => ({ name, label, where, optional });

/** The OAuth client a user registers with a publisher that offers no dynamic registration. */
const oauthClient = (prefix: string, where: string): McpSecret[] => [
  { name: `${prefix}_CLIENT_ID`, label: 'OAuth client ID', where, oauth: 'client-id', optional: false },
  { name: `${prefix}_CLIENT_SECRET`, label: 'OAuth client secret', where, oauth: 'client-secret', optional: false },
];

export const DEV_SERVERS: McpCatalogEntry[] = [
  /* ───────────── built-in and reference ───────────── */
  {
    id: 'opendevv-graph', name: 'OpenDevv Graph', category: 'reference', publisher: 'OpenDevv',
    homepage: 'https://github.com/AutonomOps/OpenDevv#cli--mcp',
    transport: 'stdio', command: 'node', args: ['tools/opendevv-graph-mcp.mjs', '--repo', '{repo}'],
    params: [{ name: 'repo', label: 'Project folder', kind: 'path' }],
    auth: 'none', secrets: [], trust: 'builtin', hosts: NATIVE, tags: ['code graph', 'symbols', 'impact', 'contracts', 'review'],
    source: 'https://github.com/AutonomOps/OpenDevv/blob/main/tools/opendevv-graph-mcp.mjs', verifiedAt: VERIFIED,
    note: 'Runs from the OpenDevv folder with Node.js 22.13 or later.',
  },
  {
    id: 'filesystem', name: 'Filesystem', category: 'reference', publisher: 'Model Context Protocol', homepage: `${REFERENCE}filesystem`,
    transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '{folder}'],
    params: [{ name: 'folder', label: 'Allowed folder', kind: 'path' }],
    readOnly: { kind: 'arg', args: ['--read-only'], at: 2 },
    auth: 'none', secrets: [], trust: 'reference', hosts: NATIVE, tags: ['files', 'folders', 'search'],
    source: `${REFERENCE}filesystem`, verifiedAt: VERIFIED, note: 'Needs Node.js 24 or later.',
  },
  {
    id: 'git', name: 'Git', category: 'reference', publisher: 'Model Context Protocol', homepage: `${REFERENCE}git`,
    transport: 'stdio', command: 'uvx', args: ['mcp-server-git', '--repository', '{repo}'],
    params: [{ name: 'repo', label: 'Repository folder', kind: 'path' }],
    auth: 'none', secrets: [], trust: 'reference', hosts: NATIVE, tags: ['commits', 'diffs', 'branches', 'history'],
    source: `${REFERENCE}git`, verifiedAt: VERIFIED, note: 'Needs uv. It can commit and change branches in the repository.',
  },
  {
    id: 'memory', name: 'Memory', category: 'reference', publisher: 'Model Context Protocol', homepage: `${REFERENCE}memory`,
    transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'], env: { MEMORY_FILE_PATH: '{file}' },
    params: [{ name: 'file', label: 'Memory file (.jsonl)', kind: 'path' }],
    auth: 'none', secrets: [], trust: 'reference', hosts: NATIVE, tags: ['knowledge graph', 'entities', 'notes'],
    source: `${REFERENCE}memory`, verifiedAt: VERIFIED, note: 'Needs Node.js 24 or later. The file’s folder must already exist.',
  },
  {
    id: 'fetch', name: 'Fetch', category: 'reference', publisher: 'Model Context Protocol', homepage: `${REFERENCE}fetch`,
    transport: 'stdio', command: 'uvx', args: ['mcp-server-fetch'],
    auth: 'none', secrets: [], trust: 'reference', hosts: NATIVE, tags: ['web pages', 'http', 'markdown'],
    source: `${REFERENCE}fetch`, verifiedAt: VERIFIED, note: 'Needs uv. Private network addresses are blocked by default.',
  },
  {
    id: 'sequential-thinking', name: 'Sequential Thinking', category: 'reference', publisher: 'Model Context Protocol',
    homepage: `${REFERENCE}sequentialthinking`,
    transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    auth: 'none', secrets: [], trust: 'reference', hosts: NATIVE, tags: ['reasoning', 'planning', 'revision'],
    source: `${REFERENCE}sequentialthinking`, verifiedAt: VERIFIED, note: 'Needs Node.js 24 or later.',
  },

  /* ───────────── source control ───────────── */
  {
    id: 'github', name: 'GitHub', category: 'source-control', publisher: 'GitHub', homepage: 'https://github.com/github/github-mcp-server',
    transport: 'http', url: 'https://api.githubcopilot.com/mcp/', auth: 'header',
    secrets: [bearer('GITHUB_PERSONAL_ACCESS_TOKEN', 'Personal access token', 'https://github.com/settings/personal-access-tokens/new')],
    readOnly: { kind: 'header', name: 'X-MCP-Readonly', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['repositories', 'issues', 'pull requests', 'actions'],
    source: 'https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md', verifiedAt: VERIFIED,
    note: 'Sign-in on this server needs a registered GitHub app, so it uses a token. Not offered for GitHub Enterprise Server.',
  },
  {
    id: 'gitlab', name: 'GitLab', category: 'source-control', publisher: 'GitLab',
    homepage: 'https://docs.gitlab.com/user/model_context_protocol/mcp_server/',
    transport: 'http', url: '{gitlab}/api/v4/mcp', params: [{ name: 'gitlab', label: 'GitLab address', kind: 'origin', default: 'https://gitlab.com' }],
    auth: 'oauth',
    secrets: [bearer('GITLAB_TOKEN', 'Fine-grained personal access token', 'https://gitlab.com/-/user_settings/personal_access_tokens', true)],
    readOnly: { kind: 'header', name: 'X-Gitlab-Mcp-Server-Read-Only', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['repositories', 'merge requests', 'issues', 'pipelines'],
    source: 'https://docs.gitlab.com/user/model_context_protocol/mcp_server/', verifiedAt: VERIFIED,
    note: 'Needs GitLab 19.5 or later; the read-only header needs 19.7.',
  },

  /* ───────────── databases ───────────── */
  {
    id: 'supabase', name: 'Supabase', category: 'databases', publisher: 'Supabase', homepage: 'https://supabase.com/docs/guides/getting-started/mcp',
    transport: 'http', url: 'https://mcp.supabase.com/mcp', auth: 'oauth',
    secrets: [bearer('SUPABASE_ACCESS_TOKEN', 'Personal access token', 'https://supabase.com/dashboard/account/tokens', true)],
    readOnly: { kind: 'query', name: 'read_only', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['postgres', 'auth', 'storage', 'edge functions'],
    source: 'https://supabase.com/docs/guides/getting-started/mcp', verifiedAt: VERIFIED,
    note: 'Supabase advises read-only mode and one project per connection for production data.',
  },
  {
    id: 'neon', name: 'Neon', category: 'databases', publisher: 'Neon', homepage: 'https://neon.com/docs/ai/neon-mcp-server',
    transport: 'http', url: 'https://mcp.neon.tech/mcp', auth: 'oauth',
    secrets: [bearer('NEON_API_KEY', 'API key', 'https://neon.com/docs/manage/api-keys#creating-api-keys', true)],
    readOnly: { kind: 'query', name: 'readonly', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['postgres', 'branches', 'serverless', 'migrations'],
    source: 'https://neon.com/docs/ai/neon-mcp-server', verifiedAt: VERIFIED,
  },
  {
    id: 'mongodb', name: 'MongoDB', category: 'databases', publisher: 'MongoDB', homepage: 'https://github.com/mongodb-js/mongodb-mcp-server',
    transport: 'stdio', command: 'npx', args: ['-y', 'mongodb-mcp-server@latest'], auth: 'header',
    secrets: [
      variable('MDB_MCP_CONNECTION_STRING', 'Connection string', 'https://cloud.mongodb.com'),
      variable('MDB_MCP_API_CLIENT_ID', 'Atlas service account client ID', 'https://cloud.mongodb.com', true),
      variable('MDB_MCP_API_CLIENT_SECRET', 'Atlas service account secret', 'https://cloud.mongodb.com', true),
    ],
    readOnly: { kind: 'env', name: 'MDB_MCP_READ_ONLY', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['documents', 'atlas', 'aggregation', 'indexes'],
    source: 'https://github.com/mongodb-js/mongodb-mcp-server', verifiedAt: VERIFIED,
    note: 'Needs Node.js 22.13 or later. Atlas also offers a managed server with sign-in.',
  },
  {
    id: 'postgres-mcp-pro', name: 'Postgres MCP Pro', category: 'databases', publisher: 'Crystal DBA', homepage: 'https://github.com/crystaldba/postgres-mcp',
    transport: 'stdio', command: 'uvx', args: ['postgres-mcp'], auth: 'header',
    secrets: [variable('DATABASE_URI', 'Connection URI (postgresql://user:password@host:5432/db)', 'https://github.com/crystaldba/postgres-mcp')],
    readOnly: { kind: 'arg', args: ['--access-mode=restricted'] },
    trust: 'community', hosts: NATIVE, tags: ['postgres', 'index tuning', 'health checks', 'explain plans'],
    source: 'https://github.com/crystaldba/postgres-mcp', verifiedAt: VERIFIED, note: 'Needs uv with Python 3.12 or later.',
  },
  {
    id: 'redis', name: 'Redis', category: 'databases', publisher: 'Redis', homepage: 'https://github.com/redis/mcp-redis',
    transport: 'stdio', command: 'uvx', args: ['--from', 'redis-mcp-server@latest', 'redis-mcp-server'],
    env: { REDIS_HOST: '{host}', REDIS_PORT: '{port}' },
    params: [{ name: 'host', label: 'Host', default: 'localhost' }, { name: 'port', label: 'Port', default: '6379' }],
    auth: 'header', secrets: [variable('REDIS_PWD', 'Database password', 'https://github.com/redis/mcp-redis', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['cache', 'keys', 'streams', 'vector search'],
    source: 'https://github.com/redis/mcp-redis', verifiedAt: VERIFIED, note: 'Needs uv. A read-only ACL user prevents writes.',
  },
  {
    id: 'mcp-toolbox', name: 'MCP Toolbox for Databases', category: 'databases', publisher: 'Google', homepage: 'https://mcp-toolbox.dev/',
    transport: 'stdio', command: 'npx', args: ['-y', '@toolbox-sdk/server', '--prebuilt=postgres', '--stdio'],
    env: { POSTGRES_HOST: '{host}', POSTGRES_PORT: '{port}', POSTGRES_DATABASE: '{database}', POSTGRES_USER: '{user}' },
    params: [
      { name: 'host', label: 'Host', default: 'localhost' },
      { name: 'port', label: 'Port', default: '5432' },
      { name: 'database', label: 'Database' },
      { name: 'user', label: 'User' },
    ],
    auth: 'header',
    secrets: [variable('POSTGRES_PASSWORD', 'Database password', 'https://mcp-toolbox.dev/documentation/configuration/prebuilt-configs/')],
    trust: 'vendor', hosts: NATIVE, tags: ['postgres', 'mysql', 'bigquery', 'spanner', 'sql'],
    source: 'https://github.com/googleapis/mcp-toolbox', verifiedAt: VERIFIED,
    note: 'Set up here for PostgreSQL; other databases use their own --prebuilt value.',
  },

  /* ───────────── browsers ───────────── */
  {
    id: 'playwright', name: 'Playwright', category: 'browsers', publisher: 'Microsoft', homepage: 'https://github.com/microsoft/playwright-mcp',
    transport: 'stdio', command: 'npx', args: ['@playwright/mcp@latest'],
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['browser automation', 'testing', 'accessibility tree'],
    source: 'https://github.com/microsoft/playwright-mcp', verifiedAt: VERIFIED, note: 'Needs Node.js 20 or later. It is not a security boundary.',
  },
  {
    id: 'chrome-devtools', name: 'Chrome DevTools', category: 'browsers', publisher: 'Google',
    homepage: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    transport: 'stdio', command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest'],
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['debugging', 'performance', 'network', 'console'],
    source: 'https://github.com/ChromeDevTools/chrome-devtools-mcp', verifiedAt: VERIFIED,
    note: 'Needs Chrome. Usage statistics go to Google unless --no-usage-statistics is added.',
  },

  /* ───────────── work and docs ───────────── */
  {
    id: 'linear', name: 'Linear', category: 'work', publisher: 'Linear', homepage: 'https://linear.app/docs/mcp',
    transport: 'http', url: 'https://mcp.linear.app/mcp', readOnly: { kind: 'url', url: 'https://mcp.linear.app/mcp/readonly' },
    auth: 'oauth', secrets: [bearer('LINEAR_API_KEY', 'API key', 'https://linear.app/settings/account/security', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['issues', 'projects', 'cycles', 'roadmaps'],
    source: 'https://linear.app/docs/mcp', verifiedAt: VERIFIED,
  },
  {
    id: 'atlassian', name: 'Atlassian', category: 'work', publisher: 'Atlassian', homepage: 'https://support.atlassian.com/atlassian-rovo-mcp-server/',
    transport: 'http', url: 'https://mcp.atlassian.com/v2/mcp', auth: 'oauth',
    secrets: [bearer('ATLASSIAN_API_KEY', 'Service account API key',
      'https://support.atlassian.com/atlassian-rovo-mcp-server/docs/configuring-authentication-via-api-token/', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['jira', 'confluence', 'compass', 'tickets', 'wiki'],
    source: 'https://github.com/atlassian/atlassian-mcp-server', verifiedAt: VERIFIED,
    note: 'An admin may need to allow the local sign-in address in the Rovo MCP server domain settings.',
  },
  {
    id: 'notion', name: 'Notion', category: 'work', publisher: 'Notion', homepage: 'https://developers.notion.com/docs/mcp',
    transport: 'http', url: 'https://mcp.notion.com/mcp', auth: 'oauth',
    secrets: [bearer('NOTION_MCP_TOKEN', 'MCP token (Business and Enterprise)', 'https://www.notion.so/developers', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['pages', 'databases', 'wiki', 'search'],
    source: 'https://developers.notion.com/guides/mcp/get-started-with-mcp', verifiedAt: VERIFIED,
  },
  {
    id: 'slack', name: 'Slack', category: 'work', publisher: 'Slack', homepage: 'https://docs.slack.dev/ai/slack-mcp-server/',
    transport: 'http', url: 'https://mcp.slack.com/mcp',
    auth: 'oauth', secrets: oauthClient('SLACK', 'https://api.slack.com/apps'), trust: 'vendor', hosts: NATIVE,
    tags: ['channels', 'messages', 'search', 'canvases'],
    source: 'https://docs.slack.dev/ai/slack-mcp-server/', verifiedAt: VERIFIED,
    note: 'Sign-in uses your own Slack app with the MCP server turned on; a workspace admin may need to approve it.',
  },
  {
    id: 'figma', name: 'Figma', category: 'work', publisher: 'Figma', homepage: 'https://developers.figma.com/docs/figma-mcp-server/',
    transport: 'http', url: 'http://127.0.0.1:3845/mcp',
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['designs', 'frames', 'variables', 'design to code'],
    source: 'https://developers.figma.com/docs/figma-mcp-server/local-server-installation/', verifiedAt: VERIFIED,
    note: 'Turn on the desktop MCP server in the Figma app’s Dev Mode. Needs a Dev or Full seat on a paid plan.',
  },

  /* ───────────── docs and search ───────────── */
  {
    id: 'context7', name: 'Context7', category: 'search', publisher: 'Upstash', homepage: 'https://context7.com',
    transport: 'http', url: 'https://mcp.context7.com/mcp',
    auth: 'none', secrets: [bearer('CONTEXT7_API_KEY', 'API key', 'https://context7.com/dashboard?tab=settings', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['library docs', 'code examples', 'versions'],
    source: 'https://github.com/upstash/context7', verifiedAt: VERIFIED, note: 'Works without a key at low rate limits.',
  },
  {
    id: 'deepwiki', name: 'DeepWiki', category: 'search', publisher: 'DeepWiki', homepage: 'https://mcp.deepwiki.com/',
    transport: 'http', url: 'https://mcp.deepwiki.com/mcp',
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['repository docs', 'architecture', 'questions'],
    source: 'https://mcp.deepwiki.com/', verifiedAt: VERIFIED, note: 'Public repositories only.',
  },
  {
    id: 'brave-search', name: 'Brave Search', category: 'search', publisher: 'Brave', homepage: 'https://github.com/brave/brave-search-mcp-server',
    transport: 'stdio', command: 'npx', args: ['-y', '@brave/brave-search-mcp-server', '--transport', 'stdio'],
    auth: 'header', secrets: [variable('BRAVE_API_KEY', 'Search API key', 'https://api-dashboard.search.brave.com/app/keys')],
    trust: 'vendor', hosts: NATIVE, tags: ['web search', 'news', 'images', 'local results'],
    source: 'https://github.com/brave/brave-search-mcp-server', verifiedAt: VERIFIED,
    note: 'Plans include monthly free credit; a card is required.',
  },
  {
    id: 'exa', name: 'Exa', category: 'search', publisher: 'Exa', homepage: 'https://docs.exa.ai/reference/exa-mcp',
    transport: 'http', url: 'https://mcp.exa.ai/mcp',
    auth: 'none', secrets: [{ name: 'EXA_API_KEY', label: 'API key', where: 'https://dashboard.exa.ai/api-keys', header: 'x-api-key', optional: true }],
    trust: 'vendor', hosts: NATIVE, tags: ['web search', 'code search', 'crawling'],
    source: 'https://docs.exa.ai/reference/exa-mcp', verifiedAt: VERIFIED, note: 'Without a key only search and fetch are available, rate limited.',
  },
  {
    id: 'tavily', name: 'Tavily', category: 'search', publisher: 'Tavily', homepage: 'https://docs.tavily.com/documentation/mcp',
    transport: 'http', url: 'https://mcp.tavily.com/mcp/',
    auth: 'header', secrets: [bearer('TAVILY_API_KEY', 'API key', 'https://app.tavily.com/home')],
    trust: 'vendor', hosts: NATIVE, tags: ['web search', 'extract', 'crawl', 'research'],
    source: 'https://docs.tavily.com/documentation/mcp', verifiedAt: VERIFIED,
  },

  /* ───────────── developer APIs ───────────── */
  {
    id: 'stripe', name: 'Stripe', category: 'apis', publisher: 'Stripe', homepage: 'https://docs.stripe.com/mcp',
    transport: 'http', url: 'https://mcp.stripe.com', auth: 'oauth',
    secrets: [bearer('STRIPE_AGENT_KEY', 'Agent API key', 'https://dashboard.stripe.com/apikeys', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['payments', 'billing', 'customers', 'docs'],
    source: 'https://docs.stripe.com/mcp', verifiedAt: VERIFIED, note: 'From 11 January 2027 only agent keys or sign-in are accepted.',
  },
  {
    id: 'hugging-face', name: 'Hugging Face', category: 'apis', publisher: 'Hugging Face', homepage: 'https://huggingface.co/docs/hub/agents-mcp',
    transport: 'http', url: 'https://huggingface.co/mcp?login', auth: 'oauth',
    secrets: [bearer('HF_TOKEN', 'User access token', 'https://huggingface.co/settings/tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['models', 'datasets', 'spaces', 'papers'],
    source: 'https://huggingface.co/docs/hub/agents-mcp', verifiedAt: VERIFIED, note: 'More tools can be turned on at huggingface.co/settings/mcp.',
  },

  /* ───────────── health ───────────── */
  {
    id: 'health-vietnam', name: 'Health Vietnam', category: 'health', publisher: 'Health Vietnam',
    homepage: 'https://github.com/healthvietnam/healthvietnam.com',
    transport: 'http', url: 'https://healthvietnam.com/mcp',
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['medical guides', 'clinical calculators', 'healthcare directory'],
    source: 'https://healthvietnam.com/.well-known/mcp.json', verifiedAt: '2026-12-22',
    note: 'Health reference, not medical advice. Queries go to healthvietnam.com. Replies are in Vietnamese by default.',
  },
];
