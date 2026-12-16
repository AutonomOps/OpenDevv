import { exercise } from './assertions.mjs'
import { importSql } from '../../packages/extras/src/flowiq/schema/importSql'
import { sqlDDL } from '../../packages/extras/src/flowiq/schema/dialects'
import { SCHEMA_TEMPLATES } from '../../packages/extras/src/flowiq/schema/templates'
import * as flow from '../../packages/extras/src/flowiq/plus'

// Keep the fixtures small enough that expected dependencies are unambiguous.
const sql = 'CREATE TABLE users (id serial PRIMARY KEY, email text);\n' +
  'CREATE TABLE orders (id serial PRIMARY KEY, user_id int REFERENCES users(id), total numeric);'
const schema = importSql(sql).schema
const empty = { name: 'empty', tables: [] }
const tables = s => s.tables.map(t => t.name)
const count = s => s.tables.map(t => t.columns.length)
const operations = '{"openapi":"3.1.0","paths":{"/orders":{"get":{},"post":{}}}}'
const route = "router.get('/orders', async () => { await db.query('getOrders'); })"
const machine = 'stateDiagram-v2\n  [*] --> Draft\n  Draft --> Paid : pay\n  Lost --> Paid : reset'
const entities = [{ path: 'order.ts', text: 'export class Order {}\nexport class Invoice extends Order {\n  total() {}\n}' }]
const dialects = ['postgres', 'mysql', 'sqlite', 'mssql', 'oracle']
const names = ['users', 'orders']
const dated = { name: 'log', tables: [{ name: 'events', columns: [{ name: 'created_at', type: 'timestamptz' }], indexes: [] }] }

export function run() {
  return exercise([
    ['DDL table counts by dialect', s => dialects.map(d => sqlDDL(s, d).match(/CREATE TABLE/gi)?.length ?? 0),
      schema, empty, [2, 2, 2, 2, 2], [0, 0, 0, 0, 0]],
    ['Template tables', entries => entries.map(t => t.build().tables.length > 0),
      SCHEMA_TEMPLATES, [], SCHEMA_TEMPLATES.map(() => true), []],
    ['Import SQL relationships', text => importSql(text).schema.tables.flatMap(t =>
      t.columns.filter(c => c.ref).map(c => [t.name, c.name, c.ref.table, c.ref.column])),
      sql, '', [['orders', 'user_id', 'users', 'id']], []],
    ['Imported primary keys', text => importSql(text).schema.tables.map(t => t.columns.filter(c => c.pk).map(c => c.name)),
      sql, '-- no tables', [['id'], ['id']], []],
    ['SQL table structure', text => count(importSql(text).schema), sql, '', [2, 3], []],
    ['SQL dump names', text => tables(importSql(text).schema), sql, 'SELECT 1', names, []],
    ['Import Prisma', source => tables(flow.fromPrisma(source)), 'model User {\n id Int @id\n}', '', ['user'], []],
    ['Import Drizzle', source => count(flow.fromDrizzle(source)),
      "export const users = pgTable('users', {\n id: serial('id').primaryKey(),\n});", '', [1], []],
    ['Import DBML', source => tables(flow.fromDbml(source)), flow.toDbml(schema), '', names, []],
    ['Schema migration additions', s => /ADD COLUMN "?status"? text/.test(flow.migration(s, {
      ...s, tables: s.tables.map(t => t.name === 'orders' ? { ...t, columns: [...t.columns, { name: 'status', type: 'text' }] } : t),
    })), schema, empty, true, false],
    ['Export dbt key tests', s => flow.dbtFiles(s).some(f => f.path.endsWith('schema.yml') && f.text.includes('not_null')),
      schema, empty, true, false],
    ['Generate both handler styles', s => s.tables.map(t => [
      flow.crudHandlers(t, 'express').includes(t.name + 'Router.post'), flow.crudHandlers(t, 'fastapi').includes('@router.get'),
    ]), schema, empty, [[true, true], [true, true]], []],
    ['Index recommendations', text => flow.indexAdvice(schema, text).map(a => a.column).sort(),
      'SELECT * FROM orders o JOIN users u ON o.user_id = u.id WHERE o.total > 10', '', ['total', 'user_id'], []],
    ['Dispatch conditional flow', text => flow.flowFromFunction(text, 'run').includes('{'),
      'function run(x) {\n  if (!x) return 0;\n  return x;\n}', '', true, false],
    ['Import API operations', text => flow.openApiOps(text).length, operations, '{}', 2, 0],
    ['Export fetch client', text => /getOrders/.test(flow.fetchClient(flow.openApiOps(text))), operations, '{}', true, false],
    ['Missing API operations', text => flow.breakingChanges(flow.openApiOps(text), []).length, operations, '{}', 2, 0],
    ['State chart export', text => /"PAY": "Paid"/.test(flow.toXState(flow.parseStateDiagram(text))), machine, '', true, false],
    ['Database diagram text', s => flow.toDbml(s).includes('Table orders'), schema, empty, true, false],
    ['Drop tables in migration', s => /DROP TABLE/i.test(flow.migration(s, empty)), schema, empty, true, false],
    ['Extract class hierarchy', files => /Order <\|-- Invoice/.test(flow.umlFromCode(files)), entities, [], true, false],
    ['Generate class sources', text => ['ts', 'java', 'python'].map(lang => flow.classesFromUml(text, lang).includes('Invoice')),
      flow.umlFromCode(entities), '', [true, true, true], [false, false, false]],
    ['Import PlantUML', source => tables(flow.fromPlantUml(source)), flow.toPlantUml(schema), '', names, []],
    ['Export PlantUML', s => flow.toPlantUml(s).includes('orders'), schema, empty, true, false],
    ['Route sequence database participant', text => flow.sequenceFromRoute(text).includes('participant db'), route, '', true, false],
    ['Generate request handlers', text => flow.mswHandlers(flow.openApiOps(text)).includes("http.get('/orders'"), operations, '{}', true, false],
    ['Resolve lineage', text => flow.lineage(text).includes('orders_total'),
      'INSERT INTO report (amount) SELECT total FROM orders;', '', true, false],
    ['Parent before dependent seeds', s => Array.from(flow.seedData(s, 1).matchAll(/INSERT INTO (\w+)/g), m => m[1]),
      schema, empty, names, []],
    ['Quality checks for imported data', s => flow.qualityChecks(s).some(line => line.includes('users')), schema, empty, true, false],
    ['Identify use case participants', text => flow.useCases(text),
      'flowchart LR\n  U["Customer"] --> G1(["Place order"])', '', [{ actor: 'Customer', goal: 'Place order' }], []],
    ['Machine starts and transitions', text => {
      const parsed = flow.parseStateDiagram(text)
      return [parsed.initial || null, parsed.transitions.length]
    }, machine, '', ['Draft', 2], [null, 0]],
    ['Detect unreachable states', text => flow.unreachable(flow.parseStateDiagram(text)), machine, '', ['Lost'], []],
    ['Generate row policies', s => flow.rlsPolicies(s).includes('ENABLE ROW LEVEL SECURITY'), schema, empty, true, false],
    ['Infer missing sample fields', text => flow.fromMongoSamples(text).tables.flatMap(t =>
      t.columns.filter(c => c.nullable).map(c => c.name)), '{"orders":[{"_id":"1","paid":true},{"_id":"2"}]}', '{}', ['paid'], []],
    ['Recover two diagram formats', s => [flow.fromDbml(flow.toDbml(s)), flow.fromPlantUml(flow.toPlantUml(s))].map(count),
      schema, empty, [[2, 3], [2, 3]], [[], []]],
    ['Partition guidance by date', s => flow.partitionHints(s).some(hint => hint.includes('events')), dated, empty, true, false],
    ...[/without an index/, /timestamps/, /Personal data/].map(pattern => [
      'Report ' + pattern.source, s => flow.extraLint(s).some(f => pattern.test(f.text)), schema, empty, true, false,
    ]),
  ])
}
