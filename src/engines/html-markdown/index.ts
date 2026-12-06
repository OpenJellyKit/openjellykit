/**
 * HTML to Markdown, for HTML that comes from documents: pasted from Word,
 * Google Docs or a web page, or produced from a .docx file.
 *
 * The HTML is (optionally) tidied of word-processor markup, then sanitised by
 * the markdown engine's cleanHtml, then converted by Turndown with GitHub
 * Flavored Markdown tables and strikethrough. Needs a DOM (a browser page, or
 * jsdom in tests): DOMPurify and DOMParser do not exist in a worker.
 */
import { cleanHtml } from '@/engines/markdown';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import { tidyPastedHtml } from './office';
import { s } from './strings';
import { pipeTable } from './table';

export { tidyPastedHtml, unwrapRedirect } from './office';

export type MarkdownStyle = {
  /** `atx` writes `# Title`; `setext` underlines levels 1 and 2. */
  headingStyle: 'atx' | 'setext';
  bullet: '-' | '*' | '+';
  codeBlock: 'fenced' | 'indented';
  /** Pipe tables and ~~strikethrough~~. Without it, tables stay as HTML. */
  gfm: boolean;
};

export type HtmlToMarkdownOptions = MarkdownStyle & {
  /** Keep images as Markdown images, or leave them out. */
  images: 'keep' | 'drop';
  /** Run tidyPastedHtml first: for clipboard HTML from Word, Google Docs or browsers. */
  tidy: boolean;
};

export type HtmlToMarkdownResult = {
  markdown: string;
  /** Elements or attributes the sanitiser took out (scripts, forms, handlers…). */
  removed: number;
  /** Images written into the Markdown. */
  images: number;
  /**
   * Images left out because their address is a file on the computer they were
   * copied on (Word puts pasted pictures there). Nobody else can open them.
   */
  localImages: number;
};

/** Deeper nesting than this is refused: the converter recurses once per level. */
export const MAX_DEPTH = 512;

// Elements with no end tag, or whose end tag is optional, would otherwise make
// a long flat document look deeply nested.
const FLAT = new Set(
  code`area base br col embed hr img input link meta source track wbr p li dt dd tr td th thead tbody tfoot option optgroup rt rp colgroup caption`.split(
    ' ',
  ),
);

/** The deepest nesting of elements, estimated from the tags without building a tree. */
export function nestingDepth(html: string): number {
  let depth = 0;
  let deepest = 0;
  // [^<>]: an unclosed tag must not make every later match scan to the end.
  for (const match of html.matchAll(/<(\/?)([a-zA-Z][\w:-]*)[^<>]*?(\/?)>/g)) {
    const name = (match[2] ?? '').toLowerCase();
    if (FLAT.has(name) || match[3] === '/') continue;
    if (match[1] === '/') depth = Math.max(0, depth - 1);
    else {
      depth += 1;
      if (depth > deepest) deepest = depth;
    }
  }
  return deepest;
}

function parseDocument(html: string): Document {
  if (typeof DOMParser !== 'function') throw new ToolError(s.noParser);
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Images whose address is a file: path, taken out before the sanitiser counts them as removed. */
function withoutLocalImages(html: string): { html: string; count: number } {
  if (!/<img\b[^<>]*?\bsrc\s*=\s*["']?\s*file:/i.test(html)) return { html, count: 0 };
  const doc = parseDocument(html);
  let count = 0;
  for (const img of Array.from(doc.body.querySelectorAll('img'))) {
    if (!/^\s*file:/i.test(img.getAttribute('src') ?? '')) continue;
    img.remove();
    count += 1;
  }
  return { html: doc.body.innerHTML, count };
}

const loadTurndown = lazyLib(() => import('turndown'));

/** Converts HTML to Markdown. The HTML is sanitised first; it may come from anyone. */
export async function htmlToMarkdown(
  html: string,
  options: HtmlToMarkdownOptions,
  signal?: AbortSignal,
): Promise<HtmlToMarkdownResult> {
  if (nestingDepth(html) > MAX_DEPTH) throw new ToolError(s.tooDeep);
  const local = withoutLocalImages(options.tidy ? tidyPastedHtml(html) : html);
  signal?.throwIfAborted();
  const { html: clean, removed } = await cleanHtml(local.html);
  signal?.throwIfAborted();
  const { default: Turndown } = await loadTurndown();
  signal?.throwIfAborted();

  const service = new Turndown({
    headingStyle: options.headingStyle,
    bulletListMarker: options.bullet,
    codeBlockStyle: options.codeBlock,
    hr: '---',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  // One space after the marker, and continuation lines indented to match it,
  // instead of Turndown's fixed three spaces.
  service.addRule('listItem', {
    filter: 'li',
    replacement: (content, node, turndownOptions) => {
      const parent = node.parentNode as Element | null;
      let marker = `${turndownOptions.bulletListMarker ?? '-'} `;
      if (parent?.nodeName === 'OL') {
        const start = Number(parent.getAttribute('start'));
        const index = Array.prototype.indexOf.call(parent.children, node) as number;
        marker = `${(Number.isFinite(start) && start > 0 ? start : 1) + index}. `;
      }
      const indent = ' '.repeat(marker.length);
      const body = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '\n')
        .replace(/\n(?=.)/g, `\n${indent}`);
      return marker + body + (node.nextSibling && !body.endsWith('\n') ? '\n' : '');
    },
  });

  service.addRule('image', {
    filter: 'img',
    replacement: (_content, node) => {
      const element = node as Element;
      const src = (element.getAttribute('src') ?? '').trim();
      if (!src) return '';
      const alt = (element.getAttribute('alt') ?? '')
        .replace(/[[\]\\]/g, '\\$&')
        .replace(/\s+/g, ' ');
      const title = element.getAttribute('title');
      const titlePart = title ? ` "${title.replace(/"/g, '\\"').replace(/\s+/g, ' ')}"` : '';
      const address = /[\s()<>]/.test(src) ? `<${src.replace(/[<>]/g, encodeURIComponent)}>` : src;
      return code`![${alt}](${address}${titlePart})`;
    },
  });

  if (options.gfm) {
    service.addRule('strikethrough', {
      filter: (node) => ['DEL', 'S', 'STRIKE'].includes(node.nodeName),
      replacement: (content) => (content.trim() ? code`~~${content}~~` : content),
    });
    // Turndown converts a table's cells before the table itself. Keeping each
    // cell's Markdown means the table rule never converts a cell again, which
    // for tables nested in tables (common in e-mail) would double the work at
    // every level.
    const cells = new WeakMap<Node, string>();
    service.addRule('tableCell', {
      filter: ['td', 'th'],
      replacement: (content, node) => {
        cells.set(node, content);
        return content;
      },
    });
    service.addRule('table', {
      filter: 'table',
      replacement: (_content, node) => pipeTable(node as Element, (cell) => cells.get(cell) ?? ''),
    });
  } else {
    service.keep(['table']);
  }

  const doc = parseDocument(clean);
  let images = 0;
  const localImages = options.images === 'drop' ? 0 : local.count;
  for (const img of Array.from(doc.body.querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim();
    if (options.images === 'drop' || !src) {
      img.remove();
      continue;
    }
    images += 1;
  }

  let markdown: string;
  try {
    markdown = service.turndown(doc.body);
  } catch (error) {
    if (error instanceof RangeError) throw new ToolError(s.tooDeep);
    throw error;
  }
  // Leading blank lines only: an indented code block may open the document.
  markdown = markdown.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  return { markdown, removed, images, localImages };
}
