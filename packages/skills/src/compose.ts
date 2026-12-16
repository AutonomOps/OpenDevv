/**
 * opendevv/skills/compose.ts
 *
 * Builds a complete SKILL.md for any catalog entry. Most catalogs list a skill as a name, a one-line description
 * and a link, which leaves an agent with nothing to follow. composeSkill() combines:
 *
 *   1. the entry itself (name, description, owner, source),
 *   2. the playbook of its category (mission, when to use, inputs, workflow, quality bar, pitfalls, checks),
 *   3. up to three technology facets matched in its name and description, and
 *   4. a curated addendum for well-known skills,
 *
 * into a SkillDoc that the drawer renders and that serialises to Markdown with YAML frontmatter (toMarkdown).
 * Agents receive the compact form (toAgentBrief), which keeps the steps and checks and stays within a token budget.
 */
import type { Skill } from '../../protocol/src/domain';
import type { Playbook, SkillDoc, SkillSection } from './types';
import { ENGINEERING_PLAYBOOKS } from './playbooks/engineering';
import { PRODUCT_PLAYBOOKS } from './playbooks/product';
import { facetsFor } from './facets';
import { curatedFor } from './curated';

/** Every playbook by category id. */
export const PLAYBOOKS: Record<string, Playbook> = Object.fromEntries(
  [...ENGINEERING_PLAYBOOKS, ...PRODUCT_PLAYBOOKS].map((p) => [p.id, p]),
);

const docCache = new Map<string, { signature: string; doc: SkillDoc }>();

/** "react-best-practices" → "React best practices". */
export function titleOf(name: string): string {
  const s = String(name || 'Skill').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const sentence = (s: string) => {
  const t = String(s || '').trim();
  return !t ? '' : /[.!?]$/.test(t) ? t : t + '.';
};

/** Composes the full skill document for a catalog entry (cached per skill id). */
export function composeSkill(skill: Skill, sourceRepo = ''): SkillDoc {
  // Catalog updates may reuse an ID. Keep only the latest composition for
  // that ID and compare the fields that supply the visible instructions.
  const source = sourceRepo || skill.source || '';
  const signature = JSON.stringify([skill.category, skill.name, skill.desc, source]);
  const hit = docCache.get(skill.id);
  if (hit?.signature === signature) return hit.doc;
  const pb = PLAYBOOKS[skill.category] || PLAYBOOKS.general;
  const text = `${skill.name} ${skill.desc || ''}`;
  const facets = facetsFor(text);
  const curated = curatedFor(skill.name);
  const title = titleOf(skill.name);
  const desc = sentence(skill.desc) || `${title}.`;
  const sections: SkillSection[] = [];
  sections.push({
    id: 'when',
    title: 'When to use',
    kind: 'list',
    items: [`The task calls for ${title.toLowerCase()}: ${desc.replace(/\.$/, '').toLowerCase()}`, ...pb.whenToUse],
  });
  sections.push({ id: 'inputs', title: 'Before you start', kind: 'list', items: pb.inputs });
  sections.push({
    id: 'workflow',
    title: 'Workflow',
    kind: 'steps',
    items: [`Restate the goal in one sentence and confirm it is a job for ${title}.`, ...pb.workflow],
  });
  if (curated) curated.sections.forEach((s, i) => sections.push({ id: 'curated' + i, title: s.title, kind: 'list', items: s.items }));
  facets.forEach((f) =>
    sections.push({
      id: 'facet-' + f.id,
      title: `${f.label} specifics`,
      kind: 'list',
      items: [...f.notes, ...(f.commands || []).map((c) => `Run \`${c}\` when a shell is available.`)],
    }),
  );
  sections.push({ id: 'quality', title: 'Quality bar', kind: 'checks', items: pb.qualityBar });
  sections.push({ id: 'pitfalls', title: 'Pitfalls to avoid', kind: 'list', items: pb.pitfalls });
  sections.push({ id: 'verify', title: 'Verify before you report done', kind: 'checks', items: pb.verify });
  sections.push({ id: 'deliverables', title: 'Deliverables', kind: 'list', items: pb.deliverables });
  const doc: SkillDoc = {
    name: skill.name,
    title,
    description: `${desc} Use when the task involves ${title.toLowerCase()}${facets.length ? ' (' + facets.map((f) => f.label).join(', ') + ')' : ''}.`,
    category: pb.id,
    categoryLabel: pb.label,
    source,
    tags: [pb.id, ...facets.map((f) => f.id), ...(curated ? ['curated'] : [])],
    facets: facets.map((f) => f.label),
    curated: !!curated,
    summary: [curated && curated.intro ? curated.intro : '', desc, pb.mission].filter(Boolean).join(' '),
    sections,
  };
  docCache.set(skill.id, { signature, doc });
  return doc;
}

/** Serialises a SkillDoc as SKILL.md: YAML frontmatter, title, summary and one heading per section. */
export function toMarkdown(doc: SkillDoc): string {
  const yaml = (s: string) => JSON.stringify(s);
  const lines = [
    '---',
    `name: ${doc.name}`,
    `description: ${yaml(doc.description)}`,
    'metadata:',
    `  category: ${yaml(doc.categoryLabel)}`,
    ...(doc.source ? [`  source: ${yaml(doc.source)}`] : []),
    `  tags: [${doc.tags.join(', ')}]`,
    '---',
    '',
    `# ${doc.title}`,
    '',
    doc.summary,
  ];
  for (const s of doc.sections) {
    lines.push('', `## ${s.title}`, '');
    s.items.forEach((it, i) => lines.push(s.kind === 'steps' ? `${i + 1}. ${it}` : s.kind === 'checks' ? `- [ ] ${it}` : `- ${it}`));
  }
  return lines.join('\n') + '\n';
}

/** Compact form for agent context: summary, steps, specifics and checks, cut at `max` characters on a line boundary. */
export function toAgentBrief(doc: SkillDoc, max = 1800): string {
  const pick = (id: string) => doc.sections.find((s) => s.id === id);
  const out = [doc.summary];
  const wf = pick('workflow');
  if (wf) out.push('Steps:', ...wf.items.map((x, i) => `${i + 1}. ${x}`));
  doc.sections
    .filter((s) => s.id.startsWith('curated') || s.id.startsWith('facet-'))
    .forEach((s) => out.push(`${s.title}:`, ...s.items.slice(0, 4).map((x) => `- ${x}`)));
  const q = pick('quality');
  if (q) out.push('Done means:', ...q.items.map((x) => `- ${x}`));
  const v = pick('verify');
  if (v) out.push('Check:', ...v.items.map((x) => `- ${x}`));
  let text = '';
  for (const line of out) {
    if (text.length + line.length + 1 > max) break;
    text += (text ? '\n' : '') + line;
  }
  return text;
}

/** Word and step counts for the drawer header. */
export function docStats(doc: SkillDoc) {
  const words = toMarkdown(doc).split(/\s+/).length;
  const steps = (doc.sections.find((s) => s.id === 'workflow') || { items: [] }).items.length;
  const checks = doc.sections.filter((s) => s.kind === 'checks').reduce((n, s) => n + s.items.length, 0);
  return { words, steps, checks, tokens: Math.round(words * 1.35) };
}
