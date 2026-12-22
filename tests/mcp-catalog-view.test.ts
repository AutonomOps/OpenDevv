import test from 'node:test'
import assert from 'node:assert/strict'
import { MCP_CATALOG, catalogById } from '../packages/harness/src/mcp/catalog'
import {
  HOST_NEEDED,
  categoryChips,
  connectPlan,
  draftParams,
  filterCatalog,
  liveChip,
  liveSummary,
  needsNativeHost,
  newDraft,
  serverState,
  toolList,
  useLine,
} from '../packages/renderer/src/app/views/mcpCatalogModel'
import { toolKind } from '../packages/renderer/src/app/graph'

const entry = (id: string) => {
  const found = catalogById(id)
  assert.ok(found, id)
  return found
}
const draft = (id: string, patch: Record<string, any> = {}) => ({ ...newDraft(entry(id)), ...patch })

test('search matches every word across name, publisher, tags and labels, names first', () => {
  assert.equal(filterCatalog('', 'all').length, MCP_CATALOG.length)
  assert.deepEqual(filterCatalog('sentry', 'all').map(e => e.id), ['sentry'])
  assert.ok(filterCatalog('pull requests', 'all').some(e => e.id === 'github'))
  assert.deepEqual(filterCatalog('SENTRY', 'databases'), [])
  const git = filterCatalog('git', 'all')
  assert.ok(git.length > 2)
  const firstOther = git.findIndex(e => !e.name.toLowerCase().includes('git'))
  assert.ok(firstOther === -1 || git.slice(firstOther).every(e => !e.name.toLowerCase().includes('git')), 'name matches lead')
})

test('category chips count what the query matches', () => {
  const chips = categoryChips('')
  assert.equal(chips.length, 15)
  assert.deepEqual(chips[0], { id: 'all', label: 'All', count: 51, color: '' })
  assert.equal(chips.find(c => c.id === 'observability')?.count, 5)
  assert.equal(chips.reduce((n, c) => n + (c.id === 'all' ? 0 : c.count), 0), 51)
  assert.deepEqual(filterCatalog('', 'health').map(e => e.id), ['health-vietnam'])
  const sentry = categoryChips('sentry')
  assert.equal(sentry[0].count, 1)
  assert.equal(sentry.find(c => c.id === 'observability')?.count, 1)
  assert.equal(filterCatalog('', 'observability').length, 5)
})

test('stdio and OAuth servers need the desktop app or companion only in a browser tab', () => {
  assert.equal(HOST_NEEDED, 'Needs the desktop app or companion')
  assert.equal(needsNativeHost(entry('filesystem'), false), true)
  assert.equal(needsNativeHost(entry('sentry'), false), true)
  assert.equal(needsNativeHost(entry('github'), false), false)
  assert.equal(needsNativeHost(entry('deepwiki'), false), false)
  assert.equal(needsNativeHost(entry('filesystem'), true), false)
  assert.equal(useLine(entry('github')), 'Repositories, issues, pull requests and actions')
  assert.deepEqual(draftParams(entry('gitlab')).map(p => [p.name, p.label, p.placeholder]), [['gitlab', 'GitLab address', 'https://gitlab.com']])
})

test('an HTTP server carries its token and read-only header as header lines, scoped to the workspace', () => {
  const plan = connectPlan(entry('github'), draft('github', { secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: ' ghp_x ' } }), { native: false, workspaceId: 'w1' })
  assert.ok(plan.ok)
  assert.deepEqual(plan.input, {
    name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/', header: 'Authorization: Bearer ghp_x\nX-MCP-Readonly: true',
    catalogId: 'github', trustHints: true, enabled: false, enabledIn: { w1: true },
  })
  const writable = connectPlan(entry('github'), draft('github', { readOnly: false, secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: 't' } }), { native: false, workspaceId: 'w1' })
  assert.ok(writable.ok && writable.input.header === 'Authorization: Bearer t')
  const missing = connectPlan(entry('github'), draft('github'), { native: true, workspaceId: 'w1' })
  assert.ok(!missing.ok && missing.error.includes('GITHUB_PERSONAL_ACCESS_TOKEN'))
})

test('workspace switches map to the record default and this workspace, before anything connects', () => {
  const secrets = { GITHUB_PERSONAL_ACCESS_TOKEN: 't' }
  const elsewhere = connectPlan(entry('github'), draft('github', { secrets, here: false, everywhere: true }), { native: false, workspaceId: 'w1' })
  assert.ok(elsewhere.ok)
  assert.deepEqual([elsewhere.input.enabled, elsewhere.input.enabledIn], [true, { w1: false }])
  const nowhere = connectPlan(entry('github'), draft('github', { secrets, here: false }), { native: false, workspaceId: 'w1' })
  assert.ok(nowhere.ok)
  assert.deepEqual([nowhere.input.enabled, nowhere.input.enabledIn], [false, { w1: false }])
  const noWorkspace = connectPlan(entry('github'), draft('github', { secrets }), { native: false, workspaceId: null })
  assert.ok(noWorkspace.ok && noWorkspace.input.enabled === true && noWorkspace.input.enabledIn === undefined)
  const signIn = connectPlan(entry('linear'), draft('linear', { here: false }), { native: true, workspaceId: 'w1', signIn: true })
  assert.ok(signIn.ok)
  assert.deepEqual(signIn.input.enabledIn, { w1: false })
})

test('an OAuth server connects from a browser tab only with an access token', () => {
  const plain = connectPlan(entry('gitlab'), draft('gitlab'), { native: false, workspaceId: 'w1' })
  assert.ok(!plain.ok && plain.error.includes('desktop app or companion'))
  const token = connectPlan(entry('gitlab'), draft('gitlab', { params: { gitlab: 'http://127.0.0.1:9' }, secrets: { GITLAB_TOKEN: 'g' } }), { native: false, workspaceId: 'w1' })
  assert.ok(token.ok)
  assert.equal(token.input.url, 'http://127.0.0.1:9/api/v4/mcp')
  assert.equal(token.input.header, 'Authorization: Bearer g\nX-Gitlab-Mcp-Server-Read-Only: true')
  const remote = connectPlan(entry('gitlab'), draft('gitlab', { params: { gitlab: 'http://gitlab.example.com' }, secrets: { GITLAB_TOKEN: 'g' } }), { native: true })
  assert.ok(!remote.ok && /HTTPS/.test(remote.error))
})

test('a stdio server needs a host, fills its placeholders and names its secrets', () => {
  const browser = connectPlan(entry('filesystem'), draft('filesystem', { params: { folder: '/tmp/x' } }), { native: false, workspaceId: 'w1' })
  assert.ok(!browser.ok && browser.error.includes('desktop app or companion'))
  const fs = connectPlan(entry('filesystem'), draft('filesystem', { params: { folder: '/tmp/x' } }), { native: true, workspaceId: 'w1' })
  assert.ok(fs.ok && fs.input.stdio)
  assert.deepEqual(fs.input.stdio.args, ['-y', '@modelcontextprotocol/server-filesystem', '--read-only', '/tmp/x'])
  assert.deepEqual([fs.input.stdio.secrets, fs.input.secretValues], [[], {}])
  const empty = connectPlan(entry('filesystem'), draft('filesystem'), { native: true, workspaceId: 'w1' })
  assert.ok(!empty.ok && empty.error === 'Allowed folder is required.')
  const mongo = connectPlan(entry('mongodb'), draft('mongodb', { secrets: { MDB_MCP_CONNECTION_STRING: 'mongodb://x' } }), { native: true, workspaceId: 'w1' })
  assert.ok(mongo.ok && mongo.input.stdio)
  assert.deepEqual([mongo.input.stdio.secrets, mongo.input.secretValues], [['MDB_MCP_CONNECTION_STRING'], { MDB_MCP_CONNECTION_STRING: 'mongodb://x' }])
  assert.equal(JSON.stringify(mongo.input.stdio).includes('mongodb://x'), false, 'secret values stay out of the command')
})

test('server state, tool rows and the status chip follow the workspace', () => {
  const record = { id: 'm1', name: 'Fixture', enabled: true, enabledIn: { w2: false }, trust: { w1: { create: 'trust' as const } }, transport: 'http' as const, slug: 'fixture' }
  const tools = [
    { name: 'search', description: 'Find', annotations: { readOnlyHint: true } },
    { name: 'create', annotations: { readOnlyHint: true, destructiveHint: true } },
    { name: 'drop', title: 'Drop table' },
  ]
  const live = { status: 'connected', tools }
  assert.deepEqual(serverState(record, live, 'w1'), { state: 'connected', label: 'Connected', color: 'var(--e-green)', tools: 3 })
  assert.equal(serverState(record, live, 'w2').label, 'Off in this workspace')
  assert.equal(serverState(record, undefined, 'w1').state, 'idle')
  assert.deepEqual(toolList(record, tools, 'w1').map(t => [t.name, t.readOnly, t.trust, t.title]), [
    ['search', true, 'ask', ''], ['create', false, 'trust', ''], ['drop', false, 'ask', 'Drop table'],
  ])
  assert.deepEqual(toolList({ ...record, trustHints: false }, tools, 'w2').map(t => [t.readOnly, t.trust]), [[false, 'ask'], [false, 'ask'], [false, 'ask']])
  const other = { id: 'm2', name: 'Other', enabled: true, transport: 'http' as const, slug: 'other' }
  const lives = { m1: live, m2: { status: 'connected', tools: [tools[0]] } }
  assert.deepEqual(liveSummary([record, other], lives, 'w1'), { servers: 2, tools: 4 })
  assert.deepEqual(liveSummary([record, other], lives, 'w2'), { servers: 1, tools: 1 })
  assert.equal(liveChip({ servers: 2, tools: 4 }), '2 MCP · 4 tools')
  assert.equal(liveChip({ servers: 1, tools: 1 }), '1 MCP · 1 tool')
  assert.equal(liveChip({ servers: 0, tools: 0 }), 'no MCP')
})

test('only the exact mcp__ prefix marks an MCP tool', () => {
  assert.equal(toolKind('mcp__github__search_issues'), 'mcp')
  assert.equal(toolKind('mcpish_tool'), 'other')
  assert.equal(toolKind('MCP__x__y'), 'other')
  assert.equal(toolKind('custom__tool'), 'other')
  assert.equal(toolKind('read_file'), 'read')
})
