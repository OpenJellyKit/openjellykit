import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  boardText,
  countNotes,
  emptyBoard,
  exportName,
  layoutBoard,
  MAX_NOTES,
  parseBoardMarkdown,
  sampleBoard,
  TEMPLATE_IDS,
  TEMPLATES,
  toMarkdown,
  wrapText,
  type Board,
  type Measure,
} from './logic';
import { boardPdf } from './pdf';

// Every character half the text size wide: simple to reason about.
const fixed: Measure = (text, size) => [...text].length * size * 0.5;
const loadFont = async (file: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${file}`));

function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

const board = (title: string, notes: Record<string, string[]>): Board => ({ title, notes });

describe('templates', () => {
  it('tile every grid cell exactly once', () => {
    for (const id of TEMPLATE_IDS) {
      const def = TEMPLATES[id];
      const cells = new Map<string, string>();
      for (const section of def.sections) {
        const { col, row, colSpan, rowSpan } = section.area;
        for (let c = col; c < col + colSpan; c += 1) {
          for (let r = row; r < row + rowSpan; r += 1) {
            expect(cells.has(`${c},${r}`)).toBe(false);
            cells.set(`${c},${r}`, section.key);
          }
        }
      }
      expect(cells.size).toBe(def.columns * def.rows.length);
    }
  });

  it('have samples for every section and unique keys', () => {
    for (const id of TEMPLATE_IDS) {
      const keys = TEMPLATES[id].sections.map((section) => section.key);
      expect(new Set(keys).size).toBe(keys.length);
      const sample = sampleBoard(id);
      expect(countNotes(id, sample)).toBeGreaterThanOrEqual(keys.length);
    }
  });
});

describe('Markdown', () => {
  it('writes a title, a heading per section and a list of notes', () => {
    const md = toMarkdown(
      'swot',
      board('  Café   plan ', {
        strengths: ['Good coffee', '  ', 'Two lines\nof text'],
        weaknesses: [],
        opportunities: ['🚀 Growth'],
        threats: [],
      }),
    );
    expect(md).toBe(
      '# Café plan\n\n## Strengths\n\n- Good coffee\n- Two lines\n  of text\n\n## Weaknesses\n\n## Opportunities\n\n- 🚀 Growth\n\n## Threats\n',
    );
  });

  it('round-trips every template and its sample', () => {
    for (const id of TEMPLATE_IDS) {
      const original = sampleBoard(id);
      const back = parseBoardMarkdown(toMarkdown(id, original));
      expect(back.template).toBe(id);
      expect(back.board.title).toBe(original.title);
      for (const section of TEMPLATES[id].sections) {
        expect(back.board.notes[section.key]).toEqual(original.notes[section.key]);
      }
    }
  });

  it('keeps a note in one piece through a round trip when it has blank or list-like lines', () => {
    const original = board('Plan', {
      strengths: ['Line one\n\nLine two', 'Steps:\n- first\n2. second', 'Last'],
      weaknesses: [],
      opportunities: [],
      threats: [],
    });
    const back = parseBoardMarkdown(toMarkdown('swot', original));
    expect(back.board.notes.strengths).toEqual([
      'Line one\nLine two',
      'Steps:\n- first\n2. second',
      'Last',
    ]);
  });

  it('uses the template name when the title is empty, and reads it back as empty-titled content', () => {
    const md = toMarkdown('lean', emptyBoard('lean'));
    expect(md.startsWith('# Lean canvas\n\n## Problem\n\n## Solution')).toBe(true);
    expect(parseBoardMarkdown(md).template).toBe('lean');
  });

  it('reads Markdown written by hand: other bullets, numbers, tasks, paragraphs, CRLF and a BOM', () => {
    const md =
      '﻿# Plan\r\n\r\nIntro text before any section.\r\n\r\n## strengths ##\r\n* one\r\n+ two\r\n  continued\r\n1. three\r\n- [x] done\r\n\r\nA paragraph\r\nover two lines\r\n\r\n## Threats\r\n- risk\r\n## Something else\r\n- ignored\r\n';
    const { template, board: read } = parseBoardMarkdown(md);
    expect(template).toBe('swot');
    expect(read.title).toBe('Plan');
    expect(read.notes.strengths).toEqual([
      'one',
      'two\ncontinued',
      'three',
      'done',
      'A paragraph\nover two lines',
    ]);
    expect(read.notes.threats).toEqual(['risk']);
    expect(read.notes.weaknesses).toEqual([]);
  });

  it('tells the business canvas from the lean one by its headings', () => {
    expect(parseBoardMarkdown('## Channels\n## Key partners\n').template).toBe('business');
    expect(parseBoardMarkdown('## Channels\n## Problem\n- x\n').template).toBe('lean');
  });

  it('refuses files with no known sections, too many notes or very long notes', () => {
    const notMine =
      'That file has no sections this tool recognises. Open a board exported as Markdown from this tool.';
    expect(errorOf(() => parseBoardMarkdown(''))).toBe(notMine);
    expect(errorOf(() => parseBoardMarkdown('# Title\n## __proto__\n- x\n'))).toBe(notMine);
    const many = `## Strengths\n${'- x\n'.repeat(MAX_NOTES + 1)}`;
    expect(errorOf(() => parseBoardMarkdown(many))).toBe('A section can hold at most 40 notes.');
    expect(errorOf(() => parseBoardMarkdown(`## Threats\n- ${'é'.repeat(1001)}\n`))).toBe(
      'A note can be at most 1000 characters long.',
    );
  });

  it('keeps a section named like an object property out of the prototype', () => {
    const { board: read } = parseBoardMarkdown('## Threats\n- a\n## constructor\n- b\n');
    expect(Object.getPrototypeOf(read.notes)).toBeNull();
    expect(Object.keys(read.notes)).toEqual([
      'strengths',
      'weaknesses',
      'opportunities',
      'threats',
    ]);
  });

  it('parses a large file quickly', () => {
    const section = (name: string) => `## ${name}\n${`- ${'word '.repeat(150)}\n`.repeat(40)}`;
    const md = ['Strengths', 'Weaknesses', 'Opportunities', 'Threats'].map(section).join('\n');
    const started = performance.now();
    expect(countNotes('swot', parseBoardMarkdown(md).board)).toBe(160);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('exportName', () => {
  it('makes a file name from the title, or the template', () => {
    expect(exportName('swot', board('Café Crème: 2027 plan!', {}))).toBe('cafe-creme-2027-plan');
    expect(exportName('swot', board('日本語', {}))).toBe('swot-analysis');
    expect(exportName('business', board('', {}))).toBe('business-model-canvas');
    expect(exportName('lean', board('x'.repeat(200), {}))).toHaveLength(60);
  });
});

describe('wrapText', () => {
  it('breaks at spaces, keeps line breaks and splits words too long for a line', () => {
    // 10 points wide at size 4: five characters per line.
    expect(wrapText('ab cd ef', 10, 4, false, fixed)).toEqual(['ab cd', 'ef']);
    expect(wrapText('one\ntwo', 10, 4, false, fixed)).toEqual(['one', 'two']);
    expect(wrapText('abcdefghijkl', 10, 4, false, fixed)).toEqual(['abcde', 'fghij', 'kl']);
    expect(wrapText('', 10, 4, false, fixed)).toEqual(['']);
    expect(wrapText('👍🏽👍🏽👍🏽', 4, 4, false, fixed)).toEqual(['👍🏽', '👍🏽', '👍🏽']);
  });
});

describe('layoutBoard', () => {
  it('places a title, one box per section and every note', () => {
    const layout = layoutBoard('swot', sampleBoard('swot'), fixed);
    expect(layout.items.filter((item) => item.kind === 'rect')).toHaveLength(4);
    expect(layout.items[0]).toMatchObject({
      kind: 'text',
      text: sampleBoard('swot').title,
      bold: true,
    });
    expect(layout.items.filter((item) => item.kind === 'dot')).toHaveLength(
      countNotes('swot', sampleBoard('swot')),
    );
    expect(layout.overflowed).toBe(0);
    for (const item of layout.items) {
      if (item.kind === 'rect') {
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x + item.width).toBeLessThanOrEqual(layout.width + 0.01);
        expect(item.y + item.height).toBeLessThanOrEqual(layout.height + 0.01);
      }
    }
  });

  it('keeps every line inside its box, shrinking and then cutting off text that does not fit', () => {
    const long = Array.from({ length: 40 }, () => 'a fairly long note with several words in it');
    const layout = layoutBoard('business', { title: '', notes: { partners: long } }, fixed);
    expect(layout.overflowed).toBe(1);
    const start = layout.items.findIndex((item) => item.kind === 'rect');
    const box = layout.items[start];
    if (box?.kind !== 'rect') throw new Error('no box');
    // A box's text follows it, up to the next box.
    const end = layout.items.findIndex((item, index) => index > start && item.kind === 'rect');
    const inside = layout.items.slice(start + 1, end);
    for (const item of inside) {
      if (item.kind !== 'text') continue;
      expect(item.y).toBeLessThanOrEqual(box.y + box.height);
      expect(item.x + fixed(item.text, item.size, item.bold)).toBeLessThanOrEqual(
        box.x + box.width,
      );
    }
    const sizes = inside
      .filter((item) => item.kind === 'text' && !item.bold)
      .map((item) => (item.kind === 'text' ? item.size : 0));
    expect(Math.min(...sizes)).toBe(5.5);
    const last = inside[inside.length - 1];
    expect(last?.kind === 'text' && last.text.endsWith('…')).toBe(true);
  });

  it('shows the template name when the title is blank', () => {
    const layout = layoutBoard('lean', emptyBoard('lean'), fixed);
    expect(layout.items[0]).toMatchObject({ text: 'Lean canvas' });
  });
});

describe('boardPdf', () => {
  it('writes a one-page A4 landscape PDF with selectable text in several scripts', async () => {
    const sample = sampleBoard('business');
    const notes = { ...sample.notes, value: ['Ελληνικά, кириллица, Zażółć gęślą jaźń'] };
    const { bytes, overflowed } = await boardPdf('business', { title: 'Plan', notes }, loadFont);
    expect(overflowed).toBe(0);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    const { width, height } = pdf.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([842, 595]);
    expect(pdf.getTitle()).toBe('Plan');
  });

  it('names characters the font cannot write, and scripts it cannot lay out', async () => {
    await expect(
      boardPdf('swot', { title: '', notes: { strengths: ['Coffee ☕ 你好'] } }, loadFont),
    ).rejects.toThrow(
      'The PDF cannot contain these characters: ☕ 你 好. Export a PNG image instead, which can.',
    );
    await expect(boardPdf('swot', { title: 'مرحبا', notes: {} }, loadFont)).rejects.toThrow(
      'The PDF cannot lay out Arabic text. Export a PNG image instead, which can.',
    );
  });

  it('drops invisible characters instead of refusing them', async () => {
    const { bytes } = await boardPdf(
      'swot',
      { title: 'A​B', notes: { threats: ['x‎'] } },
      loadFont,
    );
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });
});

describe('boardText', () => {
  it('includes the headings, title and notes', () => {
    const text = boardText('swot', board('T', { threats: ['risk'] }));
    expect(text).toContain('Threats');
    expect(text).toContain('risk');
    expect(text.startsWith('T\n')).toBe(true);
  });
});
