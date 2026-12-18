/**
 * OpenDevv-v0/engine/loop.ts
 *
 * The agent loop: one model call with tools, JSON calls for structured steps, wrap-up when a pass runs out of turns,
 * and the structured handoff that starts the next pass with a fresh context.
 */
import { parseJSON } from './json';
import { est, priceFor } from './models';
import type { Engine } from './Engine';
import { failureKind } from '../../protocol/src/errors';
import type { StoppedError, Usage } from '../../protocol/src/domain';
import { stripThinking } from '../../providers/src/clients/toolCalls';
import { modelProfile, toolResultLimit } from './context/profile';
import type { Held } from './context/nested';

/** Bookkeeping for one model-call attempt. Every attempt owns one, so swarm workers calling the model side by side
 * never mix up each other's file reads, evidence or retry decision. */
export interface CallState {
  /** Characters of tool output read in this attempt; the token estimate when a provider reports no usage. */
  readChars: number;
  /** "tool input → output" lines; json() hands the latest back when a reply does not parse. */
  observed: string[];
  /** Tool calls dispatched in this attempt. */
  tools: number;
  /** Of those, the calls to tools not marked read-only: once one ran, a retry could repeat a change. */
  writes: number;
  /** Set when another model call ran at the same time, so the global tool count also moved for other agents. */
  shared: boolean;
  /** The nested instruction files this attempt's conversation holds (context/nested.ts); set on first use otherwise. */
  held?: Held;
  /** Steps this attempt's tool calls counted, with those of the subagents they started. */
  steps: number;
  /** Puts back what this attempt's tool calls counted, run newest first when the attempt is retried: their steps, a
   * budget refusal, their repeat-guard counts and the call limits of capped tools (subagents, the evaluator). A
   * subagent's attempts that are not retried hand theirs to the call that started the subagent. */
  undo: Array<() => void>;
}

/** Adds to an attempt's undo list (CallState.undo): `put` gives back what a tool call counted, `steps` of them steps. */
export type Undo = (put: () => void, steps?: number) => void;

/** Gives back everything on an attempt's undo list, newest first, and empties it. */
const undoAll = (state: CallState) => {
  for (const put of state.undo.splice(0).reverse()) put();
};

/**
 * The most passes a builder's main loop gets (buildPasses), each a fresh context that resends the system prompt and the
 * handoff. A pass that runs out of model calls has made about one tool call for each, so ceil(stepBudget / maxCalls)
 * passes can spend the budget: the largest budget Settings offers, 300 steps, takes 22 passes at 14 calls a pass, and
 * the ceiling leaves 2 more. A step is a tool call, not a model call, so a pass can spend more steps (one model call
 * may run several tools side by side) or fewer (a pass that hands off early): the pass count cannot promise to spend
 * the budget. When the passes run out first while the builder still has work, loop() says so and the work counts as
 * unfinished (`budgeted`). Passes that do no work end the loop after two (IDLE_NOTE).
 */
export const MAX_BUILD_PASSES = 24;

/** Added to the handoff after a pass that said it would continue and called no tool; a second such pass ends the loop. */
const IDLE_NOTE = 'Your last pass called no tool, so nothing changed. Act now: call the tools for the first unfinished step.';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const loopMethods = {
  /* ---------------- model call with retry/backoff (rate limits are real: 15 calls/min on the built-in helper) */
  /**
   * @param tool_choice whether the model must call a tool (CompleteRequest.tool_choice), where the provider takes it
   * @param onText receives the assistant's text as each model reply brings it, before the call returns
   */
  async call(this: Engine, { agent, system, messages, tools, max_tokens, tool_choice, onText }: any) {
    const delays = [12, 25, 40, 60];
    // Older tool results past this share of the window go to the model as stubs (providers/src/clients/stubs.ts).
    const resultBudget = toolResultLimit(modelProfile(this.s));
    for (let attempt = 0; ; attempt++) {
      this.checkAbort();
      // A prompt sys() built goes with the run's instructions as they are now, nested files found since included.
      const built = !!this.prompts?.has(system);
      const prompt = built ? this.promptNow(system) : system;
      const parts = {
        system: est(prompt) - est(this.agentsMd),
        instructions: est(this.agentsMd),
        tools: est(JSON.stringify((tools || []).map((t: any) => [t.name, t.description, t.input_schema]))),
        history: est(JSON.stringify(messages)),
        files: 0,
      };
      // A retry restarts the entire provider loop. Do not replay an edit when a later request fails after tool
      // dispatch; rounds that only read can run again, as they changed nothing.
      const toolsBefore = this.toolCount || 0;
      const state: CallState = { readChars: 0, observed: [], tools: 0, writes: 0, shared: false, steps: 0, undo: [], held: this.instructionSet?.held(built) };
      const live = (this.live ||= new Set<CallState>());
      for (const other of live) other.shared = state.shared = true;
      live.add(state);
      (this.calls ||= {})[agent] = state;
      this.emit({ type: 'context', agent, parts });
      this.emit({ type: 'thinking', agent, on: true });
      // The tokens of the requests this call got answers for, as the client reports them after each one. A call that
      // returns counts its whole usage below; one that fails or is stopped after answered requests counts these in the
      // catch, as those requests were billed. A live run that hit its daily quota after 11 answered requests showed $0.
      let answered = null as Usage | null;
      try {
        const r = await this.client.complete({
          system: prompt,
          messages,
          tools,
          max_tokens,
          resultBudget,
          ...(tool_choice && { tool_choice }),
          signal: this.signal,
          onTool: (t?, input?, at?) => this.runTool(agent, t, input, { ...at, call: state }),
          onText: (t?) => {
            this.emit({ type: 'text', agent, text: t, interim: true });
            onText?.(t);
          },
          onWait: (seconds?, reason?) => this.emit({ type: 'wait', agent, seconds, reason }),
          onUsage: (u: Usage | null) => (answered = u),
        });
        this.emit({ type: 'thinking', agent, on: false });
        if (this.client.fallbackFrom && !this._fallbackNoted) {
          this._fallbackNoted = true;
          this.emit({
            type: 'text',
            agent: 'harness',
            text: `Model note: ${this.client.fallbackFrom} could not finish tool calls on this helper, so this run continues on ${this.client.model}. Cost meters use ${this.client.model} prices.`,
          });
        }
        this.usage.calls++;
        const in0 = this.usage.in;
        const out0 = this.usage.out;
        if (r.usage) {
          this.usage.in += r.usage.in;
          this.usage.out += r.usage.out;
        } else {
          this.usage.estimated = true;
          this.usage.in +=
            parts.system + parts.instructions + parts.tools + parts.history + Math.ceil(state.readChars / 4);
          this.usage.out += est(r.text) + 120;
        }
        // Price this call's tokens at this call's model and provider: the router can switch models between rounds,
        // and hosted engines and flat-fee plans cost nothing per token. Unknown prices are flagged, never guessed.
        const price = priceFor(this.client.model, this.client.kind);
        if (price) this.usage.cost += ((this.usage.in - in0) * price[0] + (this.usage.out - out0) * price[1]) / 1e6;
        else this.usage.unpriced = true;
        this.emit({ type: 'usage', ...this.usage });
        this.emit({
          type: 'context',
          agent,
          parts: { ...parts, files: Math.ceil(state.readChars / 4) },
          actual: r.lastInput || null,
        });
        return r;
      } catch (e) {
        this.emit({ type: 'thinking', agent, on: false });
        if (answered && (answered.in || answered.out)) {
          const price = priceFor(this.client.model, this.client.kind);
          this.usage.in += answered.in;
          this.usage.out += answered.out;
          if (price) this.usage.cost += (answered.in * price[0] + answered.out * price[1]) / 1e6;
          else this.usage.unpriced = true;
          this.emit({ type: 'usage', ...this.usage });
        }
        const kind = failureKind(e);
        if (this.signal.aborted || kind === 'cancelled') {
          const err: StoppedError = new Error('Run stopped by user');
          err.aborted = true;
          throw err;
        }
        const msg = String((e && e.message) || e);
        // A 429 the client already paused for and resent (clients/rateLimit.ts) is not waited on again here, and a
        // used-up quota or a 429 asking for more than a minute is final (failureKind says permanent). So while the API
        // keeps answering 429, the waits before the error reaches the user add up to at most 12 + 25 + 40 + 60 = 137 s
        // here (only after refusals that named no wait, which the client does not pause for) plus RATE_WAIT_BOUND,
        // 3 × 60 = 180 s, in the client's last attempt: 317 s. A server error after the client's pauses is a new failure
        // and gets this loop's retry; only when every attempt pairs three asked-for pauses with one do the waits reach
        // 5 × 180 + 137 = 1037 s, each shown as a wait row. tests/rate-limit.test.ts holds the loop to both bounds.
        // An attempt whose tool calls all only read can run again: a pass that explored before the API failed goes on
        // (tests/loop-retry.test.ts). When no other call ran alongside, every tool call since the attempt started
        // must be its own, so none went uncounted. The steps a retry gives back are work done twice, so a run gives
        // back at most its step budget: past that, an attempt that ran tools is not retried.
        const refunded = (this.refunded || 0) + state.steps;
        if (
          attempt < delays.length && !state.writes && (state.shared || (this.toolCount || 0) - toolsBefore === state.tools) && !e?.retried &&
          refunded <= (this.s?.stepBudget || 80) &&
          (kind === 'retryable' || (kind === 'unknown' &&
            /rate|429|too many|overload|529|503|502|timeout|network|failed to fetch/i.test(msg)))
        ) {
          this.emit({
            type: 'wait',
            agent,
            seconds: delays[attempt],
            reason: /rate|429|too many/i.test(msg) ? 'Rate limited by the model API' : msg.slice(0, 140),
          });
          // The model starts its turn again and makes the reads again as new calls, so the discarded ones give back
          // what they counted. Otherwise each replayed read costs a step again, the third gets the repeated-call note
          // and the fifth is refused as a loop (E_LOOP), a subagent spends its own call limit, and an attempt that ran
          // into the budget leaves the run marked as out of budget.
          this.refunded = refunded;
          undoAll(state);
          await this.sleep(delays[attempt] * 1000);
          continue;
        }
        throw e;
      } finally {
        live.delete(state);
        // A subagent's attempt that is not retried hands what it counted to the call that started the subagent, which
        // gives it back in turn if that call's attempt is retried.
        if (state.undo.length) this.subagents?.[agent]?.undo?.(() => undoAll(state), state.steps);
      }
    }
  },
  /** Ask for JSON; one repair attempt if the reply doesn't parse. */
  async json(this: Engine, agent?: any, system?: any, prompt?: any, { tools, max_tokens = 4000 }: any = {}) {
    const r = await this.call({ agent, system, messages: [{ role: 'user', content: prompt }], tools, max_tokens });
    try {
      return parseJSON(stripThinking(r.text));
    } catch {}
    // Second attempt without tools: hand back the evidence gathered so far and ask for the JSON only.
    const evidence = (this.calls?.[agent]?.observed || []).slice(-8).join('\n\n');
    const r2 = await this.call({
      agent,
      system,
      messages: [
        {
          role: 'user',
          content: `${prompt}${evidence ? `\n\nEvidence you already gathered with tools:\n${evidence.slice(0, 14000)}` : ''}\n\n${r.text ? `Your previous reply (not valid JSON):\n${r.text.slice(0, 3000)}\n\n` : ''}Do not call tools. Reply with ONLY the JSON object, no prose, no code fences. Escape double quotes inside strings and keep every string on one line.`,
        },
      ],
      // Long contracts and reviews can hit the limit; the repair attempt gets more room.
      max_tokens: Math.max(max_tokens, 6000),
    });
    try {
      return parseJSON(stripThinking(r2.text));
    } catch (e) {
      throw new Error(`${agent} did not return valid JSON: ${e.message}`);
    }
  },
  /** Tool turns ran out without a final message: one tool-less call so the user still gets a summary. */
  async wrapUp(this: Engine, agent?: any, system?: any, prompt?: any, last?: any, onText?: (text: string) => void) {
    const w = await this.call({
      agent,
      system,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${this.handoff(agent, last)}\n\nYour tool turns for this pass are used up. Do not call tools. In under 120 words, summarise what was built or changed and anything left to do.`,
        },
      ],
      max_tokens: 900,
    });
    const t = (w.text || '').replace(/\n?STATUS:\s*(DONE|CONTINUE)\s*$/i, '').trim();
    if (t) {
      this.emit({ type: 'text', agent, text: t });
      onText?.(t);
    }
    return t || last;
  },
  /**
   * Agent loop with context resets: each pass is a fresh conversation. When a pass ends without "STATUS: DONE"
   * while todos are still open, the next pass starts from a structured handoff (todos, changed files, last note).
   */
  /** @param onText receives the assistant's text as it arrives: each model reply's, then the summary of a wrap-up */
  async loop(this: Engine, { agent, system, prompt, history = [], tools, max_tokens = 12000, passes = 3, budgeted = false, onText }: any) {
    let messages = [...history, { role: 'user', content: prompt }];
    let text = '';
    // Passes in a row that said STATUS: CONTINUE and called no tool.
    let idle = 0;
    if (this.cutShort) delete this.cutShort[agent];
    for (let pass = 0; pass < passes; pass++) {
      // After a pass that only said it would continue, the next must call a tool where the provider can require one.
      const r = await this.call({ agent, system, messages, tools, max_tokens, onText, ...(idle && { tool_choice: 'required' }) });
      text = r.text || '';
      const clean = text.replace(/\n?STATUS:\s*(DONE|CONTINUE)\s*$/i, '').trim();
      if (clean) this.emit({ type: 'text', agent, text: clean });
      const list = this.todos[agent] || [];
      const open = list.filter((t: any) => t.status !== 'completed').length;
      const said = /STATUS:\s*DONE/i.test(text) ? 'done' : /STATUS:\s*CONTINUE/i.test(text) ? 'continue' : null;
      // This agent's own calls: the global count also moves for swarm workers running alongside.
      const worked = (this.calls?.[agent]?.tools || 0) > 0;
      // A pass that ran out of model calls was cut off while still calling tools. Only a todo list with every item
      // done says the work is finished; without a list nothing does. A live Solo run that kept no list was wrapped up
      // after its first pass, with "initialized the project structure" as its summary.
      const finished = list.length > 0 && !open;
      // A pass that says it will continue but calls no tool made no progress, and the next costs a model call and no
      // step. A model that plans first gets one such pass, and a handoff that tells it to act; a second in a row ends
      // the loop, unfinished. A model that only replied "STATUS: CONTINUE" used to run every pass this way.
      idle = said === 'continue' && !worked ? idle + 1 : 0;
      if (idle === 2) {
        (this.cutShort ||= {})[agent] = 'stalled';
        this.emit({ type: 'error', agent, message: `The ${agent} stopped: two passes in a row said they would continue but called no tool. The work counts as unfinished.` });
        return clean || text;
      }
      // `budgeted`: the passes were meant to last as long as the step budget (buildPasses). When they run out first while
      // the agent still has work (it says it will continue, or it was cut off mid-pass without a finished todo list),
      // the build used to end as if done.
      if (budgeted && pass === passes - 1 && !this.budgetHit && (said === 'continue' || (r.exhausted && !said && !finished))) {
        const budget = this.s.stepBudget || 80;
        const unused = budget - (this.held || 0) - (this.steps || 0);
        if (unused > 0) {
          (this.cutShort ||= {})[agent] = 'passes';
          this.emit({ type: 'error', agent, message: `Stopped after ${passes} passes; ${unused} of ${budget} steps unused. The ${agent} still had work to do, so the work counts as unfinished.` });
        }
      }
      if (r.exhausted && !said && (finished || pass === passes - 1 || this.budgetHit))
        return this.wrapUp(agent, system, prompt, clean, onText);
      if (said === 'done' || (!said && !r.exhausted && (!open || !worked)) || pass === passes - 1 || this.budgetHit)
        return clean || text;
      const handoff = this.handoff(agent, clean) + (idle ? `\n${IDLE_NOTE}` : '');
      this.emit({ type: 'handoff', agent, n: pass + 1, note: handoff });
      messages = [{ role: 'user', content: `${prompt}\n\n${handoff}` }];
    }
    return text;
  },
  /**
   * Passes for a builder's main loop, never fewer than `floor`. A pass ends when the client has made its `maxCalls`
   * model calls while the model still asks for tools, so ceil(stepBudget / maxCalls) passes can spend the whole step
   * budget: the budget set in Settings, not a pass count nobody sees, stops a model that is still working. Live Solo
   * and Lite runs stopped after 3 passes of 14 calls, with 42 to 44 of their 80 steps used and a todo still open.
   * Clients that make one model call per pass (runtimes) keep the floor. MAX_BUILD_PASSES caps the count; a loop given
   * these passes is `budgeted`, so it says when they run out before the budget does.
   */
  buildPasses(this: Engine, floor: number) {
    const per = Number(this.client?.maxCalls);
    return per > 1 ? Math.min(MAX_BUILD_PASSES, Math.max(floor, Math.ceil((this.s.stepBudget || 80) / per))) : floor;
  },
  handoff(this: Engine, agent?: any, last?: any) {
    const todos = (this.todos[agent] || [])
      .map((t: any) => `- [${t.status === 'completed' ? 'x' : t.status === 'in_progress' ? '~' : ' '}] ${t.content}`)
      .join('\n');
    const changed = this.ws
      .changes()
      .map((c) => `- ${c.status} ${c.path} (+${c.stats.add} −${c.stats.del})`)
      .join('\n');
    return `HANDOFF — context was reset; you are continuing the same task.\nTodo state:\n${todos || '(none)'}\nFiles changed so far:\n${changed || '(none)'}\nLast note from the previous pass:\n${(last || '(none)').slice(0, 1500)}\nRe-read files before editing them. Continue with the first unfinished todo.`;
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type LoopMethods = typeof loopMethods;
