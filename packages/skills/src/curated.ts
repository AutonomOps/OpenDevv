/**
 * opendevv/skills/curated.ts
 *
 * Addenda for well-known skills from the official and most-starred catalogs. The category playbook and facets
 * already cover the craft; these add what is specific to the skill itself. Written for OpenDevv from first
 * principles (not copied from the upstream SKILL.md files, which the drawer links to).
 */
import type { CuratedAddendum } from './types';

export const CURATED: CuratedAddendum[] = [
  {
    names: ['frontend-design', 'frontend-design-skill', 'web-design', 'ui-design'],
    intro: 'Commit to one clear aesthetic direction before writing markup, then execute it with precision.',
    sections: [
      { title: 'Direction', items: [
        'Name the direction in a few words (editorial, brutalist, soft, industrial, playful) and keep every choice consistent with it.',
        'Choose a characterful display face and a quiet text face; avoid defaulting to the same system fonts every time.',
        'Pick a dominant colour and one sharp accent; derive the rest from them.',
        'Plan one memorable moment per page: an unusual layout, a well-orchestrated entrance, a striking type treatment.',
      ] },
      { title: 'Execution', items: [
        'Build the layout with CSS grid and flex; use asymmetry and negative space deliberately.',
        'Stage the page load: stagger a few reveals rather than animating everything.',
        'Use real copy and data; remove anything that is only filling space.',
        'Check the result at three widths and in both themes before handing it over.',
      ] },
    ],
  },
  {
    names: ['webapp-testing', 'web-app-testing', 'playwright', 'playwright-skill', 'browser-testing'],
    intro: 'Test the running app the way a user would: start the server, drive the browser, read what is on screen.',
    sections: [
      { title: 'Loop', items: [
        'Start the dev server (or open the built page) and wait until it responds.',
        'Take a snapshot of the page (title, headings, buttons, inputs) to learn the selectors from the real DOM.',
        'Drive the main flow with role-based locators: fill inputs, click buttons, and assert visible results.',
        'Read console errors after every step; any error fails the check.',
        'On failure, capture a screenshot and the DOM snippet, then fix and run the same flow again.',
      ] },
      { title: 'What to assert', items: [
        'Visible text and state changes the user expects, not internal state',
        'Navigation and URLs',
        'Error messages for invalid input',
        'No console errors and no failed network requests',
      ] },
    ],
  },
  {
    names: ['mcp-builder', 'mcp-server', 'mcp-server-builder', 'build-mcp-server'],
    intro: 'Design the server around the tasks an agent needs to complete, not around the API endpoints you happen to have.',
    sections: [
      { title: 'Design', items: [
        'List the five to ten tasks an agent will do with this service; one tool per task, not one per endpoint.',
        'Give each tool a precise description that says when to use it and what it returns.',
        'Return compact, relevant fields and support pagination for anything that can be long.',
        'Write error messages that tell the agent how to recover (which argument to change, which tool to call first).',
      ] },
      { title: 'Build and check', items: [
        'Use the official SDK for your language with Streamable HTTP or stdio transport.',
        'Validate every input against the schema and return structured errors.',
        'Annotate read-only and destructive tools so clients can gate them.',
        'Test with an MCP inspector and with a real agent on the listed tasks before publishing.',
      ] },
    ],
  },
  {
    names: ['skill-creator', 'skill-writer', 'create-skill', 'skills-creator'],
    intro: 'A good skill teaches one job well: when to use it, how to do it, and how to check it, in as few words as the job allows.',
    sections: [
      { title: 'Structure', items: [
        'Frontmatter with a name and a description that states what the skill does and when to use it.',
        'A short body with the workflow; move long references, schemas and examples into separate files the skill points to.',
        'Scripts for steps that must be exact (file conversions, validators) instead of prose describing them.',
      ] },
      { title: 'Quality', items: [
        'Test the skill on three realistic tasks and refine where the agent hesitated or went wrong.',
        'Remove instructions the model follows anyway; keep the ones that change behaviour.',
        'Keep the description specific so the skill is picked for the right tasks and not for others.',
      ] },
    ],
  },
  {
    names: ['docx', 'word', 'doc-coauthoring'],
    sections: [{ title: 'Word documents', items: [
      'Build from a template or a styled base document; apply heading and body styles rather than manual fonts.',
      'Use real lists, tables and section breaks so the outline and table of contents work.',
      'For edits, change the minimum: preserve existing styles, comments and tracked changes.',
      'Open the result to check pagination, headers, footers and images before handing it over.',
    ] }],
  },
  {
    names: ['pdf', 'pdf-processing'],
    sections: [{ title: 'PDF', items: [
      'Extract text with a layout-aware tool; fall back to OCR only for scanned pages.',
      'For forms, read the field names first and fill by name, then flatten if the user needs a final copy.',
      'When generating PDFs, embed fonts and set page size and margins explicitly.',
      'Check page count, page order and that no text was clipped.',
    ] }],
  },
  {
    names: ['pptx', 'powerpoint', 'slides'],
    sections: [{ title: 'Slides', items: [
      'Start from the master layouts; one message per slide, stated in the title.',
      'Keep body text large (24pt or more for presentations) and limit each slide to a few bullets or one visual.',
      'Put details in speaker notes rather than on the slide.',
      'Review every slide as an image for overflow and alignment.',
    ] }],
  },
  {
    names: ['xlsx', 'excel', 'spreadsheet'],
    sections: [{ title: 'Spreadsheets', items: [
      'Keep raw data, calculations and presentation on separate sheets.',
      'Use formulas and named ranges rather than pasted values, and freeze header rows.',
      'Format numbers, currencies and dates explicitly; avoid merged cells in data ranges.',
      'Recalculate and check totals against an independent sum before delivering.',
    ] }],
  },
];

/** The addendum for a skill name, if any. */
export function curatedFor(name: string): CuratedAddendum | null {
  const n = String(name || '').toLowerCase().trim();
  return CURATED.find((c) => c.names.includes(n)) || null;
}
