/**
 * CSV engine: delimited text to JSON and JSON to delimited text.
 *
 * Used by the CSV and JSON converter and its JSON-to-CSV route. The parser
 * (Papa Parse) is loaded the first time either function runs, so importing
 * this module costs a page nothing.
 *
 * The functions return the converted text together with the facts a tool
 * needs to describe what happened (rows, columns, the delimiter found). They
 * do not write sentences: wording belongs to the tool that shows it.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Delimiter = 'auto' | 'comma' | 'semicolon' | 'tab' | 'pipe';
export type DelimiterName = Exclude<Delimiter, 'auto'>;

const DELIMITERS: Record<DelimiterName, string> = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
};

const DELIMITER_NAMES: Record<string, DelimiterName> = {
  ',': 'comma',
  ';': 'semicolon',
  '\t': 'tab',
  '|': 'pipe',
};

export type CsvReadOptions = {
  /** `auto` picks whichever delimiter splits the first rows most consistently. */
  delimiter: Delimiter;
  /** Treat the first row as column names and return objects. */
  header: boolean;
  /**
   * Turn `42`, `3.5`, `true` and `false` into numbers and booleans. Dates, and
   * whole numbers too long to hold exactly, stay as text.
   */
  detectTypes: boolean;
};

export type CsvToJsonResult = {
  /** Pretty-printed JSON: an array of objects, or of arrays without a header. */
  output: string;
  rows: number;
  /** Null when there is no header row, so no fixed set of columns. */
  columns: number | null;
  /** The delimiter that was used; `custom` if detection chose something unusual. */
  delimiter: DelimiterName | 'custom';
  /** Rows whose field count differed from the header's. */
  ragged: number;
};

export type CsvWriteOptions = {
  /** `auto` writes commas. */
  delimiter: Delimiter;
  /** Write the column names as the first row. */
  header: boolean;
  /**
   * Prefix text that a spreadsheet would run as a formula (it starts with =,
   * +, -, @, tab or carriage return) with an apostrophe, header names included.
   */
  escapeFormulas: boolean;
};

export type JsonToCsvResult = {
  output: string;
  rows: number;
  /** Null for an array of arrays, which has no named columns. */
  columns: number | null;
  /** Cells that `escapeFormulas` prefixed with an apostrophe. */
  escaped: number;
};

/** Renames blank and repeated header names so no column is silently dropped. */
export function uniqueHeaders(headers: string[]): string[] {
  const used = new Set<string>();
  return headers.map((raw, index) => {
    const base = raw.trim() || `column_${index + 1}`;
    let name = base;
    // Keep counting past names the file already uses: "x, x, x_2" must not produce two "x_2".
    for (let copy = 2; used.has(name); copy += 1) name = `${base}_${copy}`;
    used.add(name);
    return name;
  });
}

type JsonCell = string | number | boolean | null;

// The number shapes the parser's own type detection accepts, so "1e3", ".5" and " 42 " still count.
const NUMBER = /^\s*-?(\d+\.?|\.\d+|\d+\.\d+)([eE][-+]?\d+)?\s*$/;

/**
 * Types one cell. The parser's own detection is not used because it also turns ISO timestamps
 * into Date objects, which come back out in UTC with the offset the person wrote gone.
 */
function detectType(cell: string): JsonCell {
  if (cell === '') return null;
  if (cell === 'true' || cell === 'TRUE') return true;
  if (cell === 'false' || cell === 'FALSE') return false;
  if (NUMBER.test(cell)) {
    const number = Number.parseFloat(cell);
    // A whole number past 2^53 cannot be held exactly, so it stays as the text that was written.
    if (Number.isSafeInteger(number) || (Number.isFinite(number) && !Number.isInteger(number))) {
      return number;
    }
  }
  return cell;
}

export async function csvToJson(csv: string, options: CsvReadOptions): Promise<CsvToJsonResult> {
  const { default: Papa } = await import('papaparse');
  const text = csv.replace(/^﻿/, '');
  if (!text.trim()) throw new ToolError(s.noCsv);

  const parsed = Papa.parse<string[]>(text, {
    delimiter: options.delimiter === 'auto' ? '' : DELIMITERS[options.delimiter],
    delimitersToGuess: [',', ';', '\t', '|'],
    // Only truly blank lines: a row such as ",," is a record whose values are all empty.
    skipEmptyLines: true,
    header: false,
  });

  const fatal = parsed.errors.find((error) => error.type === 'Quotes');
  if (fatal) {
    throw new ToolError(s.quotingProblem, {
      detail: s.quotingDetail(fatal.message, typeof fatal.row === 'number' ? fatal.row + 1 : null),
    });
  }

  const rows = parsed.data;
  if (rows.length === 0) throw new ToolError(s.noCsv);
  const delimiter = DELIMITER_NAMES[parsed.meta.delimiter] ?? 'custom';
  const typed = (cell: string): JsonCell => (options.detectTypes ? detectType(cell) : cell);

  if (!options.header) {
    return {
      output: JSON.stringify(
        rows.map((row) => row.map(typed)),
        null,
        2,
      ),
      rows: rows.length,
      columns: null,
      delimiter,
      ragged: 0,
    };
  }

  // The header row is never typed: a column called "007" or "1.50" keeps its name.
  const [headerRow = [], ...body] = rows;
  const headers = uniqueHeaders(headerRow);
  let ragged = 0;
  const records = body.map((row) => {
    if (row.length !== headers.length) ragged += 1;
    // Each record is written as text, pair by pair. Building an object first would move
    // number-like names such as "2024" ahead of the others and lose a column named "__proto__".
    const members = headers.map((header, index) => {
      const cell = row[index];
      const value = cell === undefined ? (options.detectTypes ? null : '') : typed(cell);
      return `    ${JSON.stringify(header)}: ${JSON.stringify(value)}`;
    });
    return `  {\n${members.join(',\n')}\n  }`;
  });

  return {
    output: records.length === 0 ? '[]' : `[\n${records.join(',\n')}\n]`,
    rows: records.length,
    columns: headers.length,
    delimiter,
    ragged,
  };
}

// JSON.parse cannot be used to read the rows: it rounds whole numbers past 2^53, and the objects
// it builds list number-like keys such as "2024" first. So the text is checked with JSON.parse and
// then walked directly. The helpers below assume text that JSON.parse has already accepted.

/** Where a value sits in the JSON text; `end` is exclusive. */
type Span = { start: number; end: number };
type Member = Span & { key?: string };

const QUOTE = 34;
const BACKSLASH = 92;

function isJsonSpace(char: string | undefined): boolean {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t';
}

function skipSpace(text: string, at: number): number {
  let index = at;
  while (isJsonSpace(text[index])) index += 1;
  return index;
}

/** The index just past the string whose opening quote is at `at`. */
function stringEnd(text: string, at: number): number {
  let index = at + 1;
  while (index < text.length) {
    const code = text.charCodeAt(index);
    if (code === QUOTE) return index + 1;
    index += code === BACKSLASH ? 2 : 1;
  }
  return text.length;
}

/** The index just past the value that starts at `at`. */
function valueEnd(text: string, at: number): number {
  const first = text[at];
  if (first === '"') return stringEnd(text, at);
  if (first === '{' || first === '[') {
    let depth = 0;
    let index = at;
    while (index < text.length) {
      const char = text[index];
      if (char === '"') {
        index = stringEnd(text, index);
        continue;
      }
      if (char === '{' || char === '[') {
        depth += 1;
      } else if (char === '}' || char === ']') {
        depth -= 1;
        if (depth === 0) return index + 1;
      }
      index += 1;
    }
    return text.length;
  }
  // A number, true, false or null runs until the next piece of punctuation.
  let index = at + 1;
  while (index < text.length) {
    const char = text[index];
    if (char === ',' || char === ']' || char === '}' || isJsonSpace(char)) break;
    index += 1;
  }
  return index;
}

/** The direct children of the array or object that opens at `open`, in the order written. */
function children(text: string, open: number): Member[] {
  const keyed = text[open] === '{';
  const found: Member[] = [];
  let at = skipSpace(text, open + 1);
  while (at < text.length && text[at] !== '}' && text[at] !== ']') {
    let key: string | undefined;
    if (keyed) {
      const keyEnd = stringEnd(text, at);
      key = JSON.parse(text.slice(at, keyEnd)) as string;
      // Step over the colon.
      at = skipSpace(text, skipSpace(text, keyEnd) + 1);
    }
    const end = valueEnd(text, at);
    found.push({ key, start: at, end });
    at = skipSpace(text, end);
    if (text[at] === ',') at = skipSpace(text, at + 1);
  }
  return found;
}

/** A nested value as it was written, minus the whitespace between its tokens. */
function compactJson(text: string): string {
  let output = '';
  let index = 0;
  while (index < text.length) {
    if (text[index] === '"') {
      const end = stringEnd(text, index);
      output += text.slice(index, end);
      index = end;
    } else {
      if (!isJsonSpace(text[index])) output += text[index];
      index += 1;
    }
  }
  return output;
}

// The characters that make a spreadsheet treat a cell as a formula when it opens a CSV file.
const FORMULA_START = /^[=+\-@\t\r]/;
// A signed number is read as a number, not run, so "-5" and "+3,20" need no protection.
const SIGNED_NUMBER = /^[+-]\d+(?:[.,]\d+)*$/;

/** True for text that a spreadsheet would try to evaluate instead of display. */
export function looksLikeFormula(text: string): boolean {
  return FORMULA_START.test(text) && !SIGNED_NUMBER.test(text);
}

export async function jsonToCsv(json: string, options: CsvWriteOptions): Promise<JsonToCsvResult> {
  const { default: Papa } = await import('papaparse');
  if (!json.trim()) throw new ToolError(s.noJson);

  try {
    JSON.parse(json);
  } catch (cause) {
    throw new ToolError(s.invalidJson, {
      detail: cause instanceof Error ? cause.message : undefined,
      cause,
    });
  }

  const top = skipSpace(json, 0);
  const rows: Span[] | null =
    json[top] === '['
      ? children(json, top)
      : json[top] === '{'
        ? [{ start: top, end: valueEnd(json, top) }]
        : null;
  if (!rows) throw new ToolError(s.notTabular, { detail: s.notTabularDetail });
  if (rows.length === 0) throw new ToolError(s.emptyArray);

  let escaped = 0;
  const guard = (text: string): string => {
    if (!options.escapeFormulas || !looksLikeFormula(text)) return text;
    escaped += 1;
    return `'${text}`;
  };
  const cellText = (span: Span | undefined): string => {
    if (!span) return '';
    const source = json.slice(span.start, span.end);
    if (source.startsWith('"')) return guard(JSON.parse(source) as string);
    if (source.startsWith('{') || source.startsWith('[')) return compactJson(source);
    // true, false, or a number copied digit for digit so that a long id is not rounded.
    return source === 'null' ? '' : source;
  };

  const delimiter = options.delimiter === 'auto' ? ',' : DELIMITERS[options.delimiter];
  const config = { delimiter, newline: '\n', header: options.header };

  if (rows.every((row) => json[row.start] === '[')) {
    const data = rows.map((row) => children(json, row.start).map(cellText));
    return { output: Papa.unparse(data, config), rows: data.length, columns: null, escaped };
  }

  if (!rows.every((row) => json[row.start] === '{')) {
    throw new ToolError(s.notTabular, { detail: s.mixedRowsDetail });
  }

  // A Map per record: it keeps the keys in the order written, and a repeated key keeps its last
  // value, as JSON.parse would.
  const records = rows.map((row) => {
    const record = new Map<string, Span>();
    for (const member of children(json, row.start)) record.set(member.key ?? '', member);
    return record;
  });
  const columns: string[] = [];
  const known = new Set<string>();
  for (const record of records) {
    for (const key of record.keys()) {
      if (!known.has(key)) {
        known.add(key);
        columns.push(key);
      }
    }
  }
  const fields = options.header ? columns.map(guard) : columns;
  const data = records.map((record) => columns.map((column) => cellText(record.get(column))));
  return {
    output: Papa.unparse({ fields, data }, config),
    rows: records.length,
    columns: columns.length,
    escaped,
  };
}
