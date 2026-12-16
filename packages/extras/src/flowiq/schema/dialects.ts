/**
 * extras/flowiq/schema/dialects.ts
 *
 * SQL DDL for the DB Schema Designer, written locally from the schema model for five databases:
 *   PostgreSQL   native UUID, enum types, identity columns, TIMESTAMPTZ, JSONB, pgvector
 *   MySQL        InnoDB, CHAR(36) UUIDs, inline ENUM, DATETIME(3) with ON UPDATE, VECTOR (MySQL 9)
 *   SQLite       type affinities, CHECK constraints for enums, expression defaults
 *   SQL Server   UNIQUEIDENTIFIER, NVARCHAR, DATETIME2 / DATETIMEOFFSET, ISJSON checks, VECTOR (2025)
 *   Oracle 23ai  RAW(16) GUIDs, VARCHAR2 … CHAR, native BOOLEAN and JSON, VECTOR(n, FLOAT32)
 * Tables are emitted parents first; foreign keys that close a cycle are added afterwards with ALTER TABLE.
 * Foreign-key columns get an index unless an existing key or index already starts with them.
 */
import { parseType, pkCols, type Column, type Schema, type Table } from './model';

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql' | 'oracle';

const RESERVED = new Set(('user order group select table from where key index check default references primary column values limit offset desc asc ' +
  'like end case when all and or not null to by in is on as comment level number date size uid session file mode start access option ' +
  'grant role rows row range rank window position current authorization constraint unique foreign analyze both leading trailing').split(' '));

/** Quotes an identifier when it is reserved or would change case. */
export function quoteIdent(d: SqlDialect, name: string): string {
  if (/^[a-z_][a-z0-9_]*$/.test(name) && !RESERVED.has(name)) return name;
  return d === 'mysql' ? '`' + name + '`' : d === 'mssql' ? '[' + name + ']' : '"' + name.replace(/"/g, '""') + '"';
}

export const sqlLit = (s: string): string => `'${String(s).replace(/'/g, "''")}'`;

const enumTypeName = (t: Table, c: Column) => `${t.name}_${c.name}`;

/** The column type in a dialect. Postgres enums refer to a CREATE TYPE emitted before the tables. */
function sqlType(d: SqlDialect, t: Table, c: Column): string {
  const { base, args } = parseType(c.type);
  const [a0, a1] = args;
  const pick = (m: Record<SqlDialect, string>) => m[d];
  switch (base) {
    case 'uuid': return pick({ postgres: 'UUID', mysql: 'CHAR(36)', sqlite: 'TEXT', mssql: 'UNIQUEIDENTIFIER', oracle: 'RAW(16)' });
    case 'text': return pick({ postgres: 'TEXT', mysql: 'TEXT', sqlite: 'TEXT', mssql: 'NVARCHAR(MAX)', oracle: 'CLOB' });
    case 'varchar': { const n = a0 || '255'; return pick({ postgres: `VARCHAR(${n})`, mysql: `VARCHAR(${n})`, sqlite: 'TEXT', mssql: `NVARCHAR(${n})`, oracle: `VARCHAR2(${n} CHAR)` }); }
    case 'char': { const n = a0 || '1'; return pick({ postgres: `CHAR(${n})`, mysql: `CHAR(${n})`, sqlite: 'TEXT', mssql: `NCHAR(${n})`, oracle: `CHAR(${n} CHAR)` }); }
    case 'int': case 'serial': return pick({ postgres: 'INTEGER', mysql: 'INT', sqlite: 'INTEGER', mssql: 'INT', oracle: 'NUMBER(10)' });
    case 'bigint': case 'bigserial': return pick({ postgres: 'BIGINT', mysql: 'BIGINT', sqlite: 'INTEGER', mssql: 'BIGINT', oracle: 'NUMBER(19)' });
    case 'smallint': return pick({ postgres: 'SMALLINT', mysql: 'SMALLINT', sqlite: 'INTEGER', mssql: 'SMALLINT', oracle: 'NUMBER(5)' });
    case 'decimal': { const p = a0 || '12'; const s = a1 || '2'; return pick({ postgres: `NUMERIC(${p},${s})`, mysql: `DECIMAL(${p},${s})`, sqlite: 'NUMERIC', mssql: `DECIMAL(${p},${s})`, oracle: `NUMBER(${p},${s})` }); }
    case 'float': return pick({ postgres: 'DOUBLE PRECISION', mysql: 'DOUBLE', sqlite: 'REAL', mssql: 'FLOAT', oracle: 'BINARY_DOUBLE' });
    case 'bool': return pick({ postgres: 'BOOLEAN', mysql: 'BOOLEAN', sqlite: 'INTEGER', mssql: 'BIT', oracle: 'BOOLEAN' });
    case 'date': return pick({ postgres: 'DATE', mysql: 'DATE', sqlite: 'TEXT', mssql: 'DATE', oracle: 'DATE' });
    case 'timestamp': return pick({ postgres: 'TIMESTAMP', mysql: 'DATETIME(3)', sqlite: 'TEXT', mssql: 'DATETIME2(3)', oracle: 'TIMESTAMP(3)' });
    case 'timestamptz': return pick({ postgres: 'TIMESTAMPTZ', mysql: 'DATETIME(3)', sqlite: 'TEXT', mssql: 'DATETIMEOFFSET(3)', oracle: 'TIMESTAMP(3) WITH TIME ZONE' });
    case 'time': return pick({ postgres: 'TIME', mysql: 'TIME', sqlite: 'TEXT', mssql: 'TIME', oracle: 'VARCHAR2(12 CHAR)' });
    case 'json': return pick({ postgres: 'JSON', mysql: 'JSON', sqlite: 'TEXT', mssql: 'NVARCHAR(MAX)', oracle: 'JSON' });
    case 'jsonb': return pick({ postgres: 'JSONB', mysql: 'JSON', sqlite: 'TEXT', mssql: 'NVARCHAR(MAX)', oracle: 'JSON' });
    case 'bytes': return pick({ postgres: 'BYTEA', mysql: 'LONGBLOB', sqlite: 'BLOB', mssql: 'VARBINARY(MAX)', oracle: 'BLOB' });
    case 'vector': { const n = a0 || '1536'; return pick({ postgres: `vector(${n})`, mysql: `VECTOR(${n})`, sqlite: 'BLOB', mssql: `VECTOR(${n})`, oracle: `VECTOR(${n}, FLOAT32)` }); }
    case 'enum': {
      if (d === 'postgres') return quoteIdent(d, enumTypeName(t, c));
      if (d === 'mysql') return `ENUM(${args.map(sqlLit).join(', ')})`;
      const len = Math.max(16, ...args.map((a) => a.length + 4));
      return pick({ postgres: '', mysql: '', sqlite: 'TEXT', mssql: `NVARCHAR(${len})`, oracle: `VARCHAR2(${len} CHAR)` });
    }
    default: return (base.toUpperCase() + (args.length ? `(${args.join(', ')})` : ''));
  }
}

/** DEFAULT clause value, or null when the column has none (or the dialect cannot express it). */
function sqlDefault(d: SqlDialect, c: Column): string | null {
  const v = c.default;
  if (v == null || v === '') return null;
  const { base } = parseType(c.type);
  if (v === 'now') {
    if (base === 'date') return ({ postgres: 'CURRENT_DATE', mysql: '(CURRENT_DATE)', sqlite: 'CURRENT_DATE', mssql: 'CAST(SYSUTCDATETIME() AS DATE)', oracle: 'TRUNC(SYSDATE)' } as const)[d];
    return ({ postgres: 'now()', mysql: 'CURRENT_TIMESTAMP(3)', sqlite: 'CURRENT_TIMESTAMP', mssql: base === 'timestamptz' ? 'SYSDATETIMEOFFSET()' : 'SYSUTCDATETIME()', oracle: 'SYSTIMESTAMP' } as const)[d];
  }
  if (v === 'uuid') return ({ postgres: 'gen_random_uuid()', mysql: '(UUID())', sqlite: '(lower(hex(randomblob(16))))', mssql: 'NEWID()', oracle: 'SYS_GUID()' } as const)[d];
  if (v === 'true' || v === 'false') return d === 'sqlite' || d === 'mssql' ? (v === 'true' ? '1' : '0') : v.toUpperCase();
  if (/^-?\d+(\.\d+)?$/.test(v)) return v;
  if (/^[a-z_][\w.]*\(.*\)$/i.test(v)) return v;
  return sqlLit(v);
}

/** CHECK constraints a column needs in this dialect (enum values, JSON validity). */
function sqlChecks(d: SqlDialect, c: Column, q: (n: string) => string): string[] {
  const { base, args } = parseType(c.type);
  const out: string[] = [];
  if (base === 'enum' && d !== 'postgres' && d !== 'mysql' && args.length) out.push(`CHECK (${q(c.name)} IN (${args.map(sqlLit).join(', ')}))`);
  if ((base === 'json' || base === 'jsonb') && d === 'mssql') out.push(`CHECK (ISJSON(${q(c.name)}) = 1)`);
  if ((base === 'json' || base === 'jsonb') && d === 'sqlite') out.push(`CHECK (${q(c.name)} IS NULL OR json_valid(${q(c.name)}))`);
  return out;
}

const isIdentity = (c: Column) => /^(serial|bigserial)$/.test(parseType(c.type).base);

/** One column definition line. */
function columnDef(d: SqlDialect, t: Table, c: Column, singlePk: boolean): string {
  const q = (n: string) => quoteIdent(d, n);
  const parts = [q(c.name), sqlType(d, t, c)];
  const identity = isIdentity(c);
  if (identity && d === 'postgres') parts.push('GENERATED ALWAYS AS IDENTITY');
  if (identity && d === 'oracle') parts.push('GENERATED ALWAYS AS IDENTITY');
  if (identity && d === 'mssql') parts.push('IDENTITY(1,1)');
  const def = identity ? null : sqlDefault(d, c);
  if (def) parts.push('DEFAULT ' + def);
  if (!c.nullable && !(identity && (d === 'postgres' || d === 'oracle'))) parts.push('NOT NULL');
  if (identity && d === 'mysql') parts.push('AUTO_INCREMENT');
  if (d === 'mysql' && c.default === 'now' && /^updated_?at$/i.test(c.name)) parts.push('ON UPDATE CURRENT_TIMESTAMP(3)');
  if (c.pk && singlePk) parts.push(d === 'sqlite' && identity ? 'PRIMARY KEY AUTOINCREMENT' : 'PRIMARY KEY');
  if (c.unique && !c.pk) parts.push('UNIQUE');
  parts.push(...sqlChecks(d, c, q));
  return parts.join(' ');
}

/** ON DELETE clause, mapped onto what each database supports. */
function onDelete(d: SqlDialect, rule?: string): string {
  if (!rule) return '';
  if (d === 'oracle') return rule === 'cascade' ? ' ON DELETE CASCADE' : rule === 'set null' ? ' ON DELETE SET NULL' : '';
  if (d === 'mssql' && rule === 'restrict') return ' ON DELETE NO ACTION';
  return ' ON DELETE ' + rule.toUpperCase();
}

/** Tables ordered parents first. Foreign keys pointing at a table that comes later are reported as `late`. */
export function orderTables(s: Schema): { tables: Table[]; late: Set<string> } {
  const byName = new Map(s.tables.map((t) => [t.name, t]));
  const state = new Map<string, number>();
  const out: Table[] = [];
  const visit = (t: Table) => {
    if (state.get(t.name) === 2 || state.get(t.name) === 1) return;
    state.set(t.name, 1);
    for (const c of t.columns) {
      const p = c.ref && byName.get(c.ref.table);
      if (p && p !== t) visit(p);
    }
    state.set(t.name, 2);
    out.push(t);
  };
  s.tables.forEach(visit);
  const pos = new Map(out.map((t, i) => [t.name, i]));
  const late = new Set<string>();
  for (const t of out) for (const c of t.columns) if (c.ref && c.ref.table !== t.name && (pos.get(c.ref.table) ?? -1) > (pos.get(t.name) ?? 0)) late.add(`${t.name}.${c.name}`);
  return { tables: out, late };
}

/** True when an index or key already starts with `col`, so a foreign-key index would be redundant. */
export function indexCovers(t: Table, col: string): boolean {
  const pks = pkCols(t);
  if (pks[0] === col) return true;
  if (t.columns.find((c) => c.name === col)?.unique) return true;
  return t.indexes.some((ix) => ix.columns[0] === col);
}

/** The complete DDL script for a dialect. */
export function sqlDDL(s: Schema, d: SqlDialect): string {
  const q = (n: string) => quoteIdent(d, n);
  const label = { postgres: 'PostgreSQL', mysql: 'MySQL 8.4+', sqlite: 'SQLite 3.38+', mssql: 'SQL Server 2022+', oracle: 'Oracle Database 23ai' }[d];
  const out: string[] = [`-- ${s.name} · ${label} · ${s.tables.length} tables`, '-- Generated by OpenDevv Flow IQ from the schema model. Review before running in production.', ''];
  const hasVector = s.tables.some((t) => t.columns.some((c) => parseType(c.type).base === 'vector'));
  if (d === 'postgres' && hasVector) out.push('CREATE EXTENSION IF NOT EXISTS vector;', '');
  if (d === 'sqlite') out.push('PRAGMA foreign_keys = ON;', '');
  if (d === 'postgres') {
    const enums: string[] = [];
    for (const t of s.tables) for (const c of t.columns) {
      const { base, args } = parseType(c.type);
      if (base === 'enum') enums.push(`CREATE TYPE ${q(enumTypeName(t, c))} AS ENUM (${args.map(sqlLit).join(', ')});`);
    }
    if (enums.length) out.push(...enums, '');
  }
  const { tables, late } = orderTables(s);
  const alters: string[] = [];
  const indexes: string[] = [];
  for (const t of tables) {
    const pks = pkCols(t);
    const lines = t.columns.map((c) => '  ' + columnDef(d, t, c, pks.length === 1));
    if (pks.length > 1) lines.push(`  CONSTRAINT ${q('pk_' + t.name)} PRIMARY KEY (${pks.map(q).join(', ')})`);
    for (const c of t.columns) {
      if (!c.ref) continue;
      const fk = `CONSTRAINT ${q(`fk_${t.name}_${c.name}`)} FOREIGN KEY (${q(c.name)}) REFERENCES ${q(c.ref.table)} (${q(c.ref.column)})${onDelete(d, c.ref.onDelete)}`;
      if (late.has(`${t.name}.${c.name}`) && d !== 'sqlite') alters.push(`ALTER TABLE ${q(t.name)} ADD ${fk};`);
      else lines.push('  ' + fk);
      if (!indexCovers(t, c.name) && d !== 'mysql') indexes.push(`CREATE INDEX ${q(`idx_${t.name}_${c.name}`)} ON ${q(t.name)} (${q(c.name)});`);
    }
    t.indexes.forEach((ix, i) => {
      const name = ix.name || `${ix.unique ? 'uq' : 'idx'}_${t.name}_${ix.columns.join('_')}`.slice(0, d === 'oracle' ? 128 : 63) || `ix_${t.name}_${i}`;
      indexes.push(`CREATE ${ix.unique ? 'UNIQUE ' : ''}INDEX ${q(name)} ON ${q(t.name)} (${ix.columns.map(q).join(', ')});`);
    });
    if (t.note) out.push(`-- ${t.note}`);
    out.push(`CREATE TABLE ${q(t.name)} (`, lines.join(',\n'), `)${d === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''};`, '');
  }
  if (alters.length) out.push('-- Foreign keys that close a reference cycle', ...alters, '');
  if (indexes.length) out.push('-- Indexes for foreign keys and common filters', ...indexes, '');
  return out.join('\n').trimEnd() + '\n';
}
