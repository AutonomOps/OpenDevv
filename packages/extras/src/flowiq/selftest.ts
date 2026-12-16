/**
 * extras/flowiq/selftest.ts
 *
 * `OpenDevv.extras.flowIqSelfTest()` (also run by selfTest()): DDL for every SQL dialect, .sql import, lint rules, and
 * the round-16f helpers (migration, index advice, seed data, imports from Prisma / Drizzle / MongoDB / DBML / PlantUML,
 * DBML and PlantUML exports, OpenAPI operations and breaking changes, MSW and client snippets, UML both ways, flows
 * from functions, state machines, lineage, dbt files) and a 200-table schema in budget.
 */
import { sqlDDL, type SqlDialect } from './schema/dialects';
import { importSql } from './schema/importSql';
import { lintSchema } from './schema/lint';
import { SCHEMA_TEMPLATES } from './schema/templates';
import type { Schema } from './schema/model';
import * as P from './plus';

export interface CheckResult { name: string; ok: boolean; detail: string }

export async function flowIqSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'Flow IQ: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); } catch (e) { check(name, false, 'threw: ' + String((e && (e as Error).message) || e)); } };
  const shop: Schema = SCHEMA_TEMPLATES[0].build();
  await safe('dialects', () => {
    for (const d of ['postgres', 'mysql', 'sqlite', 'mssql', 'oracle'] as SqlDialect[]) { const ddl = sqlDDL(shop, d); check('DDL for ' + d, /CREATE TABLE/i.test(ddl) && ddl.length > 100, ddl.slice(0, 80)); }
  });
  await safe('import and lint', () => {
    const r = importSql('CREATE TABLE users (id serial PRIMARY KEY, email text NOT NULL UNIQUE);\nCREATE TABLE orders (id serial PRIMARY KEY, user_id int REFERENCES users(id), total numeric);', 'dump');
    check('.sql import: tables, keys, references', r.schema.tables.length === 2 && r.schema.tables[1].columns.some((c) => c.ref && c.ref.table === 'users'), JSON.stringify(r.schema.tables.map((t) => t.name)));
    const l = lintSchema(r.schema);
    check('lint returns a score and grade', typeof l.score === 'number' && !!l.grade, JSON.stringify({ s: l.score, g: l.grade }));
    const extra = P.extraLint(r.schema).map((f) => f.text);
    check('extra lint: FK index, timestamps, PII', extra.some((t) => /without an index/.test(t)) && extra.some((t) => /timestamps/.test(t)) && extra.some((t) => /Personal data/.test(t)), extra.join(' | '));
    const b: Schema = JSON.parse(JSON.stringify(r.schema));
    b.tables[1].columns.push({ name: 'status', type: 'text' });
    b.tables[0].columns = b.tables[0].columns.filter((c) => c.name !== 'email');
    b.tables.push({ name: 'items', columns: [{ name: 'id', type: 'serial', pk: true }], indexes: [] });
    const mig = P.migration(r.schema, b);
    check('migration: add, drop and create', /ADD COLUMN "?status"? text/.test(mig) && /DROP COLUMN "?email"?/.test(mig) && /CREATE TABLE "?items"?/i.test(mig), mig);
    const adv = P.indexAdvice(r.schema, 'SELECT * FROM orders o JOIN users u ON o.user_id = u.id WHERE o.total > 10 ORDER BY o.total');
    check('index advice for JOIN / WHERE / ORDER BY', adv.some((a) => a.column === 'user_id') && adv.some((a) => a.column === 'total'), JSON.stringify(adv.map((a) => a.table + '.' + a.column)));
    const seed = P.seedData(r.schema, 3);
    check('seed data in FK order', seed.indexOf('INSERT INTO users') < seed.indexOf('INSERT INTO orders') && (seed.match(/INSERT INTO/g) || []).length === 6, seed.slice(0, 120));
    check('RLS and partition hints', /ENABLE ROW LEVEL SECURITY/.test(P.rlsPolicies(r.schema)) && P.partitionHints({ name: 'x', tables: [{ name: 'events', columns: [{ name: 'created_at', type: 'timestamptz' }], indexes: [] }] }).length === 1, '');
    check('CRUD handlers', /ordersRouter\.post/.test(P.crudHandlers(r.schema.tables[1], 'express')) && /@router\.get/.test(P.crudHandlers(r.schema.tables[1], 'fastapi')), '');
  });
  await safe('formats', () => {
    const pr = P.fromPrisma('model User {\n  id Int @id @default(autoincrement())\n  email String @unique\n  posts Post[]\n}\nmodel Post {\n  id Int @id\n  authorId Int\n  author User @relation(fields: [authorId], references: [id])\n}');
    check('Prisma import', pr.tables.length === 2 && pr.tables[1].columns.some((c) => c.ref && c.ref.table === 'user'), JSON.stringify(pr.tables));
    const dz = P.fromDrizzle("export const users = pgTable('users', {\n  id: serial('id').primaryKey(),\n  email: text('email').notNull().unique(),\n});");
    check('Drizzle import', dz.tables.length === 1 && dz.tables[0].columns.length === 2 && dz.tables[0].columns[0].pk === true, JSON.stringify(dz.tables));
    const mg = P.fromMongoSamples('{"orders":[{"_id":"a","total":9.5,"paid":true},{"_id":"b","total":3}]}');
    check('MongoDB samples import', mg.tables[0].columns.some((c) => c.name === 'paid' && c.nullable) && mg.tables[0].columns.some((c) => c.name === 'id' && c.pk), JSON.stringify(mg.tables[0].columns));
    const back = P.fromDbml(P.toDbml(shop));
    check('DBML round trip', back.tables.length === shop.tables.length && back.tables.every((t, i) => t.columns.length === shop.tables[i].columns.length), back.tables.length + ' vs ' + shop.tables.length);
    const pu = P.fromPlantUml(P.toPlantUml(shop));
    check('PlantUML round trip (tables)', pu.tables.length === shop.tables.length, String(pu.tables.length));
  });
  await safe('api', () => {
    const v1 = '{"openapi":"3.1.0","paths":{"/orders":{"get":{"responses":{"200":{"content":{"application/json":{"schema":{"properties":{"id":{},"total":{}}}}}}}},"post":{}},"/orders/{id}":{"delete":{}}}}';
    const v2 = '{"openapi":"3.1.0","paths":{"/orders":{"get":{"parameters":[{"name":"page","required":true}],"responses":{"200":{"content":{"application/json":{"schema":{"properties":{"id":{}}}}}}}},"post":{}}}}';
    const ops = P.openApiOps(v1);
    check('OpenAPI operations', ops.length === 3, JSON.stringify(ops));
    const br = P.breakingChanges(ops, P.openApiOps(v2));
    check('breaking changes: removed op, removed field, new required', br.length === 3, br.join(' | '));
    check('MSW handlers and fetch client', /http\.get\('\/orders'/.test(P.mswHandlers(ops)) && /export const deleteOrders = \(id: string\)/.test(P.fetchClient(ops)), P.fetchClient(ops));
  });
  await safe('diagrams', () => {
    const uml = P.umlFromCode([{ path: 'a.ts', text: 'export class Animal {\n  name: string;\n  speak() {}\n}\nexport class Dog extends Animal {\n  bark() {}\n}\n' }]);
    check('UML from code', /class Animal/.test(uml) && /Animal <\|-- Dog/.test(uml), uml);
    const ts = P.classesFromUml(uml, 'ts');
    check('classes from UML', /export class Dog extends Animal/.test(ts) && /bark\(\)/.test(ts), ts);
    const flow = P.flowFromFunction('function pay(o) {\n  if (!o) throw new Error("x");\n  for (const i of o.items) charge(i);\n  return ok();\n}\n', 'pay');
    check('flow from a function', /flowchart TD/.test(flow) && /\{/.test(flow) && /loop/.test(flow), flow);
    const m = P.parseStateDiagram('stateDiagram-v2\n  [*] --> Draft\n  Draft --> Paid : pay\n  Paid --> Shipped : ship\n  Lost --> Paid : found');
    check('state machine: initial, transitions, unreachable', m.initial === 'Draft' && m.transitions.length === 3 && P.unreachable(m).join() === 'Lost', JSON.stringify(m));
    check('XState export', /createMachine/.test(P.toXState(m)) && /"PAY": "Paid"/.test(P.toXState(m)), '');
    check('lineage', /orders_total/.test(P.lineage('INSERT INTO report (amount) SELECT total FROM orders;')), P.lineage('INSERT INTO report (amount) SELECT total FROM orders;'));
    check('dbt files', P.dbtFiles(shop).some((f) => f.path.endsWith('schema.yml') && /not_null/.test(f.text)), '');
    check('use cases', P.useCases('flowchart LR\n  U["Customer"] --> G1(["Place order"])').length === 1, '');
    check('sequence from a route', /participant db/.test(P.sequenceFromRoute("router.get('/x', async () => { await db.query('q'); })")), '');
  });
  await safe('scale', () => {
    const big: Schema = { name: 'big', tables: Array.from({ length: 200 }, (_, i) => ({ name: 't' + i, indexes: [], columns: [{ name: 'id', type: 'serial', pk: true }, { name: 'name', type: 'text' }, ...(i ? [{ name: 'parent_id', type: 'integer', ref: { table: 't' + (i - 1), column: 'id' } }] : [])] })) };
    const t0 = performance.now();
    sqlDDL(big, 'postgres'); lintSchema(big); P.extraLint(big); P.seedData(big, 2); P.toDbml(big);
    const ms = performance.now() - t0;
    check('200 tables: DDL, lint, seed and DBML under 500 ms', ms < 500, ms.toFixed(0) + ' ms');
  });
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
