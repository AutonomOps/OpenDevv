/**
 * askcode/retrieve.ts
 *
 * The evidence pack for one question: what the graph says before any model is asked.
 *   1. the scoped subgraph (RRF of text, names, paths, PageRank and learned boosts)
 *   2. a proof path when the question names two things ("how does A reach B")
 *   3. the node card of the top match and, for change questions, its blast radius
 *   4. numbered source snippets [S1]… with path:line, so the answer can cite them
 * Everything here is deterministic and cheap; the model only writes prose over it.
 */
import type { CodeGraph } from '../../graph/src/indexer';
import type { Knowledge } from '../../graph/src/knowledge';
import { findSymbols, impact } from '../../graph/src/api';
import { explain, proofPath, subgraph, type Proof } from '../../graph/src/provenance';
import { boostMap } from '../../graph/src/memory';
import { affected } from '../../graph/src/knowledge';
import { namedFiles } from '../../graph/src/lookup';

export interface Evidence {
  n: number;
  id: string;
  name: string;
  kind: string;
  at: string;
  file: string;
  line: number;
  snippet: string;
}
export interface Pack {
  focus: string[];
  lit: string[];
  evidence: Evidence[];
  proof: Proof | null;
  intent: 'impact' | 'trace' | 'explain' | 'overview' | 'tests' | 'security' | 'review';
  text: string;
  ms: number;
}

const intentOf = (q: string): Pack['intent'] => {
  const s = q.toLowerCase();
  if (/break|impact|change|refactor|rename|risk|blast|safe to/.test(s)) return 'impact';
  if (/path|connect|between|reach|trace|flow|request|call chain|how does .* get/.test(s)) return 'trace';
  if (/test|coverage/.test(s)) return 'tests';
  if (/secur|inject|xss|taint|secret|vuln/.test(s)) return 'security';
  if (/review|pull request|\bpr\b|merge|diff/.test(s)) return 'review';
  if (/architect|overview|structure|subsystem|organi[sz]ed|layers|modules/.test(s)) return 'overview';
  return 'explain';
};

/** Identifiers written in the question (camelCase, snake_case, dotted, PascalCase, path#name). */
const identifiers = (q: string): string[] => [...new Set((q.match(/[A-Za-z_$][\w$]*(?:[.#][A-Za-z_$][\w$]*)*/g) || []).filter((w) => w.length > 2 && (/[a-z][A-Z]|_|\.|#/.test(w) || /^[A-Z][a-z]+[A-Z]?/.test(w))))];

export function retrieve(g: CodeGraph, k: Knowledge | null, q: string, repoId: string): Pack {
  const t0 = performance.now();
  const intent = intentOf(q);
  const boost = boostMap(repoId);
  const seedFiles = namedFiles(g, q);
  const sg = subgraph(g, q, { limit: 16, boost, seedFiles });
  // names written in the question win over ranked guesses
  const named: string[] = [];
  for (const w of identifiers(q)) for (const n of findSymbols(g, w, 1)) if (!named.includes(n.id)) named.push(n.id);
  const focus = [...new Set([...named, ...seedFiles, ...sg.seeds])].filter((id) => g.nodes.has(id)).slice(0, 14);
  let proof: Proof | null = null;
  const syms = focus.filter((id) => {
    const n = g.nodes.get(id);
    return n && n.kind !== 'File' && n.kind !== 'Folder';
  });
  if (named.length >= 2 || (intent === 'trace' && syms.length >= 2)) {
    const a = named[0] || syms[0];
    const b = named[1] || syms.find((x) => x !== a) || syms[1];
    if (a && b) proof = proofPath(g, a, b);
  }
  const evidence: Evidence[] = [];
  for (const id of [...syms, ...focus.filter((x) => !syms.includes(x))]) {
    if (evidence.length >= 7) break;
    const n = g.nodes.get(id)!;
    const file = n.kind === 'File' ? n.id : n.file;
    const text = k ? k.texts.get(file) : undefined;
    let snippet = '';
    if (text) {
      const ls = text.split('\n');
      const a = Math.max(1, n.line || 1);
      const b = n.kind === 'File' ? Math.min(ls.length, 40) : Math.min(n.end || a + 20, a + 28);
      snippet = ls.slice(a - 1, b).join('\n');
    } else snippet = [n.sig, n.doc].filter(Boolean).join('\n');
    evidence.push({ n: evidence.length + 1, id, name: n.name, kind: n.kind, at: n.line ? `${file}:${n.line}` : file, file, line: n.line || 1, snippet: snippet.slice(0, 2400) });
  }
  const L: string[] = [];
  L.push(`Repository: ${g.repoName} (${g.stats.files} files, ${g.stats.symbols} symbols, ${g.stats.edges} relations)`);
  if (proof && proof.ok) L.push('', '## Proof path (from OpenDevv-Graph)', proof.text);
  if (syms[0]) L.push('', '## Node card', explain(g, syms[0], 18).text);
  if (intent === 'impact') {
    // blast radius for each named symbol (the question may name several), else the top match
    const targets = (named.length ? named : syms.slice(0, 1)).filter((id) => g.nodes.get(id)?.kind !== 'File').slice(0, 3);
    for (const t of targets) L.push('', `## Blast radius of ${g.nodes.get(t)!.name}`, impact(g, { target: t, maxChars: 1600 }).text);
  }
  if (intent === 'tests' && syms[0]) L.push('', '## Tests that reach it', affected(g, [syms[0]]).text);
  L.push('', '## Related part of the graph', sg.text.split('\n').slice(0, 24).join('\n'));
  L.push('', '## Sources');
  evidence.forEach((e) => L.push(`[S${e.n}] ${e.at} · ${e.name} (${e.kind})\n\`\`\`\n${e.snippet}\n\`\`\``));
  const lit = [...new Set([...focus, ...(proof && proof.ok ? [proof.from, ...proof.hops.map((h) => h.to)] : []), ...sg.ids.slice(0, 40)])];
  return { focus, lit, evidence, proof, intent, text: L.join('\n').slice(0, 26000), ms: Math.round(performance.now() - t0) };
}
