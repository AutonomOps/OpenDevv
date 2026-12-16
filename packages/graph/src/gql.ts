/**
 * opendevv-graph/gql.ts
 *
 * GQL: Cypher-shaped pattern queries over OpenDevv-Graph, with no database (code graph exposes raw Cypher over its graph
 * store; this covers what an agent or a person asks in practice, multi-hop included).
 *
 *   MATCH (a:Function)-[:CALLS]->(b {name:'ensureGraph'}) RETURN a.name, a.file LIMIT 20
 *   MATCH (r:Route)-[:HANDLES]->(h)-[:CALLS*1..3]->(q {name:'query'}) RETURN r.name, h.name
 *   MATCH p = (a {name:'createOrder'})-[:CALLS*]->(b:Function) RETURN p LIMIT 10
 *   MATCH (f:File)<-[:IMPORTS*2]-(g:File) WHERE f.id CONTAINS 'db/' RETURN DISTINCT g.id
 *   MATCH (c:Class)<-[:EXTENDS]-(d) RETURN c.name, count(*) ORDER BY count DESC
 *   MATCH (a)-[:CALLS|RENDERS]-(b:Component) WHERE a.name STARTS WITH 'use' OR a.kind = 'Hook' RETURN a, b
 *
 * Patterns are chains of nodes and relationships. Node labels are node kinds; properties: id, name, kind, file, line,
 * end, community, exported, lang. Relationship types are edge types (`|` for several, none for any); `*` repeats a
 * relationship (`*` = 1..4, `*2`, `*1..3`, `*..5`; at most 6 hops). WHERE joins conditions with AND / OR (AND binds
 * first) and supports =, <>, >, <, >=, <=, CONTAINS, STARTS WITH, ENDS WITH, IN [...], =~ 'regex' and NOT.
 * RETURN takes variables, variable.property, a path variable and count(*); DISTINCT, ORDER BY … [DESC] and LIMIT
 * (default 50, max 500) apply. The search is bounded (200,000 steps) so a broad pattern answers fast and says so.
 */
import type { CodeGraph } from './indexer';
import type { GraphNode } from './types';

interface NodePat {
  v: string;
  label: string;
  props: Record<string, string>;
}
interface RelPat {
  dir: 'out' | 'in' | 'any';
  types: string[];
  min: number;
  max: number;
}
interface Cond {
  not: boolean;
  v: string;
  prop: string;
  op: string;
  val: string;
  list?: string[];
}

const NODE = /^\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z]+))?\s*(\{[^}]*\})?\s*\)/;
const REL = /^(<)?-\s*(?:\[\s*(?:[A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_|]*))?\s*(\*\s*(\d*)\s*(?:\.\.\s*(\d*))?)?\s*\])?\s*-(>)?/;
const MAX_STEPS = 200_000;

function parseNode(s: string): [NodePat, number] | null {
  const m = s.match(NODE);
  if (!m) return null;
  const props: Record<string, string> = {};
  if (m[3]) for (const p of m[3].slice(1, -1).matchAll(/(\w+)\s*:\s*(?:'([^']*)'|"([^"]*)"|(-?\d+)|(true|false))/g)) props[p[1]] = p[2] ?? p[3] ?? p[4] ?? p[5];
  return [{ v: m[1] || '', label: m[2] || '', props }, m[0].length];
}

/** Parses "(a)-[:X*1..3]->(b)<-[:Y]-(c)" into nodes and the relationships between them. */
function parseChain(src: string): { nodes: NodePat[]; rels: RelPat[] } | null {
  let s = src.trim();
  const nodes: NodePat[] = [];
  const rels: RelPat[] = [];
  const first = parseNode(s);
  if (!first) return null;
  nodes.push(first[0]);
  s = s.slice(first[1]).trim();
  while (s) {
    const r = s.match(REL);
    if (!r) return null;
    const star = r[3] != null;
    const lo = r[4] ? Number(r[4]) : 1;
    const hi = r[5] ? Number(r[5]) : r[3] && /\.\./.test(r[3]) ? 4 : r[4] ? Number(r[4]) : star ? 4 : 1;
    rels.push({ dir: r[6] && !r[1] ? 'out' : r[1] && !r[6] ? 'in' : 'any', types: (r[2] || '').toUpperCase().split('|').filter(Boolean), min: Math.max(star ? 0 : 1, Math.min(lo, 6)), max: Math.max(1, Math.min(hi, 6)) });
    s = s.slice(r[0].length).trim();
    const n = parseNode(s);
    if (!n) return null;
    nodes.push(n[0]);
    s = s.slice(n[1]).trim();
  }
  return { nodes, rels };
}

const prop = (n: GraphNode, p: string): string => {
  const v = (n as any)[p];
  return v == null ? '' : String(v);
};
const matchNode = (n: GraphNode, pat: NodePat): boolean => (!pat.label || n.kind.toLowerCase() === pat.label.toLowerCase()) && Object.entries(pat.props).every(([k, v]) => prop(n, k) === v);

function evalCond(n: GraphNode, c: Cond): boolean {
  const a = prop(n, c.prop);
  const al = a.toLowerCase();
  const bl = c.val.toLowerCase();
  let r = false;
  switch (c.op) {
    case '=':
      r = a === c.val;
      break;
    case '<>':
      r = a !== c.val;
      break;
    case 'CONTAINS':
      r = al.includes(bl);
      break;
    case 'STARTS WITH':
      r = al.startsWith(bl);
      break;
    case 'ENDS WITH':
      r = al.endsWith(bl);
      break;
    case '>':
      r = Number(a) > Number(c.val);
      break;
    case '<':
      r = Number(a) < Number(c.val);
      break;
    case '>=':
      r = Number(a) >= Number(c.val);
      break;
    case '<=':
      r = Number(a) <= Number(c.val);
      break;
    case 'IN':
      r = (c.list || []).includes(a);
      break;
    case '=~':
      try {
        r = new RegExp(c.val, 'i').test(a);
      } catch {
        r = false;
      }
      break;
  }
  return c.not ? !r : r;
}

function parseWhere(s: string): Cond[][] | string {
  const ors: Cond[][] = [];
  for (const orPart of s.split(/\s+OR\s+/i)) {
    const ands: Cond[] = [];
    for (const part0 of orPart.split(/\s+AND\s+/i)) {
      let part = part0.trim().replace(/^\((.*)\)$/, '$1');
      const not = /^NOT\s+/i.test(part);
      if (not) part = part.replace(/^NOT\s+/i, '');
      const inm = part.match(/^(\w+)\.(\w+)\s+IN\s+\[(.*)\]$/i);
      if (inm) {
        ands.push({ not, v: inm[1], prop: inm[2], op: 'IN', val: '', list: [...inm[3].matchAll(/'([^']*)'|"([^"]*)"|(-?\d+)/g)].map((x) => x[1] ?? x[2] ?? x[3]) });
        continue;
      }
      const c = part.match(/^(\w+)\.(\w+)\s*(=~|<>|>=|<=|=|>|<|CONTAINS|STARTS WITH|ENDS WITH)\s*(?:'([^']*)'|"([^"]*)"|(-?\d+(?:\.\d+)?)|(true|false))$/i);
      if (!c) return `could not read the condition "${part0.trim()}".`;
      ands.push({ not, v: c[1], prop: c[2], op: c[3].toUpperCase(), val: c[4] ?? c[5] ?? c[6] ?? c[7] });
    }
    ors.push(ands);
  }
  return ors;
}

export interface GqlResult {
  ok: boolean;
  columns: string[];
  rows: string[][];
  ids: string[];
  text: string;
  /** True when the step budget ran out before every match was found. */
  partial?: boolean;
}

type Row = { nodes: GraphNode[]; path: GraphNode[] };

export function gql(g: CodeGraph, q: string): GqlResult {
  const fail = (why: string): GqlResult => ({ ok: false, columns: [], rows: [], ids: [], text: `GQL: ${why}\nExample: MATCH (r:Route)-[:HANDLES]->(h)-[:CALLS*1..3]->(q {name:'query'}) RETURN r.name, h.name LIMIT 20` });
  const src = q.replace(/\s+/g, ' ').trim().replace(/;$/, '');
  const m = src.match(/^MATCH\s+(?:([A-Za-z_]\w*)\s*=\s*)?(.+?)(?:\s+WHERE\s+(.+?))?\s+RETURN\s+(DISTINCT\s+)?(.+?)(?:\s+ORDER BY\s+(.+?)(\s+DESC|\s+ASC)?)?(?:\s+LIMIT\s+(\d+))?$/i);
  if (!m) return fail('expected MATCH … [WHERE …] RETURN … [ORDER BY …] [LIMIT n].');
  const pathVar = m[1] || '';
  const chain = parseChain(m[2]);
  if (!chain) return fail('could not read the pattern.');
  const where = m[3] ? parseWhere(m[3]) : [];
  if (typeof where === 'string') return fail(where);
  const limit = Math.min(500, Number(m[8] || 50));
  const vars = chain.nodes.map((n, i) => n.v || `_${i}`);
  const condsOf = (v: string): Cond[][] => (where as Cond[][]).map((and) => and.filter((c) => c.v === v));
  // a node passes its own conditions when some OR-branch holds for every condition on it (cross-variable OR is
  // approximated per variable, which is exact for the common single-variable OR)
  const okFor = (i: number, n: GraphNode): boolean => {
    if (!matchNode(n, chain.nodes[i])) return false;
    const branches = condsOf(vars[i]);
    if (!branches.length || branches.every((b) => !b.length)) return true;
    return branches.some((b) => b.every((c) => evalCond(n, c)));
  };
  let steps = 0;
  const rows: Row[] = [];
  const want = /count\s*\(/i.test(m[5]) || m[6] ? 5000 : limit * 4;
  const neighbours = (id: string, r: RelPat): string[] => {
    const out: string[] = [];
    if (r.dir !== 'in') for (const e of g.out.get(id) || []) if (!r.types.length || r.types.includes(e.type)) out.push(e.to);
    if (r.dir !== 'out') for (const e of g.inc.get(id) || []) if (!r.types.length || r.types.includes(e.type)) out.push(e.from);
    return out;
  };
  const walk = (i: number, at: GraphNode, bound: GraphNode[], path: GraphNode[]): void => {
    if (rows.length >= want || steps > MAX_STEPS) return;
    if (i === chain.rels.length) {
      rows.push({ nodes: bound, path });
      return;
    }
    const r = chain.rels[i];
    // breadth-first over 1..max hops; each node is reached once per relationship (shortest hop count)
    let frontier: { id: string; trail: GraphNode[] }[] = [{ id: at.id, trail: [] }];
    const seen = new Set([at.id]);
    if (r.min === 0 && okFor(i + 1, at)) walk(i + 1, at, [...bound, at], path);
    for (let hop = 1; hop <= r.max && frontier.length; hop++) {
      const next: { id: string; trail: GraphNode[] }[] = [];
      for (const f of frontier) {
        for (const o of neighbours(f.id, r)) {
          if (++steps > MAX_STEPS) return;
          if (seen.has(o)) continue;
          seen.add(o);
          const n = g.nodes.get(o);
          if (!n) continue;
          const trail = [...f.trail, n];
          next.push({ id: o, trail });
          if (hop >= r.min && okFor(i + 1, n)) walk(i + 1, n, [...bound, n], [...path, ...trail]);
          if (rows.length >= want) return;
        }
      }
      frontier = next;
    }
  };
  for (const n of g.nodes.values()) {
    if (rows.length >= want || steps > MAX_STEPS) break;
    steps++;
    if (!okFor(0, n)) continue;
    walk(0, n, [n], [n]);
  }
  // RETURN, aggregation, ordering
  const cols = m[5].split(',').map((s) => s.trim()).filter(Boolean);
  const isCount = (c: string) => /^count\s*\(/i.test(c);
  const cell = (r: Row, col: string): string => {
    if (col === pathVar && pathVar) return r.path.map((n) => n.name).join(' → ');
    const [v, p] = col.split('.');
    const i = vars.indexOf(v);
    const n = i >= 0 ? r.nodes[i] : null;
    if (!n) return '';
    return p ? prop(n, p) : n.line ? `${n.name} (${n.file}:${n.line})` : n.name;
  };
  let table: string[][];
  const keyCols = cols.filter((c) => !isCount(c));
  if (cols.some(isCount)) {
    const groups = new Map<string, { vals: string[]; n: number }>();
    for (const r of rows) {
      const vals = keyCols.map((c) => cell(r, c));
      const k = vals.join('\u0000');
      const gg = groups.get(k) || { vals, n: 0 };
      gg.n++;
      groups.set(k, gg);
    }
    table = [...groups.values()].map((gg) => cols.map((c) => (isCount(c) ? String(gg.n) : gg.vals[keyCols.indexOf(c)])));
  } else table = rows.map((r) => cols.map((c) => cell(r, c)));
  if (m[4]) {
    const seenRow = new Set<string>();
    table = table.filter((r) => {
      const k = r.join('\u0000');
      return seenRow.has(k) ? false : (seenRow.add(k), true);
    });
  }
  if (m[6]) {
    const by = m[6].trim();
    const ci = cols.findIndex((c) => c === by || (isCount(c) && /^count/i.test(by)));
    if (ci >= 0) {
      const desc = /DESC/i.test(m[7] || '');
      table.sort((x, y) => {
        const a = x[ci];
        const b = y[ci];
        const na = Number(a);
        const nb = Number(b);
        const d = isFinite(na) && isFinite(nb) && a !== '' && b !== '' ? na - nb : a.localeCompare(b);
        return desc ? -d : d;
      });
    }
  }
  table = table.slice(0, limit);
  const ids = [...new Set(rows.slice(0, limit).flatMap((r) => [...r.nodes, ...r.path].map((n) => n.id)))];
  const partial = steps > MAX_STEPS;
  const text = [`GQL: ${table.length} row${table.length === 1 ? '' : 's'}${table.length >= limit ? ` (limit ${limit})` : ''}${partial ? ' · search budget reached, results may be incomplete' : ''}`, cols.join(' | '), ...table.slice(0, 60).map((r) => r.join(' | '))].join('\n');
  return { ok: true, columns: cols, rows: table, ids, text, partial };
}
