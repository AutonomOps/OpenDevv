/**
 * extras/studio/openIn.ts
 *
 * "Open in …" for Studio answers: hand the text to another chat product. Every route tries to copy the text
 * first for manual paste. Products that read a prefill parameter get it as well when the text is short enough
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
export function openInMenu(onPick: (id: string, name: string) => void): { key: string; label: string; name: string; color: string; ink: string; initial: string; prefill: boolean; onClick: () => void }[] {
  return OPEN_IN.map((p) => ({ key: p.id, label: p.name, name: p.name, color: p.color, ink: inkOn(p.color), initial: p.name.charAt(0), prefill: Object.hasOwn(PREFILL, p.id), onClick: () => onPick(p.id, p.name) }));
}

/** The URL that opens `productId` with `text` (prefilled when supported and short enough). */
export function openUrl(productId: string, text: string): { url: string; prefilled: boolean } {
  const p = CHAT_PRODUCTS.find((x) => x.id === productId);
  const base = p ? p.url : 'https://claude.ai/new';
  const make = Object.hasOwn(PREFILL, productId) && PREFILL[productId];
  if (make && text && text.length <= PREFILL_LIMIT) {
    // A selection can end between the two code units of an emoji. Keep
    // the clipboard path available when the URL cannot represent it.
    try { return { url: make(encodeURIComponent(text)), prefilled: true }; }
    catch (error) { if (!(error instanceof URIError)) throw error; }
  }
  return { url: base, prefilled: false };
}

/** Report what we can verify locally. The destination may ignore a prefill or refuse the new tab. */
export async function openIn(productId: string, text: string): Promise<string> {
  const product = CHAT_PRODUCTS.find((x) => x.id === productId);
  if (!product) return 'Choose a valid chat product.';
  if (!text.trim()) return 'Add some text first.';

  const { name } = product;
  const { url, prefilled } = openUrl(productId, text);
  const copied = await copyText(text);
  // A successful noopener launch can return null, exactly like a blocked pop-up.
  try {
    window.open(url, '_blank', 'noopener');
  } catch {
    return copied ? `Couldn't open ${name}. Paste the copied text there manually.` : `Couldn't open ${name}. Copy the text manually.`;
  }
  if (prefilled) return copied
    ? `Text copied. If ${name} didn't fill it in, paste it there.`
    : `Clipboard unavailable. If ${name} didn't fill in the text, copy it manually.`;
  return copied ? `Text copied. Paste it in ${name}.` : `Clipboard unavailable. Copy the text manually and paste it in ${name}.`;
}
