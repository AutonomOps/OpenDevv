/**
 * OpenDevv-v0/engine/strategies/solo.ts
 *
 * Solo: one agent with a todo list. When a pass runs out of turns it gets a context reset and a structured handoff.
 */
import { runGates, enhOn } from '../enhance';
import { buildRules } from '../rules';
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
    const system = this.sys('a senior software engineer', buildRules(this.ws));
    const before = this.ws.snapshot();
    const text = await this.loop({ agent: 'builder', system, prompt, history, tools: this.tools('write'), passes: 3 });
    this.checkAbort();
    const incomplete = !text?.trim() || this.budgetHit || this.todos.builder?.some((todo: any) => todo.status !== 'completed');
    this.node('agent', incomplete ? 'failed' : 'done');
    const changes = this.ws.changes().filter(c => before.get(c.path) !== c.after);
    if (incomplete || !changes.length || !enhOn(this.s, 'gates')) {
      this.node('verify', 'skipped', incomplete ? 'unfinished work' : changes.length ? 'checks disabled' : 'no changes to check');
      this.node('done', incomplete ? 'failed' : 'done');
      return { text, verdict: incomplete ? 'FAIL' : null };
    }
    this.node('verify', 'running');
    const gates = await runGates({
      changes: () => changes,
      read: (path: string) => this.ws.read(path),
    }, this.tools('read', { qa: true }));
    this.checkAbort();
    this.emit({ type: 'enh', kind: 'gates', data: gates });
    if (gates.issues.length) {
      this.node('verify', 'failed', gates.issues[0].message);
      this.node('done', 'failed');
      return { text, verdict: 'FAIL' };
    }
    // A syntax check is useful evidence, but it cannot certify the full task.
    this.node('verify', gates.checked ? 'done' : 'skipped', gates.checked ? `${gates.checked} files checked` : 'no applicable checks');
    this.node('done', 'done');
    return { text };
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type SoloMethods = typeof soloMethods;
