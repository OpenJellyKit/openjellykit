import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { countPages, pagesToRotate, rotatePdf } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  angle: '90',
  select: 'all',
  pages: '1',
  ...overrides,
});

/** Mixed sizes, and page 2 already turned 90 degrees. */
async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]);
  pdf.addPage([842, 595]).setRotation(degrees(90));
  pdf.addPage([300, 300]);
  pdf.setTitle('Plan d’étage');
  return pdf.save();
}

async function facts(data: Uint8Array) {
  const document = await PDFDocument.load(data, { updateMetadata: false });
  return {
    title: document.getTitle(),
    pages: document.getPages().map((page) => [page.getWidth(), page.getRotation().angle]),
  };
}

describe('pagesToRotate', () => {
  it('chooses all, odd, even or a typed list, each page once and in order', () => {
    expect(pagesToRotate(options(), 4)).toEqual([0, 1, 2, 3]);
    expect(pagesToRotate(options({ select: 'odd' }), 4)).toEqual([0, 2]);
    expect(pagesToRotate(options({ select: 'even' }), 4)).toEqual([1, 3]);
    expect(pagesToRotate(options({ select: 'list', pages: '4, 2, 2-1' }), 4)).toEqual([0, 1, 3]);
  });

  it('ignores the typed list unless it is selected', () => {
    expect(pagesToRotate(options({ pages: 'junk' }), 2)).toEqual([0, 1]);
  });

  it('passes on the engine’s message for a bad list', () => {
    expect(() => pagesToRotate(options({ select: 'list', pages: '9' }), 3)).toThrow(
      '“9” goes past the end of the document.',
    );
    expect(() => pagesToRotate(options({ select: 'even' }), 1)).toThrow(
      '“even” matches no pages in this PDF.',
    );
  });
});

describe('rotatePdf', () => {
  it('turns every page clockwise on top of its existing rotation', async () => {
    const output = await rotatePdf(await makePdf(), 'plan.pdf', options());
    expect(output.name).toBe('plan-rotated.pdf');
    expect(output.rotated).toBe(3);
    expect(await facts(output.data)).toEqual({
      title: 'Plan d’étage',
      pages: [
        [612, 90],
        [842, 180],
        [300, 90],
      ],
    });
  });

  it('turns half way and anticlockwise', async () => {
    const half = await rotatePdf(await makePdf(), 'a.pdf', options({ angle: '180' }));
    expect((await facts(half.data)).pages.map(([, angle]) => angle)).toEqual([180, 270, 180]);
    const left = await rotatePdf(await makePdf(), 'a.pdf', options({ angle: '270' }));
    expect((await facts(left.data)).pages.map(([, angle]) => angle)).toEqual([270, 0, 270]);
  });

  it('turns only the chosen pages', async () => {
    const output = await rotatePdf(
      await makePdf(),
      'a.pdf',
      options({ select: 'list', pages: 'last' }),
    );
    expect(output.rotated).toBe(1);
    expect((await facts(output.data)).pages.map(([, angle]) => angle)).toEqual([0, 90, 90]);
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(rotatePdf(new Uint8Array(0), 'x.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf())).toBe(3);
  });
});
