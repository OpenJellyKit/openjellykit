import { writeTable } from '@/engines/csv-table';
import type { Alignment } from './read';
import { displayWidth, padCenter, padEnd, padStart } from './width';

/** A table to write. `headers` is null when the first row is data like the rest. */
export type TableToWrite = { headers: string[] | null; rows: string[][] };

function allRows(table: TableToWrite): string[][] {
  return table.headers ? [table.headers, ...table.rows] : table.rows;
}

function widthOf(table: TableToWrite): number {
  return allRows(table).reduce((max, row) => Math.max(max, row.length), 0);
}

function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/** CSV or TSV, quoting only the cells that need it. */
export function writeDelimited(
  table: TableToWrite,
  delimiter: 'comma' | 'tab' | 'semicolon',
): string {
  const rows = allRows(table);
  if (rows.length === 0) return '';
  return `${writeTable(rows, { delimiter })}\n`;
}

function escapeMarkdown(cell: string): string {
  return cell
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n|\r|\n/g, '<br>');
}

export type MarkdownWriteOptions = {
  /** Pad cells so the columns line up in plain text. Default true. */
  pad?: boolean;
  alignments?: readonly Alignment[];
};

/**
 * A GitHub-flavoured Markdown pipe table. Markdown requires a header row, so a table without one
 * must be given `headers` (the caller chooses the wording, such as "Column 1").
 */
export function writeMarkdown(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  options: MarkdownWriteOptions = {},
): string {
  // Reduced, not spread into Math.max: a spread of 100,000+ rows overflows the stack.
  const width = rows.reduce((max, row) => Math.max(max, row.length), headers.length);
  const pad = options.pad ?? true;
  const head = Array.from({ length: width }, (_, i) => escapeMarkdown(cellAt(headers, i)));
  const body = rows.map((row) =>
    Array.from({ length: width }, (_, i) => escapeMarkdown(cellAt(row, i))),
  );
  const align = Array.from({ length: width }, (_, i) => options.alignments?.[i] ?? null);
  const widths = Array.from({ length: width }, (_, i) =>
    pad
      ? body.reduce(
          (max, r) => Math.max(max, displayWidth(r[i] ?? '')),
          Math.max(3, displayWidth(head[i] ?? '')),
        )
      : 3,
  );
  const fit = (cell: string, i: number) => {
    if (!pad) return cell;
    const w = widths[i] ?? 3;
    const a = align[i];
    return a === 'right'
      ? padStart(cell, w)
      : a === 'center'
        ? padCenter(cell, w)
        : padEnd(cell, w);
  };
  const line = (cells: string[]) => `| ${cells.map(fit).join(' | ')} |`;
  const rule = widths.map((w, i) => {
    const a = align[i];
    const dashes = '-'.repeat(Math.max(1, w - (a === 'center' ? 2 : a ? 1 : 0)));
    return a === 'center'
      ? `:${dashes}:`
      : a === 'right'
        ? `${dashes}:`
        : a === 'left'
          ? `:${dashes}`
          : dashes;
  });
  return `${[line(head), `| ${rule.join(' | ')} |`, ...body.map(line)].join('\n')}\n`;
}

function escapeHtml(cell: string): string {
  return cell
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r\n|\r|\n/g, '<br>');
}

/** A plain HTML table: <thead> with <th> cells when there is a header, <tbody> otherwise. */
export function writeHtml(table: TableToWrite, options: { caption?: string } = {}): string {
  const width = widthOf(table);
  const cells = (row: readonly string[], tag: 'td' | 'th') =>
    Array.from({ length: width }, (_, i) => `<${tag}>${escapeHtml(cellAt(row, i))}</${tag}>`).join(
      '',
    );
  const lines = ['<table>'];
  if (options.caption) lines.push(`  <caption>${escapeHtml(options.caption)}</caption>`);
  if (table.headers) {
    lines.push('  <thead>', `    <tr>${cells(table.headers, 'th')}</tr>`, '  </thead>');
  }
  lines.push('  <tbody>');
  for (const row of table.rows) lines.push(`    <tr>${cells(row, 'td')}</tr>`);
  lines.push('  </tbody>', '</table>');
  return `${lines.join('\n')}\n`;
}

const LATEX_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '&': '\\&',
  '%': '\\%',
  $: '\\$',
  '#': '\\#',
  _: '\\_',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
};

export function escapeLatex(cell: string): string {
  return cell
    .replace(/[\\&%$#_{}~^]/g, (char) => LATEX_ESCAPES[char] ?? char)
    .replace(/\s+/g, (m) => (/[\r\n]/.test(m) ? ' ' : m));
}

/** A LaTeX tabular with left-aligned columns, ruled with \hline, every special character escaped. */
export function writeLatex(
  table: TableToWrite,
  options: { alignments?: readonly Alignment[] } = {},
): string {
  const width = widthOf(table);
  const spec = Array.from({ length: width }, (_, i) => {
    const a = options.alignments?.[i];
    return a === 'right' ? 'r' : a === 'center' ? 'c' : 'l';
  }).join(' ');
  const row = (cells: readonly string[]) =>
    `  ${Array.from({ length: width }, (_, i) => escapeLatex(cellAt(cells, i))).join(' & ')} \\\\`;
  const lines = [`\\begin{tabular}{${spec}}`, '  \\hline'];
  if (table.headers) lines.push(row(table.headers), '  \\hline');
  for (const cells of table.rows) lines.push(row(cells));
  lines.push('  \\hline', '\\end{tabular}');
  return `${lines.join('\n')}\n`;
}

export type AsciiStyle = 'ascii' | 'unicode';

const STYLES = {
  ascii: {
    h: '-',
    v: '|',
    tl: '+',
    tm: '+',
    tr: '+',
    ml: '+',
    mm: '+',
    mr: '+',
    bl: '+',
    bm: '+',
    br: '+',
  },
  unicode: {
    h: '─',
    v: '│',
    tl: '┌',
    tm: '┬',
    tr: '┐',
    ml: '├',
    mm: '┼',
    mr: '┤',
    bl: '└',
    bm: '┴',
    br: '┘',
  },
} as const;

/**
 * A table drawn with + - | or with box-drawing lines, columns padded to line up in a monospaced
 * font. A line break inside a cell becomes a space, since each row is one line.
 */
export function writeAscii(
  table: TableToWrite,
  options: { style?: AsciiStyle; alignments?: readonly Alignment[] } = {},
): string {
  const chars = STYLES[options.style ?? 'ascii'];
  const width = widthOf(table);
  const flat = (cell: string) => cell.replace(/\s+/g, (m) => (/[\r\n]/.test(m) ? ' ' : m));
  const rows = allRows(table).map((row) =>
    Array.from({ length: width }, (_, i) => flat(cellAt(row, i))),
  );
  const widths = Array.from({ length: width }, (_, i) =>
    rows.reduce((max, row) => Math.max(max, displayWidth(row[i] ?? '')), 1),
  );
  const rule = (l: string, m: string, r: string) =>
    l + widths.map((w) => chars.h.repeat(w + 2)).join(m) + r;
  const line = (cells: string[]) =>
    chars.v +
    cells
      .map((cell, i) => {
        const w = widths[i] ?? 1;
        const a = options.alignments?.[i];
        const fitted =
          a === 'right' ? padStart(cell, w) : a === 'center' ? padCenter(cell, w) : padEnd(cell, w);
        return ` ${fitted} `;
      })
      .join(chars.v) +
    chars.v;
  const out = [rule(chars.tl, chars.tm, chars.tr)];
  rows.forEach((cells, index) => {
    out.push(line(cells));
    if (index === 0 && table.headers && rows.length > 1)
      out.push(rule(chars.ml, chars.mm, chars.mr));
  });
  out.push(rule(chars.bl, chars.bm, chars.br));
  return `${out.join('\n')}\n`;
}

export type JsonShape = 'objects' | 'arrays';

/**
 * JSON text. `objects` needs headers (each row becomes an object keyed by them; give them unique
 * names first); `arrays` writes every row, the header row included, as an array of strings.
 */
export function writeJson(table: TableToWrite, shape: JsonShape, indent: number | 0 = 2): string {
  if (shape === 'arrays' || !table.headers) {
    return `${JSON.stringify(allRows(table), null, indent || undefined)}\n`;
  }
  const headers = table.headers;
  const objects = table.rows.map((row) => {
    // A column named __proto__ must stay an ordinary key.
    const item = Object.create(null) as Record<string, string>;
    headers.forEach((key, i) =>
      Object.defineProperty(item, key, {
        value: cellAt(row, i),
        enumerable: true,
        writable: true,
        configurable: true,
      }),
    );
    return item;
  });
  return `${JSON.stringify(objects, null, indent || undefined)}\n`;
}
