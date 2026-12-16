/**
 * extras/flowiq/schema/importSql.ts
 *
 * Reads an existing schema into the model: CREATE TABLE (columns, inline and table-level keys, REFERENCES, CHECK …
 * IN (…) enums, identity / AUTO_INCREMENT), CREATE TYPE … AS ENUM, CREATE [UNIQUE] INDEX and ALTER TABLE … ADD
 * FOREIGN KEY / PRIMARY KEY, in PostgreSQL, MySQL, SQLite, SQL Server and Oracle spellings. Tolerant by design:
 * statements it does not understand are reported as warnings instead of failing the import.
 */
import { ident, normalizeDefault, normalizeType, parseType, type Column, type OnDelete, type Schema, type Table } from './model';

const stripComments = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const unq = (s: string) => s.trim().replace(/^[`"[]+|[`"\]]+$/g, '');
/** Last part of a possibly qualified, possibly quoted name: [dbo].[users] → users, public."Users" → Users. */
const nameOf = (s: string) => ident(unq(String(s).split('.').pop() || s));

/** Splits on `sep` outside parentheses and single-quoted strings. */
function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  let quoted = false;
  for (const ch of s) {
    if (quoted) { cur += ch; if (ch === "'") quoted = false; continue; }
    if (ch === "'") { quoted = true; cur += ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === sep && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The text inside the parenthesis that opens at `open`, honouring nesting and quotes. */
function parenBody(s: string, open: number): string | null {
  let depth = 0;
  let quoted = false;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (ch === "'") quoted = false; continue; }
    if (ch === "'") quoted = true;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return s.slice(open + 1, i);
  }
  return null;
}

const ruleOf = (txt: string): OnDelete | undefined => {
  const m = /ON\s+DELETE\s+(CASCADE|SET\s+NULL|RESTRICT|NO\s+ACTION)/i.exec(txt);
  return m ? (m[1].toLowerCase().replace(/\s+/g, ' ') as OnDelete) : undefined;
};
const colList = (s: string) => splitTop(s).map((c) => nameOf(c.replace(/\s+(ASC|DESC)\b.*$/i, '')));
const values = (s: string) => splitTop(s).map((v) => v.trim().replace(/^'(.*)'$/, '$1').replace(/''/g, "'"));

/** Where the type ends and the column constraints begin. */
const CONSTRAINT_START = /\s+(?:NOT\s+NULL|NULL|DEFAULT|PRIMARY\s+KEY|UNIQUE|REFERENCES|CHECK|CONSTRAINT|GENERATED|AUTO_INCREMENT|AUTOINCREMENT|IDENTITY|COLLATE|COMMENT|ON\s+UPDATE|CHARACTER\s+SET|SPARSE|VISIBLE|INVISIBLE)\b/i;

function parseColumn(def: string, enums: Map<string, string[]>): Column | null {
  const m = /^("[^"]+"|`[^`]+`|\[[^\]]+\]|[\w$]+)\s+([\s\S]+)$/.exec(def.trim());
  if (!m) return null;
  const name = nameOf(m[1]);
  const rest = m[2];
  const cut = rest.search(CONSTRAINT_START);
  let typeTxt = (cut >= 0 ? rest.slice(0, cut) : rest).trim();
  const cons = cut >= 0 ? rest.slice(cut) : '';
  typeTxt = typeTxt.replace(/\b(UNSIGNED|SIGNED|ZEROFILL)\b/gi, '').replace(/\(\s*\d+\s*\)\s+(WITH(?:OUT)?\s+TIME\s+ZONE)/i, ' $1').replace(/\s+/g, ' ').trim();
  let type = normalizeType(typeTxt);
  const custom = enums.get(nameOf(typeTxt));
  if (custom) type = `enum(${custom.join(',')})`;
  const col: Column = { name, type };
  if (/\bPRIMARY\s+KEY\b/i.test(cons)) col.pk = true;
  if (/\bUNIQUE\b/i.test(cons)) col.unique = true;
  if (!/\bNOT\s+NULL\b/i.test(cons) && !col.pk) col.nullable = true;
  const dm = /\bDEFAULT\s+('(?:[^']|'')*'|\((?:[^()]|\([^()]*\))*\)|[\w.]+\s*\([^)]*\)|[^\s,]+)/i.exec(cons);
  if (dm) col.default = normalizeDefault(dm[1]);
  const rm = /\bREFERENCES\s+([\w."`[\]]+)\s*(?:\(([^)]*)\))?/i.exec(cons);
  if (rm) {
    col.ref = { table: nameOf(rm[1]), column: rm[2] ? colList(rm[2])[0] : 'id' };
    const rule = ruleOf(cons);
    if (rule) col.ref.onDelete = rule;
  }
  const cm = /\bCHECK\s*\(\s*[`"[]?\w+[`"\]]?\s+IN\s*\(([^)]*)\)\s*\)/i.exec(cons);
  if (cm && /^(text|varchar|char)/.test(type)) col.type = `enum(${values(cm[1]).join(',')})`;
  const base = parseType(col.type).base;
  if (/\b(GENERATED\s+(ALWAYS|BY\s+DEFAULT)(\s+ON\s+NULL)?\s+AS\s+IDENTITY|AUTO_?INCREMENT|IDENTITY\s*\()/i.test(cons) && /^(int|smallint|bigint|decimal)/.test(base)) {
    col.type = base === 'bigint' ? 'bigserial' : 'serial';
    delete col.default;
  }
  if (col.pk) delete col.nullable;
  return col;
}

function parseTable(name: string, body: string, enums: Map<string, string[]>, warnings: string[]): Table {
  const t: Table = { name, columns: [], indexes: [] };
  const col = (n: string) => t.columns.find((c) => c.name === n);
  for (const part of splitTop(body)) {
    const p = part.trim();
    let m: RegExpExecArray | null;
    if ((m = /^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*(?:CLUSTERED\s+|NONCLUSTERED\s+)?\(([^)]*)\)/i.exec(p))) {
      for (const c of colList(m[1])) { const x = col(c); if (x) { x.pk = true; delete x.nullable; } }
      continue;
    }
    if ((m = /^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+([\w."`[\]]+)\s*\(([^)]*)\)/i.exec(p))) {
      const from = colList(m[1]);
      const to = colList(m[3]);
      const rule = ruleOf(p);
      from.forEach((c, i) => { const x = col(c); if (x) x.ref = { table: nameOf(m![2]), column: to[i] || to[0] || 'id', ...(rule ? { onDelete: rule } : {}) }; });
      continue;
    }
    if ((m = /^(?:CONSTRAINT\s+\S+\s+)?UNIQUE\s*(?:KEY|INDEX)?\s*(?:[\w`"]+\s*)?\(([^)]*)\)/i.exec(p))) {
      const cols = colList(m[1]);
      if (cols.length === 1 && col(cols[0])) col(cols[0])!.unique = true;
      else t.indexes.push({ columns: cols, unique: true });
      continue;
    }
    if ((m = /^(?:KEY|INDEX)\s+(?:[\w`"]+\s*)?\(([^)]*)\)/i.exec(p))) { t.indexes.push({ columns: colList(m[1]) }); continue; }
    if (/^(?:CONSTRAINT\s+\S+\s+)?CHECK\b/i.test(p)) {
      const cm = /CHECK\s*\(\s*[`"[]?(\w+)[`"\]]?\s+IN\s*\(([^)]*)\)\s*\)/i.exec(p);
      const x = cm && col(nameOf(cm[1]));
      if (x && cm && /^(text|varchar|char)/.test(x.type)) x.type = `enum(${values(cm[2]).join(',')})`;
      continue;
    }
    if (/^(CONSTRAINT|EXCLUDE|PERIOD|FULLTEXT|SPATIAL)\b/i.test(p)) continue;
    const c = parseColumn(p, enums);
    if (c) t.columns.push(c);
    else warnings.push(`${name}: could not read "${p.slice(0, 50)}"`);
  }
  return t;
}

export interface ImportResult {
  schema: Schema;
  warnings: string[];
}

/** Builds a schema from SQL text. Statements other than the supported ones are listed in `warnings`. */
export function importSql(sql: string, name = 'Imported schema'): ImportResult {
  const warnings: string[] = [];
  const enums = new Map<string, string[]>();
  const tables: Table[] = [];
  const find = (n: string) => tables.find((x) => x.name === nameOf(n));
  for (const raw of splitTop(stripComments(sql), ';')) {
    const st = raw.trim().replace(/\s+/g, ' ');
    if (!st) continue;
    let m: RegExpExecArray | null;
    if ((m = /^CREATE TYPE ([\w."`[\]]+) AS ENUM \(([\s\S]*)\)$/i.exec(st))) { enums.set(nameOf(m[1]), values(m[2])); continue; }
    if ((m = /^CREATE (?:OR REPLACE )?(?:GLOBAL |LOCAL )?(?:TEMP(?:ORARY)? )?(?:UNLOGGED )?TABLE (?:IF NOT EXISTS )?([\w."`[\]]+) ?\(/i.exec(st))) {
      const body = parenBody(st, m[0].length - 1);
      if (body == null) { warnings.push(`Unbalanced parentheses in ${m[1]}`); continue; }
      tables.push(parseTable(nameOf(m[1]), body, enums, warnings));
      continue;
    }
    if ((m = /^CREATE (UNIQUE )?(?:CLUSTERED |NONCLUSTERED )?INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?([\w."`[\]]+) ON ([\w."`[\]]+) ?(?:USING \w+ ?)?\(([^)]*)\)/i.exec(st))) {
      const t = find(m[3]);
      if (t) t.indexes.push({ name: nameOf(m[2]), columns: colList(m[4]), ...(m[1] ? { unique: true } : {}) });
      continue;
    }
    if ((m = /^ALTER TABLE (?:ONLY )?(?:IF EXISTS )?([\w."`[\]]+) ADD (?:CONSTRAINT \S+ )?FOREIGN KEY ?\(([^)]*)\) ?REFERENCES ([\w."`[\]]+) ?\(([^)]*)\)(.*)$/i.exec(st))) {
      const t = find(m[1]);
      const from = colList(m[2]);
      const to = colList(m[4]);
      const rule = ruleOf(m[5]);
      from.forEach((c, i) => { const x = t?.columns.find((y) => y.name === c); if (x) x.ref = { table: nameOf(m![3]), column: to[i] || to[0], ...(rule ? { onDelete: rule } : {}) }; });
      continue;
    }
    if ((m = /^ALTER TABLE (?:ONLY )?([\w."`[\]]+) ADD (?:CONSTRAINT \S+ )?PRIMARY KEY ?\(([^)]*)\)/i.exec(st))) {
      const t = find(m[1]);
      for (const c of colList(m[2])) { const x = t?.columns.find((y) => y.name === c); if (x) { x.pk = true; delete x.nullable; } }
      continue;
    }
    if (/^(CREATE|ALTER) /i.test(st)) warnings.push(`Skipped: ${st.slice(0, 70)}${st.length > 70 ? '…' : ''}`);
  }
  if (!tables.length) warnings.unshift('No CREATE TABLE statements found.');
  return { schema: { name, tables }, warnings };
}
