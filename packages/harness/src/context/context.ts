/**
 * opendevv/harness/context.ts
 *
 * Assembles the extra project instructions an agent receives: loaded skills and recalled memories.
 */
import { MEMORY_KINDS } from './memory';

/** Skills and memory, appended to the project instructions every agent reads. */
export function buildContext({ skills = [], bodies = {}, memories = [] }: any) {
  const parts = [];
  if (skills.length)
    parts.push(
      `## Skills to apply (picked by OpenDevv for this task)\n${skills.map((r: any) => `### ${r.skill.name} (${r.skill.owner || r.skill.source})\n${r.skill.desc || ''}${bodies[r.skill.id] ? `\n${bodies[r.skill.id]}` : ''}`).join('\n\n')}`,
    );
  if (memories.length)
    parts.push(
      `## Project memory (from earlier sessions; prefer these decisions unless the user says otherwise)\n${memories.map((m: any) => `- [${(MEMORY_KINDS as any)[m.kind] || m.kind}] ${m.text}`).join('\n')}`,
    );
  return parts.join('\n\n');
}
