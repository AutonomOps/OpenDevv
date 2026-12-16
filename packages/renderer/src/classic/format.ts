/**
 * OpenDevv-v0/view/format.ts
 *
 * Small formatters for relative times, clocks, token counts and dollars.
 */
export const ago = (t?: any) => {
  const s = (Date.now() - t) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + 'm';
  if (s < 86400) return Math.round(s / 3600) + 'h';
  return Math.round(s / 86400) + 'd';
};

export const clock = (ms?: any) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const tok = (n?: any) =>
  n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n || 0));

export const usd = (n?: any) => (n < 0.01 ? '<$0.01' : '$' + n.toFixed(n < 1 ? 3 : 2));

// The per-run badge and summary must agree even for partial provider totals.
export function usageCost(usage?: { cost: number; in: number; out: number; unpriced?: boolean }) {
  if (!usage || !(usage.in + usage.out > 0)) return '—';
  return usage.unpriced || !Number.isFinite(usage.cost) || usage.cost <= 0 ? 'Unpriced' : '≈ ' + usd(usage.cost);
}

export const statsOf = (s?: any) => {
  const m = String(s || '').match(/\+(\d+)\s*[−-](\d+)/);
  return m ? { add: +m[1], del: +m[2] } : null;
};
