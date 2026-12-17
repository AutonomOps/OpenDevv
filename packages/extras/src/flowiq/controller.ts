/**
 * extras/flowiq/controller.ts
 *
 * FlowIQController: state and actions behind "Extras - Flow IQ.dc.html".
 *
 *   DB Schema Designer  a structured model (schema/*). Templates, .sql import and AI design all produce the model;
 *                       the ER diagram, DDL for five SQL databases, MongoDB, Prisma, Drizzle, CRUD, row types and
 *                       the design review are computed from it locally. The AI also answers questions as queries.
 *   Seven diagram types the model writes Mermaid plus an artefact; the answer streams and the canvas redraws as
 *                       complete lines arrive. "Refine" sends the current diagram with a change request; "Fix with
 *                       AI" sends a render error back. Every result is a version that can be restored.
 *
 * All model calls go through the OpenDevv connection (ai.ts / stream.ts). view.ts turns this state into template
 * values.
 */
import { askJSON, NotConnectedError } from '../ai';
import { svgToPng, slug } from '../exporters';
import { ProjectState } from '../project';
import { copyText, downloadText, loadHistory, loadPrefs, openTool, pushHistory, savePrefs, syncUrlTab, type HistoryEntry } from '../state';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { askStream } from '../stream';
import { filesBlock } from '../studio/types';
import { DIAGRAM_TYPES, typeById, type DiagramType } from './diagrams';
import { layoutContract, parseDiagram, unquoteSequence } from './parse';
import { crudSql, placeholder, rowTypes } from './schema/crud';
import { sqlDDL, type SqlDialect } from './schema/dialects';
import * as E from './schema/edit';
import { importSql } from './schema/importSql';
import { lintSchema } from './schema/lint';
import { normalizeSchema, schemaToMermaid, type Schema, type Table } from './schema/model';
import { drizzle, mongoDB, prisma } from './schema/orm';
import { SCHEMA_TEMPLATES } from './schema/templates';

import { DIALECTS, isSqlDialect, SCHEMA_SHAPE, SCHEMA_SYSTEM, type Dialect, type DiagramDeck, type DiagramDoc, type SchemaDeck, type Version } from './types';

export { DIALECTS, isSqlDialect };
export type { Dialect, DiagramDeck, DiagramDoc, SchemaDeck, Version };

const FEATURE = 'flowiq';

function projectRef(project: Version['sourceProject'] | null): Version['sourceProject'] {
  return project ? { kind: project.kind, name: project.name } : undefined;
}

export class FlowIQController {
  tab: string;
  readonly proj: ProjectState;
  prompts: Record<string, string> = {};
  /** Dock mode: false = new diagram, true = change the current one. */
  refine = false;
  useCode = false;
  docs: Record<string, DiagramDoc | undefined> = {};
  drafts: Record<string, string> = {};
  /** Diagram source while an answer streams (complete lines only) and the type it belongs to. */
  liveCode = '';
  streamTab = '';
  schema: Schema | null = null;
  schemaSource = '';
  schemaProject?: Version['sourceProject'];
  private readonly diagramProjects: Record<string, Version['sourceProject']> = {};
  schemaNotes: string[] = [];
  schemaAt = 0;
  /** ER diagram of the schema, updated a moment after edits stop. */
  erCode = '';
  dialect: Dialect = 'postgres';
  schemaDeck: SchemaDeck = 'code';
  diagramDeck: DiagramDeck = 'source';
  selTable = '';
  queryText = '';
  queryOut = '';
  queryBusy = false;
  importNotes: string[] = [];
  busy = false;
  status = '';
  error = '';
  notConnected = false;
  flash = '';
  svg = '';
  templatesOpen = false;
  filesOpen = false;
  exportOpen = false;
  history: HistoryEntry<Version>[];
  readonly sqlInput: { current: HTMLInputElement | null };
  /** The pure schema edit operations, for the view's row handlers. */
  readonly ops = E;
  startedAt = 0;
  private abort: AbortController | null = null;
  private erTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private lastLive = 0;

  constructor(private changed: () => void, React: { createRef: () => { current: any } }, initialTab?: string) {
    this.proj = new ProjectState(() => this.changed(), React);
    this.sqlInput = React.createRef();
    const prefs = loadPrefs(FEATURE, { tab: 'db-schema', dialect: 'postgres' as Dialect, useCode: false });
    this.tab = DIAGRAM_TYPES.some((t) => t.id === initialTab) ? (initialTab as string) : DIAGRAM_TYPES.some((t) => t.id === prefs.tab) ? prefs.tab : 'db-schema';
    this.dialect = DIALECTS.some((d) => d.id === prefs.dialect) ? prefs.dialect : 'postgres';
    this.useCode = !!prefs.useCode;
    this.history = loadHistory<Version>(FEATURE);
    // Restore the newest result of every type, so the page reopens where the user left it.
    for (const h of [...this.history].reverse()) {
      if (h.data.schema) { this.schema = h.data.schema; this.schemaSource = h.data.source || 'Saved'; this.schemaAt = h.at; this.schemaProject = projectRef(h.data.sourceProject); }
      else if (h.data.doc) this.setDiagram(h.data.tab, { ...h.data.doc, mermaid: unquoteSequence(h.data.doc.mermaid) }, h.data.sourceProject);
    }
    if (!this.schema) this.loadTemplate('ecommerce', false);
    this.erCode = this.schema ? schemaToMermaid(this.schema) : '';
    this.selTable = this.schema?.tables[0]?.name || '';
    this.refine = this.tab === 'db-schema' ? false : !!this.docs[this.tab];
    if (this.useCode) this.proj.load('sample', false);
  }

  get type(): DiagramType {
    return typeById(this.tab);
  }
  get isSchema(): boolean {
    return this.tab === 'db-schema';
  }
  get table(): Table | undefined {
    return this.schema?.tables.find((t) => t.name === this.selTable);
  }
  /** What the canvas shows: the ER diagram, the streaming draft, or the finished diagram. */
  get canvasCode(): string {
    if (this.isSchema) return this.erCode;
    if (this.busy && this.streamTab === this.tab) return this.liveCode;
    return this.docs[this.tab]?.mermaid || '';
  }
  get isLive(): boolean {
    return this.busy && this.streamTab === this.tab && !this.isSchema;
  }

  private savePrefs(): void {
    savePrefs(FEATURE, { tab: this.tab, dialect: this.dialect, useCode: this.useCode });
  }

  /** Re-renders the page after a view-level change (typing, toggles). */
  changedNow(): void {
    this.changed();
  }

  flashMsg(text: string): void {
    this.flash = text;
    this.changed();
    setTimeout(() => { if (this.flash === text) { this.flash = ''; this.changed(); } }, 2200);
  }

  setTab(id: string): void {
    if (id === this.tab) return;
    this.tab = id;
    syncUrlTab(id);
    this.error = '';
    this.exportOpen = false;
    this.templatesOpen = false;
    this.refine = id !== 'db-schema' && !!this.docs[id];
    this.savePrefs();
    this.changed();
  }

  setDialect(d: Dialect): void {
    this.dialect = d;
    if (this.schemaDeck === 'crud' && !isSqlDialect(d)) this.schemaDeck = 'types';
    this.savePrefs();
    this.changed();
  }

  toggleUseCode(): void {
    this.useCode = !this.useCode;
    if (this.useCode && !this.proj.project) this.proj.load('sample', true);
    this.savePrefs();
    this.changed();
  }

  /* ───────────── model calls ───────────── */

  private begin(status: string): void {
    this.busy = true;
    this.status = status;
    this.error = '';
    this.notConnected = false;
    this.abort = new AbortController();
    this.startedAt = Date.now();
    this.changed();
  }

  private fail(e: unknown): void {
    const msg = String((e && (e as Error).message) || e);
    if (e instanceof NotConnectedError || (e && (e as { notConnected?: boolean }).notConnected)) this.notConnected = true;
    else if (!/stopped|aborted/i.test(msg)) this.error = msg;
  }

  private end(): void {
    this.busy = false;
    this.status = '';
    this.abort = null;
    this.liveCode = '';
    this.changed();
  }

  stop(): void {
    this.abort?.abort();
  }

  /** The dock's main button: new or refine, for the current type. */
  run(): Promise<void> {
    return this.isSchema ? this.generateSchema(this.refine && !!this.schema) : this.generateDiagram(this.refine && this.docs[this.tab] ? 'refine' : 'new');
  }

  async generateSchema(refine: boolean): Promise<void> {
    if (this.busy) return;
    const desc = (this.prompts[this.tab] || '').trim();
    const files = this.useCode ? this.proj.files : [];
    if (!desc && !files.length) {
      this.error = refine ? 'Describe the change, e.g. "add soft deletes and an audit log".' : 'Describe the domain, pick a template, or attach code.';
      this.changed();
      return;
    }
    // Snapshot the input before awaiting the provider. Refinement sends the saved design, not the picker.
    const sourceProject = refine && this.schema ? this.schemaProject : files.length ? projectRef(this.proj.project) : undefined;
    const prompt = refine && this.schema
      ? `Current schema (JSON):\n${JSON.stringify(this.schema)}\n\nChange request: ${desc}\n\nReturn the complete updated schema.`
      : `Design the schema for: ${desc || 'the entities in the attached code (models, migrations, repositories, SQL)'}${filesBlock(files.map((f) => ({ path: f.path, text: f.text })), 9000)}`;
    this.begin(refine ? 'Updating the schema…' : files.length && !desc ? 'Reading the code for entities…' : 'Designing the schema…');
    try {
      const r = await askJSON<{ notes?: unknown[] }>({ system: SCHEMA_SYSTEM, prompt, shape: SCHEMA_SHAPE, maxTokens: 9000, signal: this.abort?.signal, onRetry: (m) => { this.status = m; this.changed(); } });
      const s = normalizeSchema(r.data, desc ? desc.slice(0, 48) : 'Schema from code');
      if (!s.tables.length) throw new Error('The answer had no tables. Try again, or describe the domain in more detail.');
      const notes = Array.isArray(r.data.notes) ? r.data.notes.map(String).slice(0, 5) : [];
      this.setSchema(s, `AI · ${r.model}`, notes, true, sourceProject);
      this.prompts[this.tab] = '';
      this.refine = true;
      this.flashMsg(`${s.tables.length} tables in ${(r.ms / 1000).toFixed(1)}s`);
    } catch (e) {
      this.fail(e);
    } finally {
      this.end();
    }
  }

  /** Replace the document, editable draft and origin together, including unlinked Studio handoffs. */
  setDiagram(tab: string, doc: DiagramDoc | undefined, sourceProject?: Version['sourceProject']): void {
    this.docs[tab] = doc;
    this.drafts[tab] = doc?.mermaid ?? '';
    this.diagramProjects[tab] = doc && projectRef(sourceProject);
  }

  async generateDiagram(kind: 'new' | 'refine' | 'fix'): Promise<void> {
    if (this.busy) return;
    const t = this.type;
    const desc = (this.prompts[t.id] || '').trim();
    const files = this.useCode ? this.proj.files : [];
    const cur = this.docs[t.id];
    if (kind === 'refine' && !cur) kind = 'new';
    if (kind !== 'fix' && !desc && !files.length) {
      this.error = kind === 'refine' ? 'Describe the change, e.g. "add a cache between the API and the database".' : 'Describe what to draw, pick an example, or attach code.';
      this.changed();
      return;
    }
    const system = `You are a senior software architect who draws precise, readable Mermaid diagrams. ${t.guide} Use only syntax supported by Mermaid 11. ${/^(flowchart|erDiagram)/.test(t.kind) ? 'Put node labels that contain spaces or punctuation in double quotes.' : 'Never wrap participant, class or state names in quotes (Mermaid prints them); use a short ID with an alias instead, e.g. participant API as Checkout API.'} Keep it readable: at most about 25 nodes. Name things after the request or the attached files and do not invent components.\n\n${layoutContract(t.kind, t.artefact)}`;
    const sourceProject = kind === 'new' ? (files.length ? projectRef(this.proj.project) : undefined) : this.diagramProjects[t.id];
    const prompt = kind === 'fix'
      ? `This diagram fails to render.\nError: ${this.error || 'unknown'}\n\n\`\`\`mermaid\n${this.drafts[t.id] || (cur && cur.mermaid) || ''}\n\`\`\`\n\nReturn it corrected, keeping the same content, notes and artefact.`
      : kind === 'refine' && cur
        ? `Current diagram:\n\`\`\`mermaid\n${cur.mermaid}\n\`\`\`\n\nChange request: ${desc}\n\nReturn the complete updated diagram, the notes${t.artefact ? ' and the ' + t.artefact.label : ''}.`
        : `${desc ? 'Request: ' + desc : 'Diagram the attached code.'}${filesBlock(files.map((f) => ({ path: f.path, text: f.text })), 9000)}`;
    this.begin(kind === 'fix' ? 'Repairing the diagram…' : kind === 'refine' ? 'Redrawing…' : 'Drawing…');
    this.streamTab = t.id;
    this.lastLive = 0;
    try {
      const r = await askStream({
        system, prompt, maxTokens: t.artefact ? 7000 : 3500, signal: this.abort?.signal,
        onRetry: (m) => { this.status = m; this.changed(); },
        onDelta: (txt) => this.onDelta(t, txt),
      });
      const p = parseDiagram(r.text);
      if (!p.mermaid) throw new Error('The answer contained no diagram. Try again, or rephrase the request.');
      const doc: DiagramDoc = { title: p.title || t.label, mermaid: p.mermaid, notes: p.notes, artefact: p.artefact, at: Date.now(), model: r.model, prompt: desc || (cur ? cur.prompt : '') };
      this.setDiagram(t.id, doc, sourceProject);
      this.history = pushHistory(FEATURE, `${t.short}: ${doc.title}`, { tab: t.id, doc, sourceProject }, 40);
      if (kind !== 'fix') this.prompts[t.id] = '';
      this.refine = true;
    } catch (e) {
      this.fail(e);
    } finally {
      this.end();
    }
  }

  private onDelta(t: DiagramType, txt: string): void {
    const p = parseDiagram(txt);
    const now = Date.now();
    if (p.mermaid && p.mermaid !== this.liveCode && (p.mermaidDone || now - this.lastLive > 450)) {
      this.liveCode = p.mermaid;
      this.lastLive = now;
    }
    const lines = p.mermaid ? p.mermaid.split('\n').length : 0;
    this.status = !p.mermaid ? 'Thinking…' : !p.mermaidDone ? `Drawing · ${lines} line${lines === 1 ? '' : 's'}` : t.artefact && !p.artefactDone ? `Writing the ${t.artefact.label}…` : 'Finishing…';
    this.changed();
  }

  /** The AI query builder: a question about the data, answered as a query in the selected dialect. */
  async runQuery(): Promise<void> {
    const s = this.schema;
    const q = this.queryText.trim();
    if (!s || !q || this.queryBusy) return;
    const d = DIALECTS.find((x) => x.id === this.dialect) || DIALECTS[0];
    const target = isSqlDialect(this.dialect) ? `${d.label} SQL` : this.dialect === 'mongodb' ? 'a MongoDB (mongosh) aggregation pipeline or find() call' : this.dialect === 'prisma' ? 'Prisma Client code (TypeScript)' : 'Drizzle ORM query-builder code (TypeScript)';
    // Keep bind markers consistent with the CRUD deck. Document and ORM
    // targets bind values through their APIs instead of SQL placeholders.
    const bindings = isSqlDialect(this.dialect)
      ? `Use unquoted placeholders (${placeholder(this.dialect, 1)}, ${placeholder(this.dialect, 2)}, ...) in binding order.`
      : this.dialect === 'mongodb'
        ? 'Use validated scalar variables in structured filters and pipelines. Reject user-supplied operators.'
        : 'Pass typed variables through the ORM query API. Avoid raw SQL.';
    this.queryBusy = true;
    this.queryOut = '';
    this.error = '';
    this.notConnected = false;
    this.changed();
    try {
      await askStream({
        system: `You write correct, efficient ${target} for the schema below. Write parameterized queries only. Never inline, interpolate or concatenate values from the question into query text. Choose identifiers from the schema. ${bindings}
Reply in Markdown: one fenced code block (language ${d.lang}) with the query, then 2 to 4 short bullets covering the type and purpose of each parameter, what the query returns, which indexes it relies on (and one to add if needed), and one caveat (NULLs, ties, time zones or performance).`,
        prompt: `Schema (PostgreSQL DDL for reference):\n${sqlDDL(s, 'postgres')}\n\nQuestion: ${q}`,
        maxTokens: 1800,
        onDelta: (txt) => { this.queryOut = txt; this.changed(); },
        onRetry: (m) => { this.status = m; this.changed(); },
      });
    } catch (e) {
      this.fail(e);
    } finally {
      this.queryBusy = false;
      this.changed();
    }
  }

  /* ───────────── schema sources ───────────── */

  setSchema(s: Schema, source: string, notes: string[] = [], record = true, sourceProject?: Version['sourceProject']): void {
    this.savePendingEdit();
    this.schemaProject = projectRef(sourceProject);
    this.schema = s;
    this.schemaSource = source;
    this.schemaNotes = notes;
    this.schemaAt = Date.now();
    if (!s.tables.some((t) => t.name === this.selTable)) this.selTable = s.tables[0]?.name || '';
    this.erCode = schemaToMermaid(s);
    if (record) this.history = pushHistory(FEATURE, `Schema: ${s.name}`, { tab: 'db-schema', schema: s, source, sourceProject: this.schemaProject }, 40);
    this.changed();
  }

  loadTemplate(id: string, record = true): void {
    const tp = SCHEMA_TEMPLATES.find((t) => t.id === id);
    if (!tp) return;
    this.importNotes = [];
    this.setSchema(tp.build(), `${tp.label} template`, [], record);
    this.templatesOpen = false;
    if (record) this.flashMsg(`${tp.label} template loaded`);
  }

  importSqlText(text: string, name: string, sourceProject?: Version['sourceProject']): void {
    const r = importSql(text, name.replace(/\.sql$/i, ''));
    this.importNotes = r.warnings.slice(0, 6);
    if (!r.schema.tables.length) { this.error = `${name}: no CREATE TABLE statements found.`; this.changed(); return; }
    this.error = '';
    this.setSchema(r.schema, name, [], true, sourceProject);
    this.flashMsg(`Imported ${r.schema.tables.length} tables from ${name}`);
  }

  onSqlFile = async (ev: Event): Promise<void> => {
    const input = ev.target as HTMLInputElement;
    const f = input.files && input.files[0];
    if (!f) return;
    const text = await f.text();
    input.value = '';
    this.importSqlText(text, f.name);
  };

  /** Uses the project's .sql files when it has any; otherwise asks the model to read the models and migrations. */
  async importFromProject(): Promise<void> {
    if (!this.proj.project) await this.proj.load('sample', false);
    const p = this.proj.project;
    if (!p) return;
    const sql = p.files.filter((f) => /\.sql$/i.test(f.path));
    if (sql.length) {
      this.importSqlText(sql.map((f) => f.text).join(';\n'), sql.length === 1 ? sql[0].path.split('/').pop() || sql[0].path : `${p.name} (${sql.length} .sql files)`, projectRef(p));
      return;
    }
    this.proj.smartPick('database model entity schema table migration repository orm prisma sequelize typeorm hibernate jpa', 10);
    this.useCode = true;
    this.prompts[this.tab] = '';
    await this.generateSchema(false);
  }

  /* ───────────── editing ───────────── */

  // Flush the previous design before replacing it so delayed edits never label a new project as edited.
  private savePendingEdit(): void {
    if (!this.saveTimer || !this.schema) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.history = pushHistory(FEATURE, `Schema: ${this.schema.name} (edited)`, {
      tab: 'db-schema', schema: this.schema, source: 'Edited', sourceProject: this.schemaProject,
    }, 40);
  }

  /** Applies an edit; the ER diagram follows after a short pause and the version is saved when typing stops. */
  edit(fn: (s: Schema) => Schema): void {
    if (!this.schema) return;
    this.schema = fn(this.schema);
    this.schemaSource = 'Edited';
    if (this.erTimer) clearTimeout(this.erTimer);
    this.erTimer = setTimeout(() => { if (this.schema) { this.erCode = schemaToMermaid(this.schema); this.changed(); } }, 380);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.savePendingEdit(), 2500);
    this.changed();
  }

  addTable(): void {
    if (!this.schema) this.schema = { name: 'New schema', tables: [] };
    const r = E.addTable(this.schema);
    this.edit(() => r.schema);
    this.selTable = r.name;
    this.changed();
  }

  renameTable(to: string): void {
    const from = this.selTable;
    if (!to.trim()) return;
    this.edit((s) => E.renameTable(s, from, to.trim()));
    this.selTable = to.trim();
  }

  deleteTable(): void {
    const name = this.selTable;
    this.edit((s) => E.deleteTable(s, name));
    this.selTable = this.schema?.tables[0]?.name || '';
  }

  /** Applies the fix a design-review finding offers (indexes for foreign keys, composite keys for link tables). */
  applyFix(table: string, title: string, column?: string): void {
    if (title === 'Foreign key without an index' && column) this.edit((s) => E.addIndex(s, table, [column]));
    else if (title === 'Link table allows duplicates') {
      const t = this.schema?.tables.find((x) => x.name === table);
      const pair = t ? t.columns.filter((c) => c.ref).slice(0, 2).map((c) => c.name) : [];
      if (pair.length === 2) this.edit((s) => E.addIndex(s, table, pair, true));
    } else if (title === 'Money stored as floating point' && column) {
      const i = this.table?.name === table ? this.table.columns.findIndex((c) => c.name === column) : this.schema?.tables.find((x) => x.name === table)?.columns.findIndex((c) => c.name === column) ?? -1;
      if (i >= 0) this.edit((s) => E.updateColumn(s, table, i, { type: 'decimal(12,2)' }));
    }
    this.flashMsg('Fixed in the model');
  }

  restore(entry: HistoryEntry<Version>): void {
    const v = entry.data;
    if (v.schema) {
      this.tab = 'db-schema';
      this.setSchema(v.schema, v.source || 'Restored', [], false, v.sourceProject);
    } else if (v.doc) {
      this.tab = v.tab;
      const doc = { ...v.doc, mermaid: unquoteSequence(v.doc.mermaid) };
      this.setDiagram(v.tab, doc, v.sourceProject);
    }
    this.error = '';
    this.flashMsg('Version restored');
  }

  /** Applies the hand-edited Mermaid source of the current diagram. */
  applyDraft(): void {
    const d = this.docs[this.tab];
    const draft = this.drafts[this.tab] || '';
    this.docs[this.tab] = { ...(d || { title: this.type.label, notes: [], artefact: '', model: 'edited', prompt: '' }), mermaid: draft, at: Date.now() } as DiagramDoc;
    this.error = '';
    this.changed();
  }

  /* ───────────── outputs ───────────── */

  /** Opens File Compare on the previous saved schema version and the current one, as DDL in the current dialect. */
  compareVersions(): void {
    const cur = this.schema;
    if (!cur) return;
    const prev = this.history.map((h) => h.data.schema).find((s) => s && JSON.stringify(s) !== JSON.stringify(cur));
    if (!prev) { this.exportOpen = false; this.changed(); return; }
    const keep = this.schema;
    this.schema = prev;
    const left = this.schemaCode();
    this.schema = keep;
    localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left, right: this.schemaCode(), leftName: `${prev.name} (previous)`, rightName: `${cur.name} (current)`, at: Date.now() }));
    this.exportOpen = false;
    openTool('compare');
  }

  /** Generated code for the schema in a dialect. */
  schemaCode(d: Dialect = this.dialect): string {
    const s = this.schema;
    if (!s) return '';
    if (isSqlDialect(d)) return sqlDDL(s, d);
    return d === 'mongodb' ? mongoDB(s) : d === 'prisma' ? prisma(s) : drizzle(s);
  }

  /** The text in the artefact deck right now, with its language and a file name. */
  deck(): { code: string; lang: string; file: string } {
    const s = this.schema;
    const d = DIALECTS.find((x) => x.id === this.dialect) || DIALECTS[0];
    if (this.isSchema && s) {
      const t = this.table;
      if (this.schemaDeck === 'code') return { code: this.schemaCode(), lang: d.lang, file: `${slug(s.name)}.${d.id === 'prisma' ? 'prisma' : d.ext}` };
      if (this.schemaDeck === 'crud' && t) return { code: crudSql(s, t, isSqlDialect(this.dialect) ? this.dialect : 'postgres'), lang: 'sql', file: `${t.name}.crud.sql` };
      if (this.schemaDeck === 'types' && t) return { code: rowTypes(t), lang: 'typescript', file: `${t.name}.types.ts` };
      if (this.schemaDeck === 'json') return { code: JSON.stringify(s, null, 2), lang: 'json', file: `${slug(s.name)}.schema.json` };
      return { code: '', lang: 'text', file: '' };
    }
    const doc = this.docs[this.tab];
    const a = this.type.artefact;
    if (this.diagramDeck === 'artefact' && doc && a) return { code: doc.artefact, lang: a.lang, file: `${slug(doc.title)}.${a.ext}` };
    return { code: this.drafts[this.tab] ?? (doc ? doc.mermaid : ''), lang: 'mermaid', file: `${slug(doc ? doc.title : this.type.short)}.mmd` };
  }

  private fileBase(): string {
    return this.isSchema ? slug(this.schema ? this.schema.name : 'schema') : slug(this.docs[this.tab]?.title || this.type.short);
  }

  exportSvg(): void {
    if (this.svg) downloadText(`${this.fileBase()}.svg`, this.svg, 'image/svg+xml');
    this.exportOpen = false;
    this.changed();
  }

  async exportPng(): Promise<void> {
    this.exportOpen = false;
    if (!this.svg) return;
    const ok = await svgToPng(this.svg, `${this.fileBase()}.png`);
    if (!ok) this.flashMsg('PNG export is blocked here; use SVG.');
    this.changed();
  }

  exportMarkdown(): void {
    this.exportOpen = false;
    if (this.isSchema && this.schema) {
      const s = this.schema;
      const lint = lintSchema(s);
      const d = DIALECTS.find((x) => x.id === this.dialect) || DIALECTS[0];
      const md = [`# ${s.name}`, '', `${s.tables.length} tables · source: ${this.schemaSource}`, '', '```mermaid', this.erCode, '```', '', `## ${d.label}`, '', '```' + d.lang, this.schemaCode().trimEnd(), '```', '', `## Design review: ${lint.score}/100 (${lint.grade})`, '', ...(lint.findings.length ? lint.findings.map((f) => `- **${f.severity}** · ${f.table}${f.column ? '.' + f.column : ''}: ${f.title}. ${f.fix}`) : ['- No findings.']), ''].join('\n');
      downloadText(`${this.fileBase()}.md`, md, 'text/markdown');
    } else {
      const doc = this.docs[this.tab];
      if (!doc) return;
      const a = this.type.artefact;
      const md = [`# ${doc.title}`, '', '```mermaid', doc.mermaid, '```', '', ...(doc.notes.length ? ['## Notes', '', ...doc.notes.map((n) => '- ' + n), ''] : []), ...(a && doc.artefact ? [`## ${a.label}`, '', '```' + a.lang, doc.artefact, '```', ''] : [])].join('\n');
      downloadText(`${this.fileBase()}.md`, md, 'text/markdown');
    }
    this.changed();
  }

  async copyText(text: string, done = 'Copied'): Promise<void> {
    this.flashMsg((await copyText(text)) ? done : 'Clipboard blocked; use Download');
  }
}
