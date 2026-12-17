/**
 * extras/studio/code.ts
 *
 * Studio configurations for the code tools: CodeWhisper, TestPilot AI, CodeHawk AI and CodeInsights AI.
 */
import { HOUSE_RULES, filesBlock, type StudioConfig } from './types';

/** OpenDevv's pain-point dashboards, P1–P31: frontend (P1–P10) and the Spring Boot suite (P11–P31). */
const FRONTEND = [
  { id: 'P1', label: 'Bundle analysis', focus: 'bundle size, heavy dependencies, code splitting and tree-shaking opportunities' },
  { id: 'P2', label: 'State management', focus: 'state shape, prop drilling, duplicated state, unnecessary re-renders' },
  { id: 'P3', label: 'Component duplication', focus: 'near-duplicate components and shared abstractions to extract' },
  { id: 'P4', label: 'Dependency conflicts', focus: 'outdated, conflicting or vulnerable dependencies and licence risks' },
  { id: 'P5', label: 'TypeScript migration', focus: 'untyped code, any usage and a file-by-file migration path' },
  { id: 'P6', label: 'CSS conflicts', focus: 'specificity fights, dead CSS, duplicated styles and token usage' },
  { id: 'P7', label: 'Accessibility', focus: 'WCAG 2.2 AA issues: names, roles, keyboard access, contrast, alt text' },
  { id: 'P8', label: 'Testing coverage', focus: 'critical paths without tests and the highest-value tests to add' },
  { id: 'P9', label: 'API type safety', focus: 'untyped API calls, missing runtime validation and contract drift' },
  { id: 'P10', label: 'Build configuration', focus: 'build speed, caching, environment config and CI setup' },
];
const SPRING_BOOT = [
  { id: 'P11', label: 'Dependency hell (Maven/Gradle)', focus: 'version conflicts, BOM usage and exclusions' },
  { id: 'P12', label: 'Config tracking', focus: 'property sprawl, environment-specific config and validation' },
  { id: 'P13', label: 'API endpoint map', focus: 'controllers, routes, verbs and missing documentation' },
  { id: 'P14', label: 'Bean conflicts', focus: 'ambiguous beans, qualifiers and conditional beans' },
  { id: 'P15', label: 'Logging configuration', focus: 'log levels, structured logging and sensitive data in logs' },
  { id: 'P16', label: 'Circular dependencies', focus: 'cycles between beans or packages and how to break them' },
  { id: 'P17', label: 'Auto-configuration', focus: 'which auto-configurations apply and unwanted ones' },
  { id: 'P18', label: 'Profiles', focus: 'profile activation, overlap and missing defaults' },
  { id: 'P19', label: 'Security mapping', focus: 'Spring Security filter chains, open endpoints and method security' },
  { id: 'P20', label: 'Component lifecycle', focus: 'initialisation order, @PostConstruct work and startup cost' },
  { id: 'P21', label: 'Environment diff', focus: 'differences between environments and secrets handling' },
  { id: 'P22', label: 'CORS', focus: 'allowed origins, credentials and preflight configuration' },
  { id: 'P23', label: 'Actuator security', focus: 'exposed actuator endpoints and their protection' },
  { id: 'P24', label: 'Secret detection', focus: 'hard-coded credentials, keys and tokens' },
  { id: 'P25', label: 'Annotation conflicts', focus: 'conflicting or redundant annotations' },
  { id: 'P26', label: 'Bean proxies & AOP', focus: 'self-invocation, proxy types and aspect ordering' },
  { id: 'P27', label: '@Transactional', focus: 'propagation, rollback rules, read-only and self-invocation pitfalls' },
  { id: 'P28', label: 'Bootstrap config', focus: 'property source precedence and config import order' },
  { id: 'P29', label: 'Component scan', focus: 'scan boundaries and accidentally scanned packages' },
  { id: 'P30', label: 'Startup performance', focus: 'slow startup causes and lazy initialisation' },
  { id: 'P31', label: 'JPA / Hibernate', focus: 'N+1 queries, fetch strategies, batching and indexes' },
];

export const DASHBOARD_STACKS = [
  { label: 'Frontend', dashboards: FRONTEND },
  { label: 'Spring Boot', dashboards: SPRING_BOOT },
];
export const PAIN_POINTS = DASHBOARD_STACKS.flatMap(stack => stack.dashboards);

/** Display names for CodeWhisper's languages. */
const LANG_LABEL: Record<string, string> = { typescript: 'TypeScript', javascript: 'JavaScript', python: 'Python', go: 'Go', rust: 'Rust', java: 'Java', kotlin: 'Kotlin', swift: 'Swift', csharp: 'C#', c: 'C', cpp: 'C++', ruby: 'Ruby', php: 'PHP', dart: 'Dart', scala: 'Scala', elixir: 'Elixir' };
/** Style guides CodeWhisper can follow when it improves or refactors code. */
const STYLE: Record<string, string> = { airbnb: 'the Airbnb JavaScript style guide', google: "Google's style guide for the language", pep8: 'PEP 8', effectivego: 'Effective Go', rustapi: 'the Rust API guidelines' };
/** Test frameworks for Write tests. */
const FRAMEWORK: Record<string, string> = { vitest: 'Vitest', jest: 'Jest', pytest: 'pytest', junit: 'JUnit 5 (and Mockito where needed)', go: "Go's testing package with table-driven tests", rspec: 'RSpec', xunit: 'xUnit', playwright: 'Playwright' };

export const CODE_STUDIOS: StudioConfig[] = [
  {
    id: 'whisper',
    mode: 'single',
    inputLabel: 'Code',
    placeholder: 'Paste code, or attach a file from your project.',
    codeInput: true,
    useFiles: true,
    options: [
      { id: 'level', label: 'Explain for', default: 'mid', when: ['explain', 'quiz'], choices: [{ id: 'junior', label: 'Beginner' }, { id: 'mid', label: 'Developer' }, { id: 'senior', label: 'Expert' }] },
      { id: 'target', label: 'Translate to', default: 'typescript', when: ['translate'], choices: ['typescript', 'javascript', 'python', 'go', 'rust', 'java', 'kotlin', 'swift', 'csharp', 'c', 'cpp', 'ruby', 'php', 'dart', 'scala', 'elixir'].map((l) => ({ id: l, label: LANG_LABEL[l] || l.charAt(0).toUpperCase() + l.slice(1) })) },
      { id: 'testsToo', label: 'Tests', default: 'no', when: ['translate'], choices: [{ id: 'no', label: 'Code only' }, { id: 'yes', label: 'Translate tests too' }] },
      { id: 'diagram', label: 'Diagram', default: 'off', when: ['explain'], choices: [{ id: 'off', label: 'None' }, { id: 'flow', label: 'Flowchart' }] },
      { id: 'complexity', label: 'Big-O', default: 'off', when: ['explain', 'improve', 'optimise'], choices: [{ id: 'off', label: 'Skip' }, { id: 'on', label: 'Include' }] },
      { id: 'framework', label: 'Test framework', default: 'auto', when: ['tests'], choices: [
        { id: 'auto', label: 'Match the code' }, { id: 'vitest', label: 'Vitest' }, { id: 'jest', label: 'Jest' }, { id: 'pytest', label: 'pytest' }, { id: 'junit', label: 'JUnit 5' },
        { id: 'go', label: 'Go testing' }, { id: 'rspec', label: 'RSpec' }, { id: 'xunit', label: 'xUnit' }, { id: 'playwright', label: 'Playwright' },
      ] },
      { id: 'style', label: 'Style guide', default: 'default', when: ['improve', 'refactor'], choices: [
        { id: 'default', label: 'Project style' }, { id: 'airbnb', label: 'Airbnb' }, { id: 'google', label: 'Google' }, { id: 'pep8', label: 'PEP 8' }, { id: 'effectivego', label: 'Effective Go' }, { id: 'rustapi', label: 'Rust API' },
      ] },
      { id: 'api', label: 'Public API', default: 'keep', when: ['improve', 'refactor', 'optimise', 'convert'], choices: [{ id: 'keep', label: 'Keep it' }, { id: 'free', label: 'May change' }] },
    ],
    actions: [
      { id: 'explain', label: 'Explain', hint: 'Summary, a walkthrough in order, then edge cases and risks' },
      { id: 'improve', label: 'Improve', hint: 'Bugs first, then clarity and speed; improved code and a changelog' },
      { id: 'complete', label: 'Complete', hint: 'Fill the TODOs and gaps from names, comments and context' },
      { id: 'translate', label: 'Translate', hint: 'Idiomatic code in another language, with framework mapping notes' },
      { id: 'tests', label: 'Write tests', hint: 'Focused unit tests: happy path, edge cases and failures' },
      { id: 'bugs', label: 'Find bugs', hint: 'Logic and security bugs with lines, severity and a fix each' },
      { id: 'document', label: 'Document', hint: 'Doc comments for every function and type, code unchanged' },
      { id: 'refactor', label: 'Refactor', hint: 'Cleaner structure (extract, early returns, names), same behaviour' },
      { id: 'optimise', label: 'Optimise', hint: 'Find the hot path, make it faster, complexity before and after' },
      { id: 'convert', label: 'Modernise', hint: 'Current idioms: async/await, const, hooks, template literals' },
      { id: 'regex', label: 'Regex', hint: 'Explain a regular expression, or build one from a description' },
      { id: 'sql', label: 'SQL', hint: 'What a query does, its likely plan and the indexes it needs' },
      { id: 'quiz', label: 'Quiz me', hint: 'Five questions that test your understanding, answers at the end' },
    ],
    examples: [
      { label: 'Cart hook', text: "const add = (p) => setItems((xs) => { const hit = xs.find((x) => x.id === p.id); return hit ? xs.map((x) => (x.id === p.id ? { ...x, qty: x.qty + 1 } : x)) : [...xs, { ...p, qty: 1 }]; });" },
      { label: 'Buggy debounce', text: 'function debounce(fn, ms) {\n  let t;\n  return function () {\n    clearTimeout(t);\n    t = setTimeout(fn, ms);\n  };\n}' },
      { label: 'Python chunker', text: 'def chunk(xs, n):\n    return [xs[i:i + n] for i in range(0, len(xs), n)]' },
    ],
    outputTitle: 'CodeWhisper',
    maxTokens: 5000,
    layout: 'split',
    codeResult: true,
    openIn: true,
    refine: [
      { id: 'simpler', label: 'Simpler', ask: 'Explain or write it more simply: shorter sentences, fewer terms, same correctness.' },
      { id: 'detail', label: 'More detail', ask: 'Go deeper: subtle behaviour, complexity, and the edge cases you skipped.' },
      { id: 'comments', label: 'Comment the code', ask: 'Add clear comments to the code you returned (or to the original code if you returned none).' },
      { id: 'errors', label: 'Handle errors', ask: 'Handle invalid input and failure paths explicitly in the code, and list what you added.' },
      { id: 'faster', label: 'Faster', ask: 'Focus on performance: find the hot path and give the faster version with its complexity.' },
    ],
    system: (o, action) => {
      const lang = o._lang ? `The code looks like ${o._lang}; follow the idioms and standard library of that language. ` : '';
      const bigO = o.complexity === 'on' ? ' State the time and space complexity (Big-O) of the main functions.' : '';
      const api = o.api === 'free' ? ' The public API may change if that makes the code clearly better; list every change to it.' : ' Keep the public API (exported names and signatures) unchanged.';
      const job: Record<string, string> = {
        explain: `Explain what the code does for a ${o.level === 'junior' ? 'beginner, defining terms' : o.level === 'senior' ? 'senior engineer, focusing on subtle behaviour and edge cases' : 'working developer'}: ${o.level === 'senior' ? 'start with the risks and edge cases, then a one-paragraph summary, then a walkthrough in order.' : 'a one-paragraph summary, then a walkthrough in order, then edge cases and risks.'}${o.level === 'junior' ? ' End with a short glossary of the terms you used.' : ''}${o.diagram === 'flow' ? ' Include one Mermaid flowchart (\`\`\`mermaid) of the control flow.' : ''}${bigO}`,
        improve: `Improve the code: list the problems you found (bugs first, then clarity and performance; tag each security issue with its OWASP Top 10 category, for example A03 Injection), then give the improved code in one fenced block, then a short changelog. Keep behaviour identical unless fixing a bug, and say so.${STYLE[o.style] ? ' Follow ' + STYLE[o.style] + '.' : ''}${api}${bigO}`,
        complete: 'Complete the unfinished code: fill every place marked TODO, FIXME, /* complete */, // ..., ... or ___ (if there are none, finish whatever is unfinished), inferring intent from names, comments and surrounding code. Return the completed code in one fenced block and list any assumptions.',
        translate: `Translate the code to idiomatic ${LANG_LABEL[o.target] || o.target}, using the standard library and conventions of that language. If the code uses a framework or library, use the closest idiomatic equivalent in the target and list the mapping (for example Express to FastAPI).${o.testsToo === 'yes' ? ' Translate any tests in the input as well, into the usual test framework of the target, in a second fenced block.' : ''} Return the code in one fenced block, then notes on behaviour that differs between the languages.`,
        tests: `Write focused unit tests for the code ${o.framework && o.framework !== 'auto' ? 'with ' + (FRAMEWORK[o.framework] || o.framework) : 'with the test framework its language and files suggest'}; cover the happy path, edge cases and failures. Return the test file in one fenced block and a list of what is covered.`,
        bugs: 'Find bugs: list each with a severity (High, Medium, Low), the line, why it is a bug and the fix. Logic bugs first, then security (tag each with its OWASP Top 10 category), then edge cases. If you changed anything, end with the corrected code in one fenced block.',
        document: 'Add doc comments in the standard format of the language (JSDoc or TSDoc, docstrings, KDoc, XML documentation comments, rustdoc, GoDoc) to every function, class and type: what it does, parameters, return value, errors. Return the full code in one fenced block with only comments added.',
        refactor: `Refactor for readability without changing behaviour: extract functions, use early returns, improve names, remove duplication. Give the refactored code in one fenced block, then the list of refactorings applied.${STYLE[o.style] ? ' Follow ' + STYLE[o.style] + '.' : ''}${api}`,
        optimise: `Find the hot path and make the code faster or lighter. State the complexity before and after, give the optimised code in one fenced block, and note any behaviour or memory trade-offs.${api}`,
        convert: `Modernise the code to the current idioms of its language (for example callbacks to async/await, var to const and let, class components to hooks, string building to template literals), with the same behaviour. Give the code in one fenced block, then the list of changes.${api}`,
        regex: 'If the input contains a regular expression, explain it piece by piece in a table, list what it matches and misses with examples, and point out catastrophic backtracking risks. If the input describes a pattern in words, write the regular expression, explain it, and give five matching and five non-matching test strings.',
        sql: 'Explain what the SQL does step by step, describe its likely execution plan and the expensive steps, and suggest indexes (with CREATE INDEX statements) and a rewritten query where it helps. Point out injection risks if values are concatenated into the query.',
        quiz: `Write five questions that test understanding of this code, from easy to hard (what it returns, an edge case, why a line exists, what breaks if a line changes, how to extend it)${o.level === 'junior' ? ', worded for a beginner' : ''}. Put the answers with short explanations under an "Answers" heading at the end.`,
      };
      return `You are a senior software engineer. ${lang}${job[action] || job.explain} ${HOUSE_RULES}`;
    },
    prompt: (input, files) => `${input ? '```\n' + input + '\n```' : ''}${filesBlock(files)}`,
  },
  {
    id: 'testpilot',
    mode: 'single',
    inputLabel: 'What should the tests focus on?',
    placeholder: 'Optional: behaviours, bugs to pin down, framework preferences. Attach the source files to test.',
    useFiles: true,
    signals: true,
    options: [
      { id: 'framework', label: 'Framework', default: 'auto', choices: [{ id: 'auto', label: 'Detect' }, { id: 'vitest', label: 'Vitest' }, { id: 'jest', label: 'Jest' }, { id: 'playwright', label: 'Playwright' }, { id: 'pytest', label: 'pytest' }, { id: 'junit', label: 'JUnit 5' }, { id: 'go', label: 'go test' }] },
      { id: 'kind', label: 'Test kind', default: 'unit', choices: [{ id: 'unit', label: 'Unit' }, { id: 'integration', label: 'Integration' }, { id: 'e2e', label: 'End-to-end' }, { id: 'plan', label: 'Coverage plan only' }] },
    ],
    actions: [{ id: 'generate', label: 'Generate tests' }],
    examples: [{ label: 'Sample cart + orders', text: 'Pin down cart totals and the orders route: totals, empty carts, unknown products, and that users cannot read other users’ orders.' }],
    outputTitle: 'Tests',
    maxTokens: 7000,
    system: (o) =>
      `You are a test automation lead. ${o.kind === 'plan' ? 'Produce a coverage plan: a table of functions and behaviours with risk (high/medium/low), current coverage (from the attached tests, if any) and the tests to add, ordered by value.' : `Write ${o.kind} tests${o.framework === 'auto' ? ' with the framework the files indicate (package.json, imports, existing tests)' : ' with ' + o.framework}. Start with a short coverage map (behaviour → test name), then one fenced block per test file with its path as a comment on the first line. Test through public interfaces, cover edge cases and failures, avoid sleeps and live network calls.`} ${HOUSE_RULES}`,
    prompt: (input, files) => `${input ? 'Focus: ' + input + '\n' : ''}Source files:${filesBlock(files)}`,
  },
  {
    id: 'codehawk',
    mode: 'single',
    inputLabel: 'Review focus (optional)',
    placeholder: 'What should the review pay attention to? Attach the files or paste a diff.',
    useFiles: true,
    signals: true,
    options: [
      { id: 'focus', label: 'Focus', default: 'all', choices: [{ id: 'all', label: 'Everything' }, { id: 'security', label: 'Security' }, { id: 'bugs', label: 'Bugs' }, { id: 'performance', label: 'Performance' }, { id: 'maintainability', label: 'Maintainability' }] },
      { id: 'strict', label: 'Strictness', default: 'balanced', choices: [{ id: 'blocking', label: 'Blocking issues only' }, { id: 'balanced', label: 'Balanced' }, { id: 'thorough', label: 'Thorough' }] },
    ],
    actions: [{ id: 'review', label: 'Review code' }],
    examples: [{ label: 'Review the sample API', text: 'Pre-launch review of the Express API and auth.', options: { focus: 'security' } }],
    outputTitle: 'Review',
    maxTokens: 6000,
    system: (o) =>
      `You are a meticulous senior reviewer (CodeHawk). Review the attached code with focus on ${o.focus === 'all' ? 'correctness, security, performance and maintainability' : o.focus}, ${o.strict === 'blocking' ? 'reporting only issues that should block a merge' : o.strict === 'thorough' ? 'including minor issues' : 'skipping nitpicks'}.
Output exactly:
1. "## Verdict" with a quality score out of 100 and one sentence.
2. "## Findings" as a table with columns: Severity (Critical/High/Medium/Low), File:line, Issue, Fix. Order by severity. Only report issues you can point to in the code.
3. "## Suggested patches" with fenced diffs for the top three findings.
4. "## What is good" in two or three bullets. ${HOUSE_RULES}`,
    prompt: (input, files) => `${input ? 'Focus: ' + input + '\n' : ''}Code to review:${filesBlock(files)}`,
  },
  {
    id: 'insights',
    mode: 'single',
    inputLabel: 'Anything specific to check? (optional)',
    placeholder: 'Pick a dashboard, attach the project files, and run the analysis.',
    useFiles: true,
    signals: true,
    options: [
      { id: 'pp', label: 'Dashboard', default: 'P7', choices: PAIN_POINTS.map((p) => ({ id: p.id, label: `${p.id} ${p.label}`, hint: p.focus })) },
    ],
    actions: [{ id: 'analyze', label: 'Run analysis' }],
    examples: [
      { label: 'Accessibility of the sample', text: '', options: { pp: 'P7' } },
      { label: 'API type safety', text: '', options: { pp: 'P9' } },
    ],
    outputTitle: 'Insights',
    maxTokens: 6000,
    system: (o) => {
      const p = PAIN_POINTS.find((x) => x.id === o.pp) || PAIN_POINTS[0];
      return `You are CodeInsights, a codebase analyst. Produce the ${p.id} ${p.label} dashboard: analyse ${p.focus} in the attached files.
Output exactly:
1. "## Score" with a score out of 100 and a one-line summary.
2. "## Key metrics" as a table (metric, value, note) using counts you can verify in the files.
3. "## Findings" as a table (impact High/Medium/Low, where file:line, finding, recommendation).
4. "## Plan" with the five highest-value actions, each with effort (S/M/L).
If the files cannot answer part of the dashboard (for example no build config attached), say which files are needed. ${HOUSE_RULES}`;
    },
    prompt: (input, files) => `${input ? 'Also check: ' + input + '\n' : ''}Project files:${filesBlock(files, 10_000)}`,
  },
];
