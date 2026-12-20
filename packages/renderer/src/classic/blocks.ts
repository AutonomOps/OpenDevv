/**
 * OpenDevv-v0/view/blocks.ts
 *
 * Turns one stream block (user message, assistant text, tool call, diff, todos, approval, error, ...) into the flat
 * values the template renders.
 */
import { summarizeInput } from '../store/constants';
import { countLabel } from '../../../runtime/src/shared/count';
import { STATE, STRATEGY_INFO, agentMeta } from './agents';
import { rowsFor } from './diffs';
import { clock, statsOf, tok, usageCost } from './format';
import { I } from './icons';
import { paras } from './markdown';

const TYPES = [
  'user',
  'text',
  'tool',
  'approval',
  'phase',
  'spec',
  'contract',
  'score',
  'todos',
  'handoff',
  'wait',
  'error',
  'summary',
  'packages',
  'plan',
  'stopped',
  'note',
  'shipped',
];

/** The package.json scripts an approval request lists, as comment lines under its command; '' without any. */
const scriptLines = (scripts?: any) =>
  scripts && typeof scripts === 'object' && Object.keys(scripts).length
    ? '\n# package.json scripts it runs:' + Object.entries(scripts).map(([name, body]) => `\n#   ${name}: ${String(body)}`).join('')
    : '';

const flags = (t?: any) => Object.fromEntries(TYPES.map((x) => ['is' + x[0].toUpperCase() + x.slice(1), x === t]));

/** Wall-clock time of a pointer event. Its timeStamp is when the button really went down or up, even when a busy page
 * runs the handler late; without a usable one it is now. */
const pressTime = (e?: { timeStamp?: number }) => {
  const at = e?.timeStamp;
  const now = performance.now();
  return typeof at === 'number' && at > 0 && at <= now ? Date.now() - (now - at) : Date.now();
};

const TOOL = {
  list_files: [I.list, 'Listed files'],
  read_file: [I.file, 'Read'],
  search: [I.search, 'Searched'],
  write_file: [I.fileNew, 'Wrote'],
  edit_file: [I.edit, 'Edited'],
  delete_file: [I.trash, 'Deleted'],
  update_todos: [I.list, 'Updated todos'],
  check_preview: [I.eye, 'Checked preview'],
  run_in_preview: [I.cursor, 'Tested in preview'],
  run_command: [I.terminal, 'Ran'],
};

/** The SVG icon a transcript row draws for a call of this tool: MCP tools share the plug, other unknown ones the bolt. */
export const toolGlyph = (name: string): string =>
  name.startsWith('mcp__') ? I.plug : ((TOOL as any)[name] || [I.bolt])[0];

export function blockView(st?: any, s?: any, b?: any) {
  const am = agentMeta(b.agent);
  const base = {
    key: b.id,
    ...flags(b.type),
    agentLabel: am.label,
    agentColor: am.color,
    opacity: b.reverted ? 0.45 : 1,
  };
  const ex = !!st.ui.expanded[b.id];
  const toggle = () => {
    st.ui.expanded[b.id] = !st.ui.expanded[b.id];
    st.changed();
  };
  switch (b.type) {
    case 'user':
      return {
        ...base,
        text: b.text,
        hasMentions: !!(b.mentions && b.mentions.length),
        mentions: (b.mentions || []).map((p: any) => ({ key: p, path: p, onClick: () => st.openFile(p) })),
        canRestore: !!s.checkpoints[b.cpId] && !st.running && !b.reverted,
        onRestore: () => st.restore(b.cpId),
        onFork: () => st.fork(b.cpId),
        modeLabel:
          b.mode === 'plan'
            ? 'Plan'
            : ((STRATEGY_INFO as any)[b.strategy] || STRATEGY_INFO.solo).label + ' · ' + (b.mode === 'auto' ? 'Auto' : 'Ask'),
        reverted: !!b.reverted,
      };
    case 'text':
      return { ...base, paras: paras(b.text) };
    case 'tool': {
      const mcp = b.name.startsWith('mcp__');
      const [icon, verb] = mcp
        ? [I.plug, 'MCP · ' + b.name.split('__').slice(1).join('.')]
        : (TOOL as any)[b.name] || [I.bolt, b.name];
      const stats = statsOf(b.output);
      const errs =
        b.name === 'check_preview' && b.state === 'done'
          ? (() => {
              try {
                return JSON.parse(b.output).errors.length;
              } catch {
                return null;
              }
            })()
          : null;
      const created = b.name === 'write_file' && /^Created/.test(b.output || '');
      return {
        ...base,
        icon,
        verb: created ? 'Created' : verb,
        detail: summarizeInput(b.name, b.input),
        expanded: ex,
        onToggle: toggle,
        running: b.state === 'running',
        ok: b.state === 'done',
        // 'error' is the name sessions saved before the rename use for a failed call.
        failed: b.state === 'failed' || b.state === 'error',
        rejected: b.state === 'rejected',
        stateColor:
          b.state === 'running'
            ? 'var(--accent)'
            : b.state === 'done'
              ? errs
                ? 'var(--warn)'
                : 'var(--ok)'
              : b.state === 'rejected'
                ? 'var(--idle)'
                : 'var(--crit)',
        hasStats: !!stats,
        add: stats ? '+' + stats.add : '',
        del: stats ? '−' + stats.del : '',
        hasNote: errs != null || b.state === 'failed' || b.state === 'error' || b.state === 'rejected',
        note:
          errs != null
            ? errs
              ? `${errs} console error${errs > 1 ? 's' : ''}`
              : 'no errors'
            : b.state === 'rejected'
              ? 'rejected'
              : 'error',
        noteColor: errs
          ? 'var(--warn-ink)'
          : errs === 0
            ? 'var(--ok-ink)'
            : b.state === 'rejected'
              ? 'var(--text-3)'
              : 'var(--crit-ink)',
        ms: b.ms != null && b.ms >= 10 ? (b.ms < 1000 ? b.ms + 'ms' : (b.ms / 1000).toFixed(1) + 's') : '',
        output: ex ? String(b.output || '').slice(0, 3000) : '',
        hasOutput: ex && !!b.output && !b.diff,
        hasDiff: ex && !!b.diff,
        diffRows: ex && b.diff ? rowsFor(b.id, b.diff.before, b.diff.after, 300) : [],
        hasScript: ex && b.name === 'run_in_preview',
        script: ex && b.input ? String(b.input.script || '') : '',
      };
    }
    case 'approval': {
      const r = b.req;
      const pending = b.state === 'pending';
      const isCmd = r.tool === 'run_command' || r.tool === 'mcp';
      const isDel = r.tool === 'delete_file';
      const hold =
        st.ui.hold && st.ui.hold.id === b.id ? Math.min(100, ((Date.now() - st.ui.hold.start) / 1100) * 100) : 0;
      return {
        ...base,
        pending,
        title: isCmd
          ? r.tool === 'mcp'
            ? 'Call ' + r.label
            : 'Run a command'
          : isDel
            ? 'Delete ' + r.path
            : (r.before == null ? 'Create ' : 'Change ') + r.path,
        isCmd,
        // A verify command also lists the package.json scripts it runs (harness/src/verify/run.ts), hooks included.
        command: (r.command || '') + scriptLines(r.scripts),
        hasDiff: !isCmd,
        diffRows: !isCmd ? rowsFor(b.id, r.before, r.after, pending ? 160 : 60) : [],
        needsHold: pending && (isCmd || isDel),
        noHold: pending && !(isCmd || isDel),
        holdPct: hold + '%',
        holdLabel: hold ? 'Keep holding…' : 'Hold to approve',
        onYes: () => st.answer(b.id, 'yes'),
        onAll: () => st.answer(b.id, 'all'),
        onNo: () => st.answer(b.id, 'no'),
        onHoldStart: (e?: any) => st.holdStart(b.id, pressTime(e)),
        onHoldEnd: (e?: any) => st.holdEnd(pressTime(e)),
        headerLabel: pending ? am.label + ' needs your approval' : am.label + ' asked for approval',
        cardBorder: pending ? 'var(--warn)' : 'var(--line-2)',
        cardHalo: pending ? '0 0 0 4px var(--warn-soft), var(--shadow-card)' : 'var(--shadow-card)',
        headColor: pending ? 'var(--warn-ink)' : 'var(--text-3)',
        resolved: !pending,
        resolvedLabel:
          ({
            approved: 'Approved',
            'approved-all': 'Approved · rest of run auto-approved',
            rejected: 'Rejected',
            expired: 'Expired',
          } as any)[b.state] || b.state,
        resolvedColor: b.state === 'rejected' || b.state === 'expired' ? 'var(--text-3)' : 'var(--ok-ink)',
      };
    }
    case 'phase':
      return { ...base, title: b.title, detail: b.detail || '' };
    case 'spec': {
      const sp = b.spec || {};
      return {
        ...base,
        title: sp.title || 'Product spec',
        overview: sp.overview || '',
        design: sp.design_language || '',
        tech: sp.tech || '',
        featureCount: countLabel((sp.features || []).length, 'feature'),
        expanded: ex,
        onToggle: toggle,
        features: (sp.features || []).map((f: any, i: any) => ({
          key: i,
          n: String(i + 1).padStart(2, '0'),
          name: f.name,
          stories: (f.stories || []).slice(0, ex ? 12 : 0).map((t: any, j: any) => ({ key: j, text: t })),
          storyCount: countLabel((f.stories || []).length, 'story', 'stories'),
        })),
      };
    }
    case 'contract': {
      const last = s.run && s.run.scores && s.run.scores.length ? s.run.scores[s.run.scores.length - 1] : null;
      const res = (id?: any) => {
        const f =
          last && (last.findings || []).find((x: any) => String(x.criterion).toUpperCase() === String(id).toUpperCase());
        return f ? String(f.status).toUpperCase() : null;
      };
      return {
        ...base,
        agreed: b.state === 'agreed',
        stateLabel: b.state === 'agreed' ? 'Agreed' : 'Proposed by generator',
        notes: b.notes || '',
        hasNotes: !!b.notes,
        criteria: (b.criteria || []).map((c: any, i: any) => {
          const r = res(c.id);
          return {
            key: i,
            id: c.id || 'C' + (i + 1),
            text: c.text,
            verify: c.verify || '',
            status: r || '—',
            statusColor: r === 'PASS' ? 'var(--ok-ink)' : r === 'FAIL' ? 'var(--crit-ink)' : 'var(--text-4)',
            statusBg: r === 'PASS' ? 'var(--ok-soft)' : r === 'FAIL' ? 'var(--crit-soft)' : 'var(--surface-control)',
          };
        }),
      };
    }
    case 'score': {
      const labels = {
        product_depth: 'Product depth',
        functionality: 'Functionality',
        visual_design: 'Visual design',
        code_quality: 'Code quality',
      };
      const pass = b.verdict === 'PASS';
      return {
        ...base,
        round: 'Round ' + b.round,
        verdict: b.verdict,
        summary: b.summary || '',
        verdictColor: pass ? 'var(--text-on-status)' : 'var(--text-on-status)',
        verdictBg: pass ? 'var(--ok)' : 'var(--crit)',
        thresholdPct: (b.threshold || 7) * 10 + '%',
        threshold: 'threshold ' + (b.threshold || 7),
        scores: Object.entries(b.scores || {}).map(([k, v]: any) => {
          const n = Number(v) || 0;
          const ok = n >= (b.threshold || 7);
          return {
            key: k,
            label: (labels as any)[k] || k,
            value: n,
            pct: n * 10 + '%',
            color: ok ? 'var(--ok)' : 'var(--crit)',
            ink: ok ? 'var(--ok-ink)' : 'var(--crit-ink)',
          };
        }),
        findings: (b.findings || [])
          .filter((f: any) => ex || String(f.status).toUpperCase() !== 'PASS')
          .slice(0, ex ? 40 : 8)
          .map((f: any, i: any) => {
            const p = String(f.status).toUpperCase() === 'PASS';
            return {
              key: i,
              criterion: f.criterion,
              detail: f.detail,
              status: p ? 'PASS' : 'FAIL',
              color: p ? 'var(--ok-ink)' : 'var(--crit-ink)',
              bg: p ? 'var(--ok-soft)' : 'var(--crit-soft)',
            };
          }),
        passCount: (b.findings || []).filter((f: any) => String(f.status).toUpperCase() === 'PASS').length + ' passed',
        expanded: ex,
        onToggle: toggle,
      };
    }
    case 'todos': {
      const t = b.todos || [];
      const done = t.filter((x: any) => x.status === 'completed').length;
      return {
        ...base,
        items: t.map((x: any, i: any) => ({
          key: i,
          text: x.content,
          done: x.status === 'completed',
          active: x.status === 'in_progress',
          color: x.status === 'completed' ? 'var(--text-3)' : 'var(--text-1)',
          deco: x.status === 'completed' ? 'line-through' : 'none',
          dot: x.status === 'completed' ? 'var(--ok)' : x.status === 'in_progress' ? 'var(--accent)' : 'transparent',
          ring: x.status === 'pending' ? 'inset 0 0 0 1.5px var(--line-3)' : 'none',
        })),
        progress: (t.length ? (done / t.length) * 100 : 0) + '%',
        count: `${done}/${t.length}`,
      };
    }
    case 'handoff':
      return { ...base, n: 'Context reset #' + b.n, note: b.note, expanded: ex, onToggle: toggle };
    case 'wait': {
      const left = Math.max(0, Math.ceil((b.until - Date.now()) / 1000));
      return {
        ...base,
        reason: b.reason,
        left: left ? `retrying in ${left}s` : 'retrying',
        pct: Math.min(100, 100 - (left / b.seconds) * 100) + '%',
      };
    }
    case 'error':
      return {
        ...base,
        message: b.message,
        canRetry: !b.soft && !!b.prompt && !st.running,
        onRetry: () => st.retry(b),
      };
    case 'summary': {
      const files = b.files || [];
      return {
        ...base,
        verdict: b.verdict || '',
        hasVerdict: !!b.verdict,
        verdictBg: b.verdict === 'PASS' ? 'var(--ok)' : 'var(--crit)',
        time: clock(b.ms),
        tokens: tok((b.usage || {}).in + (b.usage || {}).out) + ' tokens',
        cost: usageCost(b.usage),
        calls: (() => {
          const c = (b.usage || {}).calls || 0;
          const t = (b.usage || {}).tools || 0;
          return `${c} model call${c === 1 ? '' : 's'} · ${t} tool${t === 1 ? '' : 's'}`;
        })(),
        hasFiles: files.length > 0,
        fileCount: files.length + (files.length === 1 ? ' file changed' : ' files changed'),
        files: files.map((f: any) => ({
          key: f.path,
          path: f.path,
          add: '+' + f.add,
          del: '−' + f.del,
          status: f.status[0].toUpperCase(),
          statusColor:
            f.status === 'added' ? 'var(--ok-ink)' : f.status === 'deleted' ? 'var(--crit-ink)' : 'var(--warn-ink)',
          onClick: () => st.openChange(f.path),
        })),
        onPreview: () => st.setTab('preview'),
        onChanges: () => st.setTab('changes'),
        isGithub: st.ws.kind === 'github',
        onShip: () => st.openShip(),
        onZip: () => st.exportZip(),
      };
    }
    case 'packages':
      return {
        ...base,
        title: b.title || 'Work packages',
        interfaces: b.interfaces || '',
        hasInterfaces: !!b.interfaces,
        expanded: ex,
        onToggle: toggle,
        packages: (b.packages || []).map((p: any) => {
          const m = agentMeta('worker:' + p.id);
          const S = (STATE as any)[p.state === 'idle' ? 'idle' : p.state] || STATE.idle;
          return {
            key: p.id,
            id: p.id,
            title: p.title,
            owns: (p.owns || []).join(' · '),
            brief: p.brief || '',
            color: m.color,
            state: S.label,
            stateColor: S.fg,
            orb: S.orb,
            ring: S.ring,
          };
        }),
      };
    case 'plan':
      return {
        ...base,
        count: countLabel((b.todos || []).length, 'step'),
        title: b.review ? 'Review ready' : 'Plan ready',
        cta: b.review ? 'Fix these' : 'Approve & build',
        approved: !!b.approved,
        pending: !b.approved && !st.running,
        onBuild: () => st.buildFromPlan(b),
        onRevise: () => {
          st.composer = 'Revise the plan: ';
          st.changed();
          st.inputRef.current && st.inputRef.current.focus();
        },
      };
    case 'shipped':
      return { ...base, url: b.url, label: b.pr ? `Pull request #${b.pr} opened` : 'Committed', branch: b.branch };
    default:
      return { ...base, text: b.text || '' };
  }
}
