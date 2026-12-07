import { parseTable, resolveColumns, writeTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Cleaned = { output: string; tone: 'ok' | 'warn'; summary: string };

const SPLIT_CHARS = {
  space: ' ',
  comma: ',',
  semicolon: ';',
  hyphen: '-',
  slash: '/',
  pipe: '|',
} as const;

/** Splits at the separator into exactly `parts` pieces; the last keeps any remainder. */
export function splitValue(value: string, separator: string, parts: number): string[] {
  const pieces = value.split(separator);
  const head = pieces.slice(0, parts - 1);
  const rest = pieces.slice(parts - 1);
  const result = rest.length ? [...head, rest.join(separator)] : head;
  while (result.length < parts) result.push('');
  return result;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s\-/(.])(\p{L})/gu, (_, before: string, letter: string) => {
      return before + letter.toUpperCase();
    });
}

// Spaces of any width and apostrophes count as thousands separators only before a group of
// exactly three digits, so "10 12" is never read as 1012. No lookbehind: Safari before 16.4
// rejects it.
const GROUP_SPACES = /(\d)[    '’](?=\d{3}(?!\d))/g;
// Grouping must be in threes, so "1,5" is never read as fifteen with the decimal point setting.
const DOT_NUMBER = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d+))?$/;
const COMMA_NUMBER = /^(\d+|\d{1,3}(?:\.\d{3})+)?(?:,(\d+))?$/;

/**
 * Writes a number with no grouping and a dot as the decimal point, or returns null when the
 * value is not a number written that way. Digits are copied, never rounded.
 */
export function cleanNumber(value: string, decimalMark: 'dot' | 'comma'): string | null {
  const compact = value.trim().replace(GROUP_SPACES, '$1');
  const sign = compact.startsWith('-') || compact.startsWith('+') ? compact.slice(0, 1) : '';
  const parts = (decimalMark === 'dot' ? DOT_NUMBER : COMMA_NUMBER).exec(
    compact.slice(sign.length),
  );
  if (!parts || (!parts[1] && !parts[2])) return null;
  const whole = (parts[1] ?? '0').replace(/[.,]/g, '');
  const fraction = parts[2];
  return `${sign === '-' ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

function singleColumn(spec: string, headers: string[] | null, width: number): number {
  const found = resolveColumns(spec, headers, width);
  if (found.length !== 1) throw new ToolError(s.oneColumn(spec.trim()));
  return found[0] ?? 0;
}

function parseRenames(text: string, headers: string[] | null, width: number): Map<number, string> {
  const renames = new Map<number, string>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (!headers) throw new ToolError(s.renameNeedsHeader);
    const at = line.indexOf('=');
    if (at < 0) throw new ToolError(s.renameFormat(line));
    const name = line.slice(at + 1).trim();
    if (!name) throw new ToolError(s.renameEmpty(line));
    renames.set(singleColumn(line.slice(0, at), headers, width), name);
  }
  return renames;
}

export function cleanCsv(input: string, options: Options): Cleaned {
  const table = parseTable(input, options.delimiter, { looseSpaces: options.trim });
  const unclosed = table.issues.find((issue) => issue.kind === 'unclosed');
  if (unclosed) {
    throw new ToolError(s.unclosedQuote, {
      detail: s.unclosedDetail(unclosed.line, unclosed.column),
    });
  }
  if (table.rows.length === 0) throw new ToolError(s.noRows);

  const tidy = (cell: string) => {
    let value = options.collapseSpaces ? cell.replace(/[ \t ]{2,}/g, ' ') : cell;
    if (options.trim) value = value.trim();
    return value;
  };
  const rows = table.rows.map((row) => ({ line: row.line, cells: row.cells.map(tidy) }));
  const headerRow = options.header ? rows.shift() : undefined;
  const headers = headerRow?.cells ?? null;
  const width = headers
    ? headers.length
    : rows.reduce((max, row) => Math.max(max, row.cells.length), 0);

  const dropped = new Set(resolveColumns(options.dropColumns, headers, width));
  const renames = parseRenames(options.renameColumns, headers, width);
  const split = options.splitColumn.trim()
    ? singleColumn(options.splitColumn, headers, width)
    : null;
  const caseSet =
    options.textCase === 'keep'
      ? new Set<number>()
      : new Set(
          options.caseColumns.trim()
            ? resolveColumns(options.caseColumns, headers, width)
            : Array.from({ length: width }, (_, index) => index),
        );
  const numberSet = new Set(resolveColumns(options.numberColumns, headers, width));
  if (width > 0 && [...Array(width).keys()].every((index) => dropped.has(index))) {
    throw new ToolError(s.everyColumnDropped);
  }

  const separator = SPLIT_CHARS[options.splitOn];
  const parts = Math.round(options.splitParts);
  let emptyRemoved = 0;
  let cased = 0;
  let numbers = 0;
  let notNumbers = 0;
  let firstNotNumber = 0;
  let filled = 0;

  const changeCase = (value: string) =>
    options.textCase === 'upper'
      ? value.toUpperCase()
      : options.textCase === 'lower'
        ? value.toLowerCase()
        : titleCase(value);

  const body: string[][] = [];
  for (const row of rows) {
    if (options.removeEmptyRows && row.cells.every((cell) => cell.trim() === '')) {
      emptyRemoved += 1;
      continue;
    }
    const out: string[] = [];
    const count = Math.max(row.cells.length, width);
    for (let index = 0; index < count; index += 1) {
      if (dropped.has(index)) continue;
      let value = row.cells[index] ?? '';
      if (caseSet.has(index) && value) {
        const changed = changeCase(value);
        if (changed !== value) cased += 1;
        value = changed;
      }
      if (numberSet.has(index) && value.trim()) {
        const number = cleanNumber(value, options.decimalMark);
        if (number === null) {
          if (notNumbers === 0) firstNotNumber = row.line;
          notNumbers += 1;
        } else {
          if (number !== value) numbers += 1;
          value = number;
        }
      }
      const pieces = index === split ? splitValue(value, separator, parts) : [value];
      for (const piece of pieces) {
        const cell = options.trim && index === split ? piece.trim() : piece;
        if (cell === '' && options.fillEmpty !== '') {
          filled += 1;
          out.push(options.fillEmpty);
        } else {
          out.push(cell);
        }
      }
    }
    body.push(out);
  }

  let duplicates = 0;
  let kept = body;
  if (options.removeDuplicates) {
    const seen = new Set<string>();
    kept = body.filter((cells) => {
      const key = JSON.stringify(cells);
      if (seen.has(key)) {
        duplicates += 1;
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  const output: string[][] = [];
  if (headers) {
    const names: string[] = [];
    headers.forEach((original, index) => {
      if (dropped.has(index)) return;
      const name = renames.get(index) ?? original;
      if (index === split) {
        for (let part = 1; part <= parts; part += 1) names.push(s.splitName(name, part));
      } else {
        names.push(name);
      }
    });
    output.push(names);
  }
  for (const row of kept) output.push(row);

  const columns = output[0]?.length ?? 0;
  const summary = [s.rowsWritten(kept.length, columns)];
  if (table.blankLines.length) summary.push(s.blankLinesRemoved(table.blankLines.length));
  if (emptyRemoved) summary.push(s.emptyRemoved(emptyRemoved));
  if (duplicates) summary.push(s.duplicatesRemoved(duplicates));
  if (dropped.size) summary.push(s.dropped(dropped.size));
  if (renames.size) summary.push(s.renamed(renames.size));
  if (split !== null) {
    summary.push(s.split(headers?.[split] ?? s.columnLabel(split + 1), parts));
  }
  if (cased) summary.push(s.cased(cased));
  if (numbers) summary.push(s.numbers(numbers));
  if (notNumbers) summary.push(s.notNumbers(notNumbers, firstNotNumber));
  if (filled) summary.push(s.filled(filled));

  return {
    output: writeTable(output, { delimiter: table.delimiter }),
    tone: notNumbers ? 'warn' : 'ok',
    summary: s.sentences(summary),
  };
}
