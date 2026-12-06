import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  breakLines,
  columnWidths,
  complexScripts,
  imageSize,
  layoutDocument,
  pageText,
  pickFace,
  plainTextToBlocks,
  prepareInlines,
  safeLink,
  type Block,
  type Face,
  type FontMetrics,
  type Layout,
  type PageSetup,
  type PlacedItem,
} from './index';

/**
 * A fixed-width fake: every character is half the font size wide, the
 * built-in faces cover everything below U+3000 except a few test characters,
 * and the "custom" face covers CJK when `custom` is set.
 */
function fakeMetrics(options: { custom?: boolean } = {}): FontMetrics {
  const covers = (face: Face, character: string) => {
    const point = character.codePointAt(0) ?? 0;
    if (face === 'custom') return Boolean(options.custom) && point >= 0x3000 && point < 0xa000;
    return point < 0x3000 && character !== '☃';
  };
  return {
    faceFor: (character, style) => pickFace(character, style, covers),
    widthOf: (text, _face, size) => [...text].length * size * 0.5,
  };
}

const metrics = fakeMetrics();
const style = { size: 10, lineHeight: 1.5, color: 'ink' as const };

function lines(text: string, width: number, extra: { preserveSpaces?: boolean } = {}) {
  const prepared = prepareInlines([{ text }], style, metrics);
  return breakLines(prepared, width, metrics, extra).map((line) =>
    line.pieces.map((piece) => piece.text).join(''),
  );
}

function setup(overrides: Partial<PageSetup> = {}): PageSetup {
  return {
    width: 200,
    height: 200,
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    fontSize: 10,
    lineHeight: 1.5,
    ...overrides,
  };
}

const paragraph = (text: string): Block => ({ type: 'paragraph', inlines: [{ text }] });

function texts(layout: Layout, page = 0): string[] {
  return (layout.pages[page]?.items ?? [])
    .filter((item): item is Extract<PlacedItem, { kind: 'text' }> => item.kind === 'text')
    .map((item) => item.text);
}

function allItems(layout: Layout): PlacedItem[] {
  return layout.pages.flatMap((page) => [...page.back, ...page.items]);
}

describe('breakLines', () => {
  it('fills lines greedily at spaces', () => {
    // 5 points a character: "aaa bbb" is 35 wide, adding " ccc" would make 55.
    expect(lines('aaa bbb ccc', 40)).toEqual(['aaa bbb', 'ccc']);
    expect(lines('aaa bbb ccc', 55)).toEqual(['aaa bbb ccc']);
  });

  it('breaks after a hyphen but not after a lone dash', () => {
    expect(lines('a well-known fact', 40)).toEqual(['a well-', 'known', 'fact']);
    expect(lines('x -5 y', 15)).toEqual(['x', '-5', 'y']);
  });

  it('splits a word wider than the line, keeping accents with their letters', () => {
    expect(lines('abcdefghij', 20)).toEqual(['abcd', 'efgh', 'ij']);
    // e + combining acute is one cluster: never split from its letter.
    const decomposed = 'ééé';
    const out = lines(`${decomposed}xyz`, 10);
    // NFC composes é, so each line holds two characters.
    expect(out).toEqual(['éé', 'éx', 'yz']);
  });

  it('keeps line breaks the source asked for, including blank lines', () => {
    expect(lines('one\n\ntwo', 100)).toEqual(['one', '', 'two']);
  });

  it('keeps indentation only where asked (code)', () => {
    expect(lines('a\n    b', 100, { preserveSpaces: true })).toEqual(['a', '    b']);
    expect(lines('a\n    b', 100)).toEqual(['a', 'b']);
  });

  it('does not count or draw spaces at the end of a line', () => {
    const prepared = prepareInlines([{ text: 'aa bb' }], style, metrics);
    const [first] = breakLines(prepared, 12, metrics);
    expect(first?.width).toBe(10);
    expect(first?.pieces.map((piece) => piece.text).join('')).toBe('aa');
  });

  it('measures every word of very long text in linear time', () => {
    const text = 'word '.repeat(200_000);
    const started = Date.now();
    const out = lines(text, 400);
    expect(out.length).toBeGreaterThan(10_000);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('gives empty text no lines of content but one empty line', () => {
    expect(lines('', 100)).toEqual(['']);
  });
});

describe('fonts and characters', () => {
  it('falls back from a style to regular to the supplied font', () => {
    const covers = (face: Face, character: string) =>
      face === 'sans' ? character === 'a' : face === 'custom' ? character === '字' : false;
    expect(pickFace('a', { bold: true }, covers)).toBe('sans');
    expect(pickFace('字', {}, covers)).toBe('custom');
    expect(pickFace('☃', {}, covers)).toBeNull();
    expect(pickFace('a', { mono: true }, covers)).toBe('mono');
    expect(pickFace('ж', { mono: true }, () => true)).toBe('sans');
  });

  it('collects characters no font has, once each, and refuses nothing else', () => {
    const layout = layoutDocument([paragraph('snow ☃ and ☃ 字')], setup(), metrics);
    expect(layout.missing).toEqual(['☃', '字']);
    const withFont = layoutDocument([paragraph('字')], setup(), fakeMetrics({ custom: true }));
    expect(withFont.missing).toEqual([]);
    expect(texts(withFont)).toEqual(['字']);
  });

  it('names complex scripts', () => {
    expect(complexScripts('Hello مرحبا שלום')).toEqual(['Hebrew', 'Arabic']);
    expect(complexScripts('नमस्ते')).toEqual(['Devanagari']);
    expect(complexScripts('Привет, Γειά, 你好')).toEqual([]);
  });

  it('does not mistake a byte order mark for Arabic', () => {
    expect(complexScripts('﻿Plain text pasted with a byte order mark')).toEqual([]);
    expect(complexScripts('ﻼمرحبا')).toEqual(['Arabic']);
  });

  it('lets only http, https and mailto links through', () => {
    expect(safeLink(' https://example.com/a ')).toBe('https://example.com/a');
    expect(safeLink('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(safeLink('javascript:alert(1)')).toBeUndefined();
    expect(safeLink('file:///etc/passwd')).toBeUndefined();
    const layout = layoutDocument(
      [
        {
          type: 'paragraph',
          inlines: [
            { text: 'safe', link: 'https://example.com' },
            { text: ' bad', link: 'javascript:alert(1)' },
          ],
        },
      ],
      setup(),
      metrics,
    );
    const links = allItems(layout).filter((item) => item.kind === 'link');
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ url: 'https://example.com', width: 20 });
  });
});

describe('layoutDocument', () => {
  it('fills pages and never draws past the bottom margin', () => {
    // 160 points of column holds 32 characters; 140 points of height holds 9 lines of 15.
    const blocks = Array.from({ length: 30 }, (_, index) => paragraph(`Paragraph ${index} text`));
    const layout = layoutDocument(blocks, setup(), metrics);
    expect(layout.pages.length).toBeGreaterThan(3);
    for (const item of allItems(layout)) {
      if (item.kind === 'text') expect(item.y).toBeLessThanOrEqual(180);
    }
    const all = layout.pages.flatMap((_, page) => texts(layout, page));
    expect(all).toEqual(blocks.map((_, index) => `Paragraph ${index} text`));
  });

  it('moves a heading to the next page rather than leave it alone at the bottom', () => {
    const filler = Array.from({ length: 6 }, () => paragraph('line'));
    const layout = layoutDocument(
      [...filler, { type: 'heading', level: 2, inlines: [{ text: 'Late' }] }, paragraph('after')],
      setup(),
      metrics,
    );
    expect(texts(layout, 0)).not.toContain('Late');
    expect(texts(layout, 1).slice(0, 2)).toEqual(['Late', 'after']);
    expect(layout.outline).toEqual([{ title: 'Late', level: 2, page: 1, y: 20 }]);
  });

  it('does not leave the last line of a paragraph alone on a page', () => {
    // Nine lines fit a page. Six one-line paragraphs leave room for 3 of a 4-line paragraph.
    const long = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa '.repeat(4).trim();
    const filler = Array.from({ length: 7 }, () => paragraph('x'));
    const layout = layoutDocument(
      [...filler, paragraph(long)],
      setup({ paragraphSpacing: 0 }),
      metrics,
    );
    // Ten lines fit a page: seven of filler, then two of the paragraph, and two on the next.
    expect(texts(layout, 0)).toHaveLength(9);
    expect(texts(layout, 1)).toHaveLength(2);
  });

  it('repeats a table header after a page break and keeps rows whole', () => {
    const rows = Array.from({ length: 20 }, (_, index) => [
      [{ text: `r${index}` }],
      [{ text: 'v' }],
    ]);
    const layout = layoutDocument(
      [
        {
          type: 'table',
          header: [[{ text: 'Name' }], [{ text: 'Val' }]],
          rows,
          align: ['left', 'right'],
        },
      ],
      setup(),
      metrics,
    );
    expect(layout.pages.length).toBeGreaterThan(1);
    for (let page = 0; page < layout.pages.length; page += 1) {
      expect(texts(layout, page).slice(0, 2)).toEqual(['Name', 'Val']);
    }
    const values = layout.pages
      .flatMap((_, page) => texts(layout, page))
      .filter((t) => /^r\d+$/.test(t));
    expect(values).toEqual(rows.map((_, index) => `r${index}`));
  });

  it('splits a row taller than a page between lines, never through one', () => {
    const tall = Array.from({ length: 30 }, (_, index) => `line${index}`).join('\n');
    const layout = layoutDocument(
      [{ type: 'table', header: [], rows: [[[{ text: tall }]]] }],
      setup(),
      metrics,
    );
    const all = layout.pages.flatMap((_, page) => texts(layout, page));
    expect(all).toEqual(Array.from({ length: 30 }, (_, index) => `line${index}`));
    expect(layout.pages.length).toBeGreaterThan(2);
  });

  it('shares column widths by content', () => {
    expect(
      columnWidths(
        [
          { min: 10, max: 50 },
          { min: 20, max: 30 },
        ],
        100,
      ),
    ).toEqual([50, 30]);
    expect(
      columnWidths(
        [
          { min: 10, max: 50 },
          { min: 20, max: 30 },
        ],
        50,
      ),
    ).toEqual([26, 24]);
    expect(
      columnWidths(
        [
          { min: 30, max: 50 },
          { min: 30, max: 30 },
        ],
        30,
      ),
    ).toEqual([15, 15]);
    expect(columnWidths([], 30)).toEqual([]);
  });

  it('never wraps the longest line of a column that was sized to fit it', () => {
    // 22 characters at 11 pt: a width where adding and taking away the cell padding loses a little.
    for (const text of ['aaaaaaaaaa aaaaaaaaaaa', 'aaaaaaaaaaa aaaaaaaaaa']) {
      const layout = layoutDocument(
        [{ type: 'table', header: [], rows: [[[{ text }]]] }],
        setup({ fontSize: 11 }),
        metrics,
      );
      expect(texts(layout)).toEqual([text]);
    }
  });

  it('scales images to the column and the page, upright', () => {
    const image = { type: 'image' as const, data: new Uint8Array(), format: 'jpeg' as const };
    expect(imageSize({ ...image, pixelWidth: 400, pixelHeight: 200 }, 500, 500)).toEqual({
      width: 300,
      height: 150,
    });
    expect(imageSize({ ...image, pixelWidth: 4000, pixelHeight: 2000 }, 100, 500)).toEqual({
      width: 100,
      height: 50,
    });
    expect(imageSize({ ...image, pixelWidth: 100, pixelHeight: 1000 }, 100, 300)).toEqual({
      width: 30,
      height: 300,
    });
    // Orientation 6 turns the stored 400 × 200 picture on its side.
    expect(
      imageSize({ ...image, pixelWidth: 400, pixelHeight: 200, orientation: 6 }, 500, 500),
    ).toEqual({ width: 150, height: 300 });
    expect(imageSize({ ...image, pixelWidth: 400, pixelHeight: 200, width: 72 }, 500, 500)).toEqual(
      { width: 72, height: 36 },
    );
  });

  it('moves an image that does not fit to the next page', () => {
    const image: Block = {
      type: 'image',
      data: new Uint8Array(),
      format: 'png',
      pixelWidth: 200,
      pixelHeight: 200,
    };
    const layout = layoutDocument([paragraph('top'), image], setup(), metrics);
    expect(layout.pages).toHaveLength(2);
    expect(layout.pages[1]?.items[0]).toMatchObject({
      kind: 'image',
      x: 20,
      y: 20,
      width: 150,
      height: 150,
    });
    expect(layout.images).toHaveLength(1);
  });

  it('numbers ordered lists from their start and draws task boxes', () => {
    const layout = layoutDocument(
      [
        {
          type: 'list',
          ordered: true,
          start: 9,
          items: [{ blocks: [paragraph('nine')] }, { blocks: [paragraph('ten')] }],
        },
        {
          type: 'list',
          ordered: false,
          items: [
            { blocks: [paragraph('done')], checked: true },
            { blocks: [paragraph('open')], checked: false },
          ],
        },
      ],
      setup({ height: 400 }),
      metrics,
    );
    // Each number comes before its item's text, as it is read and copied.
    expect(texts(layout)).toEqual(['9.', 'nine', '10.', 'ten', 'done', 'open']);
    const boxes = layout.pages[0]?.items.filter((item) => item.kind === 'rect' && item.stroke);
    expect(boxes).toHaveLength(2);
    const ticks = layout.pages[0]?.items.filter((item) => item.kind === 'line');
    expect(ticks).toHaveLength(2);
    // The marker sits on the item's first baseline.
    const nine = layout.pages[0]?.items.find(
      (item) => item.kind === 'text' && item.text === 'nine',
    );
    const marker = layout.pages[0]?.items.find(
      (item) => item.kind === 'text' && item.text === '9.',
    );
    expect(marker?.kind === 'text' && nine?.kind === 'text' && marker.y === nine.y).toBe(true);
  });

  it('puts the numbers of nested lists before their text, at every level', () => {
    const inner = (start: number, first: string, second: string): Block => ({
      type: 'list',
      ordered: true,
      start,
      items: [{ blocks: [paragraph(first)] }, { blocks: [paragraph(second)] }],
    });
    const layout = layoutDocument(
      [
        {
          type: 'list',
          ordered: true,
          items: [
            { blocks: [paragraph('one'), inner(1, 'one-a', 'one-b')] },
            { blocks: [inner(5, 'two-e', 'two-f')] },
          ],
        },
      ],
      setup({ height: 400 }),
      metrics,
    );
    expect(texts(layout)).toEqual([
      '1.',
      'one',
      '1.',
      'one-a',
      '2.',
      'one-b',
      '2.',
      '5.',
      'two-e',
      '6.',
      'two-f',
    ]);
  });

  it('draws bullets as shapes, a different one per level', () => {
    const layout = layoutDocument(
      [
        {
          type: 'list',
          ordered: false,
          items: [
            {
              blocks: [
                paragraph('outer'),
                { type: 'list', ordered: false, items: [{ blocks: [paragraph('inner')] }] },
              ],
            },
          ],
        },
      ],
      setup(),
      metrics,
    );
    const circles = layout.pages[0]?.items.filter((item) => item.kind === 'circle') ?? [];
    expect(
      circles.map((item) => (item.kind === 'circle' && item.fill ? 'filled' : 'hollow')),
    ).toEqual(['hollow', 'filled']);
  });

  it('draws a code block background on each page it crosses, in monospace when it can', () => {
    const code = Array.from({ length: 15 }, (_, index) => `  let x${index} = ${index};`).join('\n');
    const layout = layoutDocument([{ type: 'code', text: code }], setup(), metrics);
    expect(layout.pages).toHaveLength(2);
    for (const page of layout.pages) {
      expect(
        page.back.filter((item) => item.kind === 'rect' && item.fill === 'codeBackground'),
      ).toHaveLength(1);
    }
    const faces = new Set(
      allItems(layout).flatMap((item) => (item.kind === 'text' ? [item.face] : [])),
    );
    expect([...faces]).toEqual(['mono']);
    // A character Courier lacks puts the whole block in the Unicode font.
    const cyrillic = layoutDocument([{ type: 'code', text: 'let ж = 1;' }], setup(), metrics);
    expect(
      new Set(allItems(cyrillic).flatMap((item) => (item.kind === 'text' ? [item.face] : []))),
    ).toEqual(new Set(['sans']));
  });

  it('keeps every line of a code block in one font, so its indentation lines up', () => {
    const code = 'def greet():\n    name = "ж"\n    return name';
    for (const monospace of [false, true]) {
      const layout = layoutDocument([{ type: 'code', text: code }], setup({ monospace }), metrics);
      const placed = allItems(layout).flatMap((item) => (item.kind === 'text' ? [item] : []));
      expect(placed.map((item) => item.text.trim()).join(' ')).toBe(
        'def greet(): name = "ж" return name',
      );
      expect(new Set(placed.map((item) => item.face))).toEqual(new Set(['sans']));
    }
  });

  it('writes header and footer with page numbers on every page', () => {
    const blocks = Array.from({ length: 20 }, () => paragraph('text'));
    const layout = layoutDocument(
      blocks,
      setup({ footer: 'Page {page} of {pages}', header: 'Report' }),
      metrics,
    );
    const count = layout.pages.length;
    layout.pages.forEach((_, index) => {
      expect(texts(layout, index)).toContain(`Page ${index + 1} of ${count}`);
      expect(texts(layout, index)).toContain('Report');
    });
    expect(pageText('{page}/{pages} {page}', 3, 9)).toBe('3/9 3');
  });

  it('starts a new page at a page break, but not on an empty page', () => {
    const layout = layoutDocument(
      [
        { type: 'pageBreak' },
        paragraph('a'),
        { type: 'pageBreak' },
        { type: 'pageBreak' },
        paragraph('b'),
      ],
      setup(),
      metrics,
    );
    expect(layout.pages.map((_, page) => texts(layout, page))).toEqual([['a'], ['b']]);
  });

  it('keeps the indentation of plain text whose line breaks are kept, as code typed as text', () => {
    const blocks = plainTextToBlocks('def f():\n    return 1\n\tdone', { keepLineBreaks: true });
    const layout = layoutDocument(blocks, setup({ monospace: true, paragraphSpacing: 0 }), metrics);
    expect(texts(layout)).toEqual(['def f():', '    return 1', '    done']);
    // HTML paragraphs never start a line with a space, so they are unchanged.
    const wrapped = layoutDocument(
      [paragraph('aaa bbb ccc ddd eee fff ggg hhh iii jjj kkk lll mmm')],
      setup(),
      metrics,
    );
    expect(texts(wrapped).every((text) => !text.startsWith(' '))).toBe(true);
  });

  it('sets monospace plain text in Courier line by line, not in blocks of lines', () => {
    const text = Array.from({ length: 300 }, (_, index) =>
      index === 5 ? `ж ${index}` : `line ${index}`,
    ).join('\n');
    const blocks = plainTextToBlocks(text, { keepLineBreaks: true });
    const layout = layoutDocument(blocks, setup({ monospace: true, paragraphSpacing: 0 }), metrics);
    const placed = allItems(layout).flatMap((item) => (item.kind === 'text' ? [item] : []));
    const lines = placed.filter((item) => item.text.startsWith('line'));
    expect(lines).toHaveLength(299);
    expect(lines.every((item) => item.face === 'mono')).toBe(true);
    expect(placed.find((item) => item.text.startsWith('ж'))?.face).toBe('sans');
    // With the lines joined, the paragraph is the line.
    const joined = layoutDocument(
      plainTextToBlocks('line ж\nmore\n\nnext', { keepLineBreaks: false }),
      setup({ monospace: true }),
      metrics,
    );
    expect(
      allItems(joined).flatMap((item) => (item.kind === 'text' ? [[item.text, item.face]] : [])),
    ).toEqual([
      ['line ж more', 'sans'],
      ['next', 'mono'],
    ]);
  });

  it('adds no blank page for a page break at the end, as a form feed ending a text file', () => {
    const blocks = plainTextToBlocks('last page\f\n', { keepLineBreaks: false });
    expect(blocks).toEqual([paragraph('last page'), { type: 'pageBreak' }]);
    const layout = layoutDocument(blocks, setup({ footer: '{page}/{pages}' }), metrics);
    expect(layout.pages).toHaveLength(1);
    expect(texts(layout, 0)).toEqual(['last page', '1/1']);
  });

  it('turns plain text into paragraphs, page breaks and kept lines', () => {
    expect(plainTextToBlocks('one\ntwo\n\nthree\fnext', { keepLineBreaks: false })).toEqual([
      paragraph('one two'),
      paragraph('three'),
      { type: 'pageBreak' },
      paragraph('next'),
    ]);
    expect(plainTextToBlocks('one\r\ntwo\n\nthree\n', { keepLineBreaks: true })).toEqual([
      paragraph('one\ntwo\n\nthree'),
    ]);
    const many = plainTextToBlocks('x\n'.repeat(450), { keepLineBreaks: true });
    expect(many).toHaveLength(3);
    expect(plainTextToBlocks('', { keepLineBreaks: true })).toEqual([]);
    expect(plainTextToBlocks('  \n \n', { keepLineBreaks: false })).toEqual([]);
  });

  it('lays out an empty document as one blank page', () => {
    const layout = layoutDocument([], setup(), metrics);
    expect(layout.pages).toEqual([{ back: [], items: [] }]);
  });

  it('refuses page setups with no room, and documents over the page limit', () => {
    expect(() =>
      layoutDocument([], setup({ margins: { top: 90, right: 90, bottom: 90, left: 90 } }), metrics),
    ).toThrow('The margins leave too little room on the page for text. Make them smaller.');
    expect(() => layoutDocument([], setup({ fontSize: 0 }), metrics)).toThrow(ToolError);
    expect(() => layoutDocument([], setup({ width: Number.NaN }), metrics)).toThrow(
      'The page size must be a positive number of points on each side.',
    );
    const blocks = Array.from({ length: 100 }, () => paragraph('x'));
    expect(() => layoutDocument(blocks, setup(), metrics, { maxPages: 3 })).toThrow(
      'The PDF would have more than 3 pages.',
    );
  });

  it('stops when the signal is aborted', () => {
    const controller = new AbortController();
    controller.abort();
    expect(() =>
      layoutDocument([paragraph('x')], setup(), metrics, { signal: controller.signal }),
    ).toThrow();
  });

  it('refuses nesting deeper than any document needs', () => {
    let block: Block = paragraph('deep');
    for (let depth = 0; depth < 60; depth += 1) block = { type: 'quote', blocks: [block] };
    expect(() => layoutDocument([block], setup({ width: 2000 }), metrics)).toThrow(
      'The document is nested too deeply (lists or quotes inside each other) to lay out.',
    );
  });
});
