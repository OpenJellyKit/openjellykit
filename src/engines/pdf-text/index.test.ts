import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  bodySize,
  extractPdfText,
  groupBlocks,
  headingLevels,
  layoutLines,
  layoutText,
  streamText,
  tidyText,
  toRuns,
  type TextLine,
  type TextRun,
} from './index';

// The site loads pdf.js from its own vendor folder in a browser worker; these
// tests use the build of the same package that runs in Node instead.
vi.mock('@/lib/vendor/pdfjs', () => ({
  openPdf: async (data: Uint8Array | ArrayBuffer) => {
    // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    return pdfjs.getDocument({
      data: data instanceof Uint8Array ? data : new Uint8Array(data),
      useSystemFonts: false,
    }).promise;
  },
}));

function run(text: string, x: number, y: number, size = 10, extra: Partial<TextRun> = {}): TextRun {
  return {
    text,
    x,
    y,
    width: text.length * size * 0.5,
    size,
    eol: false,
    rtl: false,
    horizontal: true,
    ...extra,
  };
}

describe('toRuns', () => {
  it('reads pdf.js items and skips marked content', () => {
    const runs = toRuns([
      { str: 'Hello', dir: 'ltr', transform: [12, 0, 0, 12, 72, 700], width: 30, hasEOL: true },
      { type: 'beginMarkedContent', id: 'mc0' },
      { str: 'שלום', dir: 'rtl', transform: [10, 0, 0, 10, 300, 680], width: 20, hasEOL: false },
      { str: 'up', transform: [0, 10, -10, 0, 50, 50], width: 10 },
      { str: 'broken', transform: [1, 2] },
      null,
      42,
    ]);
    expect(runs).toHaveLength(4);
    expect(runs[0]).toEqual({
      text: 'Hello',
      x: 72,
      y: 700,
      width: 30,
      size: 12,
      eol: true,
      rtl: false,
      horizontal: true,
    });
    expect(runs[1]).toMatchObject({ rtl: true, size: 10, horizontal: true });
    expect(runs[2]).toMatchObject({ horizontal: false, size: 10 });
    expect(runs[3]).toMatchObject({ text: 'broken', x: 0, y: 0, size: 0, horizontal: false });
  });

  it('returns nothing for nothing', () => {
    expect(toRuns([])).toEqual([]);
  });
});

describe('tidyText', () => {
  it('trims line ends and blank runs of lines', () => {
    expect(tidyText('\n\na  \n\n\n\nb \n\n')).toBe('a\n\nb');
    expect(tidyText('')).toBe('');
    expect(tidyText('   ')).toBe('');
  });
});

describe('streamText', () => {
  it('keeps the file order and breaks at end-of-line marks', () => {
    const runs = [
      run('Second column', 300, 700),
      run('', 0, 0, 10, { eol: true }),
      run('First', 72, 700),
      run(' ', 0, 0),
      run('column', 100, 700, 10, { eol: true }),
    ];
    expect(streamText(runs)).toBe('Second column\nFirst column');
  });
});

describe('layoutLines', () => {
  it('orders lines top to bottom and runs left to right', () => {
    const lines = layoutLines([
      run('world', 110, 700),
      run('second', 72, 686),
      run('Hello', 72, 700),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Hello world', 'second']);
    expect(lines[0]).toMatchObject({ x: 72, y: 700, size: 10 });
  });

  it('adds no space where runs touch, and one where they are apart', () => {
    const touching = layoutLines([run('Wo', 72, 700), run('rd', 82, 700)]);
    expect(touching[0]?.text).toBe('Word');
    const apart = layoutLines([run('Two', 72, 700), run('words', 90, 700)]);
    expect(apart[0]?.text).toBe('Two words');
  });

  it('keeps superscripts on their line', () => {
    const lines = layoutLines([run('E = mc', 72, 700), run('2', 102, 704, 6)]);
    expect(lines.map((line) => line.text)).toEqual(['E = mc2']);
  });

  it('drops the second copy of fake bold', () => {
    const lines = layoutLines([run('Bold', 72, 700), run('Bold', 72.3, 700)]);
    expect(lines[0]?.text).toBe('Bold');
  });

  it('orders right-to-left lines from the right', () => {
    const lines = layoutLines([
      run('שלום', 200, 700, 10, { rtl: true }),
      run('עולם', 150, 700, 10, { rtl: true }),
    ]);
    expect(lines[0]?.text).toBe('שלום עולם');
  });

  it('keeps accents, emoji and astral characters intact', () => {
    const lines = layoutLines([run('Crème brûlée 🍮', 72, 700), run('𝒳', 200, 700)]);
    expect(lines[0]?.text).toBe('Crème brûlée 🍮 𝒳');
  });

  it('puts rotated runs on lines of their own and skips blanks', () => {
    const lines = layoutLines([
      run('Across', 72, 700),
      run('Down', 75, 700, 10, { horizontal: false }),
      run('   ', 90, 700),
      run('', 90, 700),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Across', 'Down']);
  });

  it('handles an empty page', () => {
    expect(layoutLines([])).toEqual([]);
  });

  it('copes with a very large page quickly', () => {
    const runs: TextRun[] = [];
    for (let line = 0; line < 2000; line += 1) {
      for (let word = 0; word < 20; word += 1)
        runs.push(run('word', 72 + word * 25, 10_000 - line * 12));
    }
    const started = performance.now();
    const lines = layoutLines(runs);
    expect(lines).toHaveLength(2000);
    expect(lines[0]?.text.split(' ')).toHaveLength(20);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

const line = (text: string, y: number, size = 10): TextLine => ({ text, x: 72, y, size });

describe('groupBlocks', () => {
  it('joins close lines of one size into a paragraph', () => {
    const blocks = groupBlocks([
      line('Title', 760, 20),
      line('First line of the', 720),
      line('paragraph.', 708),
      line('Next paragraph.', 680),
    ]);
    expect(blocks.map((block) => block.text)).toEqual([
      'Title',
      'First line of the paragraph.',
      'Next paragraph.',
    ]);
    expect(blocks[0]?.size).toBe(20);
  });

  it('closes words hyphenated at a line end and keeps the hyphen', () => {
    const blocks = groupBlocks([line('a well-', 700), line('known fact', 688)]);
    expect(blocks[0]?.text).toBe('a well-known fact');
  });

  it('starts a new block when the text moves up the page', () => {
    const blocks = groupBlocks([line('bottom of column one', 100), line('top of column two', 700)]);
    expect(blocks).toHaveLength(2);
  });

  it('returns nothing for nothing', () => {
    expect(groupBlocks([])).toEqual([]);
  });

  it('joins a paragraph of many thousands of lines in linear time', () => {
    const lines = Array.from({ length: 20_000 }, (_, index) =>
      line(`line ${index} of a very long paragraph with plenty of words in it`, -index * 12),
    );
    lines[1] = line('a well-', -12);
    const started = performance.now();
    const blocks = groupBlocks(lines);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(blocks).toHaveLength(1);
    expect(
      blocks[0]?.text.startsWith(
        'line 0 of a very long paragraph with plenty of words in it a well-line 2',
      ),
    ).toBe(true);
  });
});

describe('layoutText', () => {
  it('puts a blank line between paragraphs', () => {
    const text = layoutText([
      run('Heading', 72, 760, 20),
      run('Body one', 72, 720),
      run('Body two', 72, 708),
    ]);
    expect(text).toBe('Heading\n\nBody one\nBody two');
  });
});

describe('bodySize and headingLevels', () => {
  const blocks = groupBlocks([
    line('Annual report', 780, 24),
    line('Overview', 740, 16),
    line('This is a long paragraph of body text that sets the body size.', 720),
    line('It carries on for another line of ordinary text.', 708),
    line('Details', 680, 16),
    line('More body text, long enough to outweigh the headings.', 660),
    line('Fine print', 640, 8),
  ]);

  it('finds the body size by characters', () => {
    expect(bodySize(blocks)).toBe(10);
    expect(bodySize([])).toBe(0);
  });

  it('ranks larger short blocks as headings', () => {
    expect(headingLevels(blocks)).toEqual([1, 2, 0, 2, 0, 0]);
  });

  it('respects the options', () => {
    expect(headingLevels(blocks, { levels: 1 })).toEqual([1, 1, 0, 1, 0, 0]);
    expect(headingLevels(blocks, { ratio: 2 })).toEqual([1, 0, 0, 0, 0, 0]);
    expect(headingLevels(blocks, { maxCharacters: 9 })).toEqual([0, 1, 0, 1, 0, 0]);
  });

  it('gives no headings when there is no text', () => {
    expect(headingLevels([])).toEqual([]);
  });

  it('does not call a long block a heading', () => {
    const long = groupBlocks([line('x'.repeat(300), 700, 20), line('body', 650)]);
    expect(headingLevels(long)).toEqual([0, 0]);
  });
});

async function textPdf(pages: { lines: [string, number, number][] }[], title?: string) {
  const pdf = await PDFDocument.create();
  if (title) pdf.setTitle(title);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const spec of pages) {
    const page = pdf.addPage([595.28, 841.89]);
    for (const [text, y, size] of spec.lines) page.drawText(text, { x: 72, y, size, font });
  }
  return pdf.save();
}

describe('extractPdfText', () => {
  it('reads every page with pdf.js and reports progress', async () => {
    const data = await textPdf(
      [
        {
          lines: [
            ['Quarterly results', 760, 22],
            ['Sales rose by 4%.', 720, 11],
          ],
        },
        { lines: [] },
        { lines: [['Café déjà vu', 700, 11]] },
      ],
      'Results',
    );
    const seen: [number, number][] = [];
    const result = await extractPdfText(data, {
      onPage: (done, total) => seen.push([done, total]),
    });
    expect(result.title).toBe('Results');
    expect(result.pages.map((page) => page.number)).toEqual([1, 2, 3]);
    expect(seen).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
    expect(layoutText(result.pages[0]?.runs ?? [])).toBe('Quarterly results\n\nSales rose by 4%.');
    expect(streamText(result.pages[0]?.runs ?? [])).toBe('Quarterly results\nSales rose by 4%.');
    expect(result.pages[1]?.runs.filter((r) => r.text.trim() !== '')).toEqual([]);
    expect(layoutText(result.pages[2]?.runs ?? [])).toBe('Café déjà vu');
    const first = result.pages[0]?.runs[0];
    expect(first?.size).toBeCloseTo(22, 5);
    expect(first?.x).toBeCloseTo(72, 5);
  });

  it('gives no title when the file has none', async () => {
    const result = await extractPdfText(await textPdf([{ lines: [['x', 700, 10]] }]));
    expect(result.title).toBeNull();
  });

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      extractPdfText(await textPdf([{ lines: [['x', 700, 10]] }]), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});
