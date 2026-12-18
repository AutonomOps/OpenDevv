/**
 * OpenDevv-v0/engine/tools/index.ts
 *
 * Workspace tools that need no shell: find files (glob, tree), search contents (grep), change files precisely
 * (multi_edit, apply_patch, notebook_edit) and review this session's changes (git_status, git_diff). They use only
 * the Workspace interface, so they work in every host. Write tools follow write_file's rules: the swarm ownership
 * guard first, then one approval gate per file, then the write.
 */
import type { Engine } from '../Engine';
import type { ToolImage } from '../../../protocol/src/domain';
import type { ToolKind, ToolSpec } from '../registry';
import { globTool } from './glob';
import { treeTool } from './tree';
import { grepTool } from './grep';
import { multiEditTool } from './edits';
import { applyPatchTool } from './patch';
import { gitDiffTool, gitLogTool, gitStatusTool } from './git';
import { notebookEditTool } from './notebook';
import { viewImageTool } from './image';

export { numberLines } from './edits';

/** What a tool factory needs: the engine (workspace, approval gate, abort signal) and the ownership guard. */
export interface ToolContext {
  self: Engine;
  /** Throws when a swarm worker touches a path it does not own; a no-op outside swarm runs. */
  guard: (path: string) => void;
}

/** The single-file diff a write tool returns for the tool card (same shape as write_file's). */
export interface ToolDiff {
  path: string;
  before: string | null;
  after: string | null;
}

/** A tool as the engine runs it. `readOnly` marks tools that never change files; `kind` is its group (registry.ts). */
export interface AgentTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  readOnly?: boolean;
  kind?: ToolKind;
  /** `call.id` is the tool event's id, for tools that start work of their own (subagent). `images` go to the model
   * beside the output (view_image, MCP results). */
  run: (
    input: any,
    agent?: any,
    call?: { id: string },
  ) => Promise<string | { output: string; diff?: ToolDiff; meta?: Record<string, unknown>; images?: ToolImage[] }>;
}

/**
 * The tools added to every tool set. Read-only tools are always present; the write tools only for write access
 * outside QA, exactly like write_file and edit_file.
 */
export function workspaceTools(
  self: Engine,
  access = 'write',
  { qa = false, guard }: { owns?: unknown; qa?: boolean; guard: (path: string) => void },
): ToolSpec[] {
  const ctx: ToolContext = { self, guard };
  const list = [globTool(ctx), treeTool(ctx), grepTool(ctx), gitStatusTool(ctx), gitDiffTool(ctx)];
  if (access === 'write' && !qa) list.push(multiEditTool(ctx), applyPatchTool(ctx), notebookEditTool(ctx));
  return list;
}

/** Read-only tools that go through the desktop app or the companion. git_log is left out where it cannot run;
 * view_image stays and says why, so the model does not guess at an image it cannot see. */
export function hostTools(self: Engine): ToolSpec[] {
  return [gitLogTool(self), viewImageTool(self)].filter((t): t is ToolSpec => !!t);
}
