/**
 * OpenDevv-v0/view/parts/settings.ts
 *
 * Part of buildView(): GitHub and recent workspaces, the ship form, slash commands, provider and model settings, harness thresholds, appearance, desktop and MCP servers, toasts.
 * Split out of buildView.ts so each file stays readable; receives the values buildView computed first.
 */
import { MODELS } from '../../../../harness/src/models';
import { isReadOnlyMcpTool } from '../../../../harness/src/mcp';
import { isEnabledIn } from '../../../../harness/src/mcp/records';
import { COMMANDS, EXAMPLES } from '../../store/constants';
import { STATUS, STRATEGY_INFO, agentMeta } from '../agents';
import { blockView } from '../blocks';
import { rowsFor } from '../diffs';
import { ago, clock, tok, usd } from '../format';
import { I } from '../icons';
import { contextView, graphView, lanesView } from '../panels';
import { langOf } from '../../../../workspaces/src/paths';
import type { BuildCtx } from './ctx';

export function settingsValues(c: BuildCtx): Record<string, any> {
  const { st, s, r, ws, d, narrow, dark, changes, menu, running, elapsed, ctx, lv, wsIcon, tabs, T, input, files, openDefault, modified, treeRows, fileText, openChange, blocks, hold, codeLines } = c;
  return {
    ghCta: st.gh.busy ? 'Connecting…' : 'Open repository',
    ghRepos: (st.gh.repos || []).slice(0, 30).map((rp: any) => ({
      key: rp.full_name,
      name: rp.full_name,
      sub: (rp.private ? 'private · ' : '') + (rp.language || '') + ' · ' + ago(new Date(rp.pushed_at).getTime()),
      onClick: () => {
        st.gh.repo = rp.full_name;
        st.connectGitHub(rp.full_name);
      },
    })),
    hasGhRepos: (st.gh.repos || []).length > 0,
    ghUser: st.gh.user ? 'Signed in as ' + st.gh.user.login : '',
    recents: st.workspaces
      .filter((w: any) => w.id !== ws.id)
      .slice(0, 8)
      .map((w: any) => {
        const confirm = (st.ui as any).confirmRemove === w.id;
        return {
          key: w.id,
          name: w.name,
          kind:
            w.kind === 'github' && w.meta && w.meta.branch
              ? `GitHub · ${w.meta.branch}`
              : ({ cloud: 'Cloud sandbox', local: String(w.id).startsWith('import:') ? 'Imported (read-only)' : 'Local folder', github: 'GitHub' } as any)[w.kind] || w.kind,
          icon: ({ cloud: I.cloud, local: I.folder, github: I.branch } as any)[w.kind] || I.folder,
          onClick: () => st.openRecent(w),
          onRemove: (e?: any) => {
            if (e && e.stopPropagation) e.stopPropagation();
            st.removeWorkspace(w.id);
          },
          removeLabel: confirm ? 'Remove?' : '',
          removeTitle: confirm ? 'Click again to remove from OpenDevv (files are not touched)' : `Remove ${w.name} from OpenDevv`,
          removeBg: confirm ? 'var(--crit-soft, #FDE8E8)' : 'transparent',
          removeFg: confirm ? 'var(--crit-ink)' : 'var(--text-3)',
          removeW: confirm ? 'auto' : '26px',
        };
      }),
    hasRecents: st.workspaces.filter((w: any) => w.id !== ws.id).length > 0,
    /* local folders: blocked picker panel, rescan, save an import back to its folder, remove the open repo */
    localBlocked: !!(st.ui as any).localBlocked,
    localBlockedMsg: ({
      frame: 'This page is running inside another site’s frame (for example a design preview), and browsers do not show folder pickers there. Open OpenDevv in its own tab to read and write the folder, or import it read-only here and save the changes later.',
      insecure: 'Folder access needs a secure page: open OpenDevv from https://, http://localhost or as a local file.',
      unsupported: 'This browser cannot open folders read-write. Use Chrome, Edge or the OpenDevv desktop app, or import the folder read-only.',
    } as any)[(st.ui as any).localBlocked] || '',
    localBlockedTab: (st.ui as any).localBlocked === 'frame',
    onOpenTab: () => st.openInOwnTab(),
    onImportRO: () => st.importReadOnly(),
    onCloseBlocked: () => {
      (st.ui as any).localBlocked = null;
      st.changed();
    },
    wsLiveFolder: ws.kind === 'local' && ws.live,
    onRescan: () => st.rescanLocal(),
    wsImportDirty: ws.kind === 'local' && !ws.live && ws.changes().length > 0,
    onSaveToFolder: () => st.saveToFolder(),
    onWsRemove: () => st.removeWorkspace(ws.id),
    wsRemoveLabel: (st.ui as any).confirmRemove === ws.id ? 'Click again to remove' : 'Remove from OpenDevv',
    wsRemoveFg: (st.ui as any).confirmRemove === ws.id ? 'var(--e-red-ink)' : 'var(--e-text-3)',
    wsScanned: ws.meta && ws.meta.scannedAt ? 'Read ' + ago(ws.meta.scannedAt) : '',
    ship: {
      branch: hold.branch,
      message: hold.message,
      prTitle: hold.prTitle,
      prBody: hold.prBody,
      openPr: hold.openPr,
      busy: hold.busy,
      error: hold.error,
      hasError: !!hold.error,
      done: !!hold.result,
      url: hold.result ? hold.result.compareUrl || hold.result.url : '',
      steps: hold.steps.map((t: any, i: any) => ({ key: i, text: t })),
      cta: hold.busy ? 'Shipping…' : hold.result ? 'Done' : hold.openPr ? 'Commit & open PR' : 'Commit & push',
      base: hold.base || ws.meta.headBranch || ws.meta.branch || '',
      repo: ws.name,
      prColor: hold.openPr ? 'var(--accent)' : 'var(--surface-control)',
      prKnob: hold.openPr ? '18px' : '2px',
    },
    onShipBranch: input((v: any) => (st.ship.branch = v)),
    onShipMsg: input((v: any) => (st.ship.message = v)),
    onShipTitle: input((v: any) => (st.ship.prTitle = v)),
    onShipBody: input((v: any) => (st.ship.prBody = v)),
    onShipPr: () => {
      st.ship.openPr = !st.ship.openPr;
      st.changed();
    },
    doShip: () => st.doShip(),
    commands: COMMANDS.map((c) => ({ key: c.cmd, cmd: '/' + c.cmd, desc: c.desc })),

    // settings
    provBuiltin: st.settings.provider !== 'anthropic',
    provKey: st.settings.provider === 'anthropic',
    provBuiltinBg: st.settings.provider !== 'anthropic' ? 'var(--surface-inverse)' : 'transparent',
    provBuiltinFg: st.settings.provider !== 'anthropic' ? 'var(--on-inverse)' : 'var(--text-2)',
    provKeyBg: st.settings.provider === 'anthropic' ? 'var(--surface-inverse)' : 'transparent',
    provKeyFg: st.settings.provider === 'anthropic' ? 'var(--on-inverse)' : 'var(--text-2)',
    setBuiltin: () => st.selectClassicProvider(true),
    setKeyProv: () => st.selectClassicProvider(false),
    apiKey: st.settings.apiKey,
    onApiKey: input((v: any) => {
      st.settings.apiKey = v.trim();
      st.saveSettings();
    }),
    models: (st.settings.provider === 'builtin' ? [
      { id: st.settings.model, label: st.settings.model, note: 'Selected by the trial operator' },
    ] : [
      ...MODELS.map((m) => ({ id: m.id, label: m.label, note: m.note + ` · $${m.price[0]}/$${m.price[1]} per MTok` })),
      { id: 'custom', label: 'Custom model ID', note: 'Any model your key can use' },
    ]).map((m) => ({
      key: m.id,
      label: m.label,
      note: m.note,
      active: st.settings.model === m.id,
      border: st.settings.model === m.id ? 'var(--accent)' : 'var(--line-2)',
      bg: st.settings.model === m.id ? 'var(--accent-soft)' : 'var(--surface-card)',
      onClick: () => st.set('model', m.id),
    })),
    isCustomModel: st.settings.model === 'custom',
    customModel: st.settings.customModel,
    onCustomModel: input((v: any) => {
      st.settings.customModel = v.trim();
      st.saveSettings();
    }),
    testModel: () => st.testModel(),
    testText: st.modelTest ? st.modelTest.text : '',
    hasTest: !!st.modelTest,
    testColor: st.modelTest
      ? st.modelTest.busy
        ? 'var(--text-3)'
        : st.modelTest.ok
          ? 'var(--ok-ink)'
          : 'var(--crit-ink)'
      : 'var(--text-3)',
    rounds: [1, 2, 3, 4].map((n) => ({
      key: n,
      label: String(n),
      bg: st.settings.maxRounds === n ? 'var(--surface-inverse)' : 'transparent',
      fg: st.settings.maxRounds === n ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: () => st.set('maxRounds', n),
    })),
    thresholds: [5, 6, 7, 8, 9].map((n) => ({
      key: n,
      label: String(n),
      bg: st.settings.threshold === n ? 'var(--surface-inverse)' : 'transparent',
      fg: st.settings.threshold === n ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: () => st.set('threshold', n),
    })),
    budgets: [40, 80, 150, 300].map((n) => ({
      key: n,
      label: String(n),
      bg: st.settings.stepBudget === n ? 'var(--surface-inverse)' : 'transparent',
      fg: st.settings.stepBudget === n ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: () => st.set('stepBudget', n),
    })),
    ghTokenSetting: st.settings.ghToken,
    onGhTokenSetting: input((v: any) => {
      st.settings.ghToken = v.trim();
      st.gh.token = v.trim();
      st.saveSettings();
    }),
    verifyGh: () => {
      st.gh.token = st.settings.ghToken;
      st.loadGhRepos();
    },
    themes: [
      ['light', 'Light'],
      ['dark', 'Dark'],
      ['system', 'System'],
    ].map(([id, label]: any) => ({
      key: id,
      label,
      bg: (st.settings.themePref || 'light') === id ? 'var(--surface-inverse)' : 'transparent',
      fg: (st.settings.themePref || 'light') === id ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: (e?: any) => st.setThemePref(id, e),
    })),
    accents: [
      ['aqua', '#1FBFC0'],
      ['ember', '#F36D01'],
      ['lime', '#7CC83A'],
      ['violet', '#8B6CF0'],
    ].map(([id, c]: any) => ({
      key: id,
      label: id[0].toUpperCase() + id.slice(1),
      swatch: c,
      ring: st.settings.accent === id ? '0 0 0 2px var(--surface-card), 0 0 0 4px ' + c : 'none',
      onClick: () => st.set('accent', id),
    })),
    motions: [
      ['full', 'Full'],
      ['reduced', 'Reduced'],
    ].map(([id, label]: any) => ({
      key: id,
      label,
      bg: st.settings.motion === id ? 'var(--surface-inverse)' : 'transparent',
      fg: st.settings.motion === id ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: () => st.set('motion', id),
    })),
    isElectron: !!st.native,
    notElectron: !st.native,
    downloadDesktop: () => st.downloadDesktop(),

    // MCP
    mcpServers: st.mcp.map((m: any) => {
      // The open workspace's setting, the one runs use. It is the server's switch unless the MCP page set it apart.
      const on = isEnabledIn(m, st.ws?.id);
      const live = st.mcpLive[m.id] || { status: on ? 'connecting' : 'off' };
      const status = on ? live.status : 'off';
      return {
        key: m.id,
        name: m.name,
        url: m.url,
        status: ({ connected: 'Connected', connecting: 'Connecting', failed: 'Failed', off: 'Disabled' } as any)[status],
        statusColor: ({ connected: 'var(--ok)', connecting: 'var(--accent)', failed: 'var(--crit)', off: 'var(--idle)' } as any)[
          status
        ],
        tools: (live.tools || [])
          .slice(0, 24)
          .map((t: any) => ({ key: t.name, name: t.name, ro: isReadOnlyMcpTool(t) })),
        toolCount: (live.tools || []).length + ' tools',
        hasTools: !!(live.tools && live.tools.length),
        error: live.error || '',
        hasError: status === 'failed' && !!live.error,
        enabled: on,
        toggleLabel: on ? 'Disable' : 'Enable',
        onToggle: () => st.toggleMcp(m.id),
        onRemove: () => st.removeMcp(m.id),
        onRetry: () => st.connectMcp(m.id),
      };
    }),
    hasMcp: st.mcp.length > 0,
    noMcp: !st.mcp.length,
    mcpName: st.mcpForm.name,
    mcpUrl: st.mcpForm.url,
    mcpHeader: st.mcpForm.header,
    onMcpName: input((v: any) => (st.mcpForm.name = v)),
    onMcpUrl: input((v: any) => (st.mcpForm.url = v)),
    onMcpHeader: input((v: any) => (st.mcpForm.header = v)),
    addMcp: () => st.addMcp(),
    mcpPresets: [
      { name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', note: 'Docs for public repos' },
      { name: 'Context7', url: 'https://mcp.context7.com/mcp', note: 'Library documentation' },
      {
        name: 'GitHub',
        url: 'https://api.githubcopilot.com/mcp/',
        note: 'Needs a token',
        header: st.settings.ghToken ? 'Bearer ' + st.settings.ghToken : '',
      },
    ].map((p) => ({ key: p.name, name: p.name, note: p.note, onClick: () => st.addMcp(p) })),
    mcpToolTotal:
      Object.values(st.mcpLive).reduce((n: number, l: any) => n + (l.status === 'connected' ? (l.tools || []).length : 0), 0) +
      ' tools available to agents',

    toast: st.toast ? st.toast.text : '',
    hasToast: !!st.toast,
  };
}
