/**
 * opendevv/skills/playbooks/engineering.ts
 *
 * Category playbooks for building and running software: testing, security, DevOps, data, backend, languages,
 * code review and debugging. Each one is written as direct instructions an agent can follow step by step, which
 * is what lets a smaller model reach the result a frontier model would get from a one-line request.
 */
import type { Playbook } from '../types';

export const ENGINEERING_PLAYBOOKS: Playbook[] = [
  {
    id: 'testing',
    label: 'Testing & QA',
    mission:
      'Prove the behaviour the user cares about with tests that fail for the right reason, run fast, and stay green unless the behaviour really changes.',
    whenToUse: [
      'Adding a feature, fixing a bug or refactoring code that has users',
      'A change touches money, auth, data deletion or anything else that is expensive to get wrong',
      'The user asks for coverage, a regression test, or confidence before a release',
    ],
    inputs: [
      'The test runner and conventions already in the repo (package.json scripts, pytest.ini, folder layout, naming)',
      'The exact behaviour to pin down, phrased as "given / when / then"',
      'Existing fixtures, factories and mocks so new tests reuse them instead of inventing parallel ones',
    ],
    workflow: [
      'List the behaviours to cover: the happy path, each documented edge case, and every bug report that motivated the change.',
      'Write the failing test first for a bug fix; run it and confirm it fails with the error the user saw.',
      'Test through the public interface (exported function, HTTP endpoint, rendered UI), not private helpers.',
      'Keep one reason to fail per test; name the test after the behaviour ("rejects expired tokens"), not the method.',
      'Replace time, randomness and network with injected fakes; never sleep to wait for async work, await the condition.',
      'Run the new tests, then the whole suite, and fix flakiness before moving on.',
      'Report which behaviours are now covered and which are still untested, with the reason.',
    ],
    qualityBar: [
      'Each new test fails if the code under test is reverted',
      'The suite passes three runs in a row with no retries',
      'No test depends on execution order, wall-clock time or a live third-party service',
      'Assertions check outcomes the user can observe, not implementation details',
      'Test data is minimal and built with the repo’s factories or builders',
    ],
    pitfalls: [
      'Asserting on mocks you configured yourself, which proves nothing',
      'Snapshot tests that are approved without reading the diff',
      'Catching the exception inside the test so it can never fail',
      'Testing every getter while the risky branch stays uncovered',
      'Silently skipping tests (`.skip`, `xit`, `@pytest.mark.skip`) to make the suite green',
    ],
    verify: [
      'Run the full suite and paste the summary line (passed / failed / skipped)',
      'Temporarily break the code under test and confirm the new test catches it, then restore it',
      'For UI work, drive the running app (click, type, read) rather than relying on unit tests alone',
    ],
    deliverables: ['New or updated test files', 'The command that runs them', 'A short coverage note: what is covered, what is not'],
  },
  {
    id: 'security',
    label: 'Security',
    mission:
      'Find and close the paths an attacker would actually use, explain each risk in plain terms, and fix it without breaking legitimate use.',
    whenToUse: [
      'Code handles authentication, sessions, tokens, payments, uploads or personal data',
      'A dependency has a published vulnerability, or a secret may have leaked',
      'The user asks for a security review, a threat model or hardening before launch',
    ],
    inputs: [
      'Where trust boundaries are: browser, API, workers, third parties, admin tools',
      'How secrets are stored and loaded (env files, vaults, CI variables)',
      'The auth model: who can do what, and how the code checks it',
    ],
    workflow: [
      'Map entry points: every route, message handler, file parser and webhook that accepts outside input.',
      'For each entry point, trace input to the sinks it reaches (SQL, shell, file paths, HTML, redirects, deserialisers).',
      'Check authorisation on the server for every object access, not just authentication at the edge.',
      'Search the repo and history for committed secrets; rotate anything that was ever committed.',
      'Check dependencies against an advisory database and note which vulnerable code paths are reachable.',
      'Fix the highest-risk findings first with the smallest safe change, and add a test that reproduces each one.',
      'Write findings as: what, where (file:line), impact, how to exploit in one sentence, the fix.',
    ],
    qualityBar: [
      'User input never reaches a query, command or template without parameterisation or encoding',
      'Every object read or write checks that the caller owns or may access it',
      'No secret appears in code, logs, error messages or client bundles',
      'Cookies are HttpOnly, Secure and SameSite where they carry sessions',
      'Each fixed issue has a regression test',
    ],
    pitfalls: [
      'Validating on the client only',
      'Blocklists of "bad" characters instead of encoding for the output context',
      'Leaking whether an account exists through different error messages or timings',
      'Logging full request bodies that contain tokens or personal data',
      'Reporting theoretical issues with no reachable path while missing the IDOR in plain sight',
    ],
    verify: [
      'Reproduce each finding before the fix and show it fails after the fix',
      'Run the dependency audit and secret scan and attach their output',
      'Re-read the diff for new input paths introduced by the fix itself',
    ],
    deliverables: ['A findings table ranked by severity', 'Patches with tests', 'Follow-ups that need a human decision (rotations, policy)'],
  },
  {
    id: 'devops',
    label: 'DevOps & Cloud',
    mission:
      'Make builds, deploys and infrastructure reproducible, observable and reversible, so shipping is boring and rollback is one command.',
    whenToUse: [
      'Setting up CI, containers, infrastructure as code or a deployment pipeline',
      'A deploy failed, an environment drifted, or costs spiked',
      'The user asks to "make it run in production" or to move between providers',
    ],
    inputs: [
      'Target runtime and region, and what already exists (accounts, clusters, buckets, DNS)',
      'How config and secrets reach the runtime',
      'The rollback story today, if any',
    ],
    workflow: [
      'Write down the current state: what runs where, how it gets there, and who can change it.',
      'Pin versions everywhere: base images, actions, providers, language runtimes.',
      'Keep config in environment variables or a config service; keep secrets in the platform’s secret store.',
      'Make the pipeline fail fast: lint and unit tests before builds, builds before deploys.',
      'Plan infrastructure changes and read the plan before applying; never apply an unread diff.',
      'Add health checks, structured logs and at least one alert on the user-facing error rate.',
      'Document the deploy and the rollback as copy-pasteable commands.',
    ],
    qualityBar: [
      'A clean checkout builds and deploys with documented commands only',
      'Images are minimal, run as a non-root user and contain no secrets',
      'Infrastructure changes are code-reviewed plans, not console clicks',
      'Every service exposes a health endpoint the platform uses',
      'Rollback has been exercised at least once',
    ],
    pitfalls: [
      'Using `latest` tags so two deploys of the same commit differ',
      'Baking secrets into images or CI logs',
      'Granting wildcard IAM permissions "for now"',
      'Pipelines that retry flaky steps until green and hide real failures',
      'Changing production by hand and leaving the code out of date',
    ],
    verify: [
      'Run the pipeline from a fresh branch and attach the run link or log',
      'Show the infrastructure plan output and confirm it matches intent',
      'Hit the health endpoint after deploy and record the response',
    ],
    deliverables: ['Pipeline and infrastructure files', 'Deploy and rollback commands', 'A list of required secrets and where they live'],
  },
  {
    id: 'data',
    label: 'Data & Databases',
    mission:
      'Keep data correct first and fast second: schemas that encode the rules, migrations that are safe to run on live tables, and queries that use the indexes they need.',
    whenToUse: [
      'Designing or changing a schema, writing a migration or a data backfill',
      'Queries are slow, results look wrong, or a report disagrees with the source',
      'Building pipelines, analytics or exports',
    ],
    inputs: [
      'The current schema and row counts of the tables involved',
      'Which code paths read and write the data, and their expected load',
      'Retention, privacy and backup requirements',
    ],
    workflow: [
      'Model the entities and relationships; put invariants in the schema (NOT NULL, foreign keys, unique and check constraints).',
      'Write migrations that are backwards compatible: add columns nullable, backfill in batches, then tighten constraints.',
      'For every new query, read the plan (EXPLAIN) on realistic data and add or adjust indexes for it.',
      'Parameterise every query; never build SQL by string concatenation.',
      'Wrap multi-step writes in transactions with the right isolation level.',
      'Make backfills idempotent and resumable, and log progress.',
      'Document the rollback for each migration.',
    ],
    qualityBar: [
      'Migrations run on a copy of production-sized data without long locks',
      'No query in a hot path does a full scan of a large table',
      'Invariants are enforced by the database, not only by application code',
      'Personal data has a documented retention and deletion path',
    ],
    pitfalls: [
      'Adding a NOT NULL column with a default to a huge table in one step',
      'N+1 queries hidden behind an ORM loop',
      'Floating point for money',
      'Time zones stored as local time',
      'Deleting data in a migration with no backup or dry run',
    ],
    verify: [
      'Run migrations up and down on a fresh database',
      'Compare row counts and checksums before and after a backfill',
      'Attach EXPLAIN output for each new or changed query',
    ],
    deliverables: ['Schema and migration files', 'Query plans for new queries', 'A runbook for backfills and rollback'],
  },
  {
    id: 'backend',
    label: 'Backend & APIs',
    mission:
      'Build APIs that are predictable for clients: clear contracts, consistent errors, safe retries and enough observability to debug a bad request in minutes.',
    whenToUse: [
      'Adding or changing endpoints, webhooks, background jobs or service integrations',
      'Clients see inconsistent errors, timeouts or duplicate side effects',
      'The user asks for an API design, versioning or documentation',
    ],
    inputs: [
      'Existing routing, validation, error and auth conventions in the codebase',
      'Who calls the API and what they need back',
      'Rate limits and SLAs of downstream services',
    ],
    workflow: [
      'Write the contract first: method, path, request and response schemas, status codes and error shape.',
      'Validate input at the boundary with a schema library and reject unknown fields where the codebase does.',
      'Keep handlers thin: parse, authorise, call a service function, map the result to HTTP.',
      'Make side-effecting endpoints idempotent (idempotency keys or natural keys) so clients can retry.',
      'Set timeouts and retries with backoff for every outbound call; fail fast with a clear error.',
      'Log one structured line per request with a correlation id; never log secrets or full bodies.',
      'Update the API documentation and examples in the same change.',
    ],
    qualityBar: [
      'Every endpoint has documented request, response and error examples',
      'Errors share one shape with a stable machine-readable code',
      'Pagination, filtering and sorting are consistent across list endpoints',
      'Retrying any request cannot double-charge, double-send or double-create',
    ],
    pitfalls: [
      'Returning 200 with an error message in the body',
      'Leaking stack traces or internal ids in error responses',
      'Breaking existing clients by renaming fields without versioning',
      'Doing slow work inside the request instead of a queue',
    ],
    verify: [
      'Exercise each endpoint with a real request (curl or a test client) and record the response',
      'Run contract or integration tests against the documented schema',
      'Trigger the main error paths and check status codes and error codes',
    ],
    deliverables: ['Handlers, services and validation', 'Updated API docs or OpenAPI', 'Example requests'],
  },
  {
    id: 'languages',
    label: 'Languages & Frameworks',
    mission:
      'Write code that a strong reviewer in this language would approve: idiomatic, typed where the language allows, and consistent with the framework’s conventions.',
    whenToUse: [
      'Working in a specific language or framework and wanting its idioms, not generic code',
      'Upgrading a framework version or migrating between frameworks',
      'Setting up linting, formatting and type checking for a project',
    ],
    inputs: [
      'Language and framework versions from the lockfile or build files',
      'The project’s lint, format and type-check configuration',
      'Two or three existing files that show the house style',
    ],
    workflow: [
      'Match the existing structure: put new code where similar code already lives.',
      'Use the framework’s primitives (routing, DI, data loading, state) instead of hand-rolled ones.',
      'Prefer explicit types at module boundaries; keep `any` and unchecked casts out of new code.',
      'Handle errors the way the language expects (exceptions, Result types, error returns), consistently.',
      'Run the formatter, linter and type checker and fix every new warning.',
      'Check the framework’s upgrade notes before using an API that changed between versions.',
    ],
    qualityBar: [
      'Zero new lint or type errors',
      'Public functions have types and short doc comments',
      'No deprecated APIs for the project’s framework version',
      'Naming follows the language’s conventions',
    ],
    pitfalls: [
      'Writing Java in Python or Python in Go: patterns that fight the language',
      'Mixing two state-management or data-fetching approaches in one feature',
      'Copying examples written for a different major version',
      'Suppressing type errors instead of fixing them',
    ],
    verify: ['Run build, lint and type check and attach the summary', 'Run the tests that touch the changed modules'],
    deliverables: ['Idiomatic code in the existing structure', 'Updated config if tooling changed'],
  },
  {
    id: 'review',
    label: 'Code Review & Git',
    mission:
      'Leave the codebase better with every change: small reviewable diffs, honest descriptions, and review comments that find real problems and explain them.',
    whenToUse: [
      'Reviewing a pull request or your own diff before handing it over',
      'Writing commit messages, PR descriptions or changelogs',
      'Untangling a messy branch, a bad merge or a rebase',
    ],
    inputs: ['The diff and the issue or request it addresses', 'The project’s contribution and commit conventions', 'CI results for the branch'],
    workflow: [
      'Read the description and the linked issue first; know what the change is supposed to do.',
      'Review in order of risk: data changes, security, concurrency, error handling, then structure and naming.',
      'Run the code or the tests for anything you are unsure about instead of guessing.',
      'Write each comment as: what you see, why it matters, a concrete suggestion. Mark blocking versus optional.',
      'Keep commits focused: one logical change each, with a message that says why.',
      'Before merging, rebase or merge from main and re-run CI.',
    ],
    qualityBar: [
      'Every blocking comment names a concrete risk',
      'The PR description says what changed, why, how it was tested and how to roll back',
      'No unrelated formatting churn in the diff',
      'CI is green on the final commit',
    ],
    pitfalls: [
      'Approving because the diff is too big to read',
      'Bikeshedding names while missing a missing authorisation check',
      'Force-pushing over a teammate’s commits',
      'Commit messages like "fix" or "wip" on main',
    ],
    verify: ['Re-read the final diff top to bottom', 'Confirm CI and required checks passed'],
    deliverables: ['Review comments or a review summary', 'Clean commits and a PR description'],
  },
  {
    id: 'debugging',
    label: 'Debugging & Performance',
    mission:
      'Find the actual cause, not the nearest symptom: reproduce, isolate with evidence, fix the root, and prove it with a measurement or a test.',
    whenToUse: [
      'Something crashes, hangs, returns wrong results or got slower',
      'An error appears only in one environment or under load',
      'The user asks to speed up a page, query, build or job',
    ],
    inputs: ['The exact error, logs and steps to reproduce', 'What changed recently (deploys, dependencies, data)', 'For performance: the current number and the target'],
    workflow: [
      'Reproduce the problem reliably; write down the shortest set of steps.',
      'Form one hypothesis at a time and test it with evidence (logs, a debugger, a bisect), not by changing code at random.',
      'Narrow the search: binary-search through commits, inputs or code paths until one change flips the result.',
      'Fix the root cause; if you must also patch the symptom, say so.',
      'For performance, profile first, change the hottest path, and measure again under the same conditions.',
      'Add a regression test or a benchmark that would have caught this.',
    ],
    qualityBar: [
      'The explanation connects the cause to every observed symptom',
      'The fix is verified against the original reproduction',
      'Performance claims include before and after numbers from the same setup',
    ],
    pitfalls: [
      'Adding retries, sleeps or try/catch to make an error disappear',
      'Optimising code that the profiler says is not hot',
      'Declaring victory after one passing run of an intermittent failure',
    ],
    verify: ['Run the reproduction again and show it now passes', 'Attach profiler or timing output before and after'],
    deliverables: ['Root-cause write-up', 'The fix and its regression test', 'Measurements for performance work'],
  },
];
