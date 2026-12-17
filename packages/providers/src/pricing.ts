/**
 * opendevv/harness/pricing.ts
 *
 * List prices and the "what this would have cost on Opus" comparison shown in the meters.
 */
/* ───────────── prices (USD per 1M tokens, list price, checked 2026-12-04) ───────────── */
export const PRICE = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-haiku-4-5': [1, 5],
  'claude-sonnet-4-5': [3, 15],
  'claude-opus-4-5': [5, 25],
  'deepseek-flash': [0.3, 1.2],
  'deepseek-v4-pro': [1.32, 3.96],
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.1-pro-preview': [2, 12],
  // Paid tier, text and image input: Google's pricing page (ai.google.dev/gemini-api/docs/pricing), checked 2026-12-18
  'gemini-3.1-flash-lite': [0.25, 1.5],
  // Open-weight labs, list prices on the vendors' own APIs (December 2026, docs/model-integrations.md)
  'kimi-k3.1-pro': [2, 10],
  'kimi-k3': [3, 15],
  'kimi-k2.6': [0.95, 4],
  'glm-5.3': [1.4, 4.4],
  'glm-5.3-flashx': [0.37, 1.25],
  'glm-5.3-flash': [0.15, 0.5],
  'MiniMax-M3.1-Flash': [0.15, 0.6],
  'MiniMax-M3': [0.3, 1.2],
  // Premium references for the savings meter (list prices, December 2026)
  'claude-fable-5-2': [8, 40],
  'gpt-6.2-astra': [8, 40],
  'gpt-6.2-sol': [2, 10],
  'gemini-4-neon': [3, 15],
};

export const MODEL_LABEL = {
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-haiku-4-5': 'Claude Haiku 4.5',
  'deepseek-flash': 'DeepSeek V4.1 Flash',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gemini-3.1-pro-preview': 'Gemini 3.1 Pro',
  'kimi-k3.1-pro': 'Kimi K3.1 Pro',
  'kimi-k3': 'Kimi K3',
  'kimi-k2.6': 'Kimi K2.6',
  'glm-5.3': 'GLM-5.3',
  'glm-5.3-flashx': 'GLM-5.3 FlashX',
  'glm-5.3-flash': 'GLM-5.3 Flash',
  'MiniMax-M3.1-Flash': 'MiniMax M3.1 Flash',
  'MiniMax-M3': 'MiniMax M3',
  'claude-fable-5-2': 'Claude Fable 5.2',
  'gpt-6.2-astra': 'GPT-6.2 Astra',
  'gpt-6.2-sol': 'GPT-6.2 Sol',
  'gemini-4-neon': 'Gemini 4 Neon',
};

export const OPUS = 'claude-opus-5-5';

/** List price [input, output] in USD per million tokens for a model id (provider prefixes are ignored). */
export const priceOf = (model?: string): number[] | null => (PRICE as Record<string, number[]>)[String(model || '').split('/').pop() || ''] || null;

export const costOf = (model?: any, inTok?: any, outTok?: any) => {
  const p = priceOf(model);
  return p ? (inTok * p[0] + outTok * p[1]) / 1e6 : null;
};

/** What the same token counts would cost on Opus 5.5, and the difference. */
export function vsOpus(model?: any, inTok?: any, outTok?: any) {
  const actual = costOf(model, inTok, outTok);
  const opus = costOf(OPUS, inTok, outTok);
  if (actual == null || !opus) return null;
  return { actual, opus, saved: Math.max(0, opus - actual), pct: opus ? Math.round((1 - actual / opus) * 100) : 0 };
}
