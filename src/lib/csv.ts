// RFC 4180 CSV for the library import (machine-made IMDb and Letterboxd exports, a few MB at most) and its
// report download. One pass over the text; no dependency.

const QUOTE = 34;
const COMMA = 44;
const LF = 10;
const CR = 13;

const MAX_CELLS = 256;

/** A damaged file. The UI shows `code` and `row` as a translated message; `message` is for logs and tests. */
export class CsvError extends Error {
  readonly code = "damaged";
  constructor(readonly row: number) {
    super(`This file looks damaged (row ${row}).`);
    this.name = "CsvError";
  }
}

/**
 * Records with their row number as a spreadsheet shows them (header = 1), counted by record so a quoted line
 * break never shifts later numbers. Strips one leading BOM; a record ends at CRLF, LF or a lone CR; blank lines
 * are skipped. Quoted fields may hold commas, `""` and line breaks; unquoted ones are taken verbatim. An
 * unterminated quote, or text after a closing quote, throws a CsvError naming the record's row, and so does a
 * record of more than MAX_CELLS cells. Parsing stops once `maxRecords` records are read, so a hostile file
 * cannot grow memory without bound: the caller sees `maxRecords` records and knows there may be more.
 */
export function parseCsv(input: string, maxRecords = Infinity): { row: number; cells: string[] }[] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const out: { row: number; cells: string[] }[] = [];
  let cells: string[] = [];
  const endRecord = () => {
    if (cells.length > 1 || cells[0] !== "") out.push({ row: out.length + 1, cells });
    cells = [];
  };
  const add = (value: string) => {
    if (cells.length >= MAX_CELLS) throw new CsvError(out.length + 1);
    cells.push(value);
  };
  let i = 0;
  while (i < text.length && out.length < maxRecords) {
    if (text.charCodeAt(i) === QUOTE) {
      let value = "";
      let start = i + 1;
      for (;;) {
        const close = text.indexOf('"', start);
        if (close === -1) throw new CsvError(out.length + 1);
        value += text.slice(start, close);
        if (text.charCodeAt(close + 1) !== QUOTE) {
          i = close + 1;
          break;
        }
        value += '"';
        start = close + 2;
      }
      const next = text.charCodeAt(i);
      if (i < text.length && next !== COMMA && next !== LF && next !== CR) throw new CsvError(out.length + 1);
      add(value);
    } else {
      let end = i;
      while (end < text.length) {
        const c = text.charCodeAt(end);
        if (c === COMMA || c === LF || c === CR) break;
        end++;
      }
      add(text.slice(i, end));
      i = end;
    }
    if (i >= text.length) break;
    const c = text.charCodeAt(i);
    if (c === COMMA) {
      i++;
      if (i >= text.length) add("");
      continue;
    }
    i += c === CR && text.charCodeAt(i + 1) === LF ? 2 : 1;
    endRecord();
  }
  if (cells.length && out.length < maxRecords) endRecord();
  return out;
}

// A spreadsheet reads a cell starting with one of these as a formula: = + - @ tab CR.
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * A CSV for spreadsheets: a UTF-8 BOM (so Excel shows accents), CRLF line ends, RFC 4180 quoting, and a
 * leading `'` on any cell a spreadsheet would run as a formula (so the film "+1" reads `'+1`).
 */
export function toCsv(rows: string[][]): string {
  const cell = (raw: string) => {
    const value = FORMULA_START.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
