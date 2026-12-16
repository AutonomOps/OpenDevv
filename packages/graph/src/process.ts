/**
 * opendevv-graph/process.ts
 *
 * Execution flows ("processes"): entry points traced along CALLS edges, so a question about a behaviour can be
 * answered with the whole chain at once. Entry candidates, best first: route handlers, main/handler/start functions,
 * event handlers, exported functions nobody in the repo calls, root components. Traces follow calls with confidence
 * ≥ 0.5, depth ≤ 10 and at most 4 callees per step (code graph defaults), with a visit budget per entry.
 */
import type { GraphEdge, GraphNode, Process } from './types';

const CALLABLE = new Set(['Function', 'Method', 'Component', 'Hook']);

export function detectProcesses(nodes: Map<string, GraphNode>, out: Map<string, GraphEdge[]>, inc: Map<string, GraphEdge[]>): Process[] {
  const syms = [...nodes.values()].filter((n) => CALLABLE.has(n.kind));
  // callees per symbol, computed once and sorted best first (confidence, then how much the callee itself calls)
  const callMemo = new Map<string, GraphEdge[]>();
  const calls = (id: string): GraphEdge[] => {
    let c = callMemo.get(id);
    if (!c) {
      c = (out.get(id) || []).filter((e) => e.type === 'CALLS' && e.confidence >= 0.5 && CALLABLE.has(nodes.get(e.to)?.kind || ''));
      callMemo.set(id, c);
    }
    return c;
  };
  const sortedMemo = new Map<string, GraphEdge[]>();
  const sortedCalls = (id: string): GraphEdge[] => {
    let c = sortedMemo.get(id);
    if (!c) {
      c = [...calls(id)].sort((a, b) => b.confidence - a.confidence || calls(b.to).length - calls(a.to).length);
      sortedMemo.set(id, c);
    }
    return c;
  };
  const callers = (id: string): GraphEdge[] => (inc.get(id) || []).filter((e) => e.type === 'CALLS' && !/test|spec/i.test(e.from));
  const isTestFile = (p: string): boolean => /(^|\/)(__tests__|tests?|spec)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$/i.test(p);

  const scored: { id: string; score: number; kind: Process['kind'] }[] = [];
  const handled = new Set<string>();
  for (const n of nodes.values())
    if (n.kind === 'Route') for (const e of out.get(n.id) || []) if (e.type === 'HANDLES') handled.add(e.to);
  for (const n of syms) {
    if (isTestFile(n.file)) continue;
    const outN = calls(n.id).length;
    if (!outN) continue;
    const short = n.name.split('.').pop() || n.name;
    let kind: Process['kind'] | null = null;
    let score = outN;
    if (handled.has(n.id)) {
      kind = 'route';
      score += 100;
    } else if (/^(main|run|start|serve|bootstrap|init|handler|handle|listen|app)$/i.test(short)) {
      kind = 'main';
      score += 60;
    } else if (/^(on|handle)[A-Z]/.test(short)) {
      kind = 'handler';
      score += 30;
    } else if (n.kind === 'Component' && !(inc.get(n.id) || []).some((e) => e.type === 'RENDERS')) {
      kind = 'component';
      score += 20;
    } else if (n.exported && !callers(n.id).length && outN >= 2) {
      kind = 'export';
      score += 10;
    }
    if (kind) scored.push({ id: n.id, score, kind });
  }
  scored.sort((a, b) => b.score - a.score);
  const max = Math.min(300, Math.max(20, Math.round(syms.length / 10)));
  const processes: Process[] = [];
  const keys = new Set<string>();
  for (const entry of scored.slice(0, 200)) {
    if (processes.length >= max) break;
    const traces: string[][] = [];
    const path = [entry.id];
    const onPath = new Set(path);
    let budget = 1500;
    const dfs = (id: string, depth: number): void => {
      if (--budget <= 0 || traces.length >= 6) return;
      const next = sortedCalls(id)
        .filter((e) => !onPath.has(e.to))
        .slice(0, 4);
      if (!next.length || depth >= 10) {
        if (path.length >= 3) traces.push([...path]);
        return;
      }
      for (const e of next) {
        path.push(e.to);
        onPath.add(e.to);
        dfs(e.to, depth + 1);
        onPath.delete(e.to);
        path.pop();
      }
    };
    dfs(entry.id, 1);
    traces.sort((a, b) => b.length - a.length);
    for (const t of traces.slice(0, 3)) {
      const key = t.join('>');
      if (keys.has(key) || [...keys].some((k) => k.startsWith(key))) continue;
      keys.add(key);
      const first = nodes.get(t[0])!;
      const last = nodes.get(t[t.length - 1])!;
      processes.push({ id: 'p' + processes.length, name: `${first.name} → ${last.name}`, entry: t[0], steps: t, kind: entry.kind });
    }
  }
  return processes;
}
