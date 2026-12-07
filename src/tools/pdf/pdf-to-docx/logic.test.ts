import { unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { toRuns } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import meta from './meta';
import {
  buildDocument,
  checkPageCount,
  cleanText,
  compose,
  docxFileName,
  downsampleRgba,
  findImageDraws,
  fontStyle,
  isOpaque,
  isRawImage,
  keepImage,
  levelMatrix,
  MAX_PAGES,
  notesFileName,
  notesText,
  rawToRgba,
  runSize,
  storedSize,
  textQuarterTurns,
  transformBox,
  transformItems,
  unitSquareBox,
  usableRuns,
  writeDocx,
  type EncodedImage,
  type OpCodes,
  type PageContent,
  type StyledRun,
} from './logic';
import { buildLine, findGutter, lineJoin, listMarker, pageList, readingOrder } from './structure';

type RunOptions = Partial<Omit<StyledRun, 'text' | 'x' | 'y'>>;

/** A run as pdf.js would report it: width from an average glyph of half the size. */
function run(text: string, x: number, y: number, options: RunOptions = {}): StyledRun {
  const size = options.size ?? 10;
  return {
    text,
    x,
    y,
    width: options.width ?? text.length * size * 0.5,
    size,
    eol: false,
    rtl: options.rtl ?? false,
    horizontal: options.horizontal ?? true,
    bold: options.bold ?? false,
    italic: options.italic ?? false,
  };
}

const A4: PageContent['view'] = [0, 0, 595, 842];

function page(runs: StyledRun[], number = 1, images: PageContent['images'] = []): PageContent {
  return { number, view: A4, runs, images };
}

/** Lines of body text at 12-point leading, from y downwards. */
function lines(texts: string[], y: number, x = 72, options: RunOptions = {}): StyledRun[] {
  return texts.map((text, index) => run(text, x, y - index * 12, options));
}

const options = { headings: true, pageBreaks: true, images: true };

function texts(pages: PageContent[], opts = options): string[] {
  return buildDocument(pages, opts).blocks.map((block) =>
    block.kind === 'paragraph'
      ? block.spans.map((span) => span.text).join('')
      : `[image ${block.image}]`,
  );
}

describe('fontStyle', () => {
  it.each([
    ['ABCDEF+Arial-BoldMT', true, false],
    ['TimesNewRomanPS-BoldItalicMT', true, true],
    ['Helvetica-Oblique', false, true],
    ['MinionPro-It', false, true],
    ['Calibri,Bold', true, false],
    ['NotoSans-SemiBold', true, false],
    ['Inter-Medium', false, false],
    ['Helvetica', false, false],
    ['BlackRose-Regular', false, false],
    ['CMBX10', true, false],
    ['CMTI10', false, true],
    ['CMR10', false, false],
    ['', false, false],
  ])('%s', (name, bold, italic) => {
    expect(fontStyle(name)).toEqual({ bold, italic });
  });

  it('takes what the PDF library already knows', () => {
    expect(fontStyle(undefined, { bold: true })).toEqual({ bold: true, italic: false });
    expect(fontStyle(42, { black: true, italic: true })).toEqual({ bold: true, italic: true });
    expect(fontStyle('X', { bold: 'yes' })).toEqual({ bold: false, italic: false });
  });
});

describe('cleanText and usableRuns', () => {
  it('removes what XML forbids and keeps every script', () => {
    expect(cleanText('a\u0000b\u0007c\u001fd￾e￿')).toBe('abcde');
    expect(cleanText('tab\there\nnew')).toBe('tab here new');
    expect(cleanText('lone \ud800 half \udc00')).toBe('lone  half ');
    expect(cleanText('Grüße 😀 日本語 שלום مرحبا')).toBe('Grüße 😀 日本語 שלום مرحبا');
  });

  it('drops runs with no position, no size or no visible text', () => {
    const kept = usableRuns([
      run('ok', 72, 700),
      run('nan', Number.NaN, 700),
      run('inf', 72, Number.POSITIVE_INFINITY),
      run('zero', 72, 700, { size: 0 }),
      run('huge', 72, 700, { size: 1e9 }),
      run('   ', 72, 700),
      run('\u0001\u0002', 72, 700),
      run('nowidth', 72, 700, { width: Number.NaN }),
    ]);
    expect(kept.map((r) => r.text)).toEqual(['ok', 'nowidth']);
    expect(kept[1]?.width).toBeGreaterThan(0);
  });
});

describe('buildLine', () => {
  it('orders runs, adds spaces at gaps and merges styles', () => {
    const line = buildLine([
      run('world', 110, 700),
      run('Hello', 72, 700, { bold: true }),
      run('!', 135, 700),
    ]);
    expect(line?.text).toBe('Hello world!');
    expect(line?.spans).toEqual([
      { text: 'Hello', bold: true, italic: false },
      { text: ' world!', bold: false, italic: false },
    ]);
  });

  it('drops the second copy drawn for fake bold', () => {
    expect(buildLine([run('Title', 72, 700), run('Title', 72.4, 700)])?.text).toBe('Title');
  });

  it('reads a right-to-left line from the right', () => {
    const line = buildLine([
      run('שלום', 100, 700, { rtl: true }),
      run('עולם', 60, 700, { rtl: true }),
    ]);
    expect(line?.text).toBe('שלום עולם');
    expect(line?.rtl).toBe(true);
  });

  it('collapses runs of spaces', () => {
    expect(buildLine([run('a   b ', 72, 700), run('  c', 102, 700)])?.text).toBe('a b c');
  });
});

describe('lineJoin', () => {
  it.each([
    ['conver-', 'sion', 1, false],
    ['infor­', 'mation', 1, false],
    ['self-', 'made', 0, false],
    ['well-', 'known', 0, false],
    ['state-of-the-', 'art', 0, false],
    ['e-', 'mail', 0, false],
    ['Jean-', 'Paul', 0, false],
    ['COVID-', '19', 0, false],
    ['1990–', '2000', 0, false],
    ['word —', 'next', 0, true],
    ['plain', 'text', 0, true],
    ['日本', '語です', 0, false],
    ['Grüß-', 'über', 1, false],
  ])('%s + %s', (before, after, drop, space) => {
    expect(lineJoin(before, after)).toEqual({ drop, space });
  });
});

describe('listMarker', () => {
  it('finds bullets anywhere and numbers or dashes only after a break', () => {
    expect(listMarker('• First', false)).toEqual({ kind: 'bullet', length: 2 });
    expect(listMarker(' Symbol font', false)).toEqual({ kind: 'bullet', length: 2 });
    expect(listMarker('- dash item', true)).toEqual({ kind: 'bullet', length: 2 });
    expect(listMarker('- dash item', false)).toBeNull();
    expect(listMarker('1. First', true)).toEqual({ kind: 'number', length: 3 });
    expect(listMarker('(a) First', true)).toEqual({ kind: 'number', length: 4 });
    expect(listMarker('iv) Fourth', true)).toEqual({ kind: 'number', length: 4 });
    expect(listMarker('3.5 million', true)).toBeNull();
    expect(listMarker('2024. A year', true)).toBeNull();
    expect(listMarker('A. Smith', true)).toBeNull();
  });
});

describe('columns and reading order', () => {
  it('finds the gutter of a two-column page and not of one column', () => {
    const left = Array.from({ length: 8 }, (_, i) => ({ x0: 72, x1: 280, chars: 40 + i }));
    const right = Array.from({ length: 8 }, () => ({ x0: 315, x1: 523, chars: 40 }));
    const gutter = findGutter([...left, ...right]);
    expect(gutter).toBeGreaterThan(280);
    expect(gutter).toBeLessThan(315);
    expect(findGutter(left.map((s) => ({ ...s, x1: 523 })))).toBeNull();
    // Short numbers on the right (a table of contents) are not a column.
    expect(findGutter([...left, ...left.map(() => ({ x0: 500, x1: 510, chars: 2 }))])).toBeNull();
    expect(findGutter([])).toBeNull();
  });

  it('reads the left column, then the right, band by band', () => {
    const items = [
      { key: 800, column: -1, id: 'title' },
      { key: 700, column: 0, id: 'L1' },
      { key: 700, column: 1, id: 'R1' },
      { key: 688, column: 0, id: 'L2' },
      { key: 688, column: 1, id: 'R2' },
      { key: 300, column: -1, id: 'figure' },
      { key: 200, column: 1, id: 'R3' },
      { key: 200, column: 0, id: 'L3' },
    ];
    expect(readingOrder(items, true).map((item) => item.id)).toEqual([
      'title',
      'L1',
      'L2',
      'R1',
      'R2',
      'figure',
      'L3',
      'R3',
    ]);
  });

  it('turns a two-column page into paragraphs in column order', () => {
    const leftText = [
      'Left column starts here and',
      'goes on for a while to the',
      'end of its paragraph.',
    ];
    const rightText = ['Right column begins after', 'the left one is done, and', 'it ends here.'];
    const runs = [
      run('A Two Column Article', 72, 780, { size: 20 }),
      ...lines(leftText, 700, 72),
      ...lines(rightText, 700, 320),
      ...lines(['More left text that runs on', 'and closes.'], 640, 72),
      ...lines(['More right text that runs', 'and stops.'], 640, 320),
    ];
    const doc = buildDocument([page(runs)], options);
    expect(texts([page(runs)])).toEqual([
      'A Two Column Article',
      'Left column starts here and goes on for a while to the end of its paragraph.',
      'More left text that runs on and closes.',
      'Right column begins after the left one is done, and it ends here.',
      'More right text that runs and stops.',
    ]);
    expect(doc.twoColumnPages).toEqual([1]);
  });
});

describe('buildDocument', () => {
  it('joins lines into paragraphs, splits at gaps and finds headings', () => {
    const runs = [
      run('Annual Report', 72, 780, { size: 24, bold: true }),
      ...lines(['Revenue grew across the', 'whole year, in every', 'region we serve.'], 740),
      ...lines(['A second paragraph starts', 'after a wider gap.'], 690),
      run('Outlook', 72, 650, { size: 16 }),
      ...lines(['Next year looks steady.'], 620),
    ];
    const doc = buildDocument([page(runs)], options);
    expect(texts([page(runs)])).toEqual([
      'Annual Report',
      'Revenue grew across the whole year, in every region we serve.',
      'A second paragraph starts after a wider gap.',
      'Outlook',
      'Next year looks steady.',
    ]);
    const headings = doc.blocks.map((block) => (block.kind === 'paragraph' ? block.heading : -1));
    expect(headings).toEqual([1, 0, 0, 2, 0]);
    expect(doc.bodySize).toBe(10);
    expect(
      buildDocument([page(runs)], { ...options, headings: false }).blocks.every(
        (block) => block.kind === 'paragraph' && block.heading === 0,
      ),
    ).toBe(true);
  });

  it('splits after a short line that ends a sentence, and at a first-line indent', () => {
    const runs = [
      run('This line fills the whole width of the column here', 72, 700),
      run('and ends.', 72, 688),
      run('Next paragraph starts at the margin with no gap', 72, 676),
      run('at all and goes on.', 72, 664),
      run('Indented first line of the third paragraph', 90, 652),
      run('continues at the margin.', 72, 640),
    ];
    expect(texts([page(runs)])).toEqual([
      'This line fills the whole width of the column here and ends.',
      'Next paragraph starts at the margin with no gap at all and goes on.',
      'Indented first line of the third paragraph continues at the margin.',
    ]);
  });

  it('closes up hyphenated line ends but keeps real hyphens', () => {
    const runs = lines(
      ['The conver-', 'sion keeps self-', 'made words and Jean-', 'Paul intact.'],
      700,
    );
    expect(texts([page(runs)])).toEqual([
      'The conversion keeps self-made words and Jean-Paul intact.',
    ]);
  });

  it('keeps bold and italic spans across joined lines', () => {
    const runs = [
      run('Plain then', 72, 700),
      run('bold', 125, 700, { bold: true }),
      run('words and', 72, 688),
      run('italic', 120, 688, { italic: true }),
      run('end.', 152, 688),
    ];
    const [block] = buildDocument([page(runs)], options).blocks;
    expect(block?.kind === 'paragraph' && block.spans).toEqual([
      { text: 'Plain then ', bold: false, italic: false },
      { text: 'bold', bold: true, italic: false },
      { text: ' words and ', bold: false, italic: false },
      { text: 'italic', bold: false, italic: true },
      { text: ' end.', bold: false, italic: false },
    ]);
  });

  it('separates an all-bold line from the text under it', () => {
    const runs = [
      run('Bold lead-in line', 72, 700, { bold: true }),
      run('Body text follows.', 72, 688),
    ];
    expect(texts([page(runs)])).toEqual(['Bold lead-in line', 'Body text follows.']);
  });

  it('turns bullets into list items and keeps numbers as written', () => {
    const runs = [
      run('Things to bring:', 72, 700),
      run('•', 72, 688),
      run('A tent that is large enough for', 84, 688),
      run('everyone.', 84, 676),
      run('•', 72, 664),
      run('Water.', 84, 664),
      run('1. Arrive early.', 72, 652),
      run('2. Leave late.', 72, 640),
    ];
    const blocks = buildDocument([page(runs)], options).blocks;
    expect(texts([page(runs)])).toEqual([
      'Things to bring:',
      'A tent that is large enough for everyone.',
      'Water.',
      '1. Arrive early.',
      '2. Leave late.',
    ]);
    expect(blocks.map((block) => (block.kind === 'paragraph' ? block.list : 'image'))).toEqual([
      null,
      'bullet',
      'bullet',
      'number',
      'number',
    ]);
  });

  it('keeps pages apart with page breaks and keeps empty pages', () => {
    const pages = [
      page(lines(['First page text.'], 700), 1),
      page([], 2),
      page(lines(['Third page text.'], 700), 3),
    ];
    const blocks = buildDocument(pages, options).blocks;
    expect(blocks.map((block) => block.pageBreak)).toEqual([false, true, true]);
    expect(texts(pages)).toEqual(['First page text.', '', 'Third page text.']);
  });

  it('joins a paragraph cut by the page end when page breaks are off', () => {
    const pages = [
      page(lines(['A sentence that runs past the end of'], 100), 1),
      page(lines(['the page and finishes here.', 'Next one.'], 760), 2),
    ];
    const off = { ...options, pageBreaks: false };
    expect(texts(pages, off)).toEqual([
      'A sentence that runs past the end of the page and finishes here. Next one.',
    ]);
    expect(buildDocument(pages, off).blocks.every((block) => !block.pageBreak)).toBe(true);
    expect(texts(pages)).toHaveLength(2);
  });

  it('leaves out page numbers at the top or bottom of a page', () => {
    const runs = [...lines(['Body text on the page.'], 700), run('12', 290, 40)];
    expect(texts([page(runs)])).toEqual(['Body text on the page.']);
    const mid = [...lines(['Body text on the page.'], 700), run('12', 290, 400)];
    expect(texts([page(mid)])).toEqual(['Body text on the page.', '12']);
  });

  it('places images where they stand in the flow', () => {
    const runs = [
      ...lines(['Text above the picture.'], 700),
      ...lines(['Text below the picture.'], 400),
    ];
    const image = { index: 0, x0: 72, x1: 272, y0: 450, y1: 650 };
    const doc = buildDocument([page(runs, 1, [image])], options);
    expect(texts([page(runs, 1, [image])])).toEqual([
      'Text above the picture.',
      '[image 0]',
      'Text below the picture.',
    ]);
    expect(doc.blocks[1]).toMatchObject({ kind: 'image', width: 200, height: 200, page: 1 });
    expect(texts([page(runs, 1, [image])], { ...options, images: false })).toHaveLength(2);
  });

  it('lists pages that have images but no text', () => {
    const pages = [
      page(lines(['Some text.'], 700), 1),
      page([], 2, [{ index: 0, x0: 0, x1: 595, y0: 0, y1: 842 }]),
    ];
    const doc = buildDocument(pages, options);
    expect(doc.pagesWithoutText).toEqual([2]);
    expect(notesText(doc, 3)).toContain('3 images could not be included');
    expect(notesText(doc, 0)).toContain('pages, which are probably scanned: 2.');
    expect(notesText(buildDocument([pages[0] as PageContent], options), 0)).toBeNull();
    // Without images the reader passes none, so no page can be listed: the
    // FAQ says the list comes with images included.
    const off = { ...options, images: false };
    expect(notesText(buildDocument(pages, off), 0)).toBeNull();
    expect(meta.faq?.find((f) => f.q.includes('scanned'))?.a).toContain('With images included');
    expect(meta.keywords.join(' ')).not.toMatch(/microsoft/i);
    expect(meta.faq?.find((f) => f.q.includes('images'))?.a).toContain('may come out stretched');
  });

  it('keeps rotated text after the page text', () => {
    const runs = [...lines(['Main text.'], 700), run('arXiv:1234', 20, 400, { horizontal: false })];
    expect(texts([page(runs)])).toEqual(['Main text.', 'arXiv:1234']);
  });

  it('counts no text in a scanned file', () => {
    const doc = buildDocument(
      [page([], 1, [{ index: 0, x0: 0, x1: 595, y0: 0, y1: 842 }])],
      options,
    );
    expect(doc.textCharacters).toBe(0);
    expect(doc.pagesWithoutText).toEqual([]);
  });

  it('lays out a page of many thousands of runs quickly', () => {
    const runs: StyledRun[] = [];
    for (let row = 0; row < 600; row += 1) {
      for (let word = 0; word < 40; word += 1) {
        runs.push(run('word', 72 + word * 11, 800 - row * 1.3, { size: 1 }));
      }
    }
    const started = performance.now();
    const doc = buildDocument([page(runs)], options);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(doc.textCharacters).toBeGreaterThan(90_000);
  });

  it('joins the lines of a long paragraph without spaces in bounded time', () => {
    // 60 lines of Japanese, 4,800 characters, one paragraph: each join used
    // to scan the whole paragraph so far, which took seconds here and minutes
    // on a page of such text, with the tab frozen.
    const runs: StyledRun[] = [];
    for (let row = 0; row < 60; row += 1) {
      for (let word = 0; word < 10; word += 1) {
        runs.push(
          run('日本語の文章です', 72 + word * 40, 800 - row * 0.6, { size: 0.5, width: 40 }),
        );
      }
    }
    const started = performance.now();
    const doc = buildDocument([page(runs)], options);
    expect(doc.textCharacters).toBe(4_800);
    const word = 'x'.repeat(3_000);
    expect(texts([page(lines([word, 'and more'], 700))])[0]).toBe(`${word} and more`);
    expect(lineJoin(`${word}-`, 'tail')).toEqual({ drop: 1, space: false });
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it('joins 100,000 lines into one paragraph in linear time', () => {
    // Each join used to read the end of the paragraph built so far, which
    // made the engine copy the whole paragraph once per line.
    const shapes: [string, number, (n: number) => string][] = [
      ['a', 100_000, (n) => Array.from({ length: n }, () => 'a').join(' ')],
      ['a-', 150_000, (n) => 'a-'.repeat(n)],
      ['ab-', 100_000, (n) => `${'ab'.repeat(n)}-`],
    ];
    for (const [line, count, expected] of shapes) {
      const runs = lines(
        Array.from({ length: count }, () => line),
        700,
      );
      const started = performance.now();
      const result = texts([page(runs)]);
      const took = performance.now() - started;
      expect(result).toEqual([expected(count)]);
      expect(took, line).toBeLessThan(1500);
    }
    // The same across 20,000 pages that each continue the paragraph.
    const pages = Array.from({ length: 20_000 }, (_, index) =>
      page(lines(['and so on'], 700), index + 1),
    );
    const started = performance.now();
    const joined = texts(pages, { ...options, pageBreaks: false });
    expect(performance.now() - started).toBeLessThan(1500);
    expect(joined).toEqual([Array.from({ length: 20_000 }, () => 'and so on').join(' ')]);
  });

  it('survives hostile runs', () => {
    const runs = [
      run('a\u0000b', Number.NaN, 1),
      run('\ud800', 1, 1),
      run('x', 1, 1, { size: -4 }),
      run('fine <&> "text"', 72, 700),
      { ...run('odd', 72, 688), bold: 'yes' as unknown as boolean },
    ];
    expect(texts([page(runs)])).toEqual(['fine <&> "text" odd']);
  });
});

describe('pageList', () => {
  it('collapses runs of pages', () => {
    expect(pageList([1, 2, 3, 5, 7, 8])).toBe('1–3, 5, 7, 8');
    expect(pageList([])).toBe('');
  });
});

const OPS: OpCodes = {
  save: 10,
  restore: 11,
  transform: 12,
  paintFormXObjectBegin: 74,
  paintFormXObjectEnd: 75,
  beginGroup: 76,
  endGroup: 77,
  paintImageXObject: 85,
  paintInlineImageXObject: 86,
};

describe('pages whose text is turned', () => {
  /** pdf.js text items for lines of a landscape page, drawn `turns` quarter turns round. */
  function turnedItems(strings: string[], turns: number) {
    const turn = levelMatrix(-turns);
    return strings.map((text, index) => ({
      str: text,
      dir: 'ltr',
      width: text.length * 5,
      hasEOL: false,
      fontName: 'f1',
      transform: [...compose(turn, [10, 0, 0, 10, 72, 540 - index * 12])],
    }));
  }

  it('reads a landscape page stored as a turned portrait page as level lines', () => {
    const lines = ['A landscape page whose text', 'was drawn turned a quarter', 'turn round.'];
    for (const turns of [1, 2, 3]) {
      const items = turnedItems(lines, turns);
      expect(textQuarterTurns(items)).toBe(turns);
      const level = levelMatrix(turns);
      const runs = toRuns(transformItems(items, level)).map((r) => ({
        ...r,
        bold: false,
        italic: false,
      }));
      expect(runs.every((r) => r.horizontal)).toBe(true);
      const box = transformBox(level, { x0: 0, y0: 0, x1: 612, y1: 792 });
      const view = [box.x0, box.y0, box.x1, box.y1] as const;
      const turned: PageContent = { number: 1, view, runs, images: [] };
      expect(texts([turned])).toEqual([lines.join(' ')]);
      const doc = buildDocument([turned], options);
      if (turns !== 2) expect([doc.pageWidth, doc.pageHeight]).toEqual([792, 612]);
    }
    expect(textQuarterTurns(turnedItems(lines, 0))).toBe(0);
    // A page with a few turned words in its margin stays as it is.
    expect(textQuarterTurns([...turnedItems(['margin'], 1), ...turnedItems(lines, 0)])).toBe(0);
    expect(textQuarterTurns([{ str: 'x', transform: [Number.NaN, 0, 0, 1, 0, 0] }, null])).toBe(0);
  });

  it('turns image boxes with the page', () => {
    expect(transformBox(levelMatrix(1), { x0: 100, y0: 200, x1: 300, y1: 250 })).toEqual({
      x0: 200,
      y0: -300,
      x1: 250,
      y1: -100,
    });
    expect(transformBox(levelMatrix(0), { x0: 1, y0: 2, x1: 3, y1: 4 })).toEqual({
      x0: 1,
      y0: 2,
      x1: 3,
      y1: 4,
    });
  });
});

describe('findImageDraws', () => {
  it('follows transforms, save and restore, forms and groups', () => {
    const fn = [10, 12, 85, 11, 74, 85, 75, 76, 85, 77, 86, 11, 85];
    const args: unknown[] = [
      [],
      [200, 0, 0, 100, 72, 500],
      ['img_p0_1', 10, 10],
      [],
      [
        [1, 0, 0, 1, 100, 100],
        [0, 0, 1, 1],
      ],
      ['g_d0_img_2'],
      [],
      [{ matrix: [2, 0, 0, 2, 0, 0] }],
      ['img_p0_3'],
      [],
      [{ width: 1, height: 1 }],
      [],
      ['img_p0_4'],
    ];
    const draws = findImageDraws(fn, args, OPS);
    expect(draws.map((draw) => draw.box)).toEqual([
      { x0: 72, y0: 500, x1: 272, y1: 600 },
      { x0: 100, y0: 100, x1: 101, y1: 101 },
      { x0: 0, y0: 0, x1: 2, y1: 2 },
      { x0: 0, y0: 0, x1: 1, y1: 1 },
      { x0: 0, y0: 0, x1: 1, y1: 1 },
    ]);
    expect(draws.map((draw) => (draw.kind === 'object' ? draw.id : 'inline'))).toEqual([
      'img_p0_1',
      'g_d0_img_2',
      'img_p0_3',
      'inline',
      'img_p0_4',
    ]);
  });

  it('ignores broken arguments and stops at the limit', () => {
    const fn = [12, 85, 85, 85];
    const args = [[Number.NaN, 0, 0, 1, 0, 0], [42], ['a'], ['b']];
    expect(findImageDraws(fn, args, OPS, 1)).toEqual([
      { kind: 'object', id: 'a', box: { x0: 0, y0: 0, x1: 1, y1: 1 } },
    ]);
  });

  it('composes like the PDF graphics state', () => {
    expect(compose([2, 0, 0, 2, 10, 10], [1, 0, 0, 1, 5, 5])).toEqual([2, 0, 0, 2, 20, 20]);
    expect(unitSquareBox([0, 1, -1, 0, 50, 50])).toEqual({ x0: 49, y0: 50, x1: 50, y1: 51 });
  });
});

describe('images', () => {
  it('keeps real pictures, not hairlines or full-page backgrounds behind text', () => {
    const area = 595 * 842;
    expect(keepImage({ x0: 0, y0: 0, x1: 100, y1: 80 }, area, true)).toBe(true);
    expect(keepImage({ x0: 0, y0: 0, x1: 400, y1: 2 }, area, true)).toBe(false);
    expect(keepImage({ x0: 0, y0: 0, x1: 595, y1: 842 }, area, true)).toBe(false);
    expect(keepImage({ x0: 0, y0: 0, x1: 595, y1: 842 }, area, false)).toBe(true);
    expect(keepImage({ x0: 0, y0: 0, x1: Number.NaN, y1: 2 }, area, false)).toBe(false);
  });

  it('turns every pixel format into RGBA', () => {
    expect(
      Array.from(
        rawToRgba({ width: 2, height: 1, kind: 1, data: new Uint8Array([0b10000000]) }) ?? [],
      ),
    ).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
    expect(
      Array.from(
        rawToRgba({ width: 1, height: 1, kind: 2, data: new Uint8Array([1, 2, 3]) }) ?? [],
      ),
    ).toEqual([1, 2, 3, 255]);
    expect(
      Array.from(
        rawToRgba({ width: 1, height: 1, kind: 3, data: new Uint8Array([1, 2, 3, 4]) }) ?? [],
      ),
    ).toEqual([1, 2, 3, 4]);
    expect(rawToRgba({ width: 100, height: 100, kind: 2, data: new Uint8Array(3) })).toBeNull();
    expect(rawToRgba({ width: 1, height: 1, bitmap: {} })).toBeNull();
  });

  it('recognises what the PDF library hands over', () => {
    expect(isRawImage({ width: 2, height: 2, data: new Uint8Array(12) })).toBe(true);
    expect(isRawImage({ width: 2, height: 2, bitmap: {} })).toBe(true);
    expect(isRawImage({ width: 0, height: 2, data: new Uint8Array(1) })).toBe(false);
    expect(isRawImage({ width: 2.5, height: 2, data: new Uint8Array(1) })).toBe(false);
    expect(isRawImage(null)).toBe(false);
  });

  it('checks opacity and scales large images down', () => {
    expect(isOpaque([0, 0, 0, 255, 1, 1, 1, 255])).toBe(true);
    expect(isOpaque([0, 0, 0, 255, 1, 1, 1, 254])).toBe(false);
    expect(storedSize(4000, 1000)).toEqual({ width: 2000, height: 500 });
    expect(storedSize(300, 200)).toEqual({ width: 300, height: 200 });
    expect(storedSize(100_000, 1)).toEqual({ width: 2000, height: 1 });
  });
});

describe('small helpers', () => {
  it('names files and sizes runs', () => {
    expect(docxFileName('Report.final.pdf')).toBe('Report.final.docx');
    expect(notesFileName('Report.pdf')).toBe('Report-notes.txt');
    expect(runSize(10, 10)).toBeUndefined();
    expect(runSize(7, 10)).toBe(14);
    expect(runSize(400, 10)).toBe(144);
    expect(runSize(0, 10)).toBeUndefined();
  });

  it('refuses more pages than it reads', () => {
    expect(() => checkPageCount(MAX_PAGES)).not.toThrow();
    expect(() => checkPageCount(MAX_PAGES + 1)).toThrow(ToolError);
    expect(() => checkPageCount(MAX_PAGES + 1)).toThrow(
      /2,001 pages\. This tool converts up to 2,000\./,
    );
  });
});

// A 1×1 PNG, built by hand.
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1,
  0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 13, 0x49, 0x44, 0x41, 0x54, 0x78,
  0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0, 0x1f, 0, 0x05, 0, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0, 0, 0,
  0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function documentXml(pages: PageContent[], images: EncodedImage[] = [], opts = options) {
  const bytes = await writeDocx(buildDocument(pages, opts), images, 'My <Report> & more');
  const files = unzipSync(bytes);
  const xml = (name: string) => {
    const file = files[name];
    if (!file) throw new Error(`missing ${name}`);
    return strFromU8(file);
  };
  return { files, xml, document: xml('word/document.xml') };
}

describe('writeDocx', () => {
  it('writes a well-formed document with the paragraphs in order', async () => {
    const runs = [
      run('Annual Report', 72, 780, { size: 24 }),
      ...lines(['Revenue grew <fast> & costs', 'fell.'], 740),
      run('Bold', 72, 700, { bold: true }),
      run('and', 100, 700),
      run('italic', 120, 700, { italic: true }),
      run('•', 72, 670),
      run('A bullet', 84, 670),
    ];
    const { files, xml, document } = await documentXml([
      page(runs, 1),
      page(lines(['Page two.'], 700), 2),
    ]);
    for (const name of Object.keys(files).filter(
      (n) => n.endsWith('.xml') || n.endsWith('.rels'),
    )) {
      expect(XMLValidator.validate(xml(name)), name).toBe(true);
    }
    const order = [
      'Annual Report',
      'Revenue grew &lt;fast&gt; &amp; costs fell.',
      'Bold',
      'italic',
      'A bullet',
      'Page two.',
    ];
    let at = 0;
    for (const text of order) {
      const found = document.indexOf(text, at);
      expect(found, text).toBeGreaterThan(at - 1);
      at = found;
    }
    expect(document).toContain('w:val="Heading1"');
    expect(document).toMatch(/<w:b\/>[\s\S]*Bold/);
    expect(document).toMatch(/<w:i\/>[\s\S]*italic/);
    expect(document).toContain('<w:numPr>');
    expect(xml('word/numbering.xml')).toContain('w:abstractNum');
    expect(document).toContain('<w:pageBreakBefore/>');
    expect(document).toContain('<w:pgSz w:w="11900" w:h="16840"');
    expect(xml('docProps/core.xml')).toContain('My &lt;Report&gt; &amp; more');
  });

  it('never writes characters XML forbids', async () => {
    const runs = [
      run('bad\u0001\u0008\u000b\u001f￾ chars \ud83d', 72, 700),
      run('😀 Ünïcødé', 72, 688),
    ];
    const { document } = await documentXml([page(runs)]);
    expect(XMLValidator.validate(document)).toBe(true);
    expect(document).toContain('bad chars 😀 Ünïcødé');
    expect(document).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
  });

  it('marks right-to-left paragraphs', async () => {
    const { document } = await documentXml([page([run('مرحبا بالعالم', 400, 700, { rtl: true })])]);
    expect(document).toContain('<w:bidi/>');
    expect(document).toContain('<w:rtl/>');
    expect(document).toContain('مرحبا بالعالم');
  });

  it('embeds images and fits them to the page', async () => {
    const image = { index: 0, x0: 0, x1: 1000, y0: 100, y1: 600 };
    const { files, document } = await documentXml(
      [page(lines(['Caption text.'], 50), 1, [image])],
      [{ data: PNG, type: 'png' }],
    );
    expect(Object.keys(files).some((name) => name.startsWith('word/media/'))).toBe(true);
    expect(document).toContain('<w:drawing>');
    // 1000 points wide on a page with 451 points between the margins.
    const extent = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(document);
    expect(Number(extent?.[1]) / 12700).toBeCloseTo(451, 0);
    expect(document).toContain('Image from page 1 of the PDF');
  });

  it('writes landscape pages as landscape', async () => {
    const wide: PageContent = {
      number: 1,
      view: [0, 0, 842, 595],
      runs: lines(['Wide.'], 500),
      images: [],
    };
    const { document } = await documentXml([wide]);
    expect(document).toContain('<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"');
  });

  it('refuses a file with no text', async () => {
    const empty = buildDocument([page([])], options);
    await expect(writeDocx(empty, [], 'x')).rejects.toThrow('This PDF has no text to convert.');
  });
});

describe('review: structure with known answers', () => {
  it('closes up or keeps line-end hyphens', () => {
    const joined = (a: string, b: string) => texts([page(lines([a, b], 700))])[0];
    expect(joined('a con-', 'tinuation')).toBe('a continuation');
    // A hyphen before a capital is part of the name.
    expect(joined('the Anglo-', 'Saxon era')).toBe('the Anglo-Saxon era');
    expect(joined('the well-', 'known one')).toBe('the well-known one');
    expect(joined('pages 10-', '12 here')).toBe('pages 10-12 here');
    expect(joined('a Rube Gold-', 'berg-like machine')).toBe('a Rube Goldberg-like machine');
    // A compound broken at its own hyphen cannot be told from a split word.
    expect(joined('a long-', 'term plan')).toBe('a longterm plan');
  });

  it('finds no headings in text of one size, and a title page’s title', () => {
    const same = [...lines(['Short line', 'Another'], 700), ...lines(['Third thing.'], 600)];
    const flat = buildDocument([page(same)], options).blocks;
    expect(flat.every((b) => b.kind === 'paragraph' && b.heading === 0)).toBe(true);
    const title = [
      run('Big Title', 72, 600, { size: 36 }),
      run('Author Name', 72, 500, { size: 14 }),
    ];
    const body = lines(
      Array.from({ length: 30 }, (_, i) => `Body line number ${i} of the text`),
      760,
    );
    const doc = buildDocument([page(title, 1), page(body, 2)], options);
    expect(doc.blocks.map((b) => (b.kind === 'paragraph' ? b.heading : -1))).toEqual([1, 2, 0]);
    expect(doc.bodySize).toBe(10);
  });

  it('reads two columns one after the other', () => {
    const left = lines(
      Array.from({ length: 10 }, (_, i) => `Left column line ${i} goes`),
      700,
      72,
    );
    const right = lines(
      Array.from({ length: 10 }, (_, i) => `Right column line ${i} goes`),
      700,
      320,
    );
    const out = texts([page([...right, ...left])]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(/^Left column line 0 goes .* line 9 goes$/);
    expect(out[1]).toMatch(/^Right column line 0 goes/);
  });

  it('lays out 20,000 runs on one line in bounded time', () => {
    const runs: StyledRun[] = [];
    for (let w = 0; w < 20_000; w += 1) {
      runs.push(run('ab', 72 + w * 1.2, 700, { size: 1, bold: w % 2 === 0 }));
    }
    const started = performance.now();
    const doc = buildDocument([page(runs)], options);
    expect(performance.now() - started).toBeLessThan(2000);
    // Each gap is wider than a space: "ab ab ab …".
    expect(doc.textCharacters).toBe(59_999);
  });

  it('copes with mixed page sizes, a broken page box and negative positions', () => {
    const doc = buildDocument(
      [
        page(lines(['A4 page.'], 700), 1),
        { number: 2, view: [0, 0, 1200, 300], runs: lines(['Wide page.'], 200), images: [] },
        {
          number: 3,
          view: [Number.NaN, 0, -5, 0],
          runs: [run('x', -100, -100, { size: 0 }), run('neg', -50, -60)],
          images: [],
        },
      ],
      options,
    );
    expect(doc.pageWidth).toBe(595);
    expect(doc.blocks.map((b) => b.pageBreak)).toEqual([false, true, true]);
    const broken = buildDocument(
      [{ number: 1, view: [Number.NaN, 0, 0, 0], runs: lines(['Text.'], 0), images: [] }],
      options,
    );
    expect([broken.pageWidth, broken.pageHeight]).toEqual([612, 792]);
  });
});

describe('review: the written file', () => {
  it('stays valid with a very long run, controls, bidi marks and two scripts', async () => {
    const long = 'x'.repeat(200_000);
    const { files, xml, document } = await documentXml([
      page([
        run(long, 72, 700),
        run('‮evil‬ ﻿zero​width \u0085nel ﷐', 72, 688),
        run('שלום עולם', 400, 600, { rtl: true }),
      ]),
    ]);
    for (const name of Object.keys(files).filter(
      (n) => n.endsWith('.xml') || n.endsWith('.rels'),
    )) {
      expect(XMLValidator.validate(xml(name)), name).toBe(true);
    }
    expect(document).toContain(long);
    expect(document).not.toContain('\u0085');
    expect(document).toContain('שלום עולם');
    expect(xml('word/styles.xml')).toContain('w:styleId="Heading1"');
  });

  it('references every image it stores, with a content type for it', async () => {
    const image = { index: 0, x0: 72, x1: 272, y0: 450, y1: 600 };
    const { files, xml, document } = await documentXml(
      [page(lines(['Caption.'], 400), 1, [image])],
      [{ data: PNG, type: 'png' }],
    );
    const rels = xml('word/_rels/document.xml.rels');
    const target = /Target="(media\/[^"]+\.png)"/.exec(rels)?.[1];
    expect(target).toBeDefined();
    expect(files[`word/${target}`]).toEqual(PNG);
    const id = /Id="(rId\d+)"[^>]*Target="media\//.exec(rels)?.[1] ?? 'none';
    expect(document).toContain(`r:embed="${id}"`);
    expect(xml('[Content_Types].xml')).toContain('Extension="png"');
    // 200 by 150 points, through whole pixels at 96 per inch, in EMU.
    const extent = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(document);
    expect(Number(extent?.[1]) / 12700).toBeCloseTo(200, 0);
    expect(Number(extent?.[2]) / 12700).toBeCloseTo(150, 0);
  });
});

describe('downsampleRgba', () => {
  it('averages opaque 2x2 blocks and preserves solid regions', () => {
    const src = new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
    ]);
    const out = downsampleRgba(src, 2, 2, 1, 1);
    expect([...out]).toEqual([128, 128, 128, 255]);
  });

  it('weights colors by alpha so transparent black pixels do not darken edges', () => {
    const src = new Uint8ClampedArray([
      255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0,
    ]);
    const out = downsampleRgba(src, 2, 2, 1, 1);
    expect([...out]).toEqual([255, 255, 255, 128]);
  });

  it('handles fractional box ratios accurately', () => {
    // 3x1 gradient [0, 120, 240] downsampled to 2x1:
    // left output covers [0, 1.5] -> (1*0 + 0.5*120) / 1.5 = 40
    // right output covers [1.5, 3] -> (0.5*120 + 1*240) / 1.5 = 200
    const src = new Uint8ClampedArray([0, 0, 0, 255, 120, 120, 120, 255, 240, 240, 240, 255]);
    const out = downsampleRgba(src, 3, 1, 2, 1);
    expect([...out]).toEqual([40, 40, 40, 255, 200, 200, 200, 255]);
  });
});
