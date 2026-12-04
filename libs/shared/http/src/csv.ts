import { CSV_FORMULA_PREFIXES, CSV_LINE_BREAK, UTF8_BOM } from './http.constants.js';
import type { CsvCell } from './http.types.js';

// A CSV file (RFC 4180) a spreadsheet opens as is: UTF-8 with a byte order mark, CRLF lines,
// quoted where needed. A text starting like a formula is prefixed with an apostrophe, so that a
// name a customer chose never runs in the admin's spreadsheet (docs/SECURITY.md).
export function toCsv(columns: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [columns, ...rows].map((row) => row.map(csvCell).join(','));
  return `${UTF8_BOM}${lines.join(CSV_LINE_BREAK)}${CSV_LINE_BREAK}`;
}

function csvCell(value: CsvCell): string {
  if (value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    return String(value);
  }
  const text = CSV_FORMULA_PREFIXES.some((prefix) => value.startsWith(prefix))
    ? `'${value}`
    : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
