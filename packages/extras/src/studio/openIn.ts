/**
 * extras/studio/openIn.ts
 *
 * "Open in …" for Studio answers: hand the text to another chat product. Every route copies the text first, so the
 * user can always paste it. Products that read a prefill parameter get it as well when the text is short enough
 * (Claude truncates `q` at roughly 14,000 characters; we stop at 12,000). Sources: docs/research-studio-tools.md.
 *
 * Only the user's own text goes into these links: a prefilled link types into the user's signed-in assistant.
 */
import { CHAT_PRODUCTS } from '../amplify/library';
import { copyText } from '../state';

/** Prefill URL builders for products that read one. */
const PREFILL: Record<string, (q: string) => string> = {
  claude: (q) => 'https://claude.ai/new?q=' + q,
  chatgpt: (q) => 'https://chatgpt.com/?q=' + q,
  perplexity: (q) => 'https://www.perplexity.ai/search?q=' + q,
};

/** The products offered under a Studio answer, in menu order. */
export const OPEN_IN = ['claude', 'chatgpt', 'gemini', 'perplexity', 'deepseek', 'mistral', 'copilot']
  .map((id) => CHAT_PRODUCTS.find((p) => p.id === id))
  .filter((p): p is (typeof CHAT_PRODUCTS)[number] => !!p);

export const PREFILL_LIMIT = 12_000;

/** Readable text colour on a product's brand colour (white or ink). */
function inkOn(hex: string): string {
  const n = parseInt((hex || '#000000').slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 150 ? '#0B1020' : '#FFFFFF';
}

/**
 * The one "Open in …" menu every Extras tool shows (Studio tools, Amplify, Prompt Lab, 1 Million Prompts): the same
 * products in the same order, the same item shape. `onPick` does the tool's own copy / prefill / checks.
 */
export function openInMenu(onPick: (id: string) => void): { key: string; label: string; name: string; color: string; ink: string; initial: string; prefill: boolean; onClick: () => void }[] {
  return OPEN_IN.map((p) => ({ key: p.id, label: p.name, name: p.name, color: p.color, ink: inkOn(p.color), initial: p.name.charAt(0), prefill: ['claude', 'chatgpt', 'perplexity'].includes(p.id), onClick: () => onPick(p.id) }));
}

/** The URL that opens `productId` with `text` (prefilled when supported and short enough). */
export function openUrl(productId: string, text: string): { url: string; prefilled: boolean } {
  const p = CHAT_PRODUCTS.find((x) => x.id === productId);
  const base = p ? p.url : 'https://claude.ai/new';
  const make = PREFILL[productId];
  if (make && text && text.length <= PREFILL_LIMIT) return { url: make(encodeURIComponent(text)), prefilled: true };
  return { url: base, prefilled: false };
}

/**
 * Copies `text`, then opens the product in a new tab. Resolves with a short status line for the toast:
 * whether the text was prefilled, or is on the clipboard to paste.
 */
export async function openIn(productId: string, text: string): Promise<string> {
  const p = CHAT_PRODUCTS.find((x) => x.id === productId);
  const name = p ? p.name : 'the chat';
  const copied = await copyText(text);
  const { url, prefilled } = openUrl(productId, text);
  const w = window.open(url, '_blank', 'noopener');
  if (!w) return copied ? `Pop-up blocked. The text is copied; open ${name} and paste it.` : `Pop-up blocked and the clipboard is unavailable.`;
  if (prefilled) return `Opened ${name} with the text filled in (also copied).`;
  return copied ? `Opened ${name}. The text is copied; paste it there.` : `Opened ${name}. Copy the text from here; the clipboard is blocked.`;
}
