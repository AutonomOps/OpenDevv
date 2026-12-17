// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * Plain-text tables for the report e-mails.
 *
 *   renderTable([{ title: 'name', key: 'name' }, { title: 'qty', key: 'qty', align: 'right' }], [{ name: 'apple', qty: 3 }])
 *
 *   name  | qty
 *   ------+----
 *   apple |   3
 *
 * Each column is as wide as its longest cell (the title included), or `maxWidth` when that is smaller: a longer cell
 * is cut to maxWidth - 1 characters followed by "…". Cells are aligned left (default), right or center (an odd
 * leftover space goes on the right), joined with " | ", and the line under the titles uses "-" joined with "-+-".
 * Values are written with String(); null and undefined become empty cells. Trailing spaces are removed from every
 * line, and lines are joined with "\n".
 */
export type Align = 'left' | 'right' | 'center';

export interface Column {
  title: string;
  key: string;
  align?: Align;
  maxWidth?: number;
}

export type Row = Record<string, unknown>;

const ALIGNS = ['left', 'right', 'center'];

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

const fit = (value: string, max: number | undefined): string =>
  max !== undefined && value.length > max ? value.slice(0, max - 1) + '…' : value;

function place(value: string, width: number, align: Align): string {
  const extra = width - value.length;
  if (align === 'right') return ' '.repeat(extra) + value;
  if (align === 'center') {
    const left = Math.floor(extra / 2);
    return ' '.repeat(left) + value + ' '.repeat(extra - left);
  }
  return value + ' '.repeat(extra);
}

export function renderTable(columns: Column[], rows: Row[]): string {
  if (!columns.length) throw new RangeError('a table needs at least one column');
  for (const column of columns) {
    if (column.align !== undefined && !ALIGNS.includes(column.align)) throw new RangeError(`unknown align: ${column.align}`);
    if (column.maxWidth !== undefined && (!Number.isInteger(column.maxWidth) || column.maxWidth < 1)) {
      throw new RangeError('maxWidth must be a positive integer');
    }
  }
  const titles = columns.map((column) => fit(column.title, column.maxWidth));
  const cells = rows.map((row) => columns.map((column) => fit(text(row[column.key]), column.maxWidth)));
  const widths = columns.map((_, i) => Math.max(titles[i].length, ...cells.map((line) => line[i].length)));
  const line = (values: string[]) =>
    values.map((value, i) => place(value, widths[i], columns[i].align ?? 'left')).join(' | ').trimEnd();
  const rule = widths.map((width) => '-'.repeat(width)).join('-+-');
  return [line(titles), rule, ...cells.map(line)].join('\n');
}
