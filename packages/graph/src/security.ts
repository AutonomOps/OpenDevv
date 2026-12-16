/**
 * opendevv-graph/security.ts
 *
 * Taint-lite: data-flow findings from untrusted input (sources) to dangerous calls (sinks), inside one function body
 * or across one call into a function whose body hands a parameter to a sink. It is a cheap, explainable subset of
 * code graph PDG taint analysis: every finding names both lines, and a clean result never means "safe".
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';

export interface TaintFinding {
  id: string;
  file: string;
  symbol: string;
  symbolName: string;
  source: { line: number; text: string };
  sink: { line: number; text: string; kind: string };
  via: string;
  severity: 'high' | 'medium';
  rule: string;
}

export const SOURCES: [RegExp, string][] = [
  [/\b(req|request|ctx\.request)\.(body|query|params|headers|cookies)\b/, 'HTTP request'],
  [/\brequest\.(input|qs|header|param|cookie|all|only|except)\s*\(/, 'HTTP request'],
  [/\bprocess\.argv\b|\bsys\.argv\b/, 'command line'],
  [/\b(location\.(search|hash|href)|document\.cookie|window\.name)\b/, 'URL / cookie'],
  [/\bURLSearchParams\b|\bsearchParams\.get\(/, 'URL query'],
  [/\binput\s*\(|\brequest\.(args|form|json|values|data)\b/, 'user input'],
  [/\bevent\.(data|target\.value)\b|\be\.target\.value\b/, 'DOM event'],
];
export const SINKS: [RegExp, string, 'high' | 'medium'][] = [
  [/\beval\s*\(|\bnew\s+Function\s*\(/, 'code execution', 'high'],
  [/\b(exec|execSync|spawn|spawnSync|execFile)\s*\(|\bos\.system\s*\(|\bsubprocess\.\w+\([^)]*shell\s*=\s*True/, 'command execution', 'high'],
  [/\.innerHTML\s*=|\.outerHTML\s*=|dangerouslySetInnerHTML|document\.write\s*\(|insertAdjacentHTML\s*\(/, 'HTML injection (XSS)', 'high'],
  [/(?:\.|\b)(query|raw|rawQuery|execute|exec|sql)\s*\(\s*(`[^`]*\$\{|"[^"]*"\s*\+|'[^']*'\s*\+|[\w.]+\s*\+)/, 'SQL built from strings', 'high'],
  [/\b(readFile|readFileSync|createReadStream|writeFile|writeFileSync|unlink|open)\s*\(/, 'file path', 'medium'],
  [/\b(fetch|axios\.\w+|http\.get|requests\.(get|post))\s*\(/, 'outbound request (SSRF)', 'medium'],
  [/\bres\.redirect\s*\(|\blocation\.(href|assign|replace)\s*=?\s*\(?/, 'open redirect', 'medium'],
];

const firstMatch = <T extends [RegExp, ...any[]]>(rules: T[], line: string): T | null => rules.find((r) => r[0].test(line)) || null;

/** Scans function bodies for source → sink flows. `files` limits the scan (a review scans only changed files). */
export function taintScan(g: CodeGraph, k: Knowledge, o: { files?: string[]; max?: number } = {}): TaintFinding[] {
  const only = o.files ? new Set(o.files) : null;
  const out: TaintFinding[] = [];
  const bodyOf = (file: string, a: number, b: number): string[] => {
    const t = k.texts.get(file);
    return t ? t.split('\n').slice(a - 1, b) : [];
  };
  // functions whose body passes one of their parameters to a sink, for the one-hop interprocedural rule
  const sinkParams = new Map<string, { param: string; line: number; text: string; kind: string; sev: 'high' | 'medium' }>();
  const params = (sig = ''): string[] => ((sig.match(/\(([^)]*)\)/) || [])[1] || '').split(',').map((p) => p.trim().replace(/[:=?].*$/, '').replace(/^\.\.\.|[{}[\]\s]/g, '')).filter((p) => /^[A-Za-z_$][\w$]*$/.test(p) && p !== 'self');
  for (const n of g.nodes.values()) {
    if (!n.line || !n.end || n.kind === 'File' || n.kind === 'Folder' || n.kind === 'Class' || n.kind === 'Interface') continue;
    const ps = params(n.sig);
    if (!ps.length) continue;
    const body = bodyOf(n.file, n.line, n.end);
    body.forEach((ln, i) => {
      const s = firstMatch(SINKS, ln);
      if (!s) return;
      const p = ps.find((x) => new RegExp(`\\b${x}\\b`).test(ln));
      if (p && !sinkParams.has(n.id)) sinkParams.set(n.id, { param: p, line: n.line + i, text: ln.trim().slice(0, 160), kind: s[1], sev: s[2] });
    });
  }
  for (const n of g.nodes.values()) {
    if (out.length >= (o.max || 200)) break;
    if (!n.line || !n.end || n.kind === 'File' || n.kind === 'Folder' || n.kind === 'Class' || n.kind === 'Interface') continue;
    if (only && !only.has(n.file)) continue;
    if (g.facts.get(n.file)?.isTest) continue;
    const body = bodyOf(n.file, n.line, n.end);
    if (!body.length) continue;
    const tainted = new Set<string>();
    let src: { line: number; text: string; rule: string } | null = null;
    body.forEach((ln, i) => {
      const s = firstMatch(SOURCES, ln);
      const assign = ln.match(/(?:const|let|var)?\s*\{?\s*([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*)\s*\}?\s*=\s*(.+)/);
      const fromTainted = assign && [...tainted].some((t) => new RegExp(`\\b${t}\\b`).test(assign[2]));
      if (s || fromTainted) {
        if (!src && s) src = { line: n.line + i, text: ln.trim().slice(0, 160), rule: s[1] };
        if (assign) assign[1].split(',').forEach((v) => tainted.add(v.trim()));
      }
      const sink = firstMatch(SINKS, ln);
      const usesTaint = s || [...tainted].some((t) => new RegExp(`\\b${t}\\b`).test(ln));
      if (sink && usesTaint && src) {
        out.push({ id: `${n.id}:${n.line + i}`, file: n.file, symbol: n.id, symbolName: n.name, source: { line: src.line, text: src.text }, sink: { line: n.line + i, text: ln.trim().slice(0, 160), kind: sink[1] }, via: '', severity: sink[2], rule: `${src.rule} → ${sink[1]}` });
        return;
      }
      // one hop: a tainted value passed to a callee that sinks its parameter
      if (src && usesTaint && !sink)
        for (const e of g.out.get(n.id) || []) {
          if (e.type !== 'CALLS') continue;
          const callee = g.nodes.get(e.to);
          const sp = sinkParams.get(e.to);
          if (!callee || !sp || !new RegExp(`\\b${callee.name.split('.').pop()}\\s*\\(`).test(ln)) continue;
          out.push({ id: `${n.id}:${n.line + i}>${e.to}`, file: n.file, symbol: n.id, symbolName: n.name, source: { line: src.line, text: src.text }, sink: { line: sp.line, text: sp.text, kind: sp.kind }, via: `${callee.name} (${callee.file}:${sp.line})`, severity: sp.sev, rule: `${src.rule} → ${callee.name}() → ${sp.kind}` });
        }
    });
  }
  const seen = new Set<string>();
  return out.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
}

export function taintText(fs: TaintFinding[]): string {
  if (!fs.length) return 'Taint-lite found no source → sink flow. That is not proof of safety: only direct flows and one call hop are followed.';
  return [`Taint-lite: ${fs.length} flow${fs.length > 1 ? 's' : ''}`, ...fs.slice(0, 20).map((f) => `  [${f.severity}] ${f.rule} in ${f.symbolName}: source ${f.file}:${f.source.line} → sink ${f.via ? f.via : `${f.file}:${f.sink.line}`}`)].join('\n');
}
