import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import {
  CATALOG_NOTICE, MCP_CATALOG, catalogById, catalogCategories, catalogPlaceholders, resolveCatalogEntry, type McpCatalogEntry,
} from '../packages/harness/src/mcp/catalog'

// The 51 servers of the approved plan, by category. A swap for an alternate changes this list on purpose.
const PLAN: Record<string, string[]> = {
  reference: ['opendevv-graph', 'filesystem', 'git', 'memory', 'fetch', 'sequential-thinking'],
  'source-control': ['github', 'gitlab'],
  databases: ['supabase', 'neon', 'mongodb', 'postgres-mcp-pro', 'redis', 'mcp-toolbox'],
  cloud: ['aws-mcp', 'aws-knowledge', 'azure', 'google-cloud', 'cloudflare'],
  deploy: ['vercel', 'netlify', 'render'],
  containers: ['docker-mcp-toolkit', 'kubernetes', 'terraform', 'pulumi'],
  ci: ['circleci', 'buildkite'],
  observability: ['sentry', 'datadog', 'grafana', 'pagerduty', 'honeycomb'],
  security: ['sonarqube', 'semgrep', 'snyk'],
  work: ['linear', 'atlassian', 'notion', 'slack', 'figma'],
  browsers: ['playwright', 'chrome-devtools'],
  search: ['context7', 'deepwiki', 'brave-search', 'exa', 'tavily'],
  apis: ['stripe', 'hugging-face'],
  health: ['health-vietnam'],
}

// Entries checked after the first verification on 2026-12-17.
const VERIFIED_LATER: Record<string, string> = { 'health-vietnam': '2026-12-22' }

// Packages and endpoints their publishers deprecated, archived or retired. None may come back by accident.
const RETIRED = [
  '@modelcontextprotocol/server-github', '@modelcontextprotocol/server-gitlab', '@modelcontextprotocol/server-postgres',
  '@modelcontextprotocol/server-slack', '@modelcontextprotocol/server-brave-search', '@modelcontextprotocol/server-sqlite',
  '@neondatabase/mcp-server-neon', '@circleci/mcp-server-circleci', '@stripe/mcp', '@pulumi/mcp-server', '@sentry/mcp-server',
  '@notionhq/notion-mcp-server', 'semgrep-mcp', 'pagerduty-mcp', 'mcp.semgrep.ai', 'netlify-mcp.netlify.app',
]

const isUrl = (value: string, loopback = false) => {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === 'https:' || (loopback && url.protocol === 'http:' && url.hostname === '127.0.0.1')
}

/** Values for every placeholder: the default when there is one, otherwise a plain sample of the right kind. */
function sample(entry: McpCatalogEntry) {
  const kinds = { path: '/work/project', origin: 'https://example.com', text: 'sample' }
  return Object.fromEntries((entry.params ?? []).map(param => [param.name, param.default ?? kinds[param.kind ?? 'text']]))
}

test('the catalog holds the plan’s 51 servers in display order', () => {
  assert.equal(MCP_CATALOG.length, 51)
  const categories = catalogCategories()
  assert.deepEqual(categories.map(category => category.id), Object.keys(PLAN))
  for (const { id, label, count } of categories) {
    assert.ok(label, `${id} has a label`)
    assert.equal(count, PLAN[id].length, id)
    assert.deepEqual(MCP_CATALOG.filter(entry => entry.category === id).map(entry => entry.id).sort(), [...PLAN[id]].sort())
  }
  const order = MCP_CATALOG.map(entry => Object.keys(PLAN).indexOf(entry.category))
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'entries are grouped by category')
  assert.match(CATALOG_NOTICE, /belong to their owners/)
})

test('ids and names are unique, stable slugs, and lookups find every entry', () => {
  const ids = MCP_CATALOG.map(entry => entry.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(MCP_CATALOG.map(entry => entry.name.toLowerCase())).size, ids.length)
  for (const entry of MCP_CATALOG) {
    assert.match(entry.id, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.equal(catalogById(entry.id), entry)
  }
  assert.equal(catalogById('missing'), undefined)
})

test('every entry records a primary source, the verification date and usable metadata', () => {
  for (const entry of MCP_CATALOG) {
    assert.equal(entry.verifiedAt, VERIFIED_LATER[entry.id] ?? '2026-12-17', entry.id)
    assert.ok(isUrl(entry.source) && isUrl(entry.homepage), `${entry.id} links use HTTPS`)
    assert.ok(entry.publisher.trim() && entry.name.trim(), entry.id)
    assert.ok(entry.tags.length >= 2 && entry.tags.every(tag => tag === tag.toLowerCase() || /[A-Z]{2}/.test(tag)), entry.id)
    assert.deepEqual([...entry.hosts], ['desktop', 'companion'], `${entry.id} needs the desktop app or the companion`)
    assert.ok(['builtin', 'reference', 'vendor', 'community'].includes(entry.trust), entry.id)
    if (entry.note) assert.match(entry.note, /^[A-Z][^\n]{8,130}\.$/, `${entry.id} note is one plain sentence or two`)
  }
  assert.deepEqual(MCP_CATALOG.filter(entry => entry.trust === 'builtin').map(entry => entry.id), ['opendevv-graph'])
  assert.deepEqual(MCP_CATALOG.filter(entry => entry.trust === 'reference').map(entry => entry.id),
    ['filesystem', 'git', 'memory', 'fetch', 'sequential-thinking'])
})

test('transports resolve to HTTPS endpoints or documented launch commands, never retired ones', () => {
  for (const entry of MCP_CATALOG) {
    const resolved = resolveCatalogEntry(entry, sample(entry))
    if (resolved.transport === 'http') {
      assert.ok(isUrl(resolved.url, true), `${entry.id}: ${resolved.url}`)
      assert.doesNotMatch(resolved.url, /\/sse\/?$|[?&](api[-_]?key|token|key)=/i, `${entry.id} keeps keys out of the URL`)
    } else {
      assert.ok(['npx', 'uvx', 'docker', 'node'].includes(resolved.command), `${entry.id}: ${resolved.command}`)
      assert.ok(resolved.args.length > 0 && resolved.args.every(arg => !/[;&|`$<>]/.test(arg)), entry.id)
    }
    // Only what is launched or called counts; documentation links may name an old package.
    const launch = JSON.stringify(entry.transport === 'http' ? [entry.url, entry.readOnly] : [entry.command, entry.args, entry.readOnly])
    for (const retired of RETIRED) assert.ok(!launch.includes(retired), `${entry.id} uses retired ${retired}`)
  }
  const graph = catalogById('opendevv-graph')!
  assert.equal(graph.transport === 'stdio' && graph.command, 'node')
  assert.ok(existsSync(new URL('../tools/opendevv-graph-mcp.mjs', import.meta.url)), 'the built-in server script exists')
  assert.deepEqual(resolveCatalogEntry(graph, { repo: '/work/app' }), {
    transport: 'stdio', command: 'node', args: ['tools/opendevv-graph-mcp.mjs', '--repo', '/work/app'], env: {},
  })
})

test('every placeholder is declared, and every declared value is used', () => {
  for (const entry of MCP_CATALOG) {
    const used = catalogPlaceholders(entry).sort()
    assert.deepEqual(used, (entry.params ?? []).map(param => param.name).sort(), entry.id)
  }
})

test('secrets are named for the vault and say how they are sent and where to get them', () => {
  for (const entry of MCP_CATALOG) {
    const names = entry.secrets.map(secret => secret.name)
    assert.equal(new Set(names).size, names.length, entry.id)
    for (const secret of entry.secrets) {
      const where = `${entry.id}.${secret.name}`
      assert.match(secret.name, /^[A-Z][A-Z0-9_]*$/, where)
      assert.ok(secret.label.trim() && isUrl(secret.where), where)
      if (entry.transport === 'http') assert.ok(!!secret.header !== !!secret.oauth, `${where} is a header or an OAuth client value`)
      else assert.ok(!secret.header && !secret.oauth && !secret.prefix, `${where} is an environment variable`)
      if (secret.prefix) assert.match(secret.prefix, /^[A-Za-z-]+ $/, where)
    }
    const required = entry.secrets.filter(secret => !secret.optional)
    if (entry.auth === 'header') assert.ok(entry.secrets.length > 0, `${entry.id} names the key it needs`)
    if (entry.auth === 'none') assert.equal(required.length, 0, `${entry.id} works without secrets`)
    if (entry.auth === 'oauth') assert.ok(required.every(secret => secret.oauth), `${entry.id} only requires an OAuth client`)
    const client = entry.secrets.filter(secret => secret.oauth).map(secret => secret.oauth).sort()
    if (client.length) {
      assert.equal(entry.auth, 'oauth', entry.id)
      assert.deepEqual(client, ['client-id', 'client-secret'], entry.id)
    }
  }
  assert.deepEqual(MCP_CATALOG.filter(entry => entry.secrets.some(secret => secret.oauth)).map(entry => entry.id).sort(),
    ['google-cloud', 'pagerduty', 'slack'])
})

test('read-only switches change the resolved connection the way each publisher documents', () => {
  for (const entry of MCP_CATALOG.filter(item => item.readOnly)) {
    assert.notDeepEqual(resolveCatalogEntry(entry, sample(entry), true), resolveCatalogEntry(entry, sample(entry)), entry.id)
  }
  const resolve = (id: string, values = {}) => resolveCatalogEntry(catalogById(id)!, values, true)
  assert.deepEqual(resolve('supabase'), { transport: 'http', url: 'https://mcp.supabase.com/mcp?read_only=true', headers: {} })
  assert.equal(resolve('linear').transport === 'http' && resolve('linear').url, 'https://mcp.linear.app/mcp/readonly')
  assert.deepEqual(resolve('github'), { transport: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { 'X-MCP-Readonly': 'true' } })
  assert.deepEqual(resolve('filesystem', { folder: '/work/app' }), {
    transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '--read-only', '/work/app'], env: {},
  })
  const mongo = resolve('mongodb')
  assert.equal(mongo.transport === 'stdio' && mongo.env.MDB_MCP_READ_ONLY, 'true')
  const read = MCP_CATALOG.filter(entry => entry.readOnly).map(entry => entry.id).sort()
  assert.deepEqual(read, ['azure', 'buildkite', 'filesystem', 'github', 'gitlab', 'linear', 'mongodb', 'neon', 'pagerduty',
    'postgres-mcp-pro', 'semgrep', 'sonarqube', 'supabase'])
})

test('template values cannot redirect a server or inject arguments', () => {
  const gitlab = catalogById('gitlab')!
  const url = (values: Record<string, string>) => {
    const resolved = resolveCatalogEntry(gitlab, values)
    return resolved.transport === 'http' ? resolved.url : ''
  }
  assert.equal(url({}), 'https://gitlab.com/api/v4/mcp')
  assert.equal(url({ gitlab: 'https://gitlab.example.com:8443/ignored?x=1' }), 'https://gitlab.example.com:8443/api/v4/mcp')
  for (const bad of ['http://gitlab.example.com', 'https://user:pass@gitlab.example.com', 'gitlab.example.com']) {
    assert.throws(() => url({ gitlab: bad }), /HTTPS/, bad)
  }
  const aws = catalogById('aws-mcp')!
  for (const bad of ['evil.com/x', 'us-east-1#', 'a?b', 'x@y']) assert.throws(() => resolveCatalogEntry(aws, { region: bad }), /not allowed/)
  assert.throws(() => resolveCatalogEntry(catalogById('git')!, {}), /Repository folder is required/)
  assert.throws(() => resolveCatalogEntry(catalogById('memory')!, { file: '/a\n--evil' }), /not allowed/)
  const redis = resolveCatalogEntry(catalogById('redis')!, { host: 'cache.internal' })
  assert.deepEqual(redis.transport === 'stdio' && redis.env, { REDIS_HOST: 'cache.internal', REDIS_PORT: '6379' })
})
