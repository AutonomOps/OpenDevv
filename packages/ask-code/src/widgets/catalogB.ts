/**
 * askcode/widgets/catalogB.ts: 50 code widgets (review, pull requests, security, docs & knowledge, agents &
 * tokens). Review and pull-request widgets read `ctx.changes` (the change set under review); without one they
 * fall back to the workspace's own change history being empty and say so.
 */
import { dataFlowAsTaint } from '../../../graph/src/dataflow';
import { detectChanges, routeMap } from '../../../graph/src/api';
import { suggestedQuestions, tokenBenchmark, wikiPages } from '../../../graph/src/analysis';
import { affected, staleDocs } from '../../../graph/src/knowledge';
import { collisions, toolMap } from '../../../graph/src/multi';
import { lessons, memoryEntries } from '../../../graph/src/memory';
import { allGraphs } from '../../../graph/src/indexer';
import type { Widget, WCtx, VisualSpec } from './kit';
import { at, base, callers, focusNode, pct, safe, short, symbols, testedSet, voiceOf } from './kit';

const w = (id: string, name: string, cat: string, type: string, blurb: string, fn: (c: WCtx) => VisualSpec | null): Widget => ({
  id: `${cat}.${id}`,
  name,
  cat,
  type,
  blurb,
  build: safe((c) => {
    const s = fn(c);
    return s ? { voice: voiceOf(cat), ...s } : null;
  }),
});

const lines = (s?: string | null): number => (s ? s.split('\n').length : 0);
const ch = (c: WCtx) => (c.changes || []).filter((x) => x.path !== 'RECEIPT.md');
const dc = (c: WCtx) => (ch(c).length ? detectChanges(c.g, { changes: ch(c), maxChars: 3000 }).data : null);
const area = (p: string): string => p.split('/').slice(0, p.split('/').length > 2 ? 2 : 1).join('/');
const noChanges = (title: string): VisualSpec => ({ type: 'callout', title, data: { items: [{ k: 'No changes', t: 'Open a session with edits, a pull request in CodeHawk, or ask about a change to see this.' }] } });
const NAME = (c: WCtx, id: string): string => c.g.nodes.get(id)?.name || base(id);
// statement-level flows (dataflow.ts) in the shape the widgets read; cached per graph version
const sinksOf = (c: WCtx) => (c.k ? dataFlowAsTaint(c.g, c.k) : []);
const SECRET = /(AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|xox[bap]-[A-Za-z0-9-]{10,}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|AIza[0-9A-Za-z_-]{35})/;

/** Merge confidence 1–5 from risk, tests reached and findings (CodeHawk uses the same rule). */
export function mergeConfidence(c: WCtx): { score: number; reasons: string[] } {
  const d = dc(c);
  const reasons: string[] = [];
  let s = 5;
  if (d && d.impact) {
    if (d.impact.risk === 'HIGH') (s -= 2), reasons.push('High graph risk');
    else if (d.impact.risk === 'MEDIUM') (s -= 1), reasons.push('Medium graph risk');
    if (!d.impact.tests.length && d.changed.length) (s -= 1), reasons.push('No test reaches the changed symbols');
  }
  const f = c.findings || [];
  const crit = f.filter((x) => /critical|high/i.test(x.severity)).length;
  if (crit) (s -= Math.min(2, crit)), reasons.push(`${crit} high-severity finding${crit > 1 ? 's' : ''}`);
  const taint = c.k ? dataFlowAsTaint(c.g, c.k, { files: ch(c).map((x) => x.path) }).length : 0;
  if (taint) (s -= 1), reasons.push(`${taint} source → sink flow${taint > 1 ? 's' : ''} in changed code`);
  if (!reasons.length) reasons.push('Nothing in the graph argues against merging');
  return { score: Math.max(1, Math.min(5, s)), reasons };
}

export const CATALOG_B: Widget[] = [
  /* ── Review ── */
  w('change-stats', 'Change at a glance', 'review', 'stats', 'Files, lines and symbols changed', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Change at a glance');
    const d = dc(c)!;
    const add = cs.reduce((s, x) => s + Math.max(0, lines(x.after) - lines(x.before)), 0);
    return { type: 'stats', title: 'Change at a glance', data: { items: [{ label: 'Files', value: String(cs.length) }, { label: 'Net lines', value: (add >= 0 ? '+' : '') + add }, { label: 'Symbols changed', value: String(d.changed.length) }, { label: 'Graph risk', value: d.impact ? d.impact.risk : 'LOW' }] } };
  }),
  w('severity', 'Findings by severity', 'review', 'donut', 'Review findings split by severity', (c) => {
    const f = c.findings || [];
    if (!f.length) return null;
    const m = new Map<string, number>();
    f.forEach((x) => m.set(x.severity, (m.get(x.severity) || 0) + 1));
    return { type: 'donut', title: 'Findings', data: { center: { value: String(f.length), label: 'findings' }, items: [...m].map(([label, value]) => ({ label, value })) } };
  }),
  w('merge-confidence', 'Merge confidence', 'review', 'gauge', 'A 1–5 score from graph risk, tests and findings', (c) => {
    if (!ch(c).length) return noChanges('Merge confidence');
    const m = mergeConfidence(c);
    return { type: 'gauge', title: 'Merge confidence', note: m.reasons.join(' · '), data: { value: m.score, min: 1, max: 5, display: `${m.score}/5`, label: m.score >= 4 ? 'Safe to merge after review' : m.score === 3 ? 'Merge with care' : 'Fix before merging' } };
  }),
  w('premerge', 'Pre-merge checks', 'review', 'checklist', 'Tests, docs, risk and security gates', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Pre-merge checks');
    const d = dc(c)!;
    const docsOk = c.k ? !staleDocs(c.g, c.k, d.changed.map((x) => x.id), cs.map((x) => x.path), cs.map((x) => x.path)).length : true;
    const taint = c.k ? dataFlowAsTaint(c.g, c.k, { files: cs.map((x) => x.path) }).length : 0;
    return { type: 'checklist', title: 'Pre-merge checks', data: { items: [{ text: 'A test reaches the changed code', done: !!d.impact && d.impact.tests.length > 0 }, { text: 'Docs that mention the change were updated', done: docsOk }, { text: 'Graph risk is not HIGH', done: !d.impact || d.impact.risk !== 'HIGH' }, { text: 'No source → sink flow in changed code', done: !taint }, { text: 'Change is under 400 lines', done: cs.reduce((s, x) => s + lines(x.after), 0) < 400 || cs.length < 4 }] } };
  }),
  w('beyond-diff', 'Beyond the diff', 'review', 'table', 'Code the change reaches that the change does not touch', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Beyond the diff');
    const d = dc(c)!;
    const touched = new Set(cs.map((x) => x.path));
    const ids = (d.impact ? d.impact.byDepth.flatMap((b) => b.ids) : []).filter((id) => !touched.has(c.g.nodes.get(id)?.file || id)).slice(0, 8);
    return { type: 'table', title: `${ids.length} place${ids.length === 1 ? '' : 's'} outside the diff`, data: { columns: ['Symbol', 'Where'], rows: ids.length ? ids.map((id) => [short(NAME(c, id), 24), c.g.nodes.get(id) ? short(at(c.g.nodes.get(id)!), 36) : id]) : [['Nothing outside the diff depends on it', '']] } };
  }),
  w('stale-docs', 'Stale docs', 'review', 'checklist', 'Doc sections that mention changed code', (c) => {
    if (!c.k) return null;
    const cs = ch(c);
    if (!cs.length) return noChanges('Stale docs');
    const d = dc(c)!;
    const s = staleDocs(c.g, c.k, d.changed.map((x) => x.id), cs.map((x) => x.path), cs.map((x) => x.path));
    return { type: 'checklist', title: 'Docs that may be stale', data: { items: s.length ? s.slice(0, 6).map((x) => ({ text: `${x.section.title} (${x.section.file}:${x.section.line})` })) : [{ text: 'No doc mentions the changed code', done: true }] } };
  }),
  w('lanes', 'Review lanes', 'review', 'board', 'Findings by reviewer lane', (c) => {
    const f = c.findings || [];
    if (!f.length) return null;
    const lanes = [...new Set(f.map((x) => x.lane || 'review'))].slice(0, 4);
    return { type: 'board', title: 'Review lanes', data: { columns: lanes.map((l) => ({ title: l, cards: f.filter((x) => (x.lane || 'review') === l).slice(0, 3).map((x) => ({ title: short(x.title, 34), tag: x.severity })) })) } };
  }),
  w('collisions', 'Colliding changes', 'review', 'table', 'Change areas that touch the same subsystems', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Colliding changes');
    const sets = [...new Set(cs.map((x) => area(x.path)))].map((a) => ({ id: a, label: a, files: cs.filter((x) => area(x.path) === a).map((x) => x.path) }));
    const col = collisions(c.g, sets);
    return { type: 'table', title: 'Merge-order risk', data: { columns: ['A', 'B', 'Shared', 'Risk'], rows: col.length ? col.slice(0, 6).map((x) => [short(x.a, 18), short(x.b, 18), short(x.shared.join(', ') || x.sharedFiles.join(', '), 26), x.risk]) : [['Areas do not overlap', '', '', 'low']] } };
  }),
  w('not-checked', 'Not checked', 'review', 'callout', 'What this review did not do', (c) => ({
    type: 'callout',
    title: 'Not checked',
    data: { items: [{ k: 'Tests', t: 'Tests were not run; test reach is a static estimate.' }, { k: 'Proofs', t: 'No formal proof of behaviour.' }, { k: 'Coverage', t: c.k && c.k.partial ? 'Some files were over the text budget and were not scanned.' : `${c.g.stats.skipped} files skipped (binary or over 400 KB).` }] },
  })),
  w('changed-timeline', 'Changed symbols', 'review', 'timeline', 'Each changed symbol and how', (c) => {
    const d = dc(c);
    if (!d) return noChanges('Changed symbols');
    return d.changed.length ? { type: 'timeline', title: 'What changed', data: { items: d.changed.slice(0, 6).map((x) => ({ when: x.how, title: x.name, text: x.file })) } } : null;
  }),

  /* ── Pull requests ── */
  w('pr-files', 'Files in the change', 'prs', 'treemap', 'Changed files sized by lines', (c) => {
    const cs = ch(c);
    return cs.length ? { type: 'treemap', title: 'Files in the change', data: { items: cs.slice(0, 10).map((x) => ({ label: short(base(x.path), 18), value: Math.max(1, lines(x.after)) })) } } : noChanges('Files in the change');
  }),
  w('pr-subsystems', 'Subsystems touched', 'prs', 'donut', 'Changed symbols by subsystem', (c) => {
    const d = dc(c);
    if (!d) return noChanges('Subsystems touched');
    const m = new Map<string, number>();
    d.changed.forEach((x) => {
      const n = c.g.nodes.get(x.id);
      const lab = n && n.community != null ? c.g.communities.find((k) => k.id === n.community)?.label || '?' : 'new';
      m.set(lab, (m.get(lab) || 0) + 1);
    });
    return m.size ? { type: 'donut', title: 'Subsystems touched', data: { center: { value: String(m.size), label: 'subsystems' }, items: [...m].map(([label, value]) => ({ label: short(label, 18), value })) } } : null;
  }),
  w('pr-impact', 'Change impact', 'prs', 'stats', 'Reach of the change set', (c) => {
    const d = dc(c);
    if (!d) return noChanges('Change impact');
    return { type: 'stats', title: 'Change impact', data: { items: [{ label: 'Changed symbols', value: String(d.changed.length) }, { label: 'Reached', value: String(d.impact ? d.impact.byDepth.reduce((s, b) => s + b.ids.length, 0) : 0) }, { label: 'Flows', value: String(d.impact ? d.impact.processes.length : 0) }, { label: 'Tests', value: String(d.impact ? d.impact.tests.length : 0) }] } };
  }),
  w('pr-queue', 'Review queue', 'prs', 'ranking', 'Change areas ranked by risk', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Review queue');
    const areas = [...new Set(cs.map((x) => area(x.path)))];
    const items = areas.map((a) => {
      const sub = cs.filter((x) => area(x.path) === a);
      const d = detectChanges(c.g, { changes: sub, maxChars: 1000 }).data;
      return { label: a, note: `${sub.length} files · ${d.changed.length} symbols`, score: d.impact ? Math.round(d.impact.score) : 0 };
    });
    return { type: 'ranking', title: 'Review these first', data: { items: items.sort((a, b) => b.score - a.score).slice(0, 6) } };
  }),
  w('pr-areas', 'Commits by area', 'prs', 'board', 'Stacked commits, one per area', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Commits by area');
    const areas = [...new Set(cs.map((x) => area(x.path)))].slice(0, 4);
    return { type: 'board', title: 'One commit per area', data: { columns: areas.map((a) => ({ title: a, cards: cs.filter((x) => area(x.path) === a).slice(0, 4).map((x) => ({ title: base(x.path), tag: x.status })) })) } };
  }),
  w('pr-size', 'Change size', 'prs', 'progress', 'Lines against a 400-line review budget', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('Change size');
    const n = cs.reduce((s, x) => s + Math.abs(lines(x.after) - lines(x.before)), 0);
    return { type: 'progress', title: 'Change size', data: { value: n, target: 400, unit: '', label: n > 400 ? 'Over the review budget: split it' : 'Within a reviewable size', milestones: [{ at: 200, label: 'Ideal' }, { at: 400, label: 'Budget' }] } };
  }),
  w('pr-checklist', 'PR checklist', 'prs', 'checklist', 'Title, description, tests, docs', (c) => {
    const cs = ch(c);
    if (!cs.length) return noChanges('PR checklist');
    const tests = cs.some((x) => /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\./.test(x.path));
    const docs = cs.some((x) => /\.(md|mdx)$/i.test(x.path));
    return { type: 'checklist', title: 'Before opening the PR', data: { items: [{ text: 'Tests added or updated', done: tests }, { text: 'Docs updated', done: docs }, { text: 'One concern per commit', done: new Set(cs.map((x) => area(x.path))).size <= 3 }, { text: 'Description explains why', done: false }] } };
  }),
  w('pr-tests', 'Changed code with tests', 'prs', 'progress', 'Changed symbols some test reaches', (c) => {
    const d = dc(c);
    if (!d) return noChanges('Changed code with tests');
    const T = testedSet(c.g);
    const ok = d.changed.filter((x) => T.has(x.id)).length;
    return { type: 'progress', title: 'Changed symbols with tests', data: { value: ok, target: Math.max(1, d.changed.length), unit: '', label: `${pct(ok, d.changed.length)}% reached by a test` } };
  }),
  w('pr-flow', 'Merge path', 'prs', 'flow', 'From change to merge, with the current state', (c) => {
    const cs = ch(c);
    const m = cs.length ? mergeConfidence(c) : null;
    return { type: 'flow', title: 'Merge path', data: { nodes: [{ label: 'Change', note: `${cs.length} files` }, { label: 'Graph check', note: m ? `${m.score}/5` : 'pending' }, { label: 'Review', note: c.findings ? `${c.findings.length} findings` : 'pending' }, { label: 'Tests', note: 'run in CI' }, { label: 'Merge', note: m && m.score >= 4 ? 'ready' : 'blocked' }] } };
  }),
  w('pr-risk-split', 'Risk vs size', 'prs', 'versus', 'Is the change small and safe, or big and risky?', (c) => {
    const d = dc(c);
    if (!d) return noChanges('Risk vs size');
    const cs = ch(c);
    return { type: 'versus', title: 'Ship as one or split?', data: { a: { tag: 'Ship as one', name: `${cs.length} files`, points: [`Risk ${d.impact ? d.impact.risk : 'LOW'}`, `${d.changed.length} symbols`, 'One review'] }, b: { tag: 'Split', name: `${new Set(cs.map((x) => area(x.path))).size} areas`, points: ['One commit per area', 'Smaller reviews', 'Easier revert'] }, verdict: cs.length > 8 || (d.impact && d.impact.risk === 'HIGH') ? 'Split it: the change is large or risky.' : 'One change is fine.' } };
  }),

  /* ── Security ── */
  w('taint-flow', 'Source → sink', 'sec', 'flow', 'The riskiest data flow from input to a dangerous call', (c) => {
    const f = sinksOf(c)[0];
    return f ? { type: 'flow', title: f.rule, data: { nodes: [{ label: 'Input', note: `${base(f.file)}:${f.source.line}` }, { label: short(f.symbolName, 18), note: 'handler' }, ...(f.via ? [{ label: short(f.via.split(' ')[0], 18), note: 'callee' }] : []), { label: f.sink.kind, note: `line ${f.sink.line}` }] } } : { type: 'callout', title: 'Source → sink', data: { items: [{ k: 'None found', t: 'Taint-lite follows direct flows and one call hop; no flow is not proof of safety.' }] } };
  }),
  w('taint-table', 'Data-flow findings', 'sec', 'table', 'Every source → sink flow found', (c) => {
    const fs = sinksOf(c);
    return { type: 'table', title: `${fs.length} data-flow finding${fs.length === 1 ? '' : 's'}`, data: { columns: ['Severity', 'Flow', 'Where'], rows: fs.length ? fs.slice(0, 8).map((f) => [f.severity, short(f.rule, 30), `${base(f.file)}:${f.sink.line}`]) : [['—', 'No flows found', '']] } };
  }),
  w('sink-kinds', 'Risky calls by kind', 'sec', 'donut', 'Sink kinds across findings', (c) => {
    const fs = sinksOf(c);
    if (!fs.length) return null;
    const m = new Map<string, number>();
    fs.forEach((f) => m.set(f.sink.kind, (m.get(f.sink.kind) || 0) + 1));
    return { type: 'donut', title: 'Risky calls', data: { center: { value: String(fs.length), label: 'flows' }, items: [...m].map(([label, value]) => ({ label: short(label, 20), value })) } };
  }),
  w('sec-kpi', 'Security findings', 'sec', 'kpi', 'High-severity flows', (c) => {
    const fs = sinksOf(c);
    return { type: 'kpi', title: 'Data-flow findings', data: { value: String(fs.length), delta: `${fs.filter((f) => f.severity === 'high').length} high`, label: 'source → sink flows (taint-lite)' } };
  }),
  w('secrets', 'Secrets in code', 'sec', 'table', 'Keys and tokens committed to files', (c) => {
    if (!c.k) return null;
    const rows: string[][] = [];
    for (const [f, t] of c.k.texts) {
      const i = t.split('\n').findIndex((l) => SECRET.test(l));
      if (i >= 0) rows.push([short(f, 34), String(i + 1), (t.split('\n')[i].match(SECRET) || [''])[0].slice(0, 6) + '…']);
      if (rows.length >= 8) break;
    }
    return { type: 'table', title: rows.length ? `${rows.length} possible secret${rows.length > 1 ? 's' : ''}` : 'No secrets found', data: { columns: ['File', 'Line', 'Starts with'], rows: rows.length ? rows : [['—', '', '']] } };
  }),
  w('surface', 'Attack surface', 'sec', 'table', 'HTTP routes and their handlers', (c) => {
    const r = routeMap(c.g).data.routes;
    return r.length ? { type: 'table', title: `${r.length} route${r.length > 1 ? 's' : ''}`, data: { columns: ['Route', 'Handler', 'Consumers'], rows: r.slice(0, 8).map((x) => [short(x.name, 26), short(x.handler || 'inline', 20), String(x.consumers.length)]) } } : null;
  }),
  w('deps', 'Dependencies', 'sec', 'table', 'Declared packages and versions', (c) => {
    const p = c.k ? c.k.packages : [];
    return p.length ? { type: 'table', title: `${p.length} dependencies`, data: { columns: ['Package', 'Version', 'Used by'], rows: p.slice(0, 8).map((x) => [short(x.name, 24), short(x.version, 12), `${x.users.length} files${x.dev ? ' · dev' : ''}`]) } } : null;
  }),
  w('risky-apis', 'Risky API use', 'sec', 'hbar', 'Dangerous calls across the repository', (c) => {
    if (!c.k) return null;
    const RULES: [string, RegExp][] = [['eval / Function', /\beval\s*\(|new\s+Function\s*\(/], ['exec / spawn', /\b(exec|execSync|spawn)\s*\(/], ['innerHTML', /\.innerHTML\s*=|dangerouslySetInnerHTML/], ['SQL strings', /\.(query|raw|execute)\s*\(\s*(`[^`]*\$\{|['"][^'"]*['"]\s*\+)/], ['fs writes', /\b(writeFile|writeFileSync|unlink)\s*\(/]];
    const items = RULES.map(([label, re]) => ({ label, value: [...c.k!.texts.values()].reduce((s, t) => s + (t.match(new RegExp(re.source, 'g')) || []).length, 0) })).filter((x) => x.value);
    return items.length ? { type: 'hbar', title: 'Risky API use', data: { items } } : { type: 'callout', title: 'Risky API use', data: { items: [{ k: 'None', t: 'No eval, exec, innerHTML, string-built SQL or file writes found.' }] } };
  }),
  w('sec-score', 'Security scorecard', 'sec', 'scorecard', 'Flows, secrets, surface, dependencies', (c) => {
    const fs = sinksOf(c);
    const routes = routeMap(c.g).data.routes.length;
    const secrets = c.k ? [...c.k.texts.values()].filter((t) => SECRET.test(t)).length : 0;
    return { type: 'scorecard', title: 'Security posture', data: { max: 10, items: [{ label: 'Data flows', score: Math.max(0, 10 - fs.length * 2) }, { label: 'Secrets', score: secrets ? 2 : 10 }, { label: 'Surface', score: Math.max(3, 10 - Math.round(routes / 5)) }, { label: 'Dependencies', score: c.k ? Math.max(3, 10 - Math.round(c.k.packages.length / 15)) : 5 }] } };
  }),
  w('sec-callout', 'Security summary', 'sec', 'callout', 'What to fix first', (c) => {
    const fs = sinksOf(c);
    return { type: 'callout', title: 'Security, in short', data: { items: [{ k: 'Fix first', t: fs[0] ? `${fs[0].rule} in ${fs[0].symbolName} (${base(fs[0].file)}:${fs[0].sink.line})` : 'No source → sink flow found' }, { k: 'Check', t: 'Validate input at every route handler.' }, { k: 'Limits', t: 'Static and partial: dynamic flows and frameworks it does not model are not checked.' }] } };
  }),

  /* ── Docs & knowledge ── */
  w('rationale', 'Why the code is this way', 'docs', 'callout', 'NOTE / WHY / ADR comments near the focus', (c) => {
    if (!c.k || !c.k.rationale.length) return null;
    const n = focusNode(c);
    const near = c.k.rationale.filter((r) => n && (r.symbol === n.id || r.file === n.file));
    const pick = (near.length ? near : c.k.rationale.filter((r) => /WHY|NOTE|ADR|RFC/.test(r.kind))).slice(0, 3);
    return pick.length ? { type: 'callout', title: 'Rationale in the code', data: { items: pick.map((r) => ({ k: r.kind, t: `${short(r.text, 90)} (${base(r.file)}:${r.line})` })) } } : null;
  }),
  w('todos', 'TODO board', 'docs', 'board', 'TODO, FIXME and HACK comments', (c) => {
    if (!c.k) return null;
    const kinds = ['TODO', 'FIXME', 'HACK'];
    const cols = kinds.map((k) => ({ title: k, cards: c.k!.rationale.filter((r) => r.kind === k).slice(0, 4).map((r) => ({ title: short(r.text, 40), tag: `${base(r.file)}:${r.line}` })) })).filter((x) => x.cards.length);
    return cols.length ? { type: 'board', title: 'Open notes in the code', data: { columns: cols } } : null;
  }),
  w('doc-coverage', 'Documented API', 'docs', 'progress', 'Exported symbols with a doc comment or a doc mention', (c) => {
    const ex = symbols(c.g).filter((n) => n.exported);
    const mentioned = new Set((c.k ? c.k.sections.flatMap((s) => s.mentions.map((m) => m.target)) : []));
    const ok = ex.filter((n) => n.doc || mentioned.has(n.id)).length;
    return { type: 'progress', title: 'Documented exports', data: { value: ok, target: Math.max(1, ex.length), unit: '', label: `${pct(ok, ex.length)}% of ${ex.length} exported symbols` } };
  }),
  w('definition', 'Definition card', 'docs', 'definition', 'What the focus is, in one card', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const ups = (c.g.inc.get(n.id) || []).filter((e) => e.type === 'CALLS').slice(0, 4).map((e) => NAME(c, e.from));
    return { type: 'definition', data: { term: n.name, kind: `${n.kind.toLowerCase()} · ${at(n)}`, meaning: n.doc || `Defined in ${n.file || n.id}.`, example: n.sig || '', related: ups } };
  }),
  w('code', 'Source card', 'docs', 'code', 'The focus source with notes', (c) => {
    const n = focusNode(c);
    if (!n || !c.k || !n.line) return null;
    const t = c.k.texts.get(n.file);
    if (!t) return null;
    const src = t.split('\n').slice(n.line - 1, Math.min(n.end || n.line + 12, n.line + 16)).join('\n');
    return { type: 'code', title: n.name, data: { lang: (n.file.split('.').pop() || 'ts').slice(0, 4), file: `${n.file}:${n.line}`, code: src, notes: [{ line: 1, text: `${callers(c.g, n.id)} callers` }] } };
  }),
  w('doc-mentions', 'Where the docs mention it', 'docs', 'table', 'Doc sections that reference the focus', (c) => {
    if (!c.k) return null;
    const n = focusNode(c);
    const hits = c.k.sections.filter((s) => s.mentions.some((m) => n && (m.target === n.id || m.target === n.file))).slice(0, 6);
    return { type: 'table', title: n ? `Docs that mention ${short(n.name, 22)}` : 'Doc mentions', data: { columns: ['Section', 'File'], rows: hits.length ? hits.map((s) => [short(s.title, 30), `${s.file}:${s.line}`]) : [['No doc mentions it', '']] } };
  }),
  w('decisions', 'Decision records', 'docs', 'timeline', 'ADR and RFC references in the code', (c) => {
    const rs = c.k ? c.k.rationale.filter((r) => r.kind === 'ADR' || r.kind === 'RFC') : [];
    return rs.length ? { type: 'timeline', title: 'Decisions referenced in code', data: { items: rs.slice(0, 6).map((r) => ({ when: r.kind, title: short(r.text, 50), text: `${r.file}:${r.line}` })) } } : null;
  }),
  w('glossary', 'Glossary flashcards', 'docs', 'flashcards', 'Key symbols and what they do', (c) => {
    const ss = symbols(c.g).filter((n) => n.doc).sort((a, b) => callers(c.g, b.id) - callers(c.g, a.id)).slice(0, 6);
    return ss.length ? { type: 'flashcards', title: 'Key terms', data: { cards: ss.map((n) => ({ front: n.name, back: short(n.doc || '', 110) })) } } : null;
  }),
  w('wiki-map', 'Wiki map', 'docs', 'mindmap', 'Generated wiki pages per subsystem', (c) => {
    const p = wikiPages(c.g, 5);
    return p.length ? { type: 'mindmap', title: 'Repository wiki', data: { center: c.g.repoName, branches: p.slice(0, 4).map((x) => ({ label: short(x.title, 18), items: (x.md.match(/`[^`]+`/g) || []).slice(0, 2).map((s) => short(base(s.replace(/`/g, '')), 16)) })) } } : null;
  }),
  w('packages', 'Most used packages', 'docs', 'hbar', 'Dependencies by importing files', (c) => {
    const p = c.k ? c.k.packages.filter((x) => x.users.length) : [];
    return p.length ? { type: 'hbar', title: 'Most used packages', data: { items: p.slice(0, 7).map((x) => ({ label: short(x.name, 24), value: x.users.length })) } } : null;
  }),

  /* ── Agents & tokens ── */
  w('graph-stats', 'Graph at a glance', 'agent', 'stats', 'Files, symbols, relations, clusters', (c) => ({
    type: 'stats',
    title: `${c.g.repoName} in OpenDevv-Graph`,
    data: { items: [{ label: 'Files', value: String(c.g.stats.files) }, { label: 'Symbols', value: String(c.g.stats.symbols) }, { label: 'Relations', value: String(c.g.stats.edges) }, { label: 'Flows', value: String(c.g.processes.length) }] },
  })),
  w('token-kpi', 'Token savings', 'agent', 'kpi', 'Graph answers vs reading the files', (c) => {
    const b = tokenBenchmark(c.g, c.q ? [c.q] : undefined);
    return { type: 'kpi', title: 'Fewer tokens per answer', data: { value: `${b.avgRatio}×`, delta: `${Math.round(b.fullTokens / 1000)}k tokens in the repo`, label: 'graph answer vs the files it summarises', trend: b.rows.map((r) => r.ratio) } };
  }),
  w('token-bars', 'Tokens per question', 'agent', 'bar', 'Answer tokens vs file tokens', (c) => {
    const b = tokenBenchmark(c.g);
    return { type: 'bar', title: 'Graph answer vs raw files', subtitle: 'thousand tokens', data: { labels: b.rows.map((_, i) => `Q${i + 1}`), values: b.rows.map((r) => Math.round(r.corpusTokens / 100) / 10), unit: 'k' }, note: `Graph answers average ${b.avgRatio}× fewer tokens.` };
  }),
  w('lessons', 'Preferred sources', 'agent', 'ranking', 'Code that answered well before', (c) => {
    const l = lessons(c.repoId);
    const items = [...l.preferred, ...l.tentative].slice(0, 6).map((p) => ({ label: short(NAME(c, p.id), 24), note: c.g.nodes.get(p.id) ? at(c.g.nodes.get(p.id)!) : p.id, score: p.score }));
    return items.length ? { type: 'ranking', title: 'Preferred sources', data: { items } } : { type: 'callout', title: 'Preferred sources', data: { items: [{ k: 'Empty', t: 'Mark answers useful or a dead end; sources need two useful answers to be preferred.' }] } };
  }),
  w('memory', 'Question memory', 'agent', 'stats', 'Questions, outcomes and corrections', (c) => {
    const e = memoryEntries(c.repoId);
    return { type: 'stats', title: 'Question memory', data: { items: [{ label: 'Asked', value: String(e.length) }, { label: 'Useful', value: String(e.filter((x) => x.outcome === 'useful').length) }, { label: 'Dead ends', value: String(e.filter((x) => x.outcome === 'dead_end').length) }, { label: 'Corrected', value: String(e.filter((x) => x.outcome === 'corrected').length) }] } };
  }),
  w('questions', 'Questions to ask', 'agent', 'checklist', 'Suggested from hubs, bridges and flows', (c) => ({
    type: 'checklist',
    title: 'Good questions for this repo',
    data: { items: suggestedQuestions(c.g, 6).map((q) => ({ text: q })) },
  })),
  w('routes', 'Route map', 'agent', 'table', 'HTTP routes, handlers and callers', (c) => {
    const r = routeMap(c.g).data.routes;
    return r.length ? { type: 'table', title: 'Route map', data: { columns: ['Route', 'Handler', 'Called from'], rows: r.slice(0, 8).map((x) => [short(x.name, 26), short(x.handler || 'inline', 18), short(x.consumers.map(base).join(', ') || '—', 26)]) } } : null;
  }),
  w('tools', 'Tool map', 'agent', 'table', 'MCP / RPC / agent tool definitions', (c) => {
    const t = toolMap(c.g, c.k).tools;
    return t.length ? { type: 'table', title: `${t.length} tool definitions`, data: { columns: ['Tool', 'Kind', 'Where'], rows: t.slice(0, 8).map((x) => [short(x.name, 22), x.kind, `${base(x.file)}:${x.line}`]) } } : null;
  }),
  w('repos', 'Indexed repositories', 'agent', 'table', 'The current repository and any others you included', (c) => {
    const gs = [c.g, ...allGraphs().filter(g => g !== c.g)];
    return gs.length ? { type: 'table', title: 'Indexed repositories', data: { columns: ['Repository', 'Files', 'Symbols', 'Built'], rows: gs.map((g) => [short(g.repoName, 24), String(g.stats.files), String(g.stats.symbols), `${g.stats.ms} ms`]) } } : null;
  }),
  w('freshness', 'Index freshness', 'agent', 'gauge', 'Files changed since the graph was built', (c) => {
    const dirty = c.g.dirty ? c.g.dirty.size : 0;
    const fresh = Math.max(0, 100 - pct(dirty, Math.max(1, c.g.stats.files)));
    return { type: 'gauge', title: 'Index freshness', data: { value: fresh, min: 0, max: 100, display: `${fresh}%`, label: dirty ? `${dirty} files changed since indexing` : 'Up to date' } };
  }),
];

/** Affected wrapper used by the answer card for "what else to test". */
export const affectedTests = (c: WCtx, ids: string[]): string[] => affected(c.g, ids).tests;
