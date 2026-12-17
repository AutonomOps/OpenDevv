/**
 * opendevv-graph/review.ts
 *
 * The graph review that runs without OpenDevv open: in CI (tools/codehawk-ci.mjs as a GitHub Action) or as a webhook
 * service (tools/codehawk-webhook.mjs). Given the indexed head of a pull request and its changed files it reports,
 * each finding tied to a file and line:
 *   - changed symbols whose callers sit outside the diff (what the change reaches; detect_changes + impact)
 *   - changed symbols no test reaches
 *   - data flows from untrusted input to a sink that start in a changed file (dataflow.ts, statement by statement)
 *   - fields clients read that a changed route no longer sends (shapes.ts)
 *   - routes, tools or events other repositories consume that the change removes (contracts.ts registry)
 *   - Markdown sections that mention changed code but were not edited
 * and returns a Markdown review body, line comments, a commit status (failure when something critical is found,
 * success otherwise) and a 1–5 merge confidence. Pure: no network, no DOM; the scripts do the I/O.
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';
import type { GraphNode } from './types';
import { staleDocs } from './knowledge';
import { detectChanges, impact, type ChangeInput } from './api';
import { dataFlow } from './dataflow';
import { shapeCheck } from './shapes';
import { contractBreaks, contractsOf, repoKey, type Registry } from './contracts';

export type ReviewSeverity = 'critical' | 'major' | 'minor' | 'info';
export interface ReviewFinding {
  /** Stable across pushes (category, file, title; not the line, which moves): hosted reviews comment once per key. */
  key: string;
  file: string;
  line: number;
  severity: ReviewSeverity;
  category: string;
  title: string;
  body: string;
}
export interface GraphReview {
  findings: ReviewFinding[];
  changed: number;
  reach: number;
  confidence: number;
  state: 'success' | 'failure';
  summary: string;
  markdown: string;
  comments: { path: string; line: number; body: string; key: string }[];
}

/** Reaction counts per finding category, learned from replies to review comments ("wrong", "good catch", …). */
export type ReviewFeedback = Record<string, { up: number; down: number }>;
/** Hidden markers: the summary comment, and each line comment (key and category), so reposts can find them. */
export const SUMMARY_MARK = '<!-- opendevv-codehawk:summary -->';
export const findingMark = (key: string, category: string): string => `<!-- opendevv:finding:${key}:${category} -->`;

/** FNV-1a, base 36: short, stable keys. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
/** A category the team keeps calling wrong: at least 3 "wrong" replies and twice as many as "good" ones. */
export const noisy = (fb: ReviewFeedback | undefined, category: string): boolean => {
  const f = fb && fb[category];
  return !!f && f.down >= 3 && f.down > 2 * f.up;
};

const ICON: Record<ReviewSeverity, string> = { critical: '🔴', major: '🟠', minor: '🟡', info: '🔵' };

/** Scores of 4–5 signal a safe merge. An open major issue rules that out
 * without stacking another deduction on checks already reflected in the score. */
export function boundMergeConfidence(score: number, hasOpenMajor: boolean): number {
  return Math.max(1, Math.min(hasOpenMajor ? 3 : 5, score));
}

export function reviewChange(g: CodeGraph, k: Knowledge | null, o: { changes: ChangeInput[]; registry?: Registry; title?: string; maxFindings?: number; feedback?: ReviewFeedback }): GraphReview {
  const findings: ReviewFinding[] = [];
  const add = (f0: Omit<ReviewFinding, 'key'>): void => {
    const f: ReviewFinding = { ...f0, key: hash(`${f0.category}|${f0.file}|${f0.title}`) };
    // learned from replies: a noisy category loses its minor findings and its major ones become minor
    if (noisy(o.feedback, f.category) && f.severity !== 'critical') {
      if (f.severity === 'minor' || f.severity === 'info') return;
      f.severity = 'minor';
    }
    if (!findings.some((x) => x.key === f.key && x.line === f.line)) findings.push(f);
  };
  const paths = new Set(o.changes.map((c) => c.path));
  const dc = detectChanges(g, { changes: o.changes, maxChars: 4000 });
  const changed = dc.data.changed;
  let reach = 0;
  // 1. callers beyond the diff
  for (const c of changed.slice(0, 40)) {
    const n = g.nodes.get(c.id);
    if (!n || n.kind === 'File') continue;
    const im = impact(g, { target: c.id, direction: 'upstream', maxDepth: 2, maxChars: 1500 }).data;
    const outside = (im.byDepth || []).flatMap((d) => d.ids).map((id) => g.nodes.get(id)).filter((a): a is GraphNode => !!a && !!a.file && a.kind !== 'File' && !paths.has(a.file));
    reach += outside.length;
    if (outside.length)
      add({ file: n.file, line: n.line, severity: outside.length >= 8 ? 'major' : 'minor', category: 'reach', title: `${n.name} is used in ${outside.length} place${outside.length === 1 ? '' : 's'} outside this change`, body: `Changed here (${c.how}); callers not in the diff:\n${outside.slice(0, 8).map((a) => `- \`${a.name}\` ${a.file}:${a.line}`).join('\n')}${outside.length > 8 ? `\n- and ${outside.length - 8} more` : ''}` });
    // 2. no test reaches it
    const tested = (g.inc.get(c.id) || []).some((e) => e.type === 'TESTS') || (g.inc.get(n.file) || []).some((e) => e.type === 'TESTS') || im.tests.length > 0;
    if (!tested && !g.facts.get(n.file)?.isTest) add({ file: n.file, line: n.line, severity: 'minor', category: 'tests', title: `No test reaches ${n.name}`, body: `${n.name} changed and no test file imports or calls it (directly or through its callers).` });
  }
  if (k) {
    // 3. statement-level data flow starting in changed files
    for (const f of dataFlow(g, k, { files: [...paths], max: 20 }).slice(0, 8)) {
      const sink = f.steps[f.steps.length - 1];
      add({ file: sink.file, line: sink.line, severity: f.severity === 'high' ? 'critical' : 'major', category: 'security', title: `Untrusted input reaches ${f.rule.split(' → ').pop()}`, body: `${f.rule} in \`${f.symbolName}\`:\n${f.steps.map((s, i) => `${i + 1}. ${s.file}:${s.line} ${s.note}: \`${s.text.replace(/`/g, "'")}\``).join('\n')}` });
    }
    // 4. response shapes of changed routes
    for (const r of shapeCheck(g, k).reports) {
      const [hf, hl] = r.handlerAt.split(':');
      if (!paths.has(hf)) continue;
      for (const c of r.consumers.filter((x) => x.missing.length))
        add({ file: c.file, line: c.line, severity: 'major', category: 'contract', title: `Reads ${c.missing.join(', ')} that ${r.route} does not send`, body: `${r.handler} (${r.handlerAt}) sends ${r.sent.join(', ') || 'nothing recognisable'}; this client reads ${c.read.join(', ')}.` });
      void hl;
    }
    // 5. contracts other repositories consume
    if (o.registry)
      for (const b of contractBreaks(o.registry, repoKey(g.repoName), contractsOf(g, k)).slice(0, 10))
        add({ file: b.file || [...paths][0] || '', line: b.line || 1, severity: 'critical', category: 'cross-repo', title: `${b.key}: ${b.why}`, body: `Consumed by:\n${b.consumers.slice(0, 8).map((c) => `- ${c.repo} ${c.file}:${c.line}`).join('\n')}` });
    // 6. docs that mention changed code
    for (const s of staleDocs(g, k, changed.map((c) => c.id), [...paths], [...paths].filter((p) => /\.(md|mdx|rst|txt)$/i.test(p))).slice(0, 6))
      add({ file: s.section.file, line: s.section.line, severity: 'info', category: 'docs', title: `"${s.section.title}" mentions changed code`, body: `Not edited in this change; mentions ${s.hits.map((h) => h.target).slice(0, 5).join(', ')}.` });
  }
  const rank: Record<ReviewSeverity, number> = { critical: 0, major: 1, minor: 2, info: 3 };
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const kept = findings.slice(0, o.maxFindings || 40);
  const crit = kept.filter((f) => f.severity === 'critical').length;
  const major = kept.filter((f) => f.severity === 'major').length;
  const confidence = boundMergeConfidence(5 - crit * 2 - Math.min(2, Math.floor(major / 2)) - (reach > 25 ? 1 : 0), major > 0);
  const state: GraphReview['state'] = crit ? 'failure' : 'success';
  const summary = `${changed.length} changed symbol${changed.length === 1 ? '' : 's'}, reaching ${reach} place${reach === 1 ? '' : 's'} outside the diff · ${crit} critical, ${major} major · merge confidence ${confidence}/5`;
  const markdown = [
    SUMMARY_MARK,
    `## OpenDevv / CodeHawk graph review${o.title ? `: ${o.title}` : ''}`,
    '',
    `**${summary}**`,
    '',
    kept.length ? '| | Finding | Where |\n|---|---|---|\n' + kept.map((f) => `| ${ICON[f.severity]} | ${f.title.replace(/\|/g, '\\|')} | \`${f.file}:${f.line}\` |`).join('\n') : 'Nothing to flag: the change stays inside what its tests and callers expect.',
    '',
    '<details><summary>Details</summary>',
    '',
    ...kept.map((f) => `### ${ICON[f.severity]} ${f.title}\n\`${f.file}:${f.line}\` · ${f.category}\n\n${f.body}\n`),
    '</details>',
    '',
    `<sub>Graph review by OpenDevv-Graph: ${g.stats.files} files, ${g.stats.symbols} symbols, ${g.stats.edges} relations. Line-based analysis; statements split over lines and dynamic calls are not followed.</sub>`,
  ].join('\n');
  const comments = kept.filter((f) => paths.has(f.file) && f.severity !== 'info').map((f) => ({ path: f.file, line: f.line, key: f.key, body: `${ICON[f.severity]} **${f.title}**\n\n${f.body}\n\n<sub>Reply "wrong" or "good catch": the review learns which findings your team cares about.</sub>\n${findingMark(f.key, f.category)}` }));
  return { findings: kept, changed: changed.length, reach, confidence, state, summary, markdown, comments };
}

/** Changed paths and line ranges from a unified diff (git diff / the GitHub .diff URL). */
export function changesFromDiff(diff: string): ChangeInput[] {
  const out: ChangeInput[] = [];
  let cur: any = null;
  for (const ln of diff.split('\n')) {
    const h = ln.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (h) {
      cur = { path: h[2], status: 'modified', before: null, after: null };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (/^new file mode/.test(ln)) cur.status = 'added';
    else if (/^deleted file mode/.test(ln)) cur.status = 'deleted';
  }
  return out;
}
