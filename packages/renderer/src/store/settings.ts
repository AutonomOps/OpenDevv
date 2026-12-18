/**
 * OpenDevv-v0/store/settings.ts
 *
 * Settings actions: test the model connection and download the desktop app sources.
 */
import type { Store } from './Store';
import { makeClient } from '../../../providers/src/clients/makeClient';
import { trialApproved } from '../../../providers/src/trial';
import { CLASSIC_GITHUB_TOKEN, DEFAULT_SETTINGS } from './constants';
import { CLASSIC_KEY, RECORDS_KEY, classicServers, patchSlugs, readRecords, storedRecords } from '../../../harness/src/mcp/records';

const apiKeyId = 'opendevv.classic.anthropic';
const mcpKey = (id: string) => 'opendevv.classic.mcp.' + id;

/** Public preferences and per-server metadata are safe to reload independently of credentials. */
export function persistPreferences(st: Store) {
  const { apiKey, ghToken, githubToken, ...preferences } = st.settings;
  localStorage.setItem('opendevv-v0.settings', JSON.stringify(preferences));
}

/**
 * The classic key keeps exactly the HTTP server fields the classic page reads; the full records (local servers,
 * workspace settings, tool trust, slugs) go to their own key. Neither holds a credential.
 */
export function persistServers(st: Store) {
  localStorage.setItem(CLASSIC_KEY, JSON.stringify(classicServers(st.mcp)));
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(storedRecords(st.mcp)));
  } catch { /* Storage may be full or blocked. The classic list still holds every HTTP server. */ }
}

/**
 * Keep credential writes separate from ordinary preference changes. In particular, a theme
 * change in an older tab must never overwrite a newer key in the host vault.
 */
export class ClassicCredentials {
  private last = new Map<string, string>();
  private pending = Promise.resolve();
  private readonly vault: NonNullable<Store['native']>['opendevv']['secret'] | undefined;

  constructor(private readonly st: Store) {
    this.vault = st.native?.opendevv?.secret;
  }

  private async read(key: string) {
    try {
      const value = this.vault ? await this.vault.get(key) : sessionStorage.getItem(key);
      this.last.set(key, value || '');
      return value || '';
    } catch {
      this.st.notify('Could not read saved credentials. Check your connection or re-enter the key.');
      return undefined;
    }
  }

  private write(key: string, value: string) {
    if (this.last.get(key) === value) return;
    this.last.set(key, value);
    const failed = () => {
      if (this.last.get(key) === value) {
        this.last.delete(key);
        this.st.notify('Could not update saved credentials. Check the vault or tab storage.');
      }
    };
    if (this.vault) {
      // Serialize native writes so a slow keystroke cannot restore a cleared credential.
      this.pending = this.pending.then(async () => {
        if (this.last.get(key) === value) await this.vault!.set(key, value);
      }).catch(failed);
    } else {
      try {
        if (value) sessionStorage.setItem(key, value);
        else sessionStorage.removeItem(key);
      } catch { failed(); }
    }
  }

  async load() {
    // Join the full records to the classic list first, so credentials are restored onto the typed records. Reading the
    // localStorage global throws when the browser blocks site data, so it is read inside readRecords, which then finds
    // no records.
    this.st.mcp = readRecords({ getItem: (key) => localStorage.getItem(key) }, this.st.mcp);
    // Records saved before slugs were stored got theirs from their names just now; store them so a rename keeps them.
    try {
      patchSlugs(localStorage, this.st.mcp);
    } catch { /* Storage may be blocked or full; the next save stores them. */ }
    const { settings, gh, mcp } = this.st;
    const restore = async (id: string, legacy: string) => {
      const saved = await this.read(id);
      if (saved === '' && legacy) this.write(id, legacy);
      // Never replace an inaccessible vault value with an older local copy.
      if (saved === undefined) this.last.set(id, legacy);
      return saved || legacy;
    };
    settings.apiKey = await restore(apiKeyId, settings.apiKey);
    gh.token = settings.ghToken = await restore(CLASSIC_GITHUB_TOKEN, settings.ghToken);
    for (const server of mcp) {
      const key = mcpKey(server.id);
      const stored = await this.read(key);
      if (stored) {
        // Bind the credential to the endpoint as well as the id. Editing localStorage alone
        // must not redirect an existing Authorization header to a different server.
        server.hasHeader = true;
        server.header = '';
        try {
          const saved = JSON.parse(stored);
          if (saved.url === server.url && typeof saved.header === 'string') server.header = saved.header;
        } catch { /* Keep this server disconnected until it is reconfigured. */ }
      } else if (stored === '' && server.header) {
        this.saveHeader(server);
      } else if (stored === undefined && server.header) {
        this.last.set(key, JSON.stringify({ url: server.url, header: server.header }));
      }
    }
    await this.pending;
  }

  saveKeys() {
    this.write(apiKeyId, this.st.settings.apiKey);
    this.write(CLASSIC_GITHUB_TOKEN, this.st.settings.ghToken);
    return this.pending;
  }

  private saveHeader({ id, url, header }: { id: string; url: string; header: string }) {
    this.write(mcpKey(id), JSON.stringify({ url, header }));
  }

  saveServers() {
    const keep = new Set<string>();
    for (const server of this.st.mcp) {
      keep.add(mcpKey(server.id));
      if (server.header) this.saveHeader(server);
    }
    for (const key of this.last.keys()) {
      if (key.startsWith(mcpKey('')) && !keep.has(key)) this.write(key, '');
    }
    return this.pending;
  }
}

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const settingsMethods = {
  selectClassicProvider(this: Store, trial: boolean) {
    if (trial) {
      if (!/^https?:$/.test(location.protocol)) return this.notify('Open the web app to use an operator trial.');
      let model: string | undefined;
      try {
        const saved = JSON.parse(localStorage.getItem('opendevv.settings') || '{}');
        if (saved.testMode) model = saved.models?.test;
      } catch {}
      if (!model || !trialApproved(model)) return location.assign('OpenDevv.dc.html?connect=trial');
      if (this.settings.provider === 'anthropic') this.settings.keyModel = this.settings.model;
      this.settings.model = model;
    } else if (this.settings.provider === 'builtin') {
      this.settings.model = typeof this.settings.keyModel === 'string' ? this.settings.keyModel : DEFAULT_SETTINGS.model;
    }
    this.modelTest = null;
    this.set('provider', trial ? 'builtin' : 'anthropic');
  },
  async testModel(this: Store) {
    this.modelTest = {
      busy: true,
      text: 'Calling ' + (this.settings.model === 'custom' ? this.settings.customModel : this.settings.model) + '…',
    };
    this.changed();
    const t0 = Date.now();
    try {
      const c = makeClient(this.settings);
      const r = await c.complete({
        system: 'Reply with exactly: ready',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 20,
      });
      this.modelTest = {
        ok: true,
        text: `Connected · "${(r.text || '').trim().slice(0, 40)}" in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
      };
    } catch (e) {
      this.modelTest = { ok: false, text: e.message };
    }
    this.changed();
  },
  downloadDesktop(this: Store) {
    // Request the complete workspace. A ZIP of renderer files lacks the native
    // host, package lock and build scripts required to reproduce the desktop app.
    const archive = document.createElement('a');
    archive.href = 'https://github.com/AutonomOps/OpenDevv/archive/refs/heads/main.zip';
    archive.target = '_blank';
    archive.rel = 'noopener noreferrer';
    archive.click();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type SettingsMethods = typeof settingsMethods;
