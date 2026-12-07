import { cleanHtml } from '@/engines/markdown';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type ConvertResult = { output: string; notice?: { tone: 'warn'; text: string } };

const loadTurndown = lazyLib(() => import('turndown'));

function childElements(node: Element): Element[] {
  return Array.from(node.children);
}

/** The rows of a table in document order: head, body, then foot. */
function tableRows(table: Element): Element[] {
  const sections: Record<string, Element[]> = { THEAD: [], TBODY: [], TFOOT: [] };
  for (const child of childElements(table)) {
    if (child.tagName === 'TR') sections.TBODY?.push(child);
    else if (child.tagName in sections) {
      const target = sections[child.tagName];
      if (target) {
        for (const row of childElements(child)) {
          if (row.tagName === 'TR') target.push(row);
        }
      }
    }
  }
  return [...(sections.THEAD ?? []), ...(sections.TBODY ?? []), ...(sections.TFOOT ?? [])];
}

const ALIGN: Record<string, string> = { left: ':---', center: ':---:', right: '---:' };

/** A GFM pipe table. The first row is the header, as GFM requires one. */
function pipeTable(table: Element, cellToMarkdown: (html: string) => string): string {
  const rows = tableRows(table).map((row) => {
    const cells: { text: string; align: string }[] = [];
    for (const cell of childElements(row)) {
      if (cell.tagName !== 'TD' && cell.tagName !== 'TH') continue;
      const text = cellToMarkdown(cell.innerHTML)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join('<br>')
        .replace(/\|/g, '\\|');
      cells.push({ text, align: (cell.getAttribute('align') ?? '').toLowerCase() });
      const span = Math.min(Number(cell.getAttribute('colspan')) || 1, 1000);
      for (let i = 1; i < span; i += 1) cells.push({ text: '', align: '' });
    }
    return cells;
  });
  let width = 0;
  for (const row of rows) {
    if (row.length > width) width = row.length;
  }
  const [header, ...body] = rows;
  if (!header || width === 0) return '';
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const fill = (row: { text: string }[]) =>
    Array.from({ length: width }, (_, i) => row[i]?.text ?? '');
  const rule = Array.from({ length: width }, (_, i) => ALIGN[header[i]?.align ?? ''] ?? '---');
  return code`\n\n${[line(fill(header)), line(rule), ...body.map((row) => line(fill(row)))].join('\n')}\n\n`;
}

// Real pages rarely nest past a few dozen levels. Far deeper input makes the
// sanitiser slow and the converter run out of stack, so it is refused up front.
export const MAX_DEPTH = 512;

// Elements that need no end tag, or whose end tag is often left out (the parser
// closes them), would otherwise make a long flat list look deeply nested.
const NO_DEPTH = new Set(
  code`area base br col embed hr img input link meta source track wbr p li dt dd tr td th thead tbody tfoot option optgroup rt rp colgroup caption`.split(
    ' ',
  ),
);

/** The deepest nesting of elements in the source, estimated from its tags without parsing it. */
export function nestingDepth(html: string): number {
  let depth = 0;
  let deepest = 0;
  // [^<>] rather than [^>]: a tag body that may run past the next < makes every
  // unclosed "<a" scan to the end of the input, which is quadratic.
  for (const match of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)[^<>]*?(\/?)>/g)) {
    const name = (match[2] ?? '').toLowerCase();
    if (NO_DEPTH.has(name) || match[3]) continue;
    if (match[1]) depth = Math.max(0, depth - 1);
    else deepest = Math.max(deepest, (depth += 1));
  }
  return deepest;
}

export async function convertHtml(
  html: string,
  options: Options,
  signal?: AbortSignal,
): Promise<ConvertResult> {
  if (nestingDepth(html) > MAX_DEPTH) throw new ToolError(s.tooDeep);
  const { html: clean, removed } = await cleanHtml(html);
  signal?.throwIfAborted();
  const { default: Turndown } = await loadTurndown();
  signal?.throwIfAborted();

  const service = new Turndown({
    headingStyle: options.headingStyle,
    bulletListMarker: options.bullet,
    codeBlockStyle: options.codeBlock,
    hr: '---',
    emDelimiter: '*',
  });
  if (options.gfm) {
    service.addRule('strikethrough', {
      filter: ['del', 's'],
      replacement: (content) => code`~~${content}~~`,
    });
    service.addRule('table', {
      filter: 'table',
      replacement: (_content, node) => pipeTable(node, (cellHtml) => service.turndown(cellHtml)),
    });
  } else {
    service.keep(['table']);
  }

  // Trim blank lines only: an indented code block may start the document.
  let markdown: string;
  try {
    markdown = service.turndown(clean);
  } catch (error) {
    // The converter recurses once per level of nesting.
    if (error instanceof RangeError) throw new ToolError(s.tooDeep);
    throw error;
  }
  const output = markdown.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  return removed > 0 ? { output, notice: { tone: 'warn', text: s.removed } } : { output };
}
