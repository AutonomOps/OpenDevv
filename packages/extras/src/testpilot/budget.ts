import { priceOf } from '../../../providers/src/pricing';
import { providerById } from '../../../providers/src/providers';
import type { ChatMessage } from '../../../protocol/src/domain';

export interface PlannedCall {
  system: string;
  prompt: string;
  history: ChatMessage[];
  maxTokens: number;
}

export type Reservation = { reservedProvider?: string; model?: string };

/** Check every batch before sending the first. Use whole microdollars so a
 * limit copied from a refusal admits exactly that plan, even at fractional rates.
 * Reserve one input token per UTF-8 byte plus framing, and the full output cap.
 * This enforces our list-price budget. Providers meter and invoice independently. */
export function reserve(limit: string, provider: string, model: string, calls: PlannedCall[]): Reservation {
  if (limit === '') return {};
  const [dollars, fraction = ''] = limit.split('.');
  const micros = Number(dollars + fraction.padEnd(6, '0'));
  if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(limit) || !Number.isSafeInteger(micros)) {
    throw new Error('Enter a nonnegative USD limit with up to six decimal places, or leave it blank.');
  }
  const route = providerById(provider);
  const price = priceOf(model);
  // Router, custom and subscription models may share a name but not a price.
  const listed = route?.models?.includes(model) ||
    (provider === 'openai' && model.startsWith('gpt-')) ||
    (provider === 'anthropic' && model.startsWith('claude-')) ||
    (provider === 'gemini' && model.startsWith('gemini-'));
  if (route?.group !== 'key' || !listed || model.includes('/') || !Array.isArray(price)) {
    throw new Error('No list price for this connection. Choose a priced model or clear the USD limit.');
  }
  // Refuse unsupported rates rather than rounding a future price down.
  const [input, output] = price.map(rate => Math.round(rate * 100));
  if (input / 100 !== price[0] || output / 100 !== price[1] || input < 0 || output < 0) {
    throw new Error('Unable to price this request. Nothing was sent.');
  }
  const encoder = new TextEncoder();
  let total = 0;
  for (const call of calls) {
    const messages = [{ role: 'system', content: call.system }, ...call.history, { role: 'user', content: call.prompt }];
    const tokens = encoder.encode(JSON.stringify(messages)).length + 256;
    total += tokens * input + call.maxTokens * output;
  }
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('Unable to price this request. Nothing was sent.');
  const required = Math.ceil(total / 100);
  if (required > micros) {
    throw new Error(`This action requires $${(required / 1e6).toFixed(6)} at list prices. Raise your limit or reduce the selection. Nothing was sent.`);
  }
  return { reservedProvider: provider, model };
}
