import { providerEndpoint } from '../secrets';

// A server can switch its tool parser without changing the advertised model.
// When a check expires, the next tool request tries the native protocol again.
// This avoids a separate billable diagnostic request in the background.
export const toolCheckLifetime = 60 * 60 * 1000;

export type ToolChecks = Record<string, { at: number; base: string; model: string }>;

/** Context windows the connection test read from a server (Ollama's /api/ps), per provider. */
export type ContextWindows = Record<string, { window: number; base: string; model: string }>;

interface Preferences {
  toolModes?: Record<string, 'native' | 'json'>;
  toolChecks?: ToolChecks;
  windows?: ContextWindows;
  bases?: Record<string, string>;
}

export function needsJsonTools(settings: Preferences, id: string, model: string): boolean {
  const check = settings.toolChecks?.[id];
  if (!check || !Number.isFinite(check.at) || settings.toolModes?.[id] !== 'json') return false;
  const age = Date.now() - check.at;
  return age >= 0 && age < toolCheckLifetime && !!model && check.model === model &&
    !!check.base && check.base === providerEndpoint(id, settings.bases?.[id]);
}

/**
 * The context window the connection test found for this provider, server address and model, or 0. It sizes the run's
 * budgets (harness/src/context/profile.ts) until another test, address or model replaces it. A window does not
 * expire like a tool check: the server loads a model with the window it was started with.
 */
export function testedWindow(settings: Preferences, id: string, model: string): number {
  const tested = settings.windows?.[id];
  if (!tested || !model || tested.model !== model || !tested.base || tested.base !== providerEndpoint(id, settings.bases?.[id])) return 0;
  const window = Number(tested.window);
  return Number.isFinite(window) && window > 0 ? Math.floor(window) : 0;
}
