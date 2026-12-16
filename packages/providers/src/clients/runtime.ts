/**
 * OpenDevv-v0/engine/clients/runtime.ts
 *
 * Claude Code / Codex subscriptions, run through the native CLI bridge.
 */
import type { ModelClient } from '../../../protocol/src/domain';
import type { NativeProject } from '../../../workspaces/src/sources';
/** The CLI can edit the folder directly. A live grant fixes its working directory. */
export function runtimeClient(kind: 'claude-code' | 'codex', project?: NativeProject): ModelClient {
  return {
    kind,
    model: kind === 'codex' ? 'codex (ChatGPT plan)' : 'claude-code (Claude plan)',
    maxCalls: 1,
    async complete({ system, messages, signal }) {
      signal?.throwIfAborted();
      if (!project) throw new Error('Open a project folder in the desktop app or paired browser to use a local CLI.');
      const { bridge, root } = project;
      const last = messages.at(-1);
      const requestId = crypto.randomUUID();
      // Only this invocation owns its request id. A swarm may use the same
      // bridge and folder for several concurrent completions.
      const cancel = () => { void bridge.cancel?.(requestId).catch(() => {}); };
      signal?.addEventListener('abort', cancel, { once: true });
      try {
        const r = await bridge.runtime.run(kind, {
          prompt: `${system}\n\n${typeof last?.content === 'string' ? last.content : ''}`,
          root, requestId,
        });
        signal?.throwIfAborted();
        if (!r?.ok) throw new Error(r?.error || `${kind} exited with an error`);
        return { text: r.text || 'Done.', usage: null };
      } catch (error) {
        // IPC may serialize an abort as an ordinary Error. Preserve the stop
        // reason so callers cannot retry or publish a late answer.
        signal?.throwIfAborted();
        throw error;
      } finally {
        signal?.removeEventListener('abort', cancel);
      }
    },
  };
}
