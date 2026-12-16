/**
 * extras/testpilot/catalog.ts
 *
 * TestPilot's catalog, ported from OpenDevv's TestPilot Studio and brought up to 2026 practice:
 *   - TEST_TYPES: the ten test types of OpenDevv (unit, integration, functional, E2E, regression, performance, load,
 *     security, API, UI), each with model guidance and the specialists OpenDevv recommended for it;
 *   - AGENTS: the ten testing specialists (OpenDevv's "agents"), drawn as OpenDevv robots;
 *   - FRAMEWORKS: runners per language, with the command that runs the generated files;
 *   - OPTION_CHIPS: the switches of the flight plan (edge cases, error paths, mocks…).
 */
import type { Agent, AgentId, Framework, FrameworkId, Options, TestType, TestTypeId } from './types';

export const TEST_TYPES: TestType[] = [
  {
    id: 'unit', label: 'Unit', hint: 'Functions, hooks and classes in isolation', agents: ['unit', 'mutation'], family: 'unit', perModule: false,
    guide: 'Test each target in isolation through its public signature. Mock only true boundaries: network, database, file system, clock and randomness. One behaviour per test, arrange-act-assert, and table-driven cases (it.each, pytest.mark.parametrize, @ParameterizedTest) for input ranges.',
  },
  {
    id: 'integration', label: 'Integration', hint: 'Modules together, real wiring', agents: ['integration', 'contract'], family: 'unit', perModule: false,
    guide: 'Exercise several real modules together. Replace only external services (third-party HTTP APIs, payments, email) with fakes such as msw, nock or respx, and use an in-memory or containerised database only when the project already does. Assert on observable results: responses, rows written, events emitted, errors propagated.',
  },
  {
    id: 'functional', label: 'Functional', hint: 'Behaviour against the requirements', agents: ['unit', 'integration'], family: 'unit', perModule: false,
    guide: 'Write tests that read like acceptance criteria: one describe block per user-visible behaviour, Given/When/Then test names and realistic data. Cover the business rules (totals, limits, permissions, state changes) and each of their exceptions.',
  },
  {
    id: 'e2e', label: 'End-to-end', hint: 'User journeys in a real browser', agents: ['e2e', 'visual'], family: 'browser', perModule: true,
    guide: 'Write browser tests for the main journeys this module serves. Use role- and label-based locators (getByRole, getByLabel), web-first assertions that wait on their own, and no fixed waits. Stub third-party services at the network layer and seed data through the API rather than the UI. Every test must run on its own, in any order.',
  },
  {
    id: 'regression', label: 'Regression', hint: 'Pin today’s behaviour before a change', agents: ['unit', 'visual'], family: 'unit', perModule: false,
    guide: 'Write characterisation tests that capture the current behaviour exactly, including odd cases, so a refactor that changes it fails. Prefer explicit expected values over snapshots and name each test after the behaviour it pins. When the current behaviour looks like a bug, pin it anyway and add a TODO comment that names the suspected bug.',
  },
  {
    id: 'performance', label: 'Performance', hint: 'Benchmarks and time budgets', agents: ['performance'], family: 'bench', perModule: false,
    guide: 'Write benchmarks for the hot paths of the targets (Vitest bench, pytest-benchmark, JMH-style or Go benchmarks) with small, typical and large inputs. Where the framework supports it, assert a time budget; otherwise record a baseline in a comment. Keep I/O out of the measured section.',
  },
  {
    id: 'load', label: 'Load', hint: 'Traffic scenarios with k6', agents: ['performance'], family: 'load', perModule: true,
    guide: 'Write k6 scenarios for the HTTP routes of this module: a smoke run, an average-load ramp and a spike. Add thresholds (p95 latency and an error rate under 1%), checks on status codes and response bodies, think time, and test data from a SharedArray. Read the base URL from __ENV.BASE_URL.',
  },
  {
    id: 'security', label: 'Security', hint: 'Abuse cases and access control', agents: ['security'], family: 'unit', perModule: false,
    guide: 'Write tests that try to break the targets: missing or forged credentials, reading another user’s data (IDOR), injection payloads (SQL, NoSQL, command, path traversal), oversized and malformed input, mass assignment, secrets in responses or logs. Each test states the safe behaviour it expects (401, 403, 400, nothing leaked). Mark tests expected to fail against the current code with a comment naming the weakness.',
  },
  {
    id: 'api', label: 'API', hint: 'Routes, status codes, contracts', agents: ['integration', 'contract'], family: 'unit', perModule: false,
    guide: 'Test every route of the module over HTTP (supertest, FastAPI TestClient or httpx, MockMvc, httptest): successful responses and their body shape, validation errors (400 or 422), authentication (401, 403), not found (404), and idempotency where it applies. Mock the data layer at its boundary unless the project already tests against a real database.',
  },
  {
    id: 'ui', label: 'UI & components', hint: 'Rendering, interaction, accessibility', agents: ['e2e', 'visual', 'a11y'], family: 'unit', perModule: false,
    guide: 'Write component tests with Testing Library or the framework’s equivalent: render with realistic props, interact through user events, query by role and accessible name, and assert what the user sees. Cover loading, empty and error states and keyboard use. Add an axe accessibility check when the project has it installed.',
  },
];

export const AGENTS: Agent[] = [
  { id: 'unit', label: 'Unit specialist', robot: 'bot-test-automator', blurb: 'Isolated, fast, deterministic', focus: 'isolates each unit, mocks only I/O boundaries, and covers every branch and boundary value with one behaviour per test' },
  { id: 'integration', label: 'Integration architect', robot: 'bot-qa-engineer', blurb: 'Modules wired together', focus: 'tests the real wiring between modules, fakes only external services, and asserts on observable outcomes and error propagation' },
  { id: 'e2e', label: 'Journey tester', robot: 'bot-e2e-tester', blurb: 'User flows end to end', focus: 'writes user-journey tests with role-based locators, auto-waiting assertions and network stubs, never fixed waits' },
  { id: 'performance', label: 'Performance engineer', robot: 'bot-load-tester', blurb: 'Budgets, benchmarks, load', focus: 'measures hot paths with realistic data sizes, sets explicit budgets and thresholds, and keeps I/O out of measured code' },
  { id: 'security', label: 'Security tester', robot: 'bot-vuln-hunter', blurb: 'Abuse cases, access control', focus: 'adds abuse cases: broken or missing auth, IDOR, injection, malformed and oversized input, and data leaks' },
  { id: 'a11y', label: 'Accessibility tester', robot: 'bot-a11y-checker', blurb: 'Roles, names, keyboard', focus: 'queries by role and accessible name, checks keyboard paths and focus order, and runs axe where it is installed' },
  { id: 'visual', label: 'Visual regression', robot: 'bot-visual-tester', blurb: 'States that must not drift', focus: 'pins stable visual states (loading, empty, error, long text) and masks dynamic regions such as dates' },
  { id: 'mutation', label: 'Mutation tester', robot: 'bot-bug-hunter', blurb: 'Assertions that catch real bugs', focus: 'makes every assertion specific enough to fail if an operator, a boundary or a return value changes' },
  { id: 'contract', label: 'Contract tester', robot: 'bot-contract-tester', blurb: 'API shapes stay stable', focus: 'pins request and response shapes, status codes and error formats so that consumers do not break' },
  { id: 'property', label: 'Property-based tester', robot: 'bot-fuzzer', blurb: 'Invariants over many inputs', focus: 'adds property-based tests (fast-check, Hypothesis, jqwik, proptest) for invariants such as round-trips, ordering and totals' },
];

const spaced = (paths: string[]) => paths.map((p) => (/\s/.test(p) ? JSON.stringify(p) : p)).join(' ');

export const FRAMEWORKS: Framework[] = [
  { id: 'vitest', label: 'Vitest', langs: ['js'], family: 'unit', fence: 'ts', run: (p) => `npx vitest run ${spaced(p)}` },
  { id: 'jest', label: 'Jest', langs: ['js'], family: 'unit', fence: 'ts', run: (p) => `npx jest ${spaced(p)}` },
  { id: 'mocha', label: 'Mocha', langs: ['js'], family: 'unit', fence: 'js', run: (p) => `npx mocha ${spaced(p)}` },
  { id: 'node', label: 'node:test', langs: ['js'], family: 'unit', fence: 'js', run: (p) => `node --test ${spaced(p)}` },
  { id: 'playwright', label: 'Playwright', langs: ['js'], family: 'browser', fence: 'ts', run: (p) => `npx playwright test ${spaced(p)}` },
  { id: 'cypress', label: 'Cypress', langs: ['js'], family: 'browser', fence: 'ts', run: (p) => `npx cypress run --spec ${p.join(',')}` },
  { id: 'pytest', label: 'pytest', langs: ['py'], family: 'unit', fence: 'python', run: (p) => `pytest ${spaced(p)}` },
  { id: 'junit', label: 'JUnit 5', langs: ['java'], family: 'unit', fence: 'java', run: () => 'mvn test   # or ./gradlew test' },
  { id: 'go', label: 'go test', langs: ['go'], family: 'unit', fence: 'go', run: () => 'go test ./...' },
  { id: 'xunit', label: 'xUnit', langs: ['cs'], family: 'unit', fence: 'csharp', run: () => 'dotnet test' },
  { id: 'rspec', label: 'RSpec', langs: ['other'], family: 'unit', fence: 'ruby', run: (p) => `bundle exec rspec ${spaced(p)}` },
  { id: 'cargo', label: 'cargo test', langs: ['rust'], family: 'unit', fence: 'rust', run: () => 'cargo test' },
  { id: 'k6', label: 'k6', langs: ['js', 'py', 'java', 'go', 'rust', 'cs', 'other'], family: 'load', fence: 'js', run: (p) => `k6 run ${spaced(p.slice(0, 1))}` },
];

export const OPTION_CHIPS: { id: keyof Pick<Options, 'edge' | 'errors' | 'mocks' | 'setup' | 'async' | 'snapshots' | 'property' | 'a11y'>; label: string; hint: string }[] = [
  { id: 'edge', label: 'Edge cases', hint: 'Empty, null, zero, negative, very large, unicode' },
  { id: 'errors', label: 'Error paths', hint: 'Thrown errors, rejected promises, failure responses' },
  { id: 'mocks', label: 'Mock I/O', hint: 'Network, database, file system, clock, randomness' },
  { id: 'setup', label: 'Setup & teardown', hint: 'Shared fixtures; reset mocks and timers after each test' },
  { id: 'async', label: 'Async & timers', hint: 'Resolves and rejects, fake timers instead of sleeps' },
  { id: 'snapshots', label: 'Snapshots', hint: 'Only for large, stable output' },
  { id: 'property', label: 'Property-based', hint: 'Invariants over generated inputs' },
  { id: 'a11y', label: 'Accessibility', hint: 'axe checks and keyboard paths for UI' },
];

export const DEFAULT_OPTIONS: Options = { edge: true, errors: true, mocks: true, setup: true, async: true, snapshots: false, property: false, a11y: false, target: 90, location: 'convention', customDir: 'tests/generated' };

export const testTypeById = (id: TestTypeId): TestType => TEST_TYPES.find((t) => t.id === id) || TEST_TYPES[0];
export const agentById = (id: AgentId): Agent => AGENTS.find((a) => a.id === id) || AGENTS[0];
export const frameworkById = (id: FrameworkId): Framework => FRAMEWORKS.find((f) => f.id === id) || FRAMEWORKS[0];
