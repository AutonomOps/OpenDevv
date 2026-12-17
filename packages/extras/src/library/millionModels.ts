import { ask, comparisonConnection, resolveSettings, type AskResult } from '../ai';
import { currentProjectModel } from '../projectModel';
import { estimateTokens } from '../tokens';
import { providerById } from '../../../providers/src/providers';

export const TEST_SYSTEM = 'Follow the instructions in the user message. Keep the answer under 400 words.';

/** Filled fields, frameworks and remixes may already have replaced the sample slot. */
export function testPrompt(body: string, sample: string): string {
  const input = sample.trim();
  const slot = '[paste code, files or details]';
  if (!body.includes(slot)) return input ? body + '\n\nSample input:\n' + input : body;
  // A replacement function keeps $&, $1 and other code samples literal.
  return body.replace(slot, () => input || '[no input given: answer with the plan and the questions you would ask]');
}

/** Model overrides stay on the selected connection. Trials and native CLI
 * subscriptions supply their own model, so cannot run a two-model test. */
export function comparisonRoute() {
  if (typeof window === 'undefined') return null;
  let route;
  try { route = resolveSettings(); } catch { return null; } // Damaged connection preferences must not block the catalog.
  if (!route) return null;
  const provider = providerById(route.provider);
  if (!provider || (provider.api !== 'openai' && provider.api !== 'anthropic')) return null;
  const primary = (currentProjectModel() || route.model).trim();
  if (!primary || primary === 'custom' || primary.length > 200) return null;
  return {
    provider: provider.id, label: provider.name, primary,
    models: (provider.models || []).filter(id => id !== primary && id !== 'custom'),
    connection: comparisonConnection(route),
    key: JSON.stringify([comparisonConnection(route), primary]),
  };
}

type Route = NonNullable<ReturnType<typeof comparisonRoute>>;
interface ModelRun {
  model: string;
  attempts: number;
  request?: AbortController;
  result?: AskResult;
  error?: string;
}

/** A pair is local to the open drawer. Retrying one side reuses the exact
 * request and leaves the other side's result, timing and usage untouched. */
export class ModelPair {
  readonly runs: ModelRun[];

  constructor(readonly route: Route, readonly prompt: string, other: string, readonly changed: () => void) {
    const second = other.trim();
    if (!second || second === route.primary || second === 'custom' || second.length > 200) {
      throw new Error('Enter a different model ID on the same connection.');
    }
    this.runs = [route.primary, second].map(model => ({ model, attempts: 0 }));
  }

  get busy(): boolean { return this.runs.some(run => !!run.request); }

  async run(row: ModelRun): Promise<void> {
    if (row.request || row.result) return;
    if (comparisonRoute()?.key !== this.route.key) {
      row.error = 'The connection changed. Restore it or start a new test.';
      this.changed();
      return;
    }
    const request = new AbortController();
    row.request = request;
    row.attempts++;
    row.error = '';
    this.changed();
    try {
      const result = await ask({
        system: TEST_SYSTEM, prompt: this.prompt, model: row.model, maxTokens: 1200,
        reservedProvider: this.route.provider, expectedConnection: this.route.connection, signal: request.signal,
      });
      if (row.request !== request) return;
      if (result.model !== row.model || !result.text.trim()) {
        row.error = 'The selected model did not return an answer.';
      } else row.result = result;
    } catch {
      // Raw provider errors may contain prompt fragments or credentials.
      if (row.request === request) row.error = 'No answer. Check the connection and model ID, then retry.';
    } finally {
      if (row.request === request) {
        row.request = undefined;
        this.changed();
      }
    }
  }

  stop(): void {
    for (const row of this.runs) {
      if (!row.request) continue;
      row.request.abort();
      row.request = undefined;
      row.error = 'Stopped.';
    }
  }

  cards() {
    const input = estimateTokens(TEST_SYSTEM) + estimateTokens(this.prompt);
    return this.runs.map(row => {
      const r = row.result;
      const cost = r && r.cost != null && Number.isFinite(r.cost) && providerById(this.route.provider)?.group === 'key'
        ? ' · est. $' + r.cost.toFixed(6) : '';
      return {
        key: row.model, model: row.model, attempts: row.attempts === 1 ? '1 request' : row.attempts + ' requests',
        status: r ? 'Complete' : row.error || 'Waiting for an answer…',
        output: r?.text || '', complete: !!r, retry: !!row.error, onRetry: () => this.run(row),
        usage: r ? `~${input} in · ~${estimateTokens(r.text)} out · ${r.ms} ms${cost}` : '',
      };
    });
  }
}
