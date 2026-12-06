import { parseTable, writeTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Converted = { output: string; tone: 'ok' | 'warn'; summary: string };

export function convertDelimiter(input: string, options: Options): Converted {
  const table = parseTable(input, options.from);
  const unclosed = table.issues.find((issue) => issue.kind === 'unclosed');
  if (unclosed) {
    throw new ToolError(s.unclosedQuote, {
      detail: s.unclosedDetail(unclosed.line, unclosed.column),
    });
  }
  if (table.rows.length === 0) throw new ToolError(s.noRows);

  const output = writeTable(
    table.rows.map((row) => row.cells),
    {
      delimiter: options.to,
      quoteAll: options.quoteAll,
      newline: options.lineEnding === 'crlf' ? '\r\n' : '\n',
    },
  );
  const count = table.rows.length;
  const summary =
    table.delimiter === options.to
      ? s.unchanged(count, options.to)
      : s.converted(count, table.delimiter, options.to);
  const first = table.issues[0];
  if (!first) return { output, tone: 'ok', summary };
  return { output, tone: 'warn', summary: s.quoteFaults(summary, table.issues.length, first.line) };
}
