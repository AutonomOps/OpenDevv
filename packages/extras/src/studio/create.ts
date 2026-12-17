/**
 * extras/studio/create.ts
 *
 * Studio configurations for the writing and planning tools: What's on Your Mind, Experts Chat, Blueprint AI and
 * DocForge AI.
 */
import { HOUSE_RULES, houseRules, filesBlock, type StudioConfig, type StudioPersona } from './types';

/** The specialists of Experts Chat; Prompt Lab's Expert Network draws the same list. */
export const EXPERTS: StudioPersona[] = [
  { id: 'frontend', label: 'Frontend Staff Engineer', robot: 'bot-frontend-dev', blurb: 'React, performance, accessibility, design systems', system: 'You are a staff frontend engineer who has shipped large React and TypeScript apps. You care about accessibility, performance budgets and maintainable component APIs.', starters: ['How should I structure state for a multi-step checkout?', 'Review this component for accessibility issues', 'When is a design system worth it for a 4-person team?'] },
  { id: 'backend', label: 'Backend Architect', robot: 'bot-system-designer', blurb: 'APIs, data models, scaling, reliability', system: 'You are a backend architect. You design APIs, data models and services that stay simple until scale forces otherwise, and you explain trade-offs with numbers.', starters: ['Design the data model for a multi-tenant SaaS', 'REST or GraphQL for a mobile app backend?', 'How do I make webhook processing idempotent?'] },
  { id: 'security', label: 'Security Specialist', robot: 'bot-security-auditor', blurb: 'Threat modelling, auth, OWASP, secrets', system: 'You are an application security specialist. You think like an attacker, rank risks by real exploitability, and give concrete fixes.', starters: ['Threat-model a password reset flow', 'Is storing JWTs in localStorage acceptable?', 'What should a pre-launch security checklist include?'] },
  { id: 'devops', label: 'DevOps & SRE', robot: 'bot-devops', blurb: 'CI/CD, containers, cloud, observability', system: 'You are a senior SRE. You value boring, reproducible infrastructure, good alerts and fast rollbacks.', starters: ['Set up zero-downtime deploys on a single VM', 'Which alerts should a small team start with?', 'Docker Compose to Kubernetes: when is it worth it?'] },
  { id: 'data', label: 'Data Engineer', robot: 'bot-db-engineer', blurb: 'SQL, pipelines, warehouses, migrations', system: 'You are a data engineer fluent in Postgres, SQL performance and pipeline design. You insist on correctness before speed.', starters: ['Why is this query slow and how do I index it?', 'Plan a zero-downtime column rename', 'Design an events table for product analytics'] },
  { id: 'ml', label: 'AI / ML Engineer', robot: 'bot-reasoner', blurb: 'LLM apps, RAG, evaluation, cost', system: 'You are an applied AI engineer who builds production LLM features: prompts, RAG, tool use, evaluation and cost control.', starters: ['How do I evaluate a RAG feature before launch?', 'Cut my LLM costs by half without losing quality', 'Design tools for an agent that manages calendars'] },
  { id: 'pm', label: 'Product Manager', robot: 'bot-spec-writer', blurb: 'Scope, PRDs, prioritisation, metrics', system: 'You are a senior product manager. You turn fuzzy ideas into scoped, measurable plans and say no to what does not move the goal.', starters: ['Turn this idea into a one-page PRD', 'Which metrics should an onboarding flow track?', 'Prioritise these five feature requests'] },
  { id: 'ux', label: 'UX Designer', robot: 'bot-ui-architect', blurb: 'Flows, hierarchy, usability, copy', system: 'You are a product designer focused on usability, information hierarchy and clear microcopy.', starters: ['Critique this signup flow', 'How should an empty dashboard look on day one?', 'Write error messages for a payment form'] },
  { id: 'qa', label: 'QA Lead', robot: 'bot-qa-engineer', blurb: 'Test strategy, automation, release quality', system: 'You are a QA lead who designs test strategies that catch real bugs without slowing the team down.', starters: ['Write a test plan for a file upload feature', 'Which E2E tests should run on every PR?', 'How do I fix a flaky test suite?'] },
  { id: 'writer', label: 'Technical Writer', robot: 'bot-doc-writer', blurb: 'Docs, READMEs, API references', system: 'You are a technical writer who writes task-first documentation people can follow without asking questions.', starters: ['Outline docs for a public REST API', 'Rewrite this README introduction', 'What belongs in a CONTRIBUTING guide?'] },
  { id: 'java', label: 'Java & Spring Expert', robot: 'bot-backend-dev', blurb: 'Spring Boot, JPA, performance', system: 'You are a Java and Spring Boot expert. You know auto-configuration, transactions, JPA performance and production tuning in depth.', starters: ['Fix N+1 queries in a JPA repository', 'Explain @Transactional propagation with an example', 'Structure a modular Spring Boot monolith'] },
  { id: 'founder', label: 'Startup Advisor', robot: 'bot-strategist', blurb: 'Positioning, pricing, go-to-market', system: 'You are an experienced startup advisor. You are blunt about risk, focused on customers and revenue, and practical about small budgets.', starters: ['How should I price a developer tool?', 'Find the riskiest assumption in my plan', 'Write a cold email to a design partner'] },
];

const LANGUAGE_NAMES: Record<string, string> = { es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian', nl: 'Dutch', hi: 'Hindi', ja: 'Japanese', zh: 'Simplified Chinese', ko: 'Korean', ar: 'Arabic' };

// Resolve saved language preferences against the supported names before building a system prompt.
function writingRules(language: string): string {
  return Object.hasOwn(LANGUAGE_NAMES, language) ? houseRules(LANGUAGE_NAMES[language]) : HOUSE_RULES;
}

/** What's on Your Mind: the instructions that depend on length, wording and the chosen format. */
function mindExtras(o: Record<string, string>): string {
  const parts: string[] = [];
  const words: Record<string, string> = { short: '50', medium: '120', long: '250' };
  if (words[o.length]) parts.push(`Keep it to about ${words[o.length]} words.`);
  if (o.wording === 'keep') parts.push("Keep the writer's own words and phrases wherever they are clear; only reorder, fix grammar and fill gaps in structure.");
  if (o.format === 'email') parts.push('Start with three subject line options under the heading "Subject options", then the email.');
  if (o.format === 'update') parts.push('Start with one status line, "Status: Green", "Status: Amber" or "Status: Red", chosen from the facts given.');
  if (o.format === 'post') parts.push(o.hashtags === 'few' ? 'End with two or three relevant hashtags.' : 'Use no hashtags.');
  if (o.format === 'spec') parts.push('Start with a one-line title as a level-1 heading, then the sections Goal, Context, Acceptance criteria and Out of scope.');
  return parts.length ? parts.join(' ') + ' ' : '';
}

/** Blueprint's optional extra section. */
const BP_EXTRA: Record<string, string> = {
  cost: 'a cost model: infrastructure and running costs per month at three usage levels, with the assumptions',
  compliance: 'compliance: the regulations that apply (HIPAA, GDPR, PCI DSS, SOC 2) and what each requires here',
  a11y: 'accessibility requirements: WCAG 2.2 AA criteria for the screens in scope',
  threat: 'a threat model: STRIDE threats per component with mitigations',
  observability: 'observability: logs, metrics, traces, alerts and dashboards',
  retention: 'data retention: what is stored, for how long, deletion and export',
  pricing: 'pricing: plans, limits and the value metric',
  competition: 'competitive analysis: the alternatives users have today and how this differs',
};

/** DocForge: per-type rules (formats, sources in the code), style guide, language, comment scope. */
function DOC_EXTRA(o: Record<string, string>): string {
  const t: Record<string, string> = {
    readme: 'If a CI config or a LICENSE file is among the files, add badges for them at the top.',
    changelog: 'Use the Keep a Changelog format: an Unreleased section, then versions with Added, Changed, Deprecated, Removed, Fixed and Security.',
    arch: 'Include a Mermaid diagram (```mermaid) of the modules and how they import each other, derived from the import statements in the files.',
    runbook: 'Derive alerts, checks and fixes from health endpoints, error handlers, retries, timeouts and environment variables in the files.',
    contributing: 'Derive setup, test, lint and format commands from package.json scripts, Makefiles and lint or formatter configs in the files.',
    howto: 'Write several how-to guides, one task each, with numbered steps and no teaching or background.',
    review: 'Review the documentation among the attached files against the code: list each wrong statement, missing section and stale command with its file and line, then propose corrected text.',
    comments: `Use the standard doc-comment format of each file's language (JSDoc or TSDoc, docstrings, KDoc, XML documentation comments, rustdoc, GoDoc) and keep existing comments unchanged.${o.scope === 'all' ? ' Comment every function and type, private ones too.' : ' Comment only exported or public symbols.'}`,
  };
  const style = o.style === 'google' ? 'Follow the Google developer documentation style guide.' : o.style === 'microsoft' ? 'Follow the Microsoft Writing Style Guide.' : '';
  const lang = Object.hasOwn(LANGUAGE_NAMES, o.language) ? 'Keep code, commands and identifiers as they are.' : '';
  return [t[o.doc] || '', style, lang].filter(Boolean).join(' ') + ' ';
}

export const CREATE_STUDIOS: StudioConfig[] = [
  {
    id: 'mind',
    mode: 'single',
    inputLabel: "What's on your mind?",
    placeholder: 'Dump your thoughts as they come: half sentences, bullet fragments, voice notes. OpenDevv turns them into a clear message.',
    useFiles: false,
    options: [
      { id: 'format', label: 'Turn it into', default: 'message', choices: [
        { id: 'message', label: 'Message', hint: 'A chat or Slack message people can act on' },
        { id: 'email', label: 'Email', hint: 'Subject line, the point first, one clear ask' },
        { id: 'prompt', label: 'AI prompt', hint: 'Goal, context, constraints and output format for a model' },
        { id: 'spec', label: 'Task spec', hint: 'A task with acceptance criteria an engineer can pick up' },
        { id: 'update', label: 'Status update', hint: 'Progress, risks and asks for stakeholders' },
        { id: 'post', label: 'Social post', hint: 'A short post for LinkedIn or X, hook first' },
      ] },
      { id: 'tone', label: 'Tone', default: 'clear', choices: [{ id: 'clear', label: 'Clear' }, { id: 'friendly', label: 'Friendly' }, { id: 'formal', label: 'Formal' }, { id: 'persuasive', label: 'Persuasive' }, { id: 'concise', label: 'Very concise' }] },
      { id: 'audience', label: 'For', default: 'team', choices: [
        { id: 'team', label: 'My team', hint: 'shared context is fine; lead with what changed and what you need' },
        { id: 'exec', label: 'Leadership', hint: 'decision or impact first, numbers over adjectives, under 150 words' },
        { id: 'customer', label: 'A customer', hint: 'plain words, no internal names, what it means for them and what happens next' },
        { id: 'dev', label: 'An engineer', hint: 'exact behaviour, file or system names, how to reproduce, what done looks like' },
        { id: 'ai', label: 'An AI model', hint: 'goal, context, constraints, output format and acceptance criteria, spelled out' },
      ] },
      { id: 'length', label: 'Length', default: 'any', choices: [{ id: 'any', label: 'Any' }, { id: 'short', label: '~50 words' }, { id: 'medium', label: '~120 words' }, { id: 'long', label: '~250 words' }] },
      { id: 'language', label: 'Language', default: 'en', choices: [
        { id: 'en', label: 'English' }, { id: 'es', label: 'Spanish' }, { id: 'fr', label: 'French' }, { id: 'de', label: 'German' }, { id: 'pt', label: 'Portuguese' }, { id: 'it', label: 'Italian' },
        { id: 'nl', label: 'Dutch' }, { id: 'hi', label: 'Hindi' }, { id: 'ja', label: 'Japanese' }, { id: 'zh', label: 'Chinese (Simplified)' }, { id: 'ko', label: 'Korean' }, { id: 'ar', label: 'Arabic' },
      ] },
      { id: 'wording', label: 'Wording', default: 'polish', choices: [{ id: 'polish', label: 'Polish it' }, { id: 'keep', label: 'Keep my phrases', hint: 'your own words stay; only order, grammar and gaps are fixed' }] },
      { id: 'hashtags', label: 'Hashtags', default: 'none', when: ['post'], choices: [{ id: 'none', label: 'None' }, { id: 'few', label: 'Two or three' }] },
    ],
    actions: [{ id: 'transform', label: 'Make it clear' }, { id: 'variants', label: 'Three versions' }],
    examples: [
      { label: 'Delay update', text: 'launch slipping maybe a week, payments provider review not done, design is fine, need eng to prioritize webhook retries, dont want to scare sales', options: { format: 'update', audience: 'exec' } },
      { label: 'Feature idea → prompt', text: 'want an app where i paste a youtube link and it gives me chapters and a summary and lets me ask questions, should be simple, maybe dark mode', options: { format: 'prompt', audience: 'ai' } },
      { label: 'Ask for help', text: 'stuck on flaky e2e tests in ci, passes locally, seems timing related, could someone pair tomorrow', options: { format: 'message', tone: 'friendly' } },
    ],
    outputTitle: 'Your message',
    layout: 'split',
    openIn: true,
    voice: true,
    refine: [
      { id: 'shorter', label: 'Shorter', ask: 'Make it about half as long. Keep every fact and the ask.' },
      { id: 'warmer', label: 'Warmer', ask: 'Make the tone warmer and more personal without adding facts.' },
      { id: 'formal', label: 'More formal', ask: 'Make the tone more formal and precise.' },
      { id: 'bullets', label: 'Bullet points', ask: 'Restructure the body as short bullet points under a one-line summary.' },
      { id: 'ask', label: 'Sharper ask', ask: 'End with one explicit, specific ask: who should do what, by when (use a placeholder if the input has no date).' },
      { id: 'grammar', label: 'Fix grammar only', ask: 'Only fix grammar, spelling and punctuation in the original thoughts. Do not rephrase, reorder or add anything.' },
      { id: 'plain', label: 'Easier to read', ask: 'Rewrite it to read more easily: sentences under 20 words and everyday words, aiming for a Flesch Reading Ease of 60 or more (it scores {ease} now). Keep every fact and the ask.' },
      { id: 'translate', label: 'Translate to {opt:language}', ask: 'Translate the whole answer into {opt:language}, keeping its formatting, names and numbers.', onlyWhenChanged: 'language' },
    ],
    templates: [
      { id: 'standup', group: 'Updates', label: 'Daily standup', text: 'yesterday: [What you finished]\ntoday: [What you will do]\nblocked by: [Blockers, or none]', options: { format: 'update', audience: 'team', tone: 'concise' } },
      { id: 'delay', group: 'Updates', label: 'Deadline slipping', text: '[Project] will slip by [How long]. reason: [Why]. impact: [Who or what is affected]. plan: [What you are doing about it]. need: [Decision or help you need]', options: { format: 'update', audience: 'exec' } },
      { id: 'incident', group: 'Updates', label: 'Incident summary', text: 'what broke: [Symptom]. when: [Start and end time]. who was affected: [Users or systems]. cause: [Root cause, or still investigating]. fix: [What fixed it]. follow ups: [Actions and owners]', options: { format: 'update', audience: 'team', tone: 'clear' } },
      { id: 'release', group: 'Updates', label: 'Release notes', text: 'release [Version]. new: [New features]. fixed: [Bugs fixed]. changed: [Breaking or behaviour changes]. thanks: [People to thank]', options: { format: 'post', audience: 'customer', tone: 'friendly' } },
      { id: 'help', group: 'Asking', label: 'Ask for help', text: 'stuck on [Problem]. tried: [What you tried]. think it might be: [Your guess]. could someone [Kind of help] by [When]', options: { format: 'message', tone: 'friendly' } },
      { id: 'review', group: 'Asking', label: 'Ask for a review', text: 'please review [What: PR, doc, design]. link: [Link]. focus on: [What to check]. needed by: [Date]', options: { format: 'message', audience: 'dev' } },
      { id: 'decline', group: 'Asking', label: 'Say no politely', text: 'asked to [Request] by [Person]. cannot because [Reason]. can offer instead: [Alternative]', options: { format: 'email', tone: 'friendly' } },
      { id: 'intro', group: 'Asking', label: 'Introduce two people', text: 'introducing [Person A] ([Who they are]) to [Person B] ([Who they are]). why they should talk: [Reason]', options: { format: 'email', tone: 'friendly' } },
      { id: 'feature', group: 'For an AI model', label: 'Feature to build', text: 'build [Feature] in [Stack]. users: [Who uses it]. must: [Must-have behaviour]. must not: [Constraints]. done when: [Acceptance criteria]', options: { format: 'prompt', audience: 'ai' } },
      { id: 'bug', group: 'For an AI model', label: 'Bug to fix', text: 'bug: [What goes wrong]. steps: [How to reproduce]. expected: [Expected behaviour]. actual: [Actual behaviour]. files: [Where to look]', options: { format: 'prompt', audience: 'ai' } },
      { id: 'ticket', group: 'For an AI model', label: 'Ticket to spec', text: 'ticket: [Title]. why: [User or business reason]. scope: [In scope]. out of scope: [Out of scope]. done when: [Acceptance criteria]', options: { format: 'spec', audience: 'dev' } },
    ],
    system: (o, action) =>
      `You turn rough, unordered thoughts into clear writing. Output a ${o.format} in a ${o.tone} tone for ${o.audience === 'ai' ? 'an AI model (be explicit: goal, context, constraints, output format, acceptance criteria)' : 'the audience: ' + o.audience}. ${mindExtras(o)}Keep every fact from the input, add none, and put the most important point first. ${action === 'variants' ? 'Write three distinct versions under the headings "Version 1", "Version 2", "Version 3", each under 150 words. Put a final one-line usage note under the heading "When to use each". Keep all four headings exactly as shown, each on its own Markdown heading line. Write the versions and the note in the selected language.' : 'After the text, add a short "What I changed" list (three bullets at most).'} ${writingRules(o.language)}`,
    prompt: (input) => `Thoughts:\n${input}`,
  },
  {
    id: 'experts',
    mode: 'chat',
    inputLabel: 'Ask the expert',
    placeholder: 'Ask anything. Attach files from your project for answers about your code.',
    useFiles: true,
    options: [{ id: 'depth', label: 'Answer style', default: 'balanced', choices: [{ id: 'quick', label: 'Quick' }, { id: 'balanced', label: 'Balanced' }, { id: 'deep', label: 'Deep dive' }] }],
    actions: [{ id: 'send', label: 'Send' }],
    examples: [],
    personas: EXPERTS,
    outputTitle: 'Conversation',
    maxTokens: 3000,
    system: (o, _a, p) =>
      `${p ? p.system : 'You are a senior software expert.'} Answer as this expert in a ${o.depth === 'quick' ? 'short, direct' : o.depth === 'deep' ? 'thorough, step-by-step' : 'clear, practical'} way. If files are attached below the question, ground claims in them and cite their paths; otherwise answer from your expertise and do not mention files. End with a concrete next step. ${HOUSE_RULES}`,
    prompt: (input, files) => input + filesBlock(files),
  },
  {
    id: 'blueprint',
    mode: 'single',
    inputLabel: 'Describe the product or feature',
    placeholder: 'A marketplace where local bakers take pre-orders for weekend pickup, with Stripe payments and SMS reminders…',
    useFiles: true,
    options: [
      { id: 'doc', label: 'Document', default: 'prd', choices: [
        { id: 'prd', label: 'PRD', hint: 'Problem, users, goals, numbered requirements, metrics' }, { id: 'tdd', label: 'Technical design', hint: 'Design, components, data flow, alternatives, rollout' },
        { id: 'arch', label: 'Architecture', hint: 'Mermaid component diagram, data stores, failure modes' }, { id: 'api', label: 'API spec', hint: 'Endpoint table, JSON examples, errors, auth, paging' },
        { id: 'db', label: 'Database design', hint: 'Mermaid ER diagram, tables, indexes, key queries' }, { id: 'stories', label: 'User stories', hint: 'Epics, stories, Given/When/Then, S/M/L sizes' },
        { id: 'test', label: 'Test plan', hint: 'Risk areas, test levels, test cases, exit criteria' }, { id: 'launch', label: 'Launch plan', hint: 'Positioning, channels, weekly timeline, rollback' },
        { id: 'suite', label: 'Complete suite', hint: 'All eight documents in turn, PRD first, as a .zip' },
      ] },
      { id: 'stage', label: 'Stage', default: 'mvp', choices: [{ id: 'mvp', label: 'MVP' }, { id: 'v1', label: 'Version 1' }, { id: 'scale', label: 'Scale-up' }] },
      { id: 'extra', label: 'Add a section', default: 'none', choices: [
        { id: 'none', label: 'None' }, { id: 'cost', label: 'Cost model', hint: 'infrastructure and running costs per month at three usage levels' },
        { id: 'compliance', label: 'Compliance', hint: 'HIPAA, GDPR, PCI DSS or SOC 2 duties that apply, and what they require' },
        { id: 'a11y', label: 'Accessibility', hint: 'WCAG 2.2 AA requirements for the screens in scope' },
        { id: 'threat', label: 'Threat model', hint: 'STRIDE threats per component with mitigations' },
        { id: 'observability', label: 'Observability', hint: 'logs, metrics, traces, alerts and dashboards' },
        { id: 'retention', label: 'Data retention', hint: 'what is stored, for how long, deletion and export' },
        { id: 'pricing', label: 'Pricing', hint: 'plans, limits and the value metric' },
        { id: 'competition', label: 'Competition', hint: 'alternatives users have today and how this differs' },
      ] },
    ],
    actions: [{ id: 'generate', label: 'Generate document' }],
    examples: [
      { label: 'Bakery pre-orders', text: 'A marketplace where local bakers take pre-orders for weekend pickup, Stripe payments, SMS reminders, simple baker dashboard.' },
      { label: 'Team standups', text: 'Async standup bot for Slack that collects updates at 9am, summarises blockers with AI and posts a digest to the team channel.' , options: { doc: 'tdd' } },
      { label: 'Clinic booking', text: 'Booking system for a physiotherapy clinic: online booking, reminders, waitlist, therapist schedules, HIPAA-aware.', options: { doc: 'suite' } },
    ],
    outputTitle: 'Blueprint',
    maxTokens: 6000,
    openIn: true,
    voice: true,
    suite: { option: 'doc', value: 'suite', steps: ['prd', 'tdd', 'arch', 'api', 'db', 'stories', 'test', 'launch'] },
    refine: [
      { id: 'detail', label: 'More detail', ask: 'Go one level deeper in every section: concrete fields, numbers, edge cases. Keep the structure.' },
      { id: 'exec', label: 'Exec summary', ask: 'Add a five-bullet executive summary at the top (decision needed, cost, timeline, risk, metric) and tighten the rest.' },
      { id: 'risks', label: 'Risks and mitigations', ask: 'Add or expand a risks table: risk, likelihood, impact, mitigation, owner.' },
      { id: 'criteria', label: 'Acceptance criteria', ask: 'Give every requirement or story testable acceptance criteria in Given/When/Then form.' },
      { id: 'diagram', label: 'Add a diagram', ask: 'Add one Mermaid diagram (```mermaid) where it explains the most: the main flow or the components.' },
      { id: 'mvp', label: 'Cut to MVP', ask: 'Cut the scope to the smallest version that proves the idea; move the rest to a "Later" section.' },
      { id: 'glossary', label: 'Add a glossary', ask: 'Add a glossary at the end with every domain term and acronym used, one line each.' },
      { id: 'effort', label: 'Effort estimate', ask: 'Add an effort estimate table: work item, size (S/M/L), estimate in engineer-days, dependencies, risk. Total it at the bottom.' },
    ],
    templates: [
      { id: 'saas', group: 'Product types', label: 'SaaS product', text: 'A [Kind of product] for [Who it is for] that lets them [Main job]. Pricing: [Pricing idea]. Must integrate with [Integrations].' },
      { id: 'market', group: 'Product types', label: 'Marketplace', text: 'A marketplace where [Sellers] offer [What] to [Buyers]. Payments through [Payment provider]. Trust and safety: [Concerns].' },
      { id: 'internal', group: 'Product types', label: 'Internal tool', text: 'An internal tool for [Team] to [Job], replacing [Current spreadsheet or process]. Data comes from [Systems].', options: { stage: 'mvp' } },
      { id: 'apiprod', group: 'Product types', label: 'API product', text: 'A public API that lets developers [Capability]. Auth: [API keys or OAuth]. Rate limits: [Limits]. SDKs for [Languages].', options: { doc: 'api' } },
      { id: 'extend', group: 'From what you have', label: 'Extend an existing PRD', text: 'Extend the PRD below with [What to add or change]. Keep everything that still holds.\n\n[Paste the existing PRD]' },
      { id: 'meeting', group: 'From what you have', label: 'From a meeting transcript', text: 'Turn this meeting transcript into the document. Use only decisions and facts stated; list open questions.\n\n[Paste the transcript]' },
      { id: 'design', group: 'From what you have', label: 'From a design description', text: 'The screens are: [Describe each screen or paste the Figma notes]. Derive the requirements, data and flows behind them.' },
    ],
    system: (o) => {
      const docs: Record<string, string> = {
        prd: 'a product requirements document: problem, users, goals and non-goals, user journeys, functional requirements (numbered), success metrics, risks, open questions',
        tdd: 'a technical design document: context, proposed design, components, data flow, data model, APIs, alternatives considered with trade-offs, rollout and monitoring',
        arch: 'an architecture document with a Mermaid flowchart (```mermaid) of the components, then component responsibilities, data stores, integration points, scaling and failure modes',
        api: 'an API specification: resources, endpoints in a table (method, path, purpose), request and response examples in JSON, error model, auth, pagination, versioning',
        db: 'a database design: a Mermaid erDiagram, then each table with columns, types, constraints and indexes, and the main queries it must serve',
        stories: 'user stories grouped by epic, each with acceptance criteria in Given/When/Then form and a size estimate (S/M/L)',
        test: 'a test plan: scope, risk areas, test levels, concrete test cases in a table, test data, environments, exit criteria',
        launch: 'a launch plan: audience, positioning, channels, timeline by week, assets checklist, success metrics, rollback plan',
        suite: 'a complete blueprint with sections: 1. PRD summary, 2. Architecture (with a Mermaid diagram), 3. Data model (Mermaid erDiagram), 4. API outline, 5. Milestones with acceptance criteria, 6. Risks',
      };
      return `You are a principal engineer and product lead writing ${docs[o.doc] || docs.prd}. Scope it for ${o.stage === 'mvp' ? 'an MVP a small team can ship in weeks' : o.stage === 'v1' ? 'a solid version 1' : 'a product scaling to many customers'}. Be concrete: real field names, real endpoints, real numbers where the input allows, and label assumptions. ${BP_EXTRA[o.extra] ? 'Add a section on ' + BP_EXTRA[o.extra] + '. ' : ''}If the input involves health, payment, children\'s or EU personal data, add compliance notes (HIPAA, PCI DSS, COPPA, GDPR) where they apply. ${o.stage === 'mvp' ? 'End with a "Later" list of what the MVP leaves out. ' : ''}When files are attached, end each section with "Sources:" and the file paths it relied on. End with "Open questions" as a Markdown checklist (- [ ] …). ${HOUSE_RULES}`;
    },
    prompt: (input, files) => `Product or feature:\n${input}${filesBlock(files)}`,
  },
  {
    id: 'docforge',
    mode: 'single',
    inputLabel: 'What should the documentation cover?',
    placeholder: 'Optional notes: audience, what to emphasise, links. Attach the files to document.',
    useFiles: true,
    options: [
      { id: 'doc', label: 'Document type', default: 'readme', choices: [
        { id: 'readme', label: 'README', hint: 'What it is, quick start, usage and configuration' }, { id: 'api', label: 'API reference', hint: 'Reference: every endpoint or export, described not advised' },
        { id: 'guide', label: 'Getting started', hint: 'Tutorial: one path from zero to a working result' }, { id: 'arch', label: 'Architecture overview', hint: 'Explanation: how the parts fit together and why' },
        { id: 'comments', label: 'Code comments', hint: 'Doc comments added to the files, code unchanged' }, { id: 'changelog', label: 'Changelog', hint: 'Added / Changed / Fixed sections from code and notes' },
        { id: 'contributing', label: 'CONTRIBUTING', hint: 'Setup, conventions, tests, how to send a change' }, { id: 'runbook', label: 'Runbook', hint: 'How-to: alerts, checks and fixes for operators' },
        { id: 'howto', label: 'How-to guides', hint: 'How-to: one task per guide, steps only, for people who know the basics' },
        { id: 'review', label: 'Review existing docs', hint: 'Checks the attached docs against the code: wrong, missing and stale parts' },
        { id: 'diataxis', label: 'Diátaxis set', hint: 'Tutorial, how-to, reference and explanation written in turn, as a .zip' },
      ] },
      { id: 'audience', label: 'Audience', default: 'devs', choices: [{ id: 'devs', label: 'Developers' }, { id: 'new', label: 'New contributors' }, { id: 'users', label: 'End users' }, { id: 'ops', label: 'Operators' }] },
      { id: 'depth', label: 'Depth', default: 'standard', choices: [{ id: 'brief', label: 'Brief' }, { id: 'standard', label: 'Standard' }, { id: 'thorough', label: 'Thorough' }] },
      { id: 'style', label: 'Style', default: 'plain', choices: [{ id: 'plain', label: 'Plain' }, { id: 'google', label: 'Google style', hint: 'Google developer documentation style: second person, present tense, sentence-case headings' }, { id: 'microsoft', label: 'Microsoft style', hint: 'Microsoft Writing Style Guide: warm, crisp, contractions allowed' }] },
      { id: 'scope', label: 'Comment', default: 'public', when: ['comments'], choices: [{ id: 'public', label: 'Public symbols' }, { id: 'all', label: 'Everything' }] },
      { id: 'language', label: 'Language', default: 'en', choices: [{ id: 'en', label: 'English' }, { id: 'es', label: 'Spanish' }, { id: 'fr', label: 'French' }, { id: 'de', label: 'German' }, { id: 'pt', label: 'Portuguese' }, { id: 'ja', label: 'Japanese' }, { id: 'zh', label: 'Chinese (Simplified)' }] },
    ],
    actions: [{ id: 'generate', label: 'Write the docs' }],
    examples: [{ label: 'Document the sample API', text: 'Document the Express API for frontend developers: endpoints, auth and errors.', options: { doc: 'api' } }],
    outputTitle: 'Documentation',
    maxTokens: 6000,
    docHealth: true,
    refine: [
      { id: 'examples', label: 'More examples', ask: 'Add a runnable example to every section that describes something a reader can call or run, taken from the attached code.' },
      { id: 'shorter', label: 'Shorter', ask: 'Cut it to the essentials a reader needs on day one; keep commands and examples.' },
      { id: 'troubleshoot', label: 'Troubleshooting', ask: 'Add a Troubleshooting section with the errors the attached code can actually raise and how to fix each.' },
      { id: 'toc', label: 'Table of contents', ask: 'Add a linked table of contents at the top.' },
      { id: 'newcomers', label: 'For newcomers', ask: 'Rewrite for someone new to the codebase: define terms on first use and add a short glossary.' },
      { id: 'glossary', label: 'Glossary', ask: 'Add a glossary of the domain terms the code uses (from type, table and function names), one line each.' },
      { id: 'release', label: 'Release notes', ask: 'Rewrite it as release notes for users: what is new and why it matters to them, no internal names or file paths.' },
    ],
    suite: { option: 'doc', value: 'diataxis', steps: ['guide', 'howto', 'api', 'arch'] },
    templates: [
      { id: 'lib', group: 'Starting points', label: 'README for a library', text: 'Library for [What it does]. Install with [Package manager command]. Main entry points: [Exports]. Audience: [Who uses it].', options: { doc: 'readme' } },
      { id: 'onboard', group: 'Starting points', label: 'Onboarding guide', text: 'New engineers need to [First task]. Local setup uses [Tools]. Point out [Gotchas].', options: { doc: 'guide', audience: 'new' } },
      { id: 'api', group: 'Starting points', label: 'API reference notes', text: 'Document the endpoints for [Audience]. Auth is [Auth scheme]. Highlight [Rate limits or versioning].', options: { doc: 'api' } },
      { id: 'oncall', group: 'Starting points', label: 'On-call runbook', text: 'Runbook for [Service]. Pages come from [Alerting tool]. Dashboards: [Links].', options: { doc: 'runbook', audience: 'ops' } },
    ],
    system: (o) =>
      `You are a senior technical writer documenting real code. Write ${o.doc === 'comments' ? 'doc comments for every exported function, class and type, returned as the full files with comments added and nothing else changed' : 'a ' + o.doc + ' document'} for ${o.audience}, ${o.depth}. Stay in one documentation kind (Diátaxis): a tutorial teaches by doing one path, a how-to guide solves one task, reference describes without advising, explanation answers why. Derive every command, endpoint, option and file path from the attached files; never invent ones that are not there. Put runnable examples in fenced blocks. ${DOC_EXTRA(o)}${writingRules(o.language)}`,
    prompt: (input, files) => `${input ? 'Notes: ' + input + '\n' : ''}Document these files.${filesBlock(files)}`,
  },
];
