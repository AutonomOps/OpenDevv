/**
 * OpenDevv-v0/view/agents.ts
 *
 * How agents, node states, run statuses and strategies are labelled and coloured.
 */
import { I } from './icons';

const AGENT = {
  builder: ['Builder', 'var(--accent)'],
  planner: ['Planner', 'var(--info)'],
  generator: ['Generator', 'var(--accent)'],
  evaluator: ['Evaluator', 'var(--warn)'],
  lead: ['Lead', 'var(--tier-tribal)'],
  integrator: ['Integrator', 'var(--ok)'],
  harness: ['Harness', 'var(--text-3)'],
};

const WORKER_COLORS = ['var(--tier-episodic)', 'var(--info)', 'var(--tier-tribal)', 'var(--sun)'];

export function agentMeta(a?: any) {
  if ((AGENT as any)[a]) return { label: (AGENT as any)[a][0], color: (AGENT as any)[a][1] };
  if (String(a).startsWith('worker:')) {
    const id = a.slice(7);
    return { label: 'Worker ' + id, color: WORKER_COLORS[(id.charCodeAt(0) - 65 + 4) % 4] };
  }
  return { label: String(a || 'Agent'), color: 'var(--text-3)' };
}

export const STATE = {
  idle: { label: 'idle', orb: 'var(--surface-control)', ring: 'none', fg: 'var(--text-3)', line: 'var(--line-2)' },
  running: {
    label: 'running',
    orb: 'var(--accent-grad)',
    ring: '0 0 0 4px var(--accent-soft), 0 0 22px var(--accent-glow)',
    fg: 'var(--text-1)',
    line: 'var(--accent)',
  },
  waiting: {
    label: 'needs you',
    orb: 'var(--warn)',
    ring: '0 0 0 4px var(--warn-soft)',
    fg: 'var(--warn-ink)',
    line: 'var(--warn)',
  },
  done: { label: 'done', orb: 'var(--ok)', ring: 'none', fg: 'var(--text-1)', line: 'var(--ok)' },
  failed: {
    label: 'failed',
    orb: 'var(--crit)',
    ring: '0 0 0 4px var(--crit-soft)',
    fg: 'var(--crit-ink)',
    line: 'var(--crit)',
  },
  skipped: {
    label: 'skipped',
    orb: 'var(--surface-control)',
    ring: 'none',
    fg: 'var(--text-4)',
    line: 'var(--line-2)',
  },
};

export const STATUS = {
  running: ['Running', 'var(--accent)'],
  done: ['Done', 'var(--ok)'],
  failed: ['Failed', 'var(--crit)'],
  attention: ['Open findings', 'var(--warn)'],
  waiting: ['Plan ready', 'var(--warn)'],
  stopped: ['Stopped', 'var(--idle)'],
  idle: ['New', 'var(--text-4)'],
};

export const STRATEGY_INFO = {
  solo: {
    label: 'Solo',
    desc: 'One agent with a todo list. Context resets with a structured handoff when a pass runs long.',
    icon: I.person,
  },
  harness: {
    label: 'Harness',
    desc: 'Planner expands the prompt into a spec, generator and evaluator agree a sprint contract, then build ⇄ QA rounds until every score clears the threshold.',
    icon: I.loop,
  },
  swarm: {
    label: 'Swarm',
    desc: 'A lead splits the work into packages with enforced file ownership, workers build in parallel, an integrator wires them up, an evaluator checks the result.',
    icon: I.users,
  },
  plan: {
    label: 'Plan',
    desc: 'Read-only exploration that ends in a step list you approve before anything is written.',
    icon: I.map,
  },
};
