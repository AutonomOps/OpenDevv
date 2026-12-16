/**
 * extras/flowiq/schema/edit.ts
 *
 * Pure editing operations for the table editor. Each returns a new schema (the input is never mutated), and renames
 * carry through: renaming a table or a key column rewrites every foreign key that points at it, and deleting one
 * drops those foreign keys while keeping the referencing columns.
 */
import { cloneSchema, ident, normalizeType, type Column, type OnDelete, type Schema } from './model';

const uniqueName = (taken: string[], base: string) => {
  let n = base;
  for (let i = 2; taken.includes(n); i++) n = `${base}_${i}`;
  return n;
};

export function addTable(s: Schema, name = 'new_table'): { schema: Schema; name: string } {
  const out = cloneSchema(s);
  const n = uniqueName(out.tables.map((t) => t.name), ident(name));
  out.tables.push({ name: n, columns: [{ name: 'id', type: 'uuid', pk: true, default: 'uuid' }, { name: 'created_at', type: 'timestamptz', default: 'now' }], indexes: [] });
  return { schema: out, name: n };
}

export function renameTable(s: Schema, from: string, to: string): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === from);
  if (!t || !to) return out;
  t.name = to;
  for (const x of out.tables) for (const c of x.columns) if (c.ref && c.ref.table === from) c.ref.table = to;
  return out;
}

export function deleteTable(s: Schema, name: string): Schema {
  const out = cloneSchema(s);
  out.tables = out.tables.filter((t) => t.name !== name);
  for (const t of out.tables) for (const c of t.columns) if (c.ref && c.ref.table === name) delete c.ref;
  return out;
}

export function addColumn(s: Schema, table: string): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === table);
  if (!t) return out;
  const at = t.columns.findIndex((c) => /^(created_?at|updated_?at)$/i.test(c.name));
  const col: Column = { name: uniqueName(t.columns.map((c) => c.name), 'new_column'), type: 'text', nullable: true };
  if (at >= 0) t.columns.splice(at, 0, col);
  else t.columns.push(col);
  return out;
}

export type ColumnPatch = Partial<Pick<Column, 'name' | 'type' | 'pk' | 'nullable' | 'unique' | 'default'>> & { ref?: string; onDelete?: OnDelete | '' };

/** Applies a patch to one column. `ref` is "table.column" (empty to remove the foreign key). */
export function updateColumn(s: Schema, table: string, index: number, patch: ColumnPatch): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === table);
  const c = t && t.columns[index];
  if (!t || !c) return out;
  if (patch.name != null && patch.name !== c.name) {
    const old = c.name;
    c.name = patch.name;
    for (const x of out.tables) for (const y of x.columns) if (y.ref && y.ref.table === table && y.ref.column === old) y.ref.column = patch.name;
    t.indexes.forEach((ix) => { ix.columns = ix.columns.map((n) => (n === old ? patch.name! : n)); });
  }
  if (patch.type != null) c.type = patch.type.trim() ? normalizeType(patch.type) : 'text';
  if (patch.pk != null) { if (patch.pk) { c.pk = true; delete c.nullable; } else delete c.pk; }
  if (patch.nullable != null) { if (patch.nullable && !c.pk) c.nullable = true; else delete c.nullable; }
  if (patch.unique != null) { if (patch.unique) c.unique = true; else delete c.unique; }
  if (patch.default != null) { if (patch.default.trim()) c.default = patch.default.trim(); else delete c.default; }
  if (patch.ref != null) {
    if (!patch.ref) delete c.ref;
    else {
      const [rt, rc] = patch.ref.split('.');
      c.ref = { table: rt, column: rc || 'id', ...(c.ref && c.ref.onDelete ? { onDelete: c.ref.onDelete } : {}) };
      // A new foreign key takes the type of the key it points at.
      const target = out.tables.find((x) => x.name === rt)?.columns.find((x) => x.name === (rc || 'id'));
      if (target) c.type = target.type.replace(/^bigserial$/, 'bigint').replace(/^serial$/, 'int');
    }
  }
  if (patch.onDelete != null && c.ref) { if (patch.onDelete) c.ref.onDelete = patch.onDelete; else delete c.ref.onDelete; }
  return out;
}

export function deleteColumn(s: Schema, table: string, index: number): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === table);
  const c = t && t.columns[index];
  if (!t || !c) return out;
  t.columns.splice(index, 1);
  t.indexes = t.indexes.map((ix) => ({ ...ix, columns: ix.columns.filter((n) => n !== c.name) })).filter((ix) => ix.columns.length);
  for (const x of out.tables) for (const y of x.columns) if (y.ref && y.ref.table === table && y.ref.column === c.name) delete y.ref;
  return out;
}

export function moveColumn(s: Schema, table: string, index: number, dir: -1 | 1): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === table);
  if (!t || index + dir < 0 || index + dir >= t.columns.length) return out;
  const [c] = t.columns.splice(index, 1);
  t.columns.splice(index + dir, 0, c);
  return out;
}

/** Adds the missing index a lint finding asks for (foreign keys without an index). */
export function addIndex(s: Schema, table: string, columns: string[], unique = false): Schema {
  const out = cloneSchema(s);
  const t = out.tables.find((x) => x.name === table);
  if (t && !t.indexes.some((ix) => ix.columns.join(',') === columns.join(','))) t.indexes.push({ columns, ...(unique ? { unique: true } : {}) });
  return out;
}
