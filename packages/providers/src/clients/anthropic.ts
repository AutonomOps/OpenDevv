/**
 * OpenDevv-v0/engine/clients/anthropic.ts
 *
 * Anthropic Messages API with the user's key. Runs its own tool loop so every intermediate step is visible.
 */
import type { ModelClient } from '../../../protocol/src/domain';
import { xfetch } from '../../../workspaces/src/net';
import { ProviderError } from '../../../protocol/src/errors';
import { uniqueToolCalls } from './toolCalls';

/** Direct Messages API with the user's key; our own tool loop so every intermediate thought is visible. */
export function anthropicClient(apiKey?: any, model?: any, maxSteps = 14): ModelClient {
  return {
    kind: 'anthropic',
    model,
    maxCalls: maxSteps,
    async complete({ system, messages, tools, max_tokens, onTool, onText, signal }: any) {
      if (!apiKey) throw new Error('No Anthropic API key set. Open Settings → Model.');
      const msgs = messages.slice();
      let usage: { in: number; out: number } | null = { in: 0, out: 0 };
      let text = '';
      for (let step = 0; step < maxSteps; step++) {
        const body: Record<string, any> = { model, max_tokens: max_tokens || 4096, system, messages: msgs };
        if (tools && tools.length)
          body.tools = tools.map(({ name, description, input_schema }: any) => ({ name, description, input_schema }));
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
          throw new ProviderError(r.status, `Anthropic API ${r.status}: ${t.slice(0, 240)}`);
        }
        const j = await r.json();
        // A partial count would understate the cost of the entire tool loop.
        const input = j.usage?.input_tokens, output = j.usage?.output_tokens;
        if (usage && Number.isSafeInteger(input) && input >= 0 && Number.isSafeInteger(output) && output >= 0) {
          usage.in += input;
          usage.out += output;
        } else usage = null;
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
        if (j.stop_reason !== 'tool_use' || !uses.length)
          return { text, usage, lastInput: j.usage && j.usage.input_tokens };
        msgs.push({ role: 'assistant', content });
        const results = [];
        for (const u of uses) {
          let out;
          let isErr = false;
          try {
            out = await onTool(
              tools.find((t: any) => t.name === u.name) || {
                name: u.name,
                run: async () => {
                  throw new Error('Unknown tool ' + u.name);
                },
              },
              u.input || {},
            );
          } catch (e) {
            out = String((e && e.message) || e);
            isErr = true;
          }
          results.push({
            type: 'tool_result',
            tool_use_id: u.id,
            content: (typeof out === 'string' ? out : JSON.stringify(out)).slice(0, 60000),
            is_error: isErr,
          });
        }
        msgs.push({ role: 'user', content: results });
      }
      return { text: text || '', usage, exhausted: true };
    },
  };
}
