import { parseTable } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type TableResult = {
  output: string;
  rows: number;
  columns: number;
  /** Rows that were shorter than the widest one and were given empty cells. */
  padded: number;
};

let segmenter: Intl.Segmenter | null | undefined;

function graphemes(text: string): Iterable<string> {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!segmenter) return [...text];
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

/** Code points a monospaced font draws two columns wide: East Asian wide and full-width forms, and emoji. */
function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3041 && cp <= 0x33ff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xa000 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f1e6 && cp <= 0x1f1ff) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f680 && cp <= 0x1f6ff) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x1fa70 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

/** How many columns a monospaced font gives the text, so padded tables line up. */
export function displayWidth(text: string): number {
  if (/^[\x00-\x7f]*$/.test(text)) return text.length;
  let width = 0;
  for (const cluster of graphemes(text)) {
    const cp = cluster.codePointAt(0) ?? 0;
    width += isWide(cp) || cluster.includes('️') ? 2 : 1;
  }
  return width;
}

/** A cell's text made safe for one table cell: no line breaks, no bars that would split it. */
export function escapeCell(cell: string): string {
  return cell
    .trim()
    .replace(/\r\n|\r|\n/g, code`<br>`)
    .replace(/\|/g, code`\\|`);
}

function delimiterCell(align: Options['align'], width: number): string {
  const dashes = (n: number) => '-'.repeat(Math.max(1, n));
  switch (align) {
    case 'left':
      return `:${dashes(width - 1)}`;
    case 'center':
      return `:${dashes(width - 2)}:`;
    case 'right':
      return `${dashes(width - 1)}:`;
    default:
      return dashes(width);
  }
}

function pad(cell: string, width: number, align: Options['align']): string {
  const gap = width - displayWidth(cell);
  if (gap <= 0) return cell;
  if (align === 'right') return ' '.repeat(gap) + cell;
  if (align === 'center') {
    const left = Math.floor(gap / 2);
    return ' '.repeat(left) + cell + ' '.repeat(gap - left);
  }
  return cell + ' '.repeat(gap);
}

export function markdownTable(text: string, options: Options): TableResult {
  const parsed = parseTable(text, options.delimiter, { looseSpaces: true });
  const unclosed = parsed.issues.find((issue) => issue.kind === 'unclosed');
  if (unclosed) {
    throw new ToolError(s.unclosedQuote, {
      detail: s.unclosedDetail(unclosed.line, unclosed.column),
    });
  }
  // A line of nothing but spaces is a blank line to a reader, not a row of empty cells.
  const rows = parsed.rows
    .map((row) => row.cells.map(escapeCell))
    .filter((cells) => cells.some((cell) => cell !== ''));
  if (rows.length === 0) throw new ToolError(s.noRows);

  const columns = rows.reduce((most, row) => Math.max(most, row.length), 0);
  let padded = 0;
  for (const row of rows) {
    if (row.length < columns) {
      padded += 1;
      while (row.length < columns) row.push('');
    }
  }

  const header = options.header
    ? (rows.shift() ?? [])
    : Array.from({ length: columns }, (_, index) => s.column(index + 1));
  const body = rows;

  // The delimiter row needs three characters for a centered column (":-:"), and three dashes
  // read clearly as a rule for the others.
  const widths = Array.from({ length: columns }, (_, index) => {
    if (!options.pretty) return 3;
    let width = 3;
    for (const row of [header, ...body]) {
      width = Math.max(width, displayWidth(row[index] ?? ''));
    }
    return width;
  });

  const line = (cells: readonly string[]) =>
    options.pretty
      ? `| ${cells.map((cell, index) => pad(cell, widths[index] ?? 3, options.align)).join(' | ')} |`
      : `| ${cells.join(' | ')} |`;

  const lines = [
    line(header),
    line(widths.map((width) => delimiterCell(options.align, width))),
    ...body.map(line),
  ];
  return {
    output: lines.join('\n') + '\n',
    rows: body.length,
    columns,
    padded,
  };
}
