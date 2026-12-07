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
  const headerPrefixes = headers.map((header) => `    ${JSON.stringify(header)}: `);
  let ragged = 0;
  const records = body.map((row) => {
    if (row.length !== headers.length) ragged += 1;
    // Each record is written as text, pair by pair. Building an object first would move
    // number-like names such as "2024" ahead of the others and lose a column named "__proto__".
    const members = new Array<string>(headers.length);
    for (let index = 0; index < headers.length; index += 1) {
      const cell = row[index];
      const value = cell === undefined ? (options.detectTypes ? null : '') : typed(cell);
      members[index] = `${headerPrefixes[index]}${JSON.stringify(value)}`;
    }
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

const QUOTE = 34;
const COMMA = 44;
const OPEN_BRACKET = 91;
const BACKSLASH = 92;
const CLOSE_BRACKET = 93;
const OPEN_BRACE = 123;
const CLOSE_BRACE = 125;

function isJsonSpaceCode(code: number): boolean {
  return code === 32 || code === 10 || code === 13 || code === 9;
}

function skipSpace(text: string, at: number): number {
  let index = at;
  while (index < text.length && isJsonSpaceCode(text.charCodeAt(index))) index += 1;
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

/** Decodes a JSON string token `[start, end)` without JSON.parse when it has no escapes. */
function decodeJsonString(text: string, start: number, end: number): string {
  const backslash = text.indexOf('\\', start + 1);
  if (backslash === -1 || backslash >= end - 1) return text.slice(start + 1, end - 1);
  return JSON.parse(text.slice(start, end)) as string;
}

/** The index just past the value that starts at `at`. */
function valueEnd(text: string, at: number): number {
  const first = text.charCodeAt(at);
  if (first === QUOTE) return stringEnd(text, at);
  if (first === OPEN_BRACE || first === OPEN_BRACKET) {
    let depth = 0;
    let index = at;
    while (index < text.length) {
      const code = text.charCodeAt(index);
      if (code === QUOTE) {
        index = stringEnd(text, index);
        continue;
      }
      if (code === OPEN_BRACE || code === OPEN_BRACKET) {
        depth += 1;
      } else if (code === CLOSE_BRACE || code === CLOSE_BRACKET) {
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
    const code = text.charCodeAt(index);
    if (code === COMMA || code === CLOSE_BRACKET || code === CLOSE_BRACE || isJsonSpaceCode(code)) {
      break;
    }
    index += 1;
  }
  return index;
}

/** A nested value as it was written, minus the whitespace between its tokens. */
function compactJson(text: string, start: number, end: number): string {
  const parts: string[] = [];
  let chunkStart = start;
  let index = start;
  while (index < end) {
    const code = text.charCodeAt(index);
    if (code === QUOTE) {
      index = stringEnd(text, index);
    } else if (isJsonSpaceCode(code)) {
      if (index > chunkStart) parts.push(text.slice(chunkStart, index));
      index += 1;
      while (index < end && isJsonSpaceCode(text.charCodeAt(index))) index += 1;
      chunkStart = index;
    } else {
      index += 1;
    }
  }
  if (parts.length === 0) return text.slice(start, end);
  if (chunkStart < end) parts.push(text.slice(chunkStart, end));
  return parts.join('');
}

/** RFC 4180 CSV field quoting matching Papa Parse's unparse rules. */
function quoteCsvField(text: string, delimiterCode: number): string {
  const len = text.length;
  if (len === 0) return '';
  let needsQuotes = text.charCodeAt(0) === 32 || text.charCodeAt(len - 1) === 32;
  let hasQuote = false;
  for (let i = 0; i < len; i += 1) {
    const code = text.charCodeAt(i);
    if (code === QUOTE) {
      needsQuotes = true;
      hasQuote = true;
    } else if (code === delimiterCode || code === 10 || code === 13 || code === 0xfeff) {
      needsQuotes = true;
    }
  }
  if (!needsQuotes) return text;
  if (!hasQuote) return `"${text}"`;
  return `"${text.replaceAll('"', '""')}"`;
}

// A signed number is read as a number, not run, so "-5" and "+3,20" need no protection.
const SIGNED_NUMBER = /^[+-]\d+(?:[.,]\d+)*$/;

/** True for text that a spreadsheet would try to evaluate instead of display. */
export function looksLikeFormula(text: string): boolean {
  if (text.length === 0) return false;
  const code = text.charCodeAt(0);
  // Characters that make a spreadsheet treat a cell as a formula: =, +, -, @, \t, \r.
  if (code !== 61 && code !== 43 && code !== 45 && code !== 64 && code !== 9 && code !== 13) {
    return false;
  }
  return !SIGNED_NUMBER.test(text);
}

export async function jsonToCsv(json: string, options: CsvWriteOptions): Promise<JsonToCsvResult> {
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
  const topCode = json.charCodeAt(top);
  if (topCode !== OPEN_BRACKET && topCode !== OPEN_BRACE) {
    throw new ToolError(s.notTabular, { detail: s.notTabularDetail });
  }

  let escaped = 0;
  const guard = (text: string): string => {
    if (!options.escapeFormulas || !looksLikeFormula(text)) return text;
    escaped += 1;
    return `'${text}`;
  };

  const delimiter = options.delimiter === 'auto' ? ',' : DELIMITERS[options.delimiter];
  const delimiterCode = delimiter.charCodeAt(0);

  const formatCell = (start: number, end: number): string => {
    const first = json.charCodeAt(start);
    let text: string;
    if (first === QUOTE) {
      text = guard(decodeJsonString(json, start, end));
    } else if (first === OPEN_BRACE || first === OPEN_BRACKET) {
      text = compactJson(json, start, end);
    } else if (
      end - start === 4 &&
      first === 110 &&
      json.charCodeAt(start + 1) === 117 &&
      json.charCodeAt(start + 2) === 108 &&
      json.charCodeAt(start + 3) === 108
    ) {
      // null becomes an empty cell.
      return '';
    } else {
      // true, false, or a number copied digit for digit so that a long id is not rounded.
      text = json.slice(start, end);
    }
    return quoteCsvField(text, delimiterCode);
  };

  const rowBuf: string[] = [];

  if (topCode === OPEN_BRACKET) {
    let at = skipSpace(json, top + 1);
    if (json.charCodeAt(at) === CLOSE_BRACKET) throw new ToolError(s.emptyArray);

    const firstRowCode = json.charCodeAt(at);
    if (firstRowCode === OPEN_BRACKET) {
      // Single-pass streaming over an array of arrays.
      const outputLines: string[] = [];
      while (at < json.length && json.charCodeAt(at) !== CLOSE_BRACKET) {
        if (json.charCodeAt(at) !== OPEN_BRACKET) {
          throw new ToolError(s.notTabular, { detail: s.mixedRowsDetail });
        }
        let cellAt = skipSpace(json, at + 1);
        let cellCount = 0;
        while (cellAt < json.length && json.charCodeAt(cellAt) !== CLOSE_BRACKET) {
          const end = valueEnd(json, cellAt);
          rowBuf[cellCount] = formatCell(cellAt, end);
          cellCount += 1;
          cellAt = skipSpace(json, end);
          if (json.charCodeAt(cellAt) === COMMA) cellAt = skipSpace(json, cellAt + 1);
        }
        rowBuf.length = cellCount;
        outputLines.push(rowBuf.join(delimiter));
        at = skipSpace(json, cellAt + 1);
        if (json.charCodeAt(at) === COMMA) at = skipSpace(json, at + 1);
      }
      return {
        output: outputLines.join('\n'),
        rows: outputLines.length,
        columns: null,
        escaped,
      };
    }

    if (firstRowCode !== OPEN_BRACE) {
      throw new ToolError(s.notTabular, { detail: s.mixedRowsDetail });
    }
  }

  // Single-pass streaming over an array of objects or a single object.
  // Reuses scratch arrays per row so no intermediate Map or 2D cell matrix is allocated.
  const columns: string[] = [];
  const colIndex = new Map<string, number>();
  const rowStarts: number[] = [];
  const rowEnds: number[] = [];
  const rowStamps: number[] = [];
  const outputLines: string[] = [];
  const rowColCounts: number[] = [];
  let schemaGrew = false;
  let rowId = 0;

  const processObjectAt = (open: number): number => {
    rowId += 1;
    let at = skipSpace(json, open + 1);
    while (at < json.length && json.charCodeAt(at) !== CLOSE_BRACE) {
      const keyEnd = stringEnd(json, at);
      const key = decodeJsonString(json, at, keyEnd);
      // Step over the colon.
      at = skipSpace(json, skipSpace(json, keyEnd) + 1);
      const end = valueEnd(json, at);

      let col = colIndex.get(key);
      if (col === undefined) {
        col = columns.length;
        columns.push(key);
        colIndex.set(key, col);
        rowStarts.push(at);
        rowEnds.push(end);
        rowStamps.push(rowId);
        if (rowId > 1) schemaGrew = true;
      } else {
        // A repeated key in the same object keeps its last value, as JSON.parse would.
        rowStarts[col] = at;
        rowEnds[col] = end;
        rowStamps[col] = rowId;
      }

      at = skipSpace(json, end);
      if (json.charCodeAt(at) === COMMA) at = skipSpace(json, at + 1);
    }

    const colCount = columns.length;
    rowBuf.length = colCount;
    for (let c = 0; c < colCount; c += 1) {
      rowBuf[c] = rowStamps[c] === rowId ? formatCell(rowStarts[c]!, rowEnds[c]!) : '';
    }
    outputLines.push(rowBuf.join(delimiter));
    rowColCounts.push(colCount);
    return at + 1;
  };

  if (topCode === OPEN_BRACE) {
    processObjectAt(top);
  } else {
    let at = skipSpace(json, top + 1);
    while (at < json.length && json.charCodeAt(at) !== CLOSE_BRACKET) {
      if (json.charCodeAt(at) !== OPEN_BRACE) {
        throw new ToolError(s.notTabular, { detail: s.mixedRowsDetail });
      }
      at = skipSpace(json, processObjectAt(at));
      if (json.charCodeAt(at) === COMMA) at = skipSpace(json, at + 1);
    }
  }

  const finalCols = columns.length;
  if (schemaGrew) {
    // Earlier rows were written before later rows introduced new columns; pad trailing empty cells.
    for (let i = 0; i < outputLines.length; i += 1) {
      const c0 = rowColCounts[i]!;
      if (c0 < finalCols) {
        const extra = c0 === 0 ? Math.max(0, finalCols - 1) : finalCols - c0;
        if (extra > 0) outputLines[i] = `${outputLines[i]}${delimiter.repeat(extra)}`;
      }
    }
  }

  let output: string;
  if (options.header && finalCols > 0) {
    rowBuf.length = finalCols;
    for (let c = 0; c < finalCols; c += 1) {
      rowBuf[c] = quoteCsvField(guard(columns[c]!), delimiterCode);
    }
    output = `${rowBuf.join(delimiter)}\n${outputLines.join('\n')}`;
  } else {
    output = outputLines.join('\n');
  }

  return {
    output,
    rows: outputLines.length,
    columns: finalCols,
    escaped,
  };
}
