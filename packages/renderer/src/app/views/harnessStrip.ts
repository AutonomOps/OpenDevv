/**
 * opendevv/app/views/harnessStrip.ts
 *
 * The harness header of the AI Coding page:
 *   - the phase strip (Planner → Contract → Generator → Evaluator → Ship) with one 3D robot per phase that
 *     animates while its phase runs and holds a pose once it is done, like OpenDevv-v0's strip
 *   - engine usage and same-token pricing scenarios for completed runs
 * Values are written onto ctx.out as hs* keys.
 */
import { fmtDur, fmtUsd, measureSavings } from '../../../../harness/src/context/savings';
import { flatRate, providerById } from '../../../../providers/src/providers';
import { countLabel } from '../../../../runtime/src/shared/count';
import { objectColor } from '../../../../runtime/src/shared/flat3d';
import { nodeGlyph } from '../graph';
import type { ViewCtx } from './ctx';

const ROBOT: [RegExp, string][] = [
  [/plan/i, 'bot-architect'],
  [/contract/i, 'bot-system-designer'],
  [/generat|build|sprint/i, 'bot-ts-dev'],
  [/evaluat|review|test|verif|check/i, 'bot-test-automator'],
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
      glyph: nodeGlyph(n.id), // drawn where WebGL cannot draw the robot: the step's glyph, as on its graph node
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
  // Spans include retries and waits. Only the engine knows how many calls returned.
  const usage = r.usage || {};
  const calls = usage.calls || 0;
  const model = r.model || ctx.rs?.model || '';
  const elapsed = r.t0 ? (r.t1 || Date.now()) - r.t0 : 0;
  const tokens = (usage.in || 0) + (usage.out || 0);
  const priced = !usage.unpriced && Number.isFinite(usage.cost) && usage.cost > 0;
  const sv = measureSavings({ model, inTok: usage.in || 0, outTok: usage.out || 0, calls, wallMs: elapsed,
    rounds: 0, criteria: 0 });
  out.hsModel = sv.modelLabel;
  out.hsCost = !calls || !tokens ? 'No usage yet' : flatRate(r.provider)
    ? providerById(r.provider)?.group === 'hosted' ? 'Your server' : 'In your plan'
    : priced ? 'Est. ' + fmtUsd(usage.cost) : 'Unpriced';
  out.hsWall = fmtDur(sv.wallSec);
  out.hsRunLine = `${sv.modelLabel} · ${out.hsCost} · ${out.hsWall}`;
  out.hsCalls = countLabel(calls, 'call');
  out.hsCallsTip = 'Completed engine calls · ' + (usage.estimated ? 'estimated' : 'reported') + ' tokens';
  // Compare list prices against the sum priced at each routed model. A
  // hypothetical throughput profile cannot establish a real time saving.
  const comparable = s.status === 'done' && r.t1 && calls && tokens && priced && !flatRate(r.provider);
  out.hsHeadline = comparable
    ? 'List price estimates for the same ' + (usage.estimated ? 'estimated' : 'reported') + ' token counts'
    : 'Comparison needs a completed run with known token prices';
  out.hsRefs = comparable ? sv.refs.map(({ ref, refCost }) => {
    const delta = refCost - usage.cost;
    return {
      key: ref.id,
      label: ref.label,
      robot: ref.robot,
      robotColor: objectColor(ref.robot), // the bot glyph drawn where WebGL cannot draw the robot takes its colour
      refCost: fmtUsd(refCost),
      costLine: delta === 0 ? 'same cost' : (delta > 0 ? '+' : '−') + fmtUsd(Math.abs(delta)),
      costFg: 'var(--e-text)',
      timeLine: 'per 1M · $' + ref.price.join(' / $'),
      timeFg: 'var(--e-text-3)',
      speedNote: 'Input and output rates per million tokens. Actual charges vary by provider.',
    };
  }) : [];
  out.hsOpen = !!ctx.e.hsOpen;
  // Harness enhancement results (engine/enhance.ts), latest per kind, as compact lines for the popover.
  const en = (r.enh || {}) as Record<string, any>;
  const lines: { key: string; label: string; value: string; fg: string }[] = [];
  const add = (key: string, label: string, value: string, good: boolean | null) => lines.push({ key, label, value, fg: good === null ? 'var(--e-text-2)' : good ? 'var(--e-green-ink)' : 'var(--e-red-ink)' });
  if (en.gates) add('gates', 'Gates', en.gates.issues.length ? countLabel(en.gates.issues.length, 'problem') : `${countLabel(en.gates.checked, 'file')} clean`, !en.gates.issues.length);
  if (en.checks && en.checks.results && en.checks.results.length) { const ran = en.checks.results.filter((c: any) => c.ok !== null); add('checks', 'Contract checks', `${ran.filter((c: any) => c.ok).length}/${ran.length} passed`, ran.length ? ran.every((c: any) => c.ok) : null); }
  if (en.risk) add('risk', 'Risk', `${en.risk.tier} · ${en.risk.score}/100`, en.risk.tier !== 'high');
  if (en.drift) add('drift', 'Spec fidelity', `${en.drift.present}/${en.drift.total}`, en.drift.present === en.drift.total);
  if (en.rules) add('rules', 'Project rules', en.rules.violated.length ? `${en.rules.violated.length} violated` : `${en.rules.count} followed`, !en.rules.violated.length);
  if (en.router) add('router', 'Router', `fix round on ${en.router.model}`, null);
  if (en.reask) add('reask', 'Auto-repair', `round ${en.reask.round}`, null);
  // The project's verify command (harness/src/verify): its latest state on this run.
  const vf = (r as any).verify;
  if (vf && (vf.command || vf.state !== 'skipped')) {
    const value = vf.state === 'passed' ? `${vf.command} passed` : vf.state === 'failed' ? `${vf.command} failed` : vf.state === 'running' ? `${vf.command} running` : vf.state === 'unavailable' ? 'needs the desktop app' : 'skipped';
    add('verify', 'Verify', value, vf.state === 'passed' ? true : vf.state === 'failed' ? false : null);
  }
  // A receipt that was not written says so: declined (the user's choice) or failed.
  if (en.receipt) add('receipt', 'Receipt', en.receipt.written === false ? (en.receipt.rejected ? 'declined' : 'not written') : 'RECEIPT.md', en.receipt.written === false ? (en.receipt.rejected ? null : false) : true);
  out.hsEnh = lines;
  out.hasHsEnh = lines.length > 0;
  out.hsToggle = () => { ctx.e.hsOpen = !ctx.e.hsOpen; ctx.st.changed(); };
  out.hsToggleLabel = ctx.e.hsOpen ? 'Hide comparison' : 'Compare models';
}
