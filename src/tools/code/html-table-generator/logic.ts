import { parseTable } from '@/engines/csv-table';
import { escapeHtml } from '@/engines/markdown';
import { code } from '@/lib/strings';
import type { Options } from './options';

export const MAX_ROWS = 1000;
export const MAX_COLUMNS = 50;
const CLASS_NAME = 'data-table';

export type TableModel = {
  caption: string;
  /** Null when the first row is data. */
  head: string[] | null;
  body: string[][];
  columns: number;
  /** Rows in the input, before any were dropped. */
  totalRows: number;
  /** Rows had different numbers of cells and were padded. */
  ragged: boolean;
  /** Some rows had more cells than MAX_COLUMNS. */
  wide: boolean;
};

/** Reads the pasted text into a rectangular table. Never throws. */
export function readTable(options: Options): TableModel {
  const parsed = parseTable(options.data, options.delimiter, { looseSpaces: true });
  // A line of nothing but spaces is not a row.
  const all = parsed.rows
    .map((row) => row.cells)
    .filter((cells) => cells.some((cell) => cell.trim() !== ''));
  const rows = all.slice(0, MAX_ROWS + (options.header ? 1 : 0));
  const widest = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const columns = Math.min(widest, MAX_COLUMNS);
  const ragged = rows.some((row) => row.length !== widest);
  const square = rows.map((row) =>
    Array.from({ length: columns }, (_, index) => (row[index] ?? '').trim()),
  );
  const head = options.header ? (square[0] ?? null) : null;
  return {
    caption: options.caption.trim(),
    head,
    body: options.header ? square.slice(1) : square,
    columns,
    totalRows: options.header ? Math.max(0, all.length - 1) : all.length,
    ragged,
    wide: widest > MAX_COLUMNS,
  };
}

/** A style as property and value pairs, so the same values serve the HTML and the preview. */
export type Declarations = readonly (readonly [string, string])[];

export type TableStyle = {
  table: Declarations;
  caption: Declarations;
  cell: Declarations;
  th: Declarations;
  td: Declarations;
  /** Extra declarations for the cells of every second body row. */
  stripe: Declarations;
};

const INK = '#1f2328';
const LINE = '#c8ccd0';

/** Declarations written as CSS, split into pairs. */
function declarations(css: string): Declarations {
  return css
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const colon = part.indexOf(':');
      return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()] as const;
    });
}

const BASIC: TableStyle = {
  table: declarations(code`border-collapse: collapse`),
  caption: declarations(
    code`caption-side: top; padding: 6px 0; font-weight: 600; text-align: left`,
  ),
  cell: declarations(
    code`border: 1px solid ${LINE}; padding: 6px 10px; text-align: left; vertical-align: top; color: ${INK}`,
  ),
  th: declarations(code`background-color: #eef1f4; font-weight: 600`),
  td: declarations(code`background-color: #ffffff`),
  stripe: [],
};

const STRIPED: TableStyle = { ...BASIC, stripe: declarations(code`background-color: #f6f8fa`) };

export function tableStyle(styling: Options['styling']): TableStyle | null {
  if (styling === 'none') return null;
  return styling === 'striped' ? STRIPED : BASIC;
}

export function cssText(declarations: Declarations): string {
  return declarations.map(([property, value]) => code`${property}: ${value};`).join(' ');
}

/** The same declarations as a React style object, for the preview. */
export function styleObject(...lists: Declarations[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const list of lists) {
    for (const [property, value] of list) {
      out[property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
    }
  }
  return out;
}

function stylesheet(style: TableStyle): string {
  const rule = (selector: string, declarations: Declarations) =>
    code`  ${selector} { ${cssText(declarations)} }`;
  const table = `.${CLASS_NAME}`;
  const rules = [
    rule(table, style.table),
    rule(code`${table} caption`, style.caption),
    rule(code`${table} th, ${table} td`, style.cell),
    rule(code`${table} th`, style.th),
    rule(code`${table} td`, style.td),
  ];
  if (style.stripe.length > 0) {
    rules.push(rule(code`${table} tbody tr:nth-child(even) td`, style.stripe));
  }
  return code`<style>\n${rules.join('\n')}\n</style>\n`;
}

/** The table as indented HTML, every cell escaped. */
export function buildHtml(model: TableModel, options: Options): string {
  if (model.columns === 0) return '';
  const style = tableStyle(options.styling);
  const inline = style !== null && options.inline;
  const attr = (...lists: Declarations[]) => {
    if (!inline) return '';
    return code` style="${escapeHtml(lists.map(cssText).filter(Boolean).join(' '))}"`;
  };
  const out: string[] = [];
  if (style && !inline) out.push(stylesheet(style));
  const tableAttributes = style && !inline ? code` class="${CLASS_NAME}"` : '';
  out.push(code`<table${tableAttributes}${style ? attr(style.table) : ''}>`);
  if (model.caption) {
    out.push(
      code`  <caption${style ? attr(style.caption) : ''}>${escapeHtml(model.caption)}</caption>`,
    );
  }
  if (model.head) {
    out.push(code`  <thead>`, code`    <tr>`);
    for (const cell of model.head) {
      const styleAttr = style ? attr(style.cell, style.th) : '';
      out.push(code`      <th scope="col"${styleAttr}>${escapeHtml(cell)}</th>`);
    }
    out.push(code`    </tr>`, code`  </thead>`);
  }
  if (model.body.length > 0) {
    out.push(code`  <tbody>`);
    model.body.forEach((row, index) => {
      const striped = index % 2 === 1;
      out.push(code`    <tr>`);
      for (const cell of row) {
        const styleAttr = style ? attr(style.cell, style.td, striped ? style.stripe : []) : '';
        out.push(code`      <td${styleAttr}>${escapeHtml(cell)}</td>`);
      }
      out.push(code`    </tr>`);
    });
    out.push(code`  </tbody>`);
  }
  out.push(code`</table>`);
  return out.join('\n') + '\n';
}
