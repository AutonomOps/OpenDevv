/**
 * OpenDevv-v0/engine/index.ts: public surface of this module family.
 *
 * OpenDevv-v0 · agent engine
 * Model clients (built-in Claude helper or the user's own Anthropic key), the tool belt, permission gates,
 * and three harness strategies drawn from Anthropic's "Harness design for long-running application development":
 *   solo    – one agent loop with todos, context resets + structured handoffs between passes
 *   harness – planner → sprint contract (negotiated) → generator ⇄ skeptical evaluator with hard thresholds
 *   swarm   – lead decomposes into packages with enforced file ownership → parallel workers → integrator → evaluator
 * Plan mode is read-only on every strategy. Everything the agents do is emitted as events for the UI to visualise.
 */
export * from './models';
export * from '../../providers/src/clients/builtin';
export * from '../../providers/src/clients/anthropic';
export * from '../../providers/src/clients/openai';
export * from '../../providers/src/clients/runtime';
export * from '../../providers/src/clients/makeClient';
export * from './mcp';
export * from './rules';
export * from './json';
export * from './Engine';
