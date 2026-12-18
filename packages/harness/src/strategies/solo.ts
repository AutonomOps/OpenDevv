/**
 * OpenDevv-v0/engine/strategies/solo.ts
 *
 * Solo: one agent with a todo list. When a pass runs out of turns it gets a context reset and a structured handoff.
 * After its passes the changes are checked: the built-in gates, then the project's verify command (verify/run.ts). A
 * failure goes back to the agent as a trimmed digest for up to `verifyRounds` fix rounds (Settings). With verify
 * switched off, a failed gate ends the run as before.
 */
import { enhOn } from '../enhance';
import { verifyEnabled, verifyRounds } from '../verify/detect';
import type { Engine } from '../Engine';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const soloMethods = {
  async runSolo(this: Engine, prompt?: any, history?: any) {
    this.emit({
      type: 'graph',
      strategy: 'solo',
      nodes: [
        ['input', 'Request'],
        ['agent', 'Builder'],
        ['verify', 'Verify'],
        ['done', 'Done'],
      ],
    });
    this.node('input', 'done');
    this.node('agent', 'running');
    const system = this.sys('a senior software engineer', this.rules());
    const before = this.ws.snapshot();
    let text = await this.loop({ agent: 'builder', system, prompt, history, tools: this.tools('write'), passes: this.buildPasses(3), budgeted: true });
    this.checkAbort();
    const incomplete = !text?.trim() || this.budgetHit || !!this.cutShort?.builder || this.todos.builder?.some((todo: any) => todo.status !== 'completed');
    this.node('agent', incomplete ? 'failed' : 'done');
    // This run's changes, again after every fix round: a fix may touch other files.
    const changes = () => this.ws.changes().filter(c => before.get(c.path) !== c.after);
    const gates = enhOn(this.s, 'gates');
    const verifying = verifyEnabled(this.s);
    if (incomplete || !changes().length || !(gates || verifying)) {
      this.node('verify', 'skipped', incomplete ? 'unfinished work' : changes().length ? 'checks disabled' : 'no changes to check');
      this.node('done', incomplete ? 'failed' : 'done');
      return { text, verdict: incomplete ? 'FAIL' : null };
    }
    const rounds = verifying ? verifyRounds(this.s) : 0;
    // Placeholder text gets one fix round in a run. After it, or when no fix round can follow, it is noted, never the
    // reason the run fails (enhance.ts runGates).
    let placeholderRound = false;
    for (let round = 1; ; round++) {
      this.node('verify', 'running', round > 1 ? `after fix round ${round - 1}` : undefined);
      const placeholders = placeholderRound || round > rounds || this.budgetHit ? 'note' : 'fail';
      const check = await this.checkChanges({ agent: 'builder', round, rounds: rounds + 1, gates, changes, note: text, request: String(prompt ?? ''), since: before, placeholders });
      if (check.unverified) {
        // The verify command failed before and could not run after the fix: nothing to report as passed.
        this.node('verify', 'skipped', 'verify did not run after it failed');
        this.node('done', 'done', 'not verified');
        return { text, verdict: null };
      }
      if (check.passed) {
        // Passing checks are useful evidence, but they cannot certify the full task.
        this.node('verify', check.ran ? 'done' : 'skipped', this.checkLabel(check));
        this.node('done', 'done');
        return { text };
      }
      this.node('verify', 'failed', this.checkLabel(check));
      if (round > rounds || this.budgetHit) {
        this.node('done', 'failed');
        return { text, verdict: 'FAIL' };
      }
      placeholderRound ||= !!check.gates?.issues.some((issue) => issue.kind === 'placeholder');
      this.node('agent', 'running', `fix round ${round}`);
      this.emit({ type: 'phase', agent: 'builder', title: `Builder · fix round ${round}`, detail: 'Fixing what the checks found' });
      const brief = this.fixBrief(check, String(prompt ?? ''), round, rounds);
      text = (await this.loop({ agent: 'builder', system, prompt: brief, tools: this.tools('write'), passes: 2 })) || text;
      this.checkAbort();
      this.node('agent', 'done', `fix round ${round}`);
    }
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type SoloMethods = typeof soloMethods;
