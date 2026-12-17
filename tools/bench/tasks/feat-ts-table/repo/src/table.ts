// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Plain-text tables for the report e-mails.
 *
 *   renderTable([{ title: 'name', key: 'name' }, { title: 'qty', key: 'qty' }], [{ name: 'apple', qty: 3 }])
 *
 *   name  | qty
 *   ------+----
 *   apple | 3
 *
 * Each column is as wide as its longest cell (the title included). Cells are padded with spaces, joined with " | ",
 * and the line under the titles uses "-" joined with "-+-". Values are written with String(); null and undefined
 * become empty cells. Trailing spaces are removed from every line, and lines are joined with "\n".
 */
export interface Column {
  title: string;
  key: string;
}

export type Row = Record<string, unknown>;

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

export function renderTable(columns: Column[], rows: Row[]): string {
  if (!columns.length) throw new RangeError('a table needs at least one column');
  const cells = rows.map((row) => columns.map((column) => text(row[column.key])));
  const widths = columns.map((column, i) => Math.max(column.title.length, ...cells.map((line) => line[i].length)));
  const line = (values: string[]) => values.map((value, i) => value.padEnd(widths[i])).join(' | ').trimEnd();
  const rule = widths.map((width) => '-'.repeat(width)).join('-+-');
  return [line(columns.map((column) => column.title)), rule, ...cells.map(line)].join('\n');
}
