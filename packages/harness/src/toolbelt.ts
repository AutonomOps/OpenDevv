/**
 * OpenDevv-v0/engine/toolbelt.ts
 *
 * The tool belt and its permission gates. Plan mode exposes read-only tools; Ask mode routes every write through an
 * approval; Auto mode applies edits but still asks before shell commands and non-read-only MCP tools. The tools
 * themselves are defined in tools/ and offered through the registry (registry.ts).
 */
import { normPath } from '../../workspaces/src/paths';
import { nativeProject } from '../../workspaces/src/sources';
import type { Engine } from './Engine';
import type { ApprovalAnswer } from '../../protocol/src/domain';
import type { CallState, Undo } from './loop';
import { checkInput, coerceInput, RepeatGuard } from './tools/validate';
import { ToolRegistry } from './registry';
import { hostTools, workspaceTools } from './tools';
import { coreTools } from './tools/core';
import { previewTools } from './tools/preview';
import { writeTools } from './tools/write';
import { runCommandTool } from './tools/command';
import { mcpTools } from './tools/mcpTools';
import { addGraphTools } from './tools/graphTools';
import { jobTools } from './tools/jobs';
import { askUserTool } from './tools/ask';
import { subagentTool } from './tools/subagent';
import { webTools } from './tools/web';
import { fitTools, lineNumbers, type ToolPhase } from './context/profile';
import { byteLength, inputFacts } from './tools/meta';
import { unmarked } from '../../providers/src/clients/toolCalls';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const toolbeltMethods = {
  /* ---------------- tools */
  /** @param at where the call came from: its model response (batch, seq) and the model call's state (call) */
  async runTool(this: Engine, agent?: any, tool?: any, input?: any, at: { batch?: string; seq?: number; call?: CallState } = {}) {
    this.checkAbort();
    // A tool can refuse a call before it counts toward the step budget: a subagent past its own limit.
    const refused = tool?.refuse?.();
    if (refused) throw new Error(refused);
    const id = 't' + ++this.toolCount + '_' + Math.random().toString(36).slice(2, 6);
    const t0 = Date.now();
    this.usage.tools++;
    const call = at.call;
    if (call) {
      call.tools++;
      if (tool?.readOnly !== true) call.writes++;
    }
    // A retried model call discards this call and gives back what it counted: its step, a budget refusal, its
    // repeat-guard count and the limits of capped tools, which add their own through `undo` (loop.ts call()).
    const keep: Undo | undefined =
      call &&
      ((put, steps = 0) => {
        call.undo.push(put);
        call.steps += steps;
      });
    // Only the calls the budget lets through count as steps, so refused ones cannot use up steps held back for a later
    // phase: the Harness keeps its evaluator's checks and its receipt's write out of the generator's reach.
    const budget = this.s.stepBudget || 80;
    const held = this.held || 0;
    if ((this.steps || 0) >= budget - held) {
      const hit = this.budgetHit;
      const noted = this.budgetNoted;
      keep?.(() => {
        this.budgetHit = hit;
        this.budgetNoted = noted;
      });
      this.budgetHit = true;
      // One notice for each limit reached: a model that calls again after the refusal does not repeat it, and a phase's
      // share ending (the Harness generator's) is not reported as the whole budget.
      if (this.budgetNoted !== budget - held) {
        this.budgetNoted = budget - held;
        const used = this.steps || 0;
        const message = held
          ? `Step budget: this phase's share is used up (${used} of ${budget} tool calls), so the agent was told to wrap up. ${held === 1 ? 'The last one is' : `The last ${held} are`} kept for ${this.heldFor || 'the phases still to come'}.`
          : `Step budget reached (${budget} tool calls). The agent was told to wrap up. Raise it in Settings for longer runs.`;
        this.emit({ type: 'budget', agent, limit: budget, used, held, message });
      }
      throw new Error('Step budget exhausted. Stop calling tools and write your final summary now.');
    }
    this.steps = (this.steps || 0) + 1;
    keep?.(() => (this.steps = Math.max(0, (this.steps || 0) - 1)), 1);
    // The call's place in the execution graph: its model response (one batch per call when the client reports none),
    // its position in that response and the agent that made it. A subagent's calls hang under the call that started it.
    const sub = this.subagents?.[agent];
    const place = { batch: at.batch ?? id, seq: at.seq ?? 0, parent: sub ? sub.parent : agent, ...(sub && { via: sub.call }) };
    this.emit({ type: 'tool', id, agent, name: tool.name, input, state: 'running', ...place });
    const repeats = (this.repeats ||= new RepeatGuard());
    // Near misses such as "5" for a number are repaired first, so they neither fail the check nor count as new calls.
    const ready: any = coerceInput(tool.input_schema, input);
    const key = JSON.stringify([agent, tool.name, ready, this.ws?.revision]);
    keep?.(repeats.keep(key));
    try {
      // Refused calls go back to the model through the usual error path: a loop first, then input that does not fit.
      const looping = repeats.before(key, tool.name);
      if (looping) throw Object.assign(new Error(looping), { looping: true });
      const invalid = checkInput(tool.input_schema, ready);
      if (invalid) throw new Error(invalid);
      const res = await tool.run(ready, agent, { id, ...(keep && { undo: keep }) });
      this.checkAbort();
      const out =
        res && typeof res === 'object' && 'output' in res
          ? res
          : { output: typeof res === 'string' ? res : JSON.stringify(res) };
      // Instruction files of the folders this call touched that its conversation has not seen (context/nested.ts).
      const guide = await this.folderInstructions(ready, out, at.call);
      if (at.call) {
        at.call.readChars += String(out.output).length + guide.length;
        at.call.observed.push(
          `${tool.name} ${JSON.stringify(input).slice(0, 200)} → ${unmarked(String(out.output).slice(0, 1200))}`,
        );
      }
      const note = repeats.after(key, String(out.output));
      this.emit({
        type: 'tool',
        id,
        agent,
        name: tool.name,
        input,
        state: 'done',
        // The repeat note is for the model; the card shows the tool's own output, which check_preview's parses as JSON.
        output: String(out.output).slice(0, 4000),
        diff: out.diff,
        // The call's own facts (path, command, URL, pattern) and the size of its output; the tool's meta wins.
        meta: { ...inputFacts(input), bytes: byteLength(String(out.output)), ...out.meta },
        ms: Date.now() - t0,
        ...place,
      });
      // A result stops at 60,000 characters, and a client may cut it there again: instruction files sent with a long
      // result take their room from the output, so they are never cut off. A copy of their marker in the output is
      // replaced, so what a tool returned cannot pose as instruction files.
      const room = guide ? Math.max(0, 60000 - note.length - guide.length) : 60000;
      const text = unmarked(String(out.output).slice(0, room)) + note + guide;
      // Images (view_image, MCP results) go back beside the text; the model client sends them as image parts. The
      // instruction files travel as data too (toolCalls.ts withGuide), so a stub of this result keeps exactly them.
      const extra = guide ? { guide } : null;
      if (out.images?.length) return { text, images: out.images, ...extra };
      return extra ? { text, ...extra } : text;
    } catch (e) {
      if (e.aborted || this.signal.aborted) throw e;
      if (!e.looping && e instanceof Error) e.message = unmarked(e.message) + repeats.after(key, e.message);
      this.emit({
        type: 'tool',
        id,
        agent,
        name: tool.name,
        input,
        state: e.rejected ? 'rejected' : 'failed',
        output: String(e.message || e),
        meta: { ...inputFacts(input), ...(e?.meta && typeof e.meta === 'object' ? e.meta : {}) },
        ms: Date.now() - t0,
        ...place,
      });
      throw e;
    }
  },
  /** Shows a request to the user (an approval, or an ask_user question) and waits for the answer or a stop. */
  async waitForUser(this: Engine, agent?: any, req?: any): Promise<ApprovalAnswer> {
    this.emit({ type: 'node-wait', agent, on: true });
    this.checkAbort();
    let onAbort: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => reject(Object.assign(new Error('Run stopped by user'), { aborted: true }));
      this.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const ans = await Promise.race([this.approve({ agent, ...req }), cancelled]);
      this.checkAbort();
      return ans;
    } finally {
      this.signal.removeEventListener('abort', onAbort!);
      this.emit({ type: 'node-wait', agent, on: false });
    }
  },
  async gate(this: Engine, agent?: any, req?: any) {
    this.checkAbort();
    if (this.mode === 'plan') throw new Error('Plan mode is read-only. Describe the change in your plan instead.');
    const command = req.tool === 'run_command' || req.tool === 'mcp';
    if (this.mode === 'auto' && !command) return;
    if (this.approveAll && !command) return;
    const ans = await this.waitForUser(agent, req);
    if (ans === 'all' && !command) this.approveAll = true;
    if (ans !== 'yes' && ans !== 'all')
      throw Object.assign(
        new Error('The user rejected this change. Do not retry it as-is; adjust the approach or explain.'),
        { rejected: true },
      );
  },
  /**
   * The tools for one run, from a fresh registry (registry.ts) filled in a fixed order: the model sees them in that
   * order (tests/tool-belt.test.ts).
   * @param access 'read' | 'write'; @param owns optional file ownership list for swarm workers
   * @param phase the small-model profile's phase; read access explores, QA verifies, write access edits
   */
  tools(this: Engine, access = 'write', { owns = null, qa = false, phase }: { owns?: any; qa?: boolean; phase?: ToolPhase } = {}) {
    // Opt-in line numbers ("  12│text") let a model address lines and hunks exactly; the small-model profile turns them on.
    const numbered = lineNumbers(this.s);
    const guard = (p?: any) => {
      if (!owns) return;
      const ok = owns.some((o: any) => p === normPath(o) || p.startsWith(normPath(o) + '/'));
      if (!ok) throw new Error(`Ownership violation: ${p} belongs to another worker. You own: ${owns.join(', ')}`);
    };
    const reg = new ToolRegistry().add(...coreTools(this, numbered));
    if (this.s.askUser === true) reg.add(askUserTool(this));
    reg.add(...workspaceTools(this, access, { owns, qa, guard }), ...hostTools(this), subagentTool(this), ...previewTools(this));
    if (access === 'write' && !qa) {
      const project = nativeProject(this.ws);
      reg.add(...writeTools({ self: this, guard }), runCommandTool(this, project), ...jobTools(this, project), ...webTools(this));
    }
    reg.add(...mcpTools(this, access));
    addGraphTools(reg, this, access, { qa, guard });
    const T = reg.list();
    // Small-model profile: only the tools this phase needs, with short descriptions (context/profile.ts).
    if (!this.small) return T;
    return fitTools(T, phase || (qa ? 'verify' : access === 'write' ? 'edit' : 'explore'));
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type ToolbeltMethods = typeof toolbeltMethods;
