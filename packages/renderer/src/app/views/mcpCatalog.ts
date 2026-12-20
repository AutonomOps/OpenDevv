/**
 * opendevv/app/views/mcpCatalog.ts
 *
 * The MCP page: the catalog search, category chips, the "Connected" row, the catalog cards with their glossy tiles
 * and badges, and the "Advanced: Add custom server" form (the classic form's values, unchanged). The connect drawer
 * lives in mcpDrawer.ts and the store-free view model in mcpCatalogModel.ts. Reads the shared view context and writes
 * template values onto ctx.out, like the Skills page. The drawer's focus handling is in mcpFocus.ts.
 *
 * Tiles are held at their rest pose (play false), so the scheduler blits one cached bitmap per tile and the page adds
 * no live WebGL views.
 */
import { CATALOG_NOTICE, MCP_CATALOG, type McpCatalogEntry } from '../../../../harness/src/mcp/catalog';
import { I } from '../../classic/icons';
import {
  AUTH_LABEL,
  CATEGORY_COLOR,
  HOST_NEEDED,
  TRANSPORT_LABEL,
  TRUST_LABEL,
  categoryChips,
  categoryLabel,
  filterCatalog,
  needsNativeHost,
  serverState,
  trustNote,
  useLine,
} from './mcpCatalogModel';
import { mcpDrawerSection } from './mcpDrawer';
import { openDrawer } from './mcpFocus';
import type { ViewCtx } from './ctx';

/** The desktop bridge or the paired companion, including one paired after this page loaded (as store/mcp.ts reads it). */
export const nativeHost = (st: any): any => st.native ?? (typeof window !== 'undefined' ? (window as any).opendevvNative : null) ?? null;

/** The glossy tile for a server: its catalog id, then its display name, then the generic plug. */
export function tileFor(...keys: (string | undefined)[]): string {
  const find = typeof window !== 'undefined' ? (window as any).OPENDEVV_3D?.mcpTile : null;
  for (const key of keys) {
    const id = key && typeof find === 'function' ? find(key) : null;
    if (id) return id;
  }
  return 'u-mcp-plug';
}

/**
 * The face of a server's glossy tile (tileFor), drawn flat in the tile's place where WebGL cannot draw it (software
 * WebGL, no WebGL): the vendor mark on the white plate or the monogram in white on the category colour, as the tile's
 * face shows them (assets/3d/opendevv-gl-mcp.js), and the MCP plug for a server the catalog has no tile for.
 */
export function tileFace(...keys: (string | undefined)[]) {
  const w: any = typeof window !== 'undefined' ? window : {};
  const tile = tileFor(...keys);
  const row = (w.OPENDEVV_3D?.mcp || []).find((r: any) => r.id === tile);
  const mark: string = (row && row.mark && w.OPENDEVV_LOGOS?.[row.mark]?.src) || '';
  const letters: string = row && !mark ? row.monogram || '?' : ''; // the glossy face's '?' for a mark it cannot show
  return {
    plate: !!row,
    plug: !row,
    icon: I.plug,
    hasMark: !!mark,
    mark,
    hasLetters: !!letters,
    letters,
    // Font size as a share of the plate's width (cqw: the plate is a size container), so three letters still fit.
    size: letters.length > 2 ? '33cqw' : letters.length > 1 ? '40cqw' : '50cqw',
    bg: mark ? '#fff' : (row && w.OPENDEVV_3D?.mcpCategories?.[row.cat]?.color) || 'var(--e-violet-ink)',
    rim: mark ? 'inset 0 0 0 1px var(--e-line)' : 'none',
  };
}

export function mcpCatalogSection(ctx: ViewCtx): void {
  const { st, e, out } = ctx;
  const native = !!nativeHost(st);
  const wsId: string | null = st.ws?.id || null;
  const records: any[] = st.mcp || [];
  const added = new Map<string, any>();
  for (const r of records) if (r.catalogId && !added.has(r.catalogId)) added.set(r.catalogId, r);

  /* search and chips */
  const q = String(e.mcpQ || '');
  const cat = String(e.mcpCat || 'all');
  out.mcpQ = q;
  out.onMcpQ = (ev?: any) => {
    e.mcpQ = ev.target.value;
    // Controlled fields must render the new value before the next key.
    st.onChange();
  };
  out.mcpQueryOn = !!q.trim();
  out.onMcpClear = () => {
    e.mcpQ = '';
    st.changed();
  };
  out.mcpChips = categoryChips(q).map((c) => {
    const on = cat === c.id;
    const col = c.color || 'var(--e-text)';
    // "All" has no category colour. Chosen, it takes the theme's inverse pair, which reads in light and dark.
    const ink = c.color ? '#fff' : 'var(--on-inverse)';
    return {
      key: c.id,
      label: c.label,
      count: String(c.count),
      on,
      dot: col,
      bg: on ? c.color || 'var(--surface-inverse)' : 'var(--e-card)',
      fg: on ? ink : 'var(--e-text-2)',
      cfg: on ? (c.color ? 'rgba(255,255,255,.8)' : ink) : 'var(--e-text-4)',
      border: on ? 'transparent' : 'var(--e-line)',
      onClick: () => {
        e.mcpCat = c.id;
        st.changed();
      },
    };
  });
  const list = filterCatalog(q, cat);
  out.mcpShown = `${list.length} of ${MCP_CATALOG.length}`;
  out.mcpNoMatch = list.length === 0;
  out.mcpHeroArt = (typeof window !== 'undefined' ? window.innerWidth : 1440) >= 760;

  /* catalog cards */
  out.mcpCards = list.map((entry: McpCatalogEntry) => {
    const record = added.get(entry.id);
    const state = record ? serverState(record, st.mcpLive?.[record.id], wsId) : null;
    return {
      key: entry.id,
      id: entry.id,
      name: entry.name,
      publisher: entry.publisher,
      use: useLine(entry),
      tile: tileFor(entry.id, entry.name),
      face: tileFace(entry.id, entry.name),
      color: CATEGORY_COLOR[entry.category],
      cat: categoryLabel(entry.category),
      transport: TRANSPORT_LABEL[entry.transport],
      auth: AUTH_LABEL[entry.auth],
      trust: TRUST_LABEL[entry.trust],
      trustNote: trustNote(entry),
      hasReadOnly: !!entry.readOnly,
      needsHost: needsNativeHost(entry, native),
      hostNeeded: HOST_NEEDED,
      added: !!record,
      status: state ? state.label : '',
      statusColor: state ? state.color : 'transparent',
      aria: `${entry.name}: ${record ? 'open server settings' : 'connect'}`,
      onOpen: () => openDrawer(st, record ? { kind: 'server', id: record.id } : { kind: 'entry', id: entry.id }),
    };
  });

  /* the Connected row: every added server, in the order it was added */
  out.mcpConnected = records.map((r: any) => {
    const state = serverState(r, st.mcpLive?.[r.id], wsId);
    return {
      key: r.id,
      name: r.name,
      tile: tileFor(r.catalogId, r.name),
      face: tileFace(r.catalogId, r.name),
      status: state.label,
      color: state.color,
      tools: state.state === 'connected' ? `${state.tools} ${state.tools === 1 ? 'tool' : 'tools'}` : '',
      hasTools: state.state === 'connected',
      aria: `${r.name}: ${state.label}`,
      onOpen: () => openDrawer(st, { kind: 'server', id: r.id }),
    };
  });
  const connectedN = out.mcpConnected.filter((c: any) => c.hasTools).length;
  out.hasMcpConnected = records.length > 0;
  out.noMcpConnected = records.length === 0;
  out.mcpConnectedNote = records.length
    ? `${connectedN} of ${records.length} connected${st.ws ? ' in ' + st.ws.name : ''}`
    : '';
  out.mcpHostNote = native
    ? 'Local servers run through the desktop app or the paired companion. Secrets are saved in its vault.'
    : 'This tab connects to remote servers that allow browser requests. Local servers and OAuth sign-in need the desktop app or the paired companion.';

  /* Advanced: Add custom server (open by default; the classic form values stay in buildView) */
  out.mcpCustomOpen = e.mcpCustom !== false;
  out.mcpCustomChevron = out.mcpCustomOpen ? 'rotate(90deg)' : 'none';
  out.onMcpCustom = () => {
    e.mcpCustom = !out.mcpCustomOpen;
    st.changed();
  };
  out.mcpNotice = CATALOG_NOTICE;

  mcpDrawerSection(ctx, { native, wsId, tileFor, tileFace });
}
