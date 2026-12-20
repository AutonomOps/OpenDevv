/**
 * opendevv/app/views/mcpDrawer.ts
 *
 * The MCP page's drawer, written onto ctx.out as `md`. On a catalog entry it is the connect form: the entry's
 * placeholders, its secrets entered by name, the read-only switch where the server has one and the workspace switches.
 * On an added server it shows the connection, the tool list with read-only badges and per-tool trust ("Ask every
 * time" by default, "Trust in this workspace" as an opt-in), the workspace switches, Reconnect and Remove.
 *
 * Secret values stay in the in-memory draft until Connect hands them to the store: HTTP tokens follow the existing
 * credential path (host vault, or this tab's session storage in a browser) and local-server secrets go to the host
 * vault. Nothing here writes to localStorage.
 */
import { catalogById, type McpCatalogEntry } from '../../../../harness/src/mcp/catalog';
import { isEnabledIn } from '../../../../harness/src/mcp/records';
import { SESSION_ONLY, sessionOnlySignIn, usesOAuth } from '../../store/mcpAuth';
import {
  AUTH_LABEL,
  CATEGORY_COLOR,
  HOST_NEEDED,
  TRANSPORT_LABEL,
  TRUST_LABEL,
  categoryLabel,
  connectPlan,
  draftParams,
  draftSecrets,
  needsNativeHost,
  newDraft,
  serverState,
  toolList,
  trustNote,
  useLine,
  type McpDraft,
} from './mcpCatalogModel';
import { SERVER_VIEW, closeDrawer, focusDrawer, trapTab } from './mcpFocus';
import type { ViewCtx } from './ctx';

/** A switch's template values (the same shape as the Settings switches). */
const sw = (on: boolean, label: string, onClick: () => void) => ({
  on,
  label,
  bg: on ? 'var(--e-accent)' : 'var(--e-line-2)',
  knob: on ? '18px' : '2px',
  onClick,
});

/** One option of a two-way choice: filled when chosen. */
const choice = (on: boolean, onClick: () => void) => ({
  on,
  bg: on ? 'var(--e-card)' : 'transparent',
  fg: on ? 'var(--e-text)' : 'var(--e-text-3)',
  shadow: on ? 'var(--e-node-shadow)' : 'none',
  onClick,
});

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Why the entry cannot connect from here, or '' when it can. */
function hostText(entry: McpCatalogEntry, native: boolean): string {
  if (!needsNativeHost(entry, native)) return '';
  if (entry.transport === 'stdio') {
    return `${entry.name} runs as a process on this computer. Open OpenDevv in the desktop app, or pair the local companion, to connect it.`;
  }
  return entry.secrets.some((s) => s.header && !s.oauth)
    ? 'Signing in needs the desktop app or the paired companion. You can connect from this tab with an access token instead.'
    : 'Signing in needs the desktop app or the paired companion.';
}

export function mcpDrawerSection(ctx: ViewCtx, { native, wsId, tileFor, tileFace }: { native: boolean; wsId: string | null; tileFor: (...keys: (string | undefined)[]) => string; tileFace: (...keys: (string | undefined)[]) => unknown }) {
  const { st, e, out } = ctx;
  const open = e.mcpOpen;
  const record = open?.kind === 'server' ? (st.mcp || []).find((r: any) => r.id === open.id) : null;
  const entry = open?.kind === 'entry' ? catalogById(open.id) : record?.catalogId ? catalogById(record.catalogId) : undefined;
  if (!open || (open.kind === 'server' ? !record : !entry)) {
    out.md = { has: false };
    return;
  }
  // Focus goes back to the opener, or to this server's catalog card once its pill is gone.
  const close = () => closeDrawer(st, entry?.id);
  const wsName = st.ws?.name || 'this workspace';
  const name = record ? record.name : entry!.name;
  const md: Record<string, any> = {
    has: true,
    label: open.kind === 'entry' ? `Connect ${name}` : `${name} server`,
    onClose: close,
    onKey: (ev?: any) => {
      // app/shell.ts closes the drawer on Escape from anywhere first; this covers a page without that listener.
      // A store modal (an approval) above the drawer keeps Escape.
      if (ev?.key === 'Escape') {
        if (st.ui?.modal) return;
        ev.stopPropagation?.();
        close();
      } else trapTab(ev);
    },
    name,
    tile: tileFor(entry?.id, name),
    face: tileFace(entry?.id, name),
    color: entry ? CATEGORY_COLOR[entry.category] : 'var(--e-violet-ink)',
    cat: entry ? categoryLabel(entry.category) : 'Custom server',
    publisher: entry ? entry.publisher : record.transport === 'stdio' ? 'Local command' : hostOf(record.url || ''),
    badges: (entry
      ? [TRANSPORT_LABEL[entry.transport], AUTH_LABEL[entry.auth], TRUST_LABEL[entry.trust]]
      : [TRANSPORT_LABEL[record.transport === 'stdio' ? 'stdio' : 'http']]
    ).map((text) => ({ key: text, text })),
    trustNote: entry ? trustNote(entry) : '',
    use: entry ? useLine(entry) : '',
    hasUse: !!entry,
    note: entry?.note || '',
    hasNote: !!entry?.note,
    docs: entry?.homepage || '',
    hasDocs: !!entry?.homepage,
    hostText: entry ? hostText(entry, native) : !native && record.transport === 'stdio' ? `This local server ${HOST_NEEDED.toLowerCase()}.` : '',
    isEntry: open.kind === 'entry',
    isServer: open.kind === 'server',
    hasWs: !!wsId,
    noWs: !wsId,
  };
  md.needsHost = !!md.hostText;
  out.md = md;

  if (open.kind === 'entry') {
    const item = entry!;
    const draft: McpDraft = e.mcpDraft && e.mcpDraft.id === item.id ? e.mcpDraft : (e.mcpDraft = newDraft(item));
    const vault = item.transport === 'stdio' ? !!native : !!st.native?.opendevv?.secret;
    // OAuth servers sign in through the host's browser flow; the browser-only host keeps the requirement badge.
    const signIn = item.transport === 'http' && item.auth === 'oauth' && native && typeof st.signInMcp === 'function';
    md.params = draftParams(item).map((p) => ({
      key: p.name,
      label: p.label,
      value: draft.params[p.name] || '',
      placeholder: p.placeholder,
      onInput: (ev?: any) => {
        draft.params[p.name] = ev.target.value;
        st.onChange();
      },
    }));
    md.hasParams = md.params.length > 0;
    md.secrets = draftSecrets(item, signIn).map((s) => ({
      key: s.name,
      name: s.name,
      label: s.label + (s.optional ? ' (optional)' : ''),
      inputLabel: `${s.label} (${s.name})`,
      where: s.where,
      value: draft.secrets[s.name] || '',
      onInput: (ev?: any) => {
        draft.secrets[s.name] = ev.target.value;
        st.onChange();
      },
    }));
    md.hasSecrets = md.secrets.length > 0;
    md.secretStore = !vault
      ? 'Kept in this browser tab until you close it. It is never written to local storage.'
      : signIn && item.secrets.some((s) => s.oauth)
        ? 'Saved in the host vault under this server and used only to sign in.'
        : 'Saved in the host vault under this server. The page never reads it back.';
    md.readOnly = { has: !!item.readOnly, ...sw(draft.readOnly, 'Read-only', () => { draft.readOnly = !draft.readOnly; st.changed(); }) };
    md.here = sw(draft.here, `On in ${wsName}`, () => { draft.here = !draft.here; st.changed(); });
    md.everywhere = sw(draft.everywhere, 'On in other workspaces', () => { draft.everywhere = !draft.everywhere; st.changed(); });
    const token = item.secrets.some((s) => s.header && !s.oauth);
    const bridge = st.native ?? (typeof window !== 'undefined' ? (window as any).opendevvNative : null);
    const session = sessionOnlySignIn(bridge) ? ` ${SESSION_ONLY}` : '';
    md.oauthNote = signIn
      ? `Sign in opens ${item.publisher} in your browser after you approve it.${token ? ' An access token works instead.' : ''}${session}`
      : '';
    md.hasOauthNote = !!md.oauthNote;
    const blocked = (item.transport === 'stdio' && !native) || (item.auth === 'oauth' && !token);
    md.canConnect = !blocked && !draft.busy;
    md.cannotConnect = !md.canConnect;
    md.connectLabel = draft.busy ? 'Connecting\u2026' : signIn ? 'Connect with token' : 'Connect';
    md.showConnect = !signIn || token;
    // Beside Sign in, the token path is the secondary action.
    md.connectBg = signIn ? 'var(--e-card)' : 'var(--e-accent)';
    md.connectFg = signIn ? 'var(--e-text)' : 'var(--e-on-accent)';
    md.connectBorder = signIn ? '1px solid var(--e-line)' : '0';
    md.canSignIn = signIn;
    md.signInLabel = draft.busy ? 'Waiting for the browser\u2026' : `Sign in with ${item.publisher}`;
    md.signInDisabled = !!draft.busy;
    md.onSignIn = async () => {
      if (!signIn || draft.busy) return;
      const plan = connectPlan(item, draft, { native, workspaceId: wsId, signIn: true });
      if (!plan.ok) {
        draft.error = plan.error;
        st.changed();
        return;
      }
      draft.error = '';
      draft.busy = true;
      st.changed();
      const id = await st.signInMcp(plan.input, plan.client);
      draft.busy = false;
      // The browser can take a while; update the drawer only if it still shows this entry.
      const here = e.mcpOpen?.kind === 'entry' && e.mcpOpen.id === item.id;
      if (!id) {
        draft.error = 'The sign-in did not finish. Check the message at the bottom of the window.';
        st.changed();
        if (here) focusDrawer();
        return;
      }
      if (here) {
        e.mcpDraft = null;
        e.mcpOpen = { kind: 'server', id };
      }
      st.changed();
      // The Sign in button is gone: keep focus in the dialog.
      if (here) focusDrawer(SERVER_VIEW);
    };
    md.error = draft.error || '';
    md.hasError = !!draft.error;
    md.onConnect = async () => {
      if (blocked || draft.busy) return;
      const plan = connectPlan(item, draft, { native, workspaceId: wsId });
      if (!plan.ok) {
        draft.error = plan.error;
        st.changed();
        return;
      }
      draft.error = '';
      draft.busy = true;
      st.changed();
      // The store connects only where the server is on, so one switched off here is added without connecting.
      const id = await st.addMcpServer(plan.input);
      draft.busy = false;
      if (!id) {
        draft.error = 'This server was not added. Check the message at the bottom of the window.';
        st.changed();
        focusDrawer();
        return;
      }
      e.mcpDraft = null;
      e.mcpOpen = { kind: 'server', id };
      st.changed();
      // Connect is gone once the drawer shows the server: keep focus in the dialog.
      focusDrawer(SERVER_VIEW);
    };
    return;
  }

  /* an added server */
  const live = st.mcpLive?.[record.id];
  const state = serverState(record, live, wsId);
  md.status = state.label;
  md.statusColor = state.color;
  md.endpoint = record.transport === 'stdio' ? [record.stdio?.command, ...(record.stdio?.args || [])].filter(Boolean).join(' ') : record.url || '';
  md.error = state.state === 'failed' ? String(live?.error || record.lastError || '') : '';
  md.hasError = !!md.error;
  const rows = toolList(record, live?.tools || [], wsId);
  md.tools = rows.map((t) => ({
    key: t.name,
    name: t.name,
    title: t.title,
    hasTitle: !!t.title && t.title !== t.name,
    desc: t.desc,
    hasDesc: !!t.desc,
    readOnly: t.readOnly,
    asks: !t.readOnly,
    canTrust: !t.readOnly && !!wsId,
    group: `Approval for ${t.name}`,
    ask: choice(t.trust === 'ask', () => st.setMcpToolTrust(record.id, wsId, t.name, 'ask')),
    trust: choice(t.trust === 'trust', () => st.setMcpToolTrust(record.id, wsId, t.name, 'trust')),
  }));
  md.hasTools = rows.length > 0;
  const trusted = rows.filter((t) => !t.readOnly && t.trust === 'trust').length;
  const readOnly = rows.filter((t) => t.readOnly).length;
  md.toolSummary = rows.length
    ? `${rows.length} ${rows.length === 1 ? 'tool' : 'tools'} · ${readOnly} read-only · ${trusted} trusted in ${wsName}`
    : state.state === 'connected'
      ? 'This server lists no tools.'
      : 'Connect the server to see its tools.';
  const hereOn = isEnabledIn(record, wsId);
  md.here = sw(hereOn, `On in ${wsName}`, () => st.setMcpEnabledIn(record.id, wsId, !hereOn));
  md.everywhere = sw(record.enabled !== false, 'On in other workspaces', () => {
    // Pin this workspace first, so the default only changes the other workspaces and the connection here stays up.
    if (wsId && typeof record.enabledIn?.[wsId] !== 'boolean') st.setMcpEnabledIn(record.id, wsId, hereOn);
    st.setMcpDefault(record.id, record.enabled === false);
  });
  md.onReconnect = () => st.connectMcp(record.id);
  // OAuth servers: sign in again after a refused or missing token, or for the wider scope a tool asked for.
  const signing = e.mcpSigningIn === record.id;
  md.canSignInAgain = native && usesOAuth(record) && typeof st.signInMcp === 'function'
    && (!!live?.oauth || state.state === 'failed' || state.state === 'idle');
  md.signInAgainLabel = signing ? 'Waiting for the browser\u2026' : live?.oauth?.status === 403 ? 'Sign in for more access' : 'Sign in again';
  md.signInAgainDisabled = signing;
  md.authNote = live?.oauth?.status === 403 && state.state === 'connected'
    ? 'A tool asked for more access than this sign-in grants. Sign in again to allow it.'
    : '';
  md.hasAuthNote = !!md.authNote;
  md.onSignInAgain = async () => {
    if (e.mcpSigningIn) return;
    e.mcpSigningIn = record.id;
    st.changed();
    try {
      await st.signInMcp(record.id);
    } finally {
      e.mcpSigningIn = null;
      st.changed();
      // The button was disabled while the browser was open, which drops focus to the page.
      if (e.mcpOpen?.kind === 'server' && e.mcpOpen.id === record.id) focusDrawer();
    }
  };
  md.onRemove = () => {
    st.removeMcp(record.id);
    close();
  };
}
