/**
 * OpenDevv-v0/store/Store.ts
 *
 * Application state for the OpenDevv-v0 engine. The class body holds construction, persistence and lifecycle; the
 * actions are grouped in sibling files and mixed into the prototype:
 *   theme, workspaces, sessions, composer, runs, events (the engine-event reducer), approvals, history (checkpoints,
 *   undo/redo/fork, slash commands), files, settings and mcp.
 */
import { DEFAULT_SETTINGS, uid } from './constants';
import { buildView } from '../classic/buildView';
import { kv } from '../../../workspaces/src/kv';
import { PreviewHost } from '../../../workspaces/src/preview';
import { createCloud, loadCloud } from '../../../workspaces/src/sources';
import type { Engine } from '../../../harness/src/Engine';
import type { Workspace } from '../../../workspaces/src/Workspace';
import type { NativeBridge, ReactLike, Settings } from '../../../protocol/src/domain';
import { mixin } from '../../../runtime/src/shared/mixin';
import { themeMethods, type ThemeMethods } from './theme';
import { workspacesMethods, type WorkspacesMethods } from './workspaces';
import { sessionsMethods, type SessionsMethods } from './sessions';
import { composerMethods, type ComposerMethods } from './composer';
import { runsMethods, type RunsMethods } from './runs';
import { eventsMethods, type EventsMethods } from './events';
import { approvalsMethods, type ApprovalsMethods } from './approvals';
import { historyMethods, type HistoryMethods } from './history';
import { filesMethods, type FilesMethods } from './files';
import { ClassicCredentials, persistPreferences, persistServers, settingsMethods, type SettingsMethods } from './settings';
import { trialApproved } from '../../../providers/src/trial';
import { mcpMethods, type McpMethods } from './mcp';

export class Store {
  declare React: ReactLike;
  declare onChange: any;
  declare frameRef: any;
  declare inputRef: any;
  declare dirInputRef: any;
  declare streamRef: any;
  declare settings: Settings;
  readonly credentials: ClassicCredentials;
  declare ui: any;
  declare composer: string;
  declare mode: string;
  declare strategy: string;
  declare queue: any[];
  declare sessions: any[];
  declare activeId: any;
  declare ws: Workspace | null;
  declare workspaces: any[];
  declare mcp: any;
  declare mcpLive: Record<string, any>;
  declare mcpForm: { name: string; url: string; header: string };
  declare gh: { repo: string; branch: string; token: string; busy: boolean; error: string; repos: any[]; user: any };
  declare ship: any;
  declare preview: {
    entryPref?: string | null;
    html: any;
    entry: any;
    logs: any[];
    driving: boolean;
    probe: any;
    engineLoadAt: number;
    error: string;
    /** Preview checks the agent is running right now (check_preview / run_in_preview). */
    checks?: number;
    /** The floating preview stays up until this time after the last check, so its result can be seen. */
    showUntil?: number;
  };
  declare width: number;
  declare running: boolean;
  declare engine: Engine | null;
  declare approvals: Record<string, any>;
  declare toast: { text: any; id: string };
  declare native: NativeBridge | null;
  declare ready: boolean;
  declare fileCache: { path: any; text: string; failed?: boolean };
  declare savingFile?: boolean;
  declare queueWaitingForSave?: boolean;
  declare _raf: number;
  declare _rafT: number;
  declare _toastT: number;
  declare _saveT: number;
  declare previewHost: PreviewHost;
  // Selecting the initial workspace precedes the first ready render. A stable
  // callback loads the page on mount, without reloading on every store update.
  readonly bindPreviewFrame = (frame: HTMLIFrameElement | null) => {
    if (this.frameRef.current === frame) return;
    this.frameRef.current = frame;
    if (!frame) this.previewHost?.reset(false);
    else if (!this.preview.checks && !this.preview.driving) void this.refreshPreview();
  };
  declare _onResize: () => void;
  declare _onKey: (e: any) => void;
  declare _tick: number;
  declare wsUnsub: any;
  declare _pvT: number;
  declare _probeT: number;
  declare _queueT: number;
  declare requestGeneration?: symbol;
  declare previewRequest?: symbol;
  declare fileRequest?: symbol;
  declare restoring?: AbortController;
  disposed = false;
  declare redo_: {
    workspace: Workspace;
    session: Store['session'];
    revision: string;
    snap: Map<string, string | null>;
    reverted: boolean[];
  } | null;
  declare modelTest: any;

  constructor({ React, onChange }: any) {
    this.React = React;
    this.onChange = onChange;
    this.frameRef = React.createRef();
    this.inputRef = React.createRef();
    this.dirInputRef = React.createRef();
    this.streamRef = React.createRef();
    let saved: Record<string, any> = {};
    try {
      saved = JSON.parse(localStorage.getItem('opendevv-v0.settings') || '{}') || {};
    } catch {}
    this.settings = { ...DEFAULT_SETTINGS, ...saved };
    this.settings.apiKey = typeof saved.apiKey === 'string' ? saved.apiKey : '';
    this.settings.ghToken = typeof saved.ghToken === 'string' ? saved.ghToken :
      typeof saved.githubToken === 'string' ? saved.githubToken : '';
    delete this.settings.githubToken;
    // A classic API key can only be used with Anthropic. A trial must be explicitly approved in this tab.
    if (saved.provider !== 'builtin' || !trialApproved(this.settings.model)) {
      this.settings.provider = DEFAULT_SETTINGS.provider;
      if (saved.provider === 'builtin') this.settings.model = saved.keyModel || DEFAULT_SETTINGS.model;
    }
    if ('apiKey' in Object(saved) || 'ghToken' in Object(saved) || 'githubToken' in Object(saved)) persistPreferences(this);
    this.ui = {
      page: 'code',
      tab: 'preview',
      sidebarOpen: false,
      workOpen: false,
      modal: null,
      device: 'desktop',
      consoleOpen: false,
      openFile: null,
      openChange: null,
      expanded: {},
      menuIdx: 0,
      menuOff: false,
      dirs: {},
      confirmRevert: false,
      hold: null,
    };
    this.composer = '';
    this.mode = 'ask';
    this.strategy = 'solo';
    this.queue = [];
    this.sessions = [];
    this.activeId = null;
    this.ws = null;
    this.workspaces = [];
    try {
      const servers = JSON.parse(localStorage.getItem('opendevv-v0.mcp') || '[]');
      this.mcp = servers.filter((server: any) => server && typeof server.id === 'string' && typeof server.url === 'string');
      if (this.mcp.some((server: any) => 'header' in server || 'headers' in server)) persistServers(this);
    } catch {
      this.mcp = [];
    }
    this.mcpLive = {};
    this.mcpForm = { name: '', url: '', header: '' };
    this.gh = { repo: '', branch: '', token: this.settings.ghToken, busy: false, error: '', repos: [], user: null };
    this.ship = {
      branch: '',
      message: '',
      prTitle: '',
      prBody: '',
      openPr: true,
      busy: false,
      steps: [],
      result: null,
      error: '',
    };
    this.preview = { html: null, entry: null, logs: [], driving: false, probe: null, engineLoadAt: 0, error: '', checks: 0, showUntil: 0 };
    this.width = window.innerWidth;
    this.running = false;
    this.engine = null;
    this.approvals = {};
    this.toast = null as any;
    this.native = window.opendevvNative || null;
    this.credentials = new ClassicCredentials(this);
    this.ready = false;
    this.fileCache = { path: null, text: '' };
  }

  changed() {
    if (this._raf || this.disposed) return;
    // rAF batches renders; the timer keeps state flowing when the tab or frame is hidden (rAF pauses there)
    const flush = () => {
      if (!this._raf) return;
      cancelAnimationFrame(this._raf);
      clearTimeout(this._rafT);
      this._raf = null as any;
      this.onChange();
    };
    this._raf = requestAnimationFrame(flush);
    this._rafT = setTimeout(flush, 150);
  }
  vals() {
    return buildView(this);
  }
  get session() {
    return this.sessions.find((s) => s.id === this.activeId) || this.sessions[0];
  }
  notify(text?: any, ms = 2600) {
    this.toast = { text, id: uid() };
    this.changed();
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => {
      this.toast = null as any;
      this.changed();
    }, ms);
  }
  saveSettings() {
    persistPreferences(this);
    return this.credentials.saveKeys();
  }
  saveMcp() {
    persistServers(this);
    return this.credentials.saveServers();
  }
  saveSessions() {
    if (this.disposed) return;
    clearTimeout(this._saveT);
    const workspace = this.ws;
    this._saveT = setTimeout(() => {
      if (this.ws === workspace) this.flushSessions();
    }, 500);
  }
  flushSessions() {
    if (!this._saveT || !this.ws) return;
    clearTimeout(this._saveT);
    this._saveT = 0;
    return kv.set(
      'sessions:' + this.ws.id,
      this.sessions.map((s) => ({
        ...s,
        blocks: s.blocks.map((b: any) =>
          b.type === 'approval' && b.state === 'pending' ? { ...b, state: 'expired' } : b,
        ),
      })),
    );
  }

  async init() {
    this.applyTheme(this.resolvedTheme());
    this.applyAccent();
    this.previewHost = new PreviewHost(
      () => this.frameRef.current,
      (entry: any) => {
        this.preview.logs.push(entry);
        if (this.preview.logs.length > 200) this.preview.logs.shift();
        this.changed();
      },
    );
    this._onResize = () => {
      this.width = window.innerWidth;
      this.changed();
    };
    window.addEventListener('resize', this._onResize);
    this._onKey = (e?) => {
      if (e.key === 'Escape') {
        if (this.ui.modal) {
          this.ui.modal = null;
          this.changed();
        } else if (this.running || this.restoring) this.stop();
      }
    };
    window.addEventListener('keydown', this._onKey);
    await this.credentials.load();
    if (this.disposed) return;
    this.workspaces = (await kv.get('workspaces')) || [];
    if (this.disposed) return;
    // Older Recent entries copied temporary folder grants into IndexedDB.
    // Drop them before writing the updated list, retaining project history.
    for (const record of this.workspaces) {
      if (record.meta?.access === 'native') delete record.meta.root;
    }
    let ws = null;
    // The last selection is only a hint. A denied read must still allow
    // startup with the sandbox available in the workspace database.
    let lastId: string | null = null;
    try {
      lastId = localStorage.getItem('opendevv-v0.ws');
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
    }
    const rec = this.workspaces.find((w) => w.id === lastId);
    try {
      if (rec && rec.kind === 'cloud') ws = await loadCloud(rec.id);
      else if (rec && rec.kind === 'github') ws = await this.reopenGitHub(rec);
    } catch (e) {
      console.warn('[opendevv-v0] could not reopen workspace', e);
    }
    if (!ws) {
      const c = this.workspaces.find((w) => w.kind === 'cloud');
      if (c) ws = await loadCloud(c.id);
    }
    if (this.disposed) return;
    if (!ws) ws = await createCloud('My sandbox', 'web');
    await this.useWorkspace(ws, { silent: true });
    if (this.disposed) return;
    this.mcp.filter((m: any) => m.enabled && !this.mcpLive[m.id]).forEach((m: any) => this.connectMcp(m.id));
    this.ready = true;
    this.changed();
    this._tick = setInterval(() => {
      if (this.running || this.session?.blocks.some((b: any) => b.type === 'wait' && b.until > Date.now())) this.changed();
    }, 1000);
  }
  dispose() {
    this.disposed = true;
    (this as any).askCode?.stop();
    this.stop();
    this.flushSessions();
    this.wsUnsub?.();
    clearTimeout(this._toastT);
    clearTimeout(this._rafT);
    if (this._raf) cancelAnimationFrame(this._raf);
    clearInterval(this._tick);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKey);
    this.previewHost && this.previewHost.dispose();
  }

  go(page?: any) {
    this.ui.page = page;
    this.ui.sidebarOpen = false;
    this.changed();
  }
  setTab(tab?: any) {
    this.ui.tab = tab;
    this.ui.tabTouchedAt = Date.now();
    if (this.width < 1180) this.ui.workOpen = true;
    this.changed();
  }
  autoPreview() {
    if (this.ui.tab !== 'preview' && Date.now() - (this.ui.tabTouchedAt || 0) > 20000) this.ui.tab = 'preview';
  }

  set(key?: any, value?: any) {
    this.settings[key] = value;
    // A blocked preference write must not leave the document using full
    // motion after the user has selected reduced motion in this window.
    try {
      this.saveSettings();
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      this.notify('Setting changed for this session. Could not save your preference.');
    }
    if (key === 'accent' || key === 'motion') this.applyAccent();
    this.changed();
  }
}

// The Store method groups declared in sibling files, typed onto the instance and installed on the prototype.
export interface Store
  extends ThemeMethods,
    WorkspacesMethods,
    SessionsMethods,
    ComposerMethods,
    RunsMethods,
    EventsMethods,
    ApprovalsMethods,
    HistoryMethods,
    FilesMethods,
    SettingsMethods,
    McpMethods {}
mixin(
  Store,
  themeMethods,
  workspacesMethods,
  sessionsMethods,
  composerMethods,
  runsMethods,
  eventsMethods,
  approvalsMethods,
  historyMethods,
  filesMethods,
  settingsMethods,
  mcpMethods,
);
