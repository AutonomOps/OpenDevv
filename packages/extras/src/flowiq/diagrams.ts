/**
 * extras/flowiq/diagrams.ts
 *
 * Flow IQ's eight design surfaces. The DB Schema Designer works on a structured model (schema/*); the other seven
 * are drawn by the model as Mermaid, streamed so the diagram builds while it is written, and each comes with a
 * second, practical artefact: TypeScript classes for UML, Gherkin scenarios for sequences, a runbook for flows,
 * OpenAPI for APIs, a dbt-style SQL model for data maps, user stories for use cases and an XState machine for
 * state machines.
 */

export interface Artefact {
  label: string;
  /** Code-fence language the model must use, and the highlighter hint. */
  lang: string;
  ext: string;
  guide: string;
}

export interface DiagramType {
  id: string;
  label: string;
  short: string;
  blurb: string;
  /** Mermaid diagram keyword the model must start with (empty for the schema designer). */
  kind: string;
  guide: string;
  artefact?: Artefact;
  examples: string[];
  /** 24×24 stroke icon for the type band. */
  icon: string;
}

export const DIAGRAM_TYPES: DiagramType[] = [
  {
    id: 'db-schema', label: 'DB Schema Designer', short: 'Schema', kind: '', icon: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
    blurb: 'Tables, keys and relations as a live model: ER diagram, DDL for six databases, Prisma, Drizzle, lint and CRUD',
    guide: '',
    examples: ['Multi-tenant project management: organisations, users with roles, projects, tasks with assignees and comments, audit log', 'Online course platform with instructors, courses, lessons, enrolments, quiz attempts and certificates', 'Restaurant bookings: venues, tables, time slots, reservations, waitlist and reviews'],
  },
  {
    id: 'uml', label: 'UML Diagrams', short: 'UML', kind: 'classDiagram', icon: 'M4 4h7v7H4zM13 13h7v7h-7zM7.5 11v4.5H13M16.5 13V7.5H11',
    blurb: 'Classes, interfaces and relationships, plus TypeScript skeletons',
    guide: 'Use classDiagram with visibility markers (+ - #), typed fields and methods, <<interface>> and <<abstract>> annotations, inheritance (<|--), realisation (<|..), composition (*--), aggregation (o--) and association (-->) with multiplicities.',
    artefact: { label: 'TypeScript classes', lang: 'typescript', ext: 'ts', guide: 'TypeScript interfaces and classes matching the diagram: typed fields, method signatures with TODO bodies, implements/extends exactly as drawn.' },
    examples: ['Payment processing with a PaymentMethod interface, Card and BankTransfer, a PaymentService and a Ledger', 'Plugin system for a text editor: Plugin base class, registry, commands and lifecycle hooks', 'Ride-hailing domain: Rider, Driver, Vehicle, Trip with fare calculation strategies'],
  },
  {
    id: 'sequence', label: 'Sequence Diagram', short: 'Sequence', kind: 'sequenceDiagram', icon: 'M6 3v18M18 3v18M6 8h12M18 13H6M6 18h12',
    blurb: 'Who calls whom, in what order, with failure paths, plus Gherkin scenarios',
    guide: 'Use sequenceDiagram. Declare every participant as "participant ID as Label" (actor for people) with no quotes anywhere in names. Use autonumber, activations (+/-), alt/else for failures, opt for optional steps, par for parallel work and notes for important rules.',
    artefact: { label: 'Gherkin scenarios', lang: 'gherkin', ext: 'feature', guide: 'A Gherkin Feature with one Scenario for the happy path and one for each alt/else branch, using Given/When/Then steps that name the participants.' },
    examples: ['OAuth 2.1 login with PKCE between browser, app server, identity provider and API', 'Checkout with Stripe: cart, payment intent, 3-D Secure, webhook and order fulfilment', 'An AI agent tool call: user, chat UI, model, tool server and database, with a timeout path'],
  },
  {
    id: 'flow', label: 'Flow Diagram', short: 'Flow', kind: 'flowchart TD', icon: 'M9 3h6v4H9zM12 7v3M7 10h10l-5 5zM12 15v2M9 17h6v4H9z',
    blurb: 'Processes and decisions as a flowchart, plus an operational runbook',
    guide: 'Use flowchart TD. Decisions are diamond nodes {..} with labelled Yes/No edges. Group phases with subgraph. Use stadium nodes ([..]) for start/end. Keep labels under six words.',
    artefact: { label: 'Runbook', lang: 'markdown', ext: 'md', guide: 'A Markdown runbook: numbered steps that follow the flow, each with the owner, the check that decides the next step and what to do when it fails.' },
    examples: ['Customer support ticket triage from intake to resolution with escalation', 'CI pipeline from pull request to production deploy with canary and rollback', 'Incident response from alert to post-mortem'],
  },
  {
    id: 'api', label: 'API Designer', short: 'API', kind: 'flowchart LR', icon: 'M4 7h16M4 12h16M4 17h10M17 15l3 2-3 2',
    blurb: 'Resources and endpoints, plus a valid OpenAPI 3.1 document',
    guide: 'Use flowchart LR: clients on the left, one node per resource listing its endpoints as "METHOD /path" lines separated by <br/>, data stores and third-party services on the right.',
    artefact: { label: 'OpenAPI 3.1', lang: 'yaml', ext: 'yaml', guide: 'A valid OpenAPI 3.1 YAML document with info, servers, every endpoint under paths, request bodies, responses with schemas and error responses, components.schemas, cursor pagination parameters and a bearer security scheme.' },
    examples: ['REST API for a recipe app: recipes, ingredients, collections, reviews, search', 'Webhook-based billing API: customers, subscriptions, invoices, usage events', 'Public API for an LLM gateway: keys, models, chat completions, usage and rate limits'],
  },
  {
    id: 'data-map', label: 'Data Map (ETL)', short: 'Data map', kind: 'flowchart LR', icon: 'M3 6h5v4H3zM3 14h5v4H3zM16 10h5v4h-5zM8 8h3a2 2 0 0 1 2 2v1h3M8 16h3a2 2 0 0 0 2-2v-1',
    blurb: 'Sources, transforms and destinations of a pipeline, plus the core SQL model',
    guide: 'Use flowchart LR with subgraphs Sources, Ingest, Transform and Serve. Edges carry the dataset name and schedule. Mark datasets that carry personal data with a (PII) suffix.',
    artefact: { label: 'SQL model (dbt style)', lang: 'sql', ext: 'sql', guide: 'The central transformation as a dbt-style SQL model: CTEs per source with {{ ref() }} / {{ source() }}, typed casts, deduplication, the final select, and a short config block comment.' },
    examples: ['Product analytics: app events and Stripe into a warehouse, dbt models, dashboards', 'Nightly sync of CRM contacts into marketing lists with deduplication', 'Document ingestion for RAG: crawl, parse, chunk, embed, vector index'],
  },
  {
    id: 'use-case', label: 'Use Case', short: 'Use case', kind: 'flowchart LR', icon: 'M7 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4 14c0-2 1.3-3.5 3-3.5S10 12 10 14M13 6h8v12h-8zM15 10h4M15 14h4',
    blurb: 'Actors and what they can do, plus user stories with acceptance criteria',
    guide: 'Use flowchart LR. Actors are circle nodes ((Actor)) on the left, use cases are rounded nodes inside a subgraph named after the system, dotted edges labelled include or extend between use cases.',
    artefact: { label: 'User stories', lang: 'markdown', ext: 'md', guide: 'Markdown user stories, one per use case: "As a <actor>, I want <goal> so that <benefit>", followed by three to five acceptance criteria as Given/When/Then bullets.' },
    examples: ['Library system for members, librarians and administrators', 'Telehealth app for patients, doctors and clinic admins', 'Internal AI assistant for employees, IT admins and auditors'],
  },
  {
    id: 'state-machine', label: 'State Machine', short: 'States', kind: 'stateDiagram-v2', icon: 'M6 12a3 3 0 1 0 0-.01M18 6a3 3 0 1 0 0-.01M18 18a3 3 0 1 0 0-.01M9 11l6-4M9 13l6 4',
    blurb: 'States, transitions and guards, plus an XState v5 machine',
    guide: 'Use stateDiagram-v2 with [*] start and end, transitions labelled "event [guard] / action", composite states for sub-flows, choice points (<<choice>>) and notes for invariants.',
    artefact: { label: 'XState v5 machine', lang: 'typescript', ext: 'ts', guide: 'A TypeScript XState v5 machine using setup({ types, guards, actions }).createMachine({...}) with the same states, events, guards and actions as the diagram.' },
    examples: ['Order lifecycle from cart to delivered, with cancellation and refunds', 'Document approval with drafts, reviewers, change requests and publishing', 'Video call connection: idle, joining, connected, reconnecting, ended'],
  },
];

export const typeById = (id: string): DiagramType => DIAGRAM_TYPES.find((t) => t.id === id) || DIAGRAM_TYPES[0];
