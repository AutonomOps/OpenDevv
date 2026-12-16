/**
 * opendevv/app/connect.ts
 *
 * Provider gating and the Connect window's actions. A task sent without a connected provider waits here and runs
 * as soon as a route connects (resumePending).
 *
 * Persisted (es, localStorage "opendevv.settings"; keys in the OS keychain on desktop):
 *   testMode, provider, keys[id], models[id], bases[id] (hosted server URLs), toolModes[id] ('json' when a server
 *   rejected native tool calls), connectView ('graph' | 'classic').
 * Window state (eui): connect (open + pending task), connectMode (rail route), connectFocus (provider id),
 *   keyDraft[id], discover[id] (Load models), doctor[id] (Test results), connectCopied (copy feedback key).
 */
import type { OpenDevvStore } from './OpenDevvStore';
import * as H from '../../../harness/src/context';
import { needsKey, normalizeBase, providerById, routeFor, validEndpoint, type ProviderGroup } from '../../../providers/src/providers';
import { listModels, runDoctor, type Target } from '../../../providers/src/diagnostics/doctor';
import { acceptTrial, forgetConsent, logoutTrial, redeemTrial, trialApproved, trialStatus } from '../../../providers/src/trial';

/** OpenDevvStore methods in this group; mixed into OpenDevvStore.prototype by OpenDevvStore.ts. */
export const connectMethods = {
  /* ------------------------------------------------------------ provider gateway */
  /** The settings a run uses: provider, key, model and base URL from the one route resolver. */
  runSettings(this: OpenDevvStore) {
    const base = { ...this.settings };
    const enh = this.es.enh || {};
    if (this.es.testMode) return { ...base, provider: this.connected() ? 'builtin' : 'none', model: this.es.models.test || '', apiKey: '', baseUrl: undefined, enh };
    const p = H.providerById(this.es.provider);
    if (!p) return { ...base, provider: 'none', enh };
    const r = routeFor(p, this.es, !!(this.native && this.native.runtime));
    if (!r) return { ...base, provider: 'none', apiKey: '', baseUrl: undefined, enh };
    return {
      ...base,
      provider: p.id,
      apiKey: r.apiKey,
      model: r.model,
      baseUrl: r.baseUrl,
      // Set by the connection test when the server has no native tool calls (clients/openai.ts JSON tool mode).
      toolMode: ((this.es.toolModes || {}) as Record<string, string>)[p.id] === 'json' ? 'json' : undefined,
      // Harness enhancements (src/OpenDevv-v0/engine/enhance.ts): ids switched off in Settings; everything else is on.
      enh,
    };
  },
  connected(this: OpenDevvStore) {
    if (this.es.testMode) return trialApproved(this.es.models.test, this.eui.trial);
    return !!routeFor(H.providerById(this.es.provider), this.es, !!(this.native && this.native.runtime));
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
    delete this.eui.keyDraft.test;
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
    this.saveE();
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
        this.saveE();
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
    this.saveE();
    this.notify('Trial off · OpenDevv uses your provider');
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
    this.saveE();
    this.notify('Trial connected · ' + this.es.models.test);
    this.resumePending();
  },
  /** The key, base URL and model the Test and Load models buttons use (an unsaved key draft wins). */
  connectTarget(this: OpenDevvStore, id: string): Target | null {
    const p = providerById(id);
    if (!p) return null;
    const base = normalizeBase((this.es.bases || {})[id] || p.base);
    if (!validEndpoint(p, base)) {
      this.notify('Check the server URL for ' + p.name + '.');
      return null;
    }
    const draft = (this.eui.keyDraft[id] || '').trim();
    return {
      p,
      base,
      key: draft || this.es.keys[id] || '',
      model: this.es.models[id] || p.defaultModel || '',
      origin: typeof location !== 'undefined' ? location.origin : '',
    };
  },
  setBase(this: OpenDevvStore, id: string, value: string) {
    this.es.bases = { ...(this.es.bases || {}), [id]: String(value || '').trim() };
    delete this.eui.doctor[id];
    // A different server may support native tool calls: let the next run (or Test) find out again.
    if (this.es.toolModes) delete this.es.toolModes[id];
    this.saveE();
    this.changed();
  },
  setModel(this: OpenDevvStore, id: string, value: string) {
    const next = String(value || '').trim();
    // Tool support is per model (Ollama's "tools" badge, a vLLM parser): forget the old model's tool mode.
    if (next !== this.es.models[id] && this.es.toolModes) delete this.es.toolModes[id];
    this.es.models[id] = next;
    this.saveE();
    this.changed();
  },
  /** Load models: GET {base}/models with the key (or none for local servers). */
  async discoverModels(this: OpenDevvStore, id: string) {
    const t = this.connectTarget(id);
    if (!t) return;
    this.eui.discover[id] = { busy: true, ids: (this.eui.discover[id] || {}).ids || [], error: '' };
    this.changed();
    const r = await listModels(t);
    this.eui.discover[id] = { busy: false, ids: r.ids, error: r.error || (r.ids.length ? '' : 'No models listed.') };
    // A hosted server with no model chosen yet: take the first one it serves.
    const p = t.p;
    if (r.ids.length && p.group === 'hosted' && !this.es.models[id]) {
      this.es.models[id] = r.ids[0];
      this.saveE();
    }
    this.changed();
  },
  /** Test: the full connection check (doctor.ts). Remembers tool mode and a picked model. */
  async testProvider(this: OpenDevvStore, id: string) {
    const t = this.connectTarget(id);
    if (!t) return;
    this.eui.doctor[id] = { busy: true };
    this.changed();
    const r = await runDoctor(t);
    this.eui.doctor[id] = { busy: false, ...r };
    if (r.models.length) this.eui.discover[id] = { busy: false, ids: r.models, error: '' };
    if (r.picked && !this.es.models[id]) this.es.models[id] = r.picked;
    if (r.toolMode) this.es.toolModes = { ...(this.es.toolModes || {}), [id]: r.toolMode };
    this.saveE();
    this.notify(`${t.p.name} · ${r.summary}`);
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
    if (!validEndpoint(p, normalizeBase(this.es.bases?.[id] || p.base))) {
      this.notify('Check the server URL for ' + p.name + '.');
      this.focusProvider(id);
      return;
    }
    const draft = (this.eui.keyDraft[id] || '').trim();
    if (draft) this.es.keys[id] = draft;
    if (needsKey(p) && !this.es.keys[id]) {
      this.notify(`Paste your ${p.name} key first`);
      this.focusProvider(id);
      return;
    }
    if (!this.es.models[id] && p.defaultModel) this.es.models[id] = p.defaultModel;
    // A hosted server with no model typed: ask it which models it serves.
    if (!this.es.models[id] && p.discover && p.group === 'hosted') await this.discoverModels(id);
    if (p.api !== 'runtime' && !this.es.models[id]) {
      this.notify('Type the model id, or use Load models');
      this.focusProvider(id);
      return;
    }
    delete this.eui.keyDraft[id];
    this.es.provider = id;
    this.es.testMode = false;
    forgetConsent();
    this.saveE();
    this.notify(`Connected · ${p.name} · ${(H.MODEL_LABEL as any)[this.es.models[id]] || this.es.models[id] || p.vendor}`);
    this.resumePending();
  },
  forgetKey(this: OpenDevvStore, id?: any) {
    delete this.es.keys[id];
    delete this.eui.keyDraft[id];
    delete this.eui.doctor[id];
    const sec = this.native && this.native.opendevv && this.native.opendevv.secret;
    if (sec) sec.set('key:' + id, '').catch(() => {});
    if (this.es.provider === id && needsKey(H.providerById(id)!)) this.es.provider = '';
    this.saveE();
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
    delete this.eui.keyDraft.test;
    this.eui.connect = null;
    this.changed();
    if (c && c.pending && this.connected()) {
      this.composer = '';
      this.submit(c.pending, c.opts || {});
    }
  },
};

/** Signatures of these methods, merged into the OpenDevvStore instance type. */
export type ConnectMethods = typeof connectMethods;
