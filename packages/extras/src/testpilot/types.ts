/**
 * extras/testpilot/types.ts
 *
 * Shared types for TestPilot AI, the module-first test generator:
 *   - the catalog: test types, specialists (the "agents" of OpenDevv's TestPilot) and test frameworks;
 *   - the local gap analysis: modules, source files and their testable units, with a tested / untested verdict;
 *   - imported coverage reports;
 *   - a generation run: options, the parsed streaming output and the local quality analysis of the tests.
 * Everything here is plain data so the controller can persist runs in localStorage.
 */
import type { Effect, Lang } from '../codeviz/parse';

export type TestTypeId = 'unit' | 'integration' | 'functional' | 'e2e' | 'regression' | 'performance' | 'load' | 'security' | 'api' | 'ui';
export type AgentId = 'unit' | 'integration' | 'e2e' | 'performance' | 'security' | 'a11y' | 'visual' | 'mutation' | 'contract' | 'property';
export type FrameworkId = 'vitest' | 'jest' | 'mocha' | 'node' | 'playwright' | 'cypress' | 'pytest' | 'junit' | 'go' | 'xunit' | 'rspec' | 'cargo' | 'k6';

/** Where generated test files go. 'convention' follows the project's existing tests. */
export type Location = 'convention' | 'colocated' | '__tests__' | 'tests-flat' | 'tests-mirror' | 'custom';

/** How the project lays out its tests today (detected from existing test paths). */
export type Convention = 'colocated' | '__tests__' | 'tests-flat' | 'tests-mirror' | 'maven' | 'go' | 'pytest' | 'spec';

export interface TestType {
  id: TestTypeId;
  label: string;
  /** One line under the label in the ribbon. */
  hint: string;
  /** Instructions for the model, specific to this kind of test. */
  guide: string;
  /** Specialists selected by default for this type (OpenDevv's recommendations). */
  agents: AgentId[];
  /** Which framework family fits: unit runner, browser runner, load tool or benchmark. */
  family: 'unit' | 'browser' | 'load' | 'bench';
  /** One test file per module (user journeys, load scenarios) instead of one per source file. */
  perModule: boolean;
}

export interface Agent {
  id: AgentId;
  label: string;
  /** Robot from assets/3d/opendevv-gl-robots.js. */
  robot: string;
  blurb: string;
  /** What this specialist insists on; added to the system prompt when selected. */
  focus: string;
}

export interface Framework {
  id: FrameworkId;
  label: string;
  /** Languages the framework applies to. */
  langs: Lang[];
  family: 'unit' | 'browser' | 'load';
  /** Code-fence language for its files. */
  fence: string;
  /** Command that runs the given test files. */
  run: (paths: string[]) => string;
}

export interface Stack {
  /** Main language of the source files. */
  lang: Lang;
  language: string;
  /** Unit-level framework found in the project (or the 2026 default for the language). */
  framework: FrameworkId;
  /** Browser framework found in the project, if any. */
  browser: FrameworkId | null;
  detected: boolean;
  /** Why we believe it: "vitest in devDependencies", "tests/cart.test.ts imports vitest". */
  evidence: string[];
  /** Testing libraries already installed (Testing Library, supertest, msw, Hypothesis…). */
  libs: string[];
  /** "React + Express", "Spring Boot", "FastAPI"… */
  projectType: string;
  convention: Convention;
  /** Root folder of a tests/ layout ("tests", "test", "spec"). */
  testRoot: string;
  /** JavaScript naming: "x.test.ts" or "x.spec.ts", whichever the existing tests use. */
  testWord: 'test' | 'spec';
  /** The test script from package.json, when there is one. */
  script: string;
}

export type UnitKind = 'function' | 'component' | 'hook' | 'class' | 'route' | 'api' | 'module';

/** Something a test can call: an exported function, component, hook, class, HTTP route or exported API object. */
export interface Unit {
  /** `${file}#${name}` */
  id: string;
  file: string;
  name: string;
  kind: UnitKind;
  line: number;
  /** Decision points in its body (if, loops, &&, ?:, catch…). */
  branches: number;
  effects: Effect[];
  tested: boolean;
  /** How the verdict was reached, shown on hover. */
  evidence: string;
  /** 0..100: complexity, side effects, business-critical words, fan-in, and whether it is tested. */
  priority: number;
  level: 'high' | 'medium' | 'low';
  reasons: string[];
  /** Minutes a person would need to write good tests for it (rough: 8 + 3 per branch, capped at 60). */
  effort: number;
}

export interface GapFile {
  path: string;
  lang: Lang;
  loc: number;
  units: Unit[];
  /** Existing test files that import this file or are named after it. */
  related: string[];
  /** Files that import this one. */
  importers: number;
  /** Line coverage (0..100) from an imported report, or null. */
  coverage: number | null;
  /** Share of units with a tested verdict (0..1). */
  tested: number;
  suggested: TestTypeId;
}

export interface Module {
  /** '' is the whole project; otherwise a folder path. */
  id: string;
  label: string;
  parent: string;
  files: string[];
  units: number;
  tested: number;
  high: number;
}

export interface Analysis {
  files: GapFile[];
  byPath: Map<string, GapFile>;
  modules: Module[];
  /** Every test file in the project. */
  tests: string[];
  ms: number;
}

export interface FileCoverage {
  /** Line coverage 0..100. */
  pct: number;
  /** Hits by function name (when the report has function data). */
  fns: Map<string, number>;
  /** Hits by line number (when the report has line data). */
  lines: Map<number, number>;
}

export interface CoverageReport {
  name: string;
  format: 'lcov' | 'istanbul' | 'summary' | 'cobertura' | 'jacoco' | 'go';
  /** By project path (report paths are matched to project files on import). */
  files: Map<string, FileCoverage>;
  /** Overall line coverage of the matched files. */
  total: number;
  unmatched: number;
}

export interface Options {
  edge: boolean;
  errors: boolean;
  mocks: boolean;
  setup: boolean;
  async: boolean;
  snapshots: boolean;
  property: boolean;
  a11y: boolean;
  /** Line-coverage goal the tests should reach for the targets. */
  target: number;
  location: Location;
  customDir: string;
}

export interface GenFile {
  path: string;
  agent: AgentId | '';
  fence: string;
  code: string;
  /** The closing fence arrived. */
  done: boolean;
}

export interface GenResult {
  plan: string;
  files: GenFile[];
  notes: string;
  /** The answer stopped inside a file (output limit reached). */
  truncated: boolean;
}

export interface Run {
  id: string;
  at: number;
  project: string;
  module: string;
  type: TestTypeId;
  framework: FrameworkId;
  agents: AgentId[];
  /** Unit ids the run targeted. */
  targets: string[];
  /** Retain unfinished batches on reload. Earlier snapshots only have the returned files. */
  planned?: string[];
  focus: string;
  result: GenResult;
  model: string;
  ms: number;
  cost: number | null;
  revisions: number;
}

export interface Issue {
  level: 'error' | 'warn' | 'info';
  file: string;
  line: number;
  text: string;
  fix: string;
}

export interface FileQuality {
  path: string;
  tests: number;
  assertions: number;
  setup: boolean;
  teardown: boolean;
  mocks: boolean;
  errors: boolean;
  async: boolean;
  edges: boolean;
}

export interface Quality {
  tests: number;
  assertions: number;
  perTest: number;
  files: FileQuality[];
  issues: Issue[];
  /** Target unit ids referenced by the generated tests, and the ones not referenced. */
  covered: string[];
  missed: string[];
  /** 0..100 and how it was made up. */
  score: number;
  parts: { label: string; value: number; weight: number; note: string }[];
  recommendations: string[];
}
