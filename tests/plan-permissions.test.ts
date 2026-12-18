import assert from 'node:assert/strict'
import test from 'node:test'
import { Engine } from '../packages/harness/src/Engine'
import { Workspace } from '../packages/workspaces/src/Workspace'

function session(annotations: unknown) {
  const approvals: string[] = []
  const calls: string[] = []
  const engine = new Engine({
    settings: { provider: 'builtin', model: 'test' },
    ws: new Workspace({ kind: 'local', name: 'sample', source: {} }),
    mcp: [{
      slug: 'docs', name: 'Docs', tools: [{ name: 'sample', annotations }],
      client: { reply: async (name: string) => { calls.push(name); return { text: 'ok', images: [] } } },
    }],
    emit() {},
    approve: async ({ tool }: { tool: string }) => { approvals.push(tool); return 'no' },
  })
  engine.mode = 'plan'
  const sample = (access: string) => engine.tools(access).find(tool => tool.name === 'mcp__docs__sample')
  return { engine, sample, approvals, calls }
}

test('Plan and Auto keep unmarked, malformed and contradictory MCP tools behind the permission gate', async () => {
  for (const annotations of [
    undefined, {}, { readOnlyHint: false }, { readOnlyHint: 'false' }, { readOnlyHint: 'true' },
    { readOnlyHint: 1 }, { readOnlyHint: true, destructiveHint: true }, { readOnlyHint: true, destructiveHint: 'false' },
  ]) {
    const { engine, sample, approvals, calls } = session(annotations)
    assert.equal(sample('read'), undefined, JSON.stringify(annotations))
    const tool = sample('write')
    assert.ok(tool)
    await assert.rejects(engine.runTool('planner', tool, {}), /read-only/)
    assert.deepEqual(approvals, [])
    engine.mode = 'auto'
    engine.approveAll = true
    await assert.rejects(engine.runTool('builder', tool, {}), /rejected/)
    assert.deepEqual(approvals, ['mcp'])
    assert.deepEqual(calls, [])
  }
})

test('Plan can use explicitly read-only MCP tools without asking for write access', async () => {
  for (const annotations of [{ readOnlyHint: true }, { readOnlyHint: true, destructiveHint: false }]) {
    const { engine, sample, approvals, calls } = session(annotations)
    const tool = sample('read')
    assert.ok(tool)
    const output = await engine.runTool('planner', tool, {})
    assert.match(output, /^<mcp_result server="Docs" tool="sample" trust="untrusted">\n[^\n]+\nok\n<\/mcp_result>$/)
    assert.deepEqual(approvals, [])
    assert.deepEqual(calls, ['sample'])
  }
})
