/**
 * OpenDevv-v0/engine/clients/runtime.ts
 *
 * Claude Code / Codex subscriptions, run through the desktop app's local CLI bridge.
 */
import type { ModelClient } from '../../../protocol/src/domain';
/** Claude Code / Codex on the user's machine (desktop only): the CLI is the agent and edits the folder itself. */
export function runtimeClient(kind?: any, native?: any): ModelClient {
  return {
    kind,
    model: kind === 'codex' ? 'codex (ChatGPT plan)' : 'claude-code (Claude plan)',
    maxCalls: 1,
    async complete({ system, messages }: any) {
      if (!native || !native.runtime)
        throw new Error(
          'Subscription runtimes need the OpenDevv desktop app (Claude Code or Codex installed and signed in).',
        );
      const last = messages[messages.length - 1];
      const r = await native.runtime.run(kind, {
        prompt: `${system}\n\n${typeof last.content === 'string' ? last.content : ''}`,
      });
      if (!r || !r.ok) throw new Error((r && r.error) || `${kind} exited with an error`);
      return { text: r.text || 'Done.', usage: null };
    },
  };
}
