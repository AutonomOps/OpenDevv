import { normalizeBase, providerById, PROVIDERS, validEndpoint } from './providers';

export interface ProviderVault {
  get(key: string): Promise<string>;
}
type WritableVault = ProviderVault & { set(key: string, value: string): Promise<unknown> };
type State = { keys: Record<string, string>; bases?: Record<string, string> };

export const providerSecretId = (id: string) => 'key:' + id;

/** Credential scope includes the path, since two tenants can share a hostname. */
export function providerEndpoint(id: string, base?: string): string {
  const p = providerById(id);
  if (!p || (p.api !== 'openai' && p.api !== 'anthropic')) return '';
  const endpoint = normalizeBase(base || p.base);
  if (p.api === 'anthropic' && endpoint !== normalizeBase(p.base)) return '';
  return validEndpoint(p, endpoint) ? endpoint : '';
}

export function encodeProviderKey(id: string, base: string | undefined, key: string): string {
  const endpoint = providerEndpoint(id, base);
  if (!endpoint || !key.trim()) throw new Error('A valid provider endpoint and key are required.');
  return JSON.stringify({ version: 1, provider: id, endpoint, key: key.trim() });
}

/** A legacy key without a binding can only be restored to an immutable catalog endpoint. */
function legacyKey(id: string, endpoint: string, value: unknown): string {
  const p = providerById(id);
  return p && p.group !== 'hosted' && !p.endpointHint && endpoint && endpoint === normalizeBase(p.base)
    && typeof value === 'string' && !value.trimStart().startsWith('{') ? value.trim() : '';
}

function decode(id: string, endpoint: string, value: string | null): string {
  if (!endpoint || !value) return '';
  if (!value.trimStart().startsWith('{')) return legacyKey(id, endpoint, value);
  try {
    const entry = JSON.parse(value);
    if (entry.version === 1 && entry.provider === id && entry.endpoint === endpoint && typeof entry.key === 'string')
      return entry.key.trim();
  } catch { /* A corrupt record requires a new key. */ }
  return '';
}

export function readTabProviderKey(id: string, base?: string): string {
  const endpoint = providerEndpoint(id, base);
  if (!endpoint) return '';
  try { return decode(id, endpoint, sessionStorage.getItem(providerSecretId(id))); }
  catch { return ''; }
}

export async function readProviderKey(id: string, base?: string, vault?: ProviderVault): Promise<string> {
  if (!vault) return readTabProviderKey(id, base);
  const endpoint = providerEndpoint(id, base);
  if (!endpoint) return '';
  try { return decode(id, endpoint, await vault.get(providerSecretId(id))); }
  catch { throw new Error('Could not read the provider vault.'); }
}

/** Only explicit Connect, Forget and one-time legacy migration may change a saved credential. */
export class ProviderSecrets {
  private readonly bindings = new Map<string, string>();
  private readonly edited = new Set<string>();
  private readonly markers = new Set<string>();
  private readonly legacy = new Map<string, string>();
  private pending = Promise.resolve();
  private loadTask?: Promise<boolean>;
  private loaded = false;
  private disposed = false;

  constructor(
    private readonly state: State,
    private readonly vault: WritableVault | undefined,
    private readonly warn: (message: string) => void,
    previous: Record<string, unknown> = {},
  ) {
    for (const { id, api } of PROVIDERS) {
      if (api !== 'openai' && api !== 'anthropic') continue;
      if (!Object.hasOwn(previous, id)) continue;
      this.markers.add(id);
      const key = legacyKey(id, this.endpoint(id), previous[id]);
      if (key) this.legacy.set(id, key);
    }
  }

  private endpoint(id: string) {
    return providerEndpoint(id, this.state.bases?.[id]);
  }

  publicKeys() {
    return Object.fromEntries(Array.from(this.markers, id => [id, '']));
  }

  /**
   * With the companion's vault, the providers whose key this tab's own storage still holds from before pairing and the
   * vault does not. Pairing reloads the page and moves no key, as only an explicit Connect saves one, so these need
   * connecting again (OpenDevvStore.loadSecrets says so, and the Connect window offers their cards). None until the
   * vault has been read, and none the person has connected, edited or forgotten since.
   */
  tabOnly(): string[] {
    if (!this.vault || !this.loaded || this.disposed) return [];
    return PROVIDERS.filter(({ id }) => !this.edited.has(id) && !this.state.keys[id] && readTabProviderKey(id, this.state.bases?.[id])).map(({ id }) => id);
  }

  /** Also prevent a key-protected hosted server from silently becoming a keyless route. */
  matches(id: string) {
    if (this.disposed) return false;
    const bound = this.bindings.get(id);
    return bound ? bound === this.endpoint(id) : !this.markers.has(id) && !this.state.keys[id];
  }

  load() {
    return this.loadTask ??= this.restore();
  }

  private async restore() {
    let failed = false;
    for (const { id } of PROVIDERS) {
      const endpoint = this.endpoint(id);
      if (!endpoint || this.edited.has(id) || this.disposed) continue;
      const name = providerSecretId(id);
      try {
        const raw = this.vault ? await this.vault.get(name) : sessionStorage.getItem(name);
        // A late read cannot resurrect a forgotten key or replace a user's new connection.
        if (this.disposed || this.edited.has(id) || this.endpoint(id) !== endpoint) continue;
        const key = decode(id, endpoint, raw);
        if (key) {
          this.state.keys[id] = key;
          this.bindings.set(id, endpoint);
          this.markers.add(id);
        } else if (!raw && this.legacy.has(id)) {
          this.replace(id, this.legacy.get(id)!);
        }
      } catch { failed = true; }
    }
    this.legacy.clear();
    if (failed && !this.disposed) this.warn('Could not read saved provider keys. Check the vault or tab storage.');
    await this.pending;
    this.loaded = !failed;
    return !this.disposed;
  }

  /** Disconnect immediately on an endpoint edit, without writing any draft to the vault. */
  invalidate(id: string) {
    this.edited.add(id);
    this.legacy.delete(id);
    this.bindings.delete(id);
    delete this.state.keys[id];
  }

  replace(id: string, key: string) {
    const endpoint = this.endpoint(id);
    const encoded = encodeProviderKey(id, this.state.bases?.[id], key);
    this.invalidate(id);
    this.bindings.set(id, endpoint);
    this.markers.add(id);
    this.state.keys[id] = key.trim();
    return this.write(id, encoded);
  }

  selectKeyless(id: string) {
    // An explicit keyless connection replaces even a credential for a previous endpoint.
    const removed = this.forget(id);
    this.bindings.set(id, this.endpoint(id));
    return removed;
  }

  forget(id: string) {
    this.invalidate(id);
    this.markers.delete(id);
    return this.write(id, '');
  }

  private write(id: string, value: string) {
    const name = providerSecretId(id);
    const failed = () => {
      if (!this.disposed) this.warn('Could not update saved provider keys. Check the vault or tab storage.');
    };
    if (this.vault) {
      // The host may handle IPC concurrently. Preserve the order of explicit saves and deletions.
      this.pending = this.pending.then(async () => { await this.vault!.set(name, value); }).catch(failed);
    } else {
      try {
        if (value) sessionStorage.setItem(name, value);
        else sessionStorage.removeItem(name);
      } catch { failed(); }
    }
    return this.pending;
  }

  dispose() {
    this.disposed = true;
    this.legacy.clear();
    this.bindings.clear();
    this.state.keys = {};
  }
}
