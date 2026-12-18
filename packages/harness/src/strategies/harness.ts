/**
 * OpenDevv-v0/engine/strategies/harness.ts
 *
 * Harness, after Anthropic's "Harness design for long-running application development": a planner writes the spec,
 * generator and evaluator negotiate a sprint contract, then the generator builds and a skeptical evaluator grades the
 * running app against hard thresholds, sending it back until it passes or the round limit is reached.
 *
 * The ten enhancements of enhance.ts plug in between the phases (each can be switched off in Settings):
 *   contract    criteria carry runnable preview checks (3); project rules are loaded (5)
 *   each round  fix rounds may run on a faster model (6) → deterministic gates (2), the project's verify command
 *               (verify/run.ts) and contract checks (3) before the evaluator, risk lens (4), rules (5) and spec
 *               fidelity (8) inside the evaluator's brief
 *   end         an extra repair round when the last one fails (7), RECEIPT.md (1), trust telemetry (10)
 * Results are emitted as `{ type: 'enh', kind, data, text }` events; the store keeps them on run.enh for the header.
 */
import { areaOf } from '../../../workspaces/src/github';
import { makeClient } from '../../../providers/src/clients/makeClient';
import { countLabel } from '../../../runtime/src/shared/count';
import * as X from '../enhance';
import { approvedCriteria, evaluate, specCoverage } from './verification';
import { CLOUD_RULES } from '../rules';
import { capTools } from '../tools/validate';
import { exitText } from '../verify/digest';
import type { VerifyResult } from '../verify/run';
import type { Engine } from '../Engine';
import { graphConfig, graphFor, graphImpactCheck, type ImpactCheck } from '../../../graph/src';

/** Tool calls the evaluator may make in one round; the rest are refused (tools/validate.ts capTools). */
export const EVALUATOR_TOOL_CALLS = 5;

/**
 * Steps a build round needs left in the generator's share before it starts. The smallest useful fix reads the file a
 * finding names, edits it and loads the preview to see it work: 3 calls. Twice that leaves room to retry each once. A
 * round with fewer steps cannot finish a fix, and its evaluator would still spend its checks grading it.
 */
export const ROUND_STEPS = 6;

/** A failed verify command as an evaluator finding; `full` carries the digest the generator needs for the fix. */
const verifyFinding = (v: VerifyResult, full: boolean) => ({
  criterion: 'VERIFY',
  status: 'FAIL',
  detail: `\`${v.command}\` failed (${exitText(v.exit)})${full ? `:\n${v.digest}` : v.signature ? `: ${v.signature}` : ''}`,
});

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const harnessMethods = {
  async runHarness(this: Engine, prompt?: any, history?: any) {
    const on = (id: X.EnhId) => X.enhOn(this.s, id);
    const enh = (kind: string, data: any, text = '') => this.emit({ type: 'enh', kind, data, text });
    const t0 = Date.now();
    // The workspace as this run found it: the gates judge placeholder text against it (enhance.ts runGates).
    const started: Map<string, string | null> | undefined = typeof this.ws.snapshot === 'function' ? this.ws.snapshot() : undefined;
    const rounds = Math.max(1, Math.min(4, this.s.maxRounds || 2));
    const maxRounds = rounds + (on('reask') ? 1 : 0);
    const threshold = this.s.threshold ?? 7;
    // The step budget is not first come, first served. While the planner and the generator work, the steps for the
    // evaluator's checks and the receipt's write are held back (toolbelt.ts runTool), never more than a quarter of the
    // budget. A live run's third generator spent the last of 80 steps, so its evaluator was refused every call and
    // failed the work unseen, and RECEIPT.md was not written.
    const budget = this.s.stepBudget || 80;
    const receiptStep = on('receipt') ? 1 : 0;
    const reserve = Math.min(EVALUATOR_TOOL_CALLS + receiptStep, Math.floor(budget / 4));
    const reservedFor = receiptStep ? 'the evaluator\'s checks and the receipt' : 'the evaluator\'s checks';
    // A generator without the steps for a fix cannot change the work, so no round starts for it and the last verdict
    // stands. A live run started a third round with 3 of the generator's 74 steps left.
    const room = () => (this.steps || 0) + ROUND_STEPS <= budget - reserve;
    this.held = reserve;
    this.heldFor = reservedFor;
    // OpenDevv-Graph impact check after each build round (Settings → OpenDevv-Graph); needs an indexed repo
    const gImpact = graphConfig.enabled && graphConfig.impact && !!graphFor(this.ws);
    // The project's verify command runs where the host can run commands; elsewhere one event says the gates decide.
    const verifying = this.verifyReady();
    this.emit({
      type: 'graph',
      strategy: 'harness',
      nodes: [
        ['plan', 'Planner'],
        ['contract', 'Contract'],
        ['build', 'Generator'],
        ...(gImpact ? [['impact', 'Graph impact']] : []),
        ...(verifying ? [['verify', 'Verify']] : []),
        ['qa', 'Evaluator'],
        ['ship', 'Ship'],
      ],
    });
    const constraints =
      this.ws.kind === 'cloud'
        ? CLOUD_RULES
        : `Existing ${this.ws.kind === 'github' ? 'GitHub repository' : 'local project'} — extend it in its own stack and conventions.`;
    // Greenfield builds (cloud sandbox) get an ambitious spec. A change to an existing project is scoped to the request:
    // a live run on a local folder showed the ambitious planner turning "make the button count" into decrement,
    // reset and persistence features, which the drift guard then pushed the generator to stub out as comments, and a
    // contract that renamed the element id the user named. Existing projects therefore keep the request's scope and
    // names.
    const greenfield = this.ws.kind === 'cloud';
    const scope = greenfield
      ? `Expand the user's request into an ambitious but buildable product spec for one autonomous session.`
      : `Turn the user's request into a spec for a change to this existing project. Scope it to exactly what the request asks: no features, screens or settings it does not ask for. Keep every name the request uses (element ids, files, functions, routes) exactly as written.`;
    const keepNames = 'Use the exact names the request and the existing code use (element ids, files, functions); never require renaming them.';
    // The evaluator's rubric. Live runs on a local folder showed the greenfield rubric failing a correct one-line
    // change: every contract item passed, but the untouched bare page scored 5 for visual design, so the run failed and
    // the generator restyled a page nobody asked about. Existing projects are graded on the change itself.
    const rubricFor = (th: number) =>
      greenfield
        ? `Grade 1–10: product_depth (features are real, not display-only), functionality (works end to end, no console errors), visual_design (coherent and distinctive, not template defaults), code_quality (structure, no stubs). Hard threshold: every score ≥ ${th}, otherwise FAIL.`
        : `This is a change to an existing project: grade the change, not the parts of the project it did not touch. Grade 1–10: product_depth (the change does everything the request asked, nothing display-only), functionality (works end to end, no console errors, nothing that worked before is broken), visual_design (only what the change added or restyled fits the existing look; 10 when the change has no visual part), code_quality (fits the project's conventions, no stubs or placeholder comments). Hard threshold: every score ≥ ${th}, otherwise FAIL.`;
    // 1 · planner expands a short prompt into a product spec
    this.node('plan', 'running', greenfield ? 'expanding the prompt' : 'scoping the change');
    this.emit({ type: 'phase', agent: 'planner', title: 'Planner', detail: 'Expanding the request into a product spec' });
    const spec = await this.json(
      'planner',
      this.sys(
        'the planner in a planner → generator → evaluator harness',
        `${scope} Stay at product level and high-level technical design; do not prescribe implementation details (errors there cascade). Weave in an AI feature only when it fits and needs no backend. Constraints: ${constraints}\nReturn ONLY JSON: {"title": str, "overview": str, "design_language": str, "features": [{"name": str, "stories": [str]}], "tech": str} with ${greenfield ? '4–8 features' : '1–4 features (fewer is better)'}.`,
      ),
      `Request: ${prompt}`,
      { tools: this.ws.kind === 'cloud' ? undefined : this.tools('read'), max_tokens: 5000 },
    );
    this.emit({ type: 'spec', spec });
    this.node('plan', 'done', countLabel((spec.features || []).length, 'feature'));
    // 2 · sprint contract: generator proposes, evaluator tightens (and, with enhancement 3, writes a check per item)
    this.node('contract', 'running', 'negotiating');
    this.emit({ type: 'phase', agent: 'generator', title: 'Sprint contract', detail: 'Generator proposes what "done" means; evaluator reviews' });
    const proposal = await this.json(
      'generator',
      this.sys('the generator'),
      `Spec:\n${JSON.stringify(spec, null, 1)}\n\nBefore writing code, propose a sprint contract: testable behaviours the evaluator can verify by using the running app or reading code. Return ONLY JSON: {"criteria": [{"id": "C1", "text": "User can …", "verify": "how to check"}]} with ${greenfield ? '6–12 criteria covering the core features' : '3–8 criteria covering exactly what the spec asks'}. ${keepNames}`,
      { max_tokens: 3000 },
    );
    this.emit({ type: 'contract', state: 'proposed', criteria: proposal.criteria || [] });
    const previewChecks = on('contractTests') && !!this.preview && (greenfield || this.ws.list().some(f => /\.html?$/i.test(f.path)));
    const checkShape = previewChecks
      ? ', "check": "the body of an async JavaScript function that runs inside the preview page and returns true when the behaviour works, using window.__opendevv.click(sel), .type(sel, text), .key(key, sel?), .text(sel?), .all(sel) and document; keep it under 6 lines"'
      : '';
    const review = await this.json(
      'evaluator',
      this.sys('the evaluator, a skeptical QA lead'),
      `Spec:\n${JSON.stringify(spec, null, 1)}\n\nProposed contract:\n${JSON.stringify(proposal.criteria, null, 1)}\n\nTighten vague criteria, add missing core behaviours, drop untestable ones. Never add criteria beyond the spec. ${keepNames} Return ONLY JSON: {"approved": true, "criteria": [{"id", "text", "verify"${checkShape}}], "notes": "one sentence on what you changed"}`,
      { max_tokens: on('contractTests') ? 5000 : 3000 },
    );
    const criteria = approvedCriteria(review);
    this.emit({ type: 'contract', state: 'agreed', criteria, notes: review.notes || '' });
    this.node('contract', 'done', countLabel(criteria.length, 'criterion', 'criteria'));
    if (previewChecks) {
      const runnable = criteria.filter((c) => c.check).length;
      enh('checks', { total: criteria.length, runnable, results: [] }, `Runnable contract checks · ${runnable}/${criteria.length}`);
    }
    // Enhancement 5: the project's own rules.
    const rules = on('rules') ? await X.loadRules(this.ws) : [];
    if (rules.length) enh('rules', { count: rules.length, violated: [] }, `${countLabel(rules.length, 'project rule')} loaded from the context files`);
    // 3 · build ⇄ QA rounds
    let findings: any[] | null = null;
    let verdict: string | null = null;
    let summary = '';
    let lastScores: Record<string, number> = {};
    let gates: { issues: X.GateIssue[]; checked: number; notices?: X.GateIssue[] } | null = null;
    let verified: VerifyResult | null = null;
    let checks: X.CheckResult[] = [];
    let risk: ReturnType<typeof X.riskOf> | null = null;
    let fidelity: { present: number; total: number; missing: string[] } | null = null;
    let violated: string[] = [];
    let gateFails = 0;
    // Placeholder text gets one loopback in a run. After it, or when no round can follow, it is noted for the evaluator
    // and the receipt, never the reason the run fails (enhance.ts runGates).
    let placeholderLoop = false;
    const routed: string[] = [];
    let escalate = false;
    let round = 0;
    for (round = 1; round <= maxRounds; round++) {
      this.checkAbort();
      const repair = round > rounds;
      if (repair) enh('reask', { round }, 'Last round failed: running one automatic repair round instead of waiting for a re-ask');
      this.node('build', 'running', repair ? 'auto-repair' : `round ${round}`);
      this.emit({ type: 'phase', agent: 'generator', title: repair ? 'Generator · auto-repair' : `Generator · round ${round}`, detail: round === 1 ? 'Building against the agreed contract' : 'Fixing what the evaluator found' });
      const brief = `Product spec:\n${JSON.stringify(spec, null, 1)}\n\nSprint contract (the evaluator will test each item${previewChecks ? ' and run its check in the preview' : ''}):\n${criteria.map((c: any) => `${c.id}. ${c.text}`).join('\n')}${
        rules.length ? `\n\nProject rules (from the repository's context files; follow every one):\n${rules.map((r, i) => `R${i + 1}. ${r}`).join('\n')}` : ''
      }${
        findings ? `\n\nFindings from the previous round — fix every FAIL:\n${findings.filter((f: any) => f.status !== 'PASS').map((f: any) => `- ${f.criterion}: ${f.detail}`).join('\n')}` : ''
      }\n\nOriginal request: ${prompt}`;
      // Enhancement 6: fix rounds on the faster sibling model, escalating back after a failed routed round.
      const fast: string = on('router') && round > 1 && !escalate ? X.fastModelFor(String(this.client.model), String(this.client.kind)) : '';
      const primary = this.client;
      if (fast) {
        this.client = makeClient({ ...this.s, model: fast });
        routed.push(fast);
        enh('router', { model: fast, round }, `Fix round ${round} routed to ${fast}`);
      }
      this.held = reserve;
      this.heldFor = reservedFor;
      try {
        summary = await this.loop({
          agent: 'generator',
          system: this.sys('the generator in a planner → generator → evaluator harness', this.rules('- Self-check your work against the contract before you finish; the evaluator will try to break it.\n')),
          prompt: brief,
          tools: this.tools('write'),
          passes: 2,
          max_tokens: 16000,
        });
      } finally {
        this.client = primary;
      }
      this.node('build', 'done', repair ? 'auto-repair' : `round ${round}`);
      // OpenDevv-Graph: what this round changed and what that can break, before any judge looks at it
      let gi: ImpactCheck | null = null;
      let graphNote = '';
      if (gImpact) {
        const g = graphFor(this.ws);
        if (g && g.status === 'ready') {
          this.node('impact', 'running', 'detect_changes');
          const chg: any[] = typeof this.ws.changes === 'function' ? this.ws.changes() : [];
          try {
            await g.refresh(this.ws as any, chg.map((c) => c.path));
          } catch {
            /* a stale graph still answers for unchanged callers */
          }
          gi = graphImpactCheck(g, chg.map((c) => ({ path: c.path, status: c.status, before: c.before, after: c.after })));
          graphNote = gi.changed || gi.contracts.length ? `OpenDevv-Graph impact of this round (check that these callers and flows still work${gi.contracts.length ? ', and that other repositories still get what they use' : ''}):\n${gi.text}` : '';
          enh('graph', { changed: gi.changed, affected: gi.affected, flows: gi.flows, risk: gi.risk, files: gi.files.slice(0, 12), contracts: gi.contracts.length, round }, `Graph impact: ${gi.changed} changed symbols reach ${gi.affected} dependants in ${gi.flows} flows · risk ${gi.risk}`);
          this.node('impact', 'done', `${gi.changed} changed · ${gi.affected} affected · ${gi.risk.toLowerCase()} risk`);
        } else this.node('impact', 'skipped', 'graph not ready');
      }
      // Enhancement 2: deterministic gates before any model judge. A failure goes straight back to the generator.
      const qaTools = this.tools('read', { qa: true });
      if (on('gates')) {
        this.node('qa', 'running', 'gates');
        const loopable = round < maxRounds && room();
        gates = await X.runGates(this.ws, qaTools, { request: String(prompt ?? ''), since: started, placeholders: placeholderLoop || !loopable ? 'note' : 'fail' });
        enh('gates', { issues: gates.issues, checked: gates.checked, notices: gates.notices, round }, (gates.issues.length ? `Gates: ${countLabel(gates.issues.length, 'problem')} in ${countLabel(gates.checked, 'file')}` : `Gates passed on ${countLabel(gates.checked, 'changed file')}`) + X.noticeNote(gates));
        if (gates.issues.length) {
          gateFails++;
          if (loopable) {
            placeholderLoop ||= gates.issues.some((issue) => issue.kind === 'placeholder');
            findings = gates.issues.map((i) => ({ criterion: `GATE ${i.kind}`, status: 'FAIL', detail: `${i.file}: ${i.message}` }));
            verdict = 'FAIL';
            escalate = !!fast;
            this.node('qa', 'failed', `round ${round} · gates`);
            this.emit({ type: 'loopback', round: round + 1 });
            continue;
          }
        }
      }
      // The project's own verify command, once the gates pass and before any model judge. A failure takes the gates'
      // loopback: its trimmed output goes straight back to the generator.
      verified = null;
      if (!gates?.issues.length) {
        if (verifying) this.node('verify', 'running', `round ${round}`);
        verified = await this.runVerify({ agent: 'generator', round, rounds: maxRounds, note: summary });
        if (verifying) {
          const skipped = this.verifying?.declined ? 'declined' : this.verifying?.plan?.command ? 'could not run' : 'no verify command';
          this.node('verify', !verified ? 'skipped' : verified.passed ? 'done' : 'failed', verified ? `round ${round} · ${verified.passed ? 'passed' : exitText(verified.exit)}` : skipped);
        }
        if (verified && !verified.passed) {
          gateFails++;
          if (round < maxRounds && room()) {
            findings = [verifyFinding(verified, true)];
            verdict = 'FAIL';
            escalate = !!fast;
            this.emit({ type: 'loopback', round: round + 1 });
            continue;
          }
        }
      }
      // Enhancement 3: run the contract's checks in the preview.
      if (previewChecks) {
        checks = await X.runChecks(criteria, qaTools);
        const ran = checks.filter((c) => c.ok !== null);
        enh('checks', { total: criteria.length, runnable: criteria.filter((c) => c.check).length, results: checks }, `Checks: ${ran.filter((c) => c.ok).length} of ${ran.length} passed`);
      }
      // Enhancement 4: blast radius.
      if (on('risk')) {
        risk = X.riskOf(this.ws);
        // the graph's blast radius sharpens the file-level estimate
        if (gi && gi.changed) {
          const r = risk as any;
          r.score = Math.max(Number(r.score) || 0, Math.min(100, Math.round(gi.score * 2)));
          if (gi.risk === 'HIGH') r.tier = 'high';
          else if (gi.risk === 'MEDIUM' && r.tier === 'low') r.tier = 'medium';
          r.reasons = [...(r.reasons || []), `graph: ${gi.affected} dependants in ${gi.flows} flows`];
        }
        enh('risk', risk, `Risk ${risk.tier} (${risk.score}/100)`);
      }
      // QA
      this.node('qa', 'running', repair ? 'auto-repair' : `round ${round}`);
      this.emit({ type: 'phase', agent: 'evaluator', title: `Evaluator · round ${round}`, detail: 'Clicking through the running app like a user' });
      const extras = [
        graphNote,
        gates && gates.issues.length ? `Deterministic gates still report:\n${gates.issues.map((i) => `- ${i.file}: ${i.message}`).join('\n')}` : '',
        gates?.notices?.length ? `The gates also noted placeholder text, which the generator had one round to replace (a note, judge it against the request):\n${gates.notices.map((i) => `- ${i.file}: ${i.message}`).join('\n')}` : '',
        verified && !verified.passed ? `The project's verify command \`${verified.command}\` still fails (${exitText(verified.exit)}):\n${verified.digest}` : '',
        checks.length ? `Contract check results (ran in the preview):\n${checks.map((c) => `- ${c.id}: ${c.ok === null ? 'not run' : c.ok ? 'PASS' : 'FAIL'} (${c.detail})`).join('\n')}` : '',
        risk && risk.tier === 'high' ? `This change is HIGH RISK (${risk.reasons.join('; ')}). Also review it as a security engineer: input validation, auth and authorisation checks, secrets, injection, unsafe HTML.` : '',
        rules.length ? `Project rules to check (report each violation as a finding with criterion "RULE n" and status FAIL):\n${rules.map((r, i) => `R${i + 1}. ${r}`).join('\n')}` : '',
      ].filter(Boolean).join('\n\n');
      const specShape = on('drift') ? `, "spec": [{"feature": "feature name from the spec", "status": "present"|"missing"|"broken"}]` : '';
      // The evaluator may use the steps held back for it; only the receipt's write stays reserved.
      this.held = Math.min(receiptStep, reserve);
      this.heldFor = 'the receipt';
      const qa = await this.json(
        'evaluator',
        this.sys(
          'a skeptical QA engineer',
          `LLM-built apps often look finished but break when used. Find out. Do not praise; do not talk yourself out of real bugs.\nMethod: call check_preview first (if the workspace has a page), then run_in_preview to exercise each contract item like a user, batching several checks per script. Use at most ${EVALUATOR_TOOL_CALLS} tool calls in total; later calls are refused. Read code when behaviour is unclear.\n${rubricFor(threshold)}\nYour FINAL message must be ONLY JSON: {"scores": {"product_depth": n, "functionality": n, "visual_design": n, "code_quality": n}, "findings": [{"criterion": "C1", "status": "PASS"|"FAIL", "detail": "evidence; for FAIL name the file/function and the fix"}]${specShape}, "verdict": "PASS"|"FAIL", "summary": str}`,
        ),
        `Round ${round}. Contract:\n${criteria.map((c: any) => `${c.id}. ${c.text} — verify: ${c.verify || 'use the app'}`).join('\n')}${on('drift') ? `\n\nSpec features to account for: ${(spec.features || []).map((f: any) => f.name).join('; ')}` : ''}${extras ? '\n\n' + extras : ''}\n\nGenerator's note:\n${summary.slice(0, 1500)}`,
        // The limit is enforced, not only asked for: each round's evaluator gets its own count.
        { tools: capTools(qaTools, EVALUATOR_TOOL_CALLS), max_tokens: 6000 },
      );
      this.checkAbort();
      const assessment = evaluate(qa, threshold, criteria.map(c => c.id));
      const scores = assessment.scores;
      lastScores = scores;
      findings = assessment.findings;
      for (const check of checks) {
        if (check.ok !== true) findings.push({ criterion: `CHECK ${check.id}`, status: 'FAIL', detail: check.detail });
      }
      for (const issue of gates?.issues ?? []) {
        findings.push({ criterion: `GATE ${issue.kind}`, status: 'FAIL', detail: `${issue.file}: ${issue.message}` });
      }
      if (verified && !verified.passed) findings.push(verifyFinding(verified, false));
      // Enhancement 8: spec fidelity; missing or broken features become repair items.
      if (on('drift')) {
        fidelity = specCoverage(spec, qa);
        const { missing } = fidelity;
        enh('drift', fidelity, `Spec fidelity ${fidelity.present}/${fidelity.total}`);
        missing.forEach((m: string) => findings!.push({ criterion: 'SPEC', status: 'FAIL', detail: `Feature ${m}: restore it` }));
      }
      if (rules.length) {
        violated = findings!.filter((f: any) => /^RULE\s*\d+/i.test(f.criterion) && f.status !== 'PASS').map((f: any) => rules[Number(String(f.criterion).replace(/\D/g, '')) - 1]).filter(Boolean);
        X.rememberViolations(violated);
        enh('rules', { count: rules.length, violated }, violated.length ? `${violated.length} project rule${violated.length > 1 ? 's' : ''} violated` : 'All project rules followed');
      }
      const pass = findings.length > 0 && findings.every(item => item.status === 'PASS');
      verdict = pass ? 'PASS' : 'FAIL';
      if (!pass && fast) escalate = true;
      this.emit({ type: 'score', round, scores, findings, verdict, summary: qa?.summary || '', threshold });
      this.node('qa', pass ? 'done' : 'failed', `round ${round} · ${verdict}`);
      if (pass || !room()) break;
      if (round < maxRounds) this.emit({ type: 'loopback', round: round + 1 });
    }
    const roundsRun = Math.min(round, maxRounds);
    this.node('ship', verdict === 'PASS' ? 'done' : 'failed', verdict === 'PASS' ? 'contract met' : 'verification failed');
    const changed: string[] = (typeof this.ws.changes === 'function' ? this.ws.changes() : []).map((c: any) => c.path).filter((p: string) => p !== 'RECEIPT.md');
    // Enhancement 1: the receipt, written into the workspace so it ships with the change.
    this.held = 0;
    if (on('receipt')) {
      const md = X.buildReceipt({
        title: spec.title || String(prompt).slice(0, 60), prompt: String(prompt || ''), verdict: verdict || 'FAIL', model: this.client.model, routed, rounds: roundsRun,
        usage: this.usage, ms: Date.now() - t0, criteria, findings: findings || [], scores: lastScores, threshold, gates, checks, risk, rules, violated, fidelity, changes: changed,
        verify: this.verifyReceipt(),
      });
      try {
        // Receipts contain the task and review details. Apply the same approval,
        // budget and diff reporting as every other workspace write.
        const writer = this.tools('write').find(tool => tool.name === 'write_file');
        if (!writer) throw new Error('Workspace writing is unavailable.');
        await this.runTool('harness', writer, { path: 'RECEIPT.md', content: md });
        enh('receipt', { path: 'RECEIPT.md', bytes: md.length, written: true }, 'RECEIPT.md written: it becomes the pull request description when you ship');
      } catch (error) {
        if (error.aborted) throw error;
        this.checkAbort();
        const reason = String(error.message || error);
        enh('receipt', { path: 'RECEIPT.md', written: false, rejected: !!error.rejected, reason }, 'RECEIPT.md was not written. ' + reason);
        // Declining the write is the user's choice. Any other failure shows in the run, not only in the trace.
        if (!error.rejected) this.emit({ type: 'error', message: `RECEIPT.md was not written: ${reason}` });
      }
    }
    // Enhancement 10: trust telemetry for this project, by area.
    if (on('trust')) {
      const rec = X.recordTrust(this.ws.name || this.ws.id || 'project', changed.map(areaOf), verdict === 'PASS', gateFails, roundsRun);
      enh('trust', rec, `Trust: ${rec.passes} of ${countLabel(rec.runs, 'run')} passed in this project`);
    }
    return { text: summary, verdict };
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type HarnessMethods = typeof harnessMethods;
