/**
 * opendevv/skills/index.ts
 *
 * Skill content for the catalog: category playbooks, technology facets, curated addenda, category repair and the
 * composer that turns a one-line catalog entry into a complete SKILL.md.
 */
export { PLAYBOOKS, composeSkill, toMarkdown, toAgentBrief, docStats, titleOf } from './compose';
export { FACETS, facetsFor } from './facets';
export { CURATED, curatedFor } from './curated';
export { METHODS, methodBrief, methodById } from './methods';
export { classifySkill, repairCatalog, scoreCategories } from './classify';
export type { Method, MethodId, MethodStage } from './methods';
export type { Playbook, Facet, SkillDoc, SkillSection } from './types';
