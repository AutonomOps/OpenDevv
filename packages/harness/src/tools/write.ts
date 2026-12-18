/**
 * OpenDevv-v0/engine/tools/write.ts
 *
 * write_file, edit_file and delete_file. Each checks the swarm ownership guard first, then asks the approval gate with
 * the file's text before and after, then writes; the tool card gets the same diff.
 */
import { diffStats } from '../../../workspaces/src/diff';
import { normPath } from '../../../workspaces/src/paths';
import { defineTool, type ToolSpec } from '../registry';
import { missHint } from './edits';
import type { ToolContext } from './index';

export function writeTools({ self, guard }: ToolContext): ToolSpec[] {
  const ws = self.ws;
  const writeFile = defineTool({
    name: 'write_file',
    kind: 'edit',
    description: 'Create or overwrite a file with complete content.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
    run: async ({ path, content }: any, agent?: any) => {
      const p = normPath(path);
      guard(p);
      const before = ws.has(p) ? await ws.read(p) : null;
      await self.gate(agent, { tool: 'write_file', path: p, before, after: content });
      self.checkAbort();
      await ws.write(p, content);
      const st = diffStats(before, content);
      return {
        output: `${before == null ? 'Created' : 'Wrote'} ${p} (${content.split('\n').length} lines, +${st.add} −${st.del})`,
        diff: { path: p, before, after: content },
        meta: { path: p, created: before == null, add: st.add, del: st.del },
      };
    },
  });
  const editFile = defineTool({
    name: 'edit_file',
    kind: 'edit',
    description: 'Replace an exact string in a file. old_string must be unique unless replace_all is true.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        old_string: { type: 'string' },
        new_string: { type: 'string' },
        replace_all: { type: 'boolean' },
      },
      required: ['path', 'old_string', 'new_string'],
    },
    run: async ({ path, old_string, new_string, replace_all }: any, agent?: any) => {
      const p = normPath(path);
      guard(p);
      const before = await ws.read(p);
      if (!old_string) throw new Error('old_string is empty. Use write_file to create a file.');
      const count = before.split(old_string).length - 1;
      // The nearest text, numbered as read_file shows it, so the next call can copy it exactly.
      if (!count) throw new Error(`old_string not found in ${p}.\n${missHint(before, old_string)}`);
      if (count > 1 && !replace_all)
        throw new Error(
          `old_string occurs ${count} times in ${p}. Include more surrounding context or set replace_all.`,
        );
      const after = replace_all
        ? before.split(old_string).join(new_string)
        : before.replace(old_string, () => new_string);
      await self.gate(agent, { tool: 'edit_file', path: p, before, after });
      self.checkAbort();
      await ws.write(p, after);
      const st = diffStats(before, after);
      return {
        output: `Edited ${p} (+${st.add} −${st.del})`,
        diff: { path: p, before, after },
        meta: { path: p, replaced: replace_all ? count : 1, add: st.add, del: st.del },
      };
    },
  });
  const deleteFile = defineTool({
    name: 'delete_file',
    kind: 'edit',
    description: 'Delete a file.',
    input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    run: async ({ path }: any, agent?: any) => {
      const p = normPath(path);
      guard(p);
      const before = await ws.read(p).catch(() => '');
      await self.gate(agent, { tool: 'delete_file', path: p, before, after: null });
      self.checkAbort();
      await ws.remove(p);
      return { output: `Deleted ${p}`, diff: { path: p, before, after: null }, meta: { path: p } };
    },
  });
  return [writeFile, editFile, deleteFile];
}
