import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const ELEMENT = 1;
const TEXT = 3;
const CDATA = 4;

/** Content a reader never sees as text. */
const SKIP = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'head',
  'title',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'canvas',
  'audio',
  'video',
]);

/** Blocks separated by a blank line. */
const PARAGRAPH = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'pre',
  'table',
  'ul',
  'ol',
  'dl',
  'blockquote',
  'figure',
  'hr',
]);

/** Blocks that start a new line. */
const BLOCK = new Set([
  'address',
  'article',
  'aside',
  'caption',
  'dd',
  'details',
  'dialog',
  'div',
  'dt',
  'fieldset',
  'figcaption',
  'footer',
  'form',
  'header',
  'hgroup',
  'legend',
  'li',
  'main',
  'nav',
  'section',
  'summary',
  'tr',
]);

const PRESERVE = new Set(['pre', 'textarea', 'listing', 'plaintext']);

/** The white space HTML collapses. Not the non-breaking space, which is content. */
const HTML_SPACE = /[ \t\n\f\r]+/g;

export type ParseHtml = (html: string) => Document;

export function parseWithDomParser(html: string): Document {
  if (typeof DOMParser !== 'function') throw new ToolError(s.noParser);
  // A parsed document has no browsing context: scripts do not run and nothing is fetched.
  return new DOMParser().parseFromString(html, 'text/html');
}

/**
 * Collects output as pieces rather than one growing string: reading back the end of a string
 * built with += makes the engine copy all of it, which turned many links into minutes of work.
 */
class TextWriter {
  private parts: string[] = [];
  private last = '';
  private pendingBreaks = 0;
  private pendingSpace = false;

  constructor(private readonly keepBreaks: boolean) {}

  private append(value: string): void {
    this.parts.push(value);
    this.last = value.charAt(value.length - 1);
  }

  /** A position to read back from with `since`. */
  get mark(): number {
    return this.parts.length;
  }

  since(mark: number): string {
    return this.parts.slice(mark).join('');
  }

  toString(): string {
    return this.parts.join('');
  }

  private flush(): void {
    if (this.parts.length === 0) {
      this.pendingBreaks = 0;
      this.pendingSpace = false;
      return;
    }
    if (this.pendingBreaks > 0) {
      this.append('\n'.repeat(this.pendingBreaks));
    } else if (this.pendingSpace && !/\s/.test(this.last)) {
      this.append(' ');
    }
    this.pendingBreaks = 0;
    this.pendingSpace = false;
  }

  text(raw: string): void {
    const collapsed = raw.replace(HTML_SPACE, ' ');
    if (collapsed.startsWith(' ')) this.pendingSpace = true;
    const words = collapsed.trim();
    if (words === '') return;
    this.flush();
    this.append(words);
    if (collapsed.endsWith(' ')) this.pendingSpace = true;
  }

  preformatted(raw: string): void {
    if (raw === '') return;
    this.flush();
    this.append(this.keepBreaks ? raw.replace(/\r\n?/g, '\n') : raw.replace(HTML_SPACE, ' '));
  }

  /** Text that is part of the layout, such as a tab between table cells or a list marker. */
  literal(value: string): void {
    this.flush();
    this.append(value);
  }

  block(lines: 1 | 2): void {
    if (this.keepBreaks) this.pendingBreaks = Math.max(this.pendingBreaks, lines);
    else this.pendingSpace = true;
  }

  lineBreak(): void {
    if (!this.keepBreaks) {
      this.pendingSpace = true;
      return;
    }
    if (this.parts.length === 0) return;
    // Two <br> in a row leave a blank line, as they do on the page.
    this.pendingBreaks += 1;
  }
}

type Frame = { node: Node; leaving: boolean; linkStart?: number };

function isSafeToShow(href: string): boolean {
  const trimmed = href.trim();
  return trimmed !== '' && !trimmed.startsWith('#') && !/^javascript:/i.test(trimmed);
}

/** Readable text from an HTML document or fragment, without ever adding it to the page. */
export function stripHtml(html: string, options: Options, parse: ParseHtml = parseWithDomParser) {
  if (html.trim() === '') return '';
  const doc = parse(html);
  const writer = new TextWriter(options.keepBreaks);
  const root: Node = doc.body ?? doc.documentElement;
  let preDepth = 0;
  const olCounters = new Map<Element, number>();

  // An explicit stack rather than recursion, so deeply nested markup cannot overflow it.
  const stack: Frame[] = [];
  for (let child = root.lastChild; child; child = child.previousSibling) {
    stack.push({ node: child, leaving: false });
  }

  while (stack.length > 0) {
    const frame = stack.pop() as Frame;
    const node = frame.node;

    if (node.nodeType === TEXT || node.nodeType === CDATA) {
      const value = node.nodeValue ?? '';
      if (preDepth > 0) writer.preformatted(value);
      else writer.text(value);
      continue;
    }
    if (node.nodeType !== ELEMENT) continue;

    const element = node as Element;
    const tag = element.localName;

    if (frame.leaving) {
      if (PRESERVE.has(tag)) preDepth -= 1;
      if (PARAGRAPH.has(tag)) writer.block(2);
      else if (BLOCK.has(tag)) writer.block(1);
      if (tag === 'a' && options.keepLinks && frame.linkStart !== undefined) {
        const href = element.getAttribute('href') ?? '';
        const label = writer.since(frame.linkStart).trim();
        if (isSafeToShow(href) && label !== href.trim()) {
          writer.literal(code` (${href.trim()})`);
        }
      }
      continue;
    }

    if (SKIP.has(tag)) continue;
    if (tag === 'br') {
      writer.lineBreak();
      continue;
    }
    if (tag === 'hr') {
      writer.block(2);
      continue;
    }
    if (PARAGRAPH.has(tag)) writer.block(2);
    else if (BLOCK.has(tag)) writer.block(1);

    if ((tag === 'td' || tag === 'th') && element.previousElementSibling) {
      writer.literal(options.keepBreaks ? '\t' : ' ');
    }
    if (tag === 'li' && options.keepBreaks) {
      const list = element.parentElement;
      if (list?.localName === 'ol') {
        const number = olCounters.get(list) ?? 1;
        olCounters.set(list, number + 1);
        writer.literal(code`${number}. `);
      } else {
        writer.literal(code`- `);
      }
    }
    if (PRESERVE.has(tag)) preDepth += 1;
    if (tag === 'ol') {
      const start = Number.parseInt(element.getAttribute('start') ?? '', 10);
      olCounters.set(element, Number.isFinite(start) ? start : 1);
    }

    stack.push({ node, leaving: true, linkStart: tag === 'a' ? writer.mark : undefined });
    for (let child = node.lastChild; child; child = child.previousSibling) {
      stack.push({ node: child, leaving: false });
    }
  }

  return writer.toString().trimEnd();
}
