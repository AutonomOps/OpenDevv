/**
 * OpenDevv-v0/engine/tools/command.ts
 *
 * run_command: a shell command in the project folder, desktop app only. The run's approval card and the host's own
 * prompt both ask before it runs; background: true starts a job (tools/jobs.ts) instead of waiting for the exit.
 */
import type { Engine } from '../Engine';
import type { NativeProject } from '../../../workspaces/src/sources';
import { defineTool, type ToolSpec } from '../registry';
import { hostRejection, startJob } from './jobs';
import { commandOutput, type CommandReply } from './shell';
import { byteLength } from './meta';

/** The tool for a project whose bridge is the engine's own; null elsewhere. */
export function runCommandTool(self: Engine, project: NativeProject | null | undefined): ToolSpec | null {
  if (!project || self.native !== project.bridge) return null;
  const ws = self.ws;
  return defineTool({
    name: 'run_command',
    kind: 'shell',
    description:
      "Run a shell command in the project folder (desktop app only). Always needs the user's approval. Returns exit code, stdout and stderr; long output comes back as its start and end with the path of a file that holds all of it. A command that runs out of time returns its output so far with exit timeout. For servers, watchers and other long-running commands set background: true, then poll with job_read and stop with job_kill; background jobs stop when the run ends.",
    input_schema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        background: { type: 'boolean', description: 'Start the command as a background job and return its id at once.' },
      },
      required: ['command'],
    },
    run: async ({ command, background }: any, agent?: any) => {
      const requestId = crypto.randomUUID();
      // The card here and the host's own prompt both ask: the host cannot trust an approval given in this page,
      // and the card keeps the request visible in the run. Both show the same request reference.
      await self.gate(agent, { tool: 'run_command', command, label: 'Request ' + requestId.slice(0, 8) });
      self.checkAbort();
      const cancel = () => { void project.bridge.cancel?.(requestId).catch(() => {}); };
      self.signal.addEventListener('abort', cancel, { once: true });
      let r: CommandReply;
      try {
        if (background === true || background === 'true') return await startJob(self, project, command, requestId);
        r = await project.bridge.exec(project.root, command, requestId);
        self.checkAbort();
      } catch (e) {
        throw hostRejection(e);
      } finally {
        self.signal.removeEventListener('abort', cancel);
        await ws.scan().catch(() => {});
      }
      // The exit code and output size as facts for the tool row; the text says the same for the model.
      const bytes = byteLength(r.stdout || '') + byteLength(r.stderr || '');
      return { output: commandOutput(r), meta: { command, exit: r.code, bytes, ...(r.timedOut && { timedOut: true }) } };
    },
  });
}
