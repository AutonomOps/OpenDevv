import { providerEndpoint } from '../secrets';

// A server can switch its tool parser without changing the advertised model.
// When a check expires, the next tool request tries the native protocol again.
// This avoids a separate billable diagnostic request in the background.
export const toolCheckLifetime = 60 * 60 * 1000;

export type ToolChecks = Record<string, { at: number; base: string; model: string }>;

interface Preferences {
  toolModes?: Record<string, 'native' | 'json'>;
  toolChecks?: ToolChecks;
  bases?: Record<string, string>;
}

export function needsJsonTools(settings: Preferences, id: string, model: string): boolean {
  const check = settings.toolChecks?.[id];
  if (!check || !Number.isFinite(check.at) || settings.toolModes?.[id] !== 'json') return false;
  const age = Date.now() - check.at;
  return age >= 0 && age < toolCheckLifetime && !!model && check.model === model &&
    !!check.base && check.base === providerEndpoint(id, settings.bases?.[id]);
}
