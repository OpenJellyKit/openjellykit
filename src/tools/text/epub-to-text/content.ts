import { tokens } from './markup';

export type Format = 'text' | 'markdown';

export type Chapter = {
  /** The first heading in the document, or its <title>, or '' when it has neither. */
  title: string;
  /** The readable text, without a trailing newline. '' when the document holds no text. */
  body: string;
};

type Style = { em: boolean; strong: boolean; code: boolean };
/** `raw` text (a line break, a cell separator) is written as it is, never escaped. */
type Run = { text: string; style: Style; raw?: boolean };

type BlockKind = 'p' | 'h' | 'li' | 'pre' | 'hr';
/** `list` numbers the outermost list an item belongs to, so that two lists in a row stay apart. */
type Block = { kind: BlockKind; text: string; level: number; quote: number; list?: number };

/** Elements whose content is not part of the reading text. */
const SKIPPED = new Set(['script', 'style', 'svg', 'math', 'template', 'noscript', 'object']);

/** Elements that start a new block of text. */
const BLOCKS = new Set([
  'address',
  'article',
  'aside',
  'body',
  'caption',
  'center',
  'dd',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'header',
  'html',
  'main',
  'nav',
  'ol',
  'p',
  'section',
  'table',
  'tbody',
  'thead',
  'tfoot',
  'tr',
  'ul',
]);

const HEADING = /^h([1-6])$/;
const HTML_SPACE = /[ \t\n\r\f]+/g;
const NONE: Style = { em: false, strong: false, code: false };

/** Converts one XHTML document of a book into plain text or Markdown. */
export function convertDocument(source: string, format: Format): Chapter {
  const blocks: Block[] = [];
  let runs: Run[] = [];
  let heading = 0;
  let firstHeading = '';
  let title = '';
  let inTitle = false;
  let skipDepth = 0;
  let skipName = '';
  let pre = 0;
  let quote = 0;
  let em = 0;
  let strong = 0;
  let codeDepth = 0;
  const lists: { ordered: boolean; next: number }[] = [];
  let pendingItem: string | null = null;
  let listCount = 0;
  let cellCount = 0;

  const style = (): Style =>
    em || strong || codeDepth
      ? { em: em > 0, strong: strong > 0, code: codeDepth > 0 && pre === 0 }
      : NONE;

  const flush = () => {
    const text = pre > 0 ? runs.map((run) => run.text).join('') : renderInline(runs, format).trim();
    runs = [];
    cellCount = 0;
    if (!text.trim()) return;
    if (pre > 0) {
      blocks.push({ kind: 'pre', text: text.replace(/^\n+|\s+$/g, ''), level: 0, quote });
    } else if (heading > 0) {
      blocks.push({ kind: 'h', text: text.replace(/\\?\n/g, ' '), level: heading, quote });
      if (!firstHeading) firstHeading = plainText(text, format);
    } else if (pendingItem !== null) {
      blocks.push({
        kind: 'li',
        text: pendingItem + text,
        level: lists.length,
        quote,
        list: listCount,
      });
      pendingItem = null;
    } else {
      blocks.push({ kind: 'p', text, level: 0, quote });
    }
  };

  for (const token of tokens(source)) {
    if (skipDepth > 0) {
      if (token.kind === 'open' && token.name === skipName && !token.selfClosing) skipDepth += 1;
      if (token.kind === 'close' && token.name === skipName) skipDepth -= 1;
      continue;
    }

    if (token.kind === 'text') {
      if (inTitle) {
        title += token.text;
        continue;
      }
      runs.push({
        text: pre > 0 ? token.text : token.text.replace(HTML_SPACE, ' '),
        style: style(),
      });
      continue;
    }

    const name = token.name;
    if (token.kind === 'open') {
      if (name === 'title' && !token.selfClosing) {
        inTitle = true;
        continue;
      }
      // Page-number markers from the print edition interrupt sentences; they are not text.
      const role = `${token.attrs.get('epub:type') ?? ''} ${token.attrs.get('role') ?? ''}`;
      const skip =
        SKIPPED.has(name) ||
        (/pagebreak/.test(role) && !token.selfClosing) ||
        name === 'rt' ||
        name === 'rp';
      if (skip) {
        if (!token.selfClosing) {
          skipDepth = 1;
          skipName = name;
        }
        continue;
      }
      if (name === 'head' && !token.selfClosing) {
        // The head is skipped, except that its <title> names the chapter.
        continue;
      }
      const level = HEADING.exec(name);
      if (level) {
        flush();
        heading = Number(level[1]);
      } else if (name === 'br') {
        runs.push({ text: '\n', style: NONE, raw: true });
      } else if (name === 'hr') {
        flush();
        blocks.push({ kind: 'hr', text: '', level: 0, quote });
      } else if (name === 'pre') {
        flush();
        pre += 1;
      } else if (name === 'blockquote') {
        flush();
        quote += 1;
      } else if (name === 'ul' || name === 'ol') {
        flush();
        if (lists.length === 0) listCount += 1;
        const start = Number(token.attrs.get('start'));
        lists.push({ ordered: name === 'ol', next: Number.isInteger(start) ? start : 1 });
      } else if (name === 'li') {
        flush();
        const list = lists.at(-1);
        const marker = list?.ordered ? `${list.next}. ` : '- ';
        if (list?.ordered) list.next += 1;
        pendingItem = marker;
      } else if (name === 'td' || name === 'th') {
        if (cellCount > 0) {
          runs.push({ text: format === 'markdown' ? ' | ' : '\t', style: NONE, raw: true });
        }
        cellCount += 1;
      } else if (name === 'em' || name === 'i' || name === 'cite' || name === 'dfn') {
        if (!token.selfClosing) em += 1;
      } else if (name === 'strong' || name === 'b') {
        if (!token.selfClosing) strong += 1;
      } else if (name === 'code' || name === 'kbd' || name === 'samp') {
        if (!token.selfClosing) codeDepth += 1;
      } else if (name === 'img') {
        // Pictures are not carried over; their description is, where the book gives one.
        const alt = token.attrs.get('alt')?.trim();
        if (alt && format === 'text') runs.push({ text: alt, style: NONE });
      } else if (BLOCKS.has(name)) {
        flush();
      }
      continue;
    }

    // Closing tags.
    if (name === 'title' && inTitle) {
      inTitle = false;
    } else if (HEADING.test(name)) {
      flush();
      heading = 0;
    } else if (name === 'pre') {
      flush();
      pre = Math.max(0, pre - 1);
    } else if (name === 'blockquote') {
      flush();
      quote = Math.max(0, quote - 1);
    } else if (name === 'ul' || name === 'ol') {
      flush();
      lists.pop();
      pendingItem = null;
    } else if (name === 'li') {
      flush();
      pendingItem = null;
    } else if (name === 'em' || name === 'i' || name === 'cite' || name === 'dfn') {
      em = Math.max(0, em - 1);
    } else if (name === 'strong' || name === 'b') {
      strong = Math.max(0, strong - 1);
    } else if (name === 'code' || name === 'kbd' || name === 'samp') {
      codeDepth = Math.max(0, codeDepth - 1);
    } else if (BLOCKS.has(name) || name === 'td' || name === 'th') {
      if (name !== 'td' && name !== 'th') flush();
    }
  }
  flush();

  const cleanTitle = title.replace(HTML_SPACE, ' ').trim();
  return { title: firstHeading || cleanTitle, body: renderBlocks(blocks, format) };
}

function renderBlocks(blocks: readonly Block[], format: Format): string {
  let out = '';
  let previous: Block | null = null;
  for (const block of blocks) {
    let text: string;
    if (block.kind === 'h') {
      text = format === 'markdown' ? `${'#'.repeat(block.level)} ${block.text}` : block.text;
    } else if (block.kind === 'li') {
      text = `${' '.repeat((format === 'markdown' ? 4 : 2) * Math.max(0, block.level - 1))}${block.text}`;
    } else if (block.kind === 'pre') {
      text = format === 'markdown' ? fence(block.text) : block.text;
    } else if (block.kind === 'hr') {
      text = '* * *';
    } else {
      text = block.text;
    }
    if (block.quote > 0) {
      const prefix =
        format === 'markdown' ? `${'> '.repeat(block.quote)}` : '    '.repeat(block.quote);
      text = text
        .split('\n')
        .map((line) => (prefix + line).trimEnd())
        .join('\n');
    }
    if (previous) {
      // Items of one list stay together; everything else is a paragraph of its own.
      const tight =
        previous.kind === 'li' &&
        block.kind === 'li' &&
        previous.list === block.list &&
        previous.quote === block.quote;
      out += tight ? '\n' : '\n\n';
    }
    out += text;
    previous = block;
  }
  return out;
}

/** The longest run of backticks in a text. A loop: spreading every run into Math.max overflows. */
function longestTicks(text: string): number {
  let longest = 0;
  for (const run of text.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  return longest;
}

function fence(text: string): string {
  const longest = Math.max(2, longestTicks(text));
  const marks = '`'.repeat(longest + 1);
  return `${marks}\n${text}\n${marks}`;
}

/** Markdown punctuation that would change the meaning of plain text. */
const MARKDOWN_SPECIAL = /[\\`*_[\]<>#|]/g;

function escapeMarkdown(text: string): string {
  return text.replace(MARKDOWN_SPECIAL, '\\$&');
}

/** A line of text that Markdown would read as a list item, heading or quote if left alone. */
function guardLineStart(text: string): string {
  return text
    .replace(/^(\s*)(\d+)([.)])(\s)/, '$1$2\\$3$4')
    .replace(/^(\s*)([-+])(\s)/, '$1\\$2$3');
}

function renderInline(runs: readonly Run[], format: Format): string {
  let out = '';
  if (format === 'text') {
    out = runs.map((run) => run.text).join('');
  } else {
    let index = 0;
    while (index < runs.length) {
      const first = runs[index];
      if (!first) break;
      if (first.raw) {
        out += first.text;
        index += 1;
        continue;
      }
      let text = '';
      const key = styleKey(first.style);
      while (index < runs.length) {
        const run = runs[index];
        if (!run || run.raw || styleKey(run.style) !== key) break;
        text += run.text;
        index += 1;
      }
      out += wrap(text, first.style);
    }
  }
  const lines = out
    .replace(/ {2,}/g, ' ')
    .trim()
    .split(/ *\n */);
  // In Markdown a line break inside a paragraph is written as a backslash at the end of the line.
  return format === 'markdown' ? lines.map(guardLineStart).join('\\\n') : lines.join('\n');
}

function styleKey(style: Style): string {
  return `${style.em ? 1 : 0}${style.strong ? 1 : 0}${style.code ? 1 : 0}`;
}

/** Puts emphasis markers around the words only, so that "*word *" never appears. */
function wrap(text: string, style: Style): string {
  const leading = /^\s*/.exec(text)?.[0] ?? '';
  const trailing = /\s*$/.exec(text)?.[0] ?? '';
  const core = text.slice(leading.length, text.length - trailing.length);
  if (!core) return text;
  if (style.code) {
    const ticks = '`'.repeat(longestTicks(core) + 1);
    const pad = core.startsWith('`') || core.endsWith('`') ? ' ' : '';
    return `${leading}${ticks}${pad}${core}${pad}${ticks}${trailing}`;
  }
  const escaped = escapeMarkdown(core);
  const marker = style.em && style.strong ? '***' : style.strong ? '**' : style.em ? '*' : '';
  return `${leading}${marker}${escaped}${marker}${trailing}`;
}

/** The words of a rendered line without Markdown escapes and markers, for a chapter title. */
function plainText(text: string, format: Format): string {
  if (format === 'text') return text.replace(/\s+/g, ' ').trim();
  return text
    .replace(/\\\n/g, ' ')
    .replace(/[*`]+/g, '')
    .replace(/\\(.)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
