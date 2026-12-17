/**
 * opendevv/app/views/tests.ts
 *
 * The Tests tool: every check that actually ran (preview checks, test / lint / build commands, the verify command) and
 * every evaluator round.
 * Split out of view.ts; reads the shared view context and writes template values onto ctx.out.
 */
import { buildView } from '../../classic/buildView';
import { DOCK, PAGES, PROP, ROBOT, STATE, truncate, usd } from '../constants';
import { fmtMs, graphModel, nodeView, toolKind } from '../graph';
import { hoverCard, inspector } from '../inspector';
import { MEMORY_KINDS } from '../../../../harness/src/context/memory';
import { MODEL_LABEL, priceOf, vsOpus } from '../../../../providers/src/pricing';
import { PROVIDERS, providerById } from '../../../../providers/src/providers';
import { fetchOriginalSkill, matchSkills } from '../../../../harness/src/context/skills';
import { skillDocView } from '../skillDoc';
import { extrasView } from '../extras';
import * as H from '../../../../harness/src/context';
import type { ViewCtx } from './ctx';

export function testsSection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R } = ctx;
  /* Tests tool: every check that actually ran (preview checks, test / lint / build commands) and every evaluator round */
  const checks: any[] = [];
  const rounds: any[] = [];
  const TEST_CMD = /\b(test|tests|vitest|jest|mocha|pytest|lint|eslint|tsc|typecheck|build|check)\b/i;
  if (s)
    s.blocks.forEach((b: any) => {
      if (b.type === 'tool') {
        const k = toolKind(b.name);
        const cmd = String((b.input && b.input.command) || '');
        if (k !== 'preview' && !(k === 'cmd' && TEST_CMD.test(cmd))) return;
        // A tool invocation can finish successfully with a failing process.
        const ok = b.state === 'done' && (k === 'cmd'
          ? /^exit 0(?:\s|$)/.test(String(b.output))
          : !/(?:^Error:|"ok"\s*:\s*false|"error"\s*:\s*"[^"])/i.test(String(b.output)));
        const runningB = b.state === 'running';
        const open = !!(e.testOpen && e.testOpen[b.id]);
        const outp = String(b.output || '');
        checks.push({
          key: b.id || b.toolId,
          name: k === 'preview' ? 'Preview check' : 'Command',
          arg: truncate(
            k === 'preview'
              ? (b.input && (b.input.path || b.input.url || b.input.action || b.input.script)) || 'index.html'
              : cmd,
            70,
          ),
          ms: fmtMs(b.ms),
          status: runningB ? 'Running' : ok ? 'Passed' : 'Failed',
          sFg: runningB ? 'var(--e-blue-ink)' : ok ? 'var(--e-green-ink)' : 'var(--e-red-ink)',
          sBg: runningB ? 'var(--e-blue-soft)' : ok ? 'var(--e-green-soft)' : 'var(--e-red-soft)',
          open,
          output: truncate(outp, 1800),
          hasOutput: open && !!outp,
          chev: open ? 'rotate(90deg)' : 'none',
          onToggle: () => {
            e.testOpen = { ...(e.testOpen || {}), [b.id]: !open };
            st.changed();
          },
        });
      } else if (b.type === 'note' && b.verify && (b.verify.state === 'passed' || b.verify.state === 'failed' || b.verify.state === 'running')) {
        // A run of the project's verify command (harness/src/verify): its result and the trimmed failure output.
        const vf = b.verify;
        const open = !!(e.testOpen && e.testOpen[b.id]);
        const outp = String(vf.digest || '');
        checks.push({
          key: b.id,
          name: 'Verify',
          arg: truncate(String(vf.command || ''), 70),
          ms: fmtMs(vf.ms),
          status: vf.state === 'running' ? 'Running' : vf.state === 'passed' ? 'Passed' : 'Failed',
          sFg: vf.state === 'running' ? 'var(--e-blue-ink)' : vf.state === 'passed' ? 'var(--e-green-ink)' : 'var(--e-red-ink)',
          sBg: vf.state === 'running' ? 'var(--e-blue-soft)' : vf.state === 'passed' ? 'var(--e-green-soft)' : 'var(--e-red-soft)',
          open,
          output: truncate(outp, 1800),
          hasOutput: open && !!outp,
          chev: open ? 'rotate(90deg)' : 'none',
          onToggle: () => {
            e.testOpen = { ...(e.testOpen || {}), [b.id]: !open };
            st.changed();
          },
        });
      } else if (b.type === 'score') {
        const LBL = {
          product_depth: 'Product depth',
          functionality: 'Functionality',
          visual_design: 'Visual design',
          code_quality: 'Code quality',
        };
        const pass = b.verdict === 'PASS';
        rounds.push({
          key: b.id || 'r' + rounds.length,
          title: 'Evaluator round ' + (b.round || rounds.length + 1),
          verdict: b.verdict || '\u2014',
          vFg: pass ? 'var(--e-green-ink)' : 'var(--e-red-ink)',
          vBg: pass ? 'var(--e-green-soft)' : 'var(--e-red-soft)',
          summary: truncate(b.summary, 220),
          hasSummary: !!b.summary,
          bars: Object.entries(b.scores || {}).map(([k2, val]: any) => ({
            key: k2,
            label: (LBL as any)[k2] || k2.replace(/_/g, ' '),
            val: String(val),
            pct: Math.max(4, Math.min(100, Number(val) * 10)) + '%',
            color: Number(val) >= (b.threshold || 7) ? 'var(--e-green)' : 'var(--e-amber)',
          })),
          findings: (b.findings || []).slice(0, 8).map((f: any, i: any) => {
            const fp = String(f.status).toUpperCase() === 'PASS';
            return {
              key: i,
              text: truncate(f.criterion + (f.note || f.evidence ? ' \u00b7 ' + (f.note || f.evidence) : ''), 120),
              dot: fp ? 'var(--e-green)' : 'var(--e-red)',
            };
          }),
        });
      }
    });
  const passN: any = checks.filter((c) => c.status === 'Passed').length,
    failN: any = checks.filter((c) => c.status === 'Failed').length;
  out.tTestsE = st.ui.tab === 'tests';
  out.testChecks = checks.slice().reverse();
  out.testRounds = rounds.slice().reverse();
  out.hasTestChecks = checks.length > 0;
  out.hasTestRounds = rounds.length > 0;
  out.testsEmpty = !checks.length && !rounds.length;
  out.testStats = [
    { key: 'n', k: 'Checks run', v: String(checks.length), fg: 'var(--e-text)' },
    { key: 'p', k: 'Passed', v: String(passN), fg: 'var(--e-green-ink)' },
    { key: 'f', k: 'Failed', v: String(failN), fg: failN ? 'var(--e-red-ink)' : 'var(--e-text)' },
    {
      key: 'e',
      k: 'Evaluator',
      v: rounds.length ? rounds[rounds.length - 1].verdict : '\u2014',
      fg:
        rounds.length && rounds[rounds.length - 1].verdict === 'PASS'
          ? 'var(--e-green-ink)'
          : rounds.length
            ? 'var(--e-red-ink)'
            : 'var(--e-text)',
    },
  ];
  ctx.failN = failN; // the dock badge reads it
}
