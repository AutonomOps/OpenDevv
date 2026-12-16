/**
 * OpenDevv-v0/engine/strategies/plan.ts
 *
 * Plan mode: a read-only pass that inspects the workspace and returns a plan the user can build from.
 */
import type { Engine } from '../Engine';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const planMethods = {
  async runPlan(this: Engine, prompt?: any, history?: any) {
    this.emit({
      type: 'graph',
      strategy: 'plan',
      nodes: [
        ['input', 'Request'],
        ['explore', 'Explorer'],
        ['plan', 'Plan'],
        ['approval', 'Your approval'],
      ],
    });
    this.node('input', 'done');
    this.node('explore', 'running', 'reading the workspace');
    const system = this.sys(
      'a senior engineer in plan mode (read-only)',
      `Investigate the relevant files, then produce an implementation plan: call update_todos with 3–10 concrete, verifiable steps (all pending), and reply with the approach, the files you will touch and the main risks. You cannot modify files. Keep code snippets under 10 lines. End with "STATUS: DONE".`,
    );
    const text = await this.loop({
      agent: 'planner',
      system,
      prompt,
      history,
      tools: this.tools('read'),
      max_tokens: 6000,
      passes: 1,
    });
    this.node('explore', 'done');
    this.node('plan', 'done', `${(this.todos.planner || []).length} steps`);
    this.node('approval', 'waiting', 'approve to build');
    this.emit({ type: 'plan-ready', todos: this.todos.planner || [], text });
    return { text };
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type PlanMethods = typeof planMethods;
