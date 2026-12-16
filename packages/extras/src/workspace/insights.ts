/**
 * extras/workspace/insights.ts
 *
 * What the Workspaces page knows about a project beyond its size, computed once when a project is opened (only
 * metadata is kept, never file contents):
 *   stack      more ecosystems (Maven, Gradle, Cargo, Poetry, Go modules, .NET, Rails, Laravel) and monorepos
 *   checks     test frameworks, CI, licence, README summary, file types, largest files, tokens per folder
 *   health     a 0-100 score from local checks (tests, docs, CI, licence, lockfile) with its parts, doc health from
 *              DocForge's scanner, and the test gap estimate from TestPilot's analysis
 *   git        branch and last commit, read from .git when the folder handle is available
 *   treemap    a slice-and-dice layout of tokens per folder for the card's token map
 *   suggest    the next useful action per project, with the tool that does it
 */
import type { XFile } from '../files';
import { docHealth } from '../studio/docHealth';
import { analyzeProject } from '../testpilot/gaps';

export interface Insights {
  langCount: number;
  fileTypes: [string, number][];
  largest: [string, number][];
  folders: [string, number][];
  tests: string[];
  ci: string[];
  licence: string;
  readme: string;
  monorepo: { tool: string; packages: string[] } | null;
  health: { score: number; parts: { label: string; ok: boolean; weight: number }[] };
  docScore: number | null;
  testGap: { units: number; tested: number } | null;
  extraStack: string[];
}

const find = (files: XFile[], re: RegExp) => files.find((f) => re.test(f.path));

/** Ecosystems the original detector did not cover (it still runs; these are added to its list). */
export function detectMore(files: XFile[]): string[] {
  const out = new Set<string>();
  if (find(files, /(^|\/)Cargo\.toml$/)) out.add('Cargo');
  const py = find(files, /(^|\/)pyproject\.toml$/);
  if (py && /\[tool\.poetry\]/.test(py.text)) out.add('Poetry');
  if (find(files, /(^|\/)go\.mod$/)) out.add('Go modules');
  if (find(files, /\.(csproj|fsproj|vbproj|sln)$|(^|\/)global\.json$/)) out.add('.NET');
  const gem = find(files, /(^|\/)Gemfile$/);
  if (gem && /['"]rails['"]/.test(gem.text)) out.add('Rails');
  const composer = find(files, /(^|\/)composer\.json$/);
  if (composer && /laravel\/framework/.test(composer.text)) out.add('Laravel');
  if (find(files, /(^|\/)pom\.xml$/)) out.add('Maven');
  if (find(files, /(^|\/)build\.gradle(\.kts)?$|(^|\/)settings\.gradle(\.kts)?$/)) out.add('Gradle');
  return [...out];
}

/** Monorepo tool and package folders: npm/yarn workspaces, pnpm, Turborepo, Nx, Lerna, Cargo and Go workspaces. */
export function detectMonorepo(files: XFile[]): { tool: string; packages: string[] } | null {
  const pkgDirs = files.filter((f) => /(^|\/)package\.json$/.test(f.path) && f.path.includes('/')).map((f) => f.path.replace(/\/package\.json$/, ''));
  const root = find(files, /^package\.json$/);
  let tool = '';
  if (find(files, /^nx\.json$/)) tool = 'Nx';
  else if (find(files, /^turbo\.json$/)) tool = 'Turborepo';
  else if (find(files, /^pnpm-workspace\.yaml$/)) tool = 'pnpm workspaces';
  else if (find(files, /^lerna\.json$/)) tool = 'Lerna';
  else if (root && /"workspaces"\s*:/.test(root.text)) tool = 'npm workspaces';
  else if (find(files, /^go\.work$/)) tool = 'Go workspace';
  else {
    const cargo = find(files, /^Cargo\.toml$/);
    if (cargo && /\[workspace\]/.test(cargo.text)) tool = 'Cargo workspace';
  }
  if (!tool) return null;
  const nested = files.filter((f) => /(^|\/)(Cargo\.toml|go\.mod)$/.test(f.path) && f.path.includes('/')).map((f) => f.path.replace(/\/[^/]+$/, ''));
  return { tool, packages: [...new Set([...pkgDirs, ...nested])].sort().slice(0, 40) };
}

/** Test frameworks from manifests and test file names. */
export function detectTests(files: XFile[]): string[] {
  const out = new Set<string>();
  const all = files.map((f) => f.path);
  const pkg = find(files, /(^|\/)package\.json$/);
  const deps = pkg ? pkg.text : '';
  ([['vitest', 'Vitest'], ['jest', 'Jest'], ['mocha', 'Mocha'], ['@playwright/test', 'Playwright'], ['cypress', 'Cypress'], ['@testing-library', 'Testing Library']] as const).forEach(([d, l]) => deps.includes(`"${d}`) && out.add(l));
  const text = files.filter((f) => /(^|\/)(pyproject\.toml|requirements[\w-]*\.txt|setup\.cfg|pytest\.ini|tox\.ini)$/.test(f.path)).map((f) => f.text).join('\n');
  if (/pytest/.test(text) || all.some((p) => /(^|\/)test_[^/]+\.py$|_test\.py$/.test(p))) out.add('pytest');
  if (all.some((p) => /_test\.go$/.test(p))) out.add('go test');
  if (files.some((f) => /\.java$/.test(f.path) && /org\.junit/.test(f.text))) out.add('JUnit');
  if (files.some((f) => /\.rs$/.test(f.path) && /#\[test\]/.test(f.text))) out.add('cargo test');
  if (all.some((p) => /_spec\.rb$/.test(p))) out.add('RSpec');
  if (all.some((p) => /Test\.php$/.test(p))) out.add('PHPUnit');
  return [...out];
}

/** CI systems from their config files. */
export function detectCi(files: XFile[]): string[] {
  const out = new Set<string>();
  const all = files.map((f) => f.path);
  if (all.some((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p))) out.add('GitHub Actions');
  if (all.includes('.gitlab-ci.yml')) out.add('GitLab CI');
  if (all.some((p) => /^\.circleci\//.test(p))) out.add('CircleCI');
  if (all.includes('azure-pipelines.yml')) out.add('Azure Pipelines');
  if (all.includes('Jenkinsfile')) out.add('Jenkins');
  if (all.includes('.travis.yml')) out.add('Travis CI');
  if (all.includes('bitbucket-pipelines.yml')) out.add('Bitbucket Pipelines');
  return [...out];
}

/** The licence named by a LICENSE file (or the package manifest), '' when none is found. */
export function detectLicence(files: XFile[]): string {
  const lic = find(files, /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i);
  if (lic) {
    const t = lic.text.slice(0, 1200);
    if (/MIT License|Permission is hereby granted, free of charge/i.test(t)) return 'MIT';
    if (/Apache License[\s,]*Version 2\.0/i.test(t)) return 'Apache-2.0';
    if (/GNU GENERAL PUBLIC LICENSE[\s\S]{0,80}Version 3/i.test(t)) return 'GPL-3.0';
    if (/GNU GENERAL PUBLIC LICENSE[\s\S]{0,80}Version 2/i.test(t)) return 'GPL-2.0';
    if (/GNU LESSER GENERAL PUBLIC/i.test(t)) return 'LGPL';
    if (/Mozilla Public License[\s,]*Version 2\.0/i.test(t)) return 'MPL-2.0';
    if (/BSD 3-Clause|Redistribution and use in source and binary forms[\s\S]*neither the name/i.test(t)) return 'BSD-3-Clause';
    if (/BSD 2-Clause|Redistribution and use in source and binary forms/i.test(t)) return 'BSD-2-Clause';
    if (/ISC License/i.test(t)) return 'ISC';
    if (/This is free and unencumbered software released into the public domain/i.test(t)) return 'Unlicense';
    return 'Custom licence';
  }
  const pkg = find(files, /^package\.json$/);
  const m = pkg && /"license"\s*:\s*"([^"]+)"/.exec(pkg.text);
  return m ? m[1] : '';
}

/** The README's first real paragraph (no headings, badges or HTML), at most 240 characters. */
export function readmeSummary(files: XFile[]): string {
  const r = find(files, /^readme(\.(md|markdown|rst|txt))?$/i);
  if (!r) return '';
  const paras = r.text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((p) => p.trim());
  const para = paras.find((p) => p && !/^(#|!\[|\[!\[|<|```|={3,}|-{3,}|\|)/.test(p) && /[a-z]{3}/i.test(p)) || '';
  const flat = para.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
  return flat.length > 240 ? flat.slice(0, 237).replace(/\s+\S*$/, '') + '\u2026' : flat;
}

/** Health from local checks: tests, README, docs coverage, CI, licence, lockfile. */
export function healthOf(files: XFile[], tests: string[], ci: string[], licence: string, docScore: number | null): Insights['health'] {
  const has = (re: RegExp) => files.some((f) => re.test(f.path));
  const parts = [
    { label: 'Tests', ok: tests.length > 0 || has(/(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z]+$/), weight: 30 },
    { label: 'README', ok: has(/^readme(\.\w+)?$/i), weight: 20 },
    { label: 'Documented code', ok: docScore == null || docScore >= 50, weight: 15 },
    { label: 'CI', ok: ci.length > 0, weight: 15 },
    { label: 'Licence', ok: !!licence, weight: 10 },
    { label: 'Locked dependencies', ok: has(/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|go\.sum|Gemfile\.lock|composer\.lock)$/) || !has(/(^|\/)(package\.json|pyproject\.toml|Cargo\.toml|go\.mod|Gemfile|composer\.json)$/), weight: 10 },
  ];
  return { score: parts.reduce((n, p) => n + (p.ok ? p.weight : 0), 0), parts };
}

/** Everything above for one project. Doc health and the test gap are skipped on very large projects (cost). */
export function projectInsights(files: XFile[]): Insights {
  const types: Record<string, number> = {};
  const folders: Record<string, number> = {};
  const langs = new Set<string>();
  for (const f of files) {
    const ext = /\.([A-Za-z0-9]+)$/.exec(f.path);
    const k = ext ? '.' + ext[1].toLowerCase() : f.path.slice(f.path.lastIndexOf('/') + 1);
    types[k] = (types[k] || 0) + 1;
    const top = f.path.includes('/') ? f.path.slice(0, f.path.indexOf('/')) : '(root)';
    folders[top] = (folders[top] || 0) + f.tokens;
    if (f.lang && f.lang !== 'text') langs.add(f.lang);
  }
  const tests = detectTests(files);
  const ci = detectCi(files);
  const licence = detectLicence(files);
  const small = files.length <= 600;
  let docScore: number | null = null;
  let testGap: Insights['testGap'] = null;
  if (small) {
    try {
      const d = docHealth(files);
      docScore = d.total ? d.score : null;
    } catch {
      docScore = null;
    }
    try {
      const a = analyzeProject(files, null);
      const units = a.modules.reduce((n, m) => n + m.units, 0);
      testGap = units ? { units, tested: a.modules.reduce((n, m) => n + m.tested, 0) } : null;
    } catch {
      testGap = null;
    }
  }
  return {
    langCount: langs.size,
    fileTypes: Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 8),
    largest: files.slice().sort((a, b) => b.tokens - a.tokens).slice(0, 5).map((f) => [f.path, f.tokens] as [string, number]),
    folders: Object.entries(folders).sort((a, b) => b[1] - a[1]).slice(0, 12),
    tests,
    ci,
    licence,
    readme: readmeSummary(files),
    monorepo: detectMonorepo(files),
    health: healthOf(files, tests, ci, licence, docScore),
    docScore,
    testGap,
    extraStack: detectMore(files),
  };
}

/** Branch and last commit from a folder's .git (HEAD, the branch ref and the reflog); null when there is no repository. */
export async function gitInfo(dir: FileSystemDirectoryHandle): Promise<{ branch: string; commit: string; message: string; at: number } | null> {
  try {
    const git = await dir.getDirectoryHandle('.git');
    const read = async (path: string): Promise<string> => {
      const parts = path.split('/');
      let d: FileSystemDirectoryHandle = git;
      for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
      return (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).text();
    };
    const head = (await read('HEAD')).trim();
    const branch = head.startsWith('ref: refs/heads/') ? head.slice(16) : '(detached)';
    let commit = head.startsWith('ref:') ? '' : head.slice(0, 40);
    if (!commit) commit = (await read('refs/heads/' + branch).catch(() => '')).trim();
    let message = '';
    let at = 0;
    const log = await read('logs/HEAD').catch(() => '');
    const last = log.trim().split('\n').pop() || '';
    const m = /^\w+ (\w+) .*? (\d{9,11}) [+-]\d{4}\t(.*)$/.exec(last);
    if (m) {
      commit = commit || m[1];
      at = +m[2] * 1000;
      message = m[3].replace(/^(commit( \(\w+\))?|merge [^:]*|pull[^:]*): /, '');
    }
    return { branch, commit: commit.slice(0, 7), message: message.slice(0, 120), at };
  } catch {
    return null;
  }
}

/** The GitHub repository a project points at: package.json "repository" or a github.com URL in the README. */
export function githubOf(files: XFile[]): string {
  const pkg = find(files, /^package\.json$/);
  const src = (pkg ? pkg.text : '') + '\n' + (find(files, /^readme(\.\w+)?$/i)?.text || '').slice(0, 4000);
  const m = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?=[/"'\s)#?]|$)/.exec(src);
  return m ? `${m[1]}/${m[2]}` : '';
}

/** Slice-and-dice treemap of weighted items into percentage rectangles (rows alternate direction per level). */
export function treemap(items: [string, number][], x = 0, y = 0, w = 100, h = 100, vertical = w < h): { key: string; x: number; y: number; w: number; h: number; share: number }[] {
  const total = items.reduce((n, [, v]) => n + v, 0);
  if (!items.length || !total) return [];
  if (items.length === 1) return [{ key: items[0][0], x, y, w, h, share: 1 }];
  // Split into two groups of about equal weight, lay each out in its half, alternating the cut direction.
  let acc = 0;
  let cut = 0;
  for (; cut < items.length - 1; cut++) {
    if (acc + items[cut][1] > total / 2 && cut > 0) break;
    acc += items[cut][1];
  }
  const a = items.slice(0, Math.max(1, cut));
  const b = items.slice(Math.max(1, cut));
  const ra = a.reduce((n, [, v]) => n + v, 0) / total;
  const out = vertical
    ? [...treemap(a, x, y, w, h * ra, !vertical), ...treemap(b, x, y + h * ra, w, h * (1 - ra), !vertical)]
    : [...treemap(a, x, y, w * ra, h, !vertical), ...treemap(b, x + w * ra, y, w * (1 - ra), h, !vertical)];
  return out.map((r) => ({ ...r, share: (items.find(([k]) => k === r.key) || ['', 0])[1] / total }));
}

/** The most useful next step for a project, with the Extras tool that does it. */
export function suggest(i: Insights | undefined): { text: string; tool: string; label: string } | null {
  if (!i) return null;
  if (!i.health.parts.find((p) => p.label === 'Tests')?.ok) return { text: 'No tests found. Generate a first suite.', tool: 'testpilot', label: 'Open TestPilot' };
  if (!i.readme) return { text: 'No README. Draft one from the code.', tool: 'docforge', label: 'Open DocForge' };
  if (i.testGap && i.testGap.units && i.testGap.tested / i.testGap.units < 0.5) return { text: `Only ${i.testGap.tested} of ${i.testGap.units} units look tested.`, tool: 'testpilot', label: 'Fill the gaps' };
  if (i.docScore != null && i.docScore < 50) return { text: `Doc health is ${i.docScore}%. Document the public API.`, tool: 'docforge', label: 'Open DocForge' };
  if (!i.ci.length) return { text: 'No CI config. Describe a pipeline in Blueprint.', tool: 'blueprint', label: 'Open Blueprint' };
  return { text: 'Healthy. Map the code to find hotspots.', tool: 'codeviz', label: 'Open CodeViz' };
}
