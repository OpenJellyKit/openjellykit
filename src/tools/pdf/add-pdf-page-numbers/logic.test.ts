import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  addPageNumbers,
  countPages,
  fillTemplate,
  formatNumber,
  pagesToNumber,
  planStamps,
} from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const defaults: Options = {
  template: '{n}',
  position: 'bottom-center',
  style: 'arabic',
  start: 1,
  select: 'all',
  pages: '2-',
  size: 11,
  font: 'sans',
  color: '#000000',
  margin: 12,
};

async function makePdf(count: number) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < count; page += 1) pdf.addPage([595, 842]).drawText('x');
  return pdf.save();
}

/** Every string drawn with Tj on each page of a saved PDF, decoded from hex. */
async function drawnText(data: Uint8Array): Promise<string[][]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray() : [];
    const text = streams
      .map((ref) => pdf.context.lookup(ref))
      .map((stream) =>
        stream instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')
          : '',
      )
      .join('\n');
    return [...text.matchAll(/<([0-9A-F]*)> Tj/g)].map((match) =>
      Buffer.from(match[1] ?? '', 'hex').toString('latin1'),
    );
  });
}

describe('formatNumber', () => {
  it('writes Arabic and Roman numerals', () => {
    expect(formatNumber(0, 'arabic')).toBe('0');
    expect(formatNumber(42, 'arabic')).toBe('42');
    expect(formatNumber(4, 'roman-lower')).toBe('iv');
    expect(formatNumber(1994, 'roman-upper')).toBe('MCMXCIV');
    expect(formatNumber(3999, 'roman-upper')).toBe('MMMCMXCIX');
    expect(formatNumber(1, 'roman-lower')).toBe('i');
  });

  it('refuses Roman numerals outside 1 to 3999', () => {
    expect(() => formatNumber(0, 'roman-lower')).toThrow('Roman numerals run from 1 to 3999.');
    expect(() => formatNumber(4000, 'roman-upper')).toThrow('Roman numerals run from 1 to 3999.');
  });
});

describe('fillTemplate', () => {
  it('fills {n} and {total}, forgiving case and spaces', () => {
    expect(fillTemplate('Page {n} of {total}', '3', '10')).toBe('Page 3 of 10');
    expect(fillTemplate('– { N } –', '7', '9')).toBe('– 7 –');
    expect(fillTemplate('{n}/{TOTAL} {n}', '2', '5')).toBe('2/5 2');
  });

  it('keeps any script and stray braces', () => {
    expect(fillTemplate('第 {n} 页，共 {total} 页', '1', '2')).toBe('第 1 页，共 2 页');
    expect(fillTemplate('{ {n} }', '4', '4')).toBe('{ 4 }');
    expect(fillTemplate('{n} 👍', '1', '1')).toBe('1 👍');
  });

  it('refuses an empty format, a missing {n} and unknown placeholders', () => {
    expect(() => fillTemplate('  ', '1', '1')).toThrow('Enter a format for the page numbers.');
    expect(() => fillTemplate('Page {total}', '1', '1')).toThrow(
      'Put {n} in the format where the page number goes.',
    );
    expect(() => fillTemplate('Page {page}', '1', '1')).toThrow(
      '“{page}” is not something this tool can fill in.',
    );
  });
});

describe('pagesToNumber', () => {
  it('chooses all, all but the first, or a typed list', () => {
    expect(pagesToNumber(defaults, 3)).toEqual([0, 1, 2]);
    expect(pagesToNumber({ ...defaults, select: 'skip-first' }, 3)).toEqual([1, 2]);
    expect(pagesToNumber({ ...defaults, select: 'list', pages: '5-4, 1, 1' }, 6)).toEqual([
      0, 3, 4,
    ]);
  });

  it('explains a one-page file with the first skipped, and bad lists', () => {
    expect(() => pagesToNumber({ ...defaults, select: 'skip-first' }, 1)).toThrow(
      'This PDF has only one page',
    );
    expect(() => pagesToNumber({ ...defaults, select: 'list', pages: '9' }, 3)).toThrow();
  });
});

describe('planStamps', () => {
  it('counts across the chosen pages from the first number', () => {
    const stamps = planStamps(
      { ...defaults, template: 'Page {n} of {total}', select: 'skip-first' },
      10,
    );
    expect(stamps).toHaveLength(9);
    expect(stamps[0]).toMatchObject({ index: 1, text: 'Page 1 of 9' });
    expect(stamps[8]).toMatchObject({ index: 9, text: 'Page 9 of 9' });
  });

  it('passes position, size, font, colour and margin through', () => {
    const [stamp] = planStamps(
      {
        ...defaults,
        position: 'top-right',
        size: 20,
        font: 'mono',
        color: '#ff0000',
        margin: 25.4,
        start: 0,
      },
      1,
    );
    expect(stamp).toEqual({
      index: 0,
      text: '0',
      position: 'top-right',
      size: 20,
      font: 'mono',
      color: { r: 1, g: 0, b: 0 },
      margin: 72,
    });
  });

  it('writes Roman front matter and checks the first number', () => {
    expect(planStamps({ ...defaults, style: 'roman-lower' }, 4).map((stamp) => stamp.text)).toEqual(
      ['i', 'ii', 'iii', 'iv'],
    );
    expect(() => planStamps({ ...defaults, start: 1.5 }, 2)).toThrow(
      'The first number must be a whole number from 0 to 99999.',
    );
    expect(() => planStamps({ ...defaults, start: -1 }, 2)).toThrow('whole number');
    expect(() => planStamps({ ...defaults, style: 'roman-upper', start: 3999 }, 2)).toThrow(
      'Roman numerals',
    );
  });

  it('plans twenty thousand pages', () => {
    const stamps = planStamps({ ...defaults, start: 99_999 }, 20_000);
    expect(stamps.at(-1)?.text).toBe('119998');
  });
});

describe('addPageNumbers', () => {
  it('draws the numbers as text on the chosen pages', async () => {
    const output = await addPageNumbers(await makePdf(3), 'Report.pdf', {
      ...defaults,
      template: 'Page {n} of {total}',
      select: 'list',
      pages: '2-3',
    });
    expect(output).toMatchObject({ name: 'Report-numbered.pdf', numbered: 2, imageRuns: 0 });
    expect(await drawnText(output.data)).toEqual([
      ['x'],
      ['x', 'Page 1 of 2'],
      ['x', 'Page 2 of 2'],
    ]);
  });

  it('needs a rasterizer for scripts the PDF fonts lack', async () => {
    await expect(
      addPageNumbers(await makePdf(1), 'a.pdf', { ...defaults, template: 'Σελίδα {n}' }),
    ).rejects.toThrow('This text has characters the built-in PDF fonts cannot draw.');
  });

  it('refuses what is not a PDF and stops when cancelled', async () => {
    await expect(addPageNumbers(new Uint8Array(4), 'x.pdf', defaults)).rejects.toThrow(
      'could not be read',
    );
    const controller = new AbortController();
    controller.abort();
    await expect(
      addPageNumbers(await makePdf(2), 'a.pdf', defaults, { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(2))).toBe(2);
  });

  it('numbers blank pages and pages that share one content array', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    const first = pdf.addPage([300, 400]);
    first.drawText('x');
    const second = pdf.addPage([300, 400]);
    const shared = pdf.context.register(first.node.Contents() as PDFArray);
    first.node.set(PDFName.of('Contents'), shared);
    second.node.set(PDFName.of('Contents'), shared);
    const output = await addPageNumbers(await pdf.save(), 'a.pdf', defaults);
    expect(await drawnText(output.data)).toEqual([['1'], ['x', '2'], ['x', '3']]);
  });

  it('keeps a huge start and a long format', async () => {
    const output = await addPageNumbers(await makePdf(2), 'a.pdf', {
      ...defaults,
      start: 99_999,
      template: `{total}/{n} ${'é'.repeat(100)}`,
    });
    expect((await drawnText(output.data)).map((page) => page[1])).toEqual([
      `100000/99999 ${'é'.repeat(100)}`,
      `100000/100000 ${'é'.repeat(100)}`,
    ]);
  });
});
