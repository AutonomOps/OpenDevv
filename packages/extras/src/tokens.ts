/**
 * extras/tokens.ts
 *
 * Token estimates and context budgets. Exact counts depend on each model's tokenizer; for budgeting a prompt the
 * usual approximations are close enough: about 4 characters per token for English prose, and fewer for code, where
 * symbols and short identifiers split into more tokens. Every number shown from here is labelled as an estimate.
 */

/** Estimated tokens for a piece of text (code-aware). */
export function estimateTokens(text: string): number {
  const s = String(text || '');
  if (!s) return 0;
  const symbols = (s.match(/[{}()[\];,.<>=+\-*/\\|&!?:'"`]/g) || []).length;
  const symbolShare = symbols / s.length; // ~0.02 in prose, ~0.15 in dense code
  const charsPerToken = symbolShare > 0.08 ? 3.3 : symbolShare > 0.04 ? 3.7 : 4.1;
  return Math.ceil(s.length / charsPerToken);
}

/**
 * Context windows (input tokens) for the budget bar, by size class rather than model name: names change every few
 * months, sizes cluster. As of December 2026 the frontier models from Anthropic (Claude 4.6 and later), OpenAI
 * (GPT-5.5 and later) and Google (Gemini 3.x) sit around one million tokens; budget tiers stay smaller.
 * Sources and dates: docs/research-2026.md.
 */
export const CONTEXT_BUDGETS: { id: string; label: string; tokens: number }[] = [
  { id: 'frontier', label: '1M · Claude, GPT-5.5+, Gemini 3', tokens: 1_000_000 },
  { id: 'mini', label: '400K · GPT mini / nano', tokens: 400_000 },
  { id: 'haiku', label: '200K · Claude Haiku 4.5', tokens: 200_000 },
  { id: 'legacy', label: '128K · older models', tokens: 128_000 },
  { id: 'local', label: '32K · local models', tokens: 32_000 },
];

/**
 * Share of the window after which answers degrade noticeably on long inputs ("context rot"). 2026 practice is to
 * compact or trim before crossing it, so the budget bar marks it.
 */
export const CONTEXT_ROT_SHARE = 0.6;

/** "12.4K" style formatting. */
export function fmtTokens(n: number): string {
  return n >= 1_000_000 ? (n / 1_000_000).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(n >= 10_000 ? 0 : 1) + 'K' : String(n);
}
