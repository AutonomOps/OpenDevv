/**
 * extras/flowiq/schema/crud.ts
 *
 * Ready-to-use statements for one table, in the selected SQL dialect: insert, get by key, keyset or offset paging,
 * lookups by each foreign key, a join with every parent, update and delete. Placeholders follow the driver
 * conventions ($1 for PostgreSQL, ? for MySQL and SQLite, @p1 for SQL Server, :1 for Oracle). rowTypes() writes the
 * matching TypeScript row interface and Zod 4 schemas for inserts and rows.
 */
import { quoteIdent, type SqlDialect } from './dialects';
import { parseType, pkCols, type Column, type Schema, type Table } from './model';

export const placeholder = (d: SqlDialect, i: number) => (d === 'postgres' ? `$${i}` : d === 'mssql' ? `@p${i}` : d === 'oracle' ? `:${i}` : '?');
const generated = (c: Column) => /^(big)?serial$/.test(parseType(c.type).base) || c.default === 'uuid' || c.default === 'now';
const nowExpr = (d: SqlDialect) => ({ postgres: 'now()', mysql: 'CURRENT_TIMESTAMP(3)', sqlite: 'CURRENT_TIMESTAMP', mssql: 'SYSUTCDATETIME()', oracle: 'SYSTIMESTAMP' }[d]);

export function crudSql(s: Schema, t: Table, d: SqlDialect): string {
  const q = (n: string) => quoteIdent(d, n);
  const T = q(t.name);
  const pks = pkCols(t);
  const keys = pks.length ? pks : [t.columns[0]?.name || 'id'];
  const where = (start: number) => keys.map((k, i) => `${q(k)} = ${placeholder(d, start + i)}`).join(' AND ');
  const out: string[] = [`-- ${t.name} · CRUD for ${({ postgres: 'PostgreSQL', mysql: 'MySQL', sqlite: 'SQLite', mssql: 'SQL Server', oracle: 'Oracle' } as const)[d]}`, ''];

  // Create
  const ins = t.columns.filter((c) => !generated(c));
  const returning = d === 'postgres' || d === 'sqlite' ? '\nRETURNING *' : '';
  const output = d === 'mssql' ? '\nOUTPUT INSERTED.*' : '';
  out.push('-- Create', `INSERT INTO ${T} (${ins.map((c) => q(c.name)).join(', ')})${output}`, `VALUES (${ins.map((_, i) => placeholder(d, i + 1)).join(', ')})${returning};`, '');

  // Read one
  out.push('-- Get by key', `SELECT * FROM ${T} WHERE ${where(1)};`, '');

  // List with paging
  const created = t.columns.find((c) => /^created_?at$/i.test(c.name));
  const k0 = q(keys[0]);
  if (created && (d === 'postgres' || d === 'mysql' || d === 'sqlite') && keys.length === 1) {
    const C = q(created.name);
    out.push('-- Newest first, keyset paging: pass the last row\u2019s created_at and key', `SELECT * FROM ${T}`, `WHERE (${C}, ${k0}) < (${placeholder(d, 1)}, ${placeholder(d, 2)})`, `ORDER BY ${C} DESC, ${k0} DESC`, `LIMIT ${placeholder(d, 3)};`, '');
  } else {
    const order = created ? `${q(created.name)} DESC, ${k0} DESC` : keys.map(q).join(', ');
    const page = d === 'mssql' ? `OFFSET ${placeholder(d, 1)} ROWS FETCH NEXT ${placeholder(d, 2)} ROWS ONLY` : d === 'oracle' ? `OFFSET ${placeholder(d, 1)} ROWS FETCH NEXT ${placeholder(d, 2)} ROWS ONLY` : `LIMIT ${placeholder(d, 2)} OFFSET ${placeholder(d, 1)}`;
    out.push('-- List, newest first', `SELECT * FROM ${T}`, `ORDER BY ${order}`, `${page};`, '');
  }

  // By each foreign key, and a join with every parent
  const fks = t.columns.filter((c) => c.ref && s.tables.some((x) => x.name === c.ref!.table));
  for (const c of fks) out.push(`-- ${t.name} by ${c.ref!.table}`, `SELECT * FROM ${T} WHERE ${q(c.name)} = ${placeholder(d, 1)};`, '');
  if (fks.length) {
    const alias = (i: number) => 'p' + (i + 1);
    const joins = fks.map((c, i) => `${c.nullable ? 'LEFT ' : ''}JOIN ${q(c.ref!.table)} ${alias(i)} ON ${alias(i)}.${q(c.ref!.column)} = t.${q(c.name)}`);
    const pickCol = (table: string) => {
      const pt = s.tables.find((x) => x.name === table);
      const nice = pt?.columns.find((x) => /^(name|title|full_name|display_name|email|handle|label|slug)$/i.test(x.name));
      return nice ? nice.name : pkCols(pt || t)[0] || 'id';
    };
    const cols = fks.map((c, i) => `${alias(i)}.${q(pickCol(c.ref!.table))} AS ${q(`${c.ref!.table.replace(/s$/, '')}_${pickCol(c.ref!.table)}`)}`);
    out.push('-- With parent details', `SELECT t.*, ${cols.join(', ')}`, `FROM ${T} t`, ...joins, `WHERE ${keys.map((k, i) => `t.${q(k)} = ${placeholder(d, i + 1)}`).join(' AND ')};`, '');
  }

  // Update
  const upd = t.columns.filter((c) => !c.pk && !/^(big)?serial$/.test(parseType(c.type).base) && !/^created_?at$/i.test(c.name));
  const setLines = upd.map((c, i) => (/^updated_?at$/i.test(c.name) ? `${q(c.name)} = ${nowExpr(d)}` : `${q(c.name)} = ${placeholder(d, i + 1)}`));
  if (setLines.length) out.push('-- Update', `UPDATE ${T} SET`, '  ' + setLines.join(',\n  '), `WHERE ${where(upd.length + 1)};`, '');

  // Delete
  out.push('-- Delete', `DELETE FROM ${T} WHERE ${where(1)};`);
  return out.join('\n') + '\n';
}

/* ───────────── TypeScript + Zod ───────────── */

function tsType(c: Column): string {
  const { base, args } = parseType(c.type);
  const t = base === 'enum' ? args.map((a) => JSON.stringify(a)).join(' | ')
    : /^(int|smallint|serial|float)$/.test(base) ? 'number'
    : /^(bigint|bigserial)$/.test(base) ? 'string /* bigint */'
    : base === 'decimal' ? 'string /* decimal */'
    : base === 'bool' ? 'boolean'
    : /^(date|timestamp|timestamptz)$/.test(base) ? 'Date'
    : /^json/.test(base) ? 'unknown'
    : base === 'bytes' ? 'Uint8Array'
    : base === 'vector' ? 'number[]'
    : 'string';
  return c.nullable ? `${t} | null` : t;
}

function zodType(c: Column): string {
  const { base, args } = parseType(c.type);
  let z = base === 'uuid' ? 'z.uuid()'
    : base === 'enum' ? `z.enum([${args.map((a) => JSON.stringify(a)).join(', ')}])`
    : /(^|_)email$/i.test(c.name) ? `z.email()${args[0] ? `.max(${args[0]})` : ''}`
    : /(^|_)url$/i.test(c.name) ? 'z.url()'
    : base === 'varchar' || base === 'char' ? `z.string()${args[0] ? `.max(${args[0]})` : ''}`
    : /^(int|smallint|serial)$/.test(base) ? 'z.number().int()'
    : base === 'float' ? 'z.number()'
    : /^(bigint|bigserial)$/.test(base) ? 'z.coerce.bigint()'
    : base === 'decimal' ? "z.string().regex(/^-?\\d+(\\.\\d+)?$/, 'decimal')"
    : base === 'bool' ? 'z.boolean()'
    : /^(date|timestamp|timestamptz)$/.test(base) ? 'z.coerce.date()'
    : /^json/.test(base) ? 'z.unknown()'
    : base === 'bytes' ? 'z.instanceof(Uint8Array)'
    : base === 'vector' ? `z.array(z.number())${args[0] ? `.length(${args[0]})` : ''}`
    : 'z.string()';
  if (c.nullable) z += '.nullable()';
  return z;
}

const pascal = (s: string) => s.replace(/(^|[_-])(\w)/g, (_, __, c: string) => c.toUpperCase());

export function rowTypes(t: Table): string {
  const N = pascal(t.name.replace(/s$/, ''));
  const w = Math.max(...t.columns.map((c) => c.name.length));
  const iface = t.columns.map((c) => `  ${c.name.padEnd(w)}: ${tsType(c)};`);
  const rowZ = t.columns.map((c) => `  ${c.name}: ${zodType(c)},`);
  const insZ = t.columns.filter((c) => !/^(big)?serial$/.test(parseType(c.type).base)).map((c) => `  ${c.name}: ${zodType(c)}${c.default != null || c.nullable ? '.optional()' : ''},`);
  return [
    `// ${t.name}: row type and Zod 4 schemas, generated by OpenDevv Flow IQ`,
    "import { z } from 'zod';",
    '',
    `export interface ${N}Row {`, ...iface, '}',
    '',
    `export const ${N}Row = z.object({`, ...rowZ, '});',
    '',
    `/** What callers send on insert: generated and defaulted columns are optional. */`,
    `export const ${N}Insert = z.object({`, ...insZ, '});',
    `export type ${N}Insert = z.infer<typeof ${N}Insert>;`,
    '',
  ].join('\n');
}
