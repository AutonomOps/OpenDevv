/**
 * opendevv/app/views/strategies.ts
 *
 * Lite on the OpenDevv page. The classic tables (classic/agents.ts STRATEGY_INFO) describe Solo, Harness, Swarm and
 * Plan; this section adds Lite next to them in the composer's strategy picker, the strategy cards and every label the
 * classic view would otherwise show as Solo, without changing the classic pages.
 */
import { STRATEGY_INFO } from '../../classic/agents';
import type { ViewCtx } from './ctx';

/** Lite (harness/src/strategies/lite.ts): one builder, then deterministic checks decide. */
export const LITE_INFO = {
  label: 'Lite',
  desc: "One builder, then deterministic checks decide: the built-in gates and the project's verify command, with fix rounds on failure. No contract, rubric or reviewer.",
  icon: 'M13 2L4 14h7l-1 8 9-12h-7z',
};

/** The composer's strategies, in picker order. */
export const PICKER = ['solo', 'lite', 'harness', 'swarm'];

const infoOf = (id: string) => (id === 'lite' ? LITE_INFO : (STRATEGY_INFO as any)[id] || STRATEGY_INFO.solo);

export function strategySection({ st, s, out }: ViewCtx): void {
  out.strategies = PICKER.map((id) => {
    const on = st.strategy === id;
    return {
      key: id,
      label: infoOf(id).label,
      icon: infoOf(id).icon,
      tip: infoOf(id).desc,
      active: on,
      bg: on ? 'var(--accent-soft)' : 'transparent',
      fg: on ? 'var(--accent-ink)' : 'var(--text-2)',
      border: on ? 'var(--accent)' : 'transparent',
      onClick: () => st.setStrategy(id),
    };
  });
  out.strategyCards = [...PICKER, 'plan'].map((id) => ({ key: id, label: infoOf(id).label, desc: infoOf(id).desc, icon: infoOf(id).icon }));
  const r = s && s.run;
  if ((r ? r.strategy : st.strategy) === 'lite') {
    out.stratTitle = LITE_INFO.label;
    out.stratDesc = LITE_INFO.desc;
  }
  if (r && r.strategy === 'lite') out.stratLabel = LITE_INFO.label;
  // Requests sent with Lite: the classic block label falls back to Solo for a strategy it does not know.
  if (!s || !Array.isArray(out.blocks)) return;
  const lite = new Map<string, any>();
  for (const b of s.blocks) if (b.type === 'user' && b.strategy === 'lite' && b.mode !== 'plan') lite.set(b.id, b);
  if (!lite.size) return;
  for (const vb of out.blocks) {
    const b = lite.get(vb.key);
    if (b) vb.modeLabel = `${LITE_INFO.label} · ${b.mode === 'auto' ? 'Auto' : 'Ask'}`;
  }
}
