import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

/** Most cells a table may have once its merged cells are expanded. */
export const MAX_CELLS = 2_000_000;
// The limits the HTML standard itself puts on spans.
const MAX_COLSPAN = 1000;
const MAX_ROWSPAN = 65534;

export type SpanFill = 'repeat' | 'blank';

export type HtmlTable = {
  /** The caption's text, or '' when there is none. */
  caption: string;
  /** Every row padded to the same width, with merged cells expanded. */
  rows: string[][];
  /** How many leading rows are headings: those in <thead>, or made only of <th> cells. */
  headerRows: number;
  /** True when the table sits inside a cell of another table. */
  nested: boolean;
  /** How many cells spanned more than one row or column. */
  merged: number;
};

export type HtmlTableOptions = {
  /** What fills the slots a merged cell covers: its text again, or nothing. Default `repeat`. */
  spans?: SpanFill;
  /** Turns HTML into a document. Defaults to the browser's DOMParser. */
  parse?: (html: string) => Document;
};

const BLOCKS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
]);
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT']);

/**
 * The text a cell shows: runs of white space collapse to one space, <br> and block elements
 * start new lines, scripts and styles are left out. Walks with an explicit stack, so deeply nested
 * markup cannot overflow it.
 */
export function cellText(root: Node): string {
  let out = '';
  const stack: (Node | 'newline')[] = [];
  for (let child = root.lastChild; child; child = child.previousSibling) stack.push(child);
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) break;
    if (node === 'newline') {
      out += '\n';
      continue;
    }
    if (node.nodeType === 3) {
      out += (node.nodeValue ?? '').replace(/[ \t\n\r\f]+/g, ' ');
      continue;
    }
    if (node.nodeType !== 1) continue;
    const name = (node as Element).tagName.toUpperCase();
    if (SKIPPED.has(name)) continue;
    if (name === 'BR') {
      out += '\n';
      continue;
    }
    const block = BLOCKS.has(name);
    if (block) {
      out += '\n';
      stack.push('newline');
    }
    for (let child = node.lastChild; child; child = child.previousSibling) stack.push(child);
  }
  return out
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
    .trim();
}

function spanOf(cell: Element, name: string, max: number, fallback: number): number {
  const raw = cell.getAttribute(name);
  if (raw === null) return 1;
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(value) || value < 0) return 1;
  if (value === 0) return fallback;
  return Math.min(value, max);
}

function tableRows(table: Element): Element[] {
  const rows: Element[] = [];
  const sections: Element[] = [];
  for (const child of Array.from(table.children)) {
    const name = child.tagName.toUpperCase();
    if (name === 'TR') rows.push(child);
    else if (name === 'THEAD' || name === 'TBODY' || name === 'TFOOT') sections.push(child);
  }
  // The table model puts <thead> first and <tfoot> last, wherever they were written.
  const order = (el: Element) => {
    const name = el.tagName.toUpperCase();
    return name === 'THEAD' ? 0 : name === 'TFOOT' ? 2 : 1;
  };
  if (sections.length === 0) return rows;
  const ordered: Element[] = [];
  const sorted = [...sections].sort((a, b) => order(a) - order(b));
  for (const section of sorted) {
    if (order(section) === 1 && rows.length > 0) {
      for (const row of rows) ordered.push(row);
      rows.length = 0;
    }
    for (const child of Array.from(section.children)) {
      if (child.tagName.toUpperCase() === 'TR') ordered.push(child);
    }
  }
  for (const row of rows) ordered.push(row);
  return ordered;
}

function cellsOf(row: Element): Element[] {
  return Array.from(row.children).filter((child) => {
    const name = child.tagName.toUpperCase();
    return name === 'TD' || name === 'TH';
  });
}

function readTable(
  table: Element,
  spans: SpanFill,
  budget: { cells: number; padded: number },
): HtmlTable {
  const rowElements = tableRows(table);
  const grid: (string | undefined)[][] = rowElements.map(() => []);
  let merged = 0;
  const limit = () => {
    throw new ToolError(s.tooManyCells(formatNumber(MAX_CELLS, 0)));
  };

  rowElements.forEach((row, r) => {
    let c = 0;
    const line = grid[r] ?? [];
    for (const cell of cellsOf(row)) {
      while (line[c] !== undefined) c += 1;
      const colspan = spanOf(cell, 'colspan', MAX_COLSPAN, 1);
      // rowspan="0" reaches to the end of the table's rows.
      const rowspan = Math.min(
        spanOf(cell, 'rowspan', MAX_ROWSPAN, rowElements.length - r),
        rowElements.length - r,
      );
      if (colspan > 1 || rowspan > 1) merged += 1;
      const text = cellText(cell);
      for (let dr = 0; dr < rowspan; dr += 1) {
        const target = grid[r + dr];
        if (!target) continue;
        for (let dc = 0; dc < colspan; dc += 1) {
          budget.cells += 1;
          if (budget.cells > MAX_CELLS) limit();
          target[c + dc] = dr === 0 && dc === 0 ? text : spans === 'repeat' ? text : '';
        }
      }
      c += colspan;
    }
  });

  const width = grid.reduce((max, line) => Math.max(max, line.length), 0);
  // Padding counts too, across every table: a wide row over many empty rows costs little HTML.
  budget.padded += grid.length * width;
  if (budget.padded > MAX_CELLS) limit();
  const rows = grid.map((line) => Array.from({ length: width }, (_, i) => line[i] ?? ''));

  let headerRows = 0;
  for (const row of rowElements) {
    const parent = row.parentElement?.tagName.toUpperCase();
    const cells = cellsOf(row);
    const allTh = cells.length > 0 && cells.every((cell) => cell.tagName.toUpperCase() === 'TH');
    if (parent === 'THEAD' || allTh) headerRows += 1;
    else break;
  }

  const captionElement = Array.from(table.children).find(
    (child) => child.tagName.toUpperCase() === 'CAPTION',
  );
  let nested = false;
  for (let up = table.parentElement; up; up = up.parentElement) {
    const name = up.tagName.toUpperCase();
    if (name === 'TD' || name === 'TH') {
      nested = true;
      break;
    }
  }
  return {
    caption: captionElement ? cellText(captionElement) : '',
    rows,
    headerRows: Math.min(headerRows, rows.length),
    nested,
    merged,
  };
}

function defaultParse(html: string): Document {
  if (typeof DOMParser !== 'function') throw new ToolError(s.noDomParser);
  // A parsed document is inert: its scripts do not run and its images are not fetched.
  return new DOMParser().parseFromString(html, 'text/html');
}

/**
 * Every <table> in the HTML, in document order, nested tables included. Throws when there is
 * none. Tables with no rows are left out.
 */
export function parseHtmlTables(html: string, options: HtmlTableOptions = {}): HtmlTable[] {
  const doc = (options.parse ?? defaultParse)(html);
  const elements = Array.from(doc.getElementsByTagName('table'));
  if (elements.length === 0) throw new ToolError(s.noHtmlTable);
  const budget = { cells: 0, padded: 0 };
  const tables = elements
    .map((table) => readTable(table, options.spans ?? 'repeat', budget))
    .filter((table) => table.rows.length > 0);
  if (tables.length === 0) throw new ToolError(s.emptyHtmlTable);
  return tables;
}
