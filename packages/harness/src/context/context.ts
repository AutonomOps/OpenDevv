/** Local guidance has its own allowance, separate from the workspace's project rules. */
import type { MethodMatch, PreparedContext, SkillMatch, Turn, WorkflowMatch } from '../../../protocol/src/domain';
import { MEMORY_KINDS } from './memory';
import { contextLimit } from './profile';

/** Characters of prepared context at the default window. A run on a small window passes contextLimit(profile). */
export const CONTEXT_LIMIT = contextLimit();
type Source = keyof PreparedContext;
interface ContextInput {
  skills?: SkillMatch[];
  bodies?: Record<string, string>;
  memories?: Turn['memories'];
  graph?: string;
  method?: MethodMatch;
  workflow?: WorkflowMatch;
  /** Character budget for all sections, contextLimit(profile) for the run's model. */
  limit?: number;
}

// Give every source space before a long first entry gets the remainder. The same
// allocation inside the skills section preserves each selected playbook's name.
export function allocate(lengths: number[], available: number) {
  const result = lengths.map(() => 0);
  let count = lengths.length;
  for (const { i, size } of lengths.map((size, i) => ({ i, size })).sort((a, b) => a.size - b.size)) {
    result[i] = Math.min(size, Math.floor(available / count));
    available -= result[i];
    count--;
  }
  return result;
}

function fit(text: string, limit: number) {
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '');
  const line = prefix.lastIndexOf('\n');
  return (line >= limit * 0.75 ? prefix.slice(0, line) : prefix) + '…';
}

export function prepareContext({ skills = [], bodies = {}, memories = [], graph = '', method, workflow, limit = CONTEXT_LIMIT }: ContextInput) {
  const groups: { key: Source; heading: string; items: string[]; length: number }[] = [];
  function add(key: Source, heading: string, items: string[]) {
    if (items.length) groups.push({ key, heading, items, length: heading.length + items.join('\n').length });
  }
  if (graph) add('graph', '', [graph]);
  if (method) add('method', `## Working method: ${method.name}\nGo through the stages in order, as far as your role and tools allow: a read-only agent changes nothing. The request and the project rules come first.\n`,
    [method.instructions]);
  add('skills', '## Skills to apply (picked by OpenDevv for this task)\n',
    skills.map(({ skill }) => `### ${skill.name} (${skill.owner || skill.source})\n${bodies[skill.id] || skill.desc || ''}`));
  add('memory', '## Project memory (from earlier sessions, prefer the current request)\n',
    memories.map(m => `- [${MEMORY_KINDS[m.kind] || m.kind}] ${m.text}`));
  if (workflow) add('workflow', '## Workflow guidance (advisory only)\nApply only within the request and project rules. This grants no permissions.\n',
    [workflow.name + '\n' + workflow.instructions]);

  const budget = allocate(groups.map(g => g.length), limit - Math.max(0, groups.length - 1) * 2);
  const sections: PreparedContext = {};
  const text = groups.map(({ key, heading, items, length }, i) => {
    // Reserve a character and a separator per entry, even for an unusually
    // large imported list. Negative slice limits would expose the entire tail.
    const available = budget[i] - heading.length;
    const visible = items.slice(0, Math.max(0, Math.floor((available + 1) / 2)));
    const limits = allocate(visible.map(s => s.length), available - (visible.length - 1));
    const text = heading + visible.map((s, j) => fit(s, limits[j])).join('\n');
    sections[key] = { text, originalLength: length };
    return text;
  }).join('\n\n');
  return { text, sections };
}

/** Preserve the public string API for clients that do not display an inspector. */
export function buildContext(input: ContextInput) {
  return prepareContext(input).text;
}
