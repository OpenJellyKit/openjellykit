import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { halfBox, isWide, planPages, splitSpreads } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  order: 'ltr',
  which: 'wide',
  cut: 50,
  ...overrides,
});

const geometry = (width: number, height: number, rotation = 0, x = 0, y = 0) => {
  const box = { x, y, width, height };
  return { media: box, visible: box, rotation };
};

/** A cover (portrait), two spreads (one stored turned) and a back page. */
async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Скан 📖');
  pdf.addPage([300, 400]).drawText('Cover', { x: 10, y: 10 });
  pdf.addPage([600, 400]).drawText('Spread', { x: 10, y: 10 });
  const turned = pdf.addPage([400, 600]);
  turned.setRotation(degrees(90));
  pdf.addPage([300, 400]);
  return pdf.save();
}

async function cropBoxes(data: Uint8Array) {
  return (await PDFDocument.load(data)).getPages().map((page) => {
    const { x, y, width, height } = page.getCropBox();
    return [x, y, width, height];
  });
}

describe('isWide', () => {
  it('judges the page as it is shown', () => {
    expect(isWide(geometry(600, 400))).toBe(true);
    expect(isWide(geometry(400, 600))).toBe(false);
    expect(isWide(geometry(400, 600, 90))).toBe(true);
    expect(isWide(geometry(600, 400, 270))).toBe(false);
    expect(isWide(geometry(500, 500))).toBe(false);
  });
});

describe('planPages', () => {
  const pages = [geometry(300, 400), geometry(600, 400), geometry(300, 400)];

  it('cuts only wide pages, left half first', () => {
    expect(planPages(pages, options())).toEqual([
      { index: 0, half: null },
      { index: 1, half: 'left' },
      { index: 1, half: 'right' },
      { index: 2, half: null },
    ]);
  });

  it('puts the right half first for right-to-left books', () => {
    expect(planPages(pages, options({ order: 'rtl' })).slice(1, 3)).toEqual([
      { index: 1, half: 'right' },
      { index: 1, half: 'left' },
    ]);
  });

  it('cuts every page when asked', () => {
    expect(planPages(pages, options({ which: 'all' }))).toHaveLength(6);
  });

  it('refuses a PDF with no wide page, and a cut out of range', () => {
    expect(() => planPages([geometry(300, 400)], options())).toThrow(
      'No page in this PDF is wider than it is tall, so there is no spread to cut.',
    );
    for (const cut of [9, 91, Number.NaN]) {
      expect(() => planPages(pages, options({ cut }))).toThrow(
        'The cut must be between 10% and 90% of the width.',
      );
    }
  });
});

describe('halfBox', () => {
  it('cuts an upright page down the middle', () => {
    expect(halfBox(geometry(600, 400), 'left', 50)).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 400,
    });
    expect(halfBox(geometry(600, 400, 0, 10, 20), 'right', 50)).toEqual({
      x: 310,
      y: 20,
      width: 300,
      height: 400,
    });
  });

  it('leaves no gap or overlap at the extreme cuts, on every rotation', () => {
    for (const rotation of [0, 90, 180, 270]) {
      for (const cut of [10, 33.3, 90]) {
        const page = geometry(rotation % 180 ? 400 : 600, rotation % 180 ? 600 : 400, rotation);
        const left = halfBox(page, 'left', cut);
        const right = halfBox(page, 'right', cut);
        expect(left.width * left.height + right.width * right.height).toBeCloseTo(240_000);
        const [shownLeft, shownRight] =
          rotation % 180 ? [left.height, right.height] : [left.width, right.width];
        expect(shownLeft).toBeCloseTo((600 * cut) / 100);
        expect(shownRight).toBeCloseTo(600 - (600 * cut) / 100);
      }
    }
  });

  it('moves the fold', () => {
    expect(halfBox(geometry(600, 400), 'left', 40).width).toBeCloseTo(240);
    expect(halfBox(geometry(600, 400), 'right', 40)).toMatchObject({ x: 240 });
  });

  it('cuts across the stored height of a page turned a quarter', () => {
    // Turned 90° clockwise, the page's own bottom edge is on the left of the screen.
    expect(halfBox(geometry(400, 600, 90), 'left', 25)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 150,
    });
    expect(halfBox(geometry(400, 600, 270), 'left', 25)).toEqual({
      x: 0,
      y: 450,
      width: 400,
      height: 150,
    });
  });

  it('swaps sides on a page turned upside down', () => {
    expect(halfBox(geometry(600, 400, 180), 'left', 50)).toMatchObject({ x: 300, width: 300 });
  });
});

describe('splitSpreads', () => {
  it('turns each spread into two pages and keeps other pages whole', async () => {
    const output = await splitSpreads(await makePdf(), 'Scan.PDF', options());
    expect(output).toMatchObject({ name: 'Scan-pages.pdf', pages: 6, spreads: 2 });
    expect(await cropBoxes(output.data)).toEqual([
      [0, 0, 300, 400],
      [0, 0, 300, 400],
      [300, 0, 300, 400],
      [0, 0, 400, 300],
      [0, 300, 400, 300],
      [0, 0, 300, 400],
    ]);
    const result = await PDFDocument.load(output.data);
    expect(result.getTitle()).toBe('Скан 📖');
    expect(result.getPage(3).getRotation().angle).toBe(90);
  });

  it('shares the spread’s content between its halves instead of copying it', async () => {
    const output = await splitSpreads(await makePdf(), 'scan.pdf', options());
    const pages = (await PDFDocument.load(output.data)).getPages();
    const contents = (index: number) => pages[index]?.node.get(PDFName.of('Contents'))?.toString();
    expect(contents(1)).toBe(contents(2));
    expect(pages[1]?.ref.toString()).not.toBe(pages[2]?.ref.toString());
  });

  it('keeps right-to-left order in the file', async () => {
    const output = await splitSpreads(await makePdf(), 'scan.pdf', options({ order: 'rtl' }));
    const boxes = await cropBoxes(output.data);
    expect(boxes[1]).toEqual([300, 0, 300, 400]);
    expect(boxes[2]).toEqual([0, 0, 300, 400]);
  });

  it('stops when cancelled, and refuses what is not a PDF', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      splitSpreads(await makePdf(), 'scan.pdf', options(), { signal: controller.signal }),
    ).rejects.toThrow();
    await expect(splitSpreads(new Uint8Array(10), 'x.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('handles a long document', async () => {
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 400; index += 1) pdf.addPage([842, 595]);
    const output = await splitSpreads(await pdf.save(), 'long.pdf', options());
    expect(output.pages).toBe(800);
  });
});
