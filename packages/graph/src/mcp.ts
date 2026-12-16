/**
 * opendevv-graph/mcp.ts
 *
 * OpenDevv-Graph as an MCP server (Model Context Protocol, JSON-RPC 2.0). The handler is transport-free: the OpenDevv
 * app answers it over postMessage (any page or frame can ask the open repository's graph), and
 * tools/opendevv-graph-mcp.mjs serves it over stdio to Claude Code, Cursor, Codex or any MCP client, indexing a folder
 * on disk with the same code. Methods: initialize, ping, tools/list, tools/call, resources/list, resources/read,
 * prompts/list, prompts/get (notifications get no reply).
 *
 * Tools are the agents' graph tools (query, context, impact, trace, path, explain, where, affected, gql) plus
 * detect_changes, route_map, check, rename_preview, shapes and report. Resources: context, clusters, processes,
 * schema, report. Prompts: detect_impact, generate_map.
 */
import type { CodeGraph } from './indexer';
import { graphAgentTools } from './lookup';
import { check, detectChanges, promptDetectImpact, promptGenerateMap, rename, resourceContext, routeMap, type ChangeInput } from './api';
import { graphReport } from './analysis';
import { shapeCheck } from './shapes';
import { planRename, applyRename, renameText, type FileIO } from './refactor';
import { knowledgeOf } from './knowledge';
import { contractsOf, loadRegistry, registryText } from './contracts';
import { reviewChange } from './review';

export const MCP_PROTOCOL = '2025-06-18';

export interface McpRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: any;
}
export interface McpResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: any;
  error?: { code: number; message: string; data?: any };
}

interface ToolDef {
  name: string;
  description: string;
  inputSchema: any;
  run: (g: CodeGraph, a: any) => Promise<string> | string;
}

const S = (props: Record<string, any>, required: string[] = []) => ({ type: 'object', properties: props, required });

/** Tools beyond the agents' tool belt. */
const EXTRA: ToolDef[] = [
  {
    name: 'graph_detect_changes',
    description: 'Map changed files (before/after text) to the symbols, flows and callers they affect, with a risk level. Use before committing or reviewing.',
    inputSchema: S({ changes: { type: 'array', items: S({ path: { type: 'string' }, before: { type: 'string' }, after: { type: 'string' }, status: { type: 'string', enum: ['added', 'modified', 'deleted'] } }, ['path']) } }, ['changes']),
    run: (g, a) => detectChanges(g, { changes: (a.changes || []).map((c: any) => ({ path: String(c.path), status: c.status || 'modified', before: c.before ?? null, after: c.after ?? null }) as ChangeInput), maxChars: 6000 }).text,
  },
  { name: 'graph_route_map', description: 'HTTP routes, their handlers and the files that request them.', inputSchema: S({}), run: (g) => routeMap(g).text },
  { name: 'graph_check', description: 'Import cycles, orphan files, unresolved and ambiguous calls, hotspots.', inputSchema: S({}), run: (g) => check(g).text },
  {
    name: 'graph_rename_preview',
    description: 'Every place a rename of a symbol would touch, with how sure each edit is. Read-only.',
    inputSchema: S({ symbol: { type: 'string' }, newName: { type: 'string' } }, ['symbol', 'newName']),
    run: (g, a) => rename(g, { symbol: String(a.symbol), newName: String(a.newName) }).text,
  },
  { name: 'graph_shapes', description: 'Response shape check: fields that clients read from an HTTP route but its handler never sends.', inputSchema: S({}), run: (g) => shapeCheck(g).text },
  { name: 'graph_report', description: 'GRAPH_REPORT.md: hubs, subsystems, surprising links, suggested questions.', inputSchema: S({}), run: (g) => graphReport(g) },
];

const RESOURCES = [
  { uri: 'opendevv://graph/context', name: 'Repository context', description: 'Size, languages, freshness and the main subsystems.', mimeType: 'text/plain' },
  { uri: 'opendevv://graph/clusters', name: 'Subsystems', description: 'Louvain clusters with their files and cohesion.', mimeType: 'text/plain' },
  { uri: 'opendevv://graph/processes', name: 'Execution flows', description: 'Entry points and the flows they start.', mimeType: 'text/plain' },
  { uri: 'opendevv://graph/schema', name: 'Graph schema', description: 'Node kinds, relationship types and the GQL syntax.', mimeType: 'text/plain' },
  { uri: 'opendevv://graph/report', name: 'Graph report', description: 'GRAPH_REPORT.md for the repository.', mimeType: 'text/markdown' },
  { uri: 'opendevv://graph/contracts', name: 'Contracts', description: 'Routes, tools, events and packages this repository provides and consumes, and the cross-repository registry.', mimeType: 'text/plain' },
];

function readResource(g: CodeGraph, uri: string): string | null {
  if (uri === 'opendevv://graph/context') return resourceContext(g);
  if (uri === 'opendevv://graph/clusters') return g.communities.slice(0, 40).map((c) => `${c.label} · ${c.members.length} symbols · ${c.files.length} files · cohesion ${c.cohesion}\n  ${c.files.slice(0, 8).join(', ')}`).join('\n');
  if (uri === 'opendevv://graph/processes') return g.processes.slice(0, 60).map((p) => `${p.name} (${p.kind}, ${p.steps.length} steps): ${p.steps.map((s) => g.nodes.get(s)?.name || s).join(' → ')}`).join('\n');
  if (uri === 'opendevv://graph/schema')
    return [
      'Node kinds: Folder, File, Class, Interface, Component, Function, Method, Hook, Route',
      'Relationships: CONTAINS, DEFINES, MEMBER_OF, IMPORTS, CALLS, RENDERS, EXTENDS, IMPLEMENTS, HANDLES, TESTS',
      'Node properties: id, name, kind, file, line, end, community, exported, lang',
      "GQL: MATCH (r:Route)-[:HANDLES]->(h)-[:CALLS*1..3]->(q {name:'query'}) WHERE h.file CONTAINS 'api' RETURN r.name, h.name ORDER BY r.name LIMIT 20",
    ].join('\n');
  if (uri === 'opendevv://graph/report') return graphReport(g);
  if (uri === 'opendevv://graph/contracts') {
    const own = contractsOf(g, knowledgeOf(g));
    return [`${g.repoName}: ${own.length} contracts`, ...own.slice(0, 200).map((c) => `  ${c.role} ${c.kind} ${c.key} (${c.file}:${c.line})${c.fields && c.fields.length ? ` sends ${c.fields.join(', ')}` : ''}`), '', registryText(undefined, g.repoName)].join('\n');
  }
  return null;
}

const PROMPTS = [
  { name: 'detect_impact', description: 'Pre-commit impact summary of a set of changes.', arguments: [{ name: 'changes', description: 'JSON array of {path, before, after}', required: true }] },
  { name: 'generate_map', description: 'Architecture map of the repository as a Mermaid flowchart.', arguments: [] },
];

export interface McpServerOptions {
  /** The graph to answer from (null while indexing or when nothing is open). */
  graph: () => CodeGraph | null;
  /** File access for graph_rename with apply: true (the disk in the stdio launcher, the workspace in the app). */
  io?: FileIO;
  /** Contract registry of other repositories (the launcher reads .opendevv/contracts.json files). */
  registry?: () => any;
  name?: string;
  version?: string;
}

/** A transport-free MCP server over a code graph. */
export function createMcpServer(opts: McpServerOptions) {
  const tools = (g: CodeGraph): ToolDef[] => [
    ...graphAgentTools(g).map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema, run: (_g: CodeGraph, a: any) => t.run(a) })),
    ...EXTRA,
    {
      name: 'graph_rename',
      description: 'Rename a symbol everywhere the graph sees it (definition, calls, renders, heritage, imports). Plans by default; apply: true writes the files (lines that changed since the plan are left alone). Skips edits under minConfidence (default 0.6). Strings and comments are never touched.',
      inputSchema: S({ symbol: { type: 'string' }, newName: { type: 'string' }, apply: { type: 'boolean' }, minConfidence: { type: 'number' } }, ['symbol', 'newName']),
      run: async (g2: CodeGraph, a: any) => {
        const io = opts.io;
        const read = io ? (p: string) => io.read(p) : async (p: string) => (knowledgeOf(g2)?.texts.get(p) ?? Promise.reject(new Error('no text')));
        const plan = await planRename(g2, read, String(a.symbol), String(a.newName), { minConfidence: typeof a.minConfidence === 'number' ? a.minConfidence : 0.6, texts: knowledgeOf(g2)?.texts });
        if (!plan.ok) return renameText(plan);
        if (!Object.hasOwn(a, 'apply') || a.apply !== true) return renameText(plan) + '\nCall again with apply: true to write it.';
        if (!io) return renameText(plan) + '\nThis server has no write access; apply the edits above yourself.';
        return renameText(plan, await applyRename(plan, io));
      },
    },
    {
      name: 'graph_review',
      description: 'Graph review of a change: what it reaches beyond the diff, untested changed symbols, data flows from input to sinks, broken response shapes, contracts other repositories consume, stale docs. Input: changes [{path, status, before, after}] (before/after file texts, null when added/deleted).',
      inputSchema: S({ changes: { type: 'array', items: { type: 'object' } }, title: { type: 'string' } }, ['changes']),
      run: (g2: CodeGraph, a: any) => {
        const r = reviewChange(g2, knowledgeOf(g2), { changes: (a.changes || []) as ChangeInput[], title: a.title ? String(a.title) : '', registry: opts.registry ? opts.registry() : loadRegistry() });
        return r.markdown;
      },
    },
  ];
  const ok = (id: McpRequest['id'], result: any): McpResponse => ({ jsonrpc: '2.0', id: id ?? null, result });
  const err = (id: McpRequest['id'], code: number, message: string): McpResponse => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const needGraph = (): CodeGraph => {
    const g = opts.graph();
    if (!g || g.status !== 'ready') throw Object.assign(new Error(g && g.status === 'indexing' ? 'OpenDevv-Graph is still indexing the repository; try again in a moment.' : 'No indexed repository: open one in OpenDevv and turn OpenDevv-Graph on.'), { code: -32002 });
    return g;
  };
  async function handle(msg: McpRequest): Promise<McpResponse | null> {
    const notification = msg.id === undefined || msg.id === null;
    try {
      switch (msg.method) {
        case 'initialize':
          return ok(msg.id, {
            protocolVersion: (msg.params && msg.params.protocolVersion) || MCP_PROTOCOL,
            capabilities: { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false }, prompts: { listChanged: false } },
            serverInfo: { name: opts.name || 'opendevv-graph', version: opts.version || '1.0.0' },
            instructions: 'OpenDevv-Graph: a code knowledge graph of the repository. Start with graph_query for a concept, graph_context for a symbol, graph_impact before changing one, graph_path to connect two, graph_gql for precise patterns.',
          });
        case 'notifications/initialized':
        case 'notifications/cancelled':
          return null;
        case 'ping':
          return ok(msg.id, {});
        case 'tools/list': {
          const g = opts.graph();
          const list = g && g.status === 'ready' ? tools(g) : EXTRA;
          return ok(msg.id, { tools: list.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) });
        }
        case 'tools/call': {
          const g = needGraph();
          const name = String(msg.params && msg.params.name);
          const t = tools(g).find((x) => x.name === name);
          if (!t) return err(msg.id, -32602, `Unknown tool "${name}".`);
          const args = msg.params?.arguments || {};
          if (name === 'graph_rename' && Object.hasOwn(args, 'apply') && typeof args.apply !== 'boolean')
            return err(msg.id, -32602, 'graph_rename: apply must be a boolean.');
          try {
            const text = await t.run(g, args);
            return ok(msg.id, { content: [{ type: 'text', text: String(text) }], isError: false });
          } catch (e) {
            return ok(msg.id, { content: [{ type: 'text', text: `The tool failed: ${(e as Error).message || e}` }], isError: true });
          }
        }
        case 'resources/list':
          return ok(msg.id, { resources: RESOURCES });
        case 'resources/read': {
          const g = needGraph();
          const uri = String(msg.params && msg.params.uri);
          const text = readResource(g, uri);
          if (text == null) return err(msg.id, -32602, `Unknown resource "${uri}".`);
          return ok(msg.id, { contents: [{ uri, mimeType: (RESOURCES.find((r) => r.uri === uri) || { mimeType: 'text/plain' }).mimeType, text }] });
        }
        case 'prompts/list':
          return ok(msg.id, { prompts: PROMPTS });
        case 'prompts/get': {
          const g = needGraph();
          const name = String(msg.params && msg.params.name);
          if (name === 'generate_map') return ok(msg.id, { description: PROMPTS[1].description, messages: [{ role: 'user', content: { type: 'text', text: `Here is the architecture map of ${g.repoName}:\n\n\`\`\`mermaid\n${promptGenerateMap(g)}\n\`\`\`` } }] });
          if (name === 'detect_impact') {
            let changes: ChangeInput[] = [];
            try {
              changes = JSON.parse(String((msg.params && msg.params.arguments && msg.params.arguments.changes) || '[]'));
            } catch {
              return err(msg.id, -32602, 'detect_impact: "changes" must be a JSON array of {path, before, after}.');
            }
            return ok(msg.id, { description: PROMPTS[0].description, messages: [{ role: 'user', content: { type: 'text', text: promptDetectImpact(g, changes) } }] });
          }
          return err(msg.id, -32602, `Unknown prompt "${name}".`);
        }
        default:
          return notification ? null : err(msg.id, -32601, `Method not found: ${msg.method}`);
      }
    } catch (e) {
      const code = (e as any).code === -32002 ? -32002 : -32603;
      return notification ? null : err(msg.id, code, (e as Error).message || String(e));
    }
  }
  return { handle, toolNames: (g: CodeGraph) => tools(g).map((t) => t.name) };
}
