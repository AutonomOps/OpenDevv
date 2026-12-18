/**
 * OpenDevv-v0/engine/clients/anthropic.ts
 *
 * Anthropic Messages API with the user's key. Runs its own tool loop so every intermediate step is visible. Images a
 * tool returns (view_image) go inside its tool_result. Old results past the request's budget go as stubs (stubs.ts).
 */
import type { ModelClient, ToolImage } from '../../../protocol/src/domain';
import { xfetch } from '../../../workspaces/src/net';
import { ProviderError } from '../../../protocol/src/errors';
import { pauseForRateLimit, quotaError, quotaReason } from './rateLimit';
import {
  CHOICE_REFUSED, batchId, dropImages, isImageReply, nextToolChoice, replyText, runToolCalls, unknownToolText, uniqueToolCalls,
  withGuide,
} from './toolCalls';
import { readOnlyTools, stubOldResults } from './stubs';

const imageBlock = (i: ToolImage) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } });

/** Direct Messages API with the user's key; our own tool loop so every intermediate thought is visible. A request
 * reserved for one provider call (`singleAttempt`) is not paused and sent again when it is rate limited. */
export function anthropicClient(apiKey?: any, model?: any, maxSteps = 14, opts: { singleAttempt?: boolean } = {}): ModelClient {
  return {
    kind: 'anthropic',
    model,
    maxCalls: maxSteps,
    async complete({ system, messages, tools, max_tokens, onTool, onText, onWait, onUsage, resultBudget, signal, tool_choice }: any) {
      if (!apiKey) throw new Error('No Anthropic API key set. Open Settings → Model.');
      const msgs = messages.slice();
      // Stubs of old results offer to run a tool again only when it just reads (stubs.ts).
      const readOnly = readOnlyTools(tools);
      let usage: { in: number; out: number } | null = { in: 0, out: 0 };
      let text = '';
      // Rate-limit pauses for the current step (clients/rateLimit.ts); a step that gets an answer starts again from zero.
      let waits = 0;
      // tool_choice holds until a reply calls a tool; a refusal of it sends the step again without it.
      let called = false;
      let choosing = true;
      for (let step = 0; step < maxSteps; step++) {
        // msgs keeps every result whole; the oldest past the budget go as stubs in this request.
        const body: Record<string, any> = { model, max_tokens: max_tokens || 4096, system, messages: stubOldResults(msgs, resultBudget, messages.length, readOnly) };
        if (tools && tools.length)
          body.tools = tools.map(({ name, description, input_schema }: any) => ({ name, description, input_schema }));
        const choice = choosing ? nextToolChoice(tool_choice, called, (tools || []).map((t: any) => t.name)) : undefined;
        if (choice)
          body.tool_choice = choice === 'required' ? { type: 'any' } : choice === 'none' ? { type: 'none' } : { type: 'tool', name: choice.name };
        const r = await xfetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify(body),
        });
        if (!r.ok) {
          const t = await r.text();
          const spent = quotaReason(r.status, t);
          if (spent) throw quotaError('Anthropic', r.status, spent);
          // Rate limited: send the same step again after the pause the API asks for (retry-after).
          if (await pauseForRateLimit(r.status, r.headers, t, { label: 'Anthropic', waits, singleAttempt: opts.singleAttempt, signal, onWait })) {
            waits++;
            step--;
            continue;
          }
          // An image the API refuses (too large, too many pixels): send the step again with a note in its place.
          if ((r.status === 400 || r.status === 413) && dropImages(msgs)) {
            step--;
            continue;
          }
          if (r.status === 400 && body.tool_choice && CHOICE_REFUSED.test(t)) {
            choosing = false;
            step--;
            continue;
          }
          // A 429 after this step's pauses: the engine does not wait on top. Any other failure keeps its retries.
          throw new ProviderError(r.status, `Anthropic API ${r.status}: ${t.slice(0, 240)}`, { retried: r.status === 429 && waits > 0 });
        }
        const j = await r.json();
        waits = 0;
        // A partial count would understate the cost of the entire tool loop.
        const input = j.usage?.input_tokens, output = j.usage?.output_tokens;
        if (usage && Number.isSafeInteger(input) && input >= 0 && Number.isSafeInteger(output) && output >= 0) {
          usage.in += input;
          usage.out += output;
        } else usage = null;
        onUsage?.(usage && { ...usage });
        const said = j.content
          .filter((c: any) => c.type === 'text')
          .map((c: any) => c.text)
          .join('\n')
          .trim();
        if (said) {
          text = said;
          onText && onText(said);
        }
        const content = uniqueToolCalls(j.content, (c: any) => c.type === 'tool_use' ? c.id : undefined);
        const uses = content.filter((c: any) => c.type === 'tool_use');
        if (uses.length) called = true;
        if (j.stop_reason !== 'tool_use' || !uses.length)
          return { text, usage, lastInput: j.usage && j.usage.input_tokens };
        msgs.push({ role: 'assistant', content });
        const list = tools || [];
        const batch = batchId();
        const find = (u: any) => list.find((t: any) => t.name === u.name);
        // Read-only calls run side by side, every other call alone and in order; results keep the call order.
        const results = await runToolCalls(uses, (u: any) => find(u)?.readOnly === true, async (u: any, seq: number) => {
          let out;
          let isErr = false;
          try {
            out = await onTool(
              find(u) || {
                name: u.name,
                run: async () => {
                  throw new Error(unknownToolText(u.name, list.map((t: any) => t.name)));
                },
              },
              u.input || {},
              { batch, seq },
            );
          } catch (e) {
            out = String((e && e.message) || e);
            isErr = true;
          }
          const said = replyText(out).slice(0, 60000);
          return withGuide({
            type: 'tool_result',
            tool_use_id: u.id,
            content: isImageReply(out) ? [{ type: 'text', text: said }, ...out.images.map(imageBlock)] : said,
            is_error: isErr,
          }, out);
        }, signal);
        msgs.push({ role: 'user', content: results });
      }
      return { text: text || '', usage, exhausted: true };
    },
  };
}
