/**
 * extras/workspace/selftest.ts
 *
 * `OpenDevv.extras.workspacesSelfTest()` (also run by selfTest()): stack detection on manifests of eight ecosystems,
 * monorepos, tests / CI / licence / README checks, health, the record merge on reopen, OpenDevv-shaped records,
 * duplicates, export / import, forget and undo, sort orders, stats math, a damaged record, and the 100-card render
 * budget. The project list in localStorage is put back exactly as it was.
 */
import { toFile, type XFile, type XProject } from '../files';
import { detectFrameworks, duplicateGroups, exportProjects, importProjects, loadProjects, mergeDuplicates, normalizeRecord, recordProject, saveProjects, updateProject, weekKey, type ProjectRecord } from './registry';
import { detectCi, detectLicence, detectMonorepo, detectMore, detectTests, healthOf, readmeSummary, treemap } from './insights';
import { WorkspacesController } from './workspacesController';
import { workspacesView } from './workspacesView';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const KEY = 'opendevv.extras.projects';
const fakeReact = { createRef: () => ({ current: null }) };
const proj = (name: string, files: [string, string][], kind: XProject['kind'] = 'files'): XProject => ({ name, kind, files: files.map(([p, t]) => toFile(p, t)), skipped: 0 });

export async function workspacesSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'Workspaces: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };
  const saved = localStorage.getItem(KEY);
  try {
    await safe('stack detection', () => {
      const cases: [string, [string, string][], string][] = [
        ['Node', [['package.json', '{"dependencies":{"react":"18","express":"4"}}']], 'React'],
        ['Maven', [['pom.xml', '<project><artifactId>spring-boot-starter</artifactId></project>']], 'Spring Boot'],
        ['Gradle', [['build.gradle.kts', 'plugins { kotlin("jvm") }']], 'Gradle'],
        ['Cargo', [['Cargo.toml', '[package]\nname = "x"']], 'Cargo'],
        ['Poetry', [['pyproject.toml', '[tool.poetry]\nname = "x"\n[tool.poetry.dependencies]\nfastapi = "*"']], 'Poetry'],
        ['Go', [['go.mod', 'module example.com/x\n\ngo 1.23']], 'Go modules'],
        ['.NET', [['App/App.csproj', '<Project Sdk="Microsoft.NET.Sdk"></Project>']], '.NET'],
        ['Rails', [['Gemfile', "gem 'rails', '~> 7.1'"]], 'Rails'],
        ['Laravel', [['composer.json', '{"require":{"laravel/framework":"^11.0"}}']], 'Laravel'],
      ];
      for (const [label, files, want] of cases) {
        const fs = files.map(([p, t]) => toFile(p, t));
        const got = [...detectFrameworks(fs), ...detectMore(fs)];
        check(`${label} manifest detected as ${want}`, got.includes(want), got.join(','));
      }
      const mono = detectMonorepo([toFile('pnpm-workspace.yaml', 'packages:\n  - packages/*'), toFile('package.json', '{}'), toFile('packages/a/package.json', '{}'), toFile('packages/b/package.json', '{}')]);
      check('pnpm monorepo with its packages', !!mono && mono.tool === 'pnpm workspaces' && mono.packages.join(',') === 'packages/a,packages/b', JSON.stringify(mono));
      check('turbo wins over plain workspaces', (detectMonorepo([toFile('turbo.json', '{}'), toFile('package.json', '{"workspaces":["apps/*"]}')]) || { tool: '' }).tool === 'Turborepo', 'tool wrong');
      check('no monorepo for a single package', detectMonorepo([toFile('package.json', '{}')]) === null, 'false positive');
    });

    await safe('checks', () => {
      const files: XFile[] = [
        toFile('package.json', '{"devDependencies":{"vitest":"2","@playwright/test":"1"},"license":"MIT"}'),
        toFile('.github/workflows/ci.yml', 'on: push'),
        toFile('LICENSE', 'Apache License\nVersion 2.0, January 2004'),
        toFile('README.md', '# Title\n\n[![badge](x)](y)\n\nA small **shop** that sells [hats](https://x.y) online.\n\n## More'),
        toFile('tests/a_test.py', 'def test_a(): pass'),
      ];
      check('test frameworks from manifests and file names', detectTests(files).join(',') === 'Vitest,Playwright,pytest', detectTests(files).join(','));
      check('CI from workflow files', detectCi(files).join(',') === 'GitHub Actions', detectCi(files).join(','));
      check('licence from the LICENSE text', detectLicence(files) === 'Apache-2.0', detectLicence(files));
      check('licence falls back to package.json', detectLicence([files[0]]) === 'MIT', detectLicence([files[0]]));
      check('README summary skips headings and badges', readmeSummary(files) === 'A small shop that sells hats online.', readmeSummary(files));
      const h = healthOf(files, ['Vitest'], ['GitHub Actions'], 'MIT', 80);
      check('health adds up the passing checks', h.score === 90 && !h.parts.find((p) => p.label === 'Locked dependencies')!.ok, JSON.stringify(h));
      const tm = treemap([['a', 50], ['b', 30], ['c', 20]]);
      const area = tm.reduce((n, r) => n + r.w * r.h, 0);
      check('treemap covers the box and keeps shares', tm.length === 3 && Math.abs(area - 10000) < 1 && Math.abs(tm.find((r) => r.key === 'a')!.w * tm.find((r) => r.key === 'a')!.h - 5000) < 1, JSON.stringify(tm));
      check('ISO week keys', weekKey(Date.UTC(2026, 11, 14)) === '2026-W51' && weekKey(Date.UTC(2026, 0, 1)) === '2026-W01', weekKey(Date.UTC(2026, 11, 14)) + ' ' + weekKey(Date.UTC(2026, 0, 1)));
    });

    await safe('records', () => {
      saveProjects([]);
      const p = proj('demo-x', [['package.json', '{"dependencies":{"react":"18"},"repository":"https://github.com/acme/demo-x"}'], ['src/a.ts', 'export const a = 1;\n']]);
      recordProject(p);
      updateProject('demo-x', 'files', { display: 'Demo', tags: ['client'], notes: 'n' });
      recordProject(p);
      const r = loadProjects()[0];
      check('reopening keeps display name, tags and notes', r.display === 'Demo' && (r.tags || [])[0] === 'client' && r.notes === 'n' && r.opens === 2, JSON.stringify({ d: r.display, t: r.tags, o: r.opens }));
      check('GitHub repository detected from package.json', r.github === 'acme/demo-x', String(r.github));
      check('records keep metadata only (no file text)', !JSON.stringify(r).includes('export const a'), 'file text stored');
      check('weekly opens and events are counted', (r.weeks || {})[weekKey(Date.now())] === 2 && (r.events || []).length === 2, JSON.stringify(r.weeks));
      const legacy = normalizeRecord({ title: 'old-repo', path: '/x/old-repo', fileCount: 12, tokenCount: 3400, lastAccessed: 1700000000000, framework: 'React' });
      check('OpenDevv-shaped records are mapped', !!legacy && legacy.name === 'old-repo' && legacy.files === 12 && legacy.tokens === 3400 && legacy.frameworks[0] === 'React' && legacy.lastOpened === 1700000000000, JSON.stringify(legacy));
      check('records without a name are dropped', normalizeRecord({ files: 3 }) === null, 'kept');
      recordProject({ ...p, kind: 'folder' });
      check('the same folder opened twice is a duplicate', duplicateGroups(loadProjects()).length === 1, String(duplicateGroups(loadProjects()).length));
      const merged = mergeDuplicates(loadProjects());
      check('merging keeps one record with summed opens', merged.length === 1 && merged[0].opens === 3, JSON.stringify(merged.map((m) => [m.kind, m.opens])));
      const json = exportProjects(loadProjects());
      saveProjects([]);
      const imp = importProjects(json);
      check('export then import restores the list', imp.added === 1 && loadProjects()[0].name === 'demo-x', String(imp.added));
      let threw = '';
      try { importProjects('{"x":1}'); } catch (e) { threw = (e as Error).message; }
      check('importing a wrong file explains why', /No project list/.test(threw), threw);
    });

    await safe('page', () => {
      const now = Date.now();
      const recs: ProjectRecord[] = Array.from({ length: 100 }, (_, i) => ({ name: 'p' + i, kind: 'files', files: i + 1, tokens: (i + 1) * 1000, lines: (i + 1) * 10, languages: [['typescript', 1]], frameworks: i % 2 ? ['React'] : ['Go modules'], opens: (i % 7) + 1, firstOpened: now - i * 1000, lastOpened: now - i * 60000 }));
      saveProjects(recs);
      const c = new WorkspacesController(() => undefined, fakeReact);
      const t0 = performance.now();
      const v = workspacesView(c, true);
      const ms = performance.now() - t0;
      check('100 cards build in under 50 ms', ms < 50, `${ms.toFixed(1)} ms`);
      check('stats add up the records', v.kpis[0].value === '100' && v.kpis[1].value === (5050).toLocaleString('en-US') && v.kpis[3].value === String(recs.reduce((n, r) => n + r.opens, 0)), JSON.stringify(v.kpis));
      const names = (sort: 'recent' | 'opens' | 'size' | 'name') => { c.setPrefs({ sort }); return workspacesView(c, true).groups[0].cards.slice(0, 3).map((x) => x.name).join(','); };
      check('sort by recent', names('recent') === 'p0,p1,p2', names('recent'));
      check('sort by size', names('size') === 'p99,p98,p97', names('size'));
      check('sort by name', names('name') === 'p0,p1,p10', names('name'));
      c.togglePin('files:p50');
      check('pinned first in every sort', workspacesView(c, true).groups[0].cards[0].name === 'p50', String(workspacesView(c, true).groups[0].cards[0].name));
      c.togglePin('files:p50');
      c.stackFilter = 'Go modules';
      check('stack filter', workspacesView(c, true).groups[0].cards.length === 50, String(workspacesView(c, true).groups[0].cards.length));
      c.stackFilter = '';
      c.forget(['files:p3', 'files:p4']);
      check('forget removes', loadProjects().length === 98, String(loadProjects().length));
      c.undoForget();
      check('undo brings them back', loadProjects().length === 100, String(loadProjects().length));
      saveProjects([{ ...recs[0], insights: { health: null } as unknown as ProjectRecord['insights'] }]);
      const c2 = new WorkspacesController(() => undefined, fakeReact);
      const card = workspacesView(c2, true).groups[0].cards[0];
      check('a damaged record shows as a small card instead of breaking the page', card.broken === true, JSON.stringify(card).slice(0, 80));
      c.setPrefs({ sort: 'recent' });
    });
  } finally {
    if (saved === null) localStorage.setItem(KEY, '[]');
    else localStorage.setItem(KEY, saved);
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
