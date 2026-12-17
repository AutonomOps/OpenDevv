// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * CSV reading for the contact import.
 *
 * parseLine(line, delimiter = ',') splits one record into its fields:
 *   - fields are separated by the delimiter, a single character;
 *   - a field that starts with a double quote is quoted: it runs to the closing quote, may contain the delimiter,
 *     and the quotes around it are not part of the value;
 *   - inside a quoted field, two double quotes ("") stand for one double quote;
 *   - empty fields are kept, including a trailing one: "a,,c" has three fields and so does "a,b,";
 *   - whitespace is part of the field and is kept as it is.
 * parseCsv(text, delimiter) splits text into lines (LF or CRLF), skips blank lines and parses every other line.
 * Quoted fields cannot span lines.
 * toObjects(text, delimiter) uses the first record as the header and returns one object per following record.
 */
export function parseLine(line, delimiter = ',') {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      fields.push(field);
      field = '';
    } else field += ch;
  }
  fields.push(field);
  return fields;
}

export function parseCsv(text, delimiter = ',') {
  return String(text)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => parseLine(line, delimiter));
}

/** Records as objects keyed by the header row. A missing value becomes an empty string. */
export function toObjects(text, delimiter = ',') {
  const [header = [], ...rows] = parseCsv(text, delimiter);
  return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ''])));
}
