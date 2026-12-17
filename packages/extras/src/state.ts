/**
 * extras/state.ts
 *
 * Small helpers the Extras pages share: per-feature history in localStorage, the theme switch that follows the
 * OpenDevv app (including live changes made in another tab or in the parent app), and the hand-off that sends a
 * prompt to OpenDevv's AI Coding page.
 */
import { featureById, featureUrl } from './registry';

/* ───────────── history ───────────── */

export interface HistoryEntry<T = unknown> {
  id: string;
  at: number;
  title: string;
  data: T;
}

const HKEY = (feature: string) => `opendevv.extras.${feature}.history`;

/**
 * Keeps `?tab=` in the page URL in step with the open tab (Flow IQ, CodeViz, Prompt Lab), so a reload or a copied link
 * lands on the same tab. Other query parameters and the hash are kept. Silently does nothing where history is blocked.
 */
export function syncUrlTab(tab: string): void {
  try {
    // The host authorizes tool requests against the exact URL it mounted.
    if (window.parent !== window) return;
    const u = new URL(location.href);
    if (u.searchParams.get('tab') === tab) return;
    u.searchParams.set('tab', tab);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  } catch {
    /* sandboxed frame or opaque URL: the tab still works, only the address does not follow */
  }
}

/** Saved runs for a feature, newest first. */
export function loadHistory<T>(feature: string): HistoryEntry<T>[] {
  try {
    return JSON.parse(localStorage.getItem(HKEY(feature)) || '[]');
  } catch {
    return [];
  }
}

/** Prepends an entry and keeps the newest `max`. Returns the new list. */
export function pushHistory<T>(feature: string, title: string, data: T, max = 30): HistoryEntry<T>[] {
  const entry: HistoryEntry<T> = { id: Math.random().toString(36).slice(2, 10), at: Date.now(), title: title.slice(0, 120), data };
  const list = [entry, ...loadHistory<T>(feature)].slice(0, max);
  try {
    localStorage.setItem(HKEY(feature), JSON.stringify(list));
  } catch {
    /* quota: keep the in-memory list */
  }
  return list;
}

export function clearHistory(feature: string): void {
  localStorage.removeItem(HKEY(feature));
}

/** Writes a whole list back (used to update an entry in place). Returns the list. */
export function saveHistory<T>(feature: string, list: HistoryEntry<T>[]): HistoryEntry<T>[] {
  try {
    localStorage.setItem(HKEY(feature), JSON.stringify(list));
  } catch {
    /* quota: keep the in-memory list */
  }
  return list;
}

/** Per-feature preferences (last options, panel sizes). */
export function loadPrefs<T extends object>(feature: string, defaults: T): T {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(`opendevv.extras.${feature}.prefs`) || '{}') };
  } catch {
    return defaults;
  }
}
export function savePrefs(feature: string, prefs: object): void {
  try {
    localStorage.setItem(`opendevv.extras.${feature}.prefs`, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

/* ───────────── theme ───────────── */

/** Applies the OpenDevv theme to this page and keeps it in sync with the app. Returns an unsubscribe function. */
export function syncTheme(onChange?: (theme: 'light' | 'dark') => void): () => void {
  const root = document.documentElement;
  root.setAttribute('data-design', 'opendevv');
  const apply = () => {
    let pref = 'light';
    try {
      pref = JSON.parse(localStorage.getItem('opendevv-v0.settings') || '{}').themePref || 'light';
    } catch {
      /* default */
    }
    const theme = pref === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : pref;
    if (root.getAttribute('data-theme') !== theme) {
      root.setAttribute('data-theme', theme);
      onChange?.(theme as 'light' | 'dark');
    }
  };
  apply();
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === 'opendevv-v0.settings') apply();
  };
  const onMessage = (e: MessageEvent) => {
    if (e.data && e.data.type === 'opendevv:theme') apply();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener('message', onMessage);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('message', onMessage);
  };
}

/**
 * Switches to another Extras tool. Inside the OpenDevv app the parent swaps its Extras frame (message
 * opendevv:open-extras). Only other hosts need a timed fallback. Navigating a registered frame independently
 * would invalidate its bridge if the workspace takes longer to render. Standalone pages navigate directly.
 */
export function openTool(id: string): void {
  const f = featureById(id);
  if (!f) return;
  if (isEmbedded()) {
    window.parent.postMessage({ type: 'opendevv:open-extras', id }, window.location.origin);
  } else if (window.parent !== window) {
    window.parent.postMessage({ type: 'opendevv:open-extras', id }, '*');
    setTimeout(() => { location.href = featureUrl(f, undefined, true); }, 500);
  } else location.href = featureUrl(f);
}

/** The browser serves the workspace at / and the desktop loads /index.html. */
const workspacePaths = new Set(['/', '/index.html', '/OpenDevv.dc.html', '/OpenDevv.html']);
export const isEmbedded = (): boolean => {
  if (window.parent === window || new URLSearchParams(window.location.search).get('embed') !== '1') return false;
  try {
    const parent = window.parent.location;
    return parent.origin !== 'null' && parent.origin === window.location.origin && workspacePaths.has(parent.pathname);
  } catch {
    return false;
  }
};

/* ───────────── hand-off to AI Coding ───────────── */

/** Sends text to OpenDevv's composer. Inside the app it switches to AI Coding; standalone it opens the app. */
export function sendToAICoding(text: string): void {
  if (window.parent !== window) {
    // A foreign frame must neither receive project text nor leave a draft
    // for an unrelated workspace to consume on its next launch.
    if (isEmbedded()) window.parent.postMessage({ type: 'opendevv:compose', text }, window.location.origin);
    return;
  }
  localStorage.setItem('opendevv.handoff', JSON.stringify({ text, at: Date.now() }));
  window.open('OpenDevv.dc.html', '_blank', 'noopener');
}

/** Copies text; resolves false when the clipboard is blocked (the caller should offer a download). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Downloads text as a file. */
export function downloadText(name: string, text: string, type = 'text/plain'): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

/** "3m ago" style relative time. */
export function ago(t: number): string {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}
