import { parseTable, writeTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Formatted = { output: string; tone: 'ok' | 'warn'; summary: string };

export function formatCsv(input: string, options: Options): Formatted {
  // Trimming also means reading `a, "b, c"` as two fields, which is what such a file meant.
  const table = parseTable(input, options.delimiter, { looseSpaces: options.trim });
  const unclosed = table.issues.find((issue) => issue.kind === 'unclosed');
  if (unclosed) {
    throw new ToolError(s.unclosedQuote, {
      detail: s.unclosedDetail(unclosed.line, unclosed.column),
    });
  }
  const first = table.rows[0];
  if (!first) throw new ToolError(s.noRows);

  let trimmed = 0;
  let rows = table.rows.map((row) =>
    options.trim
      ? row.cells.map((cell) => {
          const clean = cell.trim();
          if (clean !== cell) trimmed += 1;
          return clean;
        })
      : row.cells,
  );

  const longest = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const width = options.rowLength === 'fit' ? first.cells.length : longest;
  let padded = 0;
  let cut = 0;
  let lostValues = 0;
  if (options.rowLength !== 'keep') {
    rows = rows.map((row) => {
      if (row.length < width) {
        padded += 1;
        return [...row, ...Array<string>(width - row.length).fill('')];
      }
      if (row.length > width) {
        cut += 1;
        lostValues += row.slice(width).filter((cell) => cell !== '').length;
        return row.slice(0, width);
      }
      return row;
    });
  }

  const output = writeTable(rows, {
    delimiter: table.delimiter,
    quoteAll: options.quoting === 'all',
    newline: options.lineEnding === 'crlf' ? '\r\n' : '\n',
  });

  const parts = [s.tidied(rows.length, options.rowLength === 'keep' ? longest : width)];
  if (padded) parts.push(s.padded(padded));
  if (cut) parts.push(lostValues ? s.cut(cut, lostValues) : s.cutEmpty(cut));
  if (trimmed) parts.push(s.trimmed(trimmed));
  if (table.blankLines.length) parts.push(s.blankLines(table.blankLines.length));
  const fault = table.issues[0];
  if (fault) parts.push(s.quoteFaults(table.issues.length, fault.line));
  return {
    output,
    tone: fault || lostValues ? 'warn' : 'ok',
    summary: s.sentences(parts),
  };
}
