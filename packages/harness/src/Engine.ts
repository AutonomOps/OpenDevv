/**
 * OpenDevv-v0/engine/Engine.ts
 *
 * The agent engine. One instance runs one request: it builds the model client, owns the abort controller, emits
 * events for the UI and dispatches to a strategy. Method groups live in sibling files and are mixed into the prototype:
 *   loop.ts      model calls, the agent loop, wrap-up and context-reset handoffs
 *   toolbelt.ts  tool definitions, permission gates and tool execution
 *   strategies/  plan, solo, harness (planner, contract, generator, evaluator), lite (builder and checks) and swarm
 *   verify/      the project's verify command and the fix rounds after a failed check
 */
import { makeClient } from '../../providers/src/clients/makeClient';
import { buildRules, wsHeader } from './rules';
import { contextLimit, instructionLimit, lineNumbers, modelProfile, smallModel, transcriptLimit } from './context/profile';
import { loadInstructions, type InstructionFile } from './context/instructions';
import { fitHistory, KEEP_SHARE, transcript } from './context/compaction';
import { stopJobs } from './tools/jobs';
import type { Workspace } from '../../workspaces/src/Workspace';
import { nativeProject } from '../../workspaces/src/sources';
import type { PreviewHost } from '../../workspaces/src/preview';
import type { StoppedError } from '../../protocol/src/domain';
import type {
  ApprovalAnswer,
  ApprovalRequest,
  EngineEvent,
  McpServer,
  ModelClient,
  NativeBridge,
  Settings,
} from '../../protocol/src/domain';
import { mixin } from '../../runtime/src/shared/mixin';
import { loopMethods, type CallState, type LoopMethods } from './loop';
import type { RepeatGuard } from './tools/validate';
import { toolbeltMethods, type ToolbeltMethods } from './toolbelt';
import { planMethods, type PlanMethods } from './strategies/plan';
import { soloMethods, type SoloMethods } from './strategies/solo';
import { harnessMethods, type HarnessMethods } from './strategies/harness';
import { swarmMethods, type SwarmMethods } from './strategies/swarm';
import { liteMethods, type LiteMethods } from './strategies/lite';
import { verifyMethods, type VerifyMethods, type VerifyState } from './verify/run';

export class Engine {
  declare s: Settings;
  declare ws: Workspace;
  declare preview: PreviewHost;
  declare mcp: McpServer[];
  declare emitFn: (e: EngineEvent) => void;
  declare approve: (req: ApprovalRequest) => Promise<ApprovalAnswer>;
  declare native: NativeBridge | null;
  declare client: ModelClient;
  declare ctrl: AbortController;
  declare usage: { in: number; out: number; calls: number; tools: number; cost: number; estimated: boolean; unpriced?: boolean };
  declare todos: Record<string, any>;
  declare approveAll: boolean;
  declare toolCount: number;
  declare mode: string;
  declare t0: number;
  declare agentsMd: string;
  declare instructionFiles: InstructionFile[];
  private preparedContext = '';
  /** The latest model call of each agent (loop.ts CallState), kept per agent because swarm workers run side by side. */
  declare calls?: Record<string, CallState>;
  /** Model calls in flight; a second one marks both as shared for the retry rule in loop.ts. */
  declare live?: Set<CallState>;
  /** Repeated identical tool calls in this run (tools/validate.ts RepeatGuard, used by runTool). */
  declare repeats?: RepeatGuard;
  /** Subagents started in this run (tools/subagent.ts), by name: the agent that started each one and the call id. */
  declare subagents?: Record<string, { parent: string; call: string }>;
  declare _fallbackNoted: boolean;
  declare budgetHit: boolean;
  /** Tool calls the step budget let through in this run (toolbelt.ts runTool); the calls it refused are not counted. */
  declare steps?: number;
  /** Steps of the budget held back for a phase still to come, such as the Harness evaluator's checks: the agents working
   * now are refused that many steps before the budget ends (strategies/harness.ts). */
  declare held?: number;
  /** What the held steps are kept for, worded for the budget notice: "the receipt". */
  declare heldFor?: string;
  /** The step limit the last budget notice was for (toolbelt.ts runTool): one notice for each limit reached. */
  declare budgetNoted?: number;
  /** Agents whose last loop (loop.ts) stopped with work left: 'stalled' after two passes in a row that said they would
   * continue and called no tool, 'passes' when a budgeted loop ran out of passes before the step budget. Solo and Lite
   * count either as unfinished. */
  declare cutShort?: Record<string, 'stalled' | 'passes'>;
  /** The workspace's project memory, where the verify loop stores lessons (context/memory.ts Memory); null without one. */
  declare memory: { add(kind: string, text: string, source?: string): unknown } | null;
  /** This run's verify loop (verify/run.ts), created on first use. */
  declare verifying?: VerifyState;

  /**
   * @param {object} o
   * @param {object} o.settings  provider, apiKey, model, customModel, maxRounds, threshold, stepBudget
   * @param {Workspace} o.ws
   * @param {PreviewHost} o.preview
   * @param {Array} o.mcp        connected MCP servers [{name, client, tools}]
   * @param {Function} o.emit    event sink for the UI
   * @param {Function} o.approve async (request) => 'yes' | 'all' | 'no'
   * @param {object} o.memory    project memory for verify lessons (optional)
   */
  constructor({ settings, ws, preview, mcp = [], emit, approve, native, memory = null }: any) {
    this.s = settings;
    this.ws = ws;
    this.preview = preview;
    // What the preview page reported before this run (a person's clicks, an earlier run's checks) is not this run's to
    // report: its preview tools report what comes after it starts (tools/previewReport.ts takeUnread).
    if (typeof preview?.seq === 'number') preview.reported = preview.seq;
    this.mcp = mcp;
    this.emitFn = emit;
    this.approve = approve;
    this.native = native;
    this.memory = memory;
    this.client = makeClient(settings, nativeProject(ws));
    this.ctrl = new AbortController();
    this.usage = { in: 0, out: 0, calls: 0, tools: 0, cost: 0, estimated: this.client.kind === 'builtin' };
    this.todos = {};
    this.approveAll = false;
    this.toolCount = 0;
  }
  emit(ev?: any) {
    try {
      this.emitFn({ at: Date.now(), ...ev });
    } catch (e) {
      console.error('[opendevv-v0] emit', e);
    }
  }
  get signal() {
    return this.ctrl.signal;
  }
  /** The small-model profile applies to this run (context/profile.ts): pruned tools, lean prompts, line numbers. */
  get small(): boolean {
    return smallModel(this.s);
  }
  stop() {
    this.ctrl.abort();
    this.emit({ type: 'status', text: 'Stopping…' });
  }
  checkAbort() {
    if (this.signal.aborted) {
      const e: StoppedError = new Error('Run stopped by user');
      e.aborted = true;
      throw e;
    }
  }
  sleep(ms?: any) {
    return new Promise((res, rej) => {
      const t = setTimeout(res, ms);
      this.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          rej(Object.assign(new Error('Run stopped by user'), { aborted: true }));
        },
        { once: true },
      );
    });
  }
  node(id?: any, state?: any, sub?: any) {
    this.emit({ type: 'node', id, state, sub });
  }

  /**
   * Project instructions: AGENTS.md and CLAUDE.md together, then .cursorrules and .github/copilot-instructions.md,
   * deduplicated and fitted to the model's window. Each file's name and sizes stay on the engine for the context
   * inspector.
   */
  async instructions() {
    const { text, files } = await loadInstructions(this.ws, instructionLimit(modelProfile(this.s)));
    this.instructionFiles = files;
    return text;
  }

  /** Public entry. Returns { text } with the final summary. */
  async run({ prompt, strategy = 'solo', mode = 'ask', history = [], context = '' }: any) {
    this.mode = mode;
    this.t0 = Date.now();
    // Keep the project's full existing allowance. Appending before wsHeader clips
    // long instructions used to silently discard some or all of the prepared text.
    const profile = modelProfile(this.s);
    this.agentsMd = await this.instructions();
    if (this.instructionFiles.length) this.emit({ type: 'instructions', files: this.instructionFiles });
    this.preparedContext = context.slice(0, contextLimit(profile));
    // A small window cannot hold eight long messages beside the system prompt and tools; the newest turns stay.
    history = fitHistory(history, Math.floor(profile.window * KEEP_SHARE));
    try {
      if (mode === 'plan') return await this.runPlan(prompt, history);
      if (strategy === 'harness') return await this.runHarness(prompt, history);
      if (strategy === 'swarm') return await this.runSwarm(prompt, history);
      if (strategy === 'lite') return await this.runLite(prompt, history);
      return await this.runSolo(prompt, history);
    } finally {
      stopJobs(this);
      this.emit({ type: 'usage', ...this.usage });
    }
  }

  sys(role?: any, extra = '') {
    const guidance = this.preparedContext ? '\n\n' + this.preparedContext : '';
    return `You are OpenDevv, ${role}, running inside a coding harness that shows every step to the user. You change the workspace only through tools.\n\n${wsHeader(this.ws, this.agentsMd)}${guidance}\n\n${extra}`;
  }

  /** The house rules for an agent that edits files, fitted to the small-model profile (rules.ts). */
  rules(extra = '') {
    return buildRules(this.ws, extra, { small: this.small, numbered: lineNumbers(this.s) });
  }

  /** /compact — summarise a long session into one message (keeps the next run's context small). */
  async compact(history?: any) {
    const r = await this.call({
      agent: 'builder',
      system:
        'Summarise this coding session for a fresh agent: goal, decisions, files changed, open issues. Under 250 words.',
      messages: [
        {
          role: 'user',
          // The newest text wins when the session is longer than the model can read in one call.
          content: transcript(history, transcriptLimit(modelProfile(this.s))),
        },
      ],
      max_tokens: 1200,
    });
    return r.text;
  }
}

// The Engine method groups declared in sibling files, typed onto the instance and installed on the prototype.
export interface Engine extends LoopMethods, ToolbeltMethods, PlanMethods, SoloMethods, HarnessMethods, SwarmMethods, LiteMethods, VerifyMethods {}
mixin(Engine, loopMethods, toolbeltMethods, planMethods, soloMethods, harnessMethods, swarmMethods, liteMethods, verifyMethods);
