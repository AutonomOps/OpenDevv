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
import type { StoppedError } from '../../protocol/src/domain';
import { stripThinking } from '../../providers/src/clients/toolCalls';

/** Bookkeeping for one model-call attempt. Every attempt owns one, so swarm workers calling the model side by side
 * never mix up each other's file reads, evidence or retry decision. */
export interface CallState {
  /** Characters of tool output read in this attempt; the token estimate when a provider reports no usage. */
  readChars: number;
  /** "tool input → output" lines; json() hands the latest back when a reply does not parse. */
  observed: string[];
  /** Tool calls dispatched in this attempt. */
  tools: number;
  /** Set when another model call ran at the same time, so the global tool count also moved for other agents. */
  shared: boolean;
}

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const loopMethods = {
  /* ---------------- model call with retry/backoff (rate limits are real: 15 calls/min on the built-in helper) */
  async call(this: Engine, { agent, system, messages, tools, max_tokens }: any) {
    const delays = [12, 25, 40, 60];
    for (let attempt = 0; ; attempt++) {
      this.checkAbort();
      const parts = {
        system: est(system) - est(this.agentsMd),
        instructions: est(this.agentsMd),
        tools: est(JSON.stringify((tools || []).map((t: any) => [t.name, t.description, t.input_schema]))),
        history: est(JSON.stringify(messages)),
        files: 0,
      };
      // A retry restarts the entire provider loop. Do not replay an edit
      // when a later request fails after tool dispatch.
      const toolsBefore = this.toolCount;
      const state: CallState = { readChars: 0, observed: [], tools: 0, shared: false };
      const live = (this.live ||= new Set<CallState>());
      for (const other of live) other.shared = state.shared = true;
      live.add(state);
      (this.calls ||= {})[agent] = state;
      this.emit({ type: 'context', agent, parts });
      this.emit({ type: 'thinking', agent, on: true });
      try {
        const r = await this.client.complete({
          system,
          messages,
          tools,
          max_tokens,
          signal: this.signal,
          onTool: (t?, input?, at?) => this.runTool(agent, t, input, { ...at, call: state }),
          onText: (t?) => this.emit({ type: 'text', agent, text: t, interim: true }),
          onWait: (seconds?, reason?) => this.emit({ type: 'wait', agent, seconds, reason }),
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
        if (
          attempt < delays.length && !state.tools && (state.shared || this.toolCount === toolsBefore) && !e?.retried &&
          (kind === 'retryable' || (kind === 'unknown' &&
            /rate|429|too many|overload|529|503|502|timeout|network|failed to fetch/i.test(msg)))
        ) {
          this.emit({
            type: 'wait',
            agent,
            seconds: delays[attempt],
            reason: /rate|429|too many/i.test(msg) ? 'Rate limited by the model API' : msg.slice(0, 140),
          });
          await this.sleep(delays[attempt] * 1000);
          continue;
        }
        throw e;
      } finally {
        live.delete(state);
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
  async wrapUp(this: Engine, agent?: any, system?: any, prompt?: any, last?: any) {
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
    if (t) this.emit({ type: 'text', agent, text: t });
    return t || last;
  },
  /**
   * Agent loop with context resets: each pass is a fresh conversation. When a pass ends without "STATUS: DONE"
   * while todos are still open, the next pass starts from a structured handoff (todos, changed files, last note).
   */
  async loop(this: Engine, { agent, system, prompt, history = [], tools, max_tokens = 12000, passes = 3 }: any) {
    let messages = [...history, { role: 'user', content: prompt }];
    let text = '';
    for (let pass = 0; pass < passes; pass++) {
      const r = await this.call({ agent, system, messages, tools, max_tokens });
      text = r.text || '';
      const clean = text.replace(/\n?STATUS:\s*(DONE|CONTINUE)\s*$/i, '').trim();
      if (clean) this.emit({ type: 'text', agent, text: clean });
      const open = (this.todos[agent] || []).filter((t: any) => t.status !== 'completed').length;
      const said = /STATUS:\s*DONE/i.test(text) ? 'done' : /STATUS:\s*CONTINUE/i.test(text) ? 'continue' : null;
      // This agent's own calls: the global count also moves for swarm workers running alongside.
      const worked = (this.calls?.[agent]?.tools || 0) > 0;
      if (r.exhausted && !said && (!open || pass === passes - 1 || this.budgetHit))
        return this.wrapUp(agent, system, prompt, clean);
      if (said === 'done' || (!said && !r.exhausted && (!open || !worked)) || pass === passes - 1 || this.budgetHit)
        return clean || text;
      const handoff = this.handoff(agent, clean);
      this.emit({ type: 'handoff', agent, n: pass + 1, note: handoff });
      messages = [{ role: 'user', content: `${prompt}\n\n${handoff}` }];
    }
    return text;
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
