import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type FormatResult = {
  output: string;
  changed: boolean;
  /** Underlined headings rewritten as # headings. */
  headingsConverted: number;
};

type Point = { offset?: number };
type MdNode = {
  type: string;
  depth?: number;
  position?: { start: Point; end: Point };
  children?: MdNode[];
};

type Edit = { start: number; end: number; text: string };

const loadPrettier = () =>
  Promise.all([import('prettier/standalone'), import('prettier/plugins/markdown')]);

// A trailing run of # preceded by a space (or alone) would be read as an ATX closing sequence.
const CLOSING_HASHES = /(^|[ \t])(#+)$/;
// Continuation lines of a heading inside a quote or list repeat the container's prefix.
const CONTAINER_PREFIX = /^(?:[ \t]*>)*[ \t]*/;

/** Rewrites one setext heading's source as a single-line ATX heading. */
export function setextToAtx(source: string, depth: number): string {
  const lines = source.split(/\r?\n/);
  lines.pop(); // the === or --- underline
  const content = lines
    .map((line, index) => {
      let text = (index === 0 ? line : line.replace(CONTAINER_PREFIX, '')).trim();
      // A hard break at the end of a line means nothing on a single line.
      const slashes = /\\+$/.exec(text)?.[0].length ?? 0;
      if (slashes % 2 === 1) text = text.slice(0, -1).trimEnd();
      return text;
    })
    .filter((text) => text !== '')
    .join(' ')
    .replace(CLOSING_HASHES, (_, space: string, hashes: string) => `${space}\\${hashes}`);
  return `${'#'.repeat(depth)} ${content}`;
}

function collectSetext(node: MdNode, text: string, edits: Edit[]): void {
  if (node.type === 'heading' && node.depth && node.position) {
    const start = node.position.start.offset;
    const end = node.position.end.offset;
    if (start !== undefined && end !== undefined && text[start] !== '#') {
      edits.push({ start, end, text: setextToAtx(text.slice(start, end), node.depth) });
    }
    return;
  }
  for (const child of node.children ?? []) collectSetext(child, text, edits);
}

/**
 * Normalises Markdown with Prettier's Markdown printer. Underlined headings are
 * first rewritten as # headings when asked, since Prettier keeps them as written.
 */
export async function formatMarkdown(input: string, options: Options): Promise<FormatResult> {
  const [prettier, markdown] = await loadPrettier();
  // The parser drops a byte order mark, so its offsets would be one short; it is put back after.
  const bom = input.startsWith('﻿') ? '﻿' : '';
  let source = input.slice(bom.length).replace(/\r\n?/g, '\n');
  let headingsConverted = 0;

  try {
    if (options.headings === 'atx') {
      const parse = markdown.parsers.markdown.parse as (text: string, options: object) => unknown;
      const tree = (await parse(source, {})) as MdNode;
      const edits: Edit[] = [];
      collectSetext(tree, source, edits);
      edits.sort((a, b) => b.start - a.start);
      for (const edit of edits) {
        source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
      }
      headingsConverted = edits.length;
    }

    const output =
      bom +
      (await prettier.format(source, {
        parser: 'markdown',
        plugins: [markdown],
        proseWrap: options.wrap,
        printWidth: options.width,
        embeddedLanguageFormatting: 'off',
      }));
    return { output, changed: output !== input, headingsConverted };
  } catch (cause) {
    throw new ToolError(s.couldNotFormat, {
      detail: cause instanceof Error ? cause.message : undefined,
      cause,
    });
  }
}
