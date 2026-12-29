/**
 * opendevv/app/views/connect.ts
 *
 * The provider chip in the header, the Connect window (views/connectModal.ts: test mode, API keys, subscriptions,
 * hosted servers) and the Settings toggles (design switch, harness features). Split out of view.ts; writes template
 * values onto ctx.out.
 */
import { ENHANCEMENTS, loadTrust } from '../../../../harness/src/enhance';
import { isWorkflowTrusted, reviewableWorkflows, setWorkflowTrust } from '../../../../extras/src/workspace/guidance';
import type { Workflow } from '../../../../extras/src/workspace/workflows';
import { buildView } from '../../classic/buildView';
import { DOCK, PAGES, PROP, ROBOT, STATE, truncate, usd } from '../constants';
import { fmtMs, graphModel, nodeView, toolKind } from '../graph';
import { hoverCard, inspector } from '../inspector';
import { MEMORY_KINDS } from '../../../../harness/src/context/memory';
import { MODEL_LABEL, priceOf, vsOpus } from '../../../../providers/src/pricing';
import { PROVIDERS, providerById } from '../../../../providers/src/providers';
import { fetchOriginalSkill, matchSkills } from '../../../../harness/src/context/skills';
import { METHODS } from '../../../../skills/src';
import { skillDocView } from '../skillDoc';
import { extrasView } from '../extras';
import * as H from '../../../../harness/src/context';
import { connectModal } from './connectModal';
import type { ViewCtx } from './ctx';

export function connectSection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R } = ctx;
  /* provider chip + connect modal */
  const rs = st.runSettings();
  const prov = H.providerById(st.es.testMode ? 'test' : st.es.provider);
  const ok = st.connected();
  out.provLabel = ok ? (st.es.testMode ? 'OpenDevv trial' : prov!.name) : 'Connect a model';
  out.provModel = ok ? (H.MODEL_LABEL as any)[rs.model] || rs.model || prov!.vendor : 'Key, plan, or your own server';
  out.modelLabel = out.provModel; // the composer names the model the gateway will call (the legacy label read OpenDevv-v0's own setting)
  out.provDot = ok ? (st.es.testMode ? 'var(--e-amber)' : 'var(--e-green)') : 'var(--e-red)';
  out.onProvider = () => st.openConnect('');
  out.isTestMode = ok && !!st.es.testMode;
  // The Connect window (ConnectModel.dc.html): rail, route map and cards. Built only while it is open.
  out.connectOpen = !!e.connect;
  out.connect = connectModal(ctx);
  out.onCloseConnect = () => st.closeConnect();
  // Reconnect banner: the browser dropped write access to the open folder (localfs.ts AccessLostError).
  out.accessLost = !!e.accessLost;
  out.accessLostName = e.accessLost ? e.accessLost.name : '';
  out.onReconnect = () => st.reconnectFolder();
  out.onDismissAccess = () => {
    e.accessLost = null;
    st.changed();
  };
  /* settings: design switch + harness toggles */
  const tog = (k?: any) => ({
    on: !!st.es[k],
    bg: st.es[k] ? 'var(--e-accent)' : 'var(--e-line-2)',
    knob: st.es[k] ? '18px' : '2px',
    onClick: () => st.setE(k, !st.es[k]),
  });
  out.tgTest = {
    on: out.isTestMode,
    bg: out.isTestMode ? 'var(--e-accent)' : 'var(--e-line-2)',
    knob: out.isTestMode ? '18px' : '2px',
    onClick: () => st.setTestMode(!out.isTestMode),
  };
  out.tgEnhance = tog('enhance');
  out.tgSkills = tog('skills');
  out.tgMethods = tog('methods');
  out.methodOptions = [{ id: '', name: 'Automatic', when: 'OpenDevv picks one when the request needs it' }, ...METHODS].map((m) => {
    const on = (st.es.method || '') === m.id;
    return { key: m.id || 'auto', name: m.name, when: m.when, on, bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', line: on ? 'var(--e-accent)' : 'var(--e-line)', onClick: () => st.setE('method', m.id) };
  });
  out.tgMemory = tog('memory');
  out.tgWorkflow = tog('workflow');
  if (page === 'settings' && st.es.workflow) {
    const workspace = st.ws;
    const review = workspace && e.workflowReview?.workspace === workspace ? e.workflowReview : null;
    out.onReviewGuides = async () => {
      if (!workspace) return st.notify('Open a workspace to review your saved workflows.');
      const current = { workspace, list: [] as Workflow[], message: 'Reading saved workflows…' };
      e.workflowReview = current;
      st.changed();
      try {
        current.list = await reviewableWorkflows(workspace);
        current.message = current.list.length ? '' : 'No eligible saved workflows. Add one in Workflows.';
      } catch {
        current.message = 'Could not read your workflow library. Try again after opening Workflows.';
      }
      if (st.ws === workspace && e.workflowReview === current) st.changed();
    };
    out.reviewGuidesLabel = review ? 'Refresh saved workflows' : 'Review saved workflows';
    out.reviewGuidesMessage = review?.message || '';
    out.workflowGuides = (review?.list || []).map((guide: Workflow) => {
      const trusted = isWorkflowTrusted(workspace, guide);
      return {
        key: guide.id, name: guide.name, instructions: guide.instructions,
        tags: [guide.category, ...guide.tags].join(' · '),
        action: trusted ? 'Remove trust' : 'Trust in this workspace',
        onToggle: () => {
          if (st.ws !== workspace || review !== e.workflowReview || !st.es.workflow) return;
          setWorkflowTrust(workspace, guide, !trusted);
          st.changed();
        },
      };
    });
  }
  // Harness enhancements: one toggle each, on unless switched off (es.enh[id] === false).
  const off = (st.es.enh || {}) as Record<string, boolean>;
  out.enhToggles = ENHANCEMENTS.map((x) => {
    const isOn = off[x.id] !== false;
    return { key: x.id, n: String(x.n).padStart(2, '0'), label: x.label, blurb: x.blurb, bg: isOn ? 'var(--e-accent)' : 'var(--e-line-2)', knob: isOn ? '18px' : '2px', onClick: () => st.setE('enh', { ...off, [x.id]: !isOn }) };
  });
  out.enhCount = `${ENHANCEMENTS.filter((x) => off[x.id] !== false).length} of ${ENHANCEMENTS.length} on`;
  out.onEnhAll = (ev?: any) => { const allOn = ENHANCEMENTS.every((x) => off[x.id] !== false); st.setE('enh', Object.fromEntries(ENHANCEMENTS.map((x) => [x.id, !allOn]))); };
  // Trust telemetry (enhancement 10), per project and area.
  const trust = Object.values(loadTrust()).sort((a, b) => b.at - a.at).slice(0, 4);
  out.trustRows = trust.flatMap((t) => Object.entries(t.areas).map(([area, a]) => ({ key: t.project + area, project: t.project, area, pass: `${a.passes}/${a.runs} passed`, pct: Math.round((a.passes / Math.max(1, a.runs)) * 100) + '%', fg: a.passes / Math.max(1, a.runs) >= 0.7 ? 'var(--e-green-ink)' : a.passes / Math.max(1, a.runs) >= 0.4 ? 'var(--e-amber-ink)' : 'var(--e-red-ink)', gates: a.gateFails ? `${a.gateFails} gate failure${a.gateFails > 1 ? 's' : ''}` : 'no gate failures', rounds: `${(a.rounds / Math.max(1, a.runs)).toFixed(1)} rounds per run` })));
  out.hasTrust = out.trustRows.length > 0;
  out.onDesignLegacy = () => st.setDesign('legacy');
}
