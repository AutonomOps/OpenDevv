/**
 * extras/testpilot/prompt.ts
 *
 * Builds the model request for a TestPilot run:
 *   system  the test type's guidance, the selected specialists and their focus, the options as rules, the project's
 *           stack and conventions, the exact test file paths to write, and a strict output format that the
 *           streaming parser (output.ts) can split into a plan, files and notes;
 *   prompt  the target units, the full source of their files, the existing related tests (so the new tests follow
 *           house style and do not repeat them), the exported surface of local modules the targets import (so mocks
 *           match real signatures), and the test-related part of package.json.
 * The prompt is kept under a token budget; when it would not fit, related tests and surfaces are shortened first,
 * then long sources, and the caller is told what was trimmed.
 */
import type { XFile } from '../files';
import { parseFile } from '../codeviz/parse';
import { estimateTokens } from '../tokens';
import { agentById, frameworkById, testTypeById } from './catalog';
import { makeResolver } from './gaps';
import type { AgentId, FrameworkId, Options, Stack, TestTypeId, Unit } from './types';

/** One test file to write and what it covers. */
export interface FilePlan {
  path: string;
  sources: string[];
  units: Unit[];
}

export interface RequestInput {
  type: TestTypeId;
  framework: FrameworkId;
  agents: AgentId[];
  options: Options;
  stack: Stack;
  focus: string;
  module: string;
  plans: FilePlan[];
  /** Project files by path. */
  files: Map<string, XFile>;
  /** Related existing tests by source path. */
  related: Map<string, string[]>;
}

export interface ModelRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  /** Estimated input tokens. */
  tokens: number;
  /** What had to be shortened to fit the budget. */
  trimmed: string[];
}

/** Input budget: comfortably inside every connected model's window, leaving room for the answer. */
const BUDGET = 90_000;
const head = (text: string, lines: number) => {
  const all = text.split('\n');
  return all.length <= lines ? text : all.slice(0, lines).join('\n') + `\n… (${all.length - lines} more lines not shown)`;
};

/** The exported surface of a module: export lines (with a few lines of object/type bodies), def/class lines in Python. */
function surfaceOf(f: XFile): string {
  const lines = f.text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length && out.length < 30; i++) {
    const l = lines[i];
    if (/^export\s/.test(l) || /^(async\s+)?def\s|^class\s/.test(l) || /^\s*public\s+[\w<>[\],\s]+\(/.test(l) || /^func\s+[A-Z]|^pub\s+fn\s/.test(l)) {
      out.push(l);
      if (/[{(]\s*$/.test(l)) for (let k = 1; k <= 6 && i + k < lines.length && out.length < 30; k++) { out.push(lines[i + k]); if (/^[}\])]/.test(lines[i + k])) break; }
    }
  }
  return out.join('\n');
}

/** The test-related part of package.json: the test script and the testing dependencies. */
function npmContext(files: Map<string, XFile>): string {
  const pkg = files.get('package.json');
  if (!pkg) return '';
  try {
    const j = JSON.parse(pkg.text);
    const deps = Object.keys({ ...(j.dependencies || {}), ...(j.devDependencies || {}) });
    const testing = deps.filter((d) => /test|jest|vitest|mocha|chai|sinon|playwright|cypress|msw|nock|supertest|faker|fast-check|axe|happy-dom|jsdom|k6/i.test(d));
    const runtime = deps.filter((d) => !testing.includes(d)).slice(0, 25);
    return `package.json: test script ${JSON.stringify((j.scripts && j.scripts.test) || '')}; testing packages: ${testing.join(', ') || 'none'}; runtime packages: ${runtime.join(', ')}${j.type ? `; "type": "${j.type}"` : ''}`;
  } catch {
    return '';
  }
}

export function buildRequest(o: RequestInput): ModelRequest {
  const type = testTypeById(o.type);
  const fw = frameworkById(o.framework);
  const s = o.stack;
  const op = o.options;
  const paths = o.plans.map((p) => p.path);
  const rules = [
    'Test only through the public interface of each target, and never modify the source.',
    'Every test makes at least one specific assertion; no test can pass vacuously.',
    op.edge && 'Cover edge cases: empty and missing values, zero and negative numbers, very large inputs, unicode and whitespace.',
    op.errors && 'Cover error paths: thrown errors, rejected promises, failure responses and invalid input.',
    op.mocks ? 'Mock network, database, file system, clock and randomness at their boundary; never call live services.' : 'Prefer real collaborators; mock only what cannot run inside a test.',
    op.setup && 'Put shared setup in beforeEach or fixtures, and reset mocks and timers after each test.',
    op.async && 'Await async code and assert on resolved and rejected values; use fake timers instead of real waits.',
    op.snapshots ? 'Snapshots are allowed for large, stable output only.' : 'Do not use snapshot assertions.',
    op.property && 'Add property-based tests for invariants (fast-check, Hypothesis, jqwik or proptest); name the package under Notes if the project lacks it.',
    op.a11y && 'For UI targets, add an axe accessibility check and keyboard-path tests.',
    `Aim for at least ${op.target}% line coverage of the targets.`,
    'Deterministic tests only: fixed dates, seeds and IDs, and no dependence on test order.',
    'Name tests by behaviour, for example "returns 401 when the token is missing".',
    'Follow the conventions of the existing tests shown (imports, helpers, naming) and do not repeat what they already cover.',
    'Import the code under test with paths that are correct relative to each test file.',
    `Use only packages the project already has${s.libs.length ? ` (${s.libs.join(', ')})` : ''}; if another one is essential, list it under Notes.`,
  ].filter(Boolean) as string[];

  const system = [
    `You are TestPilot, a team of senior test engineers. Write ${type.label.toLowerCase()} tests with ${fw.label} for a ${s.projectType} project (${s.language}).`,
    `What these tests are for:\n${type.guide}`,
    `Specialists on this run. Write each file as the specialist best suited to it, and apply every selected specialist's focus where it fits:\n${o.agents.map((id) => { const a = agentById(id); return `- ${a.id}: ${a.label}, who ${a.focus}.`; }).join('\n')}`,
    `Rules:\n${rules.map((r) => '- ' + r).join('\n')}`,
    `Write exactly these files:\n${o.plans.map((p) => `- ${p.path}${p.sources.length ? ` (covers ${p.sources.join(', ')})` : ''}`).join('\n')}`,
    [
      'Output format, exactly, with no other prose:',
      '## Plan',
      '| Target | Test case | Kind |',
      '|---|---|---|',
      'One row per test case. Kind is one of: happy path, edge case, error path, security, async, a11y, performance.',
      '',
      'Then every file:',
      '### FILE: <path> · <specialist id>',
      '```' + fw.fence,
      '<the complete file>',
      '```',
      `The specialist id is one of: ${o.agents.join(', ')}. Example heading: ### FILE: ${paths[0] || 'tests/example.test.ts'} · ${o.agents[0] || 'unit'}`,
      '',
      '## Notes',
      `- Run: \`${fw.run(paths)}\``,
      '- Packages to add, setup needed, and anything you could not test and why. Keep it short.',
    ].join('\n'),
  ].join('\n\n');

  // Gather context, then fit it to the budget.
  const resolve = makeResolver([...o.files.keys()]);
  const sources = [...new Set(o.plans.flatMap((p) => p.sources))].map((p) => o.files.get(p)).filter((f): f is XFile => !!f);
  const relatedPaths = [...new Set(sources.flatMap((f) => o.related.get(f.path) || []))].slice(0, 6);
  const surfaces = new Map<string, XFile>();
  for (const f of sources) {
    for (const im of parseFile(f).imports) {
      const target = resolve(f.path, im.spec);
      const tf = target ? o.files.get(target) : undefined;
      if (tf && !sources.includes(tf) && surfaces.size < 8) surfaces.set(tf.path, tf);
    }
  }
  const targets = o.plans.flatMap((p) => p.units).map((u) => `- ${u.file}: ${u.name} (${u.kind}, line ${u.line}${u.branches ? `, ${u.branches} branches` : ''}${u.effects.length ? `, ${u.effects.join('/')}` : ''})`);
  const trimmed: string[] = [];
  let srcLines = 100_000;
  let relLines = 400;
  let showSurfaces = true;
  const compose = () => [
    `Module: ${o.module || 'whole project'}.${o.focus.trim() ? `\nFocus from the user: ${o.focus.trim()}` : ''}`,
    `Targets (cover every one):\n${targets.join('\n')}`,
    ...sources.map((f) => `<source path="${f.path}">\n${head(f.text, srcLines)}\n</source>`),
    relatedPaths.length ? `Existing tests related to these files (match their style, do not duplicate them):\n${relatedPaths.map((p) => `<test path="${p}">\n${head((o.files.get(p) || { text: '' }).text, relLines)}\n</test>`).join('\n')}` : 'There are no existing tests for these files.',
    showSurfaces && surfaces.size ? `Exported surface of local modules the targets import (for mocks):\n${[...surfaces.values()].map((f) => `<surface path="${f.path}">\n${surfaceOf(f)}\n</surface>`).join('\n')}` : '',
    npmContext(o.files),
  ].filter(Boolean).join('\n\n');
  let prompt = compose();
  let tokens = estimateTokens(system + prompt);
  if (tokens > BUDGET) { relLines = 120; showSurfaces = false; trimmed.push('related tests shortened', 'import surfaces left out'); prompt = compose(); tokens = estimateTokens(system + prompt); }
  while (tokens > BUDGET && srcLines > 120) { srcLines = srcLines > 2000 ? 1200 : Math.floor(srcLines / 2); prompt = compose(); tokens = estimateTokens(system + prompt); }
  if (srcLines < 100_000) trimmed.push(`sources cut to ${srcLines} lines each`);
  return { system, prompt, tokens, trimmed, maxTokens: Math.min(16_000, 4000 + 2500 * o.plans.length) };
}
