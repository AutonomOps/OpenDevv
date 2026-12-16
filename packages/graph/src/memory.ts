/**
 * opendevv-graph/memory.ts
 *
 * Work memory for code questions (knowledge graph query log + `reflect`, rewritten): every answered question is logged
 * with the graph nodes it cited; the user marks answers useful, dead end or corrected. Lessons are scored, not
 * counted: each outcome adds a signed value that decays with a 14-day half-life, and a node becomes a "preferred
 * source" only after two useful answers. Preferred sources feed the hybrid ranking (provenance.ts rrfQuery).
 * Stored per repository in localStorage (`opendevv.graph.memory.<repoId>`, newest 400 entries).
 */
import type { CodeGraph } from './indexer';

export type Outcome = 'useful' | 'dead_end' | 'corrected';
export interface MemoryEntry {
  id: string;
  q: string;
  nodes: string[];
  at: number;
  outcome?: Outcome;
  note?: string;
}

const KEY = (repo: string): string => 'opendevv.graph.memory.' + repo;
const HALF_LIFE = 14 * 24 * 3600 * 1000;

function load(repo: string): MemoryEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(repo)) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function save(repo: string, list: MemoryEntry[]): void {
  try {
    localStorage.setItem(KEY(repo), JSON.stringify(list.slice(-400)));
  } catch {
    /* storage full or unavailable */
  }
}

export function logQuery(repo: string, q: string, nodes: string[]): string {
  const list = load(repo);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  list.push({ id, q: q.slice(0, 400), nodes: [...new Set(nodes)].slice(0, 40), at: Date.now() });
  save(repo, list);
  return id;
}

export function markOutcome(repo: string, id: string, outcome: Outcome, note = ''): void {
  const list = load(repo);
  const e = list.find((x) => x.id === id);
  if (!e) return;
  e.outcome = outcome;
  if (note) e.note = note.slice(0, 600);
  save(repo, list);
}

export function memoryEntries(repo: string): MemoryEntry[] {
  return load(repo);
}

export interface Lessons {
  preferred: { id: string; score: number; useful: number }[];
  tentative: { id: string; score: number }[];
  contested: { id: string; score: number }[];
  deadEnds: { q: string; at: number }[];
  corrections: { q: string; note: string; at: number }[];
}

/** Aggregates outcomes into lessons (deterministic for a given `now`). */
export function lessons(repo: string, now = Date.now()): Lessons {
  const score = new Map<string, { s: number; pos: number; neg: number }>();
  const deadEnds: Lessons['deadEnds'] = [];
  const corrections: Lessons['corrections'] = [];
  for (const e of load(repo)) {
    if (!e.outcome) continue;
    const w = Math.pow(0.5, (now - e.at) / HALF_LIFE);
    const v = e.outcome === 'useful' ? w : -w;
    for (const id of e.nodes) {
      const r = score.get(id) || { s: 0, pos: 0, neg: 0 };
      r.s += v;
      if (v > 0) r.pos++;
      else r.neg++;
      score.set(id, r);
    }
    if (e.outcome === 'dead_end') deadEnds.push({ q: e.q, at: e.at });
    if (e.outcome === 'corrected') corrections.push({ q: e.q, note: e.note || '', at: e.at });
  }
  const preferred: Lessons['preferred'] = [];
  const tentative: Lessons['tentative'] = [];
  const contested: Lessons['contested'] = [];
  for (const [id, r] of [...score].sort((a, b) => b[1].s - a[1].s || a[0].localeCompare(b[0]))) {
    const s = Math.round(r.s * 100) / 100;
    if (r.pos && r.neg) contested.push({ id, score: s });
    else if (r.pos >= 2 && s > 0) preferred.push({ id, score: s, useful: r.pos });
    else if (r.pos === 1 && s > 0) tentative.push({ id, score: s });
  }
  return { preferred, tentative, contested, deadEnds: deadEnds.slice(-20), corrections: corrections.slice(-20) };
}

/** Boosts for the hybrid ranking: preferred sources first, tentative ones lightly. */
export function boostMap(repo: string): Map<string, number> {
  const l = lessons(repo);
  const m = new Map<string, number>();
  l.preferred.forEach((p) => m.set(p.id, 1 + p.score));
  l.tentative.forEach((p) => m.set(p.id, 0.3 + p.score / 2));
  return m;
}

/** LESSONS.md for the repository. */
export function reflectMarkdown(repo: string, g: CodeGraph | null): string {
  const l = lessons(repo);
  const name = (id: string): string => (g && g.nodes.get(id) ? `${g.nodes.get(id)!.name} (${g.nodes.get(id)!.file || id})` : id);
  const L = ['# Lessons from code questions', ''];
  L.push('## Preferred sources', '', ...(l.preferred.length ? l.preferred.slice(0, 20).map((p) => `- ${name(p.id)} · score ${p.score} · useful ${p.useful}×`) : ['None yet: a source needs two useful answers.']));
  L.push('', '## Tentative', '', ...(l.tentative.length ? l.tentative.slice(0, 20).map((p) => `- ${name(p.id)} · ${p.score}`) : ['None.']));
  L.push('', '## Contested (recent outcome wins)', '', ...(l.contested.length ? l.contested.slice(0, 20).map((p) => `- ${name(p.id)} · ${p.score}`) : ['None.']));
  L.push('', '## Known dead ends', '', ...(l.deadEnds.length ? l.deadEnds.map((d) => `- ${d.q}`) : ['None.']));
  L.push('', '## Corrections', '', ...(l.corrections.length ? l.corrections.map((c) => `- ${c.q}${c.note ? ` → ${c.note}` : ''}`) : ['None.']));
  return L.join('\n');
}
