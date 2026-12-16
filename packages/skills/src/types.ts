/**
 * opendevv/skills/types.ts
 *
 * The shape of a skill playbook and of a composed SKILL.md document.
 *
 * A Playbook is the craft knowledge for one catalog category (testing, security, frontend, ...). A Facet adds the
 * specifics of one technology or domain (React, Postgres, Playwright, Stripe, ...) when a skill's name or description
 * mentions it. compose.ts combines a catalog entry with its category playbook, the facets it matches and, for a
 * handful of well-known skills, a curated addendum, into one SkillDoc.
 */

/** Craft knowledge for one catalog category. Every list is written as instructions to an agent. */
export interface Playbook {
  id: string;
  label: string;
  /** What doing this well achieves, in one or two sentences. */
  mission: string;
  /** Situations where the skill applies. */
  whenToUse: string[];
  /** What to read or ask for before changing anything. */
  inputs: string[];
  /** Ordered steps. */
  workflow: string[];
  /** Acceptance criteria the result must meet. */
  qualityBar: string[];
  /** Mistakes that cheaper models make most often in this category. */
  pitfalls: string[];
  /** How to prove the work is correct before reporting it done. */
  verify: string[];
  /** What the user should receive. */
  deliverables: string[];
}

/** Specifics for one technology or domain, matched against a skill's name and description. */
export interface Facet {
  id: string;
  label: string;
  match: RegExp;
  notes: string[];
  /** Commands worth running when the workspace has a shell (desktop app or CI). */
  commands?: string[];
}

/** Extra sections for well-known skills. */
export interface CuratedAddendum {
  /** Skill names (lowercase) this addendum applies to. */
  names: string[];
  intro?: string;
  sections: { title: string; items: string[] }[];
}

export interface SkillSection {
  id: string;
  title: string;
  /** 'steps' renders numbered, 'checks' as a checklist, 'list' as bullets. */
  kind: 'steps' | 'checks' | 'list' | 'text';
  items: string[];
}

/** A composed skill, ready to render in the drawer or to serialise as SKILL.md. */
export interface SkillDoc {
  name: string;
  title: string;
  description: string;
  category: string;
  categoryLabel: string;
  source: string;
  tags: string[];
  facets: string[];
  curated: boolean;
  summary: string;
  sections: SkillSection[];
}
