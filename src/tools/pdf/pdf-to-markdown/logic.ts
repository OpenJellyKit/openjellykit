import {
  groupBlocks,
  headingLevels,
  layoutLines,
  type PdfTextPage,
  type TextBlock,
  type TextLine,
} from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Section =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'item'; ordered: boolean; number: number; depth: number; text: string };

// Controls other than tab and line breaks, and lone surrogate halves: they
// would only corrupt the file.
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Cs}/gu;

function clean(text: string): string {
  return text.replace(forbidden, '').trim();
}

// Symbol bullets may touch the text; a hyphen or asterisk must be followed by
// a space, or every hyphenated word at a line start would become an item.
// U+F0B7 and U+F0A7 are the private-use bullets of Symbol and Wingdings.
const SYMBOL_BULLET = /^[•◦▪▫‣⁃●○■□▸►✓✔➢➤]\s*(?=\S)/u;
const TEXT_BULLET = /^[-*–—·]\s+(?=\S)/u;
const NUMBERED = /^(\d{1,3})[.)]\s+(?=\S)/;

type Marker = { ordered: boolean; number: number; length: number };

/** The list marker a line starts with, if any. */
export function listMarker(text: string): Marker | null {
  const symbol = SYMBOL_BULLET.exec(text) ?? TEXT_BULLET.exec(text);
  if (symbol) return { ordered: false, number: 0, length: symbol[0].length };
  const numbered = NUMBERED.exec(text);
  if (numbered) return { ordered: true, number: Number(numbered[1]), length: numbered[0].length };
  return null;
}

type Draft =
  | { kind: 'paragraph'; lines: TextLine[] }
  | { kind: 'item'; marker: Marker; x: number; lines: TextLine[] };

/** The paragraph's own text, joined the way the engine joins any block. */
function joinedText(lines: TextLine[]): string {
  return groupBlocks(lines)
    .map((block) => block.text)
    .join(' ');
}

/**
 * Splits a block at lines that start with a list marker. A line without a
 * marker continues the item above it when it is indented past that item's
 * marker, and otherwise starts a paragraph.
 */
function splitBlock(block: TextBlock): Draft[] {
  const drafts: Draft[] = [];
  for (const line of block.lines) {
    const marker = listMarker(line.text);
    const last = drafts.at(-1);
    if (marker) {
      drafts.push({
        kind: 'item',
        marker,
        x: line.x,
        lines: [{ ...line, text: line.text.slice(marker.length) }],
      });
    } else if (last && (last.kind === 'paragraph' || line.x > last.x + 0.5)) {
      last.lines.push(line);
    } else {
      drafts.push({ kind: 'paragraph', lines: [line] });
    }
  }
  return drafts;
}

/** Indentation levels from the x of each item's marker, nearest 4 points. */
function assignDepths(items: { x: number }[]): number[] {
  const steps: number[] = [];
  for (const x of [...new Set(items.map((item) => item.x))].sort((p, q) => p - q)) {
    const last = steps.at(-1);
    if (last === undefined || x - last > 4) steps.push(x);
  }
  const depths: number[] = [];
  let previous = -1;
  for (const item of items) {
    let level = 0;
    for (let index = 0; index < steps.length; index += 1) {
      if (item.x >= (steps[index] ?? 0) - 4) level = index;
    }
    // Markdown cannot skip a level: an item is at most one deeper than the last.
    const depth = Math.min(level, previous + 1, 3);
    depths.push(depth);
    previous = depth;
  }
  return depths;
}

/**
 * The document as headings, paragraphs and list items, page by page. Lines
 * are rebuilt from positions and grouped into paragraphs; with `headings` on,
 * short blocks set clearly larger than the body text become headings, with
 * levels that agree across the whole document; with `lists` on, lines that
 * start with a bullet or a number become items, nested by indentation.
 */
export function documentSections(
  pages: readonly PdfTextPage[],
  options: Pick<Options, 'headings' | 'lists'>,
): Section[][] {
  const perPage: TextBlock[][] = pages.map((page) => groupBlocks(layoutLines(page.runs)));
  const all = perPage.flat();
  const levels = options.headings ? headingLevels(all) : all.map(() => 0);
  let index = 0;
  return perPage.map((blocks) => {
    const sections: Section[] = [];
    let run: { section: Extract<Section, { kind: 'item' }>; x: number }[] = [];
    const closeRun = () => {
      const depths = assignDepths(run);
      run.forEach((entry, position) => {
        entry.section.depth = depths[position] ?? 0;
      });
      run = [];
    };
    for (const block of blocks) {
      const level = levels[index] ?? 0;
      index += 1;
      if (level > 0) {
        closeRun();
        const text = clean(block.text);
        if (text !== '') sections.push({ kind: 'heading', level, text });
        continue;
      }
      const drafts: Draft[] = options.lists
        ? splitBlock(block)
        : [{ kind: 'paragraph', lines: block.lines }];
      for (const draft of drafts) {
        const text = clean(joinedText(draft.lines));
        if (draft.kind === 'paragraph') {
          closeRun();
          if (text !== '') sections.push({ kind: 'paragraph', text });
          continue;
        }
        const section: Extract<Section, { kind: 'item' }> = {
          kind: 'item',
          ordered: draft.marker.ordered,
          number: draft.marker.number,
          depth: 0,
          text,
        };
        sections.push(section);
        run.push({ section, x: draft.x });
      }
    }
    closeRun();
    return sections;
  });
}

const ENTITY = /&(?=#?[a-z0-9]+;)/gi;

/** Escapes what Markdown would read as formatting anywhere in a line. */
export function escapeInline(text: string): string {
  return text.replace(/[\\`*_[\]<~]/g, '\\$&').replace(ENTITY, '\\&');
}

/**
 * Escapes a paragraph or item so it reads as text: inline formatting, and the
 * line starts that would make a heading, a quote, a list, a rule or a table
 * underline.
 */
export function escapeBlock(text: string): string {
  return escapeInline(text)
    .replace(/^(#{1,6})(?=\s|$)/, '\\$1')
    .replace(/^[>+=-]/, '\\$&')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');
}

function escapeHeading(text: string): string {
  // A run of # at the end of a heading line is read as its closing sequence.
  return escapeInline(text).replace(/(#+)$/, '\\$1');
}

function render(section: Section): string {
  switch (section.kind) {
    case 'heading':
      return code`${'#'.repeat(section.level)} ${escapeHeading(section.text)}`;
    case 'paragraph':
      return escapeBlock(section.text);
    case 'item': {
      const marker = section.ordered ? code`${section.number}.` : '-';
      return code`${'    '.repeat(section.depth)}${marker} ${escapeBlock(section.text)}`;
    }
  }
}

function renderPage(sections: readonly Section[]): string {
  let text = '';
  sections.forEach((section, position) => {
    if (position > 0) {
      const tight = section.kind === 'item' && sections[position - 1]?.kind === 'item';
      text += tight ? '\n' : '\n\n';
    }
    text += render(section);
  });
  return text;
}

/**
 * The whole document as Markdown. A document with no text on any page is
 * refused: it is almost always a scan.
 */
export function documentMarkdown(pages: readonly PdfTextPage[], options: Options): string {
  const sections = documentSections(pages, options);
  if (sections.every((page) => page.length === 0)) {
    throw new ToolError(s.noText, { detail: s.noTextHelp });
  }
  const rendered = sections.map(renderPage).filter((page) => page !== '' || options.pageBreaks);
  const joined = rendered.join(options.pageBreaks ? '\n\n---\n\n' : '\n\n');
  return `${joined.replace(/\n{3,}/g, '\n\n')}\n`;
}

/** "Report.pdf" -> "Report.md". */
export function markdownFileName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '').trim() || 'document'}.md`;
}
