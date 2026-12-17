/**
 * extras/flowiq/plus.ts
 *
 * Flow IQ's round-16f features: pure helpers and flowIqPlus(c), template values merged in the page.
 *   schema     migration between two versions, index advisor, seed data, more lint rules (naming, FK index, nullable
 *              FK, timestamps, PII), Postgres row-level security, partitioning hints, CRUD handlers (Express / FastAPI)
 *   formats    import Prisma, Drizzle, MongoDB JSON samples, DBML, PlantUML, OpenAPI; export DBML and PlantUML
 *   diagrams   ER direction, UML from code and back to classes, flowcharts from a function, swimlanes, sequence from
 *              a route file, state machines (XState, simulate, unreachable states), use cases to stories, lineage
 *   API        MSW mock handlers, a fetch client, breaking changes between two OpenAPI versions
 *   sharing    share links, notes on nodes, a text alternative, collaboration notes, presenter and print views
 */
import { copyText, downloadText, openTool } from '../state';
import { presentCanvas } from '../components/presentCanvas';
import { downloadBlob } from '../exporters';
import { zipFiles } from '../zip';
import { parseStructured, type Json } from '../compare/structure';
import { sqlDDL, quoteIdent, indexCovers, type SqlDialect } from './schema/dialects';
import { SCHEMA_TEMPLATES } from './schema/templates';
import type { Column, Schema, Table } from './schema/model';
import type { FlowIQController } from './controller';

type Ev = { target: { value: string } };
const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase();
const col = (name: string, type: string, extra: Partial<Column> = {}): Column => ({ name, type, ...extra });

/* ───────────── migration, indexes, seed ───────────── */

/** SQL that turns schema `a` into schema `b` (new tables, dropped tables, added / dropped / changed columns). */
export function migration(a: Schema, b: Schema, d: SqlDialect = 'postgres'): string {
  const q = (n: string) => quoteIdent(d, n);
  const out: string[] = [`-- Migration: ${a.name} → ${b.name}`];
  const A = new Map(a.tables.map((t) => [t.name, t]));
  const Bm = new Map(b.tables.map((t) => [t.name, t]));
  const added = b.tables.filter((t) => !A.has(t.name));
  if (added.length) out.push(sqlDDL({ name: b.name, tables: added }, d).trim());
  for (const t of a.tables) if (!Bm.has(t.name)) out.push(`DROP TABLE ${q(t.name)};`);
  for (const t of b.tables) {
    const old = A.get(t.name);
    if (!old) continue;
    const oc = new Map(old.columns.map((c) => [c.name, c]));
    for (const c of t.columns) {
      const o = oc.get(c.name);
      if (!o) out.push(`ALTER TABLE ${q(t.name)} ADD COLUMN ${q(c.name)} ${c.type}${c.nullable === false || c.pk ? ' NOT NULL' : ''}${c.default ? ` DEFAULT ${c.default}` : ''};`);
      else if (o.type !== c.type) out.push(d === 'mysql' ? `ALTER TABLE ${q(t.name)} MODIFY COLUMN ${q(c.name)} ${c.type};` : `ALTER TABLE ${q(t.name)} ALTER COLUMN ${q(c.name)} TYPE ${c.type};`);
      else if (!!o.nullable !== !!c.nullable && d === 'postgres') out.push(`ALTER TABLE ${q(t.name)} ALTER COLUMN ${q(c.name)} ${c.nullable ? 'DROP' : 'SET'} NOT NULL;`);
    }
    for (const o of old.columns) if (!t.columns.some((c) => c.name === o.name)) out.push(`ALTER TABLE ${q(t.name)} DROP COLUMN ${q(o.name)};`);
  }
  return out.length === 1 ? out[0] + '\n-- No changes.\n' : out.join('\n\n') + '\n';
}

/** CREATE INDEX suggestions for columns used in WHERE, JOIN and ORDER BY that no index covers. */
export function indexAdvice(s: Schema, sql: string): { table: string; column: string; reason: string; ddl: string }[] {
  const out: { table: string; column: string; reason: string; ddl: string }[] = [];
  const seen = new Set<string>();
  const alias = new Map<string, string>();
  for (const m of sql.matchAll(/\b(?:from|join)\s+"?(\w+)"?(?:\s+(?:as\s+)?(\w+))?/gi)) { alias.set(m[1].toLowerCase(), m[1]); if (m[2] && !/^(on|where|join|left|right|inner|group|order|limit)$/i.test(m[2])) alias.set(m[2].toLowerCase(), m[1]); }
  const tables = [...new Set([...alias.values()])];
  const add = (tbl: string, c: string, reason: string) => {
    const t = s.tables.find((x) => x.name.toLowerCase() === tbl.toLowerCase());
    if (!t || !t.columns.some((x) => x.name === c) || indexCovers(t, c) || t.columns.find((x) => x.name === c)?.pk) return;
    const k = t.name + '.' + c;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ table: t.name, column: c, reason, ddl: `CREATE INDEX idx_${t.name}_${c} ON ${t.name} (${c});` });
  };
  const ref = (expr: string, reason: string) => {
    const m = /(?:"?(\w+)"?\.)?"?(\w+)"?/.exec(expr);
    if (!m) return;
    const tbl = m[1] ? alias.get(m[1].toLowerCase()) || m[1] : tables.find((tn) => s.tables.find((x) => x.name === tn)?.columns.some((c) => c.name === m[2])) || '';
    if (tbl) add(tbl, m[2], reason);
  };
  for (const m of sql.matchAll(/\bwhere\b([\s\S]*?)(?:\bgroup\b|\border\b|\blimit\b|;|$)/gi)) for (const c of m[1].matchAll(/([\w".]+)\s*(?:=|<|>|<=|>=|\bin\b|\blike\b|\bis\b)/gi)) ref(c[1], 'filtered in WHERE');
  for (const m of sql.matchAll(/\bon\s+([\w".]+)\s*=\s*([\w".]+)/gi)) { ref(m[1], 'used in a JOIN'); ref(m[2], 'used in a JOIN'); }
  for (const m of sql.matchAll(/\border\s+by\s+([\w".]+)/gi)) ref(m[1], 'used in ORDER BY');
  return out;
}

const FIRST = ['Ada', 'Grace', 'Linus', 'Margaret', 'Alan', 'Barbara', 'Ken', 'Frances', 'Dennis', 'Radia'];
/** INSERT statements with plausible values; foreign keys point at rows inserted earlier. */
export function seedData(s: Schema, rows = 5): string {
  const order: Table[] = [];
  const left = s.tables.slice();
  for (let guard = 0; left.length && guard < 200; guard++) {
    const i = left.findIndex((t) => t.columns.every((c) => !c.ref || c.ref.table === t.name || order.some((o) => o.name === c.ref!.table)));
    order.push(...left.splice(i < 0 ? 0 : i, 1));
  }
  const val = (t: Table, c: Column, i: number): string => {
    const n = c.name.toLowerCase();
    const ty = c.type.toLowerCase();
    if (c.ref) return String(1 + (i % rows));
    if (c.pk && /int|serial/.test(ty)) return String(i + 1);
    if (c.pk && /uuid/.test(ty)) return `'00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}'`;
    if (/email/.test(n)) return `'${FIRST[i % 10].toLowerCase()}${i}@example.com'`;
    if (/name|title/.test(n)) return `'${FIRST[i % 10]} ${t.name.replace(/s$/, '')} ${i + 1}'`;
    if (/phone/.test(n)) return `'+1-555-01${String(i).padStart(2, '0')}'`;
    if (/price|amount|total|cost/.test(n)) return (9.99 + i * 5).toFixed(2);
    if (/bool/.test(ty)) return i % 2 ? 'true' : 'false';
    if (/time|date/.test(ty)) return `'2026-0${1 + (i % 9)}-1${i % 9} 10:00:00'`;
    if (/int|num|dec|real|float|double/.test(ty)) return String((i + 1) * 3);
    if (/json/.test(ty)) return `'{}'`;
    return `'${n}-${i + 1}'`;
  };
  return order.map((t) => { const cols = t.columns.filter((c) => !(c.pk && /serial|identity/.test(c.type.toLowerCase()))); return Array.from({ length: rows }, (_, i) => `INSERT INTO ${t.name} (${cols.map((c) => c.name).join(', ')}) VALUES (${cols.map((c) => val(t, c, i)).join(', ')});`).join('\n'); }).join('\n\n') + '\n';
}

/* ───────────── more lint ───────────── */

export interface ExtraFinding { severity: 'high' | 'medium' | 'low'; table: string; column?: string; text: string }

export function extraLint(s: Schema): ExtraFinding[] {
  const out: ExtraFinding[] = [];
  for (const t of s.tables) {
    if (t.name !== snake(t.name)) out.push({ severity: 'low', table: t.name, text: `Table name is not snake_case (${snake(t.name)}).` });
    if (!/s$|data$|info$|_history$|_log$/.test(t.name) && !/^(user|person)$/.test(t.name)) out.push({ severity: 'low', table: t.name, text: 'Table names are usually plural.' });
    if (!t.columns.some((c) => /^created_at$/.test(c.name)) || !t.columns.some((c) => /^updated_at$/.test(c.name))) out.push({ severity: 'low', table: t.name, text: 'No created_at / updated_at timestamps.' });
    for (const c of t.columns) {
      if (c.name !== snake(c.name)) out.push({ severity: 'low', table: t.name, column: c.name, text: `Column is not snake_case (${snake(c.name)}).` });
      if (c.ref && !indexCovers(t, c.name) && !c.pk) out.push({ severity: 'medium', table: t.name, column: c.name, text: 'Foreign key without an index (slow joins and deletes).' });
      if (c.ref && c.nullable) out.push({ severity: 'low', table: t.name, column: c.name, text: 'Nullable foreign key: is the relation really optional?' });
      if (/email|phone|ssn|birth|address|passport|iban|card/.test(c.name.toLowerCase())) out.push({ severity: 'medium', table: t.name, column: c.name, text: 'Personal data: restrict access, mask in logs, plan deletion.' });
    }
  }
  return out;
}

/** Postgres row-level security for tables with an owner column. */
export function rlsPolicies(s: Schema): string {
  const owners = s.tables.map((t) => ({ t, c: t.columns.find((c) => /^(user_id|owner_id|tenant_id|account_id|org_id)$/.test(c.name)) })).filter((x) => x.c);
  if (!owners.length) return '-- No table has a user_id / owner_id / tenant_id column.\n';
  return owners.map(({ t, c }) => `ALTER TABLE ${t.name} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY ${t.name}_owner ON ${t.name}\n  USING (${c!.name} = current_setting('app.${c!.name}')::${/uuid/i.test(c!.type) ? 'uuid' : 'bigint'})\n  WITH CHECK (${c!.name} = current_setting('app.${c!.name}')::${/uuid/i.test(c!.type) ? 'uuid' : 'bigint'});`).join('\n\n') + '\n';
}

export function partitionHints(s: Schema): string[] {
  return s.tables.filter((t) => /event|log|audit|history|metric|message|notification/.test(t.name) && t.columns.some((c) => /^(created_at|occurred_at|timestamp|ts)$/.test(c.name))).map((t) => { const c = t.columns.find((x) => /^(created_at|occurred_at|timestamp|ts)$/.test(x.name))!; return `${t.name}: append-only and time-ordered. Partition by month: PARTITION BY RANGE (${c.name}), and drop old partitions instead of deleting rows.`; });
}

/** CRUD route handlers for one table. */
export function crudHandlers(t: Table, kind: 'express' | 'fastapi'): string {
  const pk = (t.columns.find((c) => c.pk) || t.columns[0]).name;
  const cols = t.columns.filter((c) => !c.pk).map((c) => c.name);
  if (kind === 'express') return `import { Router } from 'express';\nimport { db } from '../db';\n\nexport const ${t.name}Router = Router();\n\n${t.name}Router.get('/', async (_req, res) => res.json((await db.query('SELECT * FROM ${t.name} ORDER BY ${pk} LIMIT 100')).rows));\n${t.name}Router.get('/:id', async (req, res) => { const r = await db.query('SELECT * FROM ${t.name} WHERE ${pk} = $1', [req.params.id]); r.rows[0] ? res.json(r.rows[0]) : res.sendStatus(404); });\n${t.name}Router.post('/', async (req, res) => { const { ${cols.join(', ')} } = req.body; const r = await db.query('INSERT INTO ${t.name} (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *', [${cols.join(', ')}]); res.status(201).json(r.rows[0]); });\n${t.name}Router.put('/:id', async (req, res) => { const { ${cols.join(', ')} } = req.body; const r = await db.query('UPDATE ${t.name} SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} WHERE ${pk} = $${cols.length + 1} RETURNING *', [${cols.join(', ')}, req.params.id]); r.rows[0] ? res.json(r.rows[0]) : res.sendStatus(404); });\n${t.name}Router.delete('/:id', async (req, res) => { await db.query('DELETE FROM ${t.name} WHERE ${pk} = $1', [req.params.id]); res.sendStatus(204); });\n`;
  return `from fastapi import APIRouter, HTTPException\nfrom .db import db\n\nrouter = APIRouter(prefix="/${t.name}")\n\n@router.get("/")\nasync def list_${t.name}():\n    return await db.fetch_all("SELECT * FROM ${t.name} ORDER BY ${pk} LIMIT 100")\n\n@router.get("/{id}")\nasync def get_${t.name}(id: str):\n    row = await db.fetch_one("SELECT * FROM ${t.name} WHERE ${pk} = :id", {"id": id})\n    if not row:\n        raise HTTPException(404)\n    return row\n\n@router.post("/", status_code=201)\nasync def create_${t.name}(body: dict):\n    return await db.fetch_one("INSERT INTO ${t.name} (${cols.join(', ')}) VALUES (${cols.map((c) => ':' + c).join(', ')}) RETURNING *", body)\n\n@router.delete("/{id}", status_code=204)\nasync def delete_${t.name}(id: str):\n    await db.execute("DELETE FROM ${t.name} WHERE ${pk} = :id", {"id": id})\n`;
}

/* ───────────── formats in and out ───────────── */

export function fromPrisma(text: string): Schema {
  const tables: Table[] = [];
  for (const m of text.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
    const cols: Column[] = [];
    for (const line of m[2].split('\n')) {
      const f = /^\s*(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line);
      if (!f || f[3] || /^@@/.test(f[1])) continue;
      const attrs = f[5];
      const rel = /@relation\(fields:\s*\[(\w+)\],\s*references:\s*\[(\w+)\]/.exec(attrs);
      if (rel) { const c = cols.find((x) => x.name === rel[1]); if (c) c.ref = { table: snake(f[2]), column: rel[2] }; continue; }
      if (/^[A-Z]/.test(f[2]) && !/^(String|Int|BigInt|Float|Decimal|Boolean|DateTime|Json|Bytes)$/.test(f[2])) continue;
      const type = ({ String: 'text', Int: 'integer', BigInt: 'bigint', Float: 'double precision', Decimal: 'numeric', Boolean: 'boolean', DateTime: 'timestamptz', Json: 'jsonb', Bytes: 'bytea' } as Record<string, string>)[f[2]] || 'text';
      cols.push(col(f[1], /@default\(autoincrement\(\)\)/.test(attrs) ? 'serial' : /@default\(uuid\(\)\)/.test(attrs) ? 'uuid' : type, { pk: /@id\b/.test(attrs), nullable: !!f[4], unique: /@unique/.test(attrs) }));
    }
    tables.push({ name: snake(m[1]), columns: cols, indexes: [] });
  }
  return { name: 'Prisma schema', tables };
}

export function fromDrizzle(text: string): Schema {
  const tables: Table[] = [];
  for (const m of text.matchAll(/(?:pg|mysql|sqlite)Table\(\s*['"](\w+)['"]\s*,\s*\{([\s\S]*?)\}\s*[,)]/g)) {
    const cols: Column[] = [];
    for (const c of m[2].matchAll(/(\w+)\s*:\s*(\w+)\(\s*['"](\w+)['"][^)]*\)([^,\n]*)/g)) {
      const mods = c[4];
      const ref = /references\(\(\)\s*=>\s*(\w+)\.(\w+)\)/.exec(mods);
      cols.push(col(c[3], c[2] === 'serial' ? 'serial' : c[2] === 'varchar' ? 'varchar(255)' : c[2] === 'timestamp' ? 'timestamptz' : c[2], { pk: /primaryKey\(\)/.test(mods), nullable: !/notNull\(\)|primaryKey\(\)/.test(mods), unique: /unique\(\)/.test(mods), ref: ref ? { table: ref[1], column: ref[2] } : undefined }));
    }
    tables.push({ name: m[1], columns: cols, indexes: [] });
  }
  return { name: 'Drizzle schema', tables };
}

/** A schema inferred from MongoDB JSON samples ({ collection: [docs] } or an array of docs). */
export function fromMongoSamples(json: string, name = 'collection'): Schema {
  const data = JSON.parse(json);
  const colls: Record<string, unknown[]> = Array.isArray(data) ? { [name]: data } : data;
  const typeOf = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'double precision') : typeof v === 'boolean' ? 'boolean' : typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}T/.test(v) ? 'timestamptz' : 'text') : 'jsonb');
  return { name: 'From MongoDB samples', tables: Object.entries(colls).map(([n, docs]) => { const keys = new Map<string, { type: string; seen: number }>(); for (const d of docs as Record<string, unknown>[]) for (const [k, v] of Object.entries(d || {})) { const e = keys.get(k) || { type: typeOf(v), seen: 0 }; e.seen++; keys.set(k, e); } return { name: snake(n), indexes: [], columns: [...keys].map(([k, e]) => col(k === '_id' ? 'id' : snake(k), k === '_id' ? 'text' : e.type, { pk: k === '_id', nullable: e.seen < docs.length })) }; }) };
}

export function fromDbml(text: string): Schema {
  const tables: Table[] = [];
  for (const m of text.matchAll(/Table\s+"?(\w+)"?[^{]*\{([\s\S]*?)\n\}/gi)) {
    const cols: Column[] = [];
    for (const line of m[2].split('\n')) {
      const f = /^\s*"?(\w+)"?\s+([\w()]+(?:\(\d+(?:,\s*\d+)?\))?)\s*(?:\[(.*)\])?/.exec(line);
      if (!f || /^(indexes|note)$/i.test(f[1])) continue;
      const a = f[3] || '';
      const ref = /ref:\s*[<>-]\s*"?(\w+)"?\."?(\w+)"?/.exec(a);
      cols.push(col(f[1], f[2], { pk: /\bpk\b|primary key/i.test(a), nullable: !/not null|\bpk\b/i.test(a), unique: /\bunique\b/i.test(a), ref: ref ? { table: ref[1], column: ref[2] } : undefined }));
    }
    tables.push({ name: m[1], columns: cols, indexes: [] });
  }
  return { name: 'DBML schema', tables };
}

export function fromPlantUml(text: string): Schema {
  const tables: Table[] = [];
  for (const m of text.matchAll(/(?:entity|class|table)\s+"?(\w+)"?[^{]*\{([\s\S]*?)\}/gi)) {
    const cols = m[2].split('\n').map((l) => /^\s*\*?\s*(\w+)\s*:\s*([\w()]+)/.exec(l.replace(/<<\w+>>/g, ''))).filter((x): x is RegExpExecArray => !!x).map((f) => col(f[1], f[2], { pk: /^\s*\*/.test(f.input) && /id$/i.test(f[1]) }));
    tables.push({ name: m[1], columns: cols, indexes: [] });
  }
  return { name: 'PlantUML schema', tables };
}

export function toDbml(s: Schema): string {
  return s.tables.map((t) => `Table ${t.name} {\n${t.columns.map((c) => { const a = [c.pk ? 'pk' : '', c.nullable === false && !c.pk ? 'not null' : '', c.unique ? 'unique' : '', c.ref ? `ref: > ${c.ref.table}.${c.ref.column}` : ''].filter(Boolean); return `  ${c.name} ${c.type.replace(/\s+/g, '_')}${a.length ? ` [${a.join(', ')}]` : ''}`; }).join('\n')}\n}`).join('\n\n') + '\n';
}

export function toPlantUml(s: Schema): string {
  const rel = s.tables.flatMap((t) => t.columns.filter((c) => c.ref).map((c) => `${c.ref!.table} ||--o{ ${t.name}`));
  return ['@startuml', 'hide circle', ...s.tables.map((t) => `entity ${t.name} {\n${t.columns.map((c) => `  ${c.pk ? '*' : ''}${c.name} : ${c.type}`).join('\n')}\n}`), ...rel, '@enduml', ''].join('\n');
}

export interface ApiOp { method: string; path: string; required: string[]; fields: string[] }

/** Operations of an OpenAPI 3 document (JSON or YAML): method, path, required params / body fields, response fields. */
export function openApiOps(text: string): ApiOp[] {
  const p = parseStructured(text, 'api.yaml');
  const doc = (p ? p.data : {}) as Record<string, Json>;
  const paths = (doc.paths || {}) as Record<string, Record<string, Record<string, unknown>>>;
  const out: ApiOp[] = [];
  for (const [path, ops] of Object.entries(paths)) for (const [method, op] of Object.entries(ops || {})) {
    if (!/^(get|post|put|patch|delete)$/.test(method)) continue;
    const params = Array.isArray(op.parameters) ? (op.parameters as { name: string; required?: boolean }[]) : [];
    const body = ((((op.requestBody || {}) as Record<string, unknown>).content || {}) as Record<string, { schema?: { required?: string[] } }>)['application/json'];
    const resp = ((((op.responses || {}) as Record<string, Record<string, unknown>>)['200'] || {}).content || {}) as Record<string, { schema?: { properties?: Record<string, unknown> } }>;
    out.push({ method, path, required: [...params.filter((x) => x.required).map((x) => x.name), ...((body && body.schema && body.schema.required) || [])], fields: Object.keys((resp['application/json'] && resp['application/json'].schema && resp['application/json'].schema.properties) || {}) });
  }
  return out;
}

/** Changes from `a` to `b` that break clients: removed operations, removed response fields, new required inputs. */
export function breakingChanges(a: ApiOp[], b: ApiOp[]): string[] {
  const out: string[] = [];
  for (const o of a) {
    const n = b.find((x) => x.method === o.method && x.path === o.path);
    if (!n) { out.push(`${o.method.toUpperCase()} ${o.path} was removed.`); continue; }
    o.fields.filter((f) => !n.fields.includes(f)).forEach((f) => out.push(`${o.method.toUpperCase()} ${o.path}: response field "${f}" was removed.`));
    n.required.filter((r) => !o.required.includes(r)).forEach((r) => out.push(`${o.method.toUpperCase()} ${o.path}: "${r}" is newly required.`));
  }
  return out;
}

export function mswHandlers(ops: ApiOp[]): string {
  return `import { http, HttpResponse } from 'msw';\n\nexport const handlers = [\n${ops.map((o) => `  http.${o.method}('${o.path.replace(/\{(\w+)\}/g, ':$1')}', () => HttpResponse.json(${o.fields.length ? `{ ${o.fields.map((f) => `${f}: ${/id$/i.test(f) ? '1' : `'${f}'`}`).join(', ')} }` : o.method === 'get' ? '[]' : '{ ok: true }'}${o.method === 'post' ? ', { status: 201 }' : ''})),`).join('\n')}\n];\n`;
}

export function fetchClient(ops: ApiOp[]): string {
  const fn = (o: ApiOp) => o.method + o.path.split('/').filter((s) => s && !s.startsWith('{')).map((s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/\W/g, '')).join('');
  return `const BASE = process.env.API_URL ?? '';\n\nasync function call(method: string, path: string, body?: unknown) {\n  const res = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });\n  if (!res.ok) throw new Error(\`\${method} \${path}: \${res.status}\`);\n  return res.status === 204 ? null : res.json();\n}\n\n${ops.map((o) => { const params = [...o.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]); const args = [...params.map((p) => `${p}: string`), ...(/post|put|patch/.test(o.method) ? ['body: unknown'] : [])]; return `export const ${fn(o)} = (${args.join(', ')}) => call('${o.method.toUpperCase()}', \`${o.path.replace(/\{(\w+)\}/g, '${$1}')}\`${/post|put|patch/.test(o.method) ? ', body' : ''});`; }).join('\n')}\n`;
}

/** Operations implied by the schema (REST CRUD per table) when there is no OpenAPI file. */
export const schemaOps = (s: Schema): ApiOp[] => s.tables.flatMap((t) => [{ method: 'get', path: `/${t.name}`, required: [], fields: [] }, { method: 'get', path: `/${t.name}/{id}`, required: ['id'], fields: t.columns.map((c) => c.name) }, { method: 'post', path: `/${t.name}`, required: t.columns.filter((c) => c.nullable === false && !c.pk).map((c) => c.name), fields: t.columns.map((c) => c.name) }]);

/* ───────────── diagrams ───────────── */

/** classDiagram from TypeScript / JavaScript / Python / Java classes in files. */
export function umlFromCode(files: { path: string; text: string }[]): string {
  const lines = ['classDiagram'];
  for (const f of files) for (const m of f.text.matchAll(/class\s+(\w+)(?:\s*(?:extends|\(|:)\s*(\w+))?[^{\n:]*[{:]\s*\n([\s\S]*?)(?=\n(?:export\s+)?class\s|\n\}\s*\n|$)/g)) {
    const members = m[3].split('\n').map((l) => /^\s{2,4}(?:(?:public|private|protected|readonly|static|async|def)\s+)*(\w+)\s*(\(|:|=)/.exec(l)).filter((x): x is RegExpExecArray => !!x && !/^(if|for|while|return|const|let|self|this)$/.test(x[1])).slice(0, 12);
    lines.push(`  class ${m[1]} {`, ...members.map((x) => `    ${x[2] === '(' ? '+' + x[1] + '()' : '+' + x[1]}`), '  }');
    if (m[2] && m[2] !== 'object') lines.push(`  ${m[2]} <|-- ${m[1]}`);
  }
  return lines.join('\n');
}

/** Classes from a Mermaid classDiagram, in TypeScript, Java or Python. */
export function classesFromUml(mermaid: string, lang: 'ts' | 'java' | 'python'): string {
  const classes = [...mermaid.matchAll(/class\s+(\w+)\s*\{([\s\S]*?)\}/g)].map((m) => ({ name: m[1], members: m[2].split('\n').map((l) => l.trim().replace(/^[+\-#~]/, '')).filter(Boolean) }));
  const parent = new Map([...mermaid.matchAll(/(\w+)\s*<\|--\s*(\w+)/g)].map((m) => [m[2], m[1]]));
  return classes.map((c) => {
    const fields = c.members.filter((m) => !m.includes('('));
    const methods = c.members.filter((m) => m.includes('(')).map((m) => m.replace(/\(.*$/, ''));
    const ext = parent.get(c.name);
    if (lang === 'ts') return `export class ${c.name}${ext ? ` extends ${ext}` : ''} {\n${fields.map((f) => `  ${f.replace(/\s.*/, '')}!: ${/:\s*(\w+)/.exec(f)?.[1] || 'unknown'};`).join('\n')}\n${methods.map((m) => `  ${m}(): void {\n    throw new Error('Not implemented');\n  }`).join('\n')}\n}`;
    if (lang === 'java') return `public class ${c.name}${ext ? ` extends ${ext}` : ''} {\n${fields.map((f) => `  private Object ${f.replace(/\s.*|:.*/, '')};`).join('\n')}\n${methods.map((m) => `  public void ${m}() {\n    throw new UnsupportedOperationException();\n  }`).join('\n')}\n}`;
    return `class ${c.name}${ext ? `(${ext})` : ''}:\n${fields.length ? `    def __init__(self):\n${fields.map((f) => `        self.${f.replace(/\s.*|:.*/, '')} = None`).join('\n')}\n` : ''}${methods.map((m) => `    def ${m}(self):\n        raise NotImplementedError`).join('\n')}${!fields.length && !methods.length ? '    pass' : ''}`;
  }).join('\n\n') + '\n';
}

/** A flowchart of one function's control flow (if / else / loops / return / throw), from its source. */
export function flowFromFunction(src: string, name: string): string {
  const start = src.search(new RegExp(`(function\\s+${name}\\b|${name}\\s*=\\s*(async\\s*)?\\(|def\\s+${name}\\b|${name}\\s*\\([^)]*\\)\\s*\\{)`));
  if (start < 0) return `flowchart TD\n  A["${name} not found"]`;
  const body = src.slice(start).split('\n').slice(1, 60);
  const lines = ['flowchart TD', `  S(["${name}"])`];
  let prev = 'S';
  let n = 0;
  const lbl = (s: string) => s.trim().replace(/["{}]/g, '').slice(0, 48);
  for (const l of body) {
    if (/^\S/.test(l) && n) break;
    const t = l.trim();
    let id = '';
    if (/^(if|elif|else if)\b|^if\s*\(/.test(t)) { id = 'N' + ++n; lines.push(`  ${id}{"${lbl(t.replace(/^(else\s+)?if\s*/, ''))}"}`); }
    else if (/^(for|while|foreach)\b/.test(t)) { id = 'N' + ++n; lines.push(`  ${id}[["loop: ${lbl(t)}"]]`); }
    else if (/^(return|throw|raise)\b/.test(t)) { id = 'N' + ++n; lines.push(`  ${id}(["${lbl(t)}"])`); }
    else if (/^(await |\w+\(|\w+\.\w+\()/.test(t)) { id = 'N' + ++n; lines.push(`  ${id}["${lbl(t)}"]`); }
    if (id) { lines.push(`  ${prev} --> ${id}`); prev = /^(return|throw|raise)\b/.test(t) ? prev : id; }
    if (n > 25) break;
  }
  return lines.join('\n');
}

/** Groups flowchart nodes into swimlanes by the word before ":" in their labels ("User: clicks Buy"). */
export function swimlanes(mermaid: string): string {
  const lanes = new Map<string, string[]>();
  const lines = mermaid.split('\n');
  for (const l of lines) { const m = /^\s*(\w+)\s*[[({]+"?([A-Z][\w ]{1,20}):/.exec(l); if (m) lanes.set(m[2], [...(lanes.get(m[2]) || []), m[1]]); }
  if (lanes.size < 2) return mermaid;
  const head = lines[0].replace(/TD|TB/, 'LR');
  return [head, ...[...lanes].map(([lane, ids]) => `  subgraph ${lane.replace(/\W/g, '_')}["${lane}"]\n    ${ids.join('\n    ')}\n  end`), ...lines.slice(1)].join('\n');
}

/** A sequence diagram from an Express route file: client → route → each awaited call → response. */
export function sequenceFromRoute(text: string): string {
  const route = /\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)/.exec(text);
  const calls = [...text.matchAll(/await\s+(\w+)\.(\w+)\(/g)].slice(0, 10);
  const parts = [...new Set(calls.map((c) => c[1]))];
  return ['sequenceDiagram', '  participant C as Client', '  participant R as Route', ...parts.map((p) => `  participant ${p}`), `  C->>R: ${route ? `${route[1].toUpperCase()} ${route[2]}` : 'request'}`, ...calls.map((c) => `  R->>${c[1]}: ${c[2]}()\n  ${c[1]}-->>R: result`), '  R-->>C: response'].join('\n');
}

export interface Machine { initial: string; states: string[]; transitions: { from: string; to: string; event: string }[] }

export function parseStateDiagram(mermaid: string): Machine {
  const transitions: Machine['transitions'] = [];
  let initial = '';
  const states = new Set<string>();
  for (const m of mermaid.matchAll(/^\s*(\[\*\]|\w+)\s*-->\s*(\[\*\]|\w+)\s*(?::\s*(.+))?$/gm)) {
    if (m[1] === '[*]') { initial = initial || m[2]; states.add(m[2]); continue; }
    states.add(m[1]);
    if (m[2] !== '[*]') states.add(m[2]);
    transitions.push({ from: m[1], to: m[2] === '[*]' ? 'final' : m[2], event: (m[3] || `${m[1]}_to_${m[2]}`).trim().replace(/\s+/g, '_').toUpperCase() });
  }
  for (const m of mermaid.matchAll(/^\s*state\s+"?([\w ]+?)"?\s*(?:as\s+(\w+))?\s*$/gm)) states.add(m[2] || m[1]);
  return { initial: initial || [...states][0] || '', states: [...states], transitions };
}

export function toXState(m: Machine, id = 'machine'): string {
  const states: Record<string, { on?: Record<string, string>; type?: string }> = {};
  for (const s of m.states) states[s] = {};
  for (const t of m.transitions) { if (t.to === 'final') { states.final = { type: 'final' }; } (states[t.from].on = states[t.from].on || {})[t.event] = t.to; }
  return `import { createMachine } from 'xstate';\n\nexport const ${id} = createMachine(${JSON.stringify({ id, initial: m.initial, states }, null, 2)});\n`;
}

export function unreachable(m: Machine): string[] {
  const seen = new Set([m.initial]);
  const queue = [m.initial];
  while (queue.length) { const s = queue.shift()!; for (const t of m.transitions) if (t.from === s && !seen.has(t.to)) { seen.add(t.to); queue.push(t.to); } }
  return m.states.filter((s) => !seen.has(s));
}

/** Actor → goal pairs from a use-case flowchart (actor nodes link to goal nodes). */
export function useCases(mermaid: string): { actor: string; goal: string }[] {
  const label = new Map([...mermaid.matchAll(/(\w+)\s*[[({]+"?([^"\])}]+)"?[\])}]+/g)].map((m) => [m[1], m[2].trim()]));
  return [...mermaid.matchAll(/(\w+)(?:\s*[[({]+[^\])}]*[\])}]+)?\s*-{2,3}>?\s*(\w+)/g)].map((m) => ({ actor: label.get(m[1]) || m[1], goal: label.get(m[2]) || m[2] })).filter((x) => /user|admin|customer|actor|guest|client|operator|manager|system/i.test(x.actor)).slice(0, 30);
}

/** Column lineage from SQL: INSERT INTO t (cols) SELECT cols FROM s and CREATE TABLE t AS SELECT … FROM s. */
export function lineage(sql: string): string {
  const edges: string[] = [];
  for (const m of sql.matchAll(/insert\s+into\s+(\w+)\s*\(([^)]+)\)\s*select\s+([\s\S]+?)\s+from\s+(\w+)/gi)) {
    const to = m[2].split(',').map((x) => x.trim());
    const from = m[3].split(',').map((x) => x.trim().replace(/\s+as\s+\w+$/i, '').replace(/^\w+\./, ''));
    to.forEach((c, i) => from[i] && edges.push(`  ${m[4]}_${from[i].replace(/\W/g, '_')}["${m[4]}.${from[i]}"] --> ${m[1]}_${c}["${m[1]}.${c}"]`));
  }
  for (const m of sql.matchAll(/create\s+table\s+(\w+)\s+as\s+select\s+([\s\S]+?)\s+from\s+(\w+)/gi)) m[2].split(',').map((x) => x.trim().replace(/^\w+\./, '')).forEach((c) => { const out = (/\s+as\s+(\w+)$/i.exec(c) || [, c])[1]!; const src = c.replace(/\s+as\s+\w+$/i, ''); edges.push(`  ${m[3]}_${src.replace(/\W/g, '_')}["${m[3]}.${src}"] --> ${m[1]}_${out.replace(/\W/g, '_')}["${m[1]}.${out}"]`); });
  return edges.length ? ['flowchart LR', ...edges].join('\n') : 'flowchart LR\n  A["No INSERT … SELECT or CREATE TABLE … AS SELECT found"]';
}

/** dbt project files: one staging model per table and schema.yml with not_null / unique / relationships tests. */
export function dbtFiles(s: Schema): { path: string; text: string }[] {
  const models = s.tables.map((t) => ({ path: `models/staging/stg_${t.name}.sql`, text: `with source as (\n  select * from {{ source('raw', '${t.name}') }}\n)\nselect\n${t.columns.map((c) => `  ${c.name}`).join(',\n')}\nfrom source\n` }));
  const yml = ['version: 2', 'sources:', '  - name: raw', '    tables:', ...s.tables.map((t) => `      - name: ${t.name}`), 'models:', ...s.tables.flatMap((t) => [`  - name: stg_${t.name}`, '    columns:', ...t.columns.flatMap((c) => { const tests = [c.pk ? 'unique' : '', c.pk || c.nullable === false ? 'not_null' : '', c.ref ? `relationships: { to: ref('stg_${c.ref.table}'), field: ${c.ref.column} }` : ''].filter(Boolean); return tests.length ? [`      - name: ${c.name}`, '        tests:', ...tests.map((x) => `          - ${x}`)] : []; })])];
  return [...models, { path: 'models/staging/schema.yml', text: yml.join('\n') + '\n' }];
}

export function qualityChecks(s: Schema): string[] {
  return s.tables.flatMap((t) => t.columns.flatMap((c) => [c.pk ? `${t.name}.${c.name} is unique and never null` : '', c.nullable === false && !c.pk ? `${t.name}.${c.name} is never null` : '', c.ref ? `every ${t.name}.${c.name} exists in ${c.ref.table}.${c.ref.column}` : '', /price|amount|total|qty|quantity/.test(c.name) ? `${t.name}.${c.name} is not negative` : '', /email/.test(c.name) ? `${t.name}.${c.name} looks like an email` : '', /created_at/.test(c.name) ? `${t.name}.${c.name} is not in the future` : ''].filter(Boolean)));
}

/** Sentences that describe a schema (the text alternative for the ER diagram). */
export function describeSchema(s: Schema): string[] {
  return [`${s.tables.length} tables.`, ...s.tables.map((t) => `${t.name}: ${t.columns.length} columns (${t.columns.slice(0, 6).map((c) => c.name).join(', ')}${t.columns.length > 6 ? ', …' : ''})${t.columns.filter((c) => c.ref).map((c) => `; ${c.name} refers to ${c.ref!.table}`).join('')}.`)];
}

/* ───────────── page values ───────────── */

const NOTES_KEY = 'opendevv.extras.flowiq.notes';
class Plus {
  migFrom = '';
  queries = '';
  importText = '';
  importKind: 'prisma' | 'drizzle' | 'mongo' | 'dbml' | 'plantuml' | 'openapi' = 'prisma';
  apiA = '';
  apiB = '';
  sim = '';
  noteNode = '';
  noteText = '';
  tplQuery = '';
  dir: 'TB' | 'LR' = 'TB';
  umlLang: 'ts' | 'java' | 'python' = 'ts';
  fnName = '';
  out = '';
  outTitle = '';
  autoGen = (() => { try { return localStorage.getItem('opendevv.extras.flowiq.autogen') === '1'; } catch { return false; } })();
}
const STATE = new WeakMap<FlowIQController, Plus>();
const plusOf = (c: FlowIQController) => { let p = STATE.get(c); if (!p) { p = new Plus(); STATE.set(c, p); } return p; };
const notesAll = (): Record<string, Record<string, string>> => { try { return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}'); } catch { return {}; } };

export function flowIqPlus(c: FlowIQController) {
  const x = plusOf(c);
  const changed = () => c.changedNow();
  const s = c.schema;
  const tab = (c as unknown as { tab: string }).tab;
  const doc = (c as unknown as { docs: Record<string, { mermaid: string; title?: string } | undefined> }).docs[tab];
  const code = doc ? doc.mermaid : '';
  const show = (title: string, text: string) => { x.outTitle = title; x.out = text; changed(); };
  const files = c.proj && c.proj.project ? c.proj.project.files.map((f) => ({ path: f.path, text: f.text })) : [];
  const versions = c.history.filter((h) => h.data.schema).slice(0, 12);
  const machine = /stateDiagram/.test(code) ? parseStateDiagram(code) : null;
  const simState = machine ? x.sim || machine.initial : '';
  const notes = notesAll()[tab] || {};
  const nodes = code ? [...new Set([...code.matchAll(/^\s*(?:(?:participant|actor|state|class)\s+)?(\w+)\s*(?:[[({]|as\b|$)/gm)].map((m) => m[1]).filter((n) => !/^(sequenceDiagram|stateDiagram|classDiagram|erDiagram|flowchart|graph|autonumber|end|alt|else|loop|opt|note)$/i.test(n)))].slice(0, 40) : s ? s.tables.map((t) => t.name) : [];
  const tpls = SCHEMA_TEMPLATES.filter((t) => !x.tplQuery.trim() || `${t.label} ${t.blurb} ${t.build().tables.map((y) => y.name).join(' ')}`.toLowerCase().includes(x.tplQuery.trim().toLowerCase()));
  return {
    fqHasSchema: !!s,
    fqVersions: versions.map((h) => ({ key: h.id, label: `${new Date(h.at).toLocaleString()} · ${h.data.schema!.name}` })),
    fqMigFrom: x.migFrom, onFqMigFrom: (e: Ev) => { x.migFrom = e.target.value; changed(); },
    onFqMigration: () => { const h = versions.find((v) => v.id === x.migFrom); if (!s || !h) return c.flashMsg('Pick an earlier version.'); show('Migration', migration(h.data.schema!, s, /mysql|sqlite|mssql|oracle/.test(c.dialect) ? (c.dialect as SqlDialect) : 'postgres')); },
    fqQueries: x.queries, onFqQueries: (e: Ev) => { x.queries = e.target.value; changed(); },
    onFqIndexes: () => { if (!s) return; const sql = x.queries || (c as unknown as { queryOut?: string }).queryOut || ''; const adv = indexAdvice(s, sql); show('Index advice', adv.length ? adv.map((a) => `-- ${a.table}.${a.column}: ${a.reason}\n${a.ddl}`).join('\n') : '-- Every filtered, joined or sorted column already has an index (or no query was given).'); },
    onFqSeed: () => s && show('Seed data', seedData(s)),
    onFqRls: () => s && show('Row-level security (Postgres)', rlsPolicies(s)),
    onFqExpress: () => s && show('Express CRUD handlers', s.tables.map((t) => crudHandlers(t, 'express')).join('\n')),
    onFqFastapi: () => s && show('FastAPI CRUD handlers', s.tables.map((t) => crudHandlers(t, 'fastapi')).join('\n')),
    onFqCrudTests: () => { if (!s) return; try { localStorage.setItem('opendevv.extras.testpilot.prefill', JSON.stringify({ focus: `Write integration tests for these CRUD handlers: list, get (200 and 404), create (201, validation errors), update and delete for ${s.tables.map((t) => t.name).join(', ')}.`, at: Date.now() })); } catch { /* storage */ } openTool('testpilot'); },
    fqExtraLint: s ? extraLint(s).slice(0, 40).map((f, i) => ({ key: String(i), text: `${f.table}${f.column ? '.' + f.column : ''}: ${f.text}`, fg: f.severity === 'high' ? 'var(--e-red-ink)' : f.severity === 'medium' ? 'var(--e-amber-ink)' : 'var(--e-text-3)' })) : [],
    fqPartitions: s ? partitionHints(s).map((t, i) => ({ key: String(i), text: t })) : [],
    fqQuality: s ? qualityChecks(s).slice(0, 30).map((t, i) => ({ key: String(i), text: t })) : [],
    onFqDbml: () => s && downloadText('schema.dbml', toDbml(s)),
    onFqPlantUml: () => s && downloadText('schema.puml', toPlantUml(s)),
    onFqDbt: () => s && downloadBlob('dbt-models.zip', zipFiles(dbtFiles(s))),
    fqImportText: x.importText, onFqImportText: (e: Ev) => { x.importText = e.target.value; changed(); },
    fqImportKinds: (['prisma', 'drizzle', 'mongo', 'dbml', 'plantuml', 'openapi'] as const).map((k) => ({ key: k, label: k === 'mongo' ? 'MongoDB JSON' : k === 'openapi' ? 'OpenAPI' : k === 'dbml' ? 'DBML' : k === 'plantuml' ? 'PlantUML' : k.charAt(0).toUpperCase() + k.slice(1), on: x.importKind === k, onClick: () => { x.importKind = k; changed(); } })),
    onFqImport: () => {
      try {
        if (x.importKind === 'openapi') { const ops = openApiOps(x.importText); if (!ops.length) throw new Error('No operations under "paths".'); show('API from OpenAPI', ops.map((o) => `${o.method.toUpperCase()} ${o.path}${o.required.length ? `  (required: ${o.required.join(', ')})` : ''}`).join('\n')); return; }
        const sc = x.importKind === 'prisma' ? fromPrisma(x.importText) : x.importKind === 'drizzle' ? fromDrizzle(x.importText) : x.importKind === 'mongo' ? fromMongoSamples(x.importText) : x.importKind === 'dbml' ? fromDbml(x.importText) : fromPlantUml(x.importText);
        if (!sc.tables.length) throw new Error('No tables found in that text.');
        c.setSchema(sc, `Imported ${sc.name}`);
        c.flashMsg(`Imported ${sc.tables.length} tables`);
      } catch (e) { c.flashMsg(String((e as Error).message || e)); }
    },
    fqApiA: x.apiA, onFqApiA: (e: Ev) => { x.apiA = e.target.value; changed(); }, fqApiB: x.apiB, onFqApiB: (e: Ev) => { x.apiB = e.target.value; changed(); },
    onFqBreaking: () => { try { const r = breakingChanges(openApiOps(x.apiA), openApiOps(x.apiB)); show('Breaking changes', r.length ? r.join('\n') : 'No breaking changes found.'); } catch (e) { c.flashMsg(String((e as Error).message || e)); } },
    onFqMsw: () => { const ops = x.apiB || x.apiA ? openApiOps(x.apiB || x.apiA) : s ? schemaOps(s) : []; show('MSW mock handlers', mswHandlers(ops)); },
    onFqClient: () => { const ops = x.apiB || x.apiA ? openApiOps(x.apiB || x.apiA) : s ? schemaOps(s) : []; show('Typed fetch client', fetchClient(ops)); },
    fqDirs: (['TB', 'LR'] as const).map((d) => ({ key: d, label: d === 'TB' ? 'Top-down' : 'Left-right', on: x.dir === d, onClick: () => { x.dir = d; const er = (c as unknown as { erCode: string }).erCode || ''; if (er) (c as unknown as { erCode: string }).erCode = er.replace(/^erDiagram(\n\s*direction \w+)?/, `erDiagram\n  direction ${d}`); changed(); } })),
    onFqUmlFromCode: () => show('UML from the attached code', umlFromCode(files.filter((f) => /\.(ts|tsx|js|py|java|kt|cs)$/.test(f.path)))),
    fqUmlLangs: (['ts', 'java', 'python'] as const).map((l) => ({ key: l, label: l === 'ts' ? 'TypeScript' : l === 'java' ? 'Java' : 'Python', onClick: () => show(`Classes (${l})`, classesFromUml(code || x.out, l)) })),
    fqFnName: x.fnName, onFqFnName: (e: Ev) => { x.fnName = e.target.value; changed(); },
    onFqFlowFn: () => { const f = files.find((y) => y.text.includes(x.fnName)); show(`Flow of ${x.fnName}`, f ? flowFromFunction(f.text, x.fnName) : `flowchart TD\n  A["${x.fnName} is not in the attached files"]`); },
    onFqSwimlanes: () => code && show('Swimlanes', swimlanes(code)),
    onFqSequence: () => { const f = files.find((y) => /\.(get|post|put|patch|delete)\(\s*['"`]\//.test(y.text)); show('Sequence from a route', f ? sequenceFromRoute(f.text) : 'sequenceDiagram\n  Note over C: Attach a route file first'); },
    fqIsMachine: !!machine,
    fqMachineState: simState,
    fqMachineEvents: machine ? machine.transitions.filter((t) => t.from === simState).map((t) => ({ key: t.event + t.to, label: `${t.event} → ${t.to}`, onClick: () => { x.sim = t.to === 'final' ? machine.initial : t.to; changed(); } })) : [],
    fqUnreachable: machine ? unreachable(machine).join(', ') || 'none' : '',
    onFqXState: () => machine && show('XState machine', toXState(machine)),
    onFqUseCases: () => { const u = useCases(code); show('Use cases', u.length ? `| Actor | Goal |\n| --- | --- |\n${u.map((y) => `| ${y.actor} | ${y.goal} |`).join('\n')}` : 'No actor → goal links found.'); },
    onFqStories: async () => { const u = useCases(code); if (!u.length) return c.flashMsg('No actor → goal links found.'); await copyText(u.map((y) => `- As a ${y.actor.toLowerCase()}, I want to ${y.goal.toLowerCase()}.`).join('\n')); c.flashMsg('User stories copied. Paste them into Blueprint AI (User stories).'); openTool('blueprint'); },
    onFqLineage: () => show('Column lineage', lineage(x.queries || (c as unknown as { queryOut?: string }).queryOut || '')),
    fqOut: x.out, fqOutTitle: x.outTitle, fqHasOut: !!x.out,
    onFqCopyOut: () => c.copyText(x.out, 'Copied'),
    onFqOutClose: () => { x.out = ''; changed(); },
    fqNodes: nodes.map((n) => ({ key: n, label: n, has: !!notes[n], onClick: () => { x.noteNode = n; x.noteText = notes[n] || ''; changed(); } })),
    fqNoteNode: x.noteNode, fqNoteText: x.noteText, onFqNoteText: (e: Ev) => { x.noteText = e.target.value; changed(); },
    onFqNoteSave: () => { const all = notesAll(); all[tab] = { ...(all[tab] || {}), [x.noteNode]: x.noteText }; try { localStorage.setItem(NOTES_KEY, JSON.stringify(all)); } catch { /* quota */ } c.flashMsg('Note saved'); },
    onFqNotesExport: () => { const all = notesAll(); downloadText('flow-iq-notes.md', Object.entries(all).map(([t, ns]) => `## ${t}\n\n${Object.entries(ns).filter(([, v]) => v).map(([k, v]) => `- **${k}**: ${v}`).join('\n')}`).join('\n\n') + '\n', 'text/markdown'); },
    onFqShare: async () => {
      // The schema stays loaded in the background, even on an empty diagram tab.
      const mermaid = tab === 'db-schema' ? c.erCode : code;
      if (!mermaid.trim()) return c.flashMsg('Draw or restore a diagram before sharing.');
      const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ tab, mermaid })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const ok = await copyText(location.href.split('#')[0] + '#flow=' + payload);
      c.flashMsg(ok ? 'Share link copied' : 'Clipboard blocked');
    },
    fqAlt: s && tab === 'db-schema' ? describeSchema(s).join(' ') : code ? `${code.split('\n')[0]} with ${nodes.length} nodes: ${nodes.slice(0, 12).join(', ')}.` : '',
    onFqPresent: presentCanvas,
    onFqPrint: () => window.print(),
    fqTplQuery: x.tplQuery, onFqTplQuery: (e: Ev) => { x.tplQuery = e.target.value; changed(); },
    fqTpls: tpls.map((t) => ({ key: t.id, label: t.label, preview: `${t.blurb} · ${t.build().tables.map((y) => y.name).join(' · ')}`, onClick: () => c.loadTemplate(t.id) })),
    fqAutoGen: x.autoGen, onFqAutoGen: () => { x.autoGen = !x.autoGen; try { localStorage.setItem('opendevv.extras.flowiq.autogen', x.autoGen ? '1' : '0'); } catch { /* quota */ } changed(); },
    fqHelp: 'Alt+1…8 switch surfaces · ⌘/Ctrl+Enter generates · Esc closes menus · the Mermaid source editor updates the preview as you type',
  };
}
