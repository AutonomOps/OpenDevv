/**
 * OpenDevv-v0/engine/mcp.ts
 *
 * Compatibility entry point for the MCP client, which lives in ./mcp/: protocol.ts (pinned revision and framing),
 * http.ts and stdio.ts (transports), client.ts (negotiation, tools, results, health) and records.ts (stored servers,
 * workspace settings, tool names and trust).
 */
export { McpClient, headerParams, isReadOnlyMcpTool, renderToolResult, toolReply } from './mcp/client';
export type { McpClientOptions, McpContent, McpToolResult } from './mcp/client';
export { MCP_LEGACY_VERSIONS, MCP_PROTOCOL_VERSION, McpError } from './mcp/protocol';
export { wrapUntrusted } from './mcp/records';
