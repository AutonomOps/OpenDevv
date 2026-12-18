/**
 * opendevv/app/views/mcpFocus.ts
 *
 * Focus for the MCP page's drawer, a modal dialog. Opening it moves focus inside; Tab and Shift+Tab stay inside;
 * Escape closes it from anywhere (app/shell.ts, after a store modal such as an approval and before a run is
 * stopped); closing gives focus back to the control that opened it. When that control is gone, as a removed
 * server's pill is, focus goes to the server's catalog card, then to the search box.
 */

const DRAWER = '[data-mcp-drawer]';
const SEARCH = 'input[aria-label="Search MCP servers"]';
/** The drawer's server view, for focusDrawer after a catalog entry becomes an added server. */
export const SERVER_VIEW = DRAWER + ' [data-mcp-status]';
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export type DrawerTarget = { kind: 'entry' | 'server'; id: string };

const frame = (fn: () => void) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fn);
};

const escape = (value: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(value) : value);

/** True while the drawer is open and on screen. */
export function drawerShown(st: any): boolean {
  return !!st.eui?.mcpOpen && typeof document !== 'undefined' && !!document.querySelector(DRAWER);
}

/**
 * Moves focus into the drawer once `ready` has rendered (a few frames at most), unless focus is already inside it.
 * After Connect, `ready` is the server view, so a field that the swap removed does not leave focus on the page.
 */
export function focusDrawer(ready = DRAWER, tries = 10): void {
  if (typeof document === 'undefined') return;
  frame(() => {
    const el = document.querySelector(DRAWER) as HTMLElement | null;
    if (!el || !document.querySelector(ready)) {
      if (tries > 0) focusDrawer(ready, tries - 1);
      return;
    }
    if (!el.contains(document.activeElement)) el.focus();
  });
}

/** Opens the drawer on a catalog entry (a new draft) or on an added server, and remembers the control that opened it. */
export function openDrawer(st: any, target: DrawerTarget): void {
  const e = st.eui;
  if (!e.mcpOpen && typeof document !== 'undefined') {
    const active = document.activeElement as HTMLElement | null;
    e.mcpOpener = active && active !== document.body ? active : null;
  }
  e.mcpOpen = target;
  e.mcpDraft = null;
  st.changed();
  focusDrawer();
}

/**
 * Closes the drawer and gives focus back: to the opener, else to the catalog card of `catalogId` (by default the
 * open entry's, or the open server's), else to the search box.
 */
export function closeDrawer(st: any, catalogId?: string): void {
  const e = st.eui;
  const open: DrawerTarget | null = e.mcpOpen;
  if (!open) return;
  const card = catalogId ?? (open.kind === 'entry' ? open.id : (st.mcp || []).find((r: any) => r.id === open.id)?.catalogId);
  const opener: HTMLElement | null = e.mcpOpener || null;
  e.mcpOpen = null;
  e.mcpDraft = null;
  e.mcpOpener = null;
  st.changed();
  if (typeof document === 'undefined') return;
  const restore = (tries: number) =>
    frame(() => {
      // Wait for the render that removes the drawer; a removed server's pill goes in the same render.
      if (document.querySelector(DRAWER)) {
        if (tries > 0) restore(tries - 1);
        return;
      }
      const back =
        (opener?.isConnected ? opener : null) ||
        (card ? (document.querySelector(`[data-mcp-card="${escape(card)}"] button`) as HTMLElement | null) : null) ||
        (document.querySelector(SEARCH) as HTMLElement | null);
      back?.focus();
    });
  restore(10);
}

/** Keeps Tab inside the drawer: past the last control focus wraps to the first, and Shift+Tab wraps back. */
export function trapTab(ev: any): void {
  if (ev?.key !== 'Tab' || ev.altKey || ev.ctrlKey || ev.metaKey || typeof document === 'undefined') return;
  const root = (ev.currentTarget as HTMLElement | null) || (document.querySelector(DRAWER) as HTMLElement | null);
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
  const active = document.activeElement;
  if (!items.length) {
    ev.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const outside = !root.contains(active) || active === root;
  if (ev.shiftKey && (active === first || outside)) {
    ev.preventDefault();
    last.focus();
  } else if (!ev.shiftKey && (active === last || !root.contains(active))) {
    ev.preventDefault();
    first.focus();
  }
}
