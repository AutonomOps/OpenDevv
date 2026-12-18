/**
 * packages/harness/src/strategies/lite.ts
 *
 * Lite: the harness without a planner, contract, rubric or reviewer, for models that build well enough but judge
 * poorly. One builder works on the request, then deterministic checks decide: the built-in gates (enhance.ts) and the
 * project's own verify command (verify/run.ts). A failure goes back to the builder as a trimmed digest. Check rounds
 * follow Settings → Harness rounds, plus the automatic repair round when it is on.
 *
 * Verdict: PASS when at least one check ran and every check passed, FAIL when checks still fail after the last round
 * (or the builder did not finish), none when nothing could be checked or a verify that failed could not run again.
 */
import { enhOn } from '../enhance';
import type { Engine } from '../Engine';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const liteMethods = {
  async runLite(this: Engine, prompt?: any, history?: any) {
    const rounds = Math.max(1, Math.min(4, Number(this.s.maxRounds) || 2)) + (enhOn(this.s, 'reask') ? 1 : 0);
    this.emit({
      type: 'graph',
      strategy: 'lite',
      nodes: [
        ['input', 'Request'],
        ['agent', 'Builder'],
        ['verify', 'Checks'],
        ['done', 'Done'],
      ],
    });
    this.node('input', 'done');
    this.node('agent', 'running');
    const system = this.sys(
      'a senior software engineer',
      this.rules("- No reviewer grades this work: the built-in checks and the project's own verify command decide whether it passes.\n"),
    );
    const before = this.ws.snapshot();
    let text = await this.loop({ agent: 'builder', system, prompt, history, tools: this.tools('write'), passes: this.buildPasses(3), budgeted: true });
    this.checkAbort();
    const unfinished = !text?.trim() || this.budgetHit || !!this.cutShort?.builder || this.todos.builder?.some((todo: any) => todo.status !== 'completed');
    this.node('agent', unfinished ? 'failed' : 'done');
    // This run's changes, again after every fix round: a fix may touch other files.
    const changes = () => this.ws.changes().filter(c => before.get(c.path) !== c.after);
    if (unfinished || !changes().length) {
      this.node('verify', 'skipped', unfinished ? 'unfinished work' : 'no changes to check');
      this.node('done', unfinished ? 'failed' : 'done');
      return { text, verdict: unfinished ? 'FAIL' : null };
    }
    const gates = enhOn(this.s, 'gates');
    // Placeholder text gets one fix round in a run. After it, or when no fix round can follow, it is noted, never the
    // reason the run fails (enhance.ts runGates).
    let placeholderRound = false;
    for (let round = 1; ; round++) {
      this.node('verify', 'running', round > 1 ? `after fix round ${round - 1}` : undefined);
      const placeholders = placeholderRound || round >= rounds || this.budgetHit ? 'note' : 'fail';
      const check = await this.checkChanges({ agent: 'builder', round, rounds, gates, changes, note: text, request: String(prompt ?? ''), since: before, placeholders });
      if (check.unverified) {
        // The verify command failed before and could not run after the fix: no evidence for a verdict.
        this.node('verify', 'skipped', 'verify did not run after it failed');
        this.node('done', 'done', 'no verdict');
        return { text, verdict: null };
      }
      if (check.passed) {
        this.node('verify', check.ran ? 'done' : 'skipped', this.checkLabel(check));
        this.node('done', 'done', check.ran ? 'checks passed' : 'nothing to check');
        return { text, verdict: check.ran ? 'PASS' : null };
      }
      this.node('verify', 'failed', this.checkLabel(check));
      if (round >= rounds || this.budgetHit) {
        this.node('done', 'failed', 'checks failed');
        return { text, verdict: 'FAIL' };
      }
      placeholderRound ||= !!check.gates?.issues.some((issue) => issue.kind === 'placeholder');
      this.emit({ type: 'loopback', round: round + 1 });
      this.node('agent', 'running', `fix round ${round}`);
      this.emit({ type: 'phase', agent: 'builder', title: `Builder · fix round ${round}`, detail: 'Fixing what the checks found' });
      const brief = this.fixBrief(check, String(prompt ?? ''), round, rounds - 1);
      text = (await this.loop({ agent: 'builder', system, prompt: brief, tools: this.tools('write'), passes: 2 })) || text;
      this.checkAbort();
      this.node('agent', 'done', `fix round ${round}`);
    }
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type LiteMethods = typeof liteMethods;
