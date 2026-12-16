/**
 * askcode/widgets/catalogA.ts: 50 code widgets (architecture, tracing, impact, code health, tests), each built
 * from live OpenDevv-Graph data. See kit.ts for the contract.
 */
import { check, impact, routeMap } from '../../../graph/src/api';
import { godNodes, surprising } from '../../../graph/src/analysis';
import { explain, proofPath, tagCounts, tagOf } from '../../../graph/src/provenance';
import { affected, testsFor } from '../../../graph/src/knowledge';
import { apiImpact } from '../../../graph/src/multi';
import type { Widget, WCtx, VisualSpec } from './kit';
import { at, base, callers, focusNode, focusPair, isSym, isTestFile, pct, safe, short, symbols, testedSet, voiceOf } from './kit';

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

const comms = (c: WCtx) => c.g.communities.filter((x) => x.members.length);
/** The route most of the code base requests (ties: the first one), so request paths show their consumers. */
const busiestRoute = (c: WCtx) => routeMap(c.g).data.routes.slice().sort((a, b) => b.consumers.length - a.consumers.length)[0];

/** The flow the focus takes part in; without detected flows, the longest call chain from the focus (a derived flow). */
const procFor = (c: WCtx, id?: string) => (id ? c.g.processes.find((p) => p.steps.includes(id)) : undefined) || c.g.processes[0] || chainFlow(c, id);

/** Longest CALLS / RENDERS chain (up to 7 steps) from a symbol, shaped like a detected process. */
function chainFlow(c: WCtx, id?: string): { name: string; kind: string; steps: string[]; entry: string } | undefined {
  const start = id && c.g.nodes.has(id) ? id : focusNode(c)?.id;
  if (!start) return undefined;
  const memo = new Map<string, string[]>();
  const walk = (x: string, seen: Set<string>): string[] => {
    if (memo.has(x)) return memo.get(x)!;
    let best: string[] = [];
    if (seen.size < 7)
      for (const e of (c.g.out.get(x) || []).filter((e) => e.type === 'CALLS' || e.type === 'RENDERS').slice(0, 8)) {
        if (seen.has(e.to)) continue;
        const tail = walk(e.to, new Set([...seen, e.to]));
        if (tail.length > best.length) best = tail;
      }
    const out = [x, ...best].slice(0, 7);
    memo.set(x, out);
    return out;
  };
  const steps = walk(start, new Set([start]));
  return steps.length >= 2 ? { name: `${nm(c, steps[0])} → ${nm(c, steps[steps.length - 1])}`, kind: 'call chain', steps, entry: start } : undefined;
}
const nm = (c: WCtx, id: string): string => c.g.nodes.get(id)?.name || base(id);
const langOf = (p: string): string => (p.match(/\.([a-z0-9]+)$/i) || [, 'other'])[1]!.toLowerCase();

export const CATALOG_A: Widget[] = [
  /* ── Architecture ── */
  w('subsystems', 'Subsystems by size', 'arch', 'treemap', 'Every subsystem (cluster) sized by symbols', (c) => {
    const items = comms(c).slice(0, 10).map((x) => ({ label: short(x.label, 22), value: x.members.length }));
    return items.length ? { type: 'treemap', title: 'Subsystems', subtitle: `${c.g.communities.length} clusters · symbols each`, data: { items } } : null;
  }),
  w('subsystem-tree', 'Repository map', 'arch', 'tree', 'Repository → subsystems → key files', (c) => ({
    type: 'tree',
    title: `${c.g.repoName} at a glance`,
    data: { root: { label: c.g.repoName, sub: `${c.g.stats.files} files` }, children: comms(c).slice(0, 4).map((x) => ({ label: short(x.label, 20), children: x.files.slice(0, 3).map((f) => short(base(f), 18)) })) },
  })),
  w('layers', 'Layers', 'arch', 'pyramid', 'Code grouped into UI, application, domain and data layers by path', (c) => {
    const L = [
      ['Interface', /(^|\/)(components?|pages?|views?|ui|app\/(?!api)|screens?)\//i, 'Components and pages'],
      ['Application', /(^|\/)(api|routes?|controllers?|handlers?|server)\//i, 'Routes, handlers, controllers'],
      ['Domain', /(^|\/)(services?|domain|core|lib|engine|models?)\//i, 'Services and business logic'],
      ['Data', /(^|\/)(db|data|store|storage|repositor(y|ies)|schema|migrations?)\//i, 'Storage and schemas'],
    ] as const;
    const files = [...c.g.facts.keys()];
    const levels = L.map(([label, re, text]) => ({ label, text: `${text} · ${files.filter((f) => re.test(f)).length} files` }));
    return { type: 'pyramid', title: 'Layers by path', note: 'Folder-name heuristic: files are counted in every layer they match.', data: { levels } };
  }),
  w('cohesion', 'Most cohesive subsystems', 'arch', 'ranking', 'Clusters whose relations stay inside them', (c) => ({
    type: 'ranking',
    title: 'Subsystem cohesion',
    data: { items: [...comms(c)].sort((a, b) => b.cohesion - a.cohesion).slice(0, 6).map((x) => ({ label: short(x.label, 26), note: `${x.members.length} symbols · ${x.files.length} files`, score: Math.round(x.cohesion * 100) / 10 })) },
  })),
  w('kinds', 'Symbols by kind', 'arch', 'donut', 'Functions, classes, components, routes…', (c) => {
    const m = new Map<string, number>();
    for (const n of symbols(c.g)) m.set(n.kind, (m.get(n.kind) || 0) + 1);
    return { type: 'donut', title: 'What the code is made of', data: { center: { value: String(c.g.stats.symbols), label: 'symbols' }, items: [...m].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })) } };
  }),
  w('languages', 'Files by language', 'arch', 'donut', 'Indexed files by extension', (c) => {
    const m = new Map<string, number>();
    for (const f of c.g.facts.keys()) m.set(langOf(f), (m.get(langOf(f)) || 0) + 1);
    return { type: 'donut', title: 'Languages', data: { center: { value: String(c.g.facts.size), label: 'code files' }, items: [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label: '.' + label, value })) } };
  }),
  w('folders', 'Largest folders', 'arch', 'hbar', 'Folders by indexed files', (c) => {
    const m = new Map<string, number>();
    for (const f of c.g.facts.keys()) {
      const d = f.split('/').slice(0, -1).join('/') || '(root)';
      m.set(d, (m.get(d) || 0) + 1);
    }
    return { type: 'hbar', title: 'Largest folders', data: { items: [...m].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([label, value]) => ({ label: short(label, 30), value })) } };
  }),
  w('cluster-mindmap', 'Subsystem mind map', 'arch', 'mindmap', 'The focus subsystem and its key symbols', (c) => {
    const n = focusNode(c);
    const cl = c.g.communities.find((x) => x.id === n?.community) || comms(c)[0];
    if (!cl) return null;
    const byFile = new Map<string, string[]>();
    for (const id of cl.members.slice(0, 60)) {
      const s = c.g.nodes.get(id);
      if (!s) continue;
      const arr = byFile.get(s.file) || [];
      arr.push(s.name);
      byFile.set(s.file, arr);
    }
    return { type: 'mindmap', title: cl.label, data: { center: short(cl.label, 20), branches: [...byFile].slice(0, 4).map(([f, names]) => ({ label: short(base(f), 18), items: names.slice(0, 3).map((x) => short(x, 18)) })) } };
  }),
  w('hubs', 'Key concepts (hubs)', 'arch', 'ranking', 'The most connected symbols everything flows through', (c) => ({
    type: 'ranking',
    title: 'Key concepts',
    subtitle: 'Most connected symbols',
    data: { items: godNodes(c.g, 6).map((h) => ({ label: h.name, note: `${h.at} · ${h.callers} incoming`, score: h.degree })) },
  })),
  w('cluster-compare', 'Subsystems side by side', 'arch', 'compare', 'Top three subsystems compared', (c) => {
    const top = comms(c).slice(0, 3);
    if (top.length < 2) return null;
    const flows = (id: number) => c.g.processes.filter((p) => p.steps.some((s) => c.g.nodes.get(s)?.community === id)).length;
    return { type: 'compare', title: 'Subsystems compared', data: { columns: ['', ...top.map((x) => short(x.label, 16))], rows: [['Symbols', ...top.map((x) => String(x.members.length))], ['Files', ...top.map((x) => String(x.files.length))], ['Cohesion', ...top.map((x) => String(x.cohesion))], ['Flows', ...top.map((x) => String(flows(x.id)))]] } };
  }),

  /* ── Tracing & traversal ── */
  w('proof-path', 'Proof path', 'trace', 'flow', 'How two things connect, hop by hop, with provenance', (c) => {
    const p = focusPair(c);
    if (!p) return null;
    const r = proofPath(c.g, p[0].id, p[1].id);
    if (!r.ok || !r.hops.length) return null;
    const nodes = [{ label: short(p[0].name, 18), note: base(at(p[0])) }, ...r.hops.map((h) => ({ label: short(nm(c, h.to), 18), note: `${h.dir === '→' ? '' : '← '}${h.rel} · ${h.tag === 'EXTRACTED' ? 'extracted' : h.tag.toLowerCase() + ' ' + h.score}` }))];
    return { type: 'flow', title: `${short(p[0].name, 20)} → ${short(p[1].name, 20)}`, subtitle: `${r.hops.length} hops · confidence ${r.confidence} (weakest hop)`, data: { nodes: nodes.slice(0, 8) } };
  }),
  w('call-chain', 'Execution flow', 'trace', 'flow', 'The execution flow the focus takes part in', (c) => {
    const p = procFor(c, focusNode(c)?.id);
    return p ? { type: 'flow', title: p.name, subtitle: `${p.kind} flow · ${p.steps.length} steps`, data: { nodes: p.steps.slice(0, 7).map((id) => ({ label: short(nm(c, id), 18), note: base(c.g.nodes.get(id)?.file || '') })) } } : null;
  }),
  w('request-path', 'Request path', 'trace', 'flow', 'Route → handler → what it calls', (c) => {
    const r = busiestRoute(c);
    if (!r) return null;
    const h = (c.g.out.get(r.id) || []).find((e) => e.type === 'HANDLES')?.to;
    const next = h ? (c.g.out.get(h) || []).filter((e) => e.type === 'CALLS').slice(0, 4).map((e) => e.to) : [];
    return { type: 'flow', title: `Path of ${r.name}`, data: { nodes: [{ label: r.name.split(' ')[0], note: r.name.split(' ').slice(1).join(' ') }, ...(h ? [{ label: short(nm(c, h), 18), note: 'handler' }] : []), ...next.map((id) => ({ label: short(nm(c, id), 18), note: base(c.g.nodes.get(id)?.file || '') }))] } };
  }),
  w('trace-steps', 'Flow, step by step', 'trace', 'steps', 'Each step of a flow with its location', (c) => {
    const p = procFor(c, focusNode(c)?.id);
    return p ? { type: 'steps', title: p.name, data: { items: p.steps.slice(0, 6).map((id) => ({ title: short(nm(c, id), 26), text: c.g.nodes.get(id) ? at(c.g.nodes.get(id)!) : id })) } } : null;
  }),
  w('flow-timeline', 'Flow timeline', 'trace', 'timeline', 'A flow read as a sequence of moments', (c) => {
    const p = procFor(c, focusNode(c)?.id);
    return p ? { type: 'timeline', title: p.name, data: { items: p.steps.slice(0, 6).map((id, i) => ({ when: `Step ${i + 1}`, title: nm(c, id), text: c.g.nodes.get(id)?.doc || at(c.g.nodes.get(id)!) })) } } : null;
  }),
  w('callers-tree', 'Who calls this', 'trace', 'tree', 'Callers of the focus, two levels up', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const ups = (id: string) => (c.g.inc.get(id) || []).filter((e) => e.type === 'CALLS' || e.type === 'RENDERS').map((e) => e.from);
    const kids = ups(n.id).slice(0, 4).map((id) => ({ label: short(nm(c, id), 18), children: ups(id).slice(0, 3).map((x) => short(nm(c, x), 16)) }));
    return kids.length ? { type: 'tree', title: `Who calls ${n.name}`, data: { root: { label: short(n.name, 20), sub: base(at(n)) }, children: kids } } : null;
  }),
  w('callees-tree', 'What this calls', 'trace', 'tree', 'Callees of the focus, two levels down', (c) => {
    const downs = (id: string) => (c.g.out.get(id) || []).filter((e) => e.type === 'CALLS' || e.type === 'RENDERS').map((e) => e.to);
    // the first focus symbol that calls anything (the best focus may be a leaf)
    const n = [focusNode(c), ...c.focus.map((id) => c.g.nodes.get(id))].find((x) => x && downs(x.id).length) || null;
    if (!n) return null;
    const kids = downs(n.id).slice(0, 4).map((id) => ({ label: short(nm(c, id), 18), children: downs(id).slice(0, 3).map((x) => short(nm(c, x), 16)) }));
    return kids.length ? { type: 'tree', title: `What ${n.name} calls`, data: { root: { label: short(n.name, 20), sub: base(at(n)) }, children: kids } } : null;
  }),
  w('path-confidence', 'Path confidence', 'trace', 'gauge', 'How certain the proof path is (its weakest hop)', (c) => {
    const p = focusPair(c);
    const r = p ? proofPath(c.g, p[0].id, p[1].id) : null;
    return r && r.ok ? { type: 'gauge', title: 'Proof confidence', data: { value: Math.round(r.confidence * 100), min: 0, max: 100, display: `${Math.round(r.confidence * 100)}%`, label: `${r.hops.length} hops · weakest hop` } } : null;
  }),
  w('neighbour-tags', 'How its links are known', 'trace', 'donut', 'Provenance of the focus connections', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const e = explain(c.g, n.id);
    const m = new Map<string, number>();
    e.connections.forEach((x) => m.set(x.tag, (m.get(x.tag) || 0) + 1));
    return m.size ? { type: 'donut', title: `${n.name}: provenance`, data: { center: { value: String(e.degree), label: 'links' }, items: [...m].map(([label, value]) => ({ label, value })) } } : null;
  }),
  w('entry-points', 'Entry points', 'trace', 'table', 'Where execution starts: routes, handlers, mains, exports', (c) => {
    // one row per entry point: its longest flow
    const best = new Map<string, (typeof c.g.processes)[number]>();
    for (const p of c.g.processes) if (!best.has(p.entry) || best.get(p.entry)!.steps.length < p.steps.length) best.set(p.entry, p);
    const ps = [...best.values()].slice(0, 7);
    return ps.length ? { type: 'table', title: `${best.size} entry point${best.size === 1 ? '' : 's'}`, data: { columns: ['Entry', 'Kind', 'Deepest flow', 'Where'], rows: ps.map((p) => [short(nm(c, p.entry), 22), p.kind, `${p.steps.length} steps`, short(base(c.g.nodes.get(p.entry)?.file || ''), 22)]) } } : null;
  }),

  /* ── Impact ── */
  w('blast-stats', 'Blast radius', 'impact', 'stats', 'What depends on the focus, by depth', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id }).data;
    const d = (k: number) => String(r.byDepth.find((b) => b.depth === k)?.ids.length || 0);
    return { type: 'stats', title: `Changing ${n.name}`, data: { items: [{ label: 'Will break (d1)', value: d(1) }, { label: 'Likely affected (d2)', value: d(2) }, { label: 'Test (d3)', value: d(3) }, { label: 'Risk', value: r.risk }] } };
  }),
  w('blast-rings', 'Reach of a change', 'impact', 'rings', 'Share of files reached at each depth', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id }).data;
    const total = Math.max(1, c.g.facts.size);
    let acc = 0;
    const items = [1, 2, 3].map((k) => {
      const ids = r.byDepth.find((b) => b.depth === k)?.ids || [];
      acc += new Set(ids.map((id) => c.g.nodes.get(id)?.file || id)).size;
      return { label: `Depth ${k}`, value: Math.min(100, pct(acc, total)) };
    });
    return { type: 'rings', title: `${n.name}: share of the repo reached`, data: { items } };
  }),
  w('risk-gauge', 'Change risk', 'impact', 'gauge', 'Risk score for changing the focus', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id }).data;
    return { type: 'gauge', title: `Risk of changing ${short(n.name, 22)}`, data: { value: Math.min(100, Math.round(r.score)), min: 0, max: 100, display: r.risk, label: `${r.files.length} files · ${r.tests.length} tests` } };
  }),
  w('tests-to-run', 'Tests to run', 'impact', 'checklist', 'Test files the change reaches', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = affected(c.g, [n.id]);
    return { type: 'checklist', title: `Tests for a change to ${short(n.name, 22)}`, note: r.tests.length ? '' : 'No test reaches it: add one before changing it.', data: { items: (r.tests.length ? r.tests : ['(none found)']).slice(0, 8).map((t) => ({ text: t })) } };
  }),
  w('affected-files', 'Affected files', 'impact', 'hbar', 'Files reached by the change, by symbols reached', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = affected(c.g, [n.id]);
    const m = new Map<string, number>();
    r.symbols.forEach((id) => {
      const f = c.g.nodes.get(id)?.file || '';
      m.set(f, (m.get(f) || 0) + 1);
    });
    const items = [...m].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([f, v]) => ({ label: short(base(f), 26), value: v }));
    return items.length ? { type: 'hbar', title: 'Where the change lands', data: { items } } : null;
  }),
  w('depth-funnel', 'Impact by depth', 'impact', 'funnel', 'Dependents narrowing by depth', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id, maxDepth: 4 }).data;
    const items = r.byDepth.map((b) => ({ label: `Depth ${b.depth}`, value: b.ids.length })).filter((x) => x.value);
    return items.length ? { type: 'funnel', title: `Dependents of ${short(n.name, 24)}`, data: { items } } : null;
  }),
  w('flows-hit', 'Flows affected', 'impact', 'table', 'Execution flows that pass through the focus', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const ps = c.g.processes.filter((p) => p.steps.includes(n.id)).slice(0, 6);
    return ps.length ? { type: 'table', title: `Flows through ${short(n.name, 24)}`, data: { columns: ['Flow', 'Kind', 'Step'], rows: ps.map((p) => [short(p.name, 30), p.kind, `${p.steps.indexOf(n.id) + 1} of ${p.steps.length}`]) } } : null;
  }),
  w('depends-on', 'What it depends on', 'impact', 'tree', 'Downstream: what the focus needs', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id, direction: 'downstream', maxDepth: 2 }).data;
    const d1 = r.byDepth.find((b) => b.depth === 1)?.ids || [];
    return d1.length ? { type: 'tree', title: `${n.name} depends on`, data: { root: { label: short(n.name, 20) }, children: d1.slice(0, 4).map((id) => ({ label: short(nm(c, id), 18), children: (c.g.out.get(id) || []).filter((e) => e.type === 'CALLS').slice(0, 2).map((e) => short(nm(c, e.to), 16)) })) } } : null;
  }),
  w('change-callout', 'Before you change it', 'impact', 'callout', 'Will break, likely affected, retest', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = impact(c.g, { target: n.id }).data;
    const names = (k: number) => (r.byDepth.find((b) => b.depth === k)?.ids || []).slice(0, 3).map((id) => nm(c, id)).join(', ') || 'nothing';
    return { type: 'callout', title: `Changing ${n.name}`, data: { items: [{ k: 'Will break', t: names(1) }, { k: 'Likely affected', t: names(2) }, { k: 'Retest', t: r.tests.slice(0, 3).map(base).join(', ') || 'no test reaches it' }] } };
  }),
  w('api-impact', 'API change impact', 'impact', 'flow', 'Route → handler → consumers', (c) => {
    const r = busiestRoute(c);
    if (!r) return null;
    const a = apiImpact(c.g, r.name).data;
    return { type: 'flow', title: `Changing ${a.route}`, data: { nodes: [...a.consumers.slice(0, 3).map((f) => ({ label: short(base(f), 16), note: 'consumer' })), { label: a.route.split(' ')[0], note: a.route.split(' ').slice(1).join(' ') }, ...(a.handler ? [{ label: short(nm(c, a.handler), 16), note: 'handler' }] : []), ...a.reach.slice(0, 2).map((id) => ({ label: short(nm(c, id), 16), note: 'reached' }))] } };
  }),

  /* ── Code health ── */
  w('hotspots', 'Hotspots', 'quality', 'hbar', 'Most called symbols', (c) => ({
    type: 'hbar',
    title: 'Hotspots',
    subtitle: 'Callers per symbol',
    data: { items: symbols(c.g).map((n) => ({ label: short(n.name, 26), value: callers(c.g, n.id) })).sort((a, b) => b.value - a.value).slice(0, 7) },
  })),
  w('cycles', 'Import cycles', 'quality', 'checklist', 'Files that import each other in a loop', (c) => {
    const cy = check(c.g).data.cycles;
    return { type: 'checklist', title: `${cy.length} import cycle${cy.length === 1 ? '' : 's'}`, data: { items: (cy.length ? cy.slice(0, 6).map((x) => ({ text: x.slice(0, 4).map(base).join(' → ') })) : [{ text: 'No import cycles', done: true }]) } };
  }),
  w('orphans', 'Orphan files', 'quality', 'table', 'Files nothing imports and that import nothing', (c) => {
    const o = check(c.g).data.orphans;
    return { type: 'table', title: `${o.length} orphan file${o.length === 1 ? '' : 's'}`, data: { columns: ['File', 'Lines'], rows: (o.length ? o : ['none']).slice(0, 8).map((f) => [short(f, 40), String(c.g.facts.get(f)?.loc || '')]) } };
  }),
  w('unresolved', 'Unresolved calls', 'quality', 'kpi', 'Calls the graph could not resolve', (c) => {
    const d = check(c.g).data;
    return { type: 'kpi', title: 'Unresolved and ambiguous calls', data: { value: String(d.unresolved), delta: `${d.ambiguous} ambiguous`, label: 'calls to code outside the repository or dynamic dispatch' } };
  }),
  w('provenance', 'Provenance of relations', 'quality', 'donut', 'EXTRACTED vs INFERRED vs AMBIGUOUS', (c) => {
    const t = tagCounts(c.g);
    return { type: 'donut', title: 'How relations are known', data: { center: { value: String(c.g.edges.length), label: 'relations' }, items: [{ label: 'Extracted', value: t.EXTRACTED }, { label: 'Inferred', value: t.INFERRED }, { label: 'Ambiguous', value: t.AMBIGUOUS }] } };
  }),
  w('size-vs-callers', 'Size vs use', 'quality', 'scatter', 'Files by lines and incoming relations', (c) => {
    const pts = [...c.g.facts.values()].filter((f) => !f.isTest).map((f) => ({ x: f.loc, y: (c.g.inc.get(f.path) || []).length, label: short(base(f.path), 16) })).sort((a, b) => b.x * (b.y + 1) - a.x * (a.y + 1)).slice(0, 12);
    if (pts[0]) (pts[0] as any).highlight = true;
    return pts.length ? { type: 'scatter', title: 'Big and busy files', data: { xLabel: 'Lines', yLabel: 'Importers', points: pts } } : null;
  }),
  w('largest-files', 'Largest files', 'quality', 'ranking', 'Files by lines of code', (c) => ({
    type: 'ranking',
    title: 'Largest files',
    data: { items: [...c.g.facts.values()].sort((a, b) => b.loc - a.loc).slice(0, 6).map((f) => ({ label: short(base(f.path), 26), note: f.path, score: f.loc })) },
  })),
  w('fan-matrix', 'Fan-in vs fan-out', 'quality', 'matrix', 'Hubs, leaves, orchestrators and loners', (c) => {
    const ss = symbols(c.g);
    const fin = (id: string) => callers(c.g, id);
    const fout = (id: string) => (c.g.out.get(id) || []).filter((e) => e.type === 'CALLS').length;
    const top = ss.map((n) => ({ n, i: fin(n.id), o: fout(n.id) })).sort((a, b) => b.i + b.o - (a.i + a.o)).slice(0, 8);
    const mi = Math.max(1, ...top.map((t) => t.i));
    const mo = Math.max(1, ...top.map((t) => t.o));
    return top.length ? { type: 'matrix', title: 'Fan-in vs fan-out', data: { x: 'Calls out', y: 'Called by', quadrants: ['Hubs', 'Core', 'Leaves', 'Orchestrators'], items: top.map((t) => ({ label: short(t.n.name, 16), x: Math.min(0.95, t.o / mo), y: Math.min(0.95, t.i / mi) })) } } : null;
  }),
  w('unused-exports', 'Unused exports', 'quality', 'table', 'Exported symbols nothing calls', (c) => {
    const u = symbols(c.g).filter((n) => n.exported && !callers(c.g, n.id) && !(c.g.inc.get(n.id) || []).some((e) => e.type === 'HANDLES' || e.type === 'EXTENDS' || e.type === 'IMPLEMENTS') && !isTestFile(c.g, n.file));
    return { type: 'table', title: `${u.length} exported symbol${u.length === 1 ? '' : 's'} with no caller in this repo`, note: 'Public APIs and dynamic imports can still use them.', data: { columns: ['Symbol', 'Where'], rows: u.slice(0, 8).map((n) => [short(n.name, 26), short(at(n), 34)]) } };
  }),
  w('health', 'Health scorecard', 'quality', 'scorecard', 'Cohesion, resolution, tests, cycles, orphans', (c) => {
    const d = check(c.g).data;
    const t = tagCounts(c.g);
    const ss = symbols(c.g).length || 1;
    const tested = testedSet(c.g).size;
    const coh = c.g.communities.length ? c.g.communities.reduce((s, x) => s + x.cohesion, 0) / c.g.communities.length : 0;
    const sc = (v: number) => Math.max(0, Math.min(10, Math.round(v * 10) / 1));
    return { type: 'scorecard', title: 'Code health', data: { max: 10, items: [{ label: 'Cohesion', score: sc(coh) }, { label: 'Resolved relations', score: sc((t.EXTRACTED + t.INFERRED) / Math.max(1, c.g.edges.length)) }, { label: 'Test reach', score: sc(tested / ss) }, { label: 'No cycles', score: d.cycles.length ? Math.max(0, 10 - d.cycles.length * 2) : 10 }, { label: 'No orphans', score: Math.max(0, 10 - Math.round(d.orphans.length / Math.max(1, c.g.facts.size) * 40)) }] } };
  }),

  /* ── Tests ── */
  w('test-reach', 'Test reach', 'tests', 'progress', 'Share of symbols some test reaches', (c) => {
    const ss = symbols(c.g).filter((n) => !isTestFile(c.g, n.file)).length;
    const t = [...testedSet(c.g)].filter((id) => !isTestFile(c.g, c.g.nodes.get(id)?.file || '')).length;
    return { type: 'progress', title: 'Symbols reached by tests', data: { value: t, target: Math.max(1, ss), unit: '', label: `${pct(t, ss)}% of ${ss} symbols (static estimate: tests were not run)`, milestones: [{ at: Math.round(ss * 0.5), label: '50%' }, { at: Math.round(ss * 0.8), label: '80%' }] } };
  }),
  w('untested-hotspots', 'Untested hotspots', 'tests', 'ranking', 'Busy symbols no test reaches', (c) => {
    const T = testedSet(c.g);
    const items = symbols(c.g).filter((n) => !T.has(n.id) && !isTestFile(c.g, n.file)).map((n) => ({ label: short(n.name, 26), note: at(n), score: callers(c.g, n.id) })).sort((a, b) => b.score - a.score).slice(0, 6);
    return items.length ? { type: 'ranking', title: 'Untested hotspots', data: { items } } : null;
  }),
  w('tests-for', 'Tests for the focus', 'tests', 'checklist', 'Test files that reach the focus', (c) => {
    const n = focusNode(c);
    if (!n) return null;
    const r = testsFor(c.g, n.id);
    return { type: 'checklist', title: `Tests for ${short(n.name, 24)}`, data: { items: (r.tests.length ? r.tests.map((t) => ({ text: t, done: true })) : [{ text: 'No test reaches it' }]).slice(0, 8) } };
  }),
  w('test-files', 'Test files by subjects', 'tests', 'hbar', 'Which test files cover the most', (c) => {
    const m = new Map<string, number>();
    for (const e of c.g.edges) if (e.type === 'TESTS') m.set(e.from, (m.get(e.from) || 0) + 1);
    const items = [...m].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([f, v]) => ({ label: short(base(f), 26), value: v }));
    return items.length ? { type: 'hbar', title: 'Test files', subtitle: 'Subjects each covers', data: { items } } : null;
  }),
  w('tested-by-subsystem', 'Tested vs untested by subsystem', 'tests', 'stackcols', 'Per cluster', (c) => {
    const T = testedSet(c.g);
    const top = comms(c).slice(0, 6);
    return top.length ? { type: 'stackcols', title: 'Test reach by subsystem', data: { labels: top.map((x) => short(x.label, 10)), series: [{ name: 'Reached', values: top.map((x) => x.members.filter((id) => T.has(id)).length) }, { name: 'Not reached', values: top.map((x) => x.members.filter((id) => !T.has(id)).length) }] } } : null;
  }),
  w('test-map', 'Test map', 'tests', 'tree', 'Test files and what they cover', (c) => {
    const m = new Map<string, string[]>();
    for (const e of c.g.edges) if (e.type === 'TESTS') m.set(e.from, [...(m.get(e.from) || []), e.to]);
    const kids = [...m].slice(0, 4).map(([t, subj]) => ({ label: short(base(t), 18), children: subj.slice(0, 3).map((s) => short(base(nm(c, s)), 16)) }));
    return kids.length ? { type: 'tree', title: 'What the tests cover', data: { root: { label: 'Tests', sub: `${m.size} files` }, children: kids } } : null;
  }),
  w('coverage-heat', 'Test reach heatmap', 'tests', 'heatmap', 'Subsystems × symbol kinds', (c) => {
    const T = testedSet(c.g);
    const kinds = ['Function', 'Method', 'Class', 'Component'];
    const top = comms(c).slice(0, 6);
    if (!top.length) return null;
    const values = top.map((x) => kinds.map((k) => {
      const ms = x.members.filter((id) => c.g.nodes.get(id)?.kind === k);
      return ms.length ? Math.round((ms.filter((id) => T.has(id)).length / ms.length) * 10) / 10 : 0;
    }));
    return { type: 'heatmap', title: 'Where tests reach', data: { rows: top.map((x) => short(x.label, 14)), cols: kinds, values, legend: ['None', 'All'] } };
  }),
  w('test-gaps', 'Test gaps', 'tests', 'callout', 'Where to add tests first', (c) => {
    const T = testedSet(c.g);
    const un = symbols(c.g).filter((n) => !T.has(n.id) && !isTestFile(c.g, n.file)).sort((a, b) => callers(c.g, b.id) - callers(c.g, a.id));
    const routes = un.filter((n) => n.kind === 'Route');
    return { type: 'callout', title: 'Test gaps', data: { items: [{ k: 'First', t: un[0] ? `${un[0].name} (${at(un[0])}), ${callers(c.g, un[0].id)} callers` : 'Everything busy is reached' }, { k: 'Routes', t: routes.length ? `${routes.length} untested routes, e.g. ${routes[0].name}` : 'Every route is reached' }, { k: 'Then', t: un[1] ? un[1].name : '—' }] } };
  }),
  w('test-kpi', 'Test files', 'tests', 'kpi', 'How many test files the graph found', (c) => {
    const n = [...c.g.facts.values()].filter((f) => f.isTest).length;
    return { type: 'kpi', title: 'Test files', data: { value: String(n), delta: `${pct(n, c.g.facts.size)}% of files`, label: 'found by name and folder conventions' } };
  }),
  w('risk-untested', 'Risky and untested', 'tests', 'matrix', 'Callers vs test reach', (c) => {
    const T = testedSet(c.g);
    const top = symbols(c.g).filter((n) => !isTestFile(c.g, n.file)).map((n) => ({ n, k: callers(c.g, n.id) })).sort((a, b) => b.k - a.k).slice(0, 8);
    const mk = Math.max(1, ...top.map((t) => t.k));
    return top.length ? { type: 'matrix', title: 'Where an untested change hurts', data: { x: 'Tested', y: 'Callers', quadrants: ['Fix first', 'Safe hubs', 'Low risk', 'Fine'], items: top.map((t) => ({ label: short(t.n.name, 14), x: T.has(t.n.id) ? 0.8 : 0.2, y: Math.min(0.95, t.k / mk) })) } } : null;
  }),
];

/** Edge tags for a node pair, used by the answer renderer's proof chips. */
export const edgeTag = (c: WCtx, from: string, to: string): string => {
  const e = (c.g.out.get(from) || []).find((x) => x.to === to) || (c.g.out.get(to) || []).find((x) => x.to === from);
  return e ? tagOf(e).tag : '';
};
export { isSym, surprising };
