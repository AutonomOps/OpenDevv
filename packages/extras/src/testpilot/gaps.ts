/**
 * extras/testpilot/gaps.ts
 *
 * The local gap analysis behind TestPilot's module ribbon and target list. For every source file it finds:
 *   - the testable units: exported functions, React components and hooks, classes, HTTP routes, exported API objects;
 *   - the existing tests related to it: tests that import it, or are named after it (cart.test.ts ↔ useCart.ts);
 *   - per unit, whether a test exercises it: from an imported coverage report when there is one, otherwise by finding
 *     the unit's name (or route path) in the related tests;
 *   - a priority per unit from complexity, side effects, business-critical words and fan-in, with the reasons in
 *     words, and a rough hand-writing effort.
 * Folders become modules (every ancestor folder, pass-through folders skipped). Ported from OpenDevv's
 * CoverageIntelligenceEngine, coverageCalculator and TestGapAnalysis, made project-wide and multi-language.
 * No model call; a 1,500-file project analyses in a fraction of a second.
 */
import type { XFile } from '../files';
import { effectsOf, isTestPath, parseFile, type Effect, type FileFacts } from '../codeviz/parse';
import type { Analysis, CoverageReport, GapFile, Module, TestTypeId, Unit, UnitKind } from './types';

const CRITICAL = /auth|login|logout|password|token|jwt|session|oauth|permission|role|admin|payment|checkout|billing|invoice|refund|charge|price|cart|order|wallet|balance|transfer|encrypt|decrypt|secret|signup|register|upload|delete|migrat/i;
const BRANCH = /\b(if|for|while|case|catch|elif|except|when)\b|&&|\|\||\?\?|\?\s*[^.:\s]/g;
const NOT_SOURCE = /(^|\/)([^/]+\.config\.[cm]?[jt]s|[^/]+\.d\.ts|setupTests\.[jt]sx?|[^/]+\.stories\.[jt]sx?|conftest\.py|__init__\.py|manage\.py|wsgi\.py|asgi\.py)$/;
const ROUTE = /\b[A-Za-z_$][\w$]*\.(get|post|put|patch|delete|all)\s*\(\s*['"`](\/[^'"`]*)['"`]|@(Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?["']([^"']*)["']|@(?:app|router|bp|blueprint)\.(get|post|put|delete|patch|route)\s*\(\s*['"]([^'"]+)['"]|\.(HandleFunc|GET|POST|PUT|DELETE)\s*\(\s*"([^"]+)"/g;
const EFFECT_WORDS: Partial<Record<Effect, [number, string]>> = { db: [10, 'Reads or writes the database'], http: [8, 'Calls the network'], llm: [8, 'Calls a language model'], fs: [6, 'Touches the file system'], storage: [4, 'Uses browser storage'] };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** "useCart.ts" and "cart.test.ts" both become "cart". */
const sourceKey = (p: string) => norm(baseOf(p).replace(/^use(?=[A-Z])/, ''));
const testKey = (p: string) => norm(baseOf(p).replace(/(\.(test|spec|e2e|integration|unit|bench|cy|api|security|regression|functional|\d+))+$/i, '').replace(/^test_|_test$|Tests?$/g, '').replace(/^use(?=[A-Z])/, ''));
const lineAt = (text: string, idx: number) => (idx <= 0 ? 1 : text.slice(0, idx).split('\n').length);

interface RawUnit { name: string; kind: UnitKind; idx: number; method?: string; path?: string; effects?: Effect[] }

/** Testable units of one source file, with the character index of their definition. */
function unitsOf(f: XFile, facts: FileFacts): RawUnit[] {
  const text = f.text;
  const out: RawUnit[] = [];
  const seen = new Set<string>();
  const add = (u: RawUnit) => {
    const key = u.kind + ':' + u.name;
    if (seen.has(key) || out.length >= 40) return;
    seen.add(key);
    out.push(u);
  };
  const find = (name: string): number => {
    const n = esc(name);
    for (const re of [`\\bfunction\\s*\\*?\\s*${n}\\b`, `\\b(?:const|let|var)\\s+${n}\\s*[:=]`, `\\bclass\\s+${n}\\b`, `\\bdef\\s+${n}\\b`, `\\bfunc\\s+(?:\\([^)]*\\)\\s*)?${n}\\b`, `\\bfn\\s+${n}\\b`, `\\b${n}\\s*\\([^)]*\\)\\s*(?::[^{=;]+)?\\{`]) {
      const m = new RegExp(re).exec(text);
      if (m) return m.index;
    }
    return text.indexOf(name);
  };
  if (facts.lang === 'js') {
    const types = new Set<string>();
    for (const m of text.matchAll(/\bexport\s+(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) types.add(m[1]);
    for (const fn of facts.functions) {
      if (!fn.exported && !facts.exports.includes(fn.name)) continue;
      const kind: UnitKind = /^use[A-Z]/.test(fn.name) ? 'hook' : facts.components.includes(fn.name) || (/^[A-Z]/.test(fn.name) && /\.(tsx|jsx)$/.test(f.path)) ? 'component' : 'function';
      add({ name: fn.name, kind, idx: find(fn.name), effects: fn.effects });
    }
    for (const name of facts.exports) {
      if (types.has(name) || name === 'module.exports' || name === 'default' || seen.has('function:' + name) || seen.has('hook:' + name) || seen.has('component:' + name)) continue;
      const idx = find(name);
      const after = text.slice(Math.max(0, idx), idx + 240);
      if (new RegExp(`\\bclass\\s+${esc(name)}\\b`).test(after)) add({ name, kind: 'class', idx });
      else if (/^use[A-Z]/.test(name)) add({ name, kind: 'hook', idx });
      else if (/=\s*\{/.test(after.split('\n')[0] || '') && /=>|function|\(/.test(text.slice(idx, idx + 1500))) add({ name, kind: 'api', idx });
    }
  } else {
    for (const fn of facts.functions) {
      const isPublic = facts.lang === 'py' ? !fn.name.startsWith('_') && new RegExp(`^(async\\s+)?def\\s+${esc(fn.name)}\\b`, 'm').test(text) : fn.exported;
      if (isPublic) add({ name: fn.name, kind: 'function', idx: find(fn.name), effects: fn.effects });
    }
    if (!out.length) for (const c of facts.classes.slice(0, 6)) add({ name: c, kind: 'class', idx: find(c) });
  }
  for (const m of text.matchAll(ROUTE)) {
    const method = (m[1] || m[3] || m[5] || m[7] || 'any').toUpperCase().replace(/MAPPING|HANDLEFUNC|REQUEST|ROUTE/, 'ANY');
    const path = m[2] || m[4] || m[6] || m[8] || '/';
    add({ name: `${method} ${path}`, kind: 'route', idx: m.index || 0, method, path });
  }
  if (!out.length && facts.loc >= 8) add({ name: baseOf(f.path), kind: 'module', idx: 0 });
  return out;
}

/** Resolves import specs to project paths: relative, @/ and ~/ aliases, and dotted module paths (Python, Java). */
export function makeResolver(paths: string[]) {
  const exact = new Map<string, string>();
  const byBase = new Map<string, string[]>();
  for (const p of paths) {
    const noExt = p.replace(/\.[^./]+$/, '');
    exact.set(p, p);
    if (!exact.has(noExt)) exact.set(noExt, p);
    if (/\/index$/.test(noExt) && !exact.has(noExt.slice(0, -6))) exact.set(noExt.slice(0, -6), p);
    const b = baseOf(p);
    byBase.set(b, [...(byBase.get(b) || []), p]);
  }
  const join = (from: string, spec: string) => {
    const parts = from.split('/').slice(0, -1);
    for (const seg of spec.split('/')) {
      if (seg === '..') parts.pop();
      else if (seg !== '.' && seg) parts.push(seg);
    }
    return parts.join('/');
  };
  return (from: string, spec: string): string | null => {
    if (spec.startsWith('.')) return exact.get(join(from, spec)) || null;
    if (/^[@~]\//.test(spec)) return exact.get('src/' + spec.slice(2)) || exact.get(spec.slice(2)) || null;
    if (/^[a-z@][\w@-]*$/i.test(spec) && !spec.includes('.')) return null; // a package name
    const dotted = spec.includes('/') ? spec : spec.replace(/\./g, '/');
    const cands = byBase.get(dotted.slice(dotted.lastIndexOf('/') + 1)) || [];
    return cands.find((c) => c.replace(/\.[^./]+$/, '').endsWith(dotted)) || null;
  };
}

/** Analyses the project. `coverage` (optional) replaces the name-based estimate with measured hits. */
export function analyzeProject(files: XFile[], coverage: CoverageReport | null): Analysis {
  const t0 = performance.now();
  const facts = new Map<string, FileFacts>();
  for (const f of files) {
    const ff = parseFile(f);
    if (ff.isCode || /\.rb$/.test(f.path)) facts.set(f.path, ff);
  }
  const tests = files.filter((f) => facts.has(f.path) && isTestPath(f.path));
  const sources = files.filter((f) => facts.has(f.path) && !isTestPath(f.path) && !NOT_SOURCE.test(f.path));
  const resolve = makeResolver(files.map((f) => f.path));

  // Who imports whom: fan-in for every source, and the sources each test imports.
  const importers = new Map<string, Set<string>>();
  const testImports = new Map<string, Set<string>>();
  for (const [path, ff] of facts) {
    // A test that mocks a module (vi.mock / jest.mock) replaces it; it does not exercise it.
    const text = isTestPath(path) ? (files.find((f) => f.path === path) || { text: '' }).text : '';
    const mocked = new Set([...text.matchAll(/\b(?:vi|jest)\.mock\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => resolve(path, m[1])).filter(Boolean));
    for (const im of ff.imports) {
      const target = resolve(path, im.spec);
      if (!target || target === path || mocked.has(target)) continue;
      if (isTestPath(path)) testImports.set(path, (testImports.get(path) || new Set()).add(target));
      else importers.set(target, (importers.get(target) || new Set()).add(path));
    }
  }
  const testsByKey = new Map<string, XFile[]>();
  for (const t of tests) testsByKey.set(testKey(t.path), [...(testsByKey.get(testKey(t.path)) || []), t]);

  const out: GapFile[] = [];
  for (const f of sources) {
    const ff = facts.get(f.path) as FileFacts;
    const related = new Map<string, XFile>();
    for (const t of tests) if ((testImports.get(t.path) || new Set()).has(f.path)) related.set(t.path, t);
    for (const t of testsByKey.get(sourceKey(f.path)) || []) related.set(t.path, t);
    const relText = [...related.values()].map((t) => t.text).join('\n');
    const cov = coverage ? coverage.files.get(f.path) || null : null;
    const fanIn = (importers.get(f.path) || new Set()).size;
    const raws = unitsOf(f, ff).sort((a, b) => a.idx - b.idx);
    const units: Unit[] = raws.map((r, i) => {
      const end = i + 1 < raws.length && raws[i + 1].idx > r.idx ? raws[i + 1].idx : Math.min(f.text.length, r.idx + 6000);
      const body = f.text.slice(Math.max(0, r.idx), end);
      const branches = (body.match(BRANCH) || []).length;
      const effects = r.effects && r.effects.length ? r.effects : effectsOf(body);
      const line = lineAt(f.text, r.idx);
      // Tested verdict.
      let tested = false;
      let evidence = '';
      if (cov) {
        const hits = cov.fns.get(r.name) ?? [...cov.fns.entries()].find(([k]) => k.endsWith('.' + r.name) || k.endsWith('::' + r.name))?.[1];
        if (hits != null) { tested = hits > 0; evidence = `${coverage?.name}: ${hits} call${hits === 1 ? '' : 's'}`; }
        else if (cov.lines.size) { const h = Math.max(cov.lines.get(line) || 0, cov.lines.get(line + 1) || 0, cov.lines.get(line + 2) || 0); tested = h > 0; evidence = `${coverage?.name}: line ${line} ${h > 0 ? 'ran' : 'never ran'}`; }
        else { tested = cov.pct > 0; evidence = `${coverage?.name}: file at ${cov.pct}%`; }
      } else if (r.kind === 'route') {
        // A related test exercises a route when it makes HTTP calls with the route's method and (for non-root paths) its path.
        const literal = (r.path || '/').split(':')[0].replace(/\/$/, '') || '/';
        const method = (r.method || 'ANY').toUpperCase();
        const http = /\b(request|fetch|supertest|inject|axios|TestClient|MockMvc|httptest)\b|client\.(get|post|put|patch|delete)\(/i.test(relText);
        const verb = method === 'ANY' || new RegExp(`\\.${method.toLowerCase()}\\(|method:\\s*['"\`]${method}['"\`]|['"\`]${method}['"\`]`, 'i').test(relText) || (method === 'GET' && /\bfetch\s*\(|\.get\(/.test(relText));
        tested = related.size > 0 && http && verb && (literal === '/' || relText.includes(literal));
        evidence = tested ? `${method} ${literal} is called in ${[...related.keys()][0]}` : related.size ? `No ${method} request to ${literal} in its tests` : 'No test imports this file';
      } else if (r.kind === 'module') {
        tested = related.size > 0;
        evidence = tested ? `Related test: ${[...related.keys()][0]}` : 'No related test';
      } else {
        const hit = [...related.values()].find((t) => new RegExp(`\\b${esc(r.name)}\\b`).test(t.text));
        tested = !!hit;
        evidence = hit ? `Named in ${hit.path}` : related.size ? `Not named in ${[...related.keys()].join(', ')}` : 'No test imports this file';
      }
      // Priority, with reasons in words.
      let p = 0;
      const reasons: string[] = [];
      if (!tested) { p += 30; reasons.push(related.size ? 'Its tests never exercise it' : 'No test covers this file'); }
      const crit = CRITICAL.exec(r.name + ' ' + f.path);
      if (crit) { p += 22; reasons.push(`Business-critical (“${crit[0].toLowerCase()}”)`); }
      if (branches >= 8) { p += 20; reasons.push(`Branches ${branches} times`); } else if (branches >= 4) { p += 12; reasons.push(`Branches ${branches} times`); } else if (branches >= 2) p += 5;
      for (const e of effects) { const w = EFFECT_WORDS[e]; if (w) { p += w[0]; reasons.push(w[1]); } }
      if (r.kind === 'route') { p += 8; reasons.push('Public HTTP route'); }
      if (fanIn >= 3) { p += 10; reasons.push(`Used by ${fanIn} files`); } else if (fanIn >= 1) p += 4;
      p = Math.min(100, p);
      return {
        id: `${f.path}#${r.name}`, file: f.path, name: r.name, kind: r.kind, line, branches, effects, tested, evidence,
        priority: p, level: p >= 60 ? 'high' : p >= 35 ? 'medium' : 'low', reasons, effort: Math.min(60, 8 + 3 * branches + (effects.length ? 6 : 0)),
      };
    });
    const suggested: TestTypeId = units.some((u) => u.kind === 'route') ? 'api' : units.some((u) => u.kind === 'component') ? 'ui' : ff.effects.includes('db') ? 'integration' : 'unit';
    out.push({
      path: f.path, lang: ff.lang, loc: ff.loc, units, related: [...related.keys()], importers: fanIn,
      coverage: cov ? cov.pct : null, tested: units.length ? units.filter((u) => u.tested).length / units.length : related.size ? 1 : 0, suggested,
    });
  }
  return { files: out, byPath: new Map(out.map((g) => [g.path, g])), modules: modulesOf(out), tests: tests.map((t) => t.path), ms: Math.round(performance.now() - t0) };
}

/** Folders as modules: every ancestor folder of a source file, minus pass-through folders (one subfolder, no files). */
function modulesOf(files: GapFile[]): Module[] {
  const under = new Map<string, string[]>();
  const direct = new Map<string, number>();
  const children = new Map<string, Set<string>>();
  for (const f of files) {
    const parts = f.path.split('/').slice(0, -1);
    const own = parts.join('/') || '.';
    direct.set(own, (direct.get(own) || 0) + 1);
    if (!parts.length) under.set('.', [...(under.get('.') || []), f.path]);
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      under.set(dir, [...(under.get(dir) || []), f.path]);
      if (i > 1) children.set(parts.slice(0, i - 1).join('/'), (children.get(parts.slice(0, i - 1).join('/')) || new Set()).add(dir));
    }
  }
  const byPath = new Map(files.map((f) => [f.path, f]));
  const stat = (id: string, label: string, parent: string, paths: string[]): Module => {
    const units = paths.flatMap((p) => (byPath.get(p) as GapFile).units);
    return { id, label, parent, files: paths, units: units.length, tested: units.filter((u) => u.tested).length, high: units.filter((u) => !u.tested && u.level === 'high').length };
  };
  const mods = [...under.entries()]
    .filter(([dir]) => dir === '.' || (direct.get(dir) || 0) > 0 || (children.get(dir) || new Set()).size !== 1)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 160)
    .map(([dir, paths]) => (dir === '.' ? stat('.', 'Root files', '', paths) : stat(dir, dir.slice(dir.lastIndexOf('/') + 1), dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '', paths)));
  return [stat('', 'Whole project', '', files.map((f) => f.path)), ...mods];
}
