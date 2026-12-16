/**
 * opendevv-graph/skin.ts
 *
 * The one switch for how code graphs look everywhere (the AI Coding lookup window, Ask Code, Experts Chat, Settings
 * previews): "regular", "glossy" or "light". Stored in localStorage (`opendevv.graph.skin`), announced on the window
 * (`opendevv:graph-skin`) and to the parent frame, so the Extras pages inside OpenDevv's frame follow the app's choice.
 * Ask Code also switches its whole page to the glossy theme when the graph is glossy.
 */
import type { GraphSkin } from './paint';

const KEY = 'opendevv.graph.skin';
const EVT = 'opendevv:graph-skin';

const isSkin = (value: unknown): value is GraphSkin => value === 'light' || value === 'glossy' || value === 'regular';

export function graphSkin(): GraphSkin {
  try {
    const stored = localStorage.getItem(KEY);
    return isSkin(stored) ? stored : 'regular';
  } catch {
    return 'regular';
  }
}

export function setGraphSkin(skin: GraphSkin, broadcast = true): void {
  try {
    localStorage.setItem(KEY, skin);
  } catch {
    /* storage off: the event still updates this page */
  }
  window.dispatchEvent(new CustomEvent(EVT, { detail: skin }));
  if (!broadcast) return;
  // frames of the same app (Extras pages) and the app around them
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage({ type: EVT, skin }, '*');
  } catch {
    /* cross-origin parent */
  }
  try {
    for (const f of Array.from(document.querySelectorAll('iframe'))) f.contentWindow?.postMessage({ type: EVT, skin }, '*');
  } catch {
    /* no frames */
  }
}

/** Calls fn whenever the skin changes (this page, another tab, or a parent / child frame). Returns the unsubscribe. */
export function onGraphSkin(fn: (skin: GraphSkin) => void): () => void {
  const local = (e: Event) => {
    const skin = (e as CustomEvent).detail;
    fn(isSkin(skin) ? skin : graphSkin());
  };
  const store = (e: StorageEvent) => e.key === KEY && fn(graphSkin());
  const msg = (e: MessageEvent) => {
    const d = e.data;
    if (d && d.type === EVT && isSkin(d.skin) && d.skin !== graphSkin()) setGraphSkin(d.skin, false);
  };
  window.addEventListener(EVT, local);
  window.addEventListener('storage', store);
  window.addEventListener('message', msg);
  return () => {
    window.removeEventListener(EVT, local);
    window.removeEventListener('storage', store);
    window.removeEventListener('message', msg);
  };
}
