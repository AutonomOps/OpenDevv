/**
 * extras/flowiq/view.ts
 *
 * flowView(): FlowIQController state → flat values for "Extras - Flow IQ.dc.html". Kept apart from the controller
 * so the controller holds behaviour only. Styling decisions that depend on state (selected cards, toggles, severity
 * colours) are made here and passed to the template as plain strings.
 */
import { connectionLabel, enableTestMode } from '../ai';
import { featureById } from '../registry';
import { objectColor } from '../../../runtime/src/shared/flat3d';
import { ago } from '../state';
import { DIAGRAM_TYPES } from './diagrams';
import { DIALECTS, isSqlDialect, type Dialect, type DiagramDeck, type FlowIQController, type SchemaDeck } from './controller';
import { lintSchema, type Severity } from './schema/lint';
import { LOGICAL_TYPES, schemaStats, type OnDelete, type Table } from './schema/model';
import { SCHEMA_TEMPLATES } from './schema/templates';

const SEV: Record<Severity, { bg: string; fg: string; label: string }> = {
  high: { bg: 'var(--e-red-soft)', fg: 'var(--e-red-ink)', label: 'High' },
  medium: { bg: 'var(--e-amber-soft)', fg: 'var(--e-amber-ink)', label: 'Medium' },
  low: { bg: 'var(--e-blue-soft)', fg: 'var(--e-blue-ink)', label: 'Low' },
};

const toggle = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'transparent', fg: on ? 'var(--e-card)' : 'var(--e-text-3)', border: on ? 'var(--e-text)' : 'var(--e-line-2)' });
const tabPill = (on: boolean) => ({ bg: on ? '#FFFFFF' : 'transparent', fg: on ? '#0A1222' : 'rgba(230,236,247,.72)' });

const QUERY_SUGGESTIONS = ['Top 10 customers by revenue in the last 90 days', 'Rows created per day this month', 'Records with no related rows (orphans)', 'Monthly totals with month-over-month change'];

function withProject(label: string, name?: string): string {
  // Multi-file SQL imports already name their project.
  return name && !label.startsWith(name + ' (') ? `${name} · ${label}` : label;
}

export function flowView(c: FlowIQController) {
  const f = featureById('flowiq');
  const t = c.type;
  const conn = connectionLabel();
  const doc = c.docs[c.tab];
  const s = c.schema;
  const lint = s ? lintSchema(s) : { findings: [], score: 100, grade: 'A' };
  const issuesBy = new Map<string, Severity>();
  lint.findings.forEach((x) => { if (!issuesBy.has(x.table) || x.severity === 'high') issuesBy.set(x.table, x.severity); });
  const stats = s ? schemaStats(s) : { tables: 0, columns: 0, relations: 0 };
  const hasResult = c.isSchema ? !!s : !!doc;
  const prompt = c.prompts[c.tab] || '';
  const deck = c.deck();
  const versions = c.history.filter((h) => h.data.tab === c.tab).slice(0, 10);
  const table = c.table;

  return {
    title: f ? f.label : 'Flow IQ',
    blurb: f ? f.blurb : '',
    robot: f ? f.robot : 'bot-system-designer',
    // The robot's flat stand-in where the page cannot draw it (Mascot's children): this tool's icon in the robot's colour.
    heroIcon: f ? f.icon : '',
    robotColor: objectColor(f ? f.robot : 'bot-system-designer'),
    connLabel: conn || 'No model connected',
    connDot: conn ? 'var(--e-green)' : 'var(--e-amber)',

    /* type band */
    types: DIAGRAM_TYPES.map((d, i) => {
      const on = d.id === c.tab;
      return {
        key: d.id, label: d.label, short: d.short, hint: d.blurb, icon: d.icon, num: String(i + 1).padStart(2, '0'), on,
        cardBg: on ? '#FFFFFF' : 'rgba(255,255,255,.09)', cardFg: on ? '#0A2A9E' : '#FFFFFF', cardBorder: on ? '#FFFFFF' : 'rgba(255,255,255,.18)',
        cardShadow: on ? '0 18px 36px -16px rgba(4,12,48,.85)' : 'none', iconBg: on ? '#EAF1FF' : 'rgba(255,255,255,.12)', iconFg: on ? '#1745E0' : '#DCE6FF',
        hintFg: on ? '#4A5465' : 'rgba(220,230,255,.78)', hasDoc: d.id === 'db-schema' ? !!s : !!c.docs[d.id],
        onClick: () => c.setTab(d.id),
      };
    }),
    activeKey: c.tab,
    typeLabel: t.label,
    typeBlurb: t.blurb,
    typeCount: `${DIAGRAM_TYPES.length} design surfaces`,
    isSchema: c.isSchema,
    isDiagram: !c.isSchema,

    /* canvas */
    canvasCode: c.canvasCode,
    canvasLive: c.isLive,
    hasCanvas: !!c.canvasCode,
    canvasEmpty: !c.canvasCode && !c.isLive,
    canvasWaiting: c.isLive && !c.liveCode,
    canvasTitle: c.isSchema ? (s ? s.name : 'Schema') : c.isLive ? 'Drawing…' : doc ? doc.title : t.label,
    canvasMeta: c.isSchema ? (s ? `${stats.tables} tables · ${stats.relations} relations · ${withProject(c.schemaSource, c.schemaProject?.name)}` : '') : doc && !c.isLive ? [doc.model === 'edited' ? 'edited by hand' : doc.model, ago(doc.at)].filter(Boolean).join(' · ') : '',
    onRendered: (svg: string) => { c.svg = svg; },

    /* dock */
    prompt,
    onPrompt: (e: { target: { value: string } }) => { c.prompts[c.tab] = e.target.value; c.changedNow(); },
    onPromptKey: (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); c.run(); } },
    placeholder: c.refine && hasResult
      ? (c.isSchema ? 'Change the schema, e.g. "add soft deletes and a coupons table"' : 'Change the diagram, e.g. "add a retry path when the payment fails"')
      : c.isSchema ? 'Describe the domain, e.g. "a marketplace with sellers, listings, orders and payouts"' : `Describe it, e.g. ${t.examples[0] || ''}`,
    showModes: hasResult,
    modeNewBg: toggle(!c.refine).bg, modeNewFg: toggle(!c.refine).fg,
    modeRefineBg: toggle(c.refine).bg, modeRefineFg: toggle(c.refine).fg,
    onModeNew: () => { c.refine = false; c.changedNow(); },
    onModeRefine: () => { c.refine = true; c.changedNow(); },
    runLabel: c.isSchema ? (c.refine && s ? 'Update schema' : 'Design schema') : c.refine && doc ? 'Redraw' : 'Draw',
    onRun: () => c.run(),
    onStop: () => c.stop(),
    busy: c.busy,
    idle: !c.busy,
    status: c.status,
    useCode: c.useCode,
    codeBg: c.useCode ? 'var(--e-blue-soft)' : 'var(--e-card)',
    codeFg: c.useCode ? 'var(--e-blue-ink)' : 'var(--e-text-2)',
    onToggleCode: () => c.toggleUseCode(),
    filesLabel: c.useCode ? (c.proj.selected.size ? `${c.proj.selected.size} file${c.proj.selected.size > 1 ? 's' : ''} from ${c.proj.project ? c.proj.project.name : 'project'}` : 'Pick files') : 'Use code',
    filesOpen: c.filesOpen,
    onToggleFiles: () => { c.filesOpen = !c.filesOpen; if (c.filesOpen && !c.proj.project) c.proj.load('sample', true); c.changedNow(); },
    picker: c.proj.view(),
    hasExamples: !prompt && !c.busy && !(c.refine && hasResult),
    examples: t.examples.map((ex, i) => ({ key: i, label: ex.length > 70 ? ex.slice(0, 68) + '…' : ex, onClick: () => { c.prompts[c.tab] = ex; c.refine = false; c.changedNow(); } })),

    /* messages */
    hasError: !!c.error,
    error: c.error,
    canFix: !c.isSchema && !!c.error && !!(c.drafts[c.tab] || doc),
    onFix: () => c.generateDiagram('fix'),
    notConnected: c.notConnected,
    onTestMode: () => { enableTestMode(); c.notConnected = false; c.changedNow(); },
    hasFlash: !!c.flash,
    flash: c.flash,

    /* export menu */
    exportOpen: c.exportOpen,
    onToggleExport: () => { c.exportOpen = !c.exportOpen; c.changedNow(); },
    canExport: !!c.canvasCode,
    onExportSvg: () => c.exportSvg(),
    onExportPng: () => c.exportPng(),
    onExportMd: () => c.exportMarkdown(),
    onCompareDDL: () => c.compareVersions(),
    canCompareDDL: !!c.schema && c.history.some((h) => h.data.schema && JSON.stringify(h.data.schema) !== JSON.stringify(c.schema)),
    onCopySource: () => { c.exportOpen = false; c.copyText(c.canvasCode, 'Mermaid source copied'); },

    ...(c.isSchema ? schemaPart(c, lint, issuesBy, stats, table) : diagramPart(c)),

    /* shared deck */
    deckCode: deck.code,
    deckLang: deck.lang,
    deckFile: deck.file,
    hasDeckCode: !!deck.code,

    /* versions */
    versions: versions.map((h, i) => ({ key: h.id, title: withProject(h.title.replace(/^[^:]+:\s*/, ''), h.data.sourceProject?.name), when: ago(h.at), n: `v${versions.length - i}`, onClick: () => c.restore(h) })),
    // A new OpenAPI handoff leaves the canvas empty until the first draw.
    hasVersions: versions.length > 1 || (!hasResult && versions.length === 1),
  };
}

function schemaPart(c: FlowIQController, lint: ReturnType<typeof lintSchema>, issuesBy: Map<string, Severity>, stats: { tables: number; columns: number; relations: number }, table: Table | undefined) {
  const s = c.schema;
  const deckTabs: { id: SchemaDeck; label: string }[] = [
    { id: 'code', label: 'Schema code' }, { id: 'crud', label: 'CRUD' }, { id: 'types', label: 'Types + Zod' },
    { id: 'query', label: 'Ask for a query' }, { id: 'lint', label: `Review · ${lint.findings.length}` }, { id: 'json', label: 'Model JSON' },
  ];
  // Foreign keys may point at any primary or unique column.
  const refOptions = [{ key: '', label: 'No reference' }, ...(s ? s.tables.flatMap((t) => t.columns.filter((col) => col.pk || col.unique).map((col) => ({ key: `${t.name}.${col.name}`, label: `\u2192 ${t.name}.${col.name}` }))) : [])];
  const deleteOptions: { key: OnDelete | ''; label: string }[] = [{ key: '', label: 'on delete: —' }, { key: 'cascade', label: 'cascade' }, { key: 'set null', label: 'set null' }, { key: 'restrict', label: 'restrict' }, { key: 'no action', label: 'no action' }];
  const tName = table ? table.name : '';
  const scoreColor = lint.score >= 85 ? 'var(--e-green-ink)' : lint.score >= 65 ? 'var(--e-amber-ink)' : 'var(--e-red-ink)';
  return {
    schemaName: s ? s.name : '',
    schemaSourceLabel: c.schemaSource,
    schemaStats: `${stats.tables} tables · ${stats.columns} columns · ${stats.relations} relations`,
    hasSchemaNotes: c.schemaNotes.length > 0,
    schemaNotes: c.schemaNotes.map((n, i) => ({ key: i, text: n })),
    hasImportNotes: c.importNotes.length > 0,
    importNotes: c.importNotes.map((n, i) => ({ key: i, text: n })),
    templatesOpen: c.templatesOpen,
    onToggleTemplates: () => { c.templatesOpen = !c.templatesOpen; c.changedNow(); },
    templates: SCHEMA_TEMPLATES.map((tp) => ({ key: tp.id, label: tp.label, blurb: tp.blurb, onClick: () => c.loadTemplate(tp.id) })),
    sqlInputRef: c.sqlInput,
    onSqlFile: c.onSqlFile,
    onPickSql: () => c.sqlInput.current && c.sqlInput.current.click(),
    onImportProject: () => c.importFromProject(),
    onAddTable: () => c.addTable(),
    lintScore: String(lint.score),
    lintGrade: lint.grade,
    lintColor: scoreColor,
    lintCount: lint.findings.length ? `${lint.findings.length} finding${lint.findings.length > 1 ? 's' : ''}` : 'no findings',
    onShowLint: () => { c.schemaDeck = 'lint'; c.changedNow(); },
    tableChips: (s ? s.tables : []).map((t) => {
      const on = t.name === c.selTable;
      const sev = issuesBy.get(t.name);
      return { key: t.name, name: t.name, cols: String(t.columns.length), on, bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text)', border: on ? 'var(--e-text)' : 'var(--e-line)', dot: sev ? SEV[sev].fg : 'var(--e-green)', onClick: () => { c.selTable = t.name; c.changedNow(); } };
    }),
    hasTable: !!table,
    tName,
    onTName: (e: { target: { value: string } }) => c.renameTable(e.target.value),
    onDeleteTable: () => c.deleteTable(),
    onAddColumn: () => c.edit((x) => c.ops.addColumn(x, tName)),
    colRows: (table ? table.columns : []).map((col, i) => {
      const set = (patch: Parameters<FlowIQController['ops']['updateColumn']>[3]) => c.edit((x) => c.ops.updateColumn(x, tName, i, patch));
      const pk = toggle(!!col.pk);
      const nul = toggle(!!col.nullable);
      const uq = toggle(!!col.unique);
      return {
        key: i + ':' + col.name, name: col.name, type: col.type, def: col.default || '', ref: col.ref ? `${col.ref.table}.${col.ref.column}` : '', onDel: col.ref?.onDelete || '', hasRef: !!col.ref,
        pkBg: pk.bg, pkFg: pk.fg, pkBorder: pk.border, nulBg: nul.bg, nulFg: nul.fg, nulBorder: nul.border, uqBg: uq.bg, uqFg: uq.fg, uqBorder: uq.border,
        onName: (e: { target: { value: string } }) => set({ name: e.target.value }),
        onType: (e: { target: { value: string } }) => set({ type: e.target.value }),
        onDefault: (e: { target: { value: string } }) => set({ default: e.target.value }),
        onRef: (e: { target: { value: string } }) => set({ ref: e.target.value }),
        onOnDelete: (e: { target: { value: string } }) => set({ onDelete: e.target.value as OnDelete | '' }),
        onTogglePk: () => set({ pk: !col.pk }),
        onToggleNull: () => set({ nullable: !col.nullable }),
        onToggleUnique: () => set({ unique: !col.unique }),
        onRemove: () => c.edit((x) => c.ops.deleteColumn(x, tName, i)),
        onUp: () => c.edit((x) => c.ops.moveColumn(x, tName, i, -1)),
        onDown: () => c.edit((x) => c.ops.moveColumn(x, tName, i, 1)),
      };
    }),
    refOptions,
    deleteOptions,
    typeOptions: [...LOGICAL_TYPES.filter((x) => !/^(varchar|char|decimal|enum|vector)$/.test(x)), 'varchar(255)', 'char(2)', 'decimal(12,2)', 'enum(draft,active,archived)', 'vector(1536)'].map((x) => ({ key: x })),
    deckTabs: deckTabs.map((d) => ({ key: d.id, label: d.label, ...tabPill(d.id === c.schemaDeck), onClick: () => { c.schemaDeck = d.id; c.changedNow(); } })),
    showDialects: c.schemaDeck === 'code' || c.schemaDeck === 'query' || c.schemaDeck === 'crud',
    dialects: DIALECTS.filter((d) => c.schemaDeck !== 'crud' || isSqlDialect(d.id)).map((d) => {
      const on = d.id === c.dialect;
      return { key: d.id, label: d.label, bg: on ? '#2F6BFF' : 'rgba(255,255,255,.06)', fg: on ? '#FFFFFF' : 'rgba(230,236,247,.8)', border: on ? '#4C84FF' : 'rgba(255,255,255,.1)', onClick: () => c.setDialect(d.id as Dialect) };
    }),
    deckIsCode: c.schemaDeck !== 'query' && c.schemaDeck !== 'lint',
    needsTable: (c.schemaDeck === 'crud' || c.schemaDeck === 'types') && !table,
    isQuery: c.schemaDeck === 'query',
    queryText: c.queryText,
    onQueryText: (e: { target: { value: string } }) => { c.queryText = e.target.value; c.changedNow(); },
    onQueryKey: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); c.runQuery(); } },
    onRunQuery: () => c.runQuery(),
    queryBusy: c.queryBusy,
    queryIdle: !c.queryBusy,
    hasQueryOut: !!c.queryOut,
    queryOut: c.queryOut,
    querySuggestions: QUERY_SUGGESTIONS.map((q, i) => ({ key: i, label: q, onClick: () => { c.queryText = q; c.runQuery(); } })),
    isLint: c.schemaDeck === 'lint',
    lintClean: lint.findings.length === 0,
    findings: lint.findings.map((x) => ({
      key: x.id, sev: SEV[x.severity].label, sevBg: SEV[x.severity].bg, sevFg: SEV[x.severity].fg, title: x.title, where: x.column ? `${x.table}.${x.column}` : x.table, detail: x.detail, fix: x.fix,
      canFix: /^(Foreign key without an index|Link table allows duplicates|Money stored as floating point)$/.test(x.title),
      onFix: () => c.applyFix(x.table, x.title, x.column),
      onOpen: () => { if (c.schema && c.schema.tables.some((t) => t.name === x.table)) { c.selTable = x.table; c.changedNow(); } },
    })),
  };
}

function diagramPart(c: FlowIQController) {
  const doc = c.docs[c.tab];
  const a = c.type.artefact;
  const tabs: { id: DiagramDeck; label: string; show: boolean }[] = [
    { id: 'source', label: 'Mermaid source', show: true },
    { id: 'artefact', label: a ? a.label : 'Artefact', show: !!a },
    { id: 'notes', label: `Notes${doc && doc.notes.length ? ' · ' + doc.notes.length : ''}`, show: true },
  ];
  const draft = c.drafts[c.tab] ?? (doc ? doc.mermaid : '');
  return {
    dDeckTabs: tabs.filter((x) => x.show).map((x) => ({ key: x.id, label: x.label, ...tabPill(x.id === c.diagramDeck), onClick: () => { c.diagramDeck = x.id; c.changedNow(); } })),
    hasDoc: !!doc,
    isSource: c.diagramDeck === 'source' || (c.diagramDeck === 'artefact' && !a),
    draft,
    onDraft: (e: { target: { value: string } }) => { c.drafts[c.tab] = e.target.value; c.changedNow(); },
    draftDirty: !!doc && draft !== doc.mermaid,
    onApplyDraft: () => c.applyDraft(),
    onResetDraft: () => { if (doc) { c.drafts[c.tab] = doc.mermaid; c.changedNow(); } },
    isArtefact: c.diagramDeck === 'artefact' && !!a,
    artefactLabel: a ? a.label : '',
    hasArtefact: !!(doc && doc.artefact),
    isNotes: c.diagramDeck === 'notes',
    notes: (doc ? doc.notes : []).map((n, i) => ({ key: i, text: n })),
    hasNotes: !!(doc && doc.notes.length),
  };
}
