/**
 * opendevv/app/connect.ts
 *
 * Provider gating and the Connect window's actions. A task sent without a connected provider waits here and runs
 * as soon as a route connects (resumePending).
 *
 * Persisted (es, localStorage "opendevv.settings"; credentials in tab storage or the host vault):
 *   testMode, provider, empty key markers, models[id], bases[id] (hosted server URLs), toolModes[id] ('json' when a server
 *   rejected native tool calls), windows[id] (the context window a Test read), connectView ('graph' | 'classic').
 * Window state (eui): connect (open + pending task), connectMode (rail route), connectFocus (provider id),
 *   keyDraft[id], discover[id] (Load models), doctor[id] (Test results), connectCopied (copy feedback key).
 */
import type { OpenDevvStore } from './OpenDevvStore';
import * as H from '../../../harness/src/context';
import { needsKey, normalizeBase, providerById, routeFor, type ProviderGroup } from '../../../providers/src/providers';
import { providerEndpoint } from '../../../providers/src/secrets';
import { needsJsonTools, testedWindow } from '../../../providers/src/diagnostics/capabilities';
import { listModels, runDoctor, type Target } from '../../../providers/src/diagnostics/doctor';
import { acceptTrial, forgetConsent, logoutTrial, redeemTrial, trialApproved, trialStatus } from '../../../providers/src/trial';

function activeRoute(st: OpenDevvStore) {
  const p = providerById(st.es.provider);
  if (!p || p.group === 'test' || st.providerSecrets?.matches(p.id) === false) return null;
  return routeFor(p, st.es, !!st.native?.runtime);
}

function savedKey(st: OpenDevvStore, id: string) {
  return st.providerSecrets?.matches(id) === false ? '' : st.es.keys[id] || '';
}

// Preferences are optional after a Connect action. Keep consent, credentials
// and the constructor's mandatory legacy-key scrub outside this catch.
function savePreference(st: OpenDevvStore, notice?: string, change = 'Settings changed for this session.') {
  try {
    st.saveE();
  } catch (error) {
    if (!(error instanceof DOMException) || (error.name !== 'QuotaExceededError' && error.name !== 'SecurityError')) throw error;
    st.notify(`${notice || change} Could not save your preference.`);
    return;
  }
  if (notice) st.notify(notice);
}

/**
 * Settings → Verify and small models, for a run (views/verifySettings.ts): the verify loop (harness/src/verify), its
 * fix rounds, the command saved for the open workspace and the small-model profile switch.
 */
function verifySettings(st: OpenDevvStore) {
  const es = st.es;
  const saved = st.ws ? es.verifyCommands?.[st.ws.id] : undefined;
  return {
    verify: es.verify !== false,
    ...(typeof es.verifyRounds === 'number' ? { verifyRounds: es.verifyRounds } : {}),
    ...(es.smallModel ? { smallModel: es.smallModel } : {}),
    ...(saved ? { verifyCommand: saved } : {}),
  };
}

/** A pending connection check belongs to the dialog and the precise values used for the request. */
function sameTarget(st: OpenDevvStore, target: Target) {
  const { p } = target;
  return providerEndpoint(p.id, st.es.bases?.[p.id]) === target.base
    && ((st.eui.keyDraft[p.id] || '').trim() || savedKey(st, p.id)) === target.key
    && (st.es.models[p.id] || p.defaultModel || '') === target.model;
}

/** OpenDevvStore methods in this group; mixed into OpenDevvStore.prototype by OpenDevvStore.ts. */
export const connectMethods = {
  /* ------------------------------------------------------------ provider gateway */
  /** The settings a run uses: provider, key, model and base URL from the one route resolver. */
  runSettings(this: OpenDevvStore) {
    // This page shows ask_user's question card (app/views/approvals.ts); the OpenDevv-v0 pages do not offer the tool.
    const base = { ...this.settings, askUser: true, ...verifySettings(this) };
    const enh = this.es.enh || {};
    if (this.es.testMode) return { ...base, provider: this.connected() ? 'builtin' : 'none', model: this.es.models.test || '', apiKey: '', baseUrl: undefined, enh };
    const r = activeRoute(this);
    if (!r) return { ...base, provider: 'none', apiKey: '', baseUrl: undefined, enh };
    // The window the connection test read from the server (Ollama) sizes the run's budgets, unless one is set by hand.
    const contextWindow = Number(base.contextWindow) > 0 ? Number(base.contextWindow) : testedWindow(this.es, r.provider, r.model);
    return {
      ...base,
      provider: r.provider,
      apiKey: r.apiKey,
      model: r.model,
      baseUrl: r.baseUrl,
      openaiResponses: r.openaiResponses,
      // Set by the connection test when the server has no native tool calls (clients/openai.ts JSON tool mode).
      toolMode: needsJsonTools(this.es, r.provider, r.model) ? 'json' : undefined,
      contextWindow: contextWindow || undefined,
      // Harness enhancements (src/OpenDevv-v0/engine/enhance.ts): ids switched off in Settings; everything else is on.
      enh,
    };
  },
  connected(this: OpenDevvStore) {
    if (this.es.testMode) return trialApproved(this.es.models.test, this.eui.trial);
    return !!activeRoute(this);
  },
  /** Opens the window on the route of the current connection (test mode when nothing is connected). */
  openConnect(this: OpenDevvStore, pending?: any) {
    const cur = this.es.testMode ? providerById('test') : this.connected() ? providerById(this.es.provider) : null;
    this.eui.connect = { pending: pending || '' };
    this.eui.connectMode = cur ? cur.group : this.eui.connectMode || 'test';
    this.eui.connectFocus = cur ? cur.id : '';
    this.changed();
  },
  closeConnect(this: OpenDevvStore) {
    this.eui.keyDraft = {};
    this.eui.discover = {};
    this.eui.doctor = {};
    this.eui.connect = null;
    this.changed();
  },
  /** Rail: show one route's map and cards. */
  setConnectMode(this: OpenDevvStore, mode: ProviderGroup) {
    this.eui.connectMode = mode;
    const cur = this.es.testMode ? 'test' : this.es.provider;
    const p = providerById(cur);
    this.eui.connectFocus = p && p.group === mode ? p.id : '';
    this.changed();
  },
  /** Graph (route map, default) or Classic (every route stacked, the original layout). */
  setConnectView(this: OpenDevvStore, view: 'graph' | 'classic') {
    this.es.connectView = view;
    savePreference(this);
    this.changed();
  },
  /** Selects a provider on the map: lights its route and scrolls its card into view. */
  focusProvider(this: OpenDevvStore, id: string) {
    const p = providerById(id);
    if (!p) return;
    this.eui.connectFocus = id;
    if (this.es.connectView !== 'classic') this.eui.connectMode = p.group;
    this.changed();
    this.scrollToCard(id);
  },
  /** A stable ref callback for the route map: a ResizeObserver keeps eui.connectGraphW in step with the panel. */
  connectGraphRefFn(this: OpenDevvStore) {
    const self = this as any;
    if (!self._cgRef) {
      self._cgRef = (el: HTMLElement | null) => {
        if (self._cgRO) self._cgRO.disconnect();
        self._cgRO = null;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver((entries) => {
          const w = Math.round(entries[0].contentRect.width / 4) * 4;
          if (w > 0 && w !== this.eui.connectGraphW) {
            this.eui.connectGraphW = w;
            this.changed();
          }
        });
        ro.observe(el);
        self._cgRO = ro;
      };
    }
    return self._cgRef;
  },
  /** Scrolls the Connect window's scroll area to a card (no scrollIntoView: it can move the host page). */
  scrollToCard(this: OpenDevvStore, id: string) {
    setTimeout(() => {
      const card = document.querySelector(`[data-connect-card="${id}"]`) as HTMLElement | null;
      const box = card && (card.closest('[data-connect-scroll]') as HTMLElement | null);
      if (!card || !box) return;
      const top = card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 14;
      box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }, 80);
  },
  async refreshTrial(this: OpenDevvStore, action: 'status' | 'invite' | 'logout' = 'status') {
    const e = this.eui;
    if (e.trialBusy) return;
    e.trialBusy = true;
    e.trialError = '';
    this.changed();
    try {
      if (action === 'logout') {
        this.es.testMode = false;
        savePreference(this);
        await logoutTrial();
      }
      if (action === 'invite') await redeemTrial(e.keyDraft.test || '');
      e.trial = await trialStatus();
      if (action === 'invite') delete e.keyDraft.test;
    } catch (error) {
      if (action !== 'invite') e.trial = undefined;
      e.trialError = error instanceof Error ? error.message : 'Trial access is unavailable.';
    } finally {
      e.trialBusy = false;
      this.changed();
    }
  },
  trialSignIn(this: OpenDevvStore) {
    if (!this.eui.trial?.modes.includes('github') || this.eui.trialBusy) return;
    // Keep the pending prompt in this window throughout the OAuth redirect.
    window.open('/api/trial/github/start', '_blank', 'noopener,noreferrer');
    window.addEventListener('focus', () => {
      if (this.eui.connect) void this.refreshTrial();
    }, { once: true });
    this.notify('After signing in, return here and refresh your trial status.');
  },
  setTestMode(this: OpenDevvStore, on?: any) {
    if (on) {
      if (!this.eui.connect) this.openConnect();
      return this.setConnectMode('test');
    }
    forgetConsent();
    this.es.testMode = false;
    savePreference(this, 'Trial off · OpenDevv uses your provider');
    this.changed();
  },
  useTrial(this: OpenDevvStore) {
    const e = this.eui;
    if (!e.connect || e.trialBusy) return;
    if (!e.trial?.enabled) {
      if (this.es.connectView === 'classic') this.setConnectView('graph');
      return this.setConnectMode('key');
    }
    if (!e.trial.authenticated) {
      if (e.trial.modes.includes('github') && !e.trial.githubLinked &&
          (e.trial.requiresInvite || !e.trial.modes.includes('invite'))) return this.trialSignIn();
      return this.refreshTrial('invite');
    }
    try { acceptTrial(e.trial); }
    catch (error) { this.notify(error instanceof Error ? error.message : 'Check trial status.'); return; }
    this.es.models.test = e.trial.models[0];
    this.es.testMode = true;
    savePreference(this, 'Trial connected · ' + this.es.models.test);
    this.resumePending();
  },
  /** The key, base URL and model the Test and Load models buttons use (an unsaved key draft wins). */
  connectTarget(this: OpenDevvStore, id: string): Target | null {
    const p = providerById(id);
    if (!p) return null;
    const base = providerEndpoint(id, this.es.bases?.[id]);
    if (!base) {
      this.notify('Check the server URL for ' + p.name + '.');
      return null;
    }
    const draft = (this.eui.keyDraft[id] || '').trim();
    return {
      p,
      base,
      key: draft || savedKey(this, id),
      model: this.es.models[id] || p.defaultModel || '',
      openaiResponses: id === 'openai' && this.es.openaiResponses === true,
      origin: typeof location !== 'undefined' ? location.origin : '',
    };
  },
  setBase(this: OpenDevvStore, id: string, value: string) {
    const p = providerById(id);
    if (!p || (p.group !== 'hosted' && !p.endpointHint)) return;
    const next = String(value || '').trim();
    if (normalizeBase(next || p.base) !== normalizeBase(this.es.bases?.[id] || p.base)) {
      this.providerSecrets.invalidate(id);
      if (this.es.provider === id) this.es.provider = '';
      delete this.eui.keyDraft[id];
      delete this.eui.discover[id];
    }
    this.es.bases = { ...(this.es.bases || {}), [id]: next };
    delete this.eui.doctor[id];
    // A different server may support native tool calls: let the next run (or Test) find out again.
    delete this.es.toolModes?.[id];
    delete this.es.toolChecks?.[id];
    delete this.es.windows?.[id];
    savePreference(this, undefined, 'Server address changed for this session.');
    this.onChange();
  },
  setOpenAIResponses(this: OpenDevvStore, enabled: boolean) {
    // Discard an outstanding probe so its result cannot certify the other API.
    delete this.eui.doctor.openai;
    this.es.openaiResponses = enabled;
    savePreference(this);
    this.changed();
  },
  setModel(this: OpenDevvStore, id: string, value: string) {
    const next = String(value || '').trim();
    // Tool support is per model (Ollama's "tools" badge, a vLLM parser): forget the old model's tool mode.
    if (next !== this.es.models[id]) {
      delete this.eui.doctor[id];
      delete this.es.toolModes?.[id];
      delete this.es.toolChecks?.[id];
      delete this.es.windows?.[id];
    }
    this.es.models[id] = next;
    savePreference(this);
    this.onChange();
  },
  /** Load models: GET {base}/models with the key (or none for local servers). */
  async discoverModels(this: OpenDevvStore, id: string) {
    const t = this.connectTarget(id);
    if (!t) return;
    const request = { busy: true, ids: (this.eui.discover[id] || {}).ids || [], error: '' };
    this.eui.discover[id] = request;
    this.changed();
    const r = await listModels(t);
    if (this.eui.discover[id] !== request) return;
    if (!sameTarget(this, t)) {
      delete this.eui.discover[id];
      this.changed();
      return;
    }
    this.eui.discover[id] = { busy: false, ids: r.ids, error: r.error || (r.ids.length ? '' : 'No models listed.') };
    // A hosted server with no model chosen yet: take the first one it serves.
    const p = t.p;
    if (r.ids.length && p.group === 'hosted' && !this.es.models[id]) {
      this.es.models[id] = r.ids[0];
      savePreference(this);
    }
    this.changed();
    return true;
  },
  /** Test: the full connection check (doctor.ts). Remembers tool mode and a picked model. */
  async testProvider(this: OpenDevvStore, id: string) {
    const t = this.connectTarget(id);
    if (!t) return;
    const request = { busy: true };
    this.eui.doctor[id] = request;
    this.changed();
    const r = await runDoctor(t);
    if (this.eui.doctor[id] !== request) return;
    if (!sameTarget(this, t)) {
      delete this.eui.doctor[id];
      this.changed();
      return;
    }
    this.eui.doctor[id] = { busy: false, ...r };
    if (r.models.length) this.eui.discover[id] = { busy: false, ids: r.models, error: '' };
    if (r.picked && !this.es.models[id]) this.es.models[id] = r.picked;
    if (r.ok && r.toolMode) {
      this.es.toolModes = { ...this.es.toolModes, [id]: r.toolMode };
      this.es.toolChecks = { ...this.es.toolChecks, [id]: { at: r.at, base: t.base, model: r.picked || t.model } };
    } else {
      delete this.es.toolModes?.[id];
      delete this.es.toolChecks?.[id];
    }
    // The loaded window of the tested model (Ollama /api/ps) becomes the model profile's window for later runs.
    if (r.contextWindow) this.es.windows = { ...this.es.windows, [id]: { window: r.contextWindow, base: t.base, model: r.picked || t.model } };
    else delete this.es.windows?.[id];
    savePreference(this, `${t.p.name} · ${r.summary}`);
    this.changed();
  },
  async pickProvider(this: OpenDevvStore, id?: any) {
    const p = H.providerById(id);
    if (!p) return;
    if (p.group === 'test') return this.useTrial();
    if (p.api === 'runtime' && !(this.native && this.native.runtime)) {
      this.notify(`${p.name} runs through ${p.vendor} in the OpenDevv desktop app`);
      return;
    }
    if (p.api !== 'runtime' && !providerEndpoint(id, this.es.bases?.[id])) {
      this.notify('Check the server URL for ' + p.name + '.');
      this.focusProvider(id);
      return;
    }
    const draft = (this.eui.keyDraft[id] || '').trim();
    if (needsKey(p) && !draft && !savedKey(this, id)) {
      this.notify(`Paste your ${p.name} key first`);
      this.focusProvider(id);
      return;
    }
    if (!this.es.models[id] && p.defaultModel) this.es.models[id] = p.defaultModel;
    // A hosted server with no model typed: ask it which models it serves.
    if (!this.es.models[id] && p.discover && p.group === 'hosted') {
      const dialog = this.eui.connect;
      if (!await this.discoverModels(id) || this.eui.connect !== dialog) return;
    }
    if (p.api !== 'runtime' && !this.es.models[id]) {
      this.notify('Type the model id, or use Load models');
      this.focusProvider(id);
      return;
    }
    // Only an accepted connection can replace a credential. Discovery and validation are read-only.
    let saved: Promise<void> | undefined;
    if (draft && p.api !== 'runtime') saved = this.providerSecrets.replace(id, draft);
    else if (p.keyOptional && !savedKey(this, id)) saved = this.providerSecrets.selectKeyless(id);
    this.es.provider = id;
    this.es.testMode = false;
    forgetConsent();
    savePreference(this, `Connected · ${p.name} · ${(H.MODEL_LABEL as any)[this.es.models[id]] || this.es.models[id] || p.vendor}`);
    this.resumePending();
    await saved;
  },
  forgetKey(this: OpenDevvStore, id?: any) {
    const p = providerById(id);
    if (!p || (p.api !== 'openai' && p.api !== 'anthropic')) return;
    const removed = this.providerSecrets.forget(id);
    delete this.es.toolModes?.[id];
    delete this.es.toolChecks?.[id];
    delete this.es.windows?.[id];
    delete this.eui.keyDraft[id];
    delete this.eui.doctor[id];
    delete this.eui.discover[id];
    if (this.es.provider === id) this.es.provider = '';
    savePreference(this);
    this.changed();
    return removed;
  },
  /** The Connect window's note about keys left in the browser: dismissed for this tab, its toast with it (loadSecrets). */
  dismissTabKeys(this: OpenDevvStore) {
    this.providerSecrets.dismissTabOnly();
    this.changed();
  },
  /** Copies a setup command; the button says Copied for a moment. */
  copyConnect(this: OpenDevvStore, text: string, key: string) {
    const ok = () => {
      this.eui.connectCopied = key;
      this.changed();
      setTimeout(() => {
        if (this.eui.connectCopied === key) {
          this.eui.connectCopied = '';
          this.changed();
        }
      }, 1400);
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      ta.remove();
      ok();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fallback);
      else fallback();
    } catch {
      fallback();
    }
  },
  resumePending(this: OpenDevvStore) {
    const c = this.eui.connect;
    this.closeConnect();
    if (c && c.pending && this.connected()) {
      this.composer = '';
      this.submit(c.pending, c.opts || {});
    }
  },
};

/** Signatures of these methods, merged into the OpenDevvStore instance type. */
export type ConnectMethods = typeof connectMethods;
