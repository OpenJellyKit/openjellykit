import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { TemplateId } from './options';
import { s } from './strings';

export const MAX_NOTES = 40;
export const MAX_NOTE_CHARS = 1000;
export const MAX_TITLE_CHARS = 120;

/** Where a section sits on the board's grid; columns and rows count from 0. */
export type Area = { col: number; row: number; colSpan: number; rowSpan: number };

export type SectionDef = {
  key: string;
  heading: string;
  hint: string;
  sample: string;
  area: Area;
};

export type TemplateDef = {
  id: TemplateId;
  name: string;
  /** Equal-width columns. */
  columns: number;
  /** Relative heights of the rows. */
  rows: readonly number[];
  sections: readonly SectionDef[];
  /** Body text size in points for exports, before shrinking to fit. */
  textSize: number;
  headingSize: number;
  fileName: string;
};

const area = (col: number, row: number, colSpan: number, rowSpan: number): Area => ({
  col,
  row,
  colSpan,
  rowSpan,
});

// The business and lean canvases share one shape: five columns over two rows, two halves below.
const NINE = [
  area(0, 0, 2, 2),
  area(2, 0, 2, 1),
  area(2, 1, 2, 1),
  area(4, 0, 2, 2),
  area(6, 0, 2, 1),
  area(6, 1, 2, 1),
  area(8, 0, 2, 2),
  area(0, 2, 5, 1),
  area(5, 2, 5, 1),
] as const;

function nine(
  sections: readonly (readonly [string, string, string, string])[],
): readonly SectionDef[] {
  return sections.map(([key, heading, hint, sample], index) => ({
    key,
    heading,
    hint,
    sample,
    area: NINE[index] ?? area(0, 0, 1, 1),
  }));
}

export const TEMPLATES: Readonly<Record<TemplateId, TemplateDef>> = {
  business: {
    id: 'business',
    name: s.business,
    columns: 10,
    rows: [1, 1, 0.75],
    textSize: 8.5,
    headingSize: 9,
    fileName: code`business-model-canvas`,
    sections: nine([
      ['partners', s.partners, s.partnersHint, s.samplePartners],
      ['activities', s.activities, s.activitiesHint, s.sampleActivities],
      ['resources', s.resources, s.resourcesHint, s.sampleResources],
      ['value', s.value, s.valueHint, s.sampleValue],
      ['relationships', s.relationships, s.relationshipsHint, s.sampleRelationships],
      ['channels', s.channels, s.channelsHint, s.sampleChannels],
      ['segments', s.segments, s.segmentsHint, s.sampleSegments],
      ['costs', s.costs, s.costsHint, s.sampleCosts],
      ['revenue', s.revenue, s.revenueHint, s.sampleRevenue],
    ]),
  },
  lean: {
    id: 'lean',
    name: s.lean,
    columns: 10,
    rows: [1, 1, 0.75],
    textSize: 8.5,
    headingSize: 9,
    fileName: code`lean-canvas`,
    sections: nine([
      ['problem', s.problem, s.problemHint, s.sampleProblem],
      ['solution', s.solution, s.solutionHint, s.sampleSolution],
      ['metrics', s.metrics, s.metricsHint, s.sampleMetrics],
      ['proposition', s.proposition, s.propositionHint, s.sampleProposition],
      ['advantage', s.advantage, s.advantageHint, s.sampleAdvantage],
      ['channels', s.channels, s.channelsHint, s.sampleChannels],
      ['segments', s.segments, s.segmentsHint, s.sampleSegments],
      ['costs', s.costs, s.costsHint, s.sampleCosts],
      ['revenue', s.revenue, s.revenueHint, s.sampleRevenue],
    ]),
  },
  swot: {
    id: 'swot',
    name: s.swot,
    columns: 2,
    rows: [1, 1],
    textSize: 11,
    headingSize: 13,
    fileName: code`swot-analysis`,
    sections: [
      {
        key: 'strengths',
        heading: s.strengths,
        hint: s.strengthsHint,
        sample: s.sampleStrengths,
        area: area(0, 0, 1, 1),
      },
      {
        key: 'weaknesses',
        heading: s.weaknesses,
        hint: s.weaknessesHint,
        sample: s.sampleWeaknesses,
        area: area(1, 0, 1, 1),
      },
      {
        key: 'opportunities',
        heading: s.opportunities,
        hint: s.opportunitiesHint,
        sample: s.sampleOpportunities,
        area: area(0, 1, 1, 1),
      },
      {
        key: 'threats',
        heading: s.threats,
        hint: s.threatsHint,
        sample: s.sampleThreats,
        area: area(1, 1, 1, 1),
      },
    ],
  },
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];

/** A board's content: a title and, per section key, its notes in order. */
export type Board = { title: string; notes: Readonly<Record<string, readonly string[]>> };

export function emptyBoard(template: TemplateId): Board {
  const notes: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const section of TEMPLATES[template].sections) notes[section.key] = [];
  return { title: '', notes };
}

export function sampleBoard(template: TemplateId): Board {
  const notes: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const section of TEMPLATES[template].sections)
    notes[section.key] = section.sample.split('\n');
  return { title: s.sampleTitle, notes };
}

export function notesOf(board: Board, key: string): readonly string[] {
  return Object.hasOwn(board.notes, key) ? (board.notes[key] ?? []) : [];
}

/** Notes with any text in them, across the template's sections. */
export function countNotes(template: TemplateId, board: Board): number {
  let count = 0;
  for (const section of TEMPLATES[template].sections) {
    count += notesOf(board, section.key).filter((note) => note.trim() !== '').length;
  }
  return count;
}

// ---------------------------------------------------------------------------
// Markdown

const singleLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function toMarkdown(template: TemplateId, board: Board): string {
  const def = TEMPLATES[template];
  const title = singleLine(board.title) || def.name;
  const parts = [`# ${title}`];
  for (const section of def.sections) {
    parts.push(`## ${section.heading}`);
    const items = notesOf(board, section.key)
      .map((note) => note.trim())
      .filter((note) => note !== '')
      .map((note) =>
        note
          .split(/\r\n|\r|\n/)
          .map((line) => line.trim())
          // A blank line would end the list item, so the note would come back as two.
          .filter((line) => line !== '')
          .map((line, index) => (index === 0 ? `- ${line}` : `  ${line}`))
          .join('\n'),
      );
    if (items.length > 0) parts.push(items.join('\n'));
  }
  return `${parts.join('\n\n')}\n`;
}

const normalHeading = (text: string) => singleLine(text).toLowerCase();

const HEADING = /^##\s+(.+?)\s*#*\s*$/;
const TITLE = /^#\s+(.+?)\s*#*\s*$/;
const ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK = /^\[[ xX]\]\s+/;

/**
 * Reads a board back from Markdown: the first `#` heading is the title, each `##` heading a
 * section, and each list item (or paragraph) under it a note. The template is the one whose
 * headings match best.
 */
export function parseBoardMarkdown(text: string): { template: TemplateId; board: Board } {
  const found: { heading: string; notes: string[] }[] = [];
  let title = '';
  let current: { heading: string; notes: string[] } | null = null;
  // Whether the line before belongs to a note that a following indented line continues.
  let open = false;
  let paragraph = false;
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/\s+$/, '');
    const heading = HEADING.exec(line);
    if (heading) {
      current = { heading: normalHeading(heading[1] ?? ''), notes: [] };
      found.push(current);
      open = paragraph = false;
      continue;
    }
    const top = TITLE.exec(line);
    if (top && !current && title === '') {
      title = singleLine(top[1] ?? '').slice(0, MAX_TITLE_CHARS);
      continue;
    }
    if (!current) continue;
    if (line.trim() === '') {
      open = paragraph = false;
      continue;
    }
    // An indented line under an item continues it, even when it looks like a list item itself.
    const item = open && /^\s/.test(line) ? null : ITEM.exec(line);
    if (item) {
      current.notes.push((item[1] ?? '').replace(TASK, '').trim());
      open = true;
      paragraph = false;
    } else if ((open && /^\s/.test(line)) || paragraph) {
      const last = current.notes.length - 1;
      current.notes[last] = `${current.notes[last] ?? ''}\n${line.trim()}`;
    } else {
      current.notes.push(line.trim());
      paragraph = true;
      open = false;
    }
  }

  let best: TemplateId | null = null;
  let bestScore = 0;
  for (const id of TEMPLATE_IDS) {
    const headings = new Set(
      TEMPLATES[id].sections.map((section) => normalHeading(section.heading)),
    );
    const score = found.filter((section) => headings.has(section.heading)).length;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  if (best === null) throw new ToolError(s.notMarkdown);

  const board = emptyBoard(best);
  const notes = board.notes as Record<string, string[]>;
  for (const section of TEMPLATES[best].sections) {
    const heading = normalHeading(section.heading);
    const taken = found
      .filter((entry) => entry.heading === heading)
      .flatMap((entry) => entry.notes)
      .filter((note) => note !== '');
    if (taken.length > MAX_NOTES) throw new ToolError(s.tooManyNotes(MAX_NOTES));
    if (taken.some((note) => [...note].length > MAX_NOTE_CHARS)) {
      throw new ToolError(s.noteTooLong(MAX_NOTE_CHARS));
    }
    notes[section.key] = taken;
  }
  return { template: best, board: { title, notes } };
}

/** A file name for the board's exports, from its title where that gives one. */
export function exportName(template: TemplateId, board: Board): string {
  const slug = board.title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug || TEMPLATES[template].fileName;
}

// ---------------------------------------------------------------------------
// Layout for the image and PDF exports

/** Width of `text` at `size` points (or pixels) in the regular or bold face. */
export type Measure = (text: string, size: number, bold: boolean) => number;

export type Placed =
  | { kind: 'text'; text: string; x: number; y: number; size: number; bold: boolean }
  | { kind: 'rect'; x: number; y: number; width: number; height: number }
  | { kind: 'dot'; x: number; y: number; r: number };

export type BoardLayout = {
  width: number;
  height: number;
  /** Everything to draw; y grows downwards and text y is its baseline. */
  items: Placed[];
  /** Sections whose notes did not all fit, even at the smallest size. */
  overflowed: number;
};

export const PAGE = { width: 841.89, height: 595.28 }; // A4 landscape, in points
const MARGIN = 28;
const TITLE_SIZE = 16;
const PADDING = 8;
const MIN_TEXT = 5.5;
const LINE = 1.28;
const ELLIPSIS = '…';

/** Splits a long word between characters so each piece fits `width`. */
function splitWord(word: string, fits: (text: string) => boolean): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const character of word) {
    if (piece !== '' && !fits(piece + character)) {
      pieces.push(piece);
      piece = character;
    } else piece += character;
  }
  if (piece !== '' || pieces.length === 0) pieces.push(piece);
  return pieces;
}

/** Greedy line breaking at spaces; explicit line breaks are kept. */
export function wrapText(
  text: string,
  width: number,
  size: number,
  bold: boolean,
  measure: Measure,
): string[] {
  const fits = (candidate: string) => measure(candidate, size, bold) <= width;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line !== '') lines.push(line);
      if (fits(word)) line = word;
      else {
        const pieces = splitWord(word, fits);
        lines.push(...pieces.slice(0, -1));
        line = pieces[pieces.length - 1] ?? '';
      }
    }
    lines.push(line);
  }
  return lines;
}

function withEllipsis(line: string, width: number, size: number, measure: Measure): string {
  let characters = [...line];
  while (characters.length > 0 && measure(characters.join('') + ELLIPSIS, size, false) > width) {
    characters = characters.slice(0, -1);
  }
  return characters.join('').trimEnd() + ELLIPSIS;
}

type Box = { x: number; y: number; width: number; height: number };

function layoutCell(
  box: Box,
  section: SectionDef,
  notes: readonly string[],
  def: TemplateDef,
  measure: Measure,
  items: Placed[],
): boolean {
  items.push({ kind: 'rect', ...box });
  const inner = box.width - 2 * PADDING;
  let y = box.y + PADDING;
  const headingLines = wrapText(section.heading, inner, def.headingSize, true, measure);
  for (const line of headingLines) {
    y += def.headingSize;
    items.push({
      kind: 'text',
      text: line,
      x: box.x + PADDING,
      y,
      size: def.headingSize,
      bold: true,
    });
    y += def.headingSize * (LINE - 1);
  }
  y += def.headingSize * 0.5;
  const bottom = box.y + box.height - PADDING;
  const filled = notes.map((note) => note.trim()).filter((note) => note !== '');
  if (filled.length === 0) return true;

  for (let size = def.textSize; ; size = Math.max(MIN_TEXT, size - 0.5)) {
    const indent = size * 1.1;
    const width = inner - indent;
    const wrapped = filled.map((note) => wrapText(note, width, size, false, measure));
    const step = size * LINE;
    const gap = size * 0.45;
    const needed =
      wrapped.reduce((sum, lines) => sum + lines.length * step, 0) + gap * (wrapped.length - 1);
    const fits = y + needed <= bottom + 0.01;
    if (!fits && size > MIN_TEXT) continue;

    let cursor = y;
    let cut = false;
    for (const lines of wrapped) {
      for (const [index, line] of lines.entries()) {
        if (cursor + step > bottom + 0.01) {
          cut = true;
          break;
        }
        const baseline = cursor + size;
        const last = cursor + 2 * step > bottom + 0.01;
        const more = index < lines.length - 1 || lines !== wrapped[wrapped.length - 1];
        const text = !fits && last && more ? withEllipsis(line, width, size, measure) : line;
        if (index === 0) {
          items.push({
            kind: 'dot',
            x: box.x + PADDING + size * 0.35,
            y: baseline - size * 0.33,
            r: size * 0.16,
          });
        }
        items.push({
          kind: 'text',
          text,
          x: box.x + PADDING + indent,
          y: baseline,
          size,
          bold: false,
        });
        cursor += step;
      }
      if (cut) break;
      cursor += gap;
    }
    return fits;
  }
}

/** Places the board on one page: a title, then each section as a box of bulleted notes. */
export function layoutBoard(
  template: TemplateId,
  board: Board,
  measure: Measure,
  page: { width: number; height: number } = PAGE,
): BoardLayout {
  const def = TEMPLATES[template];
  const items: Placed[] = [];
  const title = singleLine(board.title) || def.name;
  const titleWidth = page.width - 2 * MARGIN;
  const titleLine = wrapText(title, titleWidth, TITLE_SIZE, true, measure)[0] ?? '';
  items.push({
    kind: 'text',
    text:
      measure(title, TITLE_SIZE, true) > titleWidth
        ? withEllipsis(titleLine, titleWidth, TITLE_SIZE, measure)
        : title,
    x: MARGIN,
    y: MARGIN + TITLE_SIZE,
    size: TITLE_SIZE,
    bold: true,
  });

  const top = MARGIN + TITLE_SIZE * 2;
  const gridWidth = page.width - 2 * MARGIN;
  const gridHeight = page.height - MARGIN - top;
  const column = gridWidth / def.columns;
  const totalWeight = def.rows.reduce((sum, weight) => sum + weight, 0);
  const rowTops: number[] = [top];
  for (const weight of def.rows) {
    rowTops.push((rowTops[rowTops.length - 1] ?? top) + (gridHeight * weight) / totalWeight);
  }

  let overflowed = 0;
  for (const section of def.sections) {
    const { col, row, colSpan, rowSpan } = section.area;
    const y = rowTops[row] ?? top;
    const box = {
      x: MARGIN + col * column,
      y,
      width: colSpan * column,
      height: (rowTops[row + rowSpan] ?? top + gridHeight) - y,
    };
    if (!layoutCell(box, section, notesOf(board, section.key), def, measure, items))
      overflowed += 1;
  }
  return { width: page.width, height: page.height, items, overflowed };
}

/** Every character the exports would draw, for checking a font covers them. */
export function boardText(template: TemplateId, board: Board): string {
  const def = TEMPLATES[template];
  return [
    singleLine(board.title) || def.name,
    ...def.sections.flatMap((section) => [section.heading, ...notesOf(board, section.key)]),
  ].join('\n');
}
