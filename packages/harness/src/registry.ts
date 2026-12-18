/**
 * OpenDevv-v0/engine/registry.ts
 *
 * The typed tool registry. Each tool is one entry: its name, input schema, whether it only reads, its kind (the group
 * it belongs to) and the function that runs it. Engine.tools() fills a fresh registry for every tool set, in a fixed
 * order, and offers the entries in that order; tests/tool-belt.test.ts holds every belt to a snapshot.
 */
import type { AgentTool } from './tools';

/**
 * What a tool does. `read` and `search` look at files, `edit` changes them, `git` reads the session's history, `plan`
 * keeps the todo list, `ask` asks the person, `agent` starts a subagent, `shell` runs commands and jobs on the host,
 * `web` fetches pages, `preview` drives the live preview, `mcp` and `graph` come from MCP servers and OpenDevv-Graph.
 */
export type ToolKind = 'read' | 'search' | 'edit' | 'git' | 'plan' | 'ask' | 'agent' | 'shell' | 'web' | 'preview' | 'mcp' | 'graph';

export const TOOL_KINDS: readonly ToolKind[] = ['read', 'search', 'edit', 'git', 'plan', 'ask', 'agent', 'shell', 'web', 'preview', 'mcp', 'graph'];

/** A registered tool: the tool the engine runs, with its kind required. */
export type ToolSpec = AgentTool & { kind: ToolKind };

/** The function that runs a tool, as a wrapper receives it. */
export type ToolRun = AgentTool['run'];

/** Builds one tool definition, checked against ToolSpec where it is written. */
export const defineTool = <T extends ToolSpec>(spec: T): T => spec;

/**
 * The tools of one tool set, in the order they were added. A name added twice keeps both entries, as the inline list
 * did: get() and wrap() find the first. Providers refuse duplicate names, and MCP tool names are kept unique where the
 * servers are read (mcp/records.ts runServers).
 */
export class ToolRegistry {
  readonly #tools: ToolSpec[] = [];

  /** Adds tools in order. A falsy entry is a tool this host or tool set does not offer, and is skipped. */
  add(...tools: (ToolSpec | null | undefined | false)[]): this {
    for (const tool of tools) {
      if (!tool) continue;
      if (!tool.name || typeof tool.run !== 'function') throw new Error('A tool needs a name and a run function.');
      if (!(TOOL_KINDS as readonly string[]).includes(tool.kind)) throw new Error(`Tool ${tool.name} has no known kind: ${String(tool.kind)}.`);
      this.#tools.push(tool);
    }
    return this;
  }

  get(name: string): ToolSpec | undefined {
    return this.#tools.find((t) => t.name === name);
  }

  has(name: string): boolean {
    return !!this.get(name);
  }

  /** The tools of the given kinds, in order. */
  ofKind(...kinds: ToolKind[]): ToolSpec[] {
    return this.#tools.filter((t) => kinds.includes(t.kind));
  }

  /** Replaces the run function of the named tool with one built around it; a missing tool is left alone. */
  wrap(name: string, around: (run: ToolRun) => ToolRun): this {
    const tool = this.get(name);
    if (tool) tool.run = around(tool.run);
    return this;
  }

  /** Every tool, in the order added: a new array each time, so a caller can change it without touching the registry. */
  list(): ToolSpec[] {
    return [...this.#tools];
  }

  get size(): number {
    return this.#tools.length;
  }
}
