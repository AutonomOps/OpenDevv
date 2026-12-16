/**
 * extras/testpilot/detect.ts
 *
 * Reads a project the way a new teammate would before writing tests:
 *   detectStack()  the main language, the test runner and browser runner already in use, the testing libraries,
 *                  what kind of app it is, and where the existing tests live (the naming convention);
 *   testPathFor()  the path a new test file should get, following that convention (or the location the user picked),
 *                  without colliding with a file that already exists.
 * Ported from OpenDevv's testFrameworkDetector.ts and testFileNaming.ts and extended beyond JavaScript to Python,
 * Java and Kotlin, Go, C#, Ruby and Rust. Nothing here calls a model.
 */
import type { XFile } from '../files';
import { isTestPath, langOfPath, type Lang } from '../codeviz/parse';
import { frameworkById, testTypeById } from './catalog';
import type { Convention, FrameworkId, Location, Stack, TestTypeId } from './types';

const LANGUAGE: Record<Lang, string> = { js: 'TypeScript / JavaScript', py: 'Python', java: 'Java / Kotlin', go: 'Go', rust: 'Rust', cs: 'C#', other: 'Ruby' };
/** What a new project in each language would most likely pick in 2026 when it has no tests yet. */
const DEFAULT_RUNNER: Record<Lang, FrameworkId> = { js: 'vitest', py: 'pytest', java: 'junit', go: 'go', rust: 'cargo', cs: 'xunit', other: 'rspec' };

/** Testing libraries worth telling the model about, by package name (npm, PyPI, Maven artifact). */
const LIBS: [RegExp, string][] = [
  [/^@testing-library\/react$/, 'Testing Library (React)'], [/^@testing-library\/vue$/, 'Testing Library (Vue)'], [/^@testing-library\/svelte$/, 'Testing Library (Svelte)'],
  [/^@testing-library\/user-event$/, 'user-event'], [/^@testing-library\/jest-dom$/, 'jest-dom matchers'], [/^supertest$/, 'supertest'], [/^msw$/, 'msw'], [/^nock$/, 'nock'],
  [/^happy-dom$/, 'happy-dom'], [/^jsdom$/, 'jsdom'], [/^fast-check$/, 'fast-check'], [/axe/, 'axe'], [/^testcontainers$|^@testcontainers\//, 'Testcontainers'],
  [/^@vitest\/coverage-(v8|istanbul)$/, 'Vitest coverage'], [/^@vitest\/browser$/, 'Vitest browser mode'],
  [/^hypothesis$/, 'Hypothesis'], [/^pytest-asyncio$/, 'pytest-asyncio'], [/^httpx$/, 'httpx'], [/^respx$/, 'respx'], [/^pytest-mock$/, 'pytest-mock'], [/^freezegun$/, 'freezegun'], [/^factory[-_]boy$/, 'factory_boy'], [/^pytest-benchmark$/, 'pytest-benchmark'],
  [/^mockito/, 'Mockito'], [/^assertj/, 'AssertJ'], [/^rest-assured$/, 'REST Assured'], [/^spring-boot-starter-test$/, 'Spring Boot Test'], [/^jqwik$/, 'jqwik'], [/^mockk$/, 'MockK'],
];

interface Npm { deps: Record<string, string>; scripts: Record<string, string>; jestKey: boolean }

/** Merged dependencies of every package.json (shallowest first) and the root scripts. */
function readNpm(files: XFile[]): Npm {
  const out: Npm = { deps: {}, scripts: {}, jestKey: false };
  const pkgs = files.filter((f) => /(^|\/)package\.json$/.test(f.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);
  for (const f of pkgs.slice(0, 8)) {
    try {
      const j = JSON.parse(f.text);
      Object.assign(out.deps, j.dependencies || {}, j.devDependencies || {}, j.peerDependencies || {});
      if (!Object.keys(out.scripts).length && j.scripts) out.scripts = j.scripts;
      if (j.jest) out.jestKey = true;
    } catch {
      /* a package.json that does not parse is ignored */
    }
  }
  return out;
}

/** Package names mentioned in Python / JVM / Go / .NET / Ruby manifests (good enough to spot libraries). */
function manifestText(files: XFile[]): string {
  const re = /(^|\/)(requirements[^/]*\.txt|pyproject\.toml|setup\.cfg|Pipfile|pom\.xml|build\.gradle(\.kts)?|go\.mod|[^/]+\.csproj|Gemfile|Cargo\.toml)$/;
  return files.filter((f) => re.test(f.path)).map((f) => f.text.slice(0, 40_000)).join('\n');
}

/** How the existing tests are laid out. */
function conventionOf(tests: string[], lang: Lang): { convention: Convention; root: string } {
  if (lang === 'go') return { convention: 'go', root: '' };
  if (lang === 'java') return { convention: 'maven', root: 'src/test/java' };
  if (lang === 'other') return { convention: 'spec', root: 'spec' };
  if (lang === 'py') {
    const rooted = tests.filter((t) => /^(tests?)\//.test(t));
    return { convention: rooted.some((t) => t.split('/').length > 2) ? 'tests-mirror' : 'pytest', root: rooted.length ? rooted[0].split('/')[0] : 'tests' };
  }
  const js = tests.filter((t) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(t));
  if (!js.length) return { convention: 'colocated', root: 'tests' };
  if (js.some((t) => /.\/__tests__\//.test(t))) return { convention: '__tests__', root: 'tests' };
  const rooted = js.filter((t) => /^(tests?|spec|__tests__)\//.test(t));
  if (rooted.length * 2 >= js.length) {
    const root = rooted[0].split('/')[0];
    return { convention: rooted.some((t) => t.split('/').length > 2) ? 'tests-mirror' : 'tests-flat', root };
  }
  return { convention: 'colocated', root: 'tests' };
}

export function detectStack(files: XFile[]): Stack {
  const paths = files.map((f) => f.path);
  const has = (re: RegExp) => paths.some((p) => re.test(p));
  const tests = files.filter((f) => isTestPath(f.path));
  const testText = tests.map((f) => f.text.slice(0, 3000)).join('\n');

  // Main language: the most lines of non-test code. Ruby is not a CodeViz language, so count .rb files separately.
  const lines: Partial<Record<Lang, number>> = {};
  for (const f of files) {
    if (isTestPath(f.path)) continue;
    const l: Lang | null = /\.rb$/.test(f.path) ? 'other' : langOfPath(f.path) === 'other' ? null : langOfPath(f.path);
    if (l) lines[l] = (lines[l] || 0) + f.text.split('\n').length;
  }
  const ranked = (Object.entries(lines) as [Lang, number][]).sort((a, b) => b[1] - a[1]);
  const lang: Lang = ranked.length ? ranked[0][0] : 'js';

  const npm = readNpm(files);
  const dep = (n: string) => Object.prototype.hasOwnProperty.call(npm.deps, n);
  const manifest = manifestText(files);
  const evidence: string[] = [];
  let framework: FrameworkId | null = null;
  let browser: FrameworkId | null = null;
  const use = (id: FrameworkId, why: string) => {
    if (framework) return;
    framework = id;
    evidence.push(why);
  };
  const firstTest = (re: RegExp) => (tests.find((t) => re.test(t.text)) || { path: '' }).path;

  if (lang === 'js') {
    if (dep('vitest')) use('vitest', 'vitest in package.json');
    else if (has(/(^|\/)vitest\.(config|workspace)\.[cm]?[jt]s$/)) use('vitest', 'vitest.config found');
    else if (firstTest(/from\s+['"]vitest['"]/)) use('vitest', `${firstTest(/from\s+['"]vitest['"]/)} imports vitest`);
    if (dep('jest') || dep('ts-jest') || npm.jestKey || has(/(^|\/)jest\.config\.[cm]?[jt]s$/)) use('jest', 'Jest in package.json');
    if (dep('mocha')) use('mocha', 'mocha in package.json');
    if (firstTest(/from\s+['"]node:test['"]/)) use('node', `${firstTest(/from\s+['"]node:test['"]/)} uses node:test`);
    if (dep('@playwright/test') || has(/(^|\/)playwright\.config\.[cm]?[jt]s$/)) { browser = 'playwright'; evidence.push('Playwright installed'); }
    else if (dep('cypress') || has(/(^|\/)cypress\.config\.[cm]?[jt]s$/)) { browser = 'cypress'; evidence.push('Cypress installed'); }
  } else if (lang === 'py') {
    if (/\bpytest\b/i.test(manifest) || has(/(^|\/)(conftest\.py|pytest\.ini)$/)) use('pytest', 'pytest in the project');
  } else if (lang === 'java') {
    if (/junit-jupiter|junit5|org\.junit\.jupiter/i.test(manifest + testText)) use('junit', 'JUnit 5 in the build file');
  } else if (lang === 'go') {
    if (has(/(^|\/)go\.mod$/)) use('go', 'go.mod');
  } else if (lang === 'cs') {
    if (/xunit|nunit|mstest/i.test(manifest)) use('xunit', 'test framework in the .csproj');
  } else if (lang === 'rust') {
    if (has(/(^|\/)Cargo\.toml$/)) use('cargo', 'Cargo.toml');
  } else if (/rspec/i.test(manifest)) use('rspec', 'RSpec in the Gemfile');
  const detected = !!framework;
  if (!framework) framework = DEFAULT_RUNNER[lang];

  const names = [...Object.keys(npm.deps), ...(manifest.match(/[A-Za-z][\w.-]+/g) || [])];
  const libs = [...new Set(LIBS.filter(([re]) => names.some((n) => re.test(n))).map(([, label]) => label))];

  const front = [['next', 'Next.js'], ['react', 'React'], ['nuxt', 'Nuxt'], ['vue', 'Vue'], ['@sveltejs/kit', 'SvelteKit'], ['svelte', 'Svelte'], ['@angular/core', 'Angular'], ['solid-js', 'Solid'], ['astro', 'Astro']].find(([n]) => dep(n));
  const back = [['@nestjs/core', 'NestJS'], ['express', 'Express'], ['fastify', 'Fastify'], ['hono', 'Hono'], ['koa', 'Koa'], ['@trpc/server', 'tRPC']].find(([n]) => dep(n));
  const other = /spring-boot/i.test(manifest) ? 'Spring Boot' : /\bfastapi\b/i.test(manifest) ? 'FastAPI' : /\bdjango\b/i.test(manifest) ? 'Django' : /\bflask\b/i.test(manifest) ? 'Flask'
    : /gin-gonic|labstack\/echo|gofiber|go-chi/i.test(manifest) ? 'Go web service' : /Microsoft\.AspNetCore/i.test(manifest) ? 'ASP.NET Core' : /\brails\b/i.test(manifest) ? 'Rails' : /\b(axum|actix-web|rocket)\b/i.test(manifest) ? 'Rust web service' : '';
  const projectType = [front && front[1], back && back[1], other].filter(Boolean).join(' + ') || LANGUAGE[lang];

  const conv = conventionOf(tests.map((t) => t.path), lang);
  const specs = tests.filter((t) => /\.spec\.[cm]?[jt]sx?$/.test(t.path)).length;
  const plain = tests.filter((t) => /\.test\.[cm]?[jt]sx?$/.test(t.path)).length;
  return {
    lang, language: LANGUAGE[lang], framework, browser, detected, evidence, libs, projectType,
    convention: conv.convention, testRoot: conv.root, testWord: specs > plain ? 'spec' : 'test', script: npm.scripts.test || '',
  };
}

/** A readable name for a convention or location. */
export function locationLabel(l: Location | Convention, root = 'tests'): string {
  return ({
    convention: 'Project convention', colocated: 'Next to the source', __tests__: '__tests__ folders', 'tests-flat': `${root}/ folder`, 'tests-mirror': `${root}/ mirroring src`,
    custom: 'Custom folder', maven: 'src/test (Maven layout)', go: 'Next to the source (_test.go)', pytest: `${root}/ (pytest)`, spec: 'spec/ (RSpec)',
  } as Record<string, string>)[l] || l;
}

const SUFFIX: Partial<Record<TestTypeId, string>> = { integration: 'integration', functional: 'functional', regression: 'regression', security: 'security', api: 'api' };
const pascal = (s: string) => s.replace(/(^|[-_.\s])(\w)/g, (_, __, c: string) => c.toUpperCase());
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
const stripSrc = (dir: string) => dir.replace(/^(src|lib|app|source)(\/|$)/, '');

export interface PathOptions {
  stack: Stack;
  framework: FrameworkId;
  type: TestTypeId;
  location: Location;
  customDir: string;
  /** Module label, used to name per-module files (journeys, load scenarios). */
  module: string;
  /** True when a path already exists in the project or was given to another file in this run. */
  used: (path: string) => boolean;
}

/** Adds a number before the test suffix until the path is free: cart.test.ts → cart.2.test.ts. */
function unique(path: string, used: (p: string) => boolean): string {
  if (!used(path)) return path;
  for (let n = 2; n < 100; n++) {
    const p = /\.(test|spec|bench|cy|k6)\.[a-z]+$/i.test(path) ? path.replace(/\.(test|spec|bench|cy|k6)\.([a-z]+)$/i, `.${n}.$1.$2`) : path.replace(/(\.[A-Za-z0-9]+)$/, `${n}$1`);
    if (!used(p)) return p;
  }
  return path;
}

/** The test file path for `source` (a source path, or '' for a per-module file). */
export function testPathFor(source: string, o: PathOptions): string {
  const type = testTypeById(o.type);
  const fw = frameworkById(o.framework);
  const slash = source.lastIndexOf('/');
  const dir = slash >= 0 ? source.slice(0, slash) : '';
  const file = source.slice(slash + 1);
  const dot = file.lastIndexOf('.');
  const base = (dot > 0 ? file.slice(0, dot) : file).replace(/\.(test|spec)$/, '') || 'module';
  const ext = dot > 0 ? file.slice(dot + 1).toLowerCase() : 'ts';
  const lang = source ? (/\.rb$/.test(source) ? 'other' : langOfPath(source)) : o.stack.lang;
  const suf = SUFFIX[o.type] || '';
  const mod = slug(o.module || base);
  const ts = /^(ts|tsx|mts|cts|vue|svelte|astro)$/.test(ext) || (!source && o.stack.lang === 'js');

  // Per-module files: browser journeys and load scenarios.
  if (fw.family === 'browser') return unique(fw.id === 'cypress' ? `cypress/e2e/${mod}.cy.${ts ? 'ts' : 'js'}` : `e2e/${mod}.spec.${ts ? 'ts' : 'js'}`, o.used);
  if (fw.family === 'load') return unique(`load/${mod}.k6.js`, o.used);

  const loc: Location = o.location !== 'convention' ? o.location
    : o.stack.convention === '__tests__' || o.stack.convention === 'tests-flat' || o.stack.convention === 'tests-mirror' || o.stack.convention === 'colocated' ? o.stack.convention : 'tests-flat';
  const root = o.location === 'custom' ? o.customDir.replace(/\/+$/, '') || 'tests' : o.stack.testRoot || 'tests';
  const place = (name: string, defaultDir: string) => {
    if (o.location === 'custom') return `${root}/${name}`;
    if (loc === 'colocated') return (dir ? dir + '/' : '') + name;
    if (loc === '__tests__') return (dir ? dir + '/' : '') + '__tests__/' + name;
    if (loc === 'tests-mirror') return [root, stripSrc(dir), name].filter(Boolean).join('/');
    if (loc === 'tests-flat') return `${root}/${name}`;
    return [defaultDir, name].filter(Boolean).join('/');
  };

  if (lang === 'js') {
    const tExt = /^(tsx|jsx)$/.test(ext) ? ext : ts ? 'ts' : /^(mjs|cjs)$/.test(ext) ? ext : 'js';
    const word = o.stack.testWord;
    const name = type.family === 'bench' ? (fw.id === 'vitest' ? `${base}.bench.${tExt}` : `${base}.perf.${word}.${tExt}`) : `${base}${suf ? '.' + suf : ''}.${word}.${tExt}`;
    return unique(place(name, o.stack.testRoot), o.used);
  }
  if (lang === 'py') {
    const name = type.family === 'bench' ? `test_${base}_benchmark.py` : `test_${base}${suf ? '_' + suf : ''}.py`;
    if (o.location === 'convention' && o.stack.convention === 'pytest') return unique(`${o.stack.testRoot || 'tests'}/${name}`, o.used);
    return unique(place(name, 'tests'), o.used);
  }
  if (lang === 'java') {
    const kotlin = ext === 'kt' || ext === 'kts';
    const cls = `${pascal(base)}${type.family === 'bench' ? 'Perf' : suf ? pascal(suf) : ''}Test.${kotlin ? 'kt' : 'java'}`;
    if (o.location === 'custom') return unique(`${root}/${cls}`, o.used);
    if (/(^|\/)src\/main\//.test(dir + '/')) return unique((dir + '/').replace(/(^|\/)src\/main\//, '$1src/test/') + cls, o.used);
    return unique(`src/test/${kotlin ? 'kotlin' : 'java'}/${cls}`, o.used);
  }
  if (lang === 'go') return unique((dir ? dir + '/' : '') + `${base}${type.family === 'bench' ? '_bench' : suf ? '_' + suf : ''}_test.go`, o.used);
  if (lang === 'rust') return unique(type.family === 'bench' ? `benches/${base}.rs` : `tests/${base}${suf ? '_' + suf : ''}.rs`, o.used);
  if (lang === 'cs') return unique(`${o.location === 'custom' ? root : 'tests'}/${pascal(base)}${suf ? pascal(suf) : ''}Tests.cs`, o.used);
  return unique(`${o.location === 'custom' ? root : 'spec'}/${stripSrc(dir) ? stripSrc(dir) + '/' : ''}${base}${suf ? '_' + suf : ''}_spec.rb`, o.used);
}

/** The framework that fits a test type: a browser runner for journeys, k6 for load, otherwise the project's runner. */
export function frameworkFor(type: TestTypeId, stack: Stack): FrameworkId {
  const t = testTypeById(type);
  if (t.family === 'browser') return stack.browser || 'playwright';
  if (t.family === 'load') return 'k6';
  return stack.framework;
}
