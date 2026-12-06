/**
 * HTML to blocks: the structure and the text, not the styling. Semantic
 * elements map to blocks and runs; CSS is not applied, scripts never run, and
 * nothing is fetched (an image must be in the document as a data: URL, or
 * supplied by the caller). Needs a DOM: the main thread, or jsdom in tests.
 */
import { cleanHtml } from '@/engines/markdown';
import { ToolError } from '@/lib/errors';
import { dataUrlBytes, imageBlock } from './images';
import type { Alignment, Block, ImageBlock, Inline, ListItem, TableCell } from './model';
import { s } from './strings';

export type HtmlOptions = {
  signal?: AbortSignal;
  /** Bytes for an image the document names but does not contain (a file dropped beside it). */
  resolveImage?: (src: string) => Uint8Array | undefined;
  /** Turns image bytes into a block. Default: `imageBlock`, which needs a browser for formats other than JPEG and PNG. */
  makeImage?: (data: Uint8Array, alt: string, width?: number) => Promise<ImageBlock>;
};

export type HtmlResult = {
  blocks: Block[];
  /** Images that point at a web address: left out, because nothing is fetched. */
  remoteImages: number;
  /** Images given by a name that was not supplied. */
  missingImages: number;
  /** Images whose data could not be read or converted. */
  unreadableImages: number;
};

type Style = { bold?: boolean; italic?: boolean; code?: boolean; strike?: boolean; link?: string };

const BLOCK_CONTAINERS = new Set([
  'body',
  'div',
  'section',
  'article',
  'main',
  'header',
  'footer',
  'nav',
  'aside',
  'figure',
  'center',
  'details',
  'fieldset',
  'form',
  'address',
  'hgroup',
  'dl',
  'search',
]);
const SKIP = new Set([
  'script',
  'style',
  'template',
  'head',
  'title',
  'noscript',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'canvas',
  'video',
  'audio',
  'button',
  'select',
  'textarea',
  'input',
  'meta',
  'link',
  'colgroup',
  'col',
]);
const BOLD = new Set(['strong', 'b', 'th', 'dt']);
const ITALIC = new Set(['em', 'i', 'cite', 'var', 'dfn', 'figcaption']);
const CODE = new Set(['code', 'kbd', 'samp', 'tt']);
const STRIKE = new Set(['s', 'del', 'strike']);
const HEADINGS: Record<string, 1 | 2 | 3 | 4 | 5 | 6> = {
  h1: 1,
  h2: 2,
  h3: 3,
  h4: 4,
  h5: 5,
  h6: 6,
};
const BLOCK_TAGS = new Set([
  ...BLOCK_CONTAINERS,
  ...Object.keys(HEADINGS),
  'p',
  'ul',
  'ol',
  'li',
  'pre',
  'blockquote',
  'table',
  'hr',
  'dd',
  'dt',
  'figcaption',
  'summary',
]);

const MAX_NESTING = 400;
const TASK_MARKS: Record<string, boolean> = { '☐': false, '☑': true, '☒': true };

const isElement = (node: Node): node is Element => node.nodeType === 1;
const isText = (node: Node): boolean => node.nodeType === 3;
const tagOf = (element: Element) => element.tagName.toLowerCase();

/** Whitespace as HTML renders it: runs collapsed, none at the start or end of a line. */
export function tidyInlines(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  let atLineStart = true;
  for (const run of inlines) {
    if (run.text === '\n') {
      const last = out[out.length - 1];
      if (last && last.text !== '\n') last.text = last.text.replace(/ +$/, '');
      out.push({ text: '\n' });
      atLineStart = true;
      continue;
    }
    let text = run.text.replace(/[ \t\n\r\f]+/g, ' ');
    if (atLineStart || out[out.length - 1]?.text.endsWith(' ')) text = text.replace(/^ /, '');
    if (text === '') continue;
    out.push({ ...run, text });
    atLineStart = false;
  }
  while (out.length > 0) {
    const last = out[out.length - 1] as Inline;
    if (last.text === '\n') {
      out.pop();
      continue;
    }
    last.text = last.text.replace(/ +$/, '');
    if (last.text === '') {
      out.pop();
      continue;
    }
    break;
  }
  return out.filter((run) => run.text !== '');
}

function numberAttribute(element: Element, name: string): number | undefined {
  const value = Number.parseInt(element.getAttribute(name) ?? '', 10);
  return Number.isFinite(value) ? value : undefined;
}

function alignmentOf(element: Element): Alignment | undefined {
  const value = (element.getAttribute('align') ?? '').toLowerCase();
  return value === 'center' || value === 'right' || value === 'left' ? value : undefined;
}

function isRemote(src: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(src) || /^(?:https?|ftp|blob):/i.test(src);
}

class Mapper {
  remoteImages = 0;
  missingImages = 0;
  unreadableImages = 0;

  constructor(private readonly options: HtmlOptions) {}

  async image(element: Element): Promise<ImageBlock | null> {
    const src = (element.getAttribute('src') ?? '').trim();
    const alt = (element.getAttribute('alt') ?? '').trim();
    const widthPx = numberAttribute(element, 'width');
    const width = widthPx && widthPx > 0 ? widthPx * 0.75 : undefined;
    if (src === '') return null;
    let data: Uint8Array | null | undefined = null;
    if (/^data:/i.test(src)) data = dataUrlBytes(src);
    else if (isRemote(src)) {
      this.remoteImages += 1;
      return null;
    } else {
      data = this.options.resolveImage?.(src);
      if (!data) {
        this.missingImages += 1;
        return null;
      }
    }
    if (!data) {
      this.unreadableImages += 1;
      return null;
    }
    try {
      const make =
        this.options.makeImage ??
        ((bytes, text, w) =>
          imageBlock(bytes, { alt: text, width: w, signal: this.options.signal }));
      return await make(data, alt, width);
    } catch {
      this.options.signal?.throwIfAborted();
      this.unreadableImages += 1;
      return null;
    }
  }

  /** Inline content of a node, with images lifted out to `images`. */
  async inlines(node: Node, style: Style, into: Inline[], images: ImageBlock[], depth: number) {
    if (depth > MAX_NESTING) throw new ToolError(s.tooDeep);
    if (isText(node)) {
      // A newline in the source is only whitespace; a run of exactly "\n" means <br>.
      const text = (node.textContent ?? '').replace(/\n/g, ' ');
      if (text !== '') into.push({ text, ...style });
      return;
    }
    if (!isElement(node)) return;
    const tag = tagOf(node);
    if (SKIP.has(tag) || node.hasAttribute('hidden')) return;
    if (tag === 'br') {
      into.push({ text: '\n' });
      return;
    }
    if (tag === 'img') {
      const image = await this.image(node);
      if (image) images.push(image);
      return;
    }
    const next: Style = { ...style };
    if (BOLD.has(tag)) next.bold = true;
    if (ITALIC.has(tag)) next.italic = true;
    if (CODE.has(tag)) next.code = true;
    if (STRIKE.has(tag)) next.strike = true;
    if (tag === 'a') {
      const href = node.getAttribute('href');
      if (href && /^(?:https?:|mailto:)/i.test(href.trim())) next.link = href.trim();
    }
    for (const child of Array.from(node.childNodes)) {
      await this.inlines(child, next, into, images, depth + 1);
    }
  }

  /** Blocks from a container's children: inline stretches become paragraphs. */
  async blocks(parent: Node, depth: number, out: Block[] = []): Promise<Block[]> {
    if (depth > MAX_NESTING) throw new ToolError(s.tooDeep);
    this.options.signal?.throwIfAborted();
    let pending: Inline[] = [];
    let pendingImages: ImageBlock[] = [];
    const flush = () => {
      const inlines = tidyInlines(pending);
      if (inlines.length > 0) out.push({ type: 'paragraph', inlines });
      out.push(...pendingImages);
      pending = [];
      pendingImages = [];
    };
    for (const child of Array.from(parent.childNodes)) {
      if (isElement(child) && BLOCK_TAGS.has(tagOf(child)) && !SKIP.has(tagOf(child))) {
        flush();
        await this.block(child, depth + 1, out);
      } else if (isElement(child) && tagOf(child) === 'img') {
        flush();
        const image = await this.image(child);
        if (image) out.push(image);
      } else {
        await this.inlines(child, {}, pending, pendingImages, depth + 1);
      }
    }
    flush();
    return out;
  }

  async paragraphLike(element: Element, style: Style, depth: number, out: Block[]) {
    const inlines: Inline[] = [];
    const images: ImageBlock[] = [];
    // A paragraph-like element can still hold blocks (a <div> in an <li>, a list in a <dd>).
    const hasBlocks = Array.from(element.children).some((child) => BLOCK_TAGS.has(tagOf(child)));
    if (hasBlocks) {
      await this.blocks(element, depth, out);
      return;
    }
    for (const child of Array.from(element.childNodes)) {
      await this.inlines(child, style, inlines, images, depth + 1);
    }
    const tidy = tidyInlines(inlines);
    if (tidy.length > 0) out.push({ type: 'paragraph', inlines: tidy });
    out.push(...images);
  }

  async listItem(element: Element, depth: number): Promise<ListItem> {
    let checked: boolean | undefined;
    // A task box: an <input type=checkbox> (HTML), or the marked symbol the Markdown engine writes.
    const first = Array.from(element.childNodes).find(
      (node) => !(isText(node) && (node.textContent ?? '').trim() === ''),
    );
    const firstElement = first && isElement(first) ? first : null;
    const target =
      firstElement && tagOf(firstElement) === 'p'
        ? Array.from(firstElement.childNodes).find(
            (node) => !(isText(node) && (node.textContent ?? '').trim() === ''),
          )
        : first;
    if (target && isElement(target)) {
      const tag = tagOf(target);
      const mark = (target.textContent ?? '').trim();
      if (tag === 'input' && (target.getAttribute('type') ?? '').toLowerCase() === 'checkbox') {
        checked = target.hasAttribute('checked');
        target.remove();
      } else if (tag === 'span' && target.getAttribute('role') === 'img' && mark in TASK_MARKS) {
        checked = TASK_MARKS[mark];
        target.remove();
      }
    }
    const blocks = await this.blocks(element, depth);
    return checked === undefined ? { blocks } : { blocks, checked };
  }

  /** A cell's text. A cell holds only text, so its images go to `images`, to follow the table. */
  async cell(element: Element, depth: number, images: ImageBlock[]): Promise<TableCell> {
    const inner = await this.blocks(element, depth);
    images.push(...imagesIn(inner));
    const runs: Inline[] = [];
    for (const block of inner) {
      const text = blockInlines(block);
      if (text.length === 0) continue;
      if (runs.length > 0) runs.push({ text: '\n' });
      runs.push(...text);
    }
    return runs;
  }

  async table(element: Element, depth: number, images: ImageBlock[]): Promise<Block> {
    const rows: Element[] = [];
    const collect = (node: Element) => {
      for (const child of Array.from(node.children)) {
        const tag = tagOf(child);
        if (tag === 'tr') rows.push(child);
        else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') collect(child);
      }
    };
    collect(element);
    let header: TableCell[] = [];
    const body: TableCell[][] = [];
    let align: Alignment[] | undefined;
    for (const [index, row] of rows.entries()) {
      const cells = Array.from(row.children).filter((cell) => ['td', 'th'].includes(tagOf(cell)));
      const values: TableCell[] = [];
      for (const cell of cells) {
        const content = await this.cell(cell, depth + 1, images);
        // A cell spanning columns is followed by empty cells, so later columns stay in line.
        const span = Math.min(50, Math.max(1, numberAttribute(cell, 'colspan') ?? 1));
        values.push(content);
        for (let extra = 1; extra < span; extra += 1) values.push([]);
      }
      const inHead = row.parentElement && tagOf(row.parentElement) === 'thead';
      const allHeads = cells.length > 0 && cells.every((cell) => tagOf(cell) === 'th');
      if (index === 0 && (inHead || allHeads)) {
        header = values;
        align = cells.map((cell) => alignmentOf(cell) ?? 'left');
      } else body.push(values);
      if (!align && cells.length > 0) align = cells.map((cell) => alignmentOf(cell) ?? 'left');
    }
    return { type: 'table', header, rows: body, ...(align ? { align } : {}) };
  }

  async block(element: Element, depth: number, out: Block[]): Promise<void> {
    if (depth > MAX_NESTING) throw new ToolError(s.tooDeep);
    const tag = tagOf(element);
    if (element.hasAttribute('hidden')) return;
    const level = HEADINGS[tag];
    if (level) {
      const inlines: Inline[] = [];
      const images: ImageBlock[] = [];
      for (const child of Array.from(element.childNodes)) {
        await this.inlines(child, {}, inlines, images, depth + 1);
      }
      const tidy = tidyInlines(inlines);
      if (tidy.length > 0) out.push({ type: 'heading', level, inlines: tidy });
      out.push(...images);
      return;
    }
    switch (tag) {
      case 'p':
      case 'summary':
      case 'dd':
        await this.paragraphLike(element, {}, depth, out);
        return;
      case 'dt':
        await this.paragraphLike(element, { bold: true }, depth, out);
        return;
      case 'figcaption':
        await this.paragraphLike(element, { italic: true }, depth, out);
        return;
      case 'li':
        // A stray <li> outside a list reads as an item of a one-item list.
        out.push({ type: 'list', ordered: false, items: [await this.listItem(element, depth)] });
        return;
      case 'ul':
      case 'ol': {
        const items: ListItem[] = [];
        for (const child of Array.from(element.children)) {
          if (tagOf(child) === 'li') items.push(await this.listItem(child, depth + 1));
          else if (tagOf(child) === 'ul' || tagOf(child) === 'ol') {
            // Lists nested directly in a list (old editors write this) belong to the item before.
            const nested: Block[] = [];
            await this.block(child, depth + 1, nested);
            const last = items[items.length - 1];
            if (last) last.blocks.push(...nested);
            else items.push({ blocks: nested });
          }
        }
        if (items.length === 0) return;
        const start = tag === 'ol' ? numberAttribute(element, 'start') : undefined;
        out.push({
          type: 'list',
          ordered: tag === 'ol',
          items,
          ...(start !== undefined ? { start } : {}),
        });
        return;
      }
      case 'pre': {
        const text = (element.textContent ?? '').replace(/^\n/, '');
        if (text.trim() !== '') out.push({ type: 'code', text });
        return;
      }
      case 'blockquote': {
        const inner = await this.blocks(element, depth);
        if (inner.length > 0) out.push({ type: 'quote', blocks: inner });
        return;
      }
      case 'table': {
        const images: ImageBlock[] = [];
        out.push(await this.table(element, depth, images), ...images);
        return;
      }
      case 'hr':
        out.push({ type: 'rule' });
        return;
      default:
        await this.blocks(element, depth, out);
    }
  }
}

function imagesIn(blocks: readonly Block[]): ImageBlock[] {
  return blocks.flatMap((block) => {
    if (block.type === 'image') return [block];
    if (block.type === 'quote') return imagesIn(block.blocks);
    if (block.type === 'list') return block.items.flatMap((item) => imagesIn(item.blocks));
    return [];
  });
}

function blockInlines(block: Block): Inline[] {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return block.inlines;
    case 'code':
      return [{ text: block.text, code: true }];
    case 'quote':
      return block.blocks.flatMap((inner, index) =>
        index > 0 ? [{ text: '\n' }, ...blockInlines(inner)] : blockInlines(inner),
      );
    case 'list':
      return block.items.flatMap((item, index) => {
        const runs = item.blocks.flatMap(blockInlines);
        return index > 0 ? [{ text: '\n' }, ...runs] : runs;
      });
    case 'table':
      return block.rows.flatMap((row) => row.flat());
    default:
      return [];
  }
}

/** Maps a parsed, trusted DOM (already sanitised) to blocks. */
export async function domToBlocks(root: Node, options: HtmlOptions = {}): Promise<HtmlResult> {
  const mapper = new Mapper(options);
  const blocks = await mapper.blocks(root, 0);
  return {
    blocks,
    remoteImages: mapper.remoteImages,
    missingImages: mapper.missingImages,
    unreadableImages: mapper.unreadableImages,
  };
}

/**
 * The sanitiser removes every <input>, and with it whether a task-list item is
 * done. Checkboxes become the marked symbols the Markdown engine writes, which
 * survive it. DOMParser's document is inert: nothing in it runs or loads.
 */
function markTaskBoxes(html: string): string {
  if (!/<input/i.test(html)) return html;
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const leads = (node: Node) =>
    Array.from(node.parentNode?.childNodes ?? []).find(
      (child) => !(isText(child) && (child.textContent ?? '').trim() === ''),
    ) === node;
  // Only a box that opens a list item (or the paragraph opening one) marks a task.
  const boxes = Array.from(parsed.querySelectorAll('input[type="checkbox" i]')).filter((box) => {
    const parent = box.parentElement;
    if (!parent || !leads(box)) return false;
    if (tagOf(parent) === 'li') return true;
    return (
      tagOf(parent) === 'p' &&
      parent.parentElement !== null &&
      tagOf(parent.parentElement) === 'li' &&
      leads(parent)
    );
  });
  if (boxes.length === 0) return html;
  for (const box of boxes) {
    const mark = parsed.createElement('span');
    mark.setAttribute('role', 'img');
    mark.textContent = box.hasAttribute('checked') ? '☑' : '☐';
    box.replaceWith(mark);
  }
  return parsed.body.innerHTML;
}

/** Sanitises HTML with DOMPurify, parses it with DOMParser and maps it to blocks. Browser only. */
export async function htmlToBlocks(html: string, options: HtmlOptions = {}): Promise<HtmlResult> {
  const { html: clean } = await cleanHtml(markTaskBoxes(html));
  const parsed = new DOMParser().parseFromString(clean, 'text/html');
  return domToBlocks(parsed.body, options);
}
