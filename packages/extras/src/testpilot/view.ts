/**
 * extras/testpilot/view.ts
 *
 * testPilotView(): TestPilotController → flat values for "Extras - TestPilot AI.dc.html". Colours and labels are
 * decided here so the template only binds values. Sections: header, blue band (project sources, stack, module
 * ribbon, stats), targets (heat strip and file cards with their units), flight plan (test types, specialists,
 * options, framework, location, focus, planned files), sticky run bar, output (file tabs, code, quality, plan,
 * notes, save actions, refine) and recent runs.
 */
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { openTool } from '../state';
import { connectionLabel, enableTestMode } from '../ai';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { ago } from '../state';
import { fmtTokens } from '../tokens';
import { AGENTS, FRAMEWORKS, OPTION_CHIPS, TEST_TYPES, frameworkById, testTypeById } from './catalog';
import { frameworkFor, locationLabel } from './detect';
import { planRows } from './output';
import { callCount } from './runner';
import type { TestPilotController } from './controller';
import type { FrameworkId, GapFile, Location, Unit } from './types';

const KIND: Record<Unit['kind'], string> = { function: 'fn', component: 'component', hook: 'hook', class: 'class', route: 'route', api: 'api object', module: 'module' };
const LEVEL = {
  high: { fg: '#B42318', bg: '#FEE4E2', label: 'High' },
  medium: { fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)', label: 'Medium' },
  low: { fg: 'var(--e-text-3)', bg: 'var(--e-chip)', label: 'Low' },
};
/** Bar colours on the blue band (bright) and on light cards (inks). */
const bandBar = (pct: number) => (pct >= 80 ? '#5BE49B' : pct >= 40 ? '#FFC145' : '#FF8A8A');
const cardBar = (pct: number) => (pct >= 80 ? 'var(--e-green)' : pct >= 40 ? 'var(--e-amber)' : '#E5484D');
const pill = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--shadow-card)' : 'none' });
const LOCATIONS: Location[] = ['convention', 'colocated', '__tests__', 'tests-flat', 'tests-mirror', 'custom'];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function testPilotView(c: TestPilotController) {
  const f = featureById('testpilot');
  const conn = connectionLabel();
  const a = c.analysis;
  const s = c.stack;
  const p = c.proj.project;
  const pv = c.proj.view();
  const mod = c.module();
  const type = testTypeById(c.prefs.type);
  const fwId = c.framework();
  const fw = frameworkById(fwId);
  const agents = c.agents();
  const { plans, req } = c.preview();
  const targets = c.targets();
  const busy = !!c.busy;
  const running = c.busy === 'generate' || c.busy === 'revise';

  // Band: sources, stack, modules, stats.
  const kind = p ? p.kind : '';
  const sources = [
    { key: 'sample', label: 'Sample project', on: kind === 'sample', show: true, onClick: pv.onSample },
    { key: 'folder', label: 'Open folder', on: kind === 'folder', show: pv.canFolder, onClick: pv.onFolder },
    { key: 'files', label: 'Pick files', on: kind === 'files', show: true, onClick: pv.onPickFiles },
    { key: 'sandbox', label: 'Sandbox', on: kind === 'sandbox', show: true, onClick: pv.onSandbox },
  ].filter((x) => x.show).map((x) => ({ ...x, bg: x.on ? '#FFFFFF' : 'transparent', fg: x.on ? '#0A2A9E' : 'rgba(255,255,255,.84)' }));
  const stackChips = s ? [
    { key: 'fw', label: `${frameworkById(s.framework).label}${s.detected ? '' : ' (default)'}`, title: s.evidence.join(' · ') || 'No test runner found; this is the usual choice for the language' },
    ...(s.browser ? [{ key: 'br', label: frameworkById(s.browser).label, title: 'Browser runner in the project' }] : []),
    { key: 'pt', label: s.projectType, title: s.language },
    { key: 'cv', label: locationLabel(s.convention, s.testRoot), title: 'Where the existing tests live' },
    ...s.libs.slice(0, 5).map((l) => ({ key: 'l' + l, label: l, title: 'Testing library already installed' })),
  ] : [];
  const q = c.moduleFilter.trim().toLowerCase();
  const modules = (a ? a.modules : []).filter((m) => !q || m.id === '' || m.id.toLowerCase().includes(q)).slice(0, 80).map((m) => {
    const on = m.id === c.moduleId;
    const pct = m.units ? Math.round((100 * m.tested) / m.units) : 100;
    return {
      key: m.id || '(all)', label: m.label, parent: m.parent ? m.parent + '/' : m.id === '' ? 'all folders' : '', meta: `${plural(m.files.length, 'file')} · ${plural(m.units, 'unit')}`,
      pct: `${pct}%`, barW: `${Math.max(3, pct)}%`, barC: on ? cardBar(pct) : bandBar(pct), high: m.high ? `${m.high} high` : '', hasHigh: m.high > 0,
      bg: on ? '#FFFFFF' : 'rgba(255,255,255,.1)', fg: on ? '#0A2A9E' : '#FFFFFF', sub: on ? '#51608A' : 'rgba(255,255,255,.72)', border: on ? '#FFFFFF' : 'rgba(255,255,255,.2)',
      track: on ? '#E3E9F8' : 'rgba(255,255,255,.18)', onClick: () => c.selectModule(m.id),
      // table row: one line per folder with its numbers in columns
      filesN: String(m.files.length), unitsN: String(m.units), rowBg: on ? '#FFFFFF' : 'rgba(255,255,255,.06)',
    };
  });
  // Table / Cards switch for the module picker (table is the default, see TestPilotController.moduleView)
  const MODULE_VIEWS: ['table' | 'cards', string, string][] = [
    ['table', 'Table', 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14'],
    ['cards', 'Cards', 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z'],
  ];
  const moduleViews = MODULE_VIEWS.map(([id, label, icon]) => {
    const on = c.moduleView === id;
    return { key: id, label, icon, on: on ? 'true' : 'false', bg: on ? '#FFFFFF' : 'transparent', fg: on ? '#0A2A9E' : '#FFFFFF', onClick: () => c.setModuleView(id) };
  });
  const all = a ? a.files.flatMap((g) => g.units) : [];
  const untested = all.filter((u) => !u.tested);
  const stats = [
    { key: 'files', n: String(a ? a.files.length : 0), label: 'Source files' },
    { key: 'units', n: String(all.length), label: 'Testable units' },
    { key: 'cov', n: c.coverage ? `${c.coverage.total}%` : `${c.testedShare()}%`, label: c.coverage ? 'Line coverage' : 'Units tested (est.)' },
    { key: 'gap', n: String(untested.length), label: 'Untested' },
    { key: 'high', n: String(untested.filter((u) => u.level === 'high').length), label: 'High priority' },
    { key: 'tests', n: String(a ? a.tests.length : 0), label: 'Test files' },
  ];
  const tl = c.timeline();

  // Targets.
  const showTested = c.prefs.showTested;
  const files: GapFile[] = mod && a ? mod.files.map((path) => a.byPath.get(path)).filter((g): g is GapFile => !!g) : [];
  const maxPri = (g: GapFile) => g.units.reduce((n, u) => Math.max(n, u.tested ? 0 : u.priority), 0);
  const ordered = files.slice().sort((x, y) => maxPri(y) - maxPri(x) || x.path.localeCompare(y.path));
  const planFor = new Map(plans.flatMap((pl) => pl.sources.map((src) => [src, pl.path] as [string, string])));
  const fileCards = ordered.map((g) => {
    const pct = Math.round(g.tested * 100);
    const visible = g.units.filter((u) => showTested || !u.tested || c.selected.has(u.id));
    const slash = g.path.lastIndexOf('/');
    const selectedHere = g.units.filter((u) => c.selected.has(u.id)).length;
    return {
      key: g.path, name: g.path.slice(slash + 1), dir: slash > 0 ? g.path.slice(0, slash + 1) : '', pct: g.coverage != null ? `${g.coverage}% lines` : `${pct}% tested`, barW: `${Math.max(3, g.coverage != null ? g.coverage : pct)}%`, barC: cardBar(g.coverage != null ? g.coverage : pct),
      related: g.related.length ? `Tests: ${g.related.join(', ')}` : 'No related tests', relFg: g.related.length ? 'var(--e-text-3)' : 'var(--e-red-ink)',
      meta: `${g.loc} lines${g.importers ? ` · used by ${plural(g.importers, 'file')}` : ''} · suggested: ${testTypeById(g.suggested).label}`,
      proposed: planFor.get(g.path) || '', hasProposed: planFor.has(g.path), allOn: g.units.length > 0 && selectedHere === g.units.length, selLabel: `${selectedHere}/${g.units.length}`,
      fileCheckBg: g.units.length > 0 && selectedHere === g.units.length ? 'var(--e-accent)' : selectedHere ? 'var(--e-blue-soft)' : 'transparent',
      fileCheckBorder: selectedHere ? 'var(--e-accent)' : 'var(--e-line-2)', fileMark: g.units.length > 0 && selectedHere === g.units.length ? '✓' : selectedHere ? '–' : '',
      fileMarkFg: g.units.length > 0 && selectedHere === g.units.length ? 'var(--e-on-accent)' : 'var(--e-accent)',
      footer: planFor.has(g.path) ? `→ ${planFor.get(g.path)}` : `${g.loc} lines${g.importers ? ` · used by ${plural(g.importers, 'file')}` : ''} · suggested: ${testTypeById(g.suggested).label}`,
      onToggleFile: () => c.toggleFile(g.path), onFocus: () => c.focusFile(g.path),
      hiddenTested: g.units.length - visible.length, hasHidden: g.units.length > visible.length, noUnits: !g.units.length,
      units: visible.map((u) => {
        const on = c.selected.has(u.id);
        const lv = LEVEL[u.level];
        return {
          key: u.id, name: u.name, kind: KIND[u.kind], line: `:${u.line}`, on, mark: on ? '✓' : '', checkBg: on ? 'var(--e-accent)' : 'transparent', checkBorder: on ? 'var(--e-accent)' : 'var(--e-line-2)', rowBg: on ? 'var(--e-blue-soft)' : 'transparent',
          status: u.tested ? 'Tested' : 'Untested', statusFg: u.tested ? 'var(--e-green-ink)' : 'var(--e-red-ink)', statusBg: u.tested ? 'var(--e-green-soft)' : 'var(--e-red-soft)',
          level: lv.label, levelFg: lv.fg, levelBg: lv.bg, why: [u.reasons.join(' · '), u.evidence].filter(Boolean).join(' — '), effort: `≈${u.effort} min`, onToggle: () => c.toggleUnit(u.id),
        };
      }),
    };
  });
  const totalLoc = files.reduce((n, g) => n + Math.max(1, g.loc), 0) || 1;
  const strip = ordered.map((g) => {
    const v = g.coverage != null ? g.coverage : Math.round(g.tested * 100);
    return { key: g.path, grow: String(Math.max(1, Math.round((g.loc / totalLoc) * 100))), bg: cardBar(v), title: `${g.path} · ${g.coverage != null ? g.coverage + '% of lines' : v + '% of units tested'}`, onClick: () => c.focusFile(g.path) };
  });
  const modUnits = c.moduleUnits();
  const modSuggested = (() => {
    const counts = new Map<string, number>();
    for (const g of files) counts.set(g.suggested, (counts.get(g.suggested) || 0) + 1);
    const top = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
    return top ? testTypeById(top[0] as typeof c.prefs.type) : null;
  })();

  // Flight plan.
  const types = TEST_TYPES.map((t, i) => {
    const on = t.id === c.prefs.type;
    return { key: t.id, code: String(i + 1).padStart(2, '0'), label: t.label, hint: t.hint, bg: on ? 'linear-gradient(135deg,#1745E0,#3B78FF)' : 'var(--e-card)', fg: on ? '#FFFFFF' : 'var(--e-text)', sub: on ? 'rgba(255,255,255,.82)' : 'var(--e-text-3)', border: on ? 'transparent' : 'var(--e-line)', shadow: on ? '0 14px 28px -16px rgba(23,69,224,.9)' : 'none', onClick: () => c.setType(t.id) };
  });
  const doneAgents = new Set((c.result ? c.result.files : []).filter((x) => x.done && x.agent).map((x) => x.agent));
  const agentTiles = AGENTS.map((ag) => {
    const on = agents.includes(ag.id);
    const active = running && c.activeAgent === ag.id;
    const state = active ? 'running' : on && doneAgents.has(ag.id) && !running ? 'done' : 'idle';
    return {
      // robotColor: the colour of the specialist's flat stand-in (BOT_GLYPH in the page) where its robot cannot be drawn.
      key: ag.id, robot: ag.robot, robotColor: objectColor(ag.robot), label: ag.label, blurb: ag.blurb, on, recommended: type.agents.includes(ag.id), play: active || c.hoverAgent === ag.id, state,
      bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', border: active ? 'var(--e-accent)' : on ? 'rgba(59,120,255,.45)' : 'var(--e-line)', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text)', opacity: on ? '1' : '.72',
      onClick: () => c.toggleAgent(ag.id), onEnter: () => { c.hoverAgent = ag.id; c.changedNow(); }, onLeave: () => { if (c.hoverAgent === ag.id) { c.hoverAgent = ''; c.changedNow(); } },
    };
  });
  const options = OPTION_CHIPS.map((o) => {
    const on = !!c.prefs.options[o.id];
    return { key: o.id, label: o.label, hint: o.hint, bg: on ? 'var(--e-blue-soft)' : 'var(--e-card)', fg: on ? 'var(--e-blue-ink)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)', mark: on ? '✓' : '+', onClick: () => c.toggleOption(o.id) };
  });
  const autoFw = s ? frameworkFor(c.prefs.type, s) : 'vitest';
  const fwOptions = [{ key: 'auto', label: `Auto · ${frameworkById(autoFw).label}` }, ...FRAMEWORKS.filter((x) => !s || x.langs.includes(s.lang) || x.family !== 'unit').map((x) => ({ key: x.id, label: x.label }))];
  const targetsGoal = [70, 80, 90, 100].map((n) => ({ key: String(n), label: `${n}%`, ...pill(c.prefs.options.target === n), onClick: () => c.setOption('target', n) }));
  const planned = plans.map((pl) => ({ key: pl.path, path: pl.path, covers: `${pl.sources.length > 1 ? plural(pl.sources.length, 'file') : pl.sources[0] || ''} · ${plural(pl.units.length, 'unit')}`, exists: !!(p && p.files.some((x) => x.path === pl.path)) }));
  const targetFiles = new Set(targets.map((u) => u.file)).size;

  // Output.
  const r = c.result;
  const run = c.run;
  const active = r ? r.files.find((x) => x.path === c.activeFile) || r.files[0] : undefined;
  const missingPlanned = r ? c.planned.filter((pth) => !r.files.some((x) => x.path === pth && x.done)) : [];
  const ql = c.quality;
  const doneFiles = r ? r.files.filter((x) => x.done).length : 0;
  const rows = r ? planRows(r.plan) : [];
  // The run command is shown on its own (for every file), so the model's per-batch "Run:" lines are left out.
  const notesText = r ? r.notes.split('\n').filter((l) => !/^\s*[-*]\s*Run:/i.test(l)).join('\n').trim() : '';
  const labelOf = (id: string) => id.slice(id.indexOf('#') + 1);

  return {
    title: f ? f.label : 'TestPilot AI', blurb: f ? f.blurb : '', robot: f ? f.robot : 'bot-test-automator',
    // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
    heroIcon: f ? f.icon : '', robotColor: objectColor(f ? f.robot : 'bot-test-automator'),
    connLabel: conn || 'No model connected', connDot: conn ? 'var(--e-green)' : 'var(--e-amber)', hasFlash: !!c.flashText, flash: c.flashText,
    // band
    sources, fileInputRef: pv.fileInputRef, onFilesInput: pv.onFilesInput, pickBusy: pv.pickBusy, pickBusyText: pv.pickBusyText, hasPickError: pv.hasPickError, pickError: pv.pickError,
    projectName: p ? p.name : 'No project', projectMeta: p ? `${plural(p.files.length, 'file')}${a ? ` · analysed in ${a.ms} ms` : ''}` : '', stackChips,
    coverageRef: c.coverageRef, onCoverageInput: c.onCoverageInput, onImportCoverage: () => c.openCoverage(), hasCoverage: !!c.coverage, noCoverage: !c.coverage,
    coverageLabel: c.coverage ? `${c.coverage.name} · ${c.coverage.total}%` : '', onClearCoverage: () => c.clearCoverage(),
    hasTimeline: tl.length > 1, timeline: tl.map((x, i) => ({ key: i, label: `${x.pct}%`, title: new Date(x.at).toLocaleString() })),
    modules, moduleViews, moduleTable: c.moduleView !== 'cards', moduleCards: c.moduleView === 'cards', showModuleFilter: !!a && a.modules.length > 10, moduleFilter: c.moduleFilter, onModuleFilter: (e: { target: { value: string } }) => { c.moduleFilter = e.target.value; c.changedNow(); },
    stats,
    // targets
    moduleTitle: c.moduleLabel(), moduleMeta: mod ? `${plural(mod.files.length, 'source file')} · ${plural(modUnits.length, 'unit')} · ${modUnits.filter((u) => !u.tested).length} untested` : '',
    modulePct: mod && mod.units ? `${Math.round((100 * mod.tested) / mod.units)}%` : '—', moduleHigh: mod && mod.high ? `${mod.high} high-priority gaps` : 'No high-priority gaps', moduleHighFg: mod && mod.high ? '#B42318' : '#0E7A4E',
    strip, hasStrip: strip.length > 1, fileCards, hasFiles: fileCards.length > 0, noFiles: !!a && !fileCards.length,
    selCount: targets.length, selLabel: targets.length ? `${plural(targets.length, 'target')} in ${plural(targetFiles, 'file')}` : 'No targets selected',
    onSelectUntested: () => c.selectUntested(), onSelectNone: () => c.selectNone(),
    showTestedLabel: showTested ? 'Hide tested' : 'Show tested', onToggleTested: () => { c.prefs.showTested = !showTested; c.savePrefs(); },
    hasSuggestion: !!modSuggested && modSuggested.id !== c.prefs.type, suggestionLabel: modSuggested ? `Suggested here: ${modSuggested.label}` : '', onSuggestion: () => { if (modSuggested) c.setType(modSuggested.id); },
    // flight plan
    types, typeGuide: type.guide, agentTiles, agentsLabel: `${plural(agents.length, 'specialist')} on this run`, options,
    fwOptions, framework: c.prefs.framework, onFramework: (e: { target: { value: string } }) => { c.prefs.framework = e.target.value as FrameworkId | 'auto'; c.savePrefs(); },
    locations: LOCATIONS.map((l) => ({ key: l, label: l === 'convention' && s ? `Project convention · ${locationLabel(s.convention, s.testRoot)}` : locationLabel(l, s ? s.testRoot : 'tests') })),
    location: c.prefs.options.location, onLocation: (e: { target: { value: string } }) => c.setOption('location', e.target.value as Location),
    isCustom: c.prefs.options.location === 'custom', customDir: c.prefs.options.customDir, onCustomDir: (e: { target: { value: string } }) => c.setOption('customDir', e.target.value),
    targetsGoal, focus: c.focus, onFocus: (e: { target: { value: string } }) => { c.focus = e.target.value; c.changedNow(); },
    costLimit: c.costLimit, onCostLimit: (e: { target: { value: string } }) => { c.costLimit = e.target.value; c.changedNow(); },
    planned, hasPlanned: planned.length > 0, tokensLabel: req ? `≈${fmtTokens(req.tokens)} tokens of context · ${plural(callCount(c, plans), 'model call')}` : '', trimmed: req && req.trimmed.length ? `Shortened to fit: ${req.trimmed.join(', ')}` : '', hasTrimmed: !!(req && req.trimmed.length),
    // run bar
    runSummary: targets.length ? `${plural(targets.length, 'target')} → ${plural(plans.length, 'test file')} · ${type.label} · ${fw.label} · ${plural(agents.length, 'specialist')}` : 'Pick targets above to plan a run',
    canGenerate: targets.length > 0 && !busy, cannotGenerate: !(targets.length > 0 && !busy), idle: !running, running, onGenerate: () => c.generate(), onStop: () => c.stop(), status: c.status,
    generateLabel: r && r.files.length ? 'Generate again' : 'Generate tests',
    // output
    // The coverage robot of the empty output stands for no tool: its flat stand-in is BOT_GLYPH (in the page) in its colour.
    coverageBotColor: objectColor('bot-coverage-bot'),
    hasRun: !!r, noRun: !r, progress: c.planned.length ? `${doneFiles} of ${c.planned.length} files` : '', progressW: `${c.planned.length ? Math.round((100 * Math.min(doneFiles, c.planned.length)) / c.planned.length) : 0}%`,
    tabs: (r ? r.files : []).map((x) => {
      const on = active && x.path === active.path;
      const writing = running && !x.done;
      return { key: x.path, label: x.path.slice(x.path.lastIndexOf('/') + 1), title: x.path, agent: x.agent ? (AGENTS.find((ag) => ag.id === x.agent) || { label: '' }).label : '', hasAgent: !!x.agent,
        dot: writing ? 'var(--e-accent)' : x.done ? 'var(--e-green)' : '#E5484D', blink: writing ? 'x-blink 1s infinite' : 'none', ...pill(!!on), onClick: () => { c.activeFile = x.path; c.changedNow(); } };
    }),
    hasActive: !!active, activeCode: active ? active.code : '', activeLang: active ? active.fence || active.path : '', activePath: active ? active.path : '', activeName: active ? active.path.slice(active.path.lastIndexOf('/') + 1) : '',
    activeExisting: !!(active && c.proj.project && c.proj.project.files.some((f) => f.path === active.path)),
    onCompareExisting: () => { const ex = active && c.proj.project ? c.proj.project.files.find((f) => f.path === active.path) : undefined; if (!active || !ex) return; localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: ex.text, right: active.code, leftName: `${active.path} (existing)`, rightName: `${active.path} (generated)`, at: Date.now() })); openTool('compare'); },
    activeNote: active && !active.done ? (running ? 'Writing…' : 'Cut off before the end') : '', hasActiveNote: !!(active && !active.done),
    waiting: running && !(r && r.files.length), hasPlan: !!(r && r.plan), plan: r ? r.plan : '', planCount: rows.length ? plural(rows.length, 'test case') : '', hasNotes: !!(r && notesText), notes: notesText,
    unformatted: !running && !!r && !r.files.length && !!c.raw.trim(), rawText: c.raw,
    emptyAnswer: !running && !!r && !r.files.length && !c.raw.trim() && !c.error && !c.notConnected,
    runMeta: run && run.model ? [run.model, run.ms ? (run.ms / 1000).toFixed(1) + 's' : '', run.cost != null ? '$' + run.cost.toFixed(4) : '', run.revisions ? plural(run.revisions, 'revision') : ''].filter(Boolean).join(' · ') : '',
    runCommand: c.runCommand(), hasRunCommand: !!c.runCommand() && !running,
    hasQuality: !!ql && !running && !!(r && r.files.length), score: ql ? String(ql.score) : '', scoreColor: ql ? cardBar(ql.score) : 'var(--e-text)',
    qualityStats: ql ? `${plural(ql.tests, 'test')} · ${plural(ql.assertions, 'assertion')} · ${ql.perTest} per test` : '',
    parts: ql ? ql.parts.map((x) => ({ key: x.label, label: x.label, value: `${x.value}`, w: `${Math.max(2, x.value)}%`, c: cardBar(x.value), note: x.note, weight: `×${x.weight}` })) : [],
    issues: ql ? ql.issues.map((x, i) => ({ key: i, level: x.level === 'error' ? 'Error' : x.level === 'warn' ? 'Warning' : 'Note', fg: x.level === 'error' ? '#B42318' : x.level === 'warn' ? 'var(--e-amber-ink)' : 'var(--e-text-3)', bg: x.level === 'error' ? '#FEE4E2' : x.level === 'warn' ? 'var(--e-amber-soft)' : 'var(--e-chip)', where: `${x.file.slice(x.file.lastIndexOf('/') + 1)}:${x.line}`, text: x.text, fix: x.fix, onClick: () => { c.activeFile = x.file; c.changedNow(); } })) : [],
    hasIssues: !!ql && ql.issues.length > 0, noIssues: !!ql && !ql.issues.length, recommendations: ql ? ql.recommendations.map((x, i) => ({ key: i, text: x })) : [],
    covered: ql ? ql.covered.map((id) => ({ key: id, label: labelOf(id) })) : [], missed: ql ? ql.missed.map((id) => ({ key: id, label: labelOf(id) })) : [], hasMissed: !!ql && ql.missed.length > 0 && !running,
    coveredLabel: ql ? `${ql.covered.length} of ${ql.covered.length + ql.missed.length} targets referenced` : '',
    onCoverMissed: () => c.revise('missed'), hasMissing: !running && !!r && missingPlanned.length > 0, missingLabel: `Write the missing files (${missingPlanned.length})`, onWriteMissing: () => c.revise('missing'),
    refineText: c.refineText, canRefine: !!r && (r.files.length > 0 || !!c.raw.trim()), onRefineText: (e: { target: { value: string } }) => { c.refineText = e.target.value; c.changedNow(); }, onRefineKey: (e: KeyboardEvent) => { if (e.key === 'Enter') c.revise('refine'); }, onRefine: () => c.revise('refine'),
    canSave: !!r && r.files.some((x) => x.code.trim()) && !busy, saving: c.busy === 'save', canFolder: pv.canFolder, isSandbox: kind === 'sandbox',
    onZip: () => c.downloadZip(), onFolder: () => c.writeFolder(), onSandbox: () => c.sandbox(), onSession: () => c.addToSession(), onSendToCoding: () => c.sendToCoding(), onCopyAll: () => c.copyAll(),
    overwriteLabel: c.prefs.overwrite ? 'Overwrite existing: on' : 'Overwrite existing: off', onOverwrite: () => { c.prefs.overwrite = !c.prefs.overwrite; c.savePrefs(); },
    saveReport: c.saveReport.map((x) => ({ key: x.path, path: x.path, status: x.status, detail: x.detail, fg: x.status === 'written' ? 'var(--e-green-ink)' : x.status === 'skipped' ? 'var(--e-amber-ink)' : 'var(--e-red-ink)' })), hasSaveReport: c.saveReport.length > 0,
    // history
    history: c.history.slice(0, 8).map((e) => ({ key: e.id, title: e.title, meta: [e.data ? frameworkById(e.data.framework).label : '', e.data ? plural(e.data.result.files.length, 'file') : '', ago(e.at), e.data && e.data.project !== (p && p.name) ? e.data.project : ''].filter(Boolean).join(' · '), onClick: () => c.restore(e) })),
    hasHistory: c.history.length > 0,
    // errors and connection
    hasError: !!c.error, error: c.error, notConnected: c.notConnected, onTestMode: () => { enableTestMode(); c.notConnected = false; c.changedNow(); },
  };
}
