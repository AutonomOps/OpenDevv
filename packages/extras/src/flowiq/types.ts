/**
 * extras/flowiq/types.ts
 *
 * Shared Flow IQ types and constants: output dialects of the schema designer, saved diagram documents and versions,
 * the artefact-deck tabs, and the system prompt plus JSON shape used when the model designs a schema.
 */
import type { XProject } from '../files';
import type { SqlDialect } from './schema/dialects';
import type { Schema } from './schema/model';

export type Dialect = SqlDialect | 'mongodb' | 'prisma' | 'drizzle';

export const DIALECTS: { id: Dialect; label: string; lang: string; ext: string }[] = [
  { id: 'postgres', label: 'PostgreSQL', lang: 'sql', ext: 'sql' },
  { id: 'mysql', label: 'MySQL', lang: 'sql', ext: 'sql' },
  { id: 'sqlite', label: 'SQLite', lang: 'sql', ext: 'sql' },
  { id: 'mssql', label: 'SQL Server', lang: 'sql', ext: 'sql' },
  { id: 'oracle', label: 'Oracle 23ai', lang: 'sql', ext: 'sql' },
  { id: 'mongodb', label: 'MongoDB', lang: 'javascript', ext: 'js' },
  { id: 'prisma', label: 'Prisma', lang: 'prisma', ext: 'prisma' },
  { id: 'drizzle', label: 'Drizzle', lang: 'typescript', ext: 'ts' },
];

export const isSqlDialect = (d: Dialect): d is SqlDialect => d === 'postgres' || d === 'mysql' || d === 'sqlite' || d === 'mssql' || d === 'oracle';

export interface DiagramDoc {
  title: string;
  mermaid: string;
  notes: string[];
  artefact: string;
  at: number;
  model: string;
  prompt: string;
}

/** One saved result: a diagram for a type, or a schema. */
export interface Version {
  tab: string;
  doc?: DiagramDoc;
  schema?: Schema;
  source?: string;
  /** Project registry fields for display only. Never save file contents or access handles here. */
  sourceProject?: Pick<XProject, 'kind' | 'name'>;
}

export type SchemaDeck = 'code' | 'crud' | 'types' | 'query' | 'lint' | 'json';
export type DiagramDeck = 'source' | 'artefact' | 'notes';

export const SCHEMA_SYSTEM = `You are a principal database architect. Design a normalised relational schema that a senior engineer would ship.
Rules: snake_case plural table names; every table has a primary key (uuid with default "uuid" unless told otherwise); foreign keys reference primary keys and carry an onDelete rule (cascade for owned rows, restrict for history, set null for optional links); columns are NOT NULL unless a value is genuinely optional (then "nullable": true); money is decimal(12,2); timestamps are timestamptz with default "now" (created_at, updated_at on entity tables); statuses are enum(v1,v2,...); link tables use a composite primary key; add indexes for the filters the product obviously needs.
Types come from this vocabulary only: uuid, text, varchar(n), char(n), int, bigint, smallint, serial, bigserial, decimal(p,s), float, bool, date, timestamp, timestamptz, time, json, jsonb, enum(a,b,c), bytes, vector(n). Defaults are "now", "uuid", true/false, numbers or literal values.`;

export const SCHEMA_SHAPE = `{"name": "short schema name", "tables": [{"name": "orders", "note": "one line", "columns": [{"name": "id", "type": "uuid", "pk": true, "default": "uuid"}, {"name": "customer_id", "type": "uuid", "references": "customers.id", "onDelete": "restrict"}, {"name": "status", "type": "enum(pending,paid,shipped)", "default": "pending"}, {"name": "note", "type": "text", "nullable": true}], "indexes": [{"columns": ["customer_id", "created_at"]}]}], "notes": ["2 to 4 design decisions worth knowing"]}`;
