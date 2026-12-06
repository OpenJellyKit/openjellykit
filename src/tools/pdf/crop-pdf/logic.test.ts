import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  amountSides,
  commonTrims,
  contentBounds,
  cropPdf,
  pageTrims,
  paddingPoints,
  planCrop,
  scanScale,
  trimsFromBounds,
} from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  mode: 'amounts',
  unit: 'pt',
  padding: 0,
  same: true,
  tolerance: 16,
  top: 10,
  right: 20,
  bottom: 30,
  left: 40,
  ...overrides,
});

const sides = { top: 10, right: 20, bottom: 30, left: 40 };
const zero = { top: 0, right: 0, bottom: 0, left: 0 };

/** A white RGBA image with the given pixels set to a colour. */
function image(width: number, height: number, ink: [number, number, number[]][] = []) {
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x, y, rgb] of ink) pixels.set([...rgb, 255], (y * width + x) * 4);
  return pixels;
}

const geometry = (rotation = 0) => {
  const box = { x: 0, y: 0, width: 200, height: 100 };
  return { media: box, visible: box, rotation };
};

async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 100]);
  pdf.addPage([200, 100]).setRotation(degrees(90));
  pdf.setTitle('Ελληνικά');
  return pdf.save();
}

describe('amountSides', () => {
  it('converts the typed amounts to points', () => {
    expect(amountSides(options())).toEqual(sides);
    expect(amountSides(options({ unit: 'in', top: 1, right: 0, bottom: 0, left: 0 }))).toEqual({
      ...zero,
      top: 72,
    });
  });

  it('refuses nothing to trim, negatives and non-numbers', () => {
    expect(() => amountSides(options({ top: 0, right: 0, bottom: 0, left: 0 }))).toThrow(
      'Enter an amount to trim from at least one side.',
    );
    expect(() => amountSides(options({ top: -2 }))).toThrow('Top cannot be negative.');
    expect(() => amountSides(options({ right: Number.NaN }))).toThrow('Right must be a number.');
    expect(() => paddingPoints(options({ padding: -1 }))).toThrow(
      'Space to keep around the content cannot be negative.',
    );
    expect(paddingPoints(options({ unit: 'mm', padding: 25.4 }))).toBeCloseTo(72, 10);
  });
});

describe('scanScale', () => {
  it('makes the longer side 1000 pixels', () => {
    expect(scanScale({ width: 500, height: 250 })).toBe(2);
    expect(scanScale({ width: 612, height: 792 }) * 792).toBeCloseTo(1000, 10);
  });
});

describe('contentBounds', () => {
  it('finds the rectangle around every non-blank pixel', () => {
    const pixels = image(10, 8, [
      [2, 3, [0, 0, 0]],
      [7, 5, [200, 30, 30]],
    ]);
    expect(contentBounds(pixels, 10, 8, 16)).toEqual({ left: 2, top: 3, right: 8, bottom: 6 });
  });

  it('includes the first and last row and column', () => {
    const pixels = image(4, 3, [
      [0, 0, [0, 0, 0]],
      [3, 2, [0, 0, 0]],
    ]);
    expect(contentBounds(pixels, 4, 3, 0)).toEqual({ left: 0, top: 0, right: 4, bottom: 3 });
  });

  it('treats near-white as blank within the tolerance', () => {
    const pixels = image(5, 5, [
      [1, 1, [250, 250, 250]],
      [3, 3, [0, 0, 0]],
    ]);
    expect(contentBounds(pixels, 5, 5, 16)).toEqual({ left: 3, top: 3, right: 4, bottom: 4 });
    expect(contentBounds(pixels, 5, 5, 0)).toEqual({ left: 1, top: 1, right: 4, bottom: 4 });
  });

  it('notices a single coloured channel', () => {
    expect(contentBounds(image(3, 3, [[1, 1, [255, 255, 0]]]), 3, 3, 16)).toEqual({
      left: 1,
      top: 1,
      right: 2,
      bottom: 2,
    });
  });

  it('returns null for a blank page, and refuses a short buffer', () => {
    expect(contentBounds(image(20, 20), 20, 20, 16)).toBeNull();
    expect(() => contentBounds(new Uint8ClampedArray(3), 1, 1, 0)).toThrow(RangeError);
  });

  it('scans a full-size render quickly', () => {
    const pixels = image(1000, 1294, [[500, 600, [0, 0, 0]]]);
    const started = performance.now();
    expect(contentBounds(pixels, 1000, 1294, 16)).toEqual({
      left: 500,
      top: 600,
      right: 501,
      bottom: 601,
    });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('trimsFromBounds', () => {
  const pixels = { width: 100, height: 50 };
  const shown = { width: 200, height: 100 };

  it('converts pixel margins to points, less the padding', () => {
    const bounds = { left: 10, top: 5, right: 90, bottom: 40 };
    expect(trimsFromBounds(bounds, pixels, shown, 0)).toEqual({
      left: 20,
      right: 20,
      top: 10,
      bottom: 20,
    });
    expect(trimsFromBounds(bounds, pixels, shown, 15)).toEqual({
      left: 5,
      right: 5,
      top: 0,
      bottom: 5,
    });
  });

  it('never trims a blank page or a negative amount', () => {
    expect(trimsFromBounds(null, pixels, shown, 0)).toEqual(zero);
    expect(trimsFromBounds({ left: 0, top: 0, right: 100, bottom: 50 }, pixels, shown, 3)).toEqual(
      zero,
    );
  });
});

describe('commonTrims', () => {
  it('keeps on each side only what is blank on every page, ignoring blank pages', () => {
    expect(
      commonTrims([
        { top: 10, right: 5, bottom: 30, left: 8 },
        null,
        { top: 4, right: 9, bottom: 40, left: 8 },
      ]),
    ).toEqual({ top: 4, right: 5, bottom: 30, left: 8 });
    expect(commonTrims([null, null])).toBeNull();
    expect(commonTrims([])).toBeNull();
  });
});

describe('pageTrims', () => {
  it('uses the same amounts on every page', () => {
    expect(pageTrims(options(), 2, null)).toEqual([sides, sides]);
  });

  it('uses each page’s content, or the common crop', () => {
    const found = [sides, null, { top: 1, right: 2, bottom: 3, left: 4 }];
    expect(pageTrims(options({ mode: 'auto', same: false }), 3, found)).toEqual([
      sides,
      zero,
      { top: 1, right: 2, bottom: 3, left: 4 },
    ]);
    const common = { top: 1, right: 2, bottom: 3, left: 4 };
    expect(pageTrims(options({ mode: 'auto' }), 3, found)).toEqual([common, common, common]);
  });

  it('refuses when every page is blank or the count does not match', () => {
    expect(() => pageTrims(options({ mode: 'auto' }), 2, [null, null])).toThrow(
      'No content was found on any page, so there is nothing to crop to.',
    );
    expect(() => pageTrims(options({ mode: 'auto' }), 2, [sides])).toThrow(
      'The detected content does not match the pages of this PDF.',
    );
    expect(() => pageTrims(options({ mode: 'auto' }), 2, null)).toThrow('does not match');
  });
});

describe('planCrop', () => {
  it('moves each side in by its amount', () => {
    expect(planCrop(geometry(), sides, 1)).toEqual({ x: 40, y: 30, width: 140, height: 60 });
  });

  it('reads sides as seen on a turned page', () => {
    // Turned 90 degrees: the screen's top is the page's own left edge.
    expect(planCrop(geometry(90), { ...zero, top: 50 }, 1)).toEqual({
      x: 50,
      y: 0,
      width: 150,
      height: 100,
    });
    expect(planCrop(geometry(270), { ...zero, top: 50 }, 1)).toEqual({
      x: 0,
      y: 0,
      width: 150,
      height: 100,
    });
  });

  it('refuses a crop that leaves nothing or almost nothing, naming the page', () => {
    expect(() => planCrop(geometry(), { ...zero, top: 60, bottom: 40 }, 7)).toThrow(
      'Cropping page 7 by that much would leave nothing.',
    );
    expect(() => planCrop(geometry(), { ...zero, left: 199 }, 2)).toThrow(
      'Cropping page 2 by that much would leave nothing.',
    );
  });
});

describe('cropPdf', () => {
  it('sets the crop box and keeps the media box, title and rotation', async () => {
    const output = await cropPdf(await makePdf(), 'Plan.pdf', options(), null);
    expect(output.name).toBe('Plan-cropped.pdf');
    const document = await PDFDocument.load(output.data);
    expect(document.getTitle()).toBe('Ελληνικά');
    const first = document.getPage(0);
    expect(first.getCropBox()).toEqual({ x: 40, y: 30, width: 140, height: 60 });
    expect(first.getMediaBox()).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    const turned = document.getPage(1);
    expect(turned.getRotation().angle).toBe(90);
    // Screen top 10 → own left, right 20 → top, bottom 30 → right, left 40 → bottom.
    expect(turned.getCropBox()).toEqual({ x: 10, y: 40, width: 160, height: 40 });
  });

  it('leaves pages with nothing to trim untouched', async () => {
    const output = await cropPdf(await makePdf(), 'a.pdf', options({ mode: 'auto', same: false }), [
      sides,
      null,
    ]);
    const document = await PDFDocument.load(output.data);
    expect(document.getPage(1).getCropBox()).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      cropPdf(await makePdf(), 'a.pdf', options(), null, { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(cropPdf(new Uint8Array(0), 'x.pdf', options(), null)).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });
});
