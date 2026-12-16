/**
 * extras/flowiq/schema/lint.ts
 *
 * Design review for a schema, computed locally in milliseconds. Each finding names the table (and column), says why
 * it matters and how to fix it. The score starts at 100 and loses 12 / 6 / 2 points per high / medium / low finding.
 * Rules cover integrity (keys, dangling references, duplicates), performance (unindexed foreign keys, wide tables),
 * correctness (money in floating point, free-text statuses) and hygiene (naming, reserved words, timestamps).
 */
import { indexCovers } from './dialects';
import { isJunction, parseType, pkCols, type Schema } from './model';

export type Severity = 'high' | 'medium' | 'low';

export interface LintFinding {
  id: string;
  severity: Severity;
  table: string;
  column?: string;
  title: string;
  detail: string;
  fix: string;
}

const RESERVED = new Set(['user', 'order', 'group', 'select', 'table', 'from', 'where', 'key', 'index', 'check', 'default', 'references', 'primary', 'column', 'values', 'limit', 'offset', 'desc', 'comment', 'level', 'number', 'date', 'size', 'session', 'role', 'position', 'rank', 'range']);
const MONEY = /(^|_)(price|amount|total|cost|balance|fee|subtotal|tax|salary|revenue|mrr|arr)(_|$)|^(price|amount|total|cost)[A-Z]/i;
const STATUSY = /(^|_)(status|state|kind|type|stage|priority_level|visibility)$/i;

export function lintSchema(s: Schema): { findings: LintFinding[]; score: number; grade: string } {
  const out: LintFinding[] = [];
  const add = (f: Omit<LintFinding, 'id'>) => out.push({ ...f, id: `${f.table}.${f.column || ''}.${f.title}` });
  const names = new Set(s.tables.map((t) => t.name));
  const styles = new Set<string>();
  const refsTo = new Map<string, number>();
  for (const t of s.tables) for (const c of t.columns) if (c.ref) refsTo.set(c.ref.table, (refsTo.get(c.ref.table) || 0) + 1);

  for (const t of s.tables) {
    const pks = pkCols(t);
    if (!pks.length) add({ severity: 'high', table: t.name, title: 'No primary key', detail: 'Rows cannot be addressed reliably, replication and ORMs need a key, and duplicates go unnoticed.', fix: 'Add an id column (uuid with a default, or an identity) and mark it as the primary key.' });
    const seen = new Set<string>();
    for (const c of t.columns) {
      if (seen.has(c.name)) add({ severity: 'high', table: t.name, column: c.name, title: 'Duplicate column', detail: `"${c.name}" appears twice; every database rejects this table.`, fix: 'Rename or remove one of the columns.' });
      seen.add(c.name);
      styles.add(/[A-Z]/.test(c.name) ? 'camel' : 'snake');
      const { base, args } = parseType(c.type);
      if (c.ref && !names.has(c.ref.table)) add({ severity: 'high', table: t.name, column: c.name, title: 'Reference to a missing table', detail: `${c.name} points at ${c.ref.table}.${c.ref.column}, which is not in the schema.`, fix: `Add the ${c.ref.table} table or remove the foreign key.` });
      else if (c.ref) {
        const target = s.tables.find((x) => x.name === c.ref!.table);
        const tc = target?.columns.find((x) => x.name === c.ref!.column);
        if (target && !tc) add({ severity: 'high', table: t.name, column: c.name, title: 'Reference to a missing column', detail: `${c.ref.table} has no column ${c.ref.column}.`, fix: `Point the key at ${c.ref.table}.${pkCols(target)[0] || 'id'}.` });
        else if (tc && !tc.pk && !tc.unique) add({ severity: 'medium', table: t.name, column: c.name, title: 'Foreign key to a non-unique column', detail: `${c.ref.table}.${c.ref.column} is neither a key nor unique, so most databases refuse the constraint.`, fix: 'Reference the primary key, or make the target column unique.' });
        if (tc && parseType(tc.type).base !== base && !(/serial/.test(parseType(tc.type).base) && /int/.test(base))) add({ severity: 'medium', table: t.name, column: c.name, title: 'Key type mismatch', detail: `${c.name} is ${c.type} but ${c.ref.table}.${c.ref.column} is ${tc.type}; joins need casts and some databases reject the constraint.`, fix: `Use ${tc.type.replace(/^(big)?serial$/, (m) => (m === 'bigserial' ? 'bigint' : 'int'))} for ${c.name}.` });
        if (!indexCovers(t, c.name)) add({ severity: 'low', table: t.name, column: c.name, title: 'Foreign key without an index', detail: 'Joins on this column and ON DELETE checks on the parent would scan the table. Flow IQ\u2019s generated DDL, Prisma and Drizzle files already add this index.', fix: `Keep it in hand-written migrations too: CREATE INDEX ON ${t.name} (${c.name});` });
        if (!c.ref.onDelete) add({ severity: 'low', table: t.name, column: c.name, title: 'No ON DELETE rule', detail: 'Deleting the parent fails (or orphans rows) depending on the database default.', fix: 'Choose cascade for owned rows, restrict for history, set null for optional links.' });
        if (c.ref.onDelete === 'set null' && !c.nullable) add({ severity: 'high', table: t.name, column: c.name, title: 'SET NULL on a NOT NULL column', detail: 'The delete would violate the column\u2019s NOT NULL constraint.', fix: 'Make the column nullable or change the rule to cascade or restrict.' });
      }
      if (MONEY.test(c.name) && base === 'float') add({ severity: 'high', table: t.name, column: c.name, title: 'Money stored as floating point', detail: 'Binary floats cannot represent most decimal amounts, so totals drift by cents.', fix: 'Use decimal(12,2), or an integer number of minor units (cents).' });
      if ((base === 'varchar' || base === 'char') && !args.length) add({ severity: 'low', table: t.name, column: c.name, title: 'String without a length', detail: 'MySQL and SQL Server require a length; elsewhere the limit is implicit.', fix: 'Give it an explicit length, or use text for unbounded values.' });
      if (RESERVED.has(c.name.toLowerCase())) add({ severity: 'low', table: t.name, column: c.name, title: 'Reserved word as a name', detail: `"${c.name}" must be quoted in at least one dialect, which leaks into every query.`, fix: `Rename it, e.g. ${c.name}_name or ${t.name.replace(/s$/, '')}_${c.name}.` });
      if (STATUSY.test(c.name) && /^(text|varchar|char)$/.test(base)) add({ severity: 'low', table: t.name, column: c.name, title: 'Free-text status', detail: 'Any string is accepted, so typos become new states.', fix: 'Use an enum (or a CHECK constraint) with the allowed values.' });
      if (/(^|_)email$/i.test(c.name) && !c.unique && !c.pk && /user|customer|account|member|author|contact/i.test(t.name)) add({ severity: 'medium', table: t.name, column: c.name, title: 'Email is not unique', detail: 'Two accounts can share an address, which breaks sign-in and password resets.', fix: 'Mark it unique (case-insensitively, with citext or a lower() index on PostgreSQL).' });
      if (base === 'json' && !/meta|payload|settings|props|data|attributes|config/i.test(c.name)) add({ severity: 'low', table: t.name, column: c.name, title: 'JSON for structured data', detail: 'Fields inside JSON cannot be constrained or indexed as easily as columns.', fix: 'Promote fields you filter on to real columns; prefer jsonb on PostgreSQL.' });
    }
    if (RESERVED.has(t.name.toLowerCase())) add({ severity: 'low', table: t.name, title: 'Reserved word as a table name', detail: `"${t.name}" must be quoted in most dialects.`, fix: `Rename it to ${t.name}s or app_${t.name}.` });
    const fks = t.columns.filter((c) => c.ref);
    if (isJunction(t)) {
      const pair = fks.slice(0, 2).map((c) => c.name);
      const keyed = pair.every((p) => pks.includes(p)) || t.indexes.some((ix) => ix.unique && pair.every((p) => ix.columns.includes(p)));
      if (!keyed) add({ severity: 'medium', table: t.name, title: 'Link table allows duplicates', detail: `The same ${pair.join(' / ')} pair can be inserted twice.`, fix: `Make (${pair.join(', ')}) the primary key or add a unique index on it.` });
    } else if (pks.length && !t.columns.some((c) => /^(created_?at|inserted_?at|created)$/i.test(c.name)) && t.columns.length > 3) {
      add({ severity: 'low', table: t.name, title: 'No created_at timestamp', detail: 'Support, audits and incremental syncs all need to know when a row appeared.', fix: 'Add created_at timestamptz default now (and updated_at).' });
    }
    if (t.columns.length > 25) add({ severity: 'low', table: t.name, title: 'Very wide table', detail: `${t.columns.length} columns usually mix several concerns and slow down every SELECT *.`, fix: 'Split rarely used or optional groups into a 1:1 side table.' });
    if (s.tables.length > 2 && !fks.length && !refsTo.has(t.name)) add({ severity: 'low', table: t.name, title: 'Isolated table', detail: 'Nothing references it and it references nothing.', fix: 'Check whether a relation is missing.' });
  }
  if (styles.size > 1) add({ severity: 'low', table: '(schema)', title: 'Mixed naming styles', detail: 'Some columns use camelCase and others snake_case.', fix: 'Pick one style (snake_case is the SQL convention) and map it in the ORM.' });
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => order[a.severity] - order[b.severity] || a.table.localeCompare(b.table));
  const score = Math.max(0, 100 - out.reduce((n, f) => n + (f.severity === 'high' ? 12 : f.severity === 'medium' ? 6 : 2), 0));
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'E';
  return { findings: out, score, grade };
}
