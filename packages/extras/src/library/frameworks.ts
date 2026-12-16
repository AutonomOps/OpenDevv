/**
 * extras/library/frameworks.ts
 *
 * Prompt frameworks for Prompt Lab's Framework Builder: the structures most used in 2026 (see docs/research-2026.md).
 * Each framework is a list of fields; compose() turns filled fields into one prompt, skipping empty ones.
 */

export interface FrameworkField {
  key: string;
  label: string;
  hint: string;
  placeholder: string;
  long?: boolean;
}

export interface Framework {
  id: string;
  name: string;
  /** What the letters stand for. */
  expansion: string;
  bestFor: string;
  fields: FrameworkField[];
}

const f = (key: string, label: string, hint: string, placeholder: string, long = false): FrameworkField => ({ key, label, hint, placeholder, long });

export const FRAMEWORKS: Framework[] = [
  { id: 'rtf', name: 'RTF', expansion: 'Role · Task · Format', bestFor: 'Everyday requests that need a clear owner and output shape', fields: [
    f('role', 'Role', 'Who the model should be', 'Senior TypeScript engineer'),
    f('task', 'Task', 'What to do, concretely', 'Add rate limiting to POST /login', true),
    f('format', 'Format', 'Shape of the answer', 'A diff per file, then a 3-line test plan'),
  ] },
  { id: 'costar', name: 'CO-STAR', expansion: 'Context · Objective · Style · Tone · Audience · Response', bestFor: 'Writing where audience and tone matter', fields: [
    f('context', 'Context', 'Background the model needs', 'We are launching v2 of our API next week…', true),
    f('objective', 'Objective', 'The outcome you want', 'Announce breaking changes and migration steps'),
    f('style', 'Style', 'Writing style to imitate', 'Stripe changelog'),
    f('tone', 'Tone', 'Emotional register', 'Calm, direct, helpful'),
    f('audience', 'Audience', 'Who reads it', 'Backend developers integrating our API'),
    f('response', 'Response', 'Output format', 'Markdown email under 250 words'),
  ] },
  { id: 'risen', name: 'RISEN', expansion: 'Role · Instructions · Steps · End goal · Narrowing', bestFor: 'Multi-step tasks with constraints', fields: [
    f('role', 'Role', 'Who the model should be', 'Staff engineer doing a migration'),
    f('instructions', 'Instructions', 'The overall instruction', 'Migrate the auth module from sessions to JWT', true),
    f('steps', 'Steps', 'The sequence to follow', '1. Inventory usages 2. Add JWT issuing 3. Dual-run 4. Remove sessions', true),
    f('end', 'End goal', 'How you know it is done', 'All tests pass, no session table reads'),
    f('narrowing', 'Narrowing', 'Constraints and exclusions', 'No new dependencies; keep the public API'),
  ] },
  { id: 'craft', name: 'CRAFT', expansion: 'Context · Role · Action · Format · Target', bestFor: 'A solid general default', fields: [
    f('context', 'Context', 'Situation and background', 'Our React app re-renders the cart on every keystroke', true),
    f('role', 'Role', 'Who the model should be', 'React performance specialist'),
    f('action', 'Action', 'What to do', 'Find the cause and propose the smallest fix'),
    f('format', 'Format', 'Output format', 'Explanation, then code'),
    f('target', 'Target', 'Who the answer is for', 'Mid-level frontend developer'),
  ] },
  { id: 'race', name: 'RACE', expansion: 'Role · Action · Context · Expectation', bestFor: 'Quick action prompts', fields: [
    f('role', 'Role', 'Who the model should be', 'SRE on call'),
    f('action', 'Action', 'What to do', 'Draft the incident update'),
    f('context', 'Context', 'Background', 'Checkout errors at 4% since 14:05 UTC', true),
    f('expectation', 'Expectation', 'What good looks like', 'Three short paragraphs, no speculation'),
  ] },
  { id: 'rice', name: 'RICE', expansion: 'Role · Instructions · Context · Examples', bestFor: 'Tasks that need an example to copy', fields: [
    f('role', 'Role', 'Who the model should be', 'API designer'),
    f('instructions', 'Instructions', 'What to do', 'Design endpoints for invoices', true),
    f('context', 'Context', 'Background', 'Existing customers and subscriptions APIs', true),
    f('examples', 'Examples', 'One or two examples to follow', 'GET /customers/{id} → 200 { id, email, … }', true),
  ] },
  { id: 'crispe', name: 'CRISPE', expansion: 'Capacity · Insight · Statement · Personality · Experiment', bestFor: 'Exploring several variants', fields: [
    f('capacity', 'Capacity and role', 'Who the model should be', 'Product marketer for developer tools'),
    f('insight', 'Insight', 'Background and facts', 'Our CLI cut deploy time from 9 to 2 minutes', true),
    f('statement', 'Statement', 'What you ask', 'Write landing page headlines'),
    f('personality', 'Personality', 'Voice', 'Confident, technical, no hype'),
    f('experiment', 'Experiment', 'How many variants and how they differ', 'Five headlines, each with a different angle'),
  ] },
  { id: 'bab', name: 'BAB', expansion: 'Before · After · Bridge', bestFor: 'Persuasive copy and change proposals', fields: [
    f('before', 'Before', 'The current pain', 'Releases take a day of manual QA', true),
    f('after', 'After', 'The better world', 'Every PR ships with automated checks in 10 minutes', true),
    f('bridge', 'Bridge', 'How to get there', 'Adopt Playwright, run in CI, gate merges', true),
  ] },
];

/** Reasoning add-ons appended after the framework sections. */
export const ADDONS = [
  { id: 'steps', label: 'Think step by step', text: 'Work through the problem step by step before giving the final answer.' },
  { id: 'ask', label: 'Ask if unclear', text: 'If something essential is missing, ask up to three precise questions first; otherwise state assumptions and continue.' },
  { id: 'verify', label: 'Self-check', text: 'Before answering, check the result against the requirements and fix anything that does not meet them.' },
  { id: 'cite', label: 'Cite sources', text: 'Cite the files, lines or sources each claim comes from.' },
];

/** Builds the final prompt: one labelled section per filled field, then the chosen add-ons. */
export function compose(fw: Framework, values: Record<string, string>, addons: string[] = []): string {
  const parts = fw.fields.filter((x) => (values[x.key] || '').trim()).map((x) => `## ${x.label}\n${values[x.key].trim()}`);
  const extra = ADDONS.filter((a) => addons.includes(a.id)).map((a) => `- ${a.text}`);
  if (extra.length) parts.push(`## Working rules\n${extra.join('\n')}`);
  return parts.join('\n\n');
}
