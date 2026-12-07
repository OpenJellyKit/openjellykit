/**
 * An HTML table as a GitHub Flavored Markdown pipe table. Cells that span
 * rows or columns are laid out on a grid first, so later cells stay in their
 * own columns; the cells a span covers are left empty.
 */
import { code } from '@/lib/strings';

// A span is a number in the document; a hostile one must not allocate millions of cells.
const MAX_COLUMNS = 256;
const MAX_ROW_SPAN = 1000;

const RULE: Record<string, string> = { left: ':---', center: ':---:', right: '---:' };

type Cell = { text: string; align: string };

function rowsOf(table: Element): Element[] {
  const head: Element[] = [];
  const body: Element[] = [];
  const foot: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'tr') body.push(child);
    const target = tag === 'thead' ? head : tag === 'tbody' ? body : tag === 'tfoot' ? foot : null;
    if (target) {
      for (const row of Array.from(child.children)) {
        if (row.tagName.toLowerCase() === 'tr') target.push(row);
      }
    }
  }
  return [...head, ...body, ...foot];
}

function span(cell: Element, name: string, max: number): number {
  const value = Math.floor(Number(cell.getAttribute(name)));
  return Number.isFinite(value) && value > 1 ? Math.min(value, max) : 1;
}

function cellText(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('<br>')
    .replace(/\|/g, '\\|');
}

export function pipeTable(table: Element, toMarkdown: (cell: Element) => string): string {
  const rows = rowsOf(table);
  const grid: (Cell | undefined)[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let column = 0;
    for (const cell of Array.from(row.children)) {
      const tag = cell.tagName.toLowerCase();
      if (tag !== 'td' && tag !== 'th') continue;
      const line = grid[r] ?? [];
      while (line[column] !== undefined) column += 1;
      if (column >= MAX_COLUMNS) break;
      const align = (cell.getAttribute('align') ?? '').toLowerCase();
      const across = Math.min(span(cell, 'colspan', MAX_COLUMNS), MAX_COLUMNS - column);
      const down = Math.min(span(cell, 'rowspan', MAX_ROW_SPAN), rows.length - r);
      for (let dr = 0; dr < down; dr += 1) {
        const target = grid[r + dr];
        if (!target) continue;
        for (let dc = 0; dc < across; dc += 1) {
          target[column + dc] =
            dr === 0 && dc === 0
              ? { text: cellText(toMarkdown(cell)), align }
              : { text: '', align: '' };
        }
      }
      column += across;
    }
  });
  let width = 0;
  for (const line of grid) {
    if (line.length > width) width = line.length;
  }
  const [header, ...body] = grid;
  if (!header || width === 0) return '';
  const cells = (line: (Cell | undefined)[]) =>
    Array.from({ length: width }, (_, i) => line[i]?.text ?? '');
  const format = (texts: string[]) => `| ${texts.join(' | ')} |`;
  const rule = Array.from({ length: width }, (_, i) => RULE[header[i]?.align ?? ''] ?? '---');
  const lines = [format(cells(header)), format(rule), ...body.map((line) => format(cells(line)))];
  return code`\n\n${lines.join('\n')}\n\n`;
}
