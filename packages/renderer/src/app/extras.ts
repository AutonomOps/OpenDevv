/**
 * opendevv/app/extras.ts
 *
 * The Extras section of the OpenDevv shell: the side-menu flyout that lists every Extras tool (grouped, with
 * sub-tabs), the hub page, and the frame that shows the open tool. Each tool is its own page at the project root
 * (see src/extras/registry.ts), so it works inside the app and on its own; inside the app it runs in a frame with
 * ?embed=1 and talks back through postMessage:
 *   { type: 'opendevv:compose', text }  put text in the AI Coding composer and switch to AI Coding
 *   { type: 'opendevv:open-extras', id, tab? }  switch the Extras frame to another tool (CodeWhisper → File Compare)
 * Prompts handed off from a standalone tool page arrive through localStorage ('opendevv.handoff') on the next load.
 */
import { FEATURES, GROUPS, featureById, featureUrl } from '../../../extras/src/registry';
import { ask, NotConnectedError, type AskOptions } from '../../../extras/src/ai';
import { askStream } from '../../../extras/src/stream';
import type { Settings } from '../../../protocol/src/domain';
import type { OpenDevvStore } from './OpenDevvStore';
import { nativeProject } from '../../../workspaces/src/sources';
import { sha256 } from '../../../extras/src/compare/analysis';
import { normPath, skipPath } from '../../../workspaces/src/paths';
import { objectColor } from '../../../runtime/src/shared/flat3d';

export interface ExtrasUi {
  feature: string | null;
  tab: string | null;
  menu: boolean;
  /** Filter typed in the flyout's search box. */
  query: string;
}

const ui = (st: OpenDevvStore): ExtrasUi => ((st.eui as any).extras ||= { feature: null, tab: null, menu: false, query: '' });

// Focus on mount, even when the renderer is busy. A stable callback leaves
// keyboard focus alone when typing or tabbing through the results.
const focusSearch = (input: HTMLInputElement | null) => {
  input?.focus();
};

/** Last opened tools, newest first (ids), shown on top of the flyout. */
const RECENT_KEY = 'opendevv.extras.recent';
function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function pushRecent(id: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...loadRecent().filter((x) => x !== id)].slice(0, 6)));
  } catch {
    /* storage blocked: no recent list */
  }
}

/** Opens a tool (or the hub when `id` is null) in the main area. */
export function openExtras(st: OpenDevvStore, id: string | null, tab: string | null = null): void {
  const x = ui(st);
  x.feature = id;
  x.tab = tab;
  x.menu = false;
  if (id) pushRecent(id);
  st.goE('extras');
}

/** Only the currently displayed, registered tool may request a completion.
 * Validate the real document too, since a frame can navigate after mounting. */
export function trustedTool(st: OpenDevvStore, event: MessageEvent): boolean {
  if (event.origin === 'null' || event.origin !== location.origin || !event.source) return false;
  const x = ui(st);
  const tool = x.feature && featureById(x.feature);
  if (st.eui.page !== 'extras' || !tool || tool.ready === false) return false;
  const expected = new URL(featureUrl(tool, x.tab || undefined, true), document.baseURI).href;
  const frame = Array.from(document.querySelectorAll('iframe')).find(el => el.contentWindow === event.source);
  try { return frame?.src === expected && frame.contentWindow?.location.href === expected; }
  catch { return false; }
}

/** The child cannot supply a provider, base URL, credential, tool or runtime
 * argument. Keep access to the selected route and native vault in this frame. */
async function answerTool(st: OpenDevvStore, event: MessageEvent, port: MessagePort, controller: AbortController) {
  const options = event.data.options;
  const reply = (message: object) => port.postMessage(message);
  port.onmessage = ({ data }) => { if (data?.cancel) controller.abort(); };
  reply({ accepted: true });
  let key = '';
  try {
    if (!st.connected()) throw new NotConnectedError();
    if (typeof options?.system !== 'string' || (options.prompt !== undefined && typeof options.prompt !== 'string') ||
        (options.model !== undefined && (typeof options.model !== 'string' || options.model.length > 200)) ||
        (options.reservedProvider !== undefined && (typeof options.reservedProvider !== 'string' || !options.reservedProvider || options.reservedProvider.length > 100)) ||
        (options.expectedConnection !== undefined && (typeof options.expectedConnection !== 'string' || event.data.stream)) ||
        (options.maxTokens !== undefined && (!Number.isSafeInteger(options.maxTokens) || options.maxTokens < 1 || options.maxTokens > 1_000_000)) ||
        (options.history !== undefined && (!Array.isArray(options.history) ||
          options.history.some((m: any) => !['user', 'assistant'].includes(m?.role) || typeof m.content !== 'string'))) ||
        JSON.stringify(options).length > 2_000_000) throw new Error('Invalid tool request.');
    // A reservation can veto a different provider. The host still selects the route.
    const { system, prompt, history, maxTokens, model, reservedProvider, expectedConnection } = options;
    const request: AskOptions = { system, prompt, history, maxTokens, model, reservedProvider, expectedConnection,
      signal: controller.signal, onRetry: retry => reply({ retry }) };
    const route = st.runSettings() as Settings;
    const project = nativeProject(st.ws);
    key = route.apiKey || '';
    const result = event.data.stream
      ? await askStream({ ...request, onDelta: delta => reply({ delta }) }, route, project)
      : await ask(request, route, project);
    reply({ result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Model request failed.';
    reply({ error: (key ? message.replaceAll(key, '[redacted]') : message).slice(0, 300),
      notConnected: error instanceof NotConnectedError });
  } finally { port.close(); }
}

/** Listens for messages from tool frames and picks up hand-offs from standalone tool pages. */
export function bindExtrasBridge(st: OpenDevvStore): () => void {
  const requests = new Set<AbortController>();
  const compose = (text: string, review = false) => {
    if (typeof text !== 'string' || !text.trim()) return;
    // The composer stays alive while Extras is open. Ask before leaving
    // the tool so cancelling keeps both drafts available for review.
    if (st.composer && st.composer !== text &&
        !window.confirm('Replace your unsent AI Coding draft with this prompt?')) return;
    if (review && st.mode === 'auto') st.setMode('ask');
    st.goE('code');
    st.setComposer ? st.setComposer(text) : ((st as any).composer = text);
    st.notify('Prompt from Extras is in the composer. Review it and send.');
    st.changed();
  };
  // Extras can select a different project from the coding workspace. Require
  // both the path and the reviewed bytes to match before opening a draft.
  const draftFinding = async (event: MessageEvent) => {
    const { path, digest } = event.data.insight || {};
    if (ui(st).feature !== 'insights' || typeof path !== 'string' || !path || path !== normPath(path) ||
        skipPath(path) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return;
    const ws = st.ws;
    const revision = ws?.revision;
    const mismatch = 'Open the same project in AI Coding and rerun the analysis. The file is missing or changed.';
    if (!ws?.has(path)) return st.notify(mismatch);
    try {
      const text = await ws.read(path, { fresh: true });
      const actual = await sha256(new TextEncoder().encode(text).buffer);
      if (st.disposed || !trustedTool(st, event)) return;
      if (ws !== st.ws || revision !== ws.revision || actual !== digest) return st.notify(mismatch);
      compose(event.data.text, true);
    } catch {
      if (!st.disposed && trustedTool(st, event)) st.notify(mismatch);
    }
  };
  const onMessage = (e: MessageEvent) => {
    const d = e.data;
    if (!d || typeof d.type !== 'string' || !d.type.startsWith('opendevv:') || !trustedTool(st, e)) return;
    if (d.type === 'opendevv:connect') return st.setTestMode(true);
    if (d.type === 'opendevv:ask' && e.ports.length === 1) {
      if (requests.size >= 8) {
        e.ports[0].postMessage({ error: 'Too many active tool requests.' });
        e.ports[0].close();
        return;
      }
      const controller = new AbortController();
      requests.add(controller);
      void answerTool(st, e, e.ports[0], controller).finally(() => requests.delete(controller));
      return;
    }
    if (d.type === 'opendevv:compose' && typeof d.text === 'string') {
      if ('insight' in d) void draftFinding(e);
      else compose(d.text);
    }
    if (d && d.type === 'opendevv:open-extras' && typeof d.id === 'string' && featureById(d.id)) openExtras(st, d.id, typeof d.tab === 'string' ? d.tab : null);
    // Workspaces opens AI Coding or Ask Code for a project: { type: 'opendevv:open-page', page: 'code' | 'ask' }.
    if (d && d.type === 'opendevv:open-page' && (d.page === 'code' || d.page === 'ask')) { st.goE(d.page); st.changed(); }
  };
  window.addEventListener('message', onMessage);
  if (new URLSearchParams(location.search).get('connect') === 'trial') st.setTestMode(true);
  try {
    // The same from a standalone Workspaces page: it leaves { page, at } and opens the app.
    const pg = JSON.parse(localStorage.getItem('opendevv.openPage') || 'null');
    if (pg) localStorage.setItem('opendevv.openPage', 'null');
    if (pg && (pg.page === 'code' || pg.page === 'ask') && Date.now() - pg.at < 10 * 60 * 1000) setTimeout(() => { st.goE(pg.page); st.changed(); }, 0);
  } catch {
    /* no page hand-off */
  }
  try {
    const h = JSON.parse(localStorage.getItem('opendevv.handoff') || 'null');
    localStorage.removeItem('opendevv.handoff');
    if (h && h.text && Date.now() - h.at < 10 * 60 * 1000) setTimeout(() => compose(h.text), 0);
  } catch {
    /* no hand-off */
  }
  return () => {
    window.removeEventListener('message', onMessage);
    for (const controller of requests) controller.abort();
  };
}

/** Extras tools that have their own rail button (they open in the Extras frame and leave the flyout). */
export const RAIL_TOOLS = ['codehawk', 'experts', 'insights'];
const ASSETS_ICON = 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M21 7l-9 5-9-5';

/** Template values for the flyout, the hub and the tool frame. */
export function extrasView(st: OpenDevvStore, out: Record<string, any>): void {
  const x = ui(st);
  const page = st.eui.page;
  const open = page === 'extras' ? featureById(x.feature || '') : undefined;
  const onRailTool = !!open && RAIL_TOOLS.includes(open.id);
  // The rail's Extras button toggles the flyout instead of switching page; CodeHawk, Experts and CodeInsights open
  // their tool directly and light up while it is showing.
  out.rail = (out.rail || []).map((r: any) => {
    if (r.key === 'extras') {
      const on = x.menu || (page === 'extras' && !onRailTool) || page === 'assets';
      // The capsule marks the page; an open flyout shows as expanded instead.
      const current = (page === 'extras' && !onRailTool) || page === 'assets';
      return { ...r, on: current, expanded: !!x.menu, onClick: () => { x.menu = !x.menu; x.query = ''; st.changed(); }, bg: on ? 'var(--e-rail-on)' : 'transparent', fg: on ? 'var(--e-accent)' : 'var(--e-text-3)', shadow: on ? 'var(--e-rail-on-shadow)' : 'none' };
    }
    if (RAIL_TOOLS.includes(r.key)) {
      const on = page === 'extras' && !!open && open.id === r.key;
      return { ...r, on, onClick: () => openExtras(st, r.key), bg: on ? 'var(--e-rail-on)' : 'transparent', fg: on ? 'var(--e-accent)' : 'var(--e-text-3)', shadow: on ? 'var(--e-rail-on-shadow)' : 'none' };
    }
    return r;
  });
  out.extrasMenuOpen = x.menu;
  out.extrasSearchRef = focusSearch;
  out.onExtrasClose = () => { x.menu = false; st.changed(); };
  out.onExtrasHub = () => openExtras(st, null);
  // Flyout search: a tool matches on its name, its one-liner or any of its tab names.
  const q = (x.query || '').trim().toLowerCase();
  const hit = (...texts: string[]) => !q || texts.some((t) => t.toLowerCase().includes(q));
  out.extrasQuery = x.query || '';
  out.onExtrasQuery = (e: any) => { x.query = String(e.target.value || ''); (x as any).active = 0; st.changed(); };
  out.onExtrasQueryKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (x.query) x.query = '';
      else x.menu = false;
      st.changed();
    } else if (e.key === 'Enter') {
      // Opens the highlighted result (the first one by default), so "flow" + Enter lands in Flow IQ.
      const all = (out.extrasGroups as any[]).flatMap((g: any) => g.items);
      const pick = all[(x as any).active || 0] || all[0];
      if (pick) { e.preventDefault(); pick.onClick(); }
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // Arrow keys move the highlight through the results, wrapping at both ends; focus stays in the search box.
      const n = (out.extrasGroups as any[]).flatMap((g: any) => g.items).length;
      if (!n) return;
      e.preventDefault();
      (x as any).active = (((x as any).active || 0) + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      st.changed();
    }
  };
  out.extrasGroups = GROUPS.map((g) => ({
    key: g.id,
    label: g.label,
    blurb: g.blurb,
    items: [
      ...FEATURES.filter((f) => f.group === g.id && !RAIL_TOOLS.includes(f.id)).map((f) => {
      const on = !!open && open.id === f.id;
      const soon = f.ready === false;
      return {
        key: f.id,
        label: f.label,
        blurb: soon ? 'Coming in the next build' : f.blurb,
        opacity: soon ? 0.5 : 1,
        icon: f.icon,
        bg: on ? 'var(--e-blue-soft)' : 'transparent',
        fg: on ? 'var(--e-blue-ink)' : 'var(--e-text)',
        onClick: () => (soon ? undefined : openExtras(st, f.id)),
        hasTabs: !soon && !!(f.tabs && f.tabs.length),
        tabs: (f.tabs || []).map((t) => {
          const ton = on && x.tab === t.id;
          return { key: t.id, label: t.label, bg: ton ? 'var(--e-accent)' : 'var(--e-chip)', fg: ton ? 'var(--e-on-accent)' : 'var(--e-text-2)', onClick: () => openExtras(st, f.id, t.id) };
        }),
      };
    }),
      // 3D assets: the 3D Studio is a registry tool now (Create group, with Robots / Utility / Glossy deep links)
    ].filter((it: any) => hit(it.label, it.blurb, ...(it.tabs || []).map((t: any) => t.label))),
  })).filter((g) => g.items.length > 0);
  out.extrasNoMatch = !!q && !(out.extrasGroups as any[]).length;
  // Recently opened tools on top of the flyout (hidden while searching, so results stay unique).
  if (!q) {
    const all = (out.extrasGroups as any[]).flatMap((g: any) => g.items);
    const recent = loadRecent()
      .filter((id) => !RAIL_TOOLS.includes(id))
      .map((id) => all.find((it: any) => it.key === id))
      .filter(Boolean)
      .slice(0, 3);
    if (recent.length) out.extrasGroups = [{ key: 'recent', label: 'Recent', blurb: 'Tools you opened last', items: recent.map((it: any) => ({ ...it, hasTabs: false })) }, ...(out.extrasGroups as any[])];
  }
  // The highlighted result (arrow keys): drawn like the open tool, announced through aria-selected.
  {
    const all = (out.extrasGroups as any[]).flatMap((g: any) => g.items);
    const a = all[Math.min((x as any).active || 0, Math.max(0, all.length - 1))];
    if (a && (q || (x as any).active)) { a.bg = 'var(--e-blue-soft)'; a.fg = 'var(--e-blue-ink)'; a.selected = true; }
    out.extrasActiveLabel = a && (q || (x as any).active) ? a.label : '';
  }
  out.pgExtras = page === 'extras';
  out.extrasHasFeature = !!open;
  out.extrasHub = page === 'extras' && !open;
  out.extrasSrc = open ? featureUrl(open, x.tab || undefined, true) : '';
  out.extrasTitle = open ? open.label : 'Extras';
  if (page === 'extras') out.pageTitle = open ? open.label : 'Extras';
  if (page === 'assets') out.pageTitle = '3D assets';
  out.extrasCards = FEATURES.filter((f) => f.ready !== false).map((f, i) => ({
    key: f.id,
    label: f.label,
    blurb: f.blurb,
    robot: f.robot,
    // where WebGL cannot draw the robot, the card shows the tool's menu icon in the robot's colour
    icon: f.icon,
    robotColor: objectColor(f.robot),
    group: (GROUPS.find((g) => g.id === f.group) || { label: '' }).label,
    delay: i * 35 + 'ms',
    onClick: () => openExtras(st, f.id),
    hasTabs: !!(f.tabs && f.tabs.length),
    tabs: (f.tabs || []).slice(0, 4).map((t) => ({ key: t.id, label: t.label, onClick: (e: any) => { e && e.stopPropagation && e.stopPropagation(); openExtras(st, f.id, t.id); } })),
    moreTabs: f.tabs && f.tabs.length > 4 ? `+${f.tabs.length - 4}` : '',
  }));
  out.extrasCount = FEATURES.filter((f) => f.ready !== false).length;
}
