/**
 * OpenDevv-v0/view/parts/workspace.ts
 *
 * Part of buildView(): Preview, console, file tree and viewer, changes and ship actions, strategy lanes and scores, trace, and modal flags.
 * Split out of buildView.ts so each file stays readable; receives the values buildView computed first.
 */
import { branchValues } from '../../store/branches';
import { editorValues } from '../../store/editor';
import { MODELS } from '../../../../harness/src/models';
import { COMMANDS, EXAMPLES } from '../../store/constants';
import { STATUS, STRATEGY_INFO, agentMeta } from '../agents';
import { blockView } from '../blocks';
import { rowsFor } from '../diffs';
import { ago, clock, tok, usd } from '../format';
import { I } from '../icons';
import { contextView, graphView, lanesView } from '../panels';
import { langOf } from '../../../../workspaces/src/paths';
import type { BuildCtx } from './ctx';

export function workspaceValues(c: BuildCtx): Record<string, any> {
  const { st, s, r, ws, d, narrow, dark, changes, menu, running, elapsed, ctx, lv, wsIcon, tabs, T, input, files, openDefault, modified, treeRows, fileText, openChange, blocks, hold, codeLines } = c;
  return {
    devices: [
      ['desktop', I.monitor],
      ['tablet', I.tablet],
      ['mobile', I.phone],
    ].map(([id, icon]: any) => ({
      key: id,
      icon,
      title: id,
      bg: st.ui.device === id ? 'var(--surface-control-hover)' : 'transparent',
      fg: st.ui.device === id ? 'var(--text-1)' : 'var(--text-3)',
      onClick: () => {
        st.ui.device = id;
        st.changed();
      },
    })),
    previewEntry: st.preview.entry || 'no page',
    noPreview: !st.preview.html,
    previewMsg:
      st.preview.error ||
      (ws.kind === 'cloud'
        ? 'Nothing to show yet — ask for something to build.'
        : 'No HTML entry point in this workspace. The Code and Changes tabs show what the agents are doing.'),
    entries: files
      .filter((f: any) => /\.html?$/i.test(f.path))
      .slice(0, 12)
      .map((f: any) => ({
        key: f.path,
        label: f.path,
        active: f.path === st.preview.entry,
        onClick: () => {
          st.preview.entryPref = f.path;
          st.refreshPreview();
        },
      })),
    hasEntries: files.filter((f: any) => /\.html?$/i.test(f.path)).length > 1,
    onRefresh: () => st.refreshPreview(),
    onPopout: () => {
      if (st.preview.html) {
        // Keep untrusted markup inside the isolated preview even at full size.
        const frame = st.frameRef.current;
        if (frame?.requestFullscreen) frame.requestFullscreen().catch(() => st.notify('Full screen is unavailable.'));
        else st.notify('Full screen is unavailable.');
      }
    },
    driving: !!st.preview.driving && running,
    drivingLabel: st.preview.driving ? agentMeta(st.preview.driving).label + ' is using the app' : '',
    drivingColor: st.preview.driving ? agentMeta(st.preview.driving).color : 'var(--accent)',
    probe: st.preview.probe ? st.preview.probe.script.replace(/\s+/g, ' ').slice(0, 140) : '',
    hasProbe: !!st.preview.probe && running,
    consoleOpen: st.ui.consoleOpen,
    toggleConsole: () => {
      st.ui.consoleOpen = !st.ui.consoleOpen;
      st.changed();
    },
    logs: st.preview.logs.slice(-80).map((l: any, i: any) => ({
      key: i,
      text: l.text,
      level: l.level,
      color: l.level === 'error' ? 'var(--crit-ink)' : l.level === 'warn' ? 'var(--warn-ink)' : 'var(--code-fg)',
    })),
    errCount:
      st.preview.logs.filter((l: any) => l.level === 'error').length + ' errors · ' + st.preview.logs.length + ' logs',
    hasErr: st.preview.logs.some((l: any) => l.level === 'error'),

    treeRows,
    ...editorValues(st),
    ...branchValues(st),
    hasOpenFile: !!st.ui.openFile,
    openFileName: st.ui.openFile || '',
    codeLines,
    fileLang: st.ui.openFile ? langOf(st.ui.openFile) : '',
    codeTrunc: fileText.split('\n').length > 1500,
    noFile: !st.ui.openFile,
    fileCount: files.length + ' files',

    changes: changes.map((c: any) => ({
      key: c.path,
      path: c.path,
      add: '+' + c.stats.add,
      del: '−' + c.stats.del,
      status: c.status[0].toUpperCase(),
      statusColor:
        c.status === 'added' ? 'var(--ok-ink)' : c.status === 'deleted' ? 'var(--crit-ink)' : 'var(--warn-ink)',
      active: openChange && openChange.path === c.path,
      bg: openChange && openChange.path === c.path ? 'var(--surface-control-hover)' : 'transparent',
      onClick: () => st.openChange(c.path),
    })),
    hasChanges: changes.length > 0,
    noChanges: !changes.length,
    changeTitle: openChange ? openChange.path : '',
    changeRows:
      T === 'changes' && openChange ? rowsFor('c:' + openChange.path, openChange.before, openChange.after, 1200) : [],
    totalAdd: '+' + changes.reduce((n: any, c: any) => n + c.stats.add, 0),
    totalDel: '−' + changes.reduce((n: any, c: any) => n + c.stats.del, 0),
    isGithubWs: ws.kind === 'github',
    isImport: ws.kind === 'local' && !ws.live,
    isLive: ws.kind === 'local' && ws.live,
    isCloud: ws.kind === 'cloud',
    onShip: () => st.openShip(),
    onZip: () => st.exportZip(),
    onPatch: () => st.exportPatch(),
    onRevertAll: () => st.revertAll(),
    revertLabel: st.ui.confirmRevert ? 'Click again to revert' : 'Revert all',

    stratTitle: r
      ? ((STRATEGY_INFO as any)[r.strategy] || STRATEGY_INFO.solo).label
      : ((STRATEGY_INFO as any)[st.strategy] || STRATEGY_INFO.solo).label,
    stratDesc: r
      ? ((STRATEGY_INFO as any)[r.strategy] || STRATEGY_INFO.solo).desc
      : ((STRATEGY_INFO as any)[st.strategy] || STRATEGY_INFO.solo).desc,
    graph: graphView(r),
    lanes: lv.lanes,
    marks: lv.marks,
    hasLanes: lv.lanes.length > 0,
    runMeta: r ? `${r.model} · ${r.provider === 'builtin' ? 'built-in' : 'API key'} · ${r.mode}` : '',
    scoreRounds: r
      ? r.scores.map((x: any, i: any) => ({
          key: i,
          round: 'R' + x.round,
          verdict: x.verdict,
          bg: x.verdict === 'PASS' ? 'var(--ok)' : 'var(--crit)',
          bars: Object.entries(x.scores || {}).map(([k, v]: any) => ({
            key: k,
            h: (Number(v) || 0) * 10 + '%',
            color: (Number(v) || 0) >= (st.settings.threshold || 7) ? 'var(--ok)' : 'var(--crit)',
            title: `${k} ${v}`,
          })),
        }))
      : [],
    hasScores: !!(r && r.scores.length),
    thresholdLine: (st.settings.threshold || 7) * 10 + '%',
    strategyCards: ['solo', 'harness', 'swarm', 'plan'].map((id) => ({
      key: id,
      label: (STRATEGY_INFO as any)[id].label,
      desc: (STRATEGY_INFO as any)[id].desc,
      icon: (STRATEGY_INFO as any)[id].icon,
    })),

    traceRows: (s.trace || []).slice(-300).map((t: any, i: any) => {
      const m = agentMeta(t.agent);
      return {
        key: i,
        t: r ? '+' + clock(t.at - (s.run ? s.run.t0 : t.at)) : '',
        agent: m.label,
        color: m.color,
        type: t.type,
        text: t.text,
        typeColor: /error|failed/.test(t.type)
          ? 'var(--crit-ink)'
          : t.type === 'approval'
            ? 'var(--warn-ink)'
            : 'var(--text-3)',
      };
    }),
    hasTrace: !!(s.trace && s.trace.length),
    onTraceDl: () => {
      const blob = new Blob([(s.trace || []).map((t: any) => JSON.stringify(t)).join('\n')], {
        type: 'application/x-ndjson',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'opendevv-trace.jsonl';
      a.click();
    },

    // modals
    modalWs: st.ui.modal === 'workspace',
    modalShip: st.ui.modal === 'ship',
    modalHelp: st.ui.modal === 'help',
    anyModal: !!st.ui.modal,
    onDesignNew: () => {
      try {
        localStorage.setItem('opendevv.design', 'opendevv');
      } catch {}
      location.href = 'OpenDevv.dc.html';
    },
    closeModal: () => {
      st.ui.modal = null;
      st.changed();
    },
    stop: (e?: any) => e.stopPropagation(),
    newBlank: () => st.newCloud('blank'),
    newWeb: () => st.newCloud('web'),
    dirInputRef: st.dirInputRef,
    onDirInput: (e?: any) => st.onDirInput(e),
    canPair: !!window.openLocalSettings,
    pairLabel: window.OpenDevvCompanion?.connected ? 'Paired · Manage access' : 'Pair local companion',
    onPair: () => st.running ? st.notify('Stop the run before changing local access.') : window.openLocalSettings?.(),
    canChooseFiles: 'showOpenFilePicker' in window && !st.native,
    onChooseFiles: () => st.openFiles(),
    canPick: 'showDirectoryPicker' in window || !!st.native,
    pickLabel: st.native ? 'Choose folder' : 'showDirectoryPicker' in window ? 'Choose folder' : 'Import folder',
    ghRepo: st.gh.repo,
    ghBranch: st.gh.branch,
    ghToken: st.gh.token,
    onGhRepo: input((v: any) => (st.gh.repo = v)),
    onGhBranch: input((v: any) => (st.gh.branch = v)),
    onGhToken: input((v: any) => (st.gh.token = v)),
    ghConnect: () => st.connectGitHub(),
    ghLoadRepos: () => st.loadGhRepos(),
    ghBusy: st.gh.busy,
    ghError: st.gh.error,
    hasGhError: !!st.gh.error,
  };
}
