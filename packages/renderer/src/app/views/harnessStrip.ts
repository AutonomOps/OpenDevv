/**
 * opendevv/app/views/harnessStrip.ts
 *
 * The harness header of the AI Coding page:
 *   - the phase strip (Planner → Contract → Generator → Evaluator → Ship) with one 3D robot per phase that
 *     animates while its phase runs and holds a pose once it is done, like OpenDevv-v0's strip
 *   - the savings meter: this run against Claude Opus 5.5, Claude Fable 5.2, GPT-6.2 Astra and Gemini 4 Neon,
 *     plus the human re-ask time the harness absorbed (algorithms in opendevv/harness/savings.ts)
 * Values are written onto ctx.out as hs* keys.
 */
import { ASSUME, fmtDur, fmtUsd, measureSavings } from '../../../../harness/src/context/savings';
import { flatRate, providerById } from '../../../../providers/src/providers';
import { countLabel } from '../../../../runtime/src/shared/count';
import type { ViewCtx } from './ctx';

const ROBOT: [RegExp, string][] = [
  [/plan/i, 'bot-architect'],
  [/contract/i, 'bot-system-designer'],
  [/generat|build|sprint/i, 'bot-ts-dev'],
  [/evaluat|review|test/i, 'bot-test-automator'],
  [/ship|deliver/i, 'bot-devops'],
];

const TONE: Record<string, { dot: string; fg: string; line: string; bg: string }> = {
  done: { dot: 'var(--e-green)', fg: 'var(--e-text)', line: 'var(--e-green)', bg: 'var(--e-card)' },
  running: { dot: 'var(--e-hot, #F97316)', fg: 'var(--e-hot-ink, #C2410C)', line: 'var(--e-line-2)', bg: 'var(--e-card)' },
  failed: { dot: 'var(--e-red)', fg: 'var(--e-red-ink)', line: 'var(--e-line-2)', bg: 'var(--e-red-soft)' },
  idle: { dot: 'var(--e-line-2)', fg: 'var(--e-text-3)', line: 'var(--e-line-2)', bg: 'var(--e-card)' },
};

export function harnessStripSection(ctx: ViewCtx & { rs?: any }): void {
  const { s, out } = ctx;
  const r = s && s.run;
  const nodes: any[] = r && r.graph && Array.isArray(r.graph.nodes) ? r.graph.nodes : [];
  out.hsShow = !!r && nodes.length > 0;
  if (!out.hsShow) {
    out.hsPhases = [];
    out.hsRefs = [];
    return;
  }
  out.hsPhases = nodes.map((n, i) => {
    const state = n.state === 'running' || n.state === 'done' || n.state === 'failed' ? n.state : 'idle';
    const t = TONE[state];
    const robot = (ROBOT.find(([re]) => re.test(`${n.id} ${n.label}`)) || [null, 'bot-orchestrator'])[1];
    return {
      key: n.id || String(i),
      label: n.label,
      sub: n.sub || state,
      robot,
      play: state === 'running',
      still: state !== 'running',
      dot: t.dot,
      fg: t.fg,
      bg: t.bg,
      ring: state === 'running' ? '0 0 0 3px rgba(249,115,22,.18)' : 'none',
      lineBg: t.line,
      hasLine: i < nodes.length - 1,
      opacity: state === 'idle' ? '0.55' : '1',
    };
  });
  // Savings, from the live run.
  const usage = r.usage || { in: 0, out: 0 };
  const lanes: any[] = Array.isArray(r.lanes) ? r.lanes : r.lanes && typeof r.lanes === 'object' ? Object.values(r.lanes) : [];
  const calls = lanes.reduce((n: number, l: any) => n + (Array.isArray(l.spans) ? l.spans.length : 0), 0) || Math.max(1, nodes.filter((n) => n.state !== 'idle').length * 2);
  const rounds = Array.isArray(r.scores) ? r.scores.length : 0;
  const contract = (s.blocks || []).filter((b: any) => b.type === 'contract' && (!b.runId || b.runId === r.id)).pop();
  const criteria = contract && Array.isArray(contract.criteria) ? contract.criteria.length : 0;
  const model = (ctx.rs && ctx.rs.model) || r.model || '';
  const sv = measureSavings({ model, inTok: usage.in || 0, outTok: usage.out || 0, calls, wallMs: (r.t1 || Date.now()) - (r.t0 || Date.now()), rounds, criteria });
  out.hsModel = sv.modelLabel;
  // Your own server and flat-fee plans cost nothing per token; the engine's own total (priced per call, so routed
  // fix rounds count at their model) wins over the single-model estimate when it is known.
  const prov = providerById(r.provider);
  out.hsCost = flatRate(r.provider)
    ? prov && prov.group === 'hosted' ? '$0 · your server' : 'in your plan'
    : usage.unpriced || sv.actualCost == null ? 'not priced' : fmtUsd(usage.cost > 0 ? usage.cost : sv.actualCost);
  out.hsWall = fmtDur(sv.wallSec);
  out.hsRunLine = `${sv.modelLabel} · ${out.hsCost} · ${out.hsWall}`;
  out.hsHuman = sv.humanMin >= 1 ? `${Math.round(sv.humanMin)} min` : `${Math.round(sv.humanMin * 60)}s`;
  out.hsHumanTip = `Re-asks absorbed: ${Math.max(0, rounds - 1)} × ${ASSUME.reaskMin} min · criteria verified: ${criteria} × ${ASSUME.verifyMinPerCriterion} min · brief written: ${ASSUME.briefMin} min (estimates)`;
  const best = sv.refs.reduce((a, b) => (b.costSaved > a.costSaved ? b : a), sv.refs[0]);
  out.hsHeadline = sv.actualCost != null && best.costSaved > 0 ? `${fmtUsd(best.costSaved)} cheaper than ${best.ref.label}` : 'Measured live';
  out.hsRefs = sv.refs.map((x) => {
    const cheaper = x.costSaved >= 0;
    const faster = x.timeSavedSec >= 0;
    return {
      key: x.ref.id,
      label: x.ref.label,
      robot: x.ref.robot,
      refCost: fmtUsd(x.refCost),
      costLine: sv.actualCost == null ? '' : cheaper ? `${x.costRatio >= 1.5 ? Math.round(x.costRatio) + '× cheaper' : fmtUsd(x.costSaved) + ' saved'}` : `${fmtUsd(-x.costSaved)} more`,
      costFg: cheaper ? 'var(--e-green-ink)' : 'var(--e-red-ink)',
      timeLine: `${faster ? fmtDur(x.timeSavedSec) + ' faster' : fmtDur(-x.timeSavedSec) + ' slower'}`,
      timeFg: faster ? 'var(--e-green-ink)' : 'var(--e-text-3)',
      speedNote: `${x.ref.tps} tok/s, ${x.ref.ttft}s first token${x.ref.measured ? ' (measured)' : ' (estimate)'}`,
    };
  });
  out.hsOpen = !!ctx.e.hsOpen;
  // Harness enhancement results (engine/enhance.ts), latest per kind, as compact lines for the popover.
  const en = (r.enh || {}) as Record<string, any>;
  const lines: { key: string; label: string; value: string; fg: string }[] = [];
  const add = (key: string, label: string, value: string, good: boolean | null) => lines.push({ key, label, value, fg: good === null ? 'var(--e-text-2)' : good ? 'var(--e-green-ink)' : 'var(--e-red-ink)' });
  if (en.gates) add('gates', 'Gates', en.gates.issues.length ? countLabel(en.gates.issues.length, 'problem') : `${countLabel(en.gates.checked, 'file')} clean`, !en.gates.issues.length);
  if (en.checks && en.checks.results && en.checks.results.length) { const ran = en.checks.results.filter((c: any) => c.ok !== null); add('checks', 'Contract checks', `${ran.filter((c: any) => c.ok).length}/${ran.length} passed`, ran.every((c: any) => c.ok)); }
  if (en.risk) add('risk', 'Risk', `${en.risk.tier} · ${en.risk.score}/100`, en.risk.tier !== 'high');
  if (en.drift) add('drift', 'Spec fidelity', `${en.drift.present}/${en.drift.total}`, en.drift.present === en.drift.total);
  if (en.rules) add('rules', 'Project rules', en.rules.violated.length ? `${en.rules.violated.length} violated` : `${en.rules.count} followed`, !en.rules.violated.length);
  if (en.router) add('router', 'Router', `fix round on ${en.router.model}`, null);
  if (en.reask) add('reask', 'Auto-repair', `round ${en.reask.round}`, null);
  if (en.receipt) add('receipt', 'Receipt', 'RECEIPT.md', true);
  out.hsEnh = lines;
  out.hasHsEnh = lines.length > 0;
  out.hsToggle = () => { ctx.e.hsOpen = !ctx.e.hsOpen; ctx.st.changed(); };
  out.hsToggleLabel = ctx.e.hsOpen ? 'Hide comparison' : 'Compare models';
}
