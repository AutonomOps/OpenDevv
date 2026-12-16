/**
 * opendevv/skills/facets.ts
 *
 * Technology and domain facets. When a skill's name or description mentions one of these, its notes are added to
 * the composed SKILL.md, so "react-best-practices" gets React specifics and "postgres-migrations" gets Postgres
 * specifics on top of their category playbooks. Notes are instructions, written to be followed literally.
 */
import type { Facet } from './types';

export const FACETS: Facet[] = [
  { id: 'react', label: 'React', match: /\b(react|jsx|tsx|hooks?|next\.?js|nextjs|remix)\b/i, notes: [
    'Keep components pure; derive values during render instead of syncing them with effects.',
    'Effects are for synchronising with outside systems only; every effect lists its real dependencies.',
    'Give list items stable keys from data ids, never array indexes for reorderable lists.',
    'Lift state to the lowest common parent; reach for context only for truly global values.',
    'In Next.js, keep data fetching in server components or route handlers and mark client components explicitly.',
  ], commands: ['npm run lint', 'npx tsc --noEmit'] },
  { id: 'vue', label: 'Vue, Svelte & Angular', match: /\b(vue|nuxt|svelte|sveltekit|angular)\b/i, notes: [
    'Use the framework’s reactivity primitives (ref/computed, runes, signals) rather than manual DOM updates.',
    'Keep side effects in lifecycle hooks or watchers with cleanup.',
    'Follow the official style guide for file naming and component structure.',
  ] },
  { id: 'css', label: 'CSS & Tailwind', match: /\b(css|tailwind|sass|scss|styled|theme|layout|responsive)\b/i, notes: [
    'Use design tokens (CSS variables or the Tailwind theme) instead of raw hex values and pixel one-offs.',
    'Prefer flex and grid with gap over margins between siblings.',
    'Test with long text, large fonts and 360px widths.',
    'Respect prefers-reduced-motion for every animation.',
  ] },
  { id: 'a11y', label: 'Accessibility', match: /\b(a11y|accessib|wcag|aria|screen ?reader)\b/i, notes: [
    'Every control has an accessible name; icon-only buttons need aria-label.',
    'Focus order follows the visual order and focus is always visible.',
    'Dialogs trap focus, close on Escape and return focus to the trigger.',
    'Do not convey meaning with colour alone.',
  ] },
  { id: 'python', label: 'Python', match: /\b(python|django|flask|fastapi|pydantic|pandas|numpy|pytest|poetry|uv)\b/i, notes: [
    'Type-hint public functions and run a type checker (mypy or pyright) in CI.',
    'Use virtual environments and pin dependencies in a lockfile.',
    'Prefer pathlib, f-strings, dataclasses or pydantic models, and context managers for resources.',
    'In FastAPI or Django, validate input with schemas and keep views thin.',
  ], commands: ['pytest -q', 'ruff check .', 'mypy .'] },
  { id: 'go', label: 'Go', match: /\b(golang|go-[a-z]+|[a-z]+-go)\b|\bgo (?:code|service|module|backend|api|program)/i, notes: [
    'Return errors and wrap them with context (fmt.Errorf with %w); never ignore them.',
    'Pass context.Context as the first argument for anything that does I/O.',
    'Keep interfaces small and defined by the consumer.',
  ], commands: ['go test ./...', 'go vet ./...'] },
  { id: 'rust', label: 'Rust', match: /\b(rust|cargo|tokio|axum)\b/i, notes: [
    'Model failure with Result and custom error types; avoid unwrap outside tests.',
    'Let the borrow checker shape the design rather than cloning to silence it.',
    'Run clippy with warnings as errors.',
  ], commands: ['cargo test', 'cargo clippy -- -D warnings'] },
  { id: 'jvm', label: 'Java & Kotlin', match: /\b(java|kotlin|spring|gradle|maven|jvm)\b/i, notes: [
    'Use constructor injection and keep beans stateless.',
    'Mark transactional boundaries on service methods, not controllers.',
    'Prefer immutable data classes or records for DTOs.',
  ], commands: ['./gradlew test', 'mvn -q test'] },
  { id: 'node', label: 'Node.js & TypeScript', match: /\b(node|nodejs|typescript|ts|express|nestjs|bun|deno|npm)\b/i, notes: [
    'Enable strict mode in tsconfig for new code and keep any out of public types.',
    'Validate external input with a schema library (zod, valibot) at the boundary.',
    'Never block the event loop with sync file or crypto work in request handlers.',
  ], commands: ['npm test', 'npx tsc --noEmit'] },
  { id: 'sql', label: 'SQL & Postgres', match: /\b(sql|postgres|postgresql|mysql|sqlite|supabase|prisma|drizzle|database|migration)\b/i, notes: [
    'Use parameterised queries or the ORM’s bindings; never interpolate values.',
    'Index foreign keys and the columns you filter and sort on; confirm with EXPLAIN ANALYZE.',
    'Create indexes concurrently on large tables and split risky migrations into expand and contract steps.',
    'Use row-level security or explicit tenant filters for multi-tenant tables.',
  ] },
  { id: 'nosql', label: 'Document & key-value stores', match: /\b(mongo|mongodb|redis|dynamo|dynamodb|firestore|cassandra|elastic)\b/i, notes: [
    'Design keys and documents around the access patterns, not the entity diagram.',
    'Set TTLs on caches and size limits on collections that can grow without bound.',
    'Treat cache entries as disposable; the source of truth lives elsewhere.',
  ] },
  { id: 'containers', label: 'Docker & Kubernetes', match: /\b(docker|container|kubernetes|k8s|helm|compose)\b/i, notes: [
    'Use multi-stage builds, a small pinned base image and a non-root user.',
    'Set resource requests and limits and readiness and liveness probes.',
    'Keep secrets in Kubernetes secrets or the platform vault, mounted at runtime.',
  ], commands: ['docker build .', 'kubectl diff -f .'] },
  { id: 'iac', label: 'Infrastructure as code', match: /\b(terraform|pulumi|cdk|cloudformation|ansible|opentofu)\b/i, notes: [
    'Run plan and read it before apply; never apply in CI without a reviewed plan.',
    'Keep state remote and locked; never edit it by hand.',
    'Tag every resource with owner and environment.',
  ], commands: ['terraform fmt -check', 'terraform plan'] },
  { id: 'cloud', label: 'Cloud platforms', match: /\b(aws|gcp|azure|cloudflare|vercel|netlify|fly\.io|render|lambda|s3)\b/i, notes: [
    'Grant least-privilege IAM roles per service; no wildcard actions on production resources.',
    'Keep buckets private by default and serve public assets through a CDN.',
    'Set budgets and alerts before scaling anything up.',
  ] },
  { id: 'ci', label: 'CI/CD & GitHub', match: /\b(ci|cd|ci\/cd|github actions|gitlab|pipelines?)\b/i, notes: [
    'Pin third-party actions to a commit SHA and give the workflow token minimal permissions.',
    'Cache dependencies by lockfile hash.',
    'Fail the pipeline on lint, type or test errors; never mark failures as allowed to pass.',
  ] },
  { id: 'git', label: 'Git', match: /\b(git|commit|branch|rebase|merge|pr|pull ?request|changelog)\b/i, notes: [
    'Write commit messages as "area: what changed" with a body that explains why.',
    'Keep pull requests under about 400 changed lines when possible; split refactors from behaviour changes.',
    'Never rewrite history on shared branches.',
  ] },
  { id: 'e2e', label: 'Browser testing', match: /\b(playwright|cypress|selenium|puppeteer|e2e|end-to-end|browser test)\b/i, notes: [
    'Select elements by role and accessible name, not by CSS classes.',
    'Wait for conditions (visible, enabled, URL changed), never for fixed timeouts.',
    'Isolate test data per test and reset it between runs.',
    'Capture traces or screenshots on failure.',
  ], commands: ['npx playwright test', 'npx playwright show-report'] },
  { id: 'unit', label: 'Unit test runners', match: /\b(jest|vitest|mocha|pytest|junit|rspec|unit test)\b/i, notes: [
    'Use fake timers for time-based logic and restore them after each test.',
    'Mock at the module boundary (HTTP client, clock, filesystem), not deep inside the code under test.',
    'Keep each test under a second.',
  ] },
  { id: 'llm', label: 'LLMs, prompts & RAG', match: /\b(llm|prompt|rag|embedding|vector|openai|claude|anthropic|gemini|gpt|langchain|llamaindex|agent)\b/i, notes: [
    'Specify the output format with a schema and an example, and validate every response.',
    'Retrieve a few relevant chunks with sources instead of pasting whole documents.',
    'Keep the system prompt stable to benefit from prompt caching.',
    'Measure changes against a fixed evaluation set before shipping them.',
  ] },
  { id: 'mcp', label: 'MCP servers & tools', match: /\b(mcp|model context protocol|tool[- ]?(?:call|calls|calling|use)|function calling)\b/i, notes: [
    'Name tools as verbs on nouns (create_issue, search_docs) with descriptions that say when to use them.',
    'Use strict JSON schemas with required fields and enums; reject unknown arguments.',
    'Return concise, structured results and actionable error messages the model can recover from.',
    'Mark read-only tools with readOnlyHint and require confirmation for destructive ones.',
  ] },
  { id: 'mobile', label: 'iOS, Android & cross-platform', match: /\b(ios|android|swift|swiftui|kotlin|jetpack|compose|flutter|react native|expo)\b/i, notes: [
    'Follow Human Interface Guidelines on iOS and Material guidelines on Android.',
    'Request permissions in context, right before the feature needs them, with a clear reason.',
    'Store tokens in the Keychain or Keystore, never in plain preferences.',
  ] },
  { id: 'office', label: 'Office documents', match: /\b(docx|word|pdf|pptx|powerpoint|slides?|xlsx|excel|spreadsheet|csv)\b/i, notes: [
    'Use a document library (python-docx, openpyxl, pptx, pdf-lib) rather than writing the file format by hand.',
    'Apply styles and templates instead of direct formatting so the document stays consistent.',
    'Keep formulas live in spreadsheets; do not paste computed values over them.',
    'Check the output by opening it, including page breaks, fonts and images.',
  ] },
  { id: 'auth', label: 'Auth & identity', match: /\b(auth|oauth|oidc|jwt|login|session|sso|saml|passkey|password)\b/i, notes: [
    'Use a well-maintained library or provider; do not implement crypto or token signing yourself.',
    'Hash passwords with Argon2id or bcrypt; rate-limit login and reset endpoints.',
    'Use short-lived access tokens with rotation and revoke sessions on password change.',
  ] },
  { id: 'payments', label: 'Payments', match: /\b(stripe|payment|billing|checkout|subscription|invoice|paypal)\b/i, notes: [
    'Treat the payment provider’s webhook as the source of truth; verify its signature.',
    'Make fulfilment idempotent with the provider’s event id.',
    'Store amounts as integers in the smallest currency unit.',
  ] },
  { id: 'observability', label: 'Observability', match: /\b(log|logging|metrics|tracing|otel|opentelemetry|sentry|datadog|monitor|alert)\b/i, notes: [
    'Emit structured logs with a request or trace id on every line.',
    'Alert on symptoms users feel (error rate, latency), not on every internal warning.',
    'Scrub tokens and personal data before logs leave the process.',
  ] },
  { id: 'performance', label: 'Performance', match: /\b(perf|performance|optimi[sz]|speed|latency|bundle|lighthouse|core web vitals|profil)\b/i, notes: [
    'Measure first with a profiler or Lighthouse; record the baseline.',
    'For web pages, watch LCP, INP and CLS; ship less JavaScript and size images correctly.',
    'Cache expensive results with explicit invalidation.',
  ] },
  { id: 'security-tools', label: 'Security tooling', match: /\b(owasp|cve|vuln|pentest|semgrep|snyk|sast|dast|secret|threat)\b/i, notes: [
    'Run a dependency audit and a secret scan; triage by reachability.',
    'Check the OWASP Top 10 categories that apply to the code path.',
    'Record each finding with severity, evidence and a fix.',
  ], commands: ['npm audit --omit=dev', 'gitleaks detect'] },
  { id: 'saas', label: 'Workspace tools', match: /\b(slack|notion|linear|jira|confluence|asana|trello|gmail|calendar|drive|figma|airtable|hubspot|salesforce)\b/i, notes: [
    'Use the official API or SDK with OAuth and the narrowest scopes.',
    'Respect rate limits and paginate fully.',
    'Show a preview of messages or records before creating them.',
  ] },
  { id: 'data-eng', label: 'Data engineering', match: /\b(etl|elt|pipeline|airflow|dbt|spark|kafka|warehouse|snowflake|bigquery|analytics)\b/i, notes: [
    'Make every job idempotent and re-runnable for a date range.',
    'Validate schemas at ingestion and quarantine bad rows instead of dropping them.',
    'Track freshness and row counts per table.',
  ] },
  { id: 'scraping', label: 'Web scraping & search', match: /\b(scrap|crawl|search|browser|fetch|firecrawl|serp)\b/i, notes: [
    'Respect robots.txt, terms of service and rate limits; identify your client.',
    'Prefer official APIs and feeds over HTML parsing.',
    'Store the source URL and fetch time with every extracted fact.',
  ] },
  { id: 'media', label: 'Images, video & audio', match: /\b(image|video|audio|ffmpeg|svg|canvas|gif|art|illustration|animation)\b/i, notes: [
    'Keep originals and generate derivatives at target sizes and formats.',
    'Add alt text or captions for every published asset.',
    'Check licences of any third-party media.',
  ] },
  { id: 'seo', label: 'SEO & content', match: /\b(seo|marketing|copy|blog|content|landing)\b/i, notes: [
    'One clear H1 per page, descriptive titles and meta descriptions.',
    'Write for the reader’s search intent; answer the question in the first paragraph.',
    'Make pages fast and crawlable; avoid content that only renders client-side.',
  ] },
];

/** Facets whose pattern matches the text, most specific first (by match position), capped at `max`. */
export function facetsFor(text: string, max = 3): Facet[] {
  const hits: [Facet, number][] = [];
  for (const f of FACETS) {
    const m = f.match.exec(text);
    if (m) hits.push([f, m.index]);
  }
  return hits.sort((a, b) => a[1] - b[1]).slice(0, max).map(([f]) => f);
}
