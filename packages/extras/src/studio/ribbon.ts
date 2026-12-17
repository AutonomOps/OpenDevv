/**
 * extras/studio/ribbon.ts
 *
 * The blue selector band at the top of every Studio tool. Each tool has one key choice (CodeInsights' P1–P31
 * dashboard, DocForge's document type, CodeWhisper's action, …). It is shown as a horizontally scrolling ribbon of
 * cards, with the current choice spelled out on the left of the band. The other options stay in the composer as
 * compact segmented controls or selects.
 */
import type { StudioController } from './controller';
import { DASHBOARD_STACKS } from './code';

/** The key choice per tool: an option id, or 'actions' when the tool's actions are the choice. */
export const RIBBON_FOR: Record<string, string> = {
  mind: 'format',
  blueprint: 'doc',
  docforge: 'doc',
  whisper: 'actions',
  testpilot: 'kind',
  codehawk: 'focus',
  insights: 'pp',
};

/** Plural noun for the count under the band ("31 dashboards"). */
const NOUN: Record<string, string> = {
  mind: 'formats',
  blueprint: 'documents',
  docforge: 'document types',
  whisper: 'actions',
  testpilot: 'test kinds',
  codehawk: 'review focuses',
  insights: 'dashboards',
};

/** Template values for the band, the remaining options and the Run button. */
export function ribbonView(ctl: StudioController) {
  const cfg = ctl.cfg;
  const key = RIBBON_FOR[cfg.id] || (cfg.options[0] ? cfg.options[0].id : 'actions');
  const byAction = key === 'actions';
  const opt = byAction ? null : cfg.options.find((o) => o.id === key) || null;
  const current = byAction ? ctl.action || cfg.actions[0].id : ctl.opts[key];
  const raw = byAction
    ? cfg.actions.map((a) => ({ id: a.id, label: a.label, hint: a.hint || '' }))
    : (opt ? opt.choices : []).map((c) => ({ id: c.id, label: c.label, hint: c.hint || '' }));

  // CodeInsights groups dashboards by the two suites in PAIN_POINTS. A
  // project can contain both stacks, so never infer this filter from files.
  const stacks = cfg.id === 'insights' ? DASHBOARD_STACKS.map(({ label, dashboards }) => ({
    label, choices: raw.filter(c => dashboards.some(d => d.id === c.id)),
  })).filter(stack => stack.choices.length) : [];
  const activeStack = ctl.filterByStack && stacks.find(stack => stack.choices.some(c => c.id === current));
  const visible = activeStack ? activeStack.choices : raw;
  const stackFilters = stacks.length ? [{ label: 'All stacks', choices: raw }, ...stacks].map(({ label, choices }) => ({
    key: label, label, count: choices.length, on: choices === visible,
    onClick: () => {
      if (ctl.busy) return;
      ctl.filterByStack = choices !== raw;
      // Select a visible dashboard before the next analysis can run.
      if (!choices.some(c => c.id === current)) ctl.setOpt(key, choices[0].id);
      else ctl.changedNow();
    },
  })) : [];

  const items = visible.map((c, i) => {
    // CodeInsights ids are the dashboard codes (P1…P31); other tools get a two-digit index.
    const pcode = /^P\d+$/.test(c.id) ? c.id : '';
    const on = c.id === current;
    return {
      key: c.id,
      code: pcode || String(i + 1).padStart(2, '0'),
      label: pcode ? c.label.replace(/^P\d+\s+/, '') : c.label,
      hint: c.hint,
      hasHint: !!c.hint,
      on,
      bg: on ? '#FFFFFF' : 'rgba(255,255,255,.09)',
      fg: on ? '#0A1224' : '#FFFFFF',
      border: on ? '#FFFFFF' : 'rgba(255,255,255,.2)',
      codeFg: on ? '#1745E0' : '#A9C2FF',
      hintFg: on ? '#455064' : 'rgba(255,255,255,.72)',
      shadow: on ? '0 18px 34px -16px rgba(0,0,0,.55)' : 'none',
      onClick: () => (byAction ? ctl.setAction(c.id) : ctl.setOpt(key, c.id)),
    };
  });
  const sel = items.find((x) => x.on) || items[0];
  const runId = byAction ? current : ctl.action || cfg.actions[0].id;
  const run = cfg.actions.find((a) => a.id === runId) || cfg.actions[0];

  return {
    ribbonEyebrow: byAction ? 'Action' : opt ? opt.label : '',
    ribbonCode: sel ? sel.code : '',
    ribbonTitle: sel ? sel.label : '',
    ribbonHint: sel ? sel.hint : '',
    ribbonCount: `${items.length} ${NOUN[cfg.id] || 'options'}`,
    ribbonItems: items,
    hasStackFilters: stackFilters.length > 0,
    stackFilters,
    activeKey: sel ? sel.key : '',
    restOptions: cfg.options
      .filter((o) => o.id !== key && (!o.when || o.when.includes(current)))
      .map((o) => ({
        key: o.id,
        label: o.label,
        value: ctl.opts[o.id],
        isSelect: o.choices.length > 6,
        isPills: o.choices.length <= 6,
        onSelect: (e: any) => ctl.setOpt(o.id, e.target.value),
        choices: o.choices.map((c) => {
          const on = ctl.opts[o.id] === c.id;
          return {
            key: c.id,
            label: c.label,
            bg: on ? 'var(--e-card)' : 'transparent',
            fg: on ? 'var(--e-text)' : 'var(--e-text-3)',
            shadow: on ? 'var(--shadow-card)' : 'none',
            onClick: () => ctl.setOpt(o.id, c.id),
          };
        }),
      })),
    hasRestOptions: cfg.options.some((o) => o.id !== key && (!o.when || o.when.includes(current))),
    runLabel: run.label,
    onRun: () => ctl.run(run.id),
    secondaryActions: byAction ? [] : cfg.actions.filter((a) => a.id !== run.id).map((a) => ({ key: a.id, label: a.label, onClick: () => ctl.run(a.id) })),
  };
}
