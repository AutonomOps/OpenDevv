/**
 * extras/flowiq/schema/model.ts
 *
 * The data model behind Flow IQ's DB Schema Designer. A schema is a list of tables; every column carries a logical
 * type ("uuid", "varchar(255)", "decimal(10,2)", "enum(draft,published)", "vector(1536)") that the dialect writers
 * translate, plus key, nullability, default and an optional foreign key. Everything else (ER diagram, DDL for six
 * databases, Prisma and Drizzle models, lint, CRUD) is derived from this model locally, so switching dialects or
 * editing a column never needs a model call.
 *
 * Schemas arrive from three places and all pass through here:
 *   - templates, written in a compact one-line-per-table DSL            → dslToSchema()
 *   - the AI, which returns loosely shaped JSON                          → normalizeSchema()
 *   - .sql files (importSql.ts builds columns and calls normalizeType)
 */

export type OnDelete = 'cascade' | 'set null' | 'restrict' | 'no action';

export interface ColumnRef {
  table: string;
  column: string;
  onDelete?: OnDelete;
}

export interface Column {
  name: string;
  /** Logical type: base name plus optional arguments, e.g. "varchar(255)". */
  type: string;
  pk?: boolean;
  /** True when NULL is allowed. Columns are NOT NULL unless marked (the safer default). */
  nullable?: boolean;
  unique?: boolean;
  /** "now", "uuid", "true" / "false", a number, a function call, or a literal string. */
  default?: string;
  ref?: ColumnRef;
  note?: string;
}

export interface TableIndex {
  columns: string[];
  unique?: boolean;
  name?: string;
}

export interface Table {
  name: string;
  note?: string;
  columns: Column[];
  indexes: TableIndex[];
}

export interface Schema {
  name: string;
  tables: Table[];
}

/** A foreign key seen from the child table. */
export interface Relation {
  from: string;
  column: string;
  to: string;
  toColumn: string;
  onDelete?: OnDelete;
  nullable: boolean;
  /** One-to-one: the foreign key is unique (or the child's whole primary key). */
  unique: boolean;
}

const ON_DELETE: OnDelete[] = ['cascade', 'set null', 'restrict', 'no action'];

/** Logical type parts: parseType("decimal(10,2)") → { base: "decimal", args: ["10", "2"] }. */
export function parseType(t: string): { base: string; args: string[] } {
  const m = /^\s*([a-zA-Z_][\w ]*?)\s*(?:\((.*)\))?\s*(\[\])?\s*$/.exec(String(t || 'text'));
  if (!m) return { base: 'text', args: [] };
  const args = m[2] ? m[2].split(',').map((a) => a.trim().replace(/^'(.*)'$/, '$1')).filter(Boolean) : [];
  return { base: m[1].toLowerCase().trim(), args };
}

/** Bases the dialect writers translate. Anything else is passed through unchanged. */
export const LOGICAL_TYPES = [
  'uuid', 'text', 'varchar', 'char', 'int', 'bigint', 'smallint', 'serial', 'bigserial', 'decimal', 'float', 'bool',
  'date', 'timestamp', 'timestamptz', 'time', 'json', 'jsonb', 'enum', 'bytes', 'vector',
] as const;

/** Spellings from SQL dialects, ORMs and model output, mapped onto the logical vocabulary. */
const ALIASES: Record<string, string> = {
  integer: 'int', int4: 'int', mediumint: 'int', int8: 'bigint', int2: 'smallint', tinyint: 'smallint',
  boolean: 'bool', bit: 'bool', string: 'varchar', 'character varying': 'varchar', nvarchar: 'varchar',
  varchar2: 'varchar', nvarchar2: 'varchar', character: 'char', nchar: 'char', numeric: 'decimal', number: 'decimal',
  money: 'decimal', real: 'float', double: 'float', 'double precision': 'float', float8: 'float', float4: 'float',
  datetime: 'timestamp', datetime2: 'timestamp', smalldatetime: 'timestamp', datetimeoffset: 'timestamptz',
  'timestamp with time zone': 'timestamptz', 'timestamp without time zone': 'timestamp', clob: 'text', nclob: 'text',
  longtext: 'text', mediumtext: 'text', tinytext: 'text', citext: 'text', bytea: 'bytes', blob: 'bytes',
  longblob: 'bytes', varbinary: 'bytes', binary: 'bytes', raw: 'bytes', uniqueidentifier: 'uuid', guid: 'uuid',
  objectid: 'varchar', smallserial: 'serial', serial4: 'serial', serial8: 'bigserial', identity: 'serial',
};

/** Bases whose arguments carry no meaning in the logical model (int(11), timestamp(3), …). */
const NO_ARGS = new Set(['int', 'bigint', 'smallint', 'serial', 'bigserial', 'bool', 'text', 'uuid', 'float', 'date', 'timestamp', 'timestamptz', 'time', 'json', 'jsonb', 'bytes']);

/** Normalises a type written by a person, a model or another dialect: "NVARCHAR(MAX)" → "text", "int4" → "int". */
export function normalizeType(raw: string): string {
  const { base: b0, args } = parseType(raw);
  if ((b0 === 'tinyint' || b0 === 'number') && args.length === 1 && args[0] === '1') return 'bool';
  if (b0 === 'number' && args.length && (args[1] == null || args[1] === '0')) {
    const n = Number(args[0]);
    return n <= 4 ? 'smallint' : n <= 9 ? 'int' : n <= 18 ? 'bigint' : `decimal(${args[0]},0)`;
  }
  const base = ALIASES[b0] || b0;
  if (args[0] && /^max$/i.test(args[0])) return base === 'bytes' ? 'bytes' : 'text';
  if (NO_ARGS.has(base) || !args.length) return base;
  return `${base}(${args.join(',')})`;
}

/** A safe identifier: keeps letters, digits and underscores, never starts with a digit. */
export const ident = (s: string): string =>
  String(s == null ? '' : s).trim().replace(/[^\w]+/g, '_').replace(/^(\d)/, '_$1').replace(/^_+|_+$/g, '') || 'unnamed';

/** Defaults in a dialect-neutral spelling: now(), CURRENT_TIMESTAMP, SYSDATETIME() → "now"; gen_random_uuid() → "uuid". */
export function normalizeDefault(d: string): string {
  let s = String(d).trim().replace(/::[\w ."]+$/, '');
  if (/^\(.*\)$/.test(s) && !/^\(\s*\)$/.test(s)) s = s.slice(1, -1).trim();
  if (/^(now\(\)|now|current_timestamp(\(\d?\))?|sysdatetime\(\)|sysutcdatetime\(\)|sysdatetimeoffset\(\)|getdate\(\)|getutcdate\(\)|systimestamp|sysdate|localtimestamp|current_date)$/i.test(s)) return 'now';
  if (/^(gen_random_uuid\(\)|uuid_generate_v4\(\)|uuidv7\(\)|uuidv4\(\)|newid\(\)|newsequentialid\(\)|uuid\(\)|sys_guid\(\)|uuid|random_uuid\(\))$/i.test(s)) return 'uuid';
  if (/^(true|false)$/i.test(s)) return s.toLowerCase();
  return s.replace(/^'(.*)'$/, '$1');
}

/** Primary-key column names of a table, in column order. */
export const pkCols = (t: Table): string[] => t.columns.filter((c) => c.pk).map((c) => c.name);

export const findTable = (s: Schema, name: string): Table | undefined => s.tables.find((t) => t.name === name);

/** Every foreign key in the schema, seen from the child table. */
export function relations(s: Schema): Relation[] {
  const out: Relation[] = [];
  for (const t of s.tables) {
    const pks = pkCols(t);
    for (const c of t.columns) {
      if (!c.ref) continue;
      out.push({ from: t.name, column: c.name, to: c.ref.table, toColumn: c.ref.column, onDelete: c.ref.onDelete, nullable: !!c.nullable, unique: !!c.unique || (pks.length === 1 && !!c.pk) });
    }
  }
  return out;
}

/** True for link tables whose only job is to join two others (two foreign keys, little else). */
export function isJunction(t: Table): boolean {
  const fks = t.columns.filter((c) => c.ref);
  const plain = t.columns.filter((c) => !c.ref && !c.pk && !/^(created_at|updated_at|createdAt|updatedAt|role|position|sort_order)$/.test(c.name));
  return fks.length >= 2 && plain.length <= 1;
}

export const cloneSchema = (s: Schema): Schema => JSON.parse(JSON.stringify(s));

/* ───────────── normalising AI output ───────────── */

/** One column from loosely shaped JSON ({name, type, pk|primaryKey, nullable|notNull|required, references, …}). */
function normalizeColumn(c: any): Column {
  const name = ident(c.name || c.column || c.field || '');
  const type = normalizeType(String(c.type || c.dataType || c.datatype || 'text'));
  const key = String(c.key || c.keys || '');
  const pk = !!(c.pk || c.primaryKey || c.primary_key || c.primary || /\bpk\b/i.test(key));
  const nullable = c.nullable != null ? !!c.nullable : c.notNull != null ? !c.notNull : c.required != null ? !c.required : c.null != null ? !!c.null : false;
  const unique = !!(c.unique || /\buk\b|unique/i.test(key));
  const def = c.default ?? c.defaultValue ?? c.default_value;
  const r = c.ref || c.references || c.foreignKey || c.foreign_key || c.fk;
  let ref: ColumnRef | undefined;
  if (typeof r === 'string' && r.trim()) {
    const [t, col] = r.replace(/\(([^)]*)\)/, '.$1').split('.');
    ref = { table: ident(t), column: ident(col || 'id') };
  } else if (r && typeof r === 'object' && (r.table || r.model || r.entity)) {
    ref = { table: ident(r.table || r.model || r.entity), column: ident(r.column || r.field || 'id') };
  }
  const od = String(c.onDelete || c.on_delete || (r && typeof r === 'object' && (r.onDelete || r.on_delete)) || '').toLowerCase().replace(/_/g, ' ').trim();
  if (ref && (ON_DELETE as string[]).includes(od)) ref.onDelete = od as OnDelete;
  const col: Column = { name, type };
  if (pk) col.pk = true;
  if (nullable && !pk) col.nullable = true;
  if (unique && !pk) col.unique = true;
  if (def != null && String(def).trim() !== '') col.default = normalizeDefault(String(def));
  if (ref) col.ref = ref;
  if (c.note || c.description) col.note = String(c.note || c.description).slice(0, 160);
  return col;
}

/** Tolerant reader for schema JSON from a model: tables | entities, columns | fields | attributes (array or map). */
export function normalizeSchema(raw: any, fallbackName = 'schema'): Schema {
  const src = raw && typeof raw === 'object' ? raw.schema || raw : {};
  const list: any[] = Array.isArray(src.tables) ? src.tables : Array.isArray(src.entities) ? src.entities : Array.isArray(src) ? src : [];
  const tables: Table[] = list
    .filter((t) => t && (t.name || t.table))
    .map((t) => {
      const colsIn = t.columns || t.fields || t.attributes || [];
      const arr: any[] = Array.isArray(colsIn) ? colsIn : Object.entries(colsIn).map(([name, v]) => (typeof v === 'string' ? { name, type: v } : { name, ...(v as object) }));
      const columns = arr.map(normalizeColumn).filter((c) => c.name && c.name !== 'unnamed');
      const pkList: string[] = Array.isArray(t.primaryKey) ? t.primaryKey : Array.isArray(t.primary_key) ? t.primary_key : [];
      pkList.forEach((p) => { const c = columns.find((x) => x.name === ident(p)); if (c) { c.pk = true; delete c.nullable; } });
      const indexes: TableIndex[] = (Array.isArray(t.indexes) ? t.indexes : [])
        .map((ix: any) => ({ columns: (Array.isArray(ix) ? ix : ix.columns || []).map(ident), unique: !!ix.unique, ...(ix.name ? { name: ident(ix.name) } : {}) }))
        .filter((ix: TableIndex) => ix.columns.length);
      const table: Table = { name: ident(t.name || t.table), columns, indexes };
      if (t.note || t.description) table.note = String(t.note || t.description).slice(0, 200);
      return table;
    });
  // Schema-level relations: [{ from: "orders.user_id", to: "users.id", onDelete }]
  const rels: any[] = Array.isArray(src.relations) ? src.relations : Array.isArray(src.relationships) ? src.relationships : [];
  for (const r of rels) {
    const [ft, fc] = String(r.from || '').split('.');
    const [tt, tc] = String(r.to || '').split('.');
    const col = tables.find((t) => t.name === ident(ft))?.columns.find((c) => c.name === ident(fc || ''));
    if (col && tt && !col.ref) {
      col.ref = { table: ident(tt), column: ident(tc || 'id') };
      const od = String(r.onDelete || '').toLowerCase();
      if ((ON_DELETE as string[]).includes(od)) col.ref.onDelete = od as OnDelete;
    }
  }
  return { name: String(src.name || src.title || fallbackName).slice(0, 80), tables };
}

/* ───────────── template DSL ───────────── */

/**
 * Compact template syntax, one table per line, columns separated by "|":
 *   orders: id uuid pk default uuid | user_id uuid -> users.id cascade | total decimal(10,2) | note text null | @index(user_id,created_at)
 * Column flags: pk, unique, null, default <value>, -> table.column [cascade|restrict|setnull]. "@index(...)" and
 * "@unique(...)" parts add table indexes.
 */
export function dslToSchema(name: string, src: string): Schema {
  const tables: Table[] = [];
  for (const line of src.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const table: Table = { name: line.slice(0, i).trim(), columns: [], indexes: [] };
    for (const part of line.slice(i + 1).split('|').map((p) => p.trim()).filter(Boolean)) {
      const ix = /^@(index|unique)\(([^)]+)\)$/.exec(part);
      if (ix) {
        table.indexes.push({ columns: ix[2].split(',').map((s) => s.trim()), unique: ix[1] === 'unique' });
        continue;
      }
      const tok = part.split(/\s+/);
      const col: Column = { name: tok[0], type: normalizeType(tok[1] || 'text') };
      for (let k = 2; k < tok.length; k++) {
        const w = tok[k];
        if (w === 'pk') col.pk = true;
        else if (w === 'unique') col.unique = true;
        else if (w === 'null') col.nullable = true;
        else if (w === 'default') col.default = tok[++k];
        else if (w === '->') {
          const [t, c] = (tok[++k] || '').split('.');
          col.ref = { table: t, column: c || 'id' };
          const od = tok[k + 1];
          if (od === 'cascade' || od === 'restrict') { col.ref.onDelete = od; k++; }
          else if (od === 'setnull') { col.ref.onDelete = 'set null'; k++; }
        }
      }
      table.columns.push(col);
    }
    tables.push(table);
  }
  return { name, tables };
}

/* ───────────── ER diagram ───────────── */

const mmdId = (n: string) => n.replace(/[^\w-]/g, '_');

/** Mermaid erDiagram for a schema: entities with typed attributes (PK, FK, UK) and crow-foot relations. */
export function schemaToMermaid(s: Schema): string {
  const lines = ['erDiagram'];
  for (const t of s.tables) {
    if (!t.columns.length) { lines.push(`  ${mmdId(t.name)} {`, '    string placeholder', '  }'); continue; }
    lines.push(`  ${mmdId(t.name)} {`);
    for (const c of t.columns) {
      const keys = [c.pk ? 'PK' : '', c.ref ? 'FK' : '', c.unique ? 'UK' : ''].filter(Boolean).join(', ');
      lines.push(`    ${parseType(c.type).base.replace(/\s+/g, '_')} ${mmdId(c.name)}${keys ? ' ' + keys : ''}`);
    }
    lines.push('  }');
  }
  const names = new Set(s.tables.map((t) => t.name));
  for (const r of relations(s)) {
    if (!names.has(r.to)) continue;
    lines.push(`  ${mmdId(r.to)} ${r.nullable ? '|o' : '||'}--${r.unique ? 'o|' : 'o{'} ${mmdId(r.from)} : "${r.column}"`);
  }
  return lines.join('\n');
}

/** "3 tables · 21 columns · 4 relations" */
export function schemaStats(s: Schema): { tables: number; columns: number; relations: number } {
  return { tables: s.tables.length, columns: s.tables.reduce((n, t) => n + t.columns.length, 0), relations: relations(s).length };
}
