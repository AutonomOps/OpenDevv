/**
 * packages/harness/src/tools/subagent.ts
 *
 * subagent: hand one self-contained research task to a fresh agent and get its report back. The subagent starts with
 * no conversation, so a broad search does not fill the caller's context, and it can only read: list, read and search
 * files, review this session's changes, read the commit history, look at images, and use read-only MCP and graph
 * tools. It cannot change files, run commands, ask the user or start a subagent of its own. Its calls count against
 * the run's step budget and stop with the run. They carry the caller as `parent` and this call's id as `via`, so the
 * graph draws them in a lane under the call that started them, and several subagent calls in one response run side
 * by side.
 */
import type { Engine } from '../Engine';
import type { Undo } from '../loop';
import type { ToolSpec } from '../registry';
import { stripThinking } from '../../../providers/src/clients/toolCalls';

/** Tool calls one subagent may make before it has to report. */
export const SUBAGENT_CALLS = 24;
const MAX_TASK = 4000;
const MAX_REPORT = 8000;
/** Read-only tools a subagent still does not get: it cannot delegate, ask the user or keep the caller's todos. */
const WITHHELD = new Set(['subagent', 'ask_user', 'update_todos']);

const role = (caller: string) =>
  `a read-only research subagent that ${caller} started for one task. You see none of the earlier conversation. ` +
  `Read and search only what the task needs, in at most ${SUBAGENT_CALLS} tool calls; you cannot change files, ` +
  `run commands or ask the user. Then reply with a short report for ${caller}, not for the user: what you found, ` +
  'with file paths and line numbers, and what you could not settle. Stay under 300 words unless the task asks for more.';

/** The caller's read-only tools, minus the withheld ones, each counting toward the subagent's limit. runTool asks
 * `refuse` first, so a call past the limit does not count toward the run's shared step budget either. */
function subagentTools(self: Engine) {
  let used = 0;
  const spent = `You have used your ${SUBAGENT_CALLS} tool calls. Write your report now.`;
  const tools = self
    .tools('read')
    .filter((t: any) => t.readOnly && !WITHHELD.has(t.name))
    .map((t: any) => ({
      ...t,
      refuse: () => (used >= SUBAGENT_CALLS ? spent : ''),
      run: (input: any, agent?: any, call?: any) => {
        if (++used > SUBAGENT_CALLS) throw new Error(spent);
        // A retried model call gives the calls it discards back (call.undo, loop.ts).
        call?.undo?.(() => used--);
        return t.run(input, agent, call);
      },
    }));
  return { tools, used: () => Math.min(used, SUBAGENT_CALLS) };
}

export function subagentTool(self: Engine): ToolSpec {
  return {
    name: 'subagent',
    kind: 'agent',
    readOnly: true,
    description:
      'Hand a self-contained research task to a fresh read-only subagent and get its report back, such as finding where something is implemented, tracing a flow across files or surveying a folder. It sees none of your conversation, so include everything it needs. Several subagent calls in one response run in parallel.',
    input_schema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'What to find out and what to report back, with the context it needs.' },
      },
      required: ['task'],
    },
    run: async ({ task }: any, agent?: any, call?: { id: string; undo?: Undo }) => {
      const text = String(task ?? '').trim().slice(0, MAX_TASK);
      if (!text) throw new Error('Provide the task for the subagent.');
      const subs = (self.subagents ||= {});
      if (subs[agent]) throw new Error('A subagent cannot start another subagent. Do the work with your own tools.');
      const caller = String(agent || 'agent');
      const name = 'Subagent ' + (Object.keys(subs).length + 1);
      // What the subagent's calls count goes to the caller's attempt, given back if that attempt is retried (loop.ts).
      subs[name] = { parent: caller, call: call?.id || '', ...(call?.undo && { undo: call.undo }) };
      const system = self.sys(role(caller));
      const { tools, used } = subagentTools(self);
      const r = await self.call({ agent: name, system, messages: [{ role: 'user', content: text }], tools, max_tokens: 6000 });
      let report = stripThinking(r.text || '').trim();
      if (r.exhausted || !report) {
        // Out of tool turns, or no reply: one call without tools turns the evidence into the report.
        const seen = (self.calls?.[name]?.observed || []).slice(-8).join('\n\n').slice(0, 12000);
        const notes = `${seen ? `\n\nWhat your tools returned:\n${seen}` : ''}${report ? `\n\nYour notes so far:\n${report.slice(0, 3000)}` : ''}`;
        const w = await self.call({
          agent: name,
          system,
          messages: [{ role: 'user', content: `${text}${notes}\n\nYour tool turns are used up. Do not call tools. Write your report now.` }],
          max_tokens: 2000,
        });
        report = stripThinking(w.text || '').trim() || report;
      }
      const n = used();
      const head = `${name} reported after ${n} tool call${n === 1 ? '' : 's'}:\n`;
      return {
        output: head + (report.slice(0, MAX_REPORT) || '(no report)'),
        meta: { agent: name, calls: n },
      };
    },
  };
}
