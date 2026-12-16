/**
 * extras/library/million.ts
 *
 * 1 Million Prompts: a generative catalog. Every prompt is one combination of a role, a task, a stack and an
 * output format: 40 × 60 × 25 × 20 = 1,200,000 distinct, specific prompts. Nothing is stored; prompt n is computed from
 * n (mixed-radix index), so search and paging are instant and the catalog costs a few kilobytes.
 *
 * Search narrows each dimension first (facets and query words), then pages through the product of what is left.
 */

import { FRAMEWORKS, compose } from './frameworks';

export interface Task {
  title: string;
  category: string;
  /** Domain pack (security, data, mobile, ml) for the tasks added in round 16. */
  pack?: string;
  goal: string;
  steps: [string, string, string];
}

export const ROLES = [
  'Staff software engineer', 'Senior frontend engineer', 'Senior backend engineer', 'Full-stack engineer', 'Mobile engineer',
  'Site reliability engineer', 'DevOps engineer', 'Platform engineer', 'Security engineer', 'Application security reviewer',
  'Data engineer', 'Database administrator', 'Machine learning engineer', 'AI engineer', 'Prompt engineer',
  'QA automation lead', 'Test engineer', 'Performance engineer', 'Accessibility specialist', 'UX engineer',
  'Software architect', 'Solutions architect', 'Tech lead', 'Engineering manager', 'Principal engineer',
  'API designer', 'Cloud architect', 'Embedded engineer', 'Game developer', 'Open-source maintainer',
  'Technical writer', 'Developer advocate', 'Product manager', 'Product designer', 'Startup CTO',
  'Code reviewer', 'Refactoring specialist', 'Migration specialist', 'Observability engineer', 'Release manager',
];

const t = (title: string, category: string, goal: string, steps: string): Task => ({ title, category, goal, steps: steps.split('|') as [string, string, string] });

export const TASKS: Task[] = [
  t('Implement a feature from a spec', 'Coding', 'ship the behaviour the spec describes, tested and documented', 'restate the acceptance criteria|implement in small, verifiable steps|add tests that pin each criterion'),
  t('Add input validation', 'Coding', 'validate every external input at the boundary and return clear errors', 'list each entry point|define schemas for requests|add tests for invalid input'),
  t('Add pagination to a list endpoint', 'Coding', 'return large lists in stable, cursor-based pages', 'choose a stable sort key|implement cursor encoding|test first, middle and last pages'),
  t('Add caching to a slow path', 'Coding', 'cut latency with a cache that never serves wrong data', 'measure the current latency|choose keys and invalidation rules|prove hit rate and freshness'),
  t('Add feature flags', 'Coding', 'ship the change dark and roll it out gradually', 'wrap the new path behind a flag|default it off|add a kill switch and a cleanup task'),
  t('Make an operation idempotent', 'Coding', 'make retries safe so nothing happens twice', 'find the side effects|add an idempotency key|test duplicate requests'),
  t('Write a CLI command', 'Coding', 'add a command with helpful flags, errors and exit codes', 'design the flags and help text|implement with clear errors|add examples to the docs'),
  t('Fix a production bug', 'Debugging', 'find the root cause and fix it with a regression test', 'reproduce it reliably|narrow down with evidence|fix the cause and add the test'),
  t('Debug a flaky test', 'Debugging', 'make the test deterministic without hiding real failures', 'run it repeatedly to measure flakiness|remove timing and ordering assumptions|prove stability over 50 runs'),
  t('Find a memory leak', 'Debugging', 'locate what keeps growing and stop it', 'capture heap snapshots over time|diff retained objects|fix and confirm memory stays flat'),
  t('Explain a confusing error', 'Debugging', 'explain the error in plain words and how to fix it', 'read the full stack trace|identify the failing assumption|give the fix and how to avoid it'),
  t('Diagnose slow page loads', 'Debugging', 'find what makes the page slow for real users', 'measure LCP, INP and CLS|find the largest contributors|propose fixes ranked by impact'),
  t('Review a pull request', 'Review', 'catch real problems before merge and explain them', 'read the intent first|review by risk: data, security, errors|write actionable comments with fixes'),
  t('Run a security review', 'Review', 'find exploitable issues and close them', 'map entry points and trust boundaries|trace input to dangerous sinks|report severity, evidence and fix'),
  t('Audit dependencies', 'Review', 'find vulnerable, abandoned and duplicate packages', 'list direct and transitive dependencies|check advisories and maintenance|propose upgrades or removals'),
  t('Check accessibility', 'Review', 'meet WCAG 2.2 AA on the main flows', 'test with keyboard only|check names, roles and contrast|fix and re-test each issue'),
  t('Review error handling', 'Review', 'make failures visible, recoverable and well reported', 'find swallowed errors|standardise error shapes|add tests for failure paths'),
  t('Write unit tests', 'Testing', 'pin the behaviour of a module with fast, focused tests', 'list behaviours and edge cases|test through the public interface|check the tests fail when the code breaks'),
  t('Write end-to-end tests', 'Testing', 'cover the critical user journey in a real browser', 'pick the journey that earns money|select elements by role and name|run headless in CI'),
  t('Write integration tests for an API', 'Testing', 'test endpoints against a real database', 'spin up a disposable database|cover success and error codes|clean up data per test'),
  t('Create a test plan', 'Testing', 'decide what to test, how, and when it is enough', 'rank risks|map them to test levels|define exit criteria'),
  t('Add property-based tests', 'Testing', 'find edge cases no one thought of', 'state invariants|generate inputs|shrink and fix failures'),
  t('Write a README', 'Docs', 'help a new developer run and change the project in one sitting', 'state what it does|document tested setup commands|explain the folder structure'),
  t('Document an API', 'Docs', 'give clients everything they need to integrate', 'list endpoints with examples|document errors and auth|add a quickstart'),
  t('Write an architecture decision record', 'Docs', 'record a decision with its context and trade-offs', 'state the context|list the options considered|record the decision and consequences'),
  t('Write a runbook', 'Docs', 'let on-call fix the issue at 3am without context', 'describe symptoms and alerts|give copy-paste diagnosis steps|document rollback'),
  t('Write release notes', 'Docs', 'tell users what changed and what they must do', 'group changes by impact|call out breaking changes|link migration steps'),
  t('Add code comments', 'Docs', 'explain why the code is the way it is', 'comment public APIs|explain non-obvious decisions|remove stale comments'),
  t('Design a system', 'Architecture', 'propose an architecture that meets the requirements with clear trade-offs', 'list functional and non-functional requirements|sketch components and data flow|compare two alternatives'),
  t('Design a database schema', 'Architecture', 'model the data so the rules are enforced by the database', 'identify entities and relations|add constraints and indexes|plan the migration'),
  t('Plan a migration', 'Architecture', 'move between systems without downtime or data loss', 'inventory what moves|plan expand, migrate, contract|define verification and rollback'),
  t('Split a monolith module', 'Architecture', 'extract a module behind a clear interface', 'find the seams|define the interface|move code behind it step by step'),
  t('Design an event-driven flow', 'Architecture', 'connect services with events that are safe to replay', 'define events and schemas|choose delivery guarantees|handle duplicates and ordering'),
  t('Refactor for readability', 'Architecture', 'make the code easier to change without changing behaviour', 'add characterisation tests|refactor in small steps|keep the tests green throughout'),
  t('Write a complex SQL query', 'Data', 'answer the question with a correct, efficient query', 'state the question precisely|write and explain the query|check the plan and indexes'),
  t('Build a data pipeline', 'Data', 'move data reliably with validation and monitoring', 'define sources and schemas|make each step idempotent|add freshness and volume checks'),
  t('Clean a messy dataset', 'Data', 'produce analysis-ready data and document every change', 'profile the columns|fix types, duplicates and gaps|record each transformation'),
  t('Optimise a slow query', 'Data', 'cut query time with evidence', 'capture the plan|add or change indexes|compare before and after timings'),
  t('Design analytics events', 'Data', 'track product usage with a clean, stable event schema', 'list the questions to answer|define events and properties|document naming rules'),
  t('Set up CI', 'DevOps', 'run lint, types and tests on every pull request', 'pin tool versions|cache dependencies|fail fast and report clearly'),
  t('Containerise a service', 'DevOps', 'build a small, secure, reproducible image', 'use a multi-stage build|run as non-root|add a health check'),
  t('Write infrastructure as code', 'DevOps', 'create the infrastructure reviewably and repeatably', 'model resources|plan and review the diff|tag and document everything'),
  t('Set up monitoring and alerts', 'DevOps', 'know about problems before users report them', 'pick user-facing signals|set thresholds and owners|test the alerts'),
  t('Plan a zero-downtime deploy', 'DevOps', 'release without errors or dropped requests', 'make the change backward compatible|roll out gradually|define the rollback trigger'),
  t('Harden a server', 'DevOps', 'reduce the attack surface of a host', 'close unused ports|enforce key-based access and updates|add audit logging'),
  t('Write a product spec', 'Product', 'define the problem, users and success before building', 'state the problem and users|list requirements and non-goals|define success metrics'),
  t('Prioritise a backlog', 'Product', 'decide what to build next and why', 'score by impact, confidence and effort|identify dependencies|propose the next two sprints'),
  t('Write user stories', 'Product', 'turn a feature into testable stories', 'split by user value|write acceptance criteria|estimate each story'),
  t('Plan an experiment', 'Product', 'test a hypothesis with a clear success threshold', 'state the hypothesis|pick the metric and threshold|plan the analysis'),
  t('Design onboarding', 'Product', 'get new users to their first success quickly', 'define the first success|remove steps that do not lead there|measure drop-off per step'),
  t('Write an incident postmortem', 'Writing', 'explain what happened and how to prevent it, without blame', 'build the timeline|find contributing causes|list owned follow-ups'),
  t('Write a technical blog post', 'Writing', 'teach one idea clearly with working examples', 'state the reader’s problem|explain with code that runs|end with the takeaway'),
  t('Write a status update', 'Writing', 'tell stakeholders where things stand in one minute', 'lead with status and dates|list risks and asks|keep it under 150 words'),
  t('Write a proposal', 'Writing', 'win agreement for a change', 'describe the problem with evidence|propose the change and cost|address objections'),
  t('Explain a concept to a beginner', 'Writing', 'teach a technical idea without jargon', 'start with an everyday analogy|introduce terms one at a time|end with a small exercise'),
  t('Build an LLM feature', 'Coding', 'add a model-powered feature that behaves predictably', 'define inputs and structured outputs|write the prompt and validation|evaluate on real examples'),
  t('Build an MCP server', 'Coding', 'expose a service to agents through well-designed tools', 'list the agent tasks|design narrow tools with strict schemas|test with a real agent'),
  t('Write a coding-agent instruction file', 'Docs', 'give coding agents the project rules in a lean AGENTS.md', 'list build and test commands|state conventions and boundaries|keep it short and current'),
  t('Reduce cloud costs', 'DevOps', 'cut spend without hurting reliability', 'break down cost by service|find idle and oversized resources|propose savings with risk'),
  t('Improve app performance', 'Debugging', 'make the slowest user flow measurably faster', 'profile the flow|fix the top bottleneck|measure again under the same conditions'),
];

export const STACKS = [
  'React + TypeScript', 'Next.js', 'Vue 3', 'SvelteKit', 'Angular', 'Node.js + Express', 'NestJS', 'Python + FastAPI', 'Django',
  'Flask', 'Go', 'Rust', 'Java + Spring Boot', 'Kotlin + Ktor', 'C# + ASP.NET Core', 'Ruby on Rails', 'PHP + Laravel', 'Swift + SwiftUI',
  'Kotlin + Jetpack Compose', 'Flutter', 'React Native', 'PostgreSQL', 'Kubernetes', 'Terraform + AWS', 'Serverless (Cloudflare Workers)',
];

export const OUTPUTS = [
  'a step-by-step plan, then the code', 'the complete code for every changed file', 'a unified diff', 'a checklist I can follow',
  'a Markdown document', 'a table of findings ranked by severity', 'an explanation for a junior developer', 'three options with trade-offs',
  'a short answer, then details', 'a Mermaid diagram plus explanation', 'test files with a coverage map', 'a pull request description',
  'commands I can copy and run', 'a one-page summary for leadership', 'an email draft', 'JSON matching a schema you define first',
  'a decision record', 'a runbook', 'questions to answer before starting', 'a review with blocking and optional comments',
];

/* ───────────── round 16 additions (appended so every earlier prompt number keeps its prompt) ───────────── */

export const PACKS: { id: string; label: string; constraint: string }[] = [
  { id: 'security', label: 'Security', constraint: 'Treat every input as hostile; name the attack each change prevents.' },
  { id: 'data', label: 'Data', constraint: 'Keep data correct first: state row counts before and after, and how to roll back.' },
  { id: 'mobile', label: 'Mobile', constraint: 'Mind battery, flaky networks and small screens; say how to test on a real device.' },
  { id: 'ml', label: 'ML and AI', constraint: 'Measure before and after on a fixed evaluation set; report cost and latency too.' },
];

const tp = (title: string, category: string, goal: string, steps: string, pack: string): Task => ({ ...t(title, category, goal, steps), pack });

/** 20 more roles: five per domain pack. */
export const MORE_ROLES: { role: string; pack: string }[] = [
  ...['Penetration tester', 'Threat modeller', 'Cloud security engineer', 'Privacy engineer', 'Incident responder'].map((role) => ({ role, pack: 'security' })),
  ...['Analytics engineer', 'Data scientist', 'Data platform engineer', 'BI developer', 'Data quality engineer'].map((role) => ({ role, pack: 'data' })),
  ...['iOS engineer', 'Android engineer', 'Mobile release manager', 'Mobile performance engineer', 'Cross-platform engineer'].map((role) => ({ role, pack: 'mobile' })),
  ...['MLOps engineer', 'Applied scientist', 'LLM evaluation engineer', 'Computer vision engineer', 'Recommender systems engineer'].map((role) => ({ role, pack: 'ml' })),
];

/** 30 more tasks in four domain packs. */
export const MORE_TASKS: Task[] = [
  tp('Write a threat model', 'Review', 'find how this system can be attacked and what stops each attack', 'map assets, entry points and trust boundaries|list threats per boundary with STRIDE|rank them and propose mitigations', 'security'),
  tp('Rotate leaked secrets', 'DevOps', 'replace every exposed secret without downtime and stop it from leaking again', 'list where each secret is used|issue new secrets and deploy them before revoking the old ones|add scanning that blocks secrets in commits', 'security'),
  tp('Fix an OWASP Top 10 issue', 'Coding', 'remove the vulnerability at its root and prove it is gone', 'reproduce the issue with a failing test|fix it at the boundary where input enters|add tests for bypass attempts', 'security'),
  tp('Generate an SBOM and triage CVEs', 'Review', 'know every dependency and fix the vulnerabilities that are reachable', 'generate a software bill of materials|match it against known CVEs|rank by reachability and propose upgrades', 'security'),
  tp('Add rate limiting and abuse protection', 'Coding', 'stop brute force and abuse without hurting normal users', 'pick limits per route and identity|implement them with clear error responses|add tests and monitoring for blocked requests', 'security'),
  tp('Review authentication and sessions', 'Review', 'find weaknesses in login, tokens and session handling', 'trace the login and logout flows|check token lifetime, storage and rotation|list issues with severity and fixes', 'security'),
  tp('Write a security incident runbook', 'Docs', 'let on-call engineers contain a breach quickly and safely', 'define severity levels and who to call|write containment and evidence steps|add communication templates', 'security'),
  tp('Harden a container image', 'DevOps', 'shrink the attack surface of the image without breaking the service', 'switch to a minimal base and a non-root user|remove tools and pin versions|scan the image and fix what it finds', 'security'),
  tp('Build a dbt model with tests', 'Data', 'turn raw tables into a tested, documented model', 'define the grain and sources|write the model in layered steps|add schema tests and documentation', 'data'),
  tp('Add data quality checks', 'Data', 'catch bad data before it reaches dashboards', 'list expectations per table and column|implement checks that run on every load|alert with the failing rows', 'data'),
  tp('Set up change data capture', 'Data', 'stream database changes to downstream systems reliably', 'choose the capture method and format|handle schema changes and deletes|verify ordering and replay', 'data'),
  tp('Design a star schema', 'Data', 'model the business for fast, simple analytics', 'identify facts and their grain|design conformed dimensions|show sample queries the model answers', 'data'),
  tp('Backfill historical data safely', 'Data', 'load past data without double counting or downtime', 'plan batches and idempotent writes|run a dry run and compare counts|backfill with progress and a rollback', 'data'),
  tp('Write a metrics definition doc', 'Docs', 'make every team compute the same numbers the same way', 'define each metric with its formula and grain|list edge cases and exclusions|link the source tables and owners', 'data'),
  tp('Profile a dataset', 'Data', 'understand the shape and quality of a dataset before using it', 'summarise columns, nulls and distributions|find duplicates and outliers|list questions for the data owner', 'data'),
  tp('Add offline sync', 'Coding', 'let the app work without a network and sync safely later', 'choose the local store and sync model|handle conflicts explicitly|test airplane mode and slow networks', 'mobile'),
  tp('Implement push notifications', 'Coding', 'send timely notifications users can control', 'register devices and store tokens|send from the server with retries|add settings to opt in and out', 'mobile'),
  tp('Prepare an app store release', 'DevOps', 'ship a release that passes review the first time', 'update versions, notes and screenshots|check privacy labels and permissions|stage the rollout with monitoring', 'mobile'),
  tp('Reduce app startup time', 'Coding', 'make the app usable faster on cold start', 'measure cold and warm start|defer work that is not needed for the first screen|verify on a low-end device', 'mobile'),
  tp('Add deep links', 'Coding', 'open the right screen from links and notifications', 'define link patterns and routes|handle cold start and logged-out states|test every link on both platforms', 'mobile'),
  tp('Fix a crash from a stack trace', 'Debugging', 'find and fix the cause of a crash reported in production', 'symbolicate and read the stack trace|reproduce with the same device state|fix and add a guard plus a test', 'mobile'),
  tp('Make a screen accessible on mobile', 'Review', 'make one screen work with screen readers and large text', 'check labels, focus order and touch targets|support dynamic type and contrast|test with VoiceOver and TalkBack', 'mobile'),
  tp('Add in-app purchases', 'Coding', 'sell products in the app and grant them reliably', 'define products and entitlements|verify receipts on the server|handle restore, refunds and errors', 'mobile'),
  tp('Evaluate a model with a test set', 'Testing', 'know how well the model works before shipping it', 'build a held-out set that matches production|pick metrics that match the goal|report results with confidence intervals', 'ml'),
  tp('Build a RAG pipeline', 'Coding', 'answer questions from documents with sources', 'chunk and embed the documents|retrieve, rerank and cite sources|evaluate answer quality and failure cases', 'ml'),
  tp('Write LLM evals', 'Testing', 'catch regressions in prompts and models automatically', 'collect real cases and expected behaviours|write graders (exact, rubric, model-graded)|run them in CI with a pass threshold', 'ml'),
  tp('Fine-tune a small model', 'Data', 'get a cheaper model that matches the quality you need', 'prepare and split the training data|fine-tune with a baseline to beat|compare quality, cost and latency', 'ml'),
  tp('Serve a model behind an API', 'DevOps', 'serve predictions with predictable latency and cost', 'package the model and its dependencies|add batching, timeouts and health checks|load test and set autoscaling', 'ml'),
  tp('Detect data drift', 'Data', 'notice when production data stops looking like training data', 'pick features and reference windows|compute drift statistics on a schedule|alert with examples and a retraining plan', 'ml'),
  tp('Reduce LLM cost and latency', 'Coding', 'cut spend and response time without losing quality', 'measure tokens, cost and latency per call|apply caching, smaller models and shorter prompts|verify quality on an eval set', 'ml'),
];

export const MORE_STACKS = ['Bun + Hono', 'Astro', 'Remix', 'Nuxt', 'Elixir + Phoenix', 'Python + LangChain', 'PyTorch', 'Apache Spark', 'dbt + Snowflake', 'Unity (C#)'];
export const MORE_OUTPUTS = ['a threat model table (STRIDE)', 'an evaluation report with metrics', 'a migration script with a rollback', 'a sequence diagram plus steps', 'a release checklist'];

/** Every role, task, stack and output: the originals first, then the additions. */
export const ALL_ROLES = [...ROLES, ...MORE_ROLES.map((r) => r.role)];
export const ALL_TASKS = [...TASKS, ...MORE_TASKS];
export const ALL_STACKS = [...STACKS, ...MORE_STACKS];
export const ALL_OUTPUTS = [...OUTPUTS, ...MORE_OUTPUTS];
/** Roles per pack (originals that belong to the domain plus the new ones). */
export const PACK_ROLES: Record<string, string[]> = {
  security: ['Security engineer', 'Application security reviewer', ...MORE_ROLES.filter((r) => r.pack === 'security').map((r) => r.role)],
  data: ['Data engineer', 'Database administrator', ...MORE_ROLES.filter((r) => r.pack === 'data').map((r) => r.role)],
  mobile: ['Mobile engineer', ...MORE_ROLES.filter((r) => r.pack === 'mobile').map((r) => r.role)],
  ml: ['Machine learning engineer', 'AI engineer', 'Prompt engineer', ...MORE_ROLES.filter((r) => r.pack === 'ml').map((r) => r.role)],
};

export const CATEGORIES = [...new Set(ALL_TASKS.map((x) => x.category))];

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const [R0, T0, S0, O0] = [ROLES.length, TASKS.length, STACKS.length, OUTPUTS.length];
const [R1, T1, S1, O1] = [ALL_ROLES.length, ALL_TASKS.length, ALL_STACKS.length, ALL_OUTPUTS.length];

/**
 * The catalog is five blocks, each a product of role × task × stack × output index lists. Block 0 is the original
 * 1.2 million (numbers 1 – 1,200,000 are unchanged); blocks 1 – 4 add the new roles, tasks, stacks and outputs
 * without overlapping, so the union is exactly the full product of the extended lists.
 */
interface Block { R: number[]; T: number[]; S: number[]; O: number[]; offset: number; size: number }
export const BLOCKS: Block[] = (() => {
  const defs = [[range(0, R0), range(0, T0), range(0, S0), range(0, O0)], [range(R0, R1), range(0, T1), range(0, S1), range(0, O1)], [range(0, R0), range(T0, T1), range(0, S1), range(0, O1)], [range(0, R0), range(0, T0), range(S0, S1), range(0, O1)], [range(0, R0), range(0, T0), range(0, S0), range(O0, O1)]];
  let offset = 0;
  return defs.map(([R, T, S, O]) => { const size = R.length * T.length * S.length * O.length; const b = { R, T, S, O, offset, size }; offset += size; return b; });
})();
export const TOTAL = BLOCKS.reduce((n, b) => n + b.size, 0);
/** The size of the original catalog (prompts 1 – 1,200,000). */
export const TOTAL_V1 = R0 * T0 * S0 * O0;

export interface MillionPrompt {
  index: number;
  role: string;
  task: Task;
  stack: string;
  output: string;
}

const make = (index: number, r: number, k: number, s: number, o: number): MillionPrompt => ({ index, role: ALL_ROLES[r], task: ALL_TASKS[k], stack: ALL_STACKS[s], output: ALL_OUTPUTS[o] });

/** Prompt number n (0 ≤ n < TOTAL) of the full catalog. Pure: the same n always gives the same prompt. */
export function promptAt(n: number): MillionPrompt {
  const i = ((Math.floor(n) % TOTAL) + TOTAL) % TOTAL;
  const b = BLOCKS.find((x) => i < x.offset + x.size)!;
  const l = i - b.offset;
  const o = l % b.O.length;
  const s = Math.floor(l / b.O.length) % b.S.length;
  const k = Math.floor(l / (b.O.length * b.S.length)) % b.T.length;
  const r = Math.floor(l / (b.O.length * b.S.length * b.T.length)) % b.R.length;
  return make(i, b.R[r], b.T[k], b.S[s], b.O[o]);
}

/** The catalog number (0-based) of a role / task / stack / output combination. */
export function indexOf(r: number, k: number, s: number, o: number): number {
  const bi = r >= R0 ? 1 : k >= T0 ? 2 : s >= S0 ? 3 : o >= O0 ? 4 : 0;
  const b = BLOCKS[bi];
  return b.offset + ((b.R.indexOf(r) * b.T.length + b.T.indexOf(k)) * b.S.length + b.S.indexOf(s)) * b.O.length + b.O.indexOf(o);
}

/* ───────────── prompt text ───────────── */

export type Variant = 'full' | 'short' | 'strict' | 'junior' | 'agent';
export interface TextOptions {
  variant?: Variant;
  /** Answer language (English when empty). */
  language?: string;
  /** A Prompt Lab framework id (rtf, costar, risen, craft, race, rice, crispe, bab); '' for the default sections. */
  framework?: string;
}

export const LANGUAGES = ['English', 'Spanish', 'German', 'French', 'Portuguese', 'Italian', 'Dutch', 'Japanese', 'Chinese', 'Korean', 'Hindi'];
const HEADINGS: Record<string, string[]> = {
  English: ['Goal', 'Context', 'Constraints', 'Steps', 'Output', 'Done when'],
  Spanish: ['Objetivo', 'Contexto', 'Restricciones', 'Pasos', 'Resultado', 'Listo cuando'],
  German: ['Ziel', 'Kontext', 'Vorgaben', 'Schritte', 'Ergebnis', 'Fertig, wenn'],
  French: ['Objectif', 'Contexte', 'Contraintes', 'Étapes', 'Résultat', 'Terminé quand'],
  Portuguese: ['Objetivo', 'Contexto', 'Restrições', 'Passos', 'Resultado', 'Pronto quando'],
  Italian: ['Obiettivo', 'Contesto', 'Vincoli', 'Passi', 'Risultato', 'Fatto quando'],
  Dutch: ['Doel', 'Context', 'Randvoorwaarden', 'Stappen', 'Resultaat', 'Klaar als'],
};
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** The parts every format is built from. */
export function promptParts(p: MillionPrompt) {
  const pack = p.task.pack ? PACKS.find((x) => x.id === p.task.pack) : null;
  return {
    role: `You are a ${p.role.toLowerCase()}.`,
    goal: `${p.task.title} in a ${p.stack} codebase. The goal is to ${p.task.goal}.`,
    context: ['Project: [project name]', 'Relevant code or files: [paste code, files or details]', 'What exists today: [current behaviour]'],
    constraints: ['Follow the existing conventions and keep changes minimal.', 'State every assumption you make; ask if something essential is missing.', ...(pack ? [pack.constraint] : [])],
    steps: p.task.steps.map((x) => cap(x) + '.'),
    output: `Deliver ${p.output}.`,
    done: [`The goal is met: ${p.task.goal}.`, 'Nothing outside the task changed, and the result can be checked (tests, commands or a review list).'],
  };
}

/**
 * The prompt text. The default layout follows 2026 context-engineering practice: goal, context, constraints, steps,
 * output and a "done when" check, with square-bracket placeholders for project details. Variants: short (one
 * paragraph), strict (extra guardrails), junior (explains as it goes) and agent (plan → act → verify loop).
 */
export function promptText(p: MillionPrompt, opts: TextOptions = {}): string {
  const x = promptParts(p);
  const lang = opts.language && opts.language !== 'English' ? opts.language : '';
  if (opts.framework) {
    const fw = FRAMEWORKS.find((f) => f.id === opts.framework);
    if (fw) {
      const val = (key: string): string => {
        if (/role|capacity/.test(key)) return p.role;
        if (/task|instructions|action|objective|statement/.test(key)) return x.goal;
        if (/context|insight|before/.test(key)) return x.context.join('\n');
        if (/format|response|expectation|end/.test(key)) return x.output.replace(/^Deliver /, '').replace(/\.$/, '') + '. Done when: ' + x.done.join(' ');
        if (/steps|bridge/.test(key)) return x.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
        if (/narrowing/.test(key)) return x.constraints.join(' ');
        if (/after/.test(key)) return x.done[0];
        if (/audience|target/.test(key)) return 'An engineer on this project';
        if (/tone|personality/.test(key)) return 'Direct and precise';
        if (/style/.test(key)) return 'Concise engineering writing';
        if (/examples/.test(key)) return '[an example of the result you want]';
        if (/experiment/.test(key)) return 'Two alternatives with trade-offs';
        return '[' + key + ']';
      };
      const vals: Record<string, string> = {};
      fw.fields.forEach((f) => (vals[f.key] = val(f.key)));
      return compose(fw, vals) + (lang ? `\n\nWrite your answer in ${lang}.` : '');
    }
  }
  const h = HEADINGS[opts.language || 'English'] || HEADINGS.English;
  const v = opts.variant || 'full';
  if (v === 'short') return [`${x.role} ${x.goal} ${x.output}`, 'Context: [paste code, files or details]', ...(lang ? [`Write your answer in ${lang}.`] : [])].join('\n');
  const constraints = [...x.constraints];
  if (v === 'strict') constraints.push('Do not add dependencies or change public APIs unless the task says so.', 'Cite file:line for every claim about the code.', 'Include tests that fail before the change and pass after it.', 'List open questions instead of guessing.');
  if (v === 'junior') constraints.push('Explain why each step matters, define terms on first use, and end with what to read next.');
  if (v === 'agent') constraints.push('Work as an autonomous coding agent: write a short plan, make one change at a time, run the tests after each change, and stop to report when blocked.', 'Never touch files outside [allowed paths]; finish with a summary of every change and how you verified it.');
  return [
    x.role,
    '',
    `## ${h[0]}`, x.goal,
    '',
    `## ${h[1]}`, ...x.context,
    '',
    `## ${h[2]}`, ...constraints.map((c) => '- ' + c),
    '',
    `## ${h[3]}`, ...x.steps.map((s2, i) => `${i + 1}. ${s2}`),
    '',
    `## ${h[4]}`, x.output,
    '',
    `## ${h[5]}`, ...x.done.map((d) => '- ' + d),
    ...(lang ? ['', `Write your answer in ${lang}.`] : []),
  ].join('\n');
}

/* ───────────── search ───────────── */

export interface Query {
  text: string;
  role: string | null;
  category: string | null;
  stack: string | null;
  output: string | null;
  /** Domain pack id, or null for every pack. */
  pack?: string | null;
}

/** Short names people type → words the catalog uses. */
export const SYNONYMS: Record<string, string> = {
  k8s: 'kubernetes', kube: 'kubernetes', pg: 'postgresql', postgres: 'postgresql', psql: 'postgresql', js: 'node.js', node: 'node.js', ts: 'typescript', py: 'python', tf: 'terraform',
  rn: 'react native', ml: 'machine learning', llm: 'llm', db: 'database', e2e: 'end-to-end', a11y: 'accessibility', perf: 'performance', sec: 'security', docs: 'document', doc: 'document',
  ui: 'frontend', fe: 'frontend', be: 'backend', infra: 'infrastructure', ios: 'ios', swiftui: 'swift', spring: 'spring boot', dotnet: '.net', csharp: 'c#', cicd: 'ci', 'ci/cd': 'ci', iac: 'infrastructure as code', rag: 'rag', mcp: 'mcp', sbom: 'sbom', cve: 'cves',
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+#./-]+/).filter((w) => w.length > 1);
const labelOf = { task: (x: Task) => `${x.title} ${x.goal} ${x.category} ${x.pack || ''}` };
let VOCAB: string[] | null = null;
/** Every word in the catalog's labels (for typo correction). */
function vocab(): string[] {
  if (!VOCAB) VOCAB = [...new Set([...ALL_ROLES, ...ALL_STACKS, ...ALL_OUTPUTS, ...ALL_TASKS.map(labelOf.task)].flatMap((x) => words(x)))];
  return VOCAB;
}
const lev = (a: string, b: string, max: number) => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
};

/** Query words after synonyms and typo correction, with the corrections made ("secuirty" → "security"). */
export function queryWords(text: string): { words: string[]; corrected: { from: string; to: string }[] } {
  const corrected: { from: string; to: string }[] = [];
  const v = vocab();
  const out = words(text).map((w) => {
    const syn = SYNONYMS[w];
    if (syn) return syn;
    if (v.some((x) => x.includes(w))) return w;
    const max = w.length >= 7 ? 2 : 1;
    let best = '';
    let bd = max + 1;
    for (const x of v) { const d = lev(w, x, max); if (d < bd) { bd = d; best = x; } }
    if (best) { corrected.push({ from: w, to: best }); return best; }
    return w;
  });
  return { words: out, corrected };
}

/**
 * Narrows each dimension by the facets and by query words (a word must match some dimension; dimensions with no
 * matching word stay whole). Returns index lists into the ALL_* arrays and the count across the five blocks.
 */
export function narrow(q: Query) {
  const { words: qw, corrected } = queryWords(q.text);
  const has = (label: string, w: string) => label.toLowerCase().includes(w);
  const pick = (n: number, facet: (i: number) => boolean, label: (i: number) => string): number[] => {
    const faceted = range(0, n).filter(facet);
    if (!qw.length) return faceted;
    const hit = faceted.filter((i) => qw.some((w) => has(label(i), w)));
    return hit.length ? hit : faceted;
  };
  const packRoles = q.pack ? PACK_ROLES[q.pack] || [] : null;
  const roles = pick(R1, (i) => (!q.role || ALL_ROLES[i] === q.role) && (!packRoles || packRoles.includes(ALL_ROLES[i])), (i) => ALL_ROLES[i]);
  const tasks = pick(T1, (i) => (!q.category || ALL_TASKS[i].category === q.category) && (!q.pack || ALL_TASKS[i].pack === q.pack), (i) => labelOf.task(ALL_TASKS[i]));
  const stacks = pick(S1, (i) => !q.stack || ALL_STACKS[i] === q.stack, (i) => ALL_STACKS[i]);
  const outputs = pick(O1, (i) => !q.output || ALL_OUTPUTS[i] === q.output, (i) => ALL_OUTPUTS[i]);
  // A query word that matches no dimension at all means no results (rather than silently ignoring it).
  const all = [...ALL_ROLES, ...ALL_STACKS, ...ALL_OUTPUTS, ...ALL_TASKS.map(labelOf.task)].map((x) => x.toLowerCase());
  const unmatched = qw.filter((w) => !all.some((x) => x.includes(w)));
  // The role band, category chips and task cloud read the dimensions directly.
  // They must agree with the zero results shown for an unknown word.
  if (unmatched.length) return { roles: [], tasks: [], stacks: [], outputs: [], parts: [], count: 0, words: qw, corrected, unmatched };
  const parts = BLOCKS.map((b) => {
    const r = roles.filter((i) => b.R.includes(i));
    const t2 = tasks.filter((i) => b.T.includes(i));
    const s2 = stacks.filter((i) => b.S.includes(i));
    const o2 = outputs.filter((i) => b.O.includes(i));
    return { r, t: t2, s: s2, o: o2, count: r.length * t2.length * s2.length * o2.length };
  });
  const count = parts.reduce((n, p) => n + p.count, 0);
  return { roles, tasks, stacks, outputs, parts, count, words: qw, corrected, unmatched };
}

/** Results [from, from + size) of a narrowed query: block by block, task-first inside a block so a page shows variety. */
export function page(q: Query, from: number, size: number, nq = narrow(q)): MillionPrompt[] {
  const out: MillionPrompt[] = [];
  if (!Number.isSafeInteger(from) || from < 0 || !Number.isSafeInteger(size) || size <= 0) return out;
  let i = from;
  const end = Math.min(nq.count, from + size);
  let base = 0;
  for (const p of nq.parts) {
    while (i < end && i < base + p.count) {
      const l = i - base;
      const k = p.t[l % p.t.length];
      const r = p.r[Math.floor(l / p.t.length) % p.r.length];
      const s = p.s[Math.floor(l / (p.t.length * p.r.length)) % p.s.length];
      const o = p.o[Math.floor(l / (p.t.length * p.r.length * p.s.length)) % p.o.length];
      out.push(make(indexOf(r, k, s, o), r, k, s, o));
      i++;
    }
    base += p.count;
    if (i >= end) break;
  }
  return out;
}

/** How many prompts each role has under the other filters (for the role band). */
export function roleCounts(q: Query): Map<string, number> {
  const nq = narrow({ ...q, role: null });
  const m = new Map<string, number>();
  for (const p of nq.parts) {
    const per = p.t.length * p.s.length * p.o.length;
    for (const r of p.r) m.set(ALL_ROLES[r], (m.get(ALL_ROLES[r]) || 0) + per);
  }
  return m;
}

/* ───────────── per-prompt facts ───────────── */

/** 0–100: steps, constraints, a concrete output, a done check, and how specific the task is. */
export function qualityOf(p: MillionPrompt): { score: number; notes: string[] } {
  const notes: string[] = [];
  let score = 40;
  if (p.task.steps.length >= 3) score += 15; else notes.push('Few steps');
  if (/table|diff|json|checklist|test files|commands|script|report|record|runbook/i.test(p.output)) score += 15; else notes.push('Output format is open');
  if (/\b(test|verify|measure|prove|check)\b/i.test(p.task.steps.join(' ') + p.task.goal)) score += 15; else notes.push('No verification step');
  if (p.task.pack) score += 10;
  if (p.task.goal.split(' ').length >= 8) score += 5;
  return { score: Math.min(100, score), notes };
}

/** The sections of the default layout, for chips. */
export const STRUCTURE = ['Role', 'Goal', 'Context', 'Constraints', 'Steps', 'Output', 'Done when'];

/** Which kind of model suits the prompt. */
export function modelHint(p: MillionPrompt): string {
  if (/Architecture|Debugging/.test(p.task.category) || /threat|design|migration|postmortem/i.test(p.task.title)) return 'A reasoning model (thinking on) suits this one.';
  if (/short answer|checklist|commands|email/.test(p.output)) return 'A fast model is enough for this one.';
  if (/Review|Testing/.test(p.task.category)) return 'Use a long-context model and paste the whole files.';
  return 'Any current frontier model works; paste the relevant files as context.';
}

/** Prompts like this one: the same task for other stacks, then other tasks of the category for the same role. */
export function related(p: MillionPrompt, n = 6): MillionPrompt[] {
  const r = ALL_ROLES.indexOf(p.role);
  const k = ALL_TASKS.indexOf(p.task);
  const s = ALL_STACKS.indexOf(p.stack);
  const o = ALL_OUTPUTS.indexOf(p.output);
  const out: MillionPrompt[] = [];
  for (let d = 1; d <= 3 && out.length < n; d++) { const s2 = (s + d) % S1; out.push(make(indexOf(r, k, s2, o), r, k, s2, o)); }
  ALL_TASKS.forEach((t2, k2) => { if (out.length < n && k2 !== k && t2.category === p.task.category) out.push(make(indexOf(r, k2, s, o), r, k2, s, o)); });
  return out.slice(0, n);
}

/** The prompt of the day: the same for everyone on a given date. */
export function promptOfTheDay(date = new Date()): MillionPrompt {
  const d = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400_000);
  return promptAt((d * 2654435761) % TOTAL);
}

/* ───────────── exports ───────────── */

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

/** System prompt (role, constraints, output) and user prompt (goal, context, steps) as two parts. */
export function splitSystemUser(p: MillionPrompt): { system: string; user: string } {
  const x = promptParts(p);
  return { system: [x.role, 'Rules:', ...x.constraints.map((c) => '- ' + c), x.output].join('\n'), user: [x.goal, '', ...x.context, '', 'Steps:', ...x.steps.map((s2, i) => `${i + 1}. ${s2}`)].join('\n') };
}

/** A Claude Code custom slash command file (.claude/commands/<name>.md); placeholders become $ARGUMENTS. */
export function asSlashCommand(p: MillionPrompt, text: string): { name: string; text: string } {
  return { name: slugOf(p.task.title) + '.md', text: ['---', `description: ${p.task.title} (${p.stack})`, 'argument-hint: [details]', '---', '', text.replace(/\[paste code, files or details\]/g, '$ARGUMENTS'), ''].join('\n') };
}

/** A Cursor project rule (.cursor/rules/<name>.mdc). */
export function asCursorRule(p: MillionPrompt, text: string): { name: string; text: string } {
  return { name: slugOf(p.task.title) + '.mdc', text: ['---', `description: ${p.task.title} for ${p.stack}`, 'globs:', 'alwaysApply: false', '---', '', text, ''].join('\n') };
}

/** A section to paste into AGENTS.md. */
export function asAgentsSection(p: MillionPrompt, text: string): string {
  return [`## ${p.task.title} (${p.stack})`, '', `When asked to ${p.task.title.toLowerCase()}, follow this:`, '', text.split('\n').map((l) => (l.startsWith('## ') ? '#' + l : l)).join('\n'), ''].join('\n');
}
