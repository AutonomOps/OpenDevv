/**
 * packages/harness/src/models.ts
 *
 * Model catalogue, list prices per million tokens and the token estimate used when a provider reports no usage.
 */
export const MODELS = [
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', price: [1, 5], note: 'Fast · default' },
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', price: [3, 15], note: 'Stronger builds' },
  { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', price: [5, 25], note: 'Own API key' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', price: [0.1, 0.5], note: 'Own API key' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', price: [2, 10], note: 'Own API key' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', price: [4, 20], note: 'Own API key' },
];

import { priceOf } from '../../providers/src/pricing';
import { flatRate } from '../../providers/src/providers';
import { DEFAULT_PROFILE } from './context/profile';

/* Estimated USD per million tokens [input, output]. Actual rates depend on provider and tier. */
export const EXTRA_PRICES = {
  'deepseek-flash': [0.3, 1.2],
  'deepseek-v4-pro': [1.32, 3.96],
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.1-pro-preview': [2, 12],
  'gemini-2.5-flash': [0.3, 2.5],
};

/** The default profile's window. modelProfile(settings) resolves the window of the model a run actually uses. */
export const CONTEXT_WINDOW = DEFAULT_PROFILE.window;
export { modelProfile, type ModelProfile } from './context/profile';

/**
 * List price [input, output] in USD per million tokens for a model on a provider, or null when OpenDevv does not know
 * it (the meters then say "not priced" instead of guessing).
 *   - the user's own server (hosted) and flat-fee plans (Claude / ChatGPT through their CLIs, GLM Coding Plan): [0, 0]
 *   - known models: the tables here, then packages/providers/src/pricing.ts (Kimi, GLM, MiniMax, premium references)
 */
export const priceFor = (id?: any, provider?: string): number[] | null => {
  if (provider && flatRate(provider)) return [0, 0];
  const bare = String(id || '')
    .split('/')
    .pop() || '';
  const known = (EXTRA_PRICES as Record<string, number[]>)[bare] || (MODELS.find((m) => m.id === bare) || { price: null as number[] | null }).price;
  return known || priceOf(bare) || null;
};

export const est = (s?: any) => Math.ceil(String(s || '').length / 4);
