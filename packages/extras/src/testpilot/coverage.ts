/**
 * extras/testpilot/coverage.ts
 *
 * Imports a coverage report so TestPilot shows measured coverage instead of its own estimate. Formats:
 *   - lcov.info            Vitest, Jest, c8, nyc, pytest-cov (--cov-report=lcov), many other tools
 *   - coverage-final.json  Istanbul (Vitest and Jest with the json reporter)
 *   - coverage-summary.json Istanbul summary (per-file percentages only)
 *   - Cobertura XML        coverage.py / pytest-cov, .NET coverlet, many CI tools
 *   - JaCoCo XML           Java and Kotlin
 *   - Go cover profile     go test -coverprofile=cover.out
 * Report paths are usually absolute or relative to another root, so each one is matched to the project file that
 * shares the longest run of trailing path segments (ported from OpenDevv's coverageCalculator, more formats added).
 */
import type { CoverageReport, FileCoverage } from './types';

interface Raw {
  path: string;
  /** Lines found / hit, when the format reports them. */
  found: number;
  hit: number;
  pct: number | null;
  fns: Map<string, number>;
  lines: Map<number, number>;
}

const blank = (path: string): Raw => ({ path, found: 0, hit: 0, pct: null, fns: new Map(), lines: new Map() });
const bump = (m: Map<number, number>, line: number, hits: number) => m.set(line, Math.max(m.get(line) || 0, hits));

/** Matches report paths to project paths by the longest common run of trailing segments (at least the file name). */
function matcher(projectPaths: string[]): (reportPath: string) => string | null {
  const byName = new Map<string, string[]>();
  for (const p of projectPaths) {
    const name = p.slice(p.lastIndexOf('/') + 1);
    const list = byName.get(name) || [];
    list.push(p);
    byName.set(name, list);
  }
  return (reportPath: string) => {
    const r = reportPath.replace(/\\/g, '/').replace(/^\.\//, '').split('/').filter(Boolean).reverse();
    let best: string | null = null;
    let bestLen = 0;
    for (const c of byName.get(r[0] || '') || []) {
      const a = c.split('/').reverse();
      let k = 0;
      while (k < a.length && k < r.length && a[k] === r[k]) k++;
      if (k > bestLen) { bestLen = k; best = c; }
    }
    return best;
  };
}

function lcov(text: string): Raw[] {
  const out: Raw[] = [];
  let cur: Raw | null = null;
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':');
    const key = i > 0 ? line.slice(0, i) : line.trim();
    const val = i > 0 ? line.slice(i + 1) : '';
    if (key === 'SF') { cur = blank(val.trim()); out.push(cur); }
    else if (!cur) continue;
    else if (key === 'FNDA') { const [hits, name] = val.split(','); if (name) cur.fns.set(name.trim(), Math.max(cur.fns.get(name.trim()) || 0, Number(hits) || 0)); }
    else if (key === 'DA') { const [ln, hits] = val.split(','); bump(cur.lines, Number(ln), Number(hits) || 0); }
    else if (key === 'LF') cur.found = Number(val) || 0;
    else if (key === 'LH') cur.hit = Number(val) || 0;
    else if (key === 'end_of_record') cur = null;
  }
  for (const r of out) if (!r.found && r.lines.size) { r.found = r.lines.size; r.hit = [...r.lines.values()].filter((h) => h > 0).length; }
  return out;
}

function istanbul(data: Record<string, any>): Raw[] {
  return Object.entries(data).filter(([, v]) => v && typeof v === 'object' && v.statementMap).map(([key, v]) => {
    const r = blank(String(v.path || key));
    for (const [id, loc] of Object.entries<any>(v.statementMap)) bump(r.lines, Number(loc && loc.start && loc.start.line) || 0, Number(v.s && v.s[id]) || 0);
    for (const [id, fn] of Object.entries<any>(v.fnMap || {})) if (fn && fn.name) r.fns.set(String(fn.name), Math.max(r.fns.get(String(fn.name)) || 0, Number(v.f && v.f[id]) || 0));
    r.lines.delete(0);
    r.found = r.lines.size;
    r.hit = [...r.lines.values()].filter((h) => h > 0).length;
    return r;
  });
}

function summary(data: Record<string, any>): Raw[] {
  return Object.entries(data).filter(([k, v]) => k !== 'total' && v && v.lines && typeof v.lines.pct === 'number').map(([k, v]) => {
    const r = blank(k);
    r.pct = Number(v.lines.pct);
    r.found = Number(v.lines.total) || 0;
    r.hit = Number(v.lines.covered) || 0;
    return r;
  });
}

function cobertura(doc: Document): Raw[] {
  const byFile = new Map<string, Raw>();
  for (const cls of Array.from(doc.getElementsByTagName('class'))) {
    const file = cls.getAttribute('filename') || '';
    if (!file) continue;
    const r = byFile.get(file) || blank(file);
    byFile.set(file, r);
    for (const m of Array.from(cls.getElementsByTagName('method'))) {
      const hits = Array.from(m.getElementsByTagName('line')).reduce((n, l) => Math.max(n, Number(l.getAttribute('hits')) || 0), 0);
      const name = m.getAttribute('name') || '';
      if (name) r.fns.set(name, Math.max(r.fns.get(name) || 0, hits));
    }
    for (const l of Array.from(cls.getElementsByTagName('line'))) bump(r.lines, Number(l.getAttribute('number')) || 0, Number(l.getAttribute('hits')) || 0);
  }
  for (const r of byFile.values()) { r.lines.delete(0); r.found = r.lines.size; r.hit = [...r.lines.values()].filter((h) => h > 0).length; }
  return [...byFile.values()];
}

function jacoco(doc: Document): Raw[] {
  const out: Raw[] = [];
  for (const pkg of Array.from(doc.getElementsByTagName('package'))) {
    const dir = pkg.getAttribute('name') || '';
    const files = new Map<string, Raw>();
    for (const sf of Array.from(pkg.getElementsByTagName('sourcefile'))) {
      const r = blank(`${dir}/${sf.getAttribute('name') || ''}`);
      files.set(sf.getAttribute('name') || '', r);
      for (const l of Array.from(sf.getElementsByTagName('line'))) bump(r.lines, Number(l.getAttribute('nr')) || 0, Number(l.getAttribute('ci')) || 0);
      const counter = Array.from(sf.children).find((c) => c.tagName === 'counter' && c.getAttribute('type') === 'LINE');
      r.found = counter ? Number(counter.getAttribute('missed')) + Number(counter.getAttribute('covered')) : r.lines.size;
      r.hit = counter ? Number(counter.getAttribute('covered')) : [...r.lines.values()].filter((h) => h > 0).length;
      out.push(r);
    }
    for (const cls of Array.from(pkg.getElementsByTagName('class'))) {
      const r = files.get(cls.getAttribute('sourcefilename') || '');
      if (!r) continue;
      for (const m of Array.from(cls.getElementsByTagName('method'))) {
        const c = Array.from(m.children).find((x) => x.tagName === 'counter' && x.getAttribute('type') === 'LINE');
        const name = m.getAttribute('name') || '';
        if (name && name !== '<init>' && name !== '<clinit>') r.fns.set(name, Math.max(r.fns.get(name) || 0, c ? Number(c.getAttribute('covered')) || 0 : 0));
      }
    }
  }
  return out;
}

function goProfile(text: string): Raw[] {
  const files = new Map<string, Raw & { stmts: number; covered: number }>();
  for (const line of text.split(/\r?\n/).slice(1)) {
    const m = /^(.+):(\d+)\.\d+,(\d+)\.\d+\s+(\d+)\s+(\d+)$/.exec(line.trim());
    if (!m) continue;
    const r = files.get(m[1]) || { ...blank(m[1]), stmts: 0, covered: 0 };
    files.set(m[1], r);
    const n = Number(m[4]);
    const hits = Number(m[5]);
    r.stmts += n;
    if (hits > 0) r.covered += n;
    for (let ln = Number(m[2]); ln <= Number(m[3]); ln++) bump(r.lines, ln, hits);
  }
  return [...files.values()].map((r) => ({ ...r, found: r.stmts, hit: r.covered }));
}

/** Parses a report and maps it onto the project. Throws with a readable message when the format is unknown. */
export function parseCoverage(name: string, text: string, projectPaths: string[]): CoverageReport {
  const t = text.trim();
  let format: CoverageReport['format'];
  let raws: Raw[];
  if (/^mode:\s*(set|count|atomic)/.test(t)) { format = 'go'; raws = goProfile(t); }
  else if (/^(TN:|SF:)/m.test(t) && /end_of_record/.test(t)) { format = 'lcov'; raws = lcov(t); }
  else if (t.startsWith('{')) {
    let data: Record<string, any>;
    try { data = JSON.parse(t); } catch { throw new Error(`${name} is not valid JSON.`); }
    const first = Object.values(data)[0] as any;
    if (first && first.statementMap) { format = 'istanbul'; raws = istanbul(data); }
    else if (data.total && data.total.lines) { format = 'summary'; raws = summary(data); }
    else throw new Error(`${name} is JSON but not an Istanbul coverage file.`);
  } else if (t.startsWith('<')) {
    const doc = new DOMParser().parseFromString(t, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(`${name} is not valid XML.`);
    if (doc.documentElement.tagName === 'report') { format = 'jacoco'; raws = jacoco(doc); }
    else if (doc.documentElement.tagName === 'coverage') { format = 'cobertura'; raws = cobertura(doc); }
    else throw new Error(`${name}: expected Cobertura (<coverage>) or JaCoCo (<report>) XML.`);
  } else throw new Error(`${name}: unknown format. Use lcov.info, coverage-final.json, coverage-summary.json, Cobertura or JaCoCo XML, or a Go cover profile.`);

  const match = matcher(projectPaths);
  const files = new Map<string, FileCoverage>();
  let unmatched = 0;
  let found = 0;
  let hit = 0;
  for (const r of raws) {
    const p = match(r.path);
    if (!p) { unmatched++; continue; }
    const pct = r.pct != null ? r.pct : r.found ? (100 * r.hit) / r.found : 0;
    files.set(p, { pct: Math.round(pct * 10) / 10, fns: r.fns, lines: r.lines });
    found += r.found;
    hit += r.hit;
  }
  if (!files.size) throw new Error(`${name}: none of its ${raws.length} files match this project. Open the project the report was made for.`);
  const total = found ? (100 * hit) / found : [...files.values()].reduce((n, f) => n + f.pct, 0) / files.size;
  return { name, format, files, total: Math.round(total * 10) / 10, unmatched };
}
