import { compareBranches } from '../../../workspaces/src/github';
import type { Workspace } from '../../../workspaces/src/Workspace';
import type { Store } from './Store';

interface Comparison {
  base: string;
  head: string;
  pending?: symbol;
  result?: Awaited<ReturnType<typeof compareBranches>>;
  message?: string;
  limit: number;
}

const comparisons = new WeakMap<Workspace, Comparison>();

export function branchValues(st: Store) {
  const ws = st.ws;
  if (ws?.kind !== 'github') return {};
  const initial: Comparison = { base: ws.meta.defaultBranch, head: ws.meta.branch === ws.meta.defaultBranch ? '' : ws.meta.branch, limit: 50 };
  const state = comparisons.get(ws) ?? initial;
  comparisons.set(ws, state);
  const active = () => !st.disposed && st.ws === ws;
  const change = (field: 'base' | 'head') => (event: Event) => {
    if (!active()) return;
    state[field] = (event.target as HTMLInputElement).value;
    state.pending = state.result = state.message = undefined;
    // React must receive the next controlled value before the input event ends.
    st.onChange();
  };
  return {
    branchBase: state.base, branchHead: state.head,
    onBranchBase: change('base'), onBranchHead: change('head'),
    comparing: !!state.pending,
    compareLabel: state.pending ? 'Comparing…' : 'Compare',
    branchMessage: state.message || '',
    branchRows: state.result?.rows.slice(0, state.limit).map(row => ({ ...row, key: row.path })) ?? [],
    branchMore: (state.result?.rows.length ?? 0) > state.limit,
    onBranchMore: () => { state.limit += 50; st.changed(); },
    async onBranchCompare() {
      if (!active() || state.pending) return;
      const request = state.pending = Symbol();
      state.result = state.message = undefined;
      state.limit = 50;
      st.changed();
      try {
        const result = await compareBranches(ws, state.base.trim(), state.head.trim());
        if (state.pending !== request || !active()) return;
        state.result = result;
        const count = result.rows.length;
        state.message = result.base.slice(0, 10) + ' → ' + result.head.slice(0, 10) + ' · ' +
          count + (count === 1 ? ' changed path' : ' changed paths');
      } catch (error) {
        if (state.pending === request && active()) state.message = error instanceof Error ? error.message : 'Could not compare these branches.';
      } finally {
        if (state.pending === request) state.pending = undefined;
        if (active()) st.changed();
      }
    },
  };
}
