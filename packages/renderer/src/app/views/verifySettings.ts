/**
 * opendevv/app/views/verifySettings.ts
 *
 * Settings → Verify and small models: the verify loop (harness/src/verify) and the small-model profile
 * (harness/src/context/profile.ts). The values live in the OpenDevv settings (es) and reach every run through
 * runSettings() (app/connect.ts):
 *   es.verify          run the project's verify command after Solo, Harness and Lite runs (on unless false)
 *   es.verifyRounds    Solo's fix rounds after a failed check, 0 to 5 (2 when unset)
 *   es.verifyCommands  a command saved per workspace id; it replaces detection
 *   es.smallModel      'auto' (on for local engines and local addresses), 'on' or 'off'
 */
import { detectVerify, MAX_VERIFY_ROUNDS, verifyRounds, type VerifyPlan } from '../../../../harness/src/verify/detect';
import { localModel, smallModel, smallModelMode } from '../../../../harness/src/context/profile';
import { nativeProject } from '../../../../workspaces/src/sources';
import type { ViewCtx } from './ctx';

const segment = (on: boolean) => ({ bg: on ? 'var(--e-accent)' : 'transparent', fg: on ? 'var(--e-on-accent)' : 'var(--e-text-2)' });

/** The command detection finds in the open workspace, found again when its files change. null while it looks. */
function detected(st: any, e: any): VerifyPlan | null {
  const ws = st.ws;
  if (!ws) return null;
  const key = `${ws.id}:${ws.revision}`;
  if (!e.vfDetect || e.vfDetect.key !== key) {
    const probe: { key: string; plan: VerifyPlan | null } = { key, plan: null };
    e.vfDetect = probe;
    // Scans skip .venv; the host that runs commands says whether the project has one, as for a run (verify/run.ts).
    const project = nativeProject(ws);
    const exists = project ? (path: string) => Promise.resolve(project.bridge.readFile(project.root, path)).then(() => true, () => false) : undefined;
    detectVerify(ws, String(st.native?.platform || ''), exists).then(
      (plan) => {
        if (e.vfDetect !== probe) return;
        probe.plan = plan;
        st.changed();
      },
      () => {},
    );
  }
  return e.vfDetect.plan;
}

export function verifySettingsSection({ st, e, out, page, rs }: ViewCtx): void {
  if (page !== 'settings') return;
  const es = st.es;
  // Verify
  const on = es.verify !== false;
  out.vfTrack = on ? 'var(--e-accent)' : 'var(--e-line-2)';
  out.vfKnob = on ? '18px' : '2px';
  out.onVfToggle = () => st.setE('verify', !on);
  const rounds = verifyRounds({ verifyRounds: es.verifyRounds });
  out.vfRounds = Array.from({ length: MAX_VERIFY_ROUNDS + 1 }, (_, n) => ({
    key: String(n),
    label: String(n),
    ...segment(n === rounds),
    onClick: () => st.setE('verifyRounds', n),
  }));
  const ws = st.ws;
  const saved: string = (ws && es.verifyCommands?.[ws.id]) || '';
  const draft: string = e.vfDraft ?? saved;
  const plan = detected(st, e);
  out.vfHasWs = !!ws;
  out.vfDraft = draft;
  out.vfPlaceholder = plan?.command || 'npm test';
  out.vfDetected = saved
    ? `Saved for ${ws.name}. It replaces the detected command${plan?.command ? ` (${plan.command})` : ''}.`
    : !plan
      ? 'Looking for a verify command…'
      : plan.command
        ? `Detected from ${plan.source}: ${plan.command}`
        : 'Nothing detected in package.json, pyproject.toml, Cargo.toml or a Makefile. Runs use the built-in checks only.';
  out.onVfDraft = (ev: any) => {
    e.vfDraft = ev.target.value;
    st.changed();
  };
  out.onVfSave = () => {
    if (!ws) return;
    const next = String(e.vfDraft ?? saved).trim();
    const all = { ...(es.verifyCommands || {}) };
    if (next) all[ws.id] = next;
    else delete all[ws.id];
    e.vfDraft = undefined;
    st.setE('verifyCommands', all);
  };
  out.onVfKey = (ev: any) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    out.onVfSave();
  };
  out.vfSaveLabel = saved && !draft.trim() ? 'Clear' : 'Save';
  out.vfHost = st.native
    ? 'Runs on this computer through the desktop app or the companion, after you approve the command.'
    : 'This browser cannot run commands, so runs use the built-in checks. Open the folder in the desktop app or with the companion to verify.';
  // Small-model profile
  const mode = smallModelMode({ smallModel: es.smallModel });
  out.smModes = (['auto', 'on', 'off'] as const).map((m) => ({
    key: m,
    label: m === 'auto' ? 'Auto' : m === 'on' ? 'On' : 'Off',
    ...segment(m === mode),
    onClick: () => st.setE('smallModel', m),
  }));
  const settings = rs || st.runSettings();
  const active = smallModel(settings);
  const local = localModel(settings);
  const why = mode !== 'auto' ? '' : local === 'engine' ? ' (a local engine)' : local ? ' (a local address)' : ' (not a local engine or address)';
  out.smNow = `${active ? 'On' : 'Off'} for ${settings.model || 'the current model'}${why}`;
}
