import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { orientPaper, paperSize, planPage, resizePdf } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  size: 'a4',
  unit: 'mm',
  width: 210,
  height: 297,
  orientation: 'match',
  enlarge: true,
  ...overrides,
});

const A4 = { width: 595.2756, height: 841.8898 };

/** Letter portrait, a landscape page, a page turned 90 degrees, and a small cropped page. */
async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]).drawText('Grüße', { x: 50, y: 700 });
  pdf.addPage([792, 612]);
  pdf.addPage([612, 792]).setRotation(degrees(90));
  const small = pdf.addPage([400, 400]);
  small.setCropBox(100, 100, 100, 50);
  small.setTrimBox(100, 100, 100, 50);
  pdf.setTitle('Résumé');
  return pdf.save();
}

async function pages(data: Uint8Array) {
  const document = await PDFDocument.load(data);
  return {
    title: document.getTitle(),
    pages: document.getPages().map((page) => ({
      width: Math.round(page.getWidth() * 100) / 100,
      height: Math.round(page.getHeight() * 100) / 100,
      rotation: page.getRotation().angle,
    })),
  };
}

describe('paperSize', () => {
  it('knows the standard sizes in points', () => {
    const a4 = paperSize(options());
    expect(a4.width).toBeCloseTo(A4.width, 3);
    expect(a4.height).toBeCloseTo(A4.height, 3);
    expect(paperSize(options({ size: 'letter' }))).toEqual({ width: 612, height: 792 });
    expect(paperSize(options({ size: 'legal' }))).toEqual({ width: 612, height: 1008 });
    expect(paperSize(options({ size: 'a3' })).width).toBeCloseTo(841.89, 2);
    expect(paperSize(options({ size: 'a5' })).height).toBeCloseTo(595.28, 2);
  });

  it('reads a custom size in millimetres or inches', () => {
    expect(paperSize(options({ size: 'custom', unit: 'in', width: 4, height: 6 }))).toEqual({
      width: 288,
      height: 432,
    });
    expect(paperSize(options({ size: 'custom', width: 25.4, height: 50.8 })).height).toBeCloseTo(
      144,
      10,
    );
  });

  it('ignores the custom fields unless custom is chosen', () => {
    expect(paperSize(options({ width: Number.NaN })).width).toBeCloseTo(A4.width, 3);
  });

  it('refuses a custom size that is not a number, negative, too small or too large', () => {
    expect(() => paperSize(options({ size: 'custom', width: Number.NaN }))).toThrow(
      'Width must be a number.',
    );
    expect(() => paperSize(options({ size: 'custom', height: -5 }))).toThrow(
      'Height cannot be negative.',
    );
    expect(() => paperSize(options({ size: 'custom', width: 0.5 }))).toThrow('too small to keep');
    expect(() => paperSize(options({ size: 'custom', unit: 'in', width: 201 }))).toThrow(
      'larger than a PDF page can be',
    );
    expect(() =>
      paperSize(options({ size: 'custom', unit: 'in', width: 200, height: 10 })),
    ).not.toThrow();
  });
});

describe('orientPaper', () => {
  const paper = { width: 100, height: 200 };
  it('follows each page, or forces one orientation', () => {
    expect(orientPaper(paper, { width: 3, height: 2 }, 'match')).toEqual({
      width: 200,
      height: 100,
    });
    expect(orientPaper(paper, { width: 2, height: 3 }, 'match')).toEqual({
      width: 100,
      height: 200,
    });
    expect(orientPaper(paper, { width: 2, height: 2 }, 'match')).toEqual({
      width: 100,
      height: 200,
    });
    expect(orientPaper(paper, { width: 3, height: 2 }, 'portrait')).toEqual({
      width: 100,
      height: 200,
    });
    expect(orientPaper(paper, { width: 2, height: 3 }, 'landscape')).toEqual({
      width: 200,
      height: 100,
    });
  });
});

describe('planPage', () => {
  it('shrinks Letter onto A4 by width and centres it vertically', () => {
    const visible = { x: 0, y: 0, width: 612, height: 792 };
    const plan = planPage({ media: visible, visible, rotation: 0 }, A4, options());
    const scale = A4.width / 612;
    expect(plan.box).toEqual({ x: 0, y: 0, ...A4 });
    expect(plan.clip).toEqual(visible);
    expect(plan.transform.scale).toBeCloseTo(scale, 10);
    expect(plan.transform.dx).toBeCloseTo(0, 10);
    expect(plan.transform.dy).toBeCloseTo((A4.height - 792 * scale) / 2, 10);
  });

  it('moves an offset crop box to the paper’s origin', () => {
    const visible = { x: 100, y: 100, width: 100, height: 50 };
    const plan = planPage(
      { media: { x: 0, y: 0, width: 400, height: 400 }, visible, rotation: 0 },
      { width: 400, height: 200 },
      options(),
    );
    expect(plan.transform).toEqual({ scale: 4, dx: -400, dy: -400 });
    // The crop box's corners land on the paper's corners.
    expect(4 * 100 - 400).toBe(0);
    expect(4 * 200 - 400).toBe(plan.box.width);
  });

  it('keeps small pages at their size when enlarging is off', () => {
    const visible = { x: 0, y: 0, width: 100, height: 100 };
    const plan = planPage(
      { media: visible, visible, rotation: 0 },
      { width: 300, height: 500 },
      {
        orientation: 'portrait',
        enlarge: false,
      },
    );
    expect(plan.transform).toEqual({ scale: 1, dx: 100, dy: 200 });
  });

  it('gives a page turned 90 degrees landscape paper in its own space when it shows portrait', () => {
    // Stored 792 wide, shown 612 x 792 portrait: the paper is portrait as shown, so its
    // own media box must be landscape.
    const visible = { x: 0, y: 0, width: 792, height: 612 };
    const plan = planPage({ media: visible, visible, rotation: 90 }, A4, options());
    expect(plan.box.width).toBeCloseTo(A4.height, 3);
    expect(plan.box.height).toBeCloseTo(A4.width, 3);
  });
});

describe('resizePdf', () => {
  it('puts every page on A4 in its own orientation, keeping rotation and title', async () => {
    const output = await resizePdf(await makePdf(), 'cv.pdf', options());
    expect(output.name).toBe('cv-resized.pdf');
    expect(output.pages).toBe(4);
    expect(await pages(output.data)).toEqual({
      title: 'Résumé',
      pages: [
        { width: 595.28, height: 841.89, rotation: 0 },
        { width: 841.89, height: 595.28, rotation: 0 },
        { width: 595.28, height: 841.89, rotation: 90 },
        // The 100 x 50 crop is landscape, so it gets landscape A4.
        { width: 841.89, height: 595.28, rotation: 0 },
      ],
    });
  });

  it('forces one orientation for every page', async () => {
    const output = await resizePdf(
      await makePdf(),
      'a.pdf',
      options({ size: 'letter', orientation: 'portrait' }),
    );
    const sizes = (await pages(output.data)).pages.map((page) =>
      page.rotation === 90 ? [page.height, page.width] : [page.width, page.height],
    );
    expect(sizes).toEqual([
      [612, 792],
      [612, 792],
      [612, 792],
      [612, 792],
    ]);
  });

  it('removes the old trim box and sets the crop box to the new page', async () => {
    const output = await resizePdf(await makePdf(), 'a.pdf', options());
    const page = (await PDFDocument.load(output.data)).getPage(3);
    expect(page.node.get(PDFName.of('TrimBox'))).toBeUndefined();
    expect(page.getCropBox()).toEqual(page.getMediaBox());
  });

  it('handles a large document', async () => {
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 500; index += 1) pdf.addPage([300 + index, 400]);
    const output = await resizePdf(
      await pdf.save(),
      'big.pdf',
      options({ orientation: 'portrait' }),
    );
    expect(output.pages).toBe(500);
    const reloaded = await PDFDocument.load(output.data);
    expect(reloaded.getPage(499).getWidth()).toBeCloseTo(A4.width, 3);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      resizePdf(await makePdf(), 'a.pdf', options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(resizePdf(new Uint8Array([1, 2, 3]), 'x.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });
});
