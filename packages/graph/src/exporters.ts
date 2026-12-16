/**
 * opendevv-graph/exporters.ts
 *
 * The graph in formats other tools read: node-link JSON (NetworkX / knowledge graph `graph.json` shape, with provenance on
 * every edge), GraphML (Gephi, yEd, Cytoscape), a Mermaid subsystem map, and a Cypher script for Neo4j.
 */
import type { CodeGraph } from './indexer';
import { edgeLine, tagOf } from './provenance';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toNodeLink(g: CodeGraph): string {
  const nodes = [...g.nodes.values()].map((n) => ({ id: n.id, label: n.name, kind: n.kind, source_file: n.file || n.id, line: n.line, community: n.community ?? null, exported: n.exported }));
  const links = g.edges.map((e) => {
    const t = tagOf(e);
    const at = edgeLine(g, e);
    return { source: e.from, target: e.to, relation: e.type.toLowerCase(), confidence: t.tag, confidence_score: t.score, reason: e.reason, source_location: at.line ? `${at.file}:${at.line}` : at.file };
  });
  return JSON.stringify({ directed: true, multigraph: false, graph: { name: g.repoName, generator: 'OpenDevv-Graph', schema_version: 1, built_at: new Date(g.builtAt || Date.now()).toISOString() }, nodes, links }, null, 1);
}

export function toGraphML(g: CodeGraph): string {
  const L = ['<?xml version="1.0" encoding="UTF-8"?>', '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">'];
  for (const [k, f, t] of [['kind', 'node', 'string'], ['label', 'node', 'string'], ['file', 'node', 'string'], ['community', 'node', 'int'], ['relation', 'edge', 'string'], ['tag', 'edge', 'string'], ['score', 'edge', 'double']])
    L.push(`  <key id="${k}" for="${f}" attr.name="${k}" attr.type="${t}"/>`);
  L.push(`  <graph id="${esc(g.repoName)}" edgedefault="directed">`);
  for (const n of g.nodes.values()) L.push(`    <node id="${esc(n.id)}"><data key="kind">${n.kind}</data><data key="label">${esc(n.name)}</data><data key="file">${esc(n.file)}</data><data key="community">${n.community ?? -1}</data></node>`);
  g.edges.forEach((e, i) => {
    const t = tagOf(e);
    L.push(`    <edge id="e${i}" source="${esc(e.from)}" target="${esc(e.to)}"><data key="relation">${e.type}</data><data key="tag">${t.tag}</data><data key="score">${t.score}</data></edge>`);
  });
  L.push('  </graph>', '</graphml>');
  return L.join('\n');
}

/** Subsystem map: the largest clusters and the relations between them. */
export function toMermaid(g: CodeGraph, maxClusters = 14): string {
  const top = g.communities.slice(0, maxClusters);
  const ids = new Set(top.map((c) => c.id));
  const count = new Map<string, number>();
  for (const e of g.edges) {
    const a = g.nodes.get(e.from)?.community;
    const b = g.nodes.get(e.to)?.community;
    if (a == null || b == null || a === b || !ids.has(a) || !ids.has(b)) continue;
    const k = `${a}>${b}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const L = ['flowchart LR'];
  top.forEach((c) => L.push(`  C${c.id}["${c.label.replace(/"/g, "'")}<br/>${c.members.length} symbols"]`));
  [...count].sort((x, y) => y[1] - x[1]).slice(0, 40).forEach(([k, n]) => {
    const [a, b] = k.split('>');
    L.push(`  C${a} -->|${n}| C${b}`);
  });
  return L.join('\n');
}

export function toCypher(g: CodeGraph, max = 20000): string {
  const q = (s: string): string => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  const L = ['// OpenDevv-Graph export for Neo4j. Run in cypher-shell or Neo4j Browser.', 'CREATE CONSTRAINT IF NOT EXISTS FOR (n:Code) REQUIRE n.id IS UNIQUE;'];
  let k = 0;
  for (const n of g.nodes.values()) {
    if (k++ > max) break;
    L.push(`MERGE (n:Code:${n.kind} {id: ${q(n.id)}}) SET n.name = ${q(n.name)}, n.file = ${q(n.file)}, n.line = ${n.line}, n.community = ${n.community ?? -1};`);
  }
  k = 0;
  for (const e of g.edges) {
    if (k++ > max) break;
    const t = tagOf(e);
    L.push(`MATCH (a:Code {id: ${q(e.from)}}), (b:Code {id: ${q(e.to)}}) MERGE (a)-[r:${e.type}]->(b) SET r.tag = '${t.tag}', r.score = ${t.score};`);
  }
  return L.join('\n');
}
