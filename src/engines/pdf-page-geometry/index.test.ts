import {
  PDFArray,
  PDFContentStream,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
  degrees,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_PAGE_SIDE,
  checkLength,
  checkPageSize,
  displayedSize,
  fitInside,
  insetBox,
  intersectBoxes,
  normalizeBox,
  pointsToMm,
  readGeometry,
  reshapePage,
  setCropBox,
  toPoints,
  unrotateSides,
} from './index';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const sides = { top: 1, right: 2, bottom: 3, left: 4 };

/** The page's content streams, decoded and joined as text. */
function contentText(page: PDFPage): string {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return streams
    .map((ref) => page.doc.context.lookup(ref))
    .map((stream) =>
      stream instanceof PDFRawStream
        ? decodePDFRawStream(stream).decode()
        : stream instanceof PDFContentStream
          ? stream.getUnencodedContents()
          : new Uint8Array(),
    )
    .map((bytes) => new TextDecoder().decode(bytes))
    .join('\n');
}

async function withLink(): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([200, 100]);
  page.drawRectangle({ x: 10, y: 10, width: 20, height: 20 });
  const link = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [10, 10, 30, 30],
    QuadPoints: [10, 30, 30, 30, 10, 10, 30, 10],
    RD: [1, 1, 1, 1],
  });
  page.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(link)]));
  return PDFDocument.load(await pdf.save());
}

const numbers = (array: unknown) => (array instanceof PDFArray ? array.asArray().map(String) : []);

describe('units and checks', () => {
  it('converts lengths to points', () => {
    expect(toPoints(25.4, 'mm')).toBeCloseTo(72, 10);
    expect(toPoints(210, 'mm')).toBeCloseTo(595.2756, 3);
    expect(toPoints(8.5, 'in')).toBe(612);
    expect(toPoints(10, 'pt')).toBe(10);
    expect(pointsToMm(595.2756)).toBe(210);
  });

  it('refuses lengths that are not numbers or are negative, naming them', () => {
    expect(checkLength(0, 'Top')).toBe(0);
    expect(() => checkLength(Number.NaN, 'Top')).toThrow('Top must be a number.');
    expect(() => checkLength(Infinity, 'Width')).toThrow('Width must be a number.');
    expect(() => checkLength(-1, 'Left')).toThrow('Left cannot be negative.');
  });

  it('refuses pages larger than PDF allows or too small to keep', () => {
    expect(() => checkPageSize({ width: MAX_PAGE_SIDE, height: 3 })).not.toThrow();
    expect(() => checkPageSize({ width: MAX_PAGE_SIDE + 1, height: 100 })).toThrow(
      'A page would be 5080.4 × 35.3 mm, larger than a PDF page can be.',
    );
    expect(() => checkPageSize({ width: 2, height: 100 })).toThrow(
      'A page would be 0.7 × 35.3 mm, too small to keep.',
    );
    expect(() => checkPageSize({ width: Number.NaN, height: 100 })).toThrow('too small');
  });
});

describe('boxes', () => {
  it('normalises boxes written from any corner', () => {
    expect(normalizeBox({ x: 100, y: 50, width: -100, height: -50 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
  });

  it('intersects boxes, or says they do not meet', () => {
    const a = { x: 0, y: 0, width: 100, height: 100 };
    expect(intersectBoxes(a, { x: 50, y: -10, width: 100, height: 30 })).toEqual({
      x: 50,
      y: 0,
      width: 50,
      height: 20,
    });
    expect(intersectBoxes(a, { x: 100, y: 0, width: 10, height: 10 })).toBeNull();
  });

  it('insets by sides, outsets with negatives, and refuses to leave nothing', () => {
    const box = { x: 10, y: 20, width: 100, height: 50 };
    expect(insetBox(box, sides)).toEqual({ x: 14, y: 23, width: 94, height: 46 });
    expect(insetBox(box, { top: -5, right: -5, bottom: -5, left: -5 })).toEqual({
      x: 5,
      y: 15,
      width: 110,
      height: 60,
    });
    expect(insetBox(box, { top: 25, right: 0, bottom: 25, left: 0 })).toBeNull();
    expect(insetBox(box, { top: 0, right: 60, bottom: 0, left: 60 })).toBeNull();
  });
});

describe('rotation', () => {
  it('swaps width and height on quarter turns', () => {
    expect(displayedSize({ width: 2, height: 1 }, 0)).toEqual({ width: 2, height: 1 });
    expect(displayedSize({ width: 2, height: 1 }, 90)).toEqual({ width: 1, height: 2 });
    expect(displayedSize({ width: 2, height: 1 }, 180)).toEqual({ width: 2, height: 1 });
    expect(displayedSize({ width: 2, height: 1 }, -90)).toEqual({ width: 1, height: 2 });
  });

  it('maps sides seen on a turned page to the page’s own sides', () => {
    expect(unrotateSides(sides, 0)).toEqual(sides);
    // Turned clockwise: the page's left edge shows at the top.
    expect(unrotateSides(sides, 90)).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(unrotateSides(sides, 180)).toEqual({ bottom: 1, left: 2, top: 3, right: 4 });
    expect(unrotateSides(sides, 270)).toEqual({ right: 1, bottom: 2, left: 3, top: 4 });
    expect(unrotateSides(sides, 450)).toEqual(unrotateSides(sides, 90));
  });

  it('four quarter turns of the mapping come back to the start', () => {
    let current = sides;
    for (let turn = 0; turn < 4; turn += 1) current = unrotateSides(current, 90);
    expect(current).toEqual(sides);
  });
});

describe('fitInside', () => {
  it('fits Letter into A4 by width, centred vertically', () => {
    const placement = fitInside({ width: 612, height: 792 }, { width: 595.28, height: 841.89 });
    expect(placement.scale).toBeCloseTo(595.28 / 612, 10);
    expect(placement.x).toBeCloseTo(0, 10);
    expect(placement.y).toBeCloseTo((841.89 - 792 * (595.28 / 612)) / 2, 10);
  });

  it('enlarges small content unless told not to, then only centres it', () => {
    expect(fitInside({ width: 100, height: 100 }, { width: 400, height: 200 })).toEqual({
      scale: 2,
      x: 100,
      y: 0,
    });
    expect(
      fitInside({ width: 100, height: 100 }, { width: 400, height: 200 }, { enlarge: false }),
    ).toEqual({ scale: 1, x: 150, y: 50 });
  });

  it('keeps the same size exactly', () => {
    expect(fitInside({ width: 612, height: 792 }, { width: 612, height: 792 })).toEqual({
      scale: 1,
      x: 0,
      y: 0,
    });
  });
});

describe('readGeometry', () => {
  it('reads the media box, the visible crop and the rotation', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([200, 100]);
    page.setCropBox(-10, 50, 100, 100);
    page.setRotation(degrees(-90));
    expect(readGeometry(page)).toEqual({
      media: { x: 0, y: 0, width: 200, height: 100 },
      visible: { x: 0, y: 50, width: 90, height: 50 },
      rotation: 270,
    });
  });

  it('falls back to the media box when the crop box lies outside it', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([200, 100]);
    page.setCropBox(500, 500, 10, 10);
    expect(readGeometry(page).visible).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });
});

describe('setCropBox', () => {
  it('sets the crop box and removes printer boxes', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([200, 100]);
    page.setTrimBox(0, 0, 200, 100);
    page.setBleedBox(0, 0, 200, 100);
    await setCropBox(page, { x: 10, y: 20, width: 30, height: 40 });
    const reloaded = (await PDFDocument.load(await pdf.save())).getPage(0);
    expect(reloaded.getCropBox()).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    expect(reloaded.getMediaBox()).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(reloaded.node.get(PDFName.of('TrimBox'))).toBeUndefined();
    expect(reloaded.node.get(PDFName.of('BleedBox'))).toBeUndefined();
  });
});

describe('reshapePage', () => {
  it('clips, scales and moves content and annotations, then sets the boxes', async () => {
    const pdf = await withLink();
    const page = pdf.getPage(0);
    page.setTrimBox(0, 0, 200, 100);
    await reshapePage(page, {
      box: { x: 0, y: 0, width: 400, height: 400 },
      clip: { x: 0, y: 0, width: 200, height: 100 },
      transform: { scale: 2, dx: 0, dy: 100 },
    });
    const reloaded = (await PDFDocument.load(await pdf.save())).getPage(0);
    expect(reloaded.getMediaBox()).toEqual({ x: 0, y: 0, width: 400, height: 400 });
    expect(reloaded.getCropBox()).toEqual({ x: 0, y: 0, width: 400, height: 400 });
    expect(reloaded.node.get(PDFName.of('TrimBox'))).toBeUndefined();
    const text = contentText(reloaded);
    expect(text).toMatch(/q\s+2 0 0 2 0 100 cm\s+0 0 200 100 re\s+W\s+n/);
    expect(text.trim().endsWith('Q')).toBe(true);
    // The original drawing is still there, untouched, inside the wrapper.
    expect(text).toContain('re');
    const annot = reloaded.node.Annots()?.lookup(0);
    expect(annot).toBeDefined();
    const dict = annot as unknown as { lookup: (name: PDFName) => unknown };
    expect(numbers(dict.lookup(PDFName.of('Rect')))).toEqual(['20', '120', '60', '160']);
    expect(numbers(dict.lookup(PDFName.of('QuadPoints')))).toEqual([
      '20',
      '160',
      '60',
      '160',
      '20',
      '120',
      '60',
      '120',
    ]);
    expect(numbers(dict.lookup(PDFName.of('RD')))).toEqual(['2', '2', '2', '2']);
  });

  it('only clips when there is no transform, leaving annotations in place', async () => {
    const pdf = await withLink();
    const page = pdf.getPage(0);
    await reshapePage(page, {
      box: { x: -20, y: -10, width: 240, height: 120 },
      clip: { x: 0, y: 0, width: 200, height: 100 },
    });
    const text = contentText(page);
    expect(text).not.toContain(' cm\n0 0 200 100 re');
    expect(text).toMatch(/q\s+0 0 200 100 re\s+W\s+n/);
    const annot = page.node.Annots()?.lookup(0) as unknown as {
      lookup: (name: PDFName) => unknown;
    };
    expect(numbers(annot.lookup(PDFName.of('Rect')))).toEqual(['10', '10', '30', '30']);
    expect(page.getMediaBox()).toEqual({ x: -20, y: -10, width: 240, height: 120 });
  });

  it('wraps each page once when pages share one indirect contents array', async () => {
    const pdf = await PDFDocument.create();
    const first = pdf.addPage([100, 100]);
    first.drawRectangle({ x: 10, y: 10, width: 20, height: 20 });
    first.node.normalize();
    const contents = first.node.Contents();
    if (!(contents instanceof PDFArray)) throw new Error('Expected a contents array.');
    const shared = pdf.context.register(contents);
    first.node.set(PDFName.of('Contents'), shared);
    const second = pdf.addPage([100, 100]);
    second.node.set(PDFName.of('Contents'), shared);
    for (const page of [first, second]) {
      await reshapePage(page, {
        box: { x: 0, y: 0, width: 50, height: 50 },
        clip: { x: 0, y: 0, width: 100, height: 100 },
        transform: { scale: 0.5, dx: 0, dy: 0 },
      });
    }
    const reloaded = await PDFDocument.load(await pdf.save());
    for (const page of reloaded.getPages()) {
      expect(contentText(page).match(/0.5 0 0 0.5 0 0 cm/g)).toHaveLength(1);
    }
  });

  it('copes with a page that has no content at all', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([100, 100]);
    page.node.delete(PDFName.of('Contents'));
    await reshapePage(page, {
      box: { x: 0, y: 0, width: 50, height: 50 },
      clip: { x: 0, y: 0, width: 100, height: 100 },
      transform: { scale: 0.5, dx: 0, dy: 0 },
    });
    const reloaded = await PDFDocument.load(await pdf.save());
    expect(reloaded.getPage(0).getSize()).toEqual({ width: 50, height: 50 });
  });
});
