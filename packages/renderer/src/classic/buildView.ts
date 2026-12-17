/**
 * OpenDevv-v0/view/buildView.ts
 *
 * buildView(store): every value the OpenDevv-v0 template binds to. Design Component templates accept only dotted
 * lookups, so each conditional, colour and label is computed here.
 */
import { MODELS } from '../../../harness/src/models';
import { COMMANDS, EXAMPLES } from '../store/constants';
import { STATUS, STRATEGY_INFO, agentMeta } from './agents';
import { blockView } from './blocks';
import { rowsFor } from './diffs';
import { ago, clock, tok, usageCost } from './format';
import { I } from './icons';
import { contextView, graphView, lanesView } from './panels';
import { langOf } from '../../../workspaces/src/paths';

import { settingsValues } from './parts/settings';
import { workspaceValues } from './parts/workspace';
import type { BuildCtx } from './parts/ctx';

// Two open workspaces may share a name, paths and even a saved revision.
const changeCache = new WeakMap<object, { revision: string; changes: any[] }>();

/** Every value the OpenDevv-v0 template reads (loose by design: the template only does dotted lookups). */
export function buildView(st?: any): Record<string, any> {
  if (!st.ready || !st.ws) return { ready: false, loading: true };
  const s = st.session;
  const r = s.run;
  const ws = st.ws;
  const d = ws.describe();
  const narrow = st.width < 1180;
  const dark = st.resolvedTheme() === 'dark';
  let cached = changeCache.get(ws);
  if (!cached || !ws.revision || cached.revision !== ws.revision) {
    cached = { revision: ws.revision, changes: ws.changes() };
    changeCache.set(ws, cached);
  }
  const changes = cached.changes;
  const menu = st.menu();
  const running = st.running && st.engine && s.status === 'running';
  const elapsed = r ? clock((r.t1 || Date.now()) - r.t0) : '';
  const ctx = contextView(r);
  const lv = lanesView(r);
  const wsIcon = ({ cloud: I.cloud, local: I.folder, github: I.branch } as any)[ws.kind];
  const wsSub =
    ws.kind === 'github'
      ? `${ws.meta.branch} · ${d.fileCount} files${ws.meta.canPush ? '' : ' · read-only token'}`
      : ws.kind === 'local'
        ? `${d.fileCount} files · ${ws.live ? 'writes to disk' : 'read-only import'}`
        : `${d.fileCount} files · in this browser`;
  const model =
    st.settings.model === 'custom'
      ? st.settings.customModel || 'custom'
      : (MODELS.find((m) => m.id === st.settings.model) || { label: st.settings.model }).label;
  const tabs = [
    ['preview', 'Preview', I.eye],
    ['code', 'Code', I.code],
    ['changes', 'Changes', I.diff],
    ['harness', 'Harness', I.graph],
    ['trace', 'Trace', I.pulse],
  ];
  const T = st.ui.tab;
  const input = (fn?: any) => (e?: any) => {
    fn(e.target.value);
    st.changed();
  };

  // file tree (folders collapse; small projects open by default)
  const files = ws.list();
  const openDefault = files.length <= 40;
  const modified = new Set([...ws.cur.keys()]);
  const treeRows = [];
  const seen = new Set();
  for (const f of files) {
    const parts = f.path.split('/');
    let hidden = false;
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = parts.slice(0, i + 1).join('/');
      if (!seen.has(dir) && !hidden) {
        seen.add(dir);
        const open = st.ui.dirs[dir] ?? openDefault;
        treeRows.push({
          key: 'd:' + dir,
          name: parts[i],
          pad: 10 + i * 14 + 'px',
          isDir: true,
          icon: open ? I.folderOpen : I.folder,
          active: false,
          dot: 'transparent',
          onClick: () => {
            st.ui.dirs[dir] = !open;
            st.changed();
          },
          bg: 'transparent',
          fg: 'var(--text-2)',
        });
      }
      if (!(st.ui.dirs[dir] ?? openDefault)) hidden = true;
    }
    if (hidden) continue;
    const active = st.ui.openFile === f.path;
    treeRows.push({
      key: f.path,
      name: parts[parts.length - 1],
      pad: 10 + (parts.length - 1) * 14 + 'px',
      isDir: false,
      icon: I.file,
      active,
      dot: modified.has(f.path) ? 'var(--warn)' : 'transparent',
      onClick: () => st.openFile(f.path),
      bg: active ? 'var(--surface-control-hover)' : 'transparent',
      fg: active ? 'var(--text-1)' : 'var(--text-2)',
    });
  }
  const fileText = st.fileCache.path === st.ui.openFile ? st.fileCache.text : '';
  const codeLines =
    st.ui.openFile && T === 'code'
      ? fileText
          .split('\n')
          .slice(0, 1500)
          .map((line: any, i: any) => ({ key: i, n: i + 1, s: line || ' ' }))
      : [];

  const openChange = changes.find((c: any) => c.path === st.ui.openChange) || changes[0];
  const blocks = s.blocks.map((b: any) => blockView(st, s, b));
  const hold = st.ship;

  // Values for the workspace panels and the settings / modals live in parts/*.ts (same context, same order).
  const bc: BuildCtx = { st, s, r, ws, d, narrow, dark, changes, menu, running, elapsed, ctx, lv, wsIcon, tabs, T, input, files, openDefault, modified, treeRows, fileText, openChange, blocks, hold, codeLines };
  return {
    ready: true,
    loading: false,
    gridCols: narrow || st.ui.page !== 'code' ? '64px minmax(0,1fr)' : '64px 272px minmax(0,1fr) minmax(420px, 46%)',
    mainCol: narrow || st.ui.page !== 'code' ? '2' : '3',
    sbLeft: narrow ? '64px' : 'auto',
    sbW: narrow ? '300px' : 'auto',
    wkRight: narrow ? '0px' : 'auto',
    scrim: narrow && ((st.ui.sidebarOpen && st.ui.page === 'code') || (st.ui.workOpen && st.ui.page === 'code')),
    closeOverlays: () => {
      st.ui.sidebarOpen = false;
      st.ui.workOpen = false;
      st.changed();
    },
    narrow,
    wide: !narrow,
    isDark: dark,
    themeIcon: dark ? I.sun : I.moon,
    themeTitle: dark ? 'Switch to light' : 'Switch to dark',
    onTheme: (e?: any) => st.toggleTheme(e),
    pgCode: st.ui.page === 'code',
    pgMcp: st.ui.page === 'mcp',
    pgSettings: st.ui.page === 'settings',
    navCodeBg: st.ui.page === 'code' ? 'var(--surface-inverse)' : 'transparent',
    navCodeFg: st.ui.page === 'code' ? 'var(--on-inverse)' : 'var(--text-2)',
    navMcpBg: st.ui.page === 'mcp' ? 'var(--surface-inverse)' : 'transparent',
    navMcpFg: st.ui.page === 'mcp' ? 'var(--on-inverse)' : 'var(--text-2)',
    navSetBg: st.ui.page === 'settings' ? 'var(--surface-inverse)' : 'transparent',
    navSetFg: st.ui.page === 'settings' ? 'var(--on-inverse)' : 'var(--text-2)',
    goCode: () => {
      if (narrow && st.ui.page === 'code') {
        st.ui.sidebarOpen = !st.ui.sidebarOpen;
        st.changed();
      } else st.go('code');
    },
    goMcp: () => st.go('mcp'),
    goSettings: () => st.go('settings'),
    openHelp: () => {
      st.ui.modal = 'help';
      st.changed();
    },
    showSidebar: (!narrow && st.ui.page === 'code') || (narrow && st.ui.sidebarOpen),
    sidebarFloat: narrow,
    closeSidebar: () => {
      st.ui.sidebarOpen = false;
      st.changed();
    },
    showWorkInline: !narrow && st.ui.page === 'code',
    workFloat: narrow,
    workShift: narrow ? (st.ui.workOpen && st.ui.page === 'code' ? 'translateX(0)' : 'translateX(105%)') : 'none',
    toggleWork: () => {
      st.ui.workOpen = !st.ui.workOpen;
      st.changed();
    },
    workToggleLabel: st.ui.workOpen ? 'Hide workbench' : 'Workbench',
    workPos: narrow ? 'fixed' : 'relative',
    workW: narrow ? 'min(640px, calc(100vw - 64px))' : 'auto',
    workDisplay: !narrow && st.ui.page !== 'code' ? 'none' : 'flex',

    ws: {
      name: ws.name,
      icon: wsIcon,
      kind: d.kindLabel,
      sub: wsSub,
      isGithub: ws.kind === 'github',
      changes: changes.length,
      hasChanges: changes.length > 0,
      changeLabel: changes.length + (changes.length === 1 ? ' change' : ' changes'),
    },
    openWsModal: () => {
      st.ui.modal = 'workspace';
      st.gh.error = '';
      st.changed();
    },
    newSession: () => st.newSession(),
    sessions: st.sessions.map((x: any) => {
      const [lab, col] = (STATUS as any)[x.status] || STATUS.idle;
      const active = x.id === s.id;
      return {
        key: x.id,
        title: x.title,
        sub: `${ago(x.updatedAt)} · ${lab}`,
        active,
        bg: active ? 'var(--surface-control-hover)' : 'transparent',
        dot: col,
        pulse: x.status === 'running' ? 1 : 0,
        onClick: () => st.selectSession(x.id),
        onDelete: (e?: any) => {
          e.stopPropagation();
          st.deleteSession(x.id);
        },
      };
    }),
    modelLabel: model,
    providerLabel: st.settings.provider === 'anthropic' ? 'Your API key' : 'OpenDevv Trial',
    openSettings: () => st.go('settings'),

    // chat header + run strip
    title: s.title,
    statusLabel: running ? `Running · ${elapsed}` : ((STATUS as any)[s.status] || STATUS.idle)[0],
    statusColor: ((STATUS as any)[s.status] || STATUS.idle)[1],
    running,
    stratLabel: r ? ((STRATEGY_INFO as any)[r.strategy] || STRATEGY_INFO.solo).label : '',
    hasRun: !!r,
    runNodes: graphView(r),
    elapsed,
    tokens: r ? tok(r.usage.in + r.usage.out) : '0',
    cost: usageCost(r?.usage),
    costPrefix: '',
    usageTitle: r
      ? `${tok(r.usage.in)} in · ${tok(r.usage.out)} out · ${r.usage.calls || 0} calls · ${r.usage.tools || 0} tools${r.usage.estimated ? ' (estimated)' : ''}`
      : '',
    ctx,
    onUndo: () => st.undo(),
    onFork: () => st.fork(),
    onExport: () => st.exportZip(),
    onCompact: () => st.compactSession(),
    isEmpty: s.blocks.length === 0,
    hasBlocks: s.blocks.length > 0,
    blocks,
    streamRef: st.streamRef,
    examples: EXAMPLES.map((e, i) => ({
      key: i,
      title: e.title,
      desc: e.desc,
      strat: (STRATEGY_INFO as any)[e.strategy].label,
      stratIcon: (STRATEGY_INFO as any)[e.strategy].icon,
      onClick: () => st.useExample(e),
    })),
    wsKindLine: `${d.kindLabel} · ${ws.name}`,
    onOpenLocal: () => st.openLocal(),
    onOpenGithub: () => {
      st.ui.modal = 'workspace';
      st.changed();
    },
    thinking: running && r && r.thinking ? agentMeta(r.thinking).label + ' is thinking' : running ? 'Working' : '',
    isThinking: running,
    thinkingColor: running && r && r.thinking ? agentMeta(r.thinking).color : 'var(--accent)',

    // composer
    composer: st.composer,
    inputRef: st.inputRef,
    onInput: input((v: any) => st.setComposer(v)),
    onKeyDown: (e?: any) => st.onKeyDown(e),
    placeholder: running
      ? 'Queue a follow-up… Esc stops the run'
      : st.mode === 'plan'
        ? 'What should we plan? Nothing is written until you approve.'
        : st.mode === 'auto'
          ? 'Describe a task — edits apply automatically'
          : 'Describe a task — each change waits for your approval',
    onSend: () => (running && !st.composer.trim() ? st.stop() : st.submitComposer()),
    sendIcon: running && !st.composer.trim() ? I.stop : I.send,
    sendTitle: running && !st.composer.trim() ? 'Stop (Esc)' : 'Send (Enter)',
    sendBg:
      running && !st.composer.trim()
        ? 'var(--crit)'
        : st.composer.trim()
          ? 'var(--accent-grad)'
          : 'var(--surface-control)',
    sendFg: running || st.composer.trim() ? 'var(--text-on-accent)' : 'var(--text-3)',
    modes: [
      ['plan', 'Plan', I.map, 'Read-only: explore, then propose steps'],
      ['ask', 'Ask', I.shield, 'Approve every change'],
      ['auto', 'Auto', I.bolt, 'Edits apply automatically; commands still ask'],
    ].map(([id, label, icon, tip]: any) => ({
      key: id,
      label,
      icon,
      tip,
      active: st.mode === id,
      bg: st.mode === id ? 'var(--surface-inverse)' : 'transparent',
      fg: st.mode === id ? 'var(--on-inverse)' : 'var(--text-2)',
      onClick: () => st.setMode(id),
    })),
    strategies: ['solo', 'harness', 'swarm'].map((id) => ({
      key: id,
      label: (STRATEGY_INFO as any)[id].label,
      icon: (STRATEGY_INFO as any)[id].icon,
      tip: (STRATEGY_INFO as any)[id].desc,
      active: st.strategy === id,
      bg: st.strategy === id ? 'var(--accent-soft)' : 'transparent',
      fg: st.strategy === id ? 'var(--accent-ink)' : 'var(--text-2)',
      border: st.strategy === id ? 'var(--accent)' : 'transparent',
      onClick: () => st.setStrategy(id),
    })),
    menuOpen: !!menu,
    menuTitle: menu ? (menu.kind === 'slash' ? 'Commands' : 'Files') : '',
    menuItems: menu
      ? menu.items.map((it: any, i: any) => ({
          key: it.cmd || it.path,
          label: it.cmd ? '/' + it.cmd : '@' + it.path,
          desc: it.desc || '',
          bg: i === st.ui.menuIdx ? 'var(--surface-control-hover)' : 'transparent',
          onClick: () => st.pickMenu(i),
        }))
      : [],
    queue: st.queue.map((q: any) => ({ key: q.id, text: q.text, onRemove: () => st.removeQueued(q.id) })),
    hasQueue: st.queue.length > 0,

    // workbench
    tabs: tabs.map(([id, label, icon]: any) => ({
      key: id,
      label,
      icon,
      active: T === id,
      bg: T === id ? 'var(--surface-inverse)' : 'transparent',
      fg: T === id ? 'var(--on-inverse)' : 'var(--text-2)',
      badge:
        id === 'changes' && changes.length
          ? String(changes.length)
          : id === 'preview' && st.preview.logs.some((l: any) => l.level === 'error')
            ? '!'
            : '',
      hasBadge:
        (id === 'changes' && changes.length > 0) ||
        (id === 'preview' && st.preview.logs.some((l: any) => l.level === 'error')),
      onClick: () => st.setTab(id),
    })),
    tPreview: T === 'preview',
    tCode: T === 'code',
    tChanges: T === 'changes',
    tHarness: T === 'harness',
    tTrace: T === 'trace',
    previewOpacity: T === 'preview' ? 1 : 0,
    previewEvents: T === 'preview' ? 'auto' : 'none',
    frameRef: st.bindPreviewFrame,
    frameW: ({ desktop: '100%', tablet: '820px', mobile: '390px' } as any)[st.ui.device],
    frameRadius: st.ui.device === 'desktop' ? '0px' : '18px',
    ...workspaceValues(bc),
    ...settingsValues(bc),
  };
}
