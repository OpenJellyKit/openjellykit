import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { addMargins, marginSides, planPage } from './logic';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const options = (overrides: Partial<Options> = {}): Options => ({
  unit: 'pt',
  top: 10,
  right: 20,
  bottom: 30,
  left: 40,
  mirror: false,
  ...overrides,
});

const pts = { top: 10, right: 20, bottom: 30, left: 40 };
const page = (rotation = 0) => {
  const box = { x: 0, y: 0, width: 200, height: 100 };
  return { media: box, visible: box, rotation };
};

async function makePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 100]).drawText('Æble', { x: 5, y: 5 });
  pdf.addPage([200, 100]).setRotation(degrees(90));
  const cropped = pdf.addPage([400, 400]);
  cropped.setCropBox(100, 100, 100, 50);
  pdf.setTitle('Notizen – 第一');
  return pdf.save();
}

describe('marginSides', () => {
  it('converts each side to points', () => {
    expect(marginSides(options())).toEqual(pts);
    expect(marginSides(options({ unit: 'in', top: 1, right: 0, bottom: 0.5, left: 0 }))).toEqual({
      top: 72,
      right: 0,
      bottom: 36,
      left: 0,
    });
    expect(marginSides(options({ unit: 'mm', top: 25.4 })).top).toBeCloseTo(72, 10);
  });

  it('refuses no margin at all, negatives and non-numbers', () => {
    expect(() => marginSides(options({ top: 0, right: 0, bottom: 0, left: 0 }))).toThrow(
      'Enter a margin for at least one side.',
    );
    expect(() => marginSides(options({ left: -1 }))).toThrow('Left cannot be negative.');
    expect(() => marginSides(options({ bottom: Number.NaN }))).toThrow('Bottom must be a number.');
  });
});

describe('planPage', () => {
  it('grows the page on each side, keeping content in place', () => {
    expect(planPage(page(), pts, 0, false)).toEqual({
      box: { x: -40, y: -30, width: 260, height: 140 },
      clip: { x: 0, y: 0, width: 200, height: 100 },
    });
  });

  it('swaps left and right on even pages only when mirroring', () => {
    expect(planPage(page(), pts, 1, true).box).toEqual({ x: -20, y: -30, width: 260, height: 140 });
    expect(planPage(page(), pts, 2, true).box).toEqual({ x: -40, y: -30, width: 260, height: 140 });
    expect(planPage(page(), pts, 1, false).box).toEqual({
      x: -40,
      y: -30,
      width: 260,
      height: 140,
    });
  });

  it('puts the margin on the side seen on screen for a turned page', () => {
    // Turned 90 degrees clockwise: the screen's top is the page's own left edge.
    const only = { top: 50, right: 0, bottom: 0, left: 0 };
    expect(planPage(page(90), only, 0, false).box).toEqual({
      x: -50,
      y: 0,
      width: 250,
      height: 100,
    });
    expect(planPage(page(180), only, 0, false).box).toEqual({
      x: 0,
      y: -50,
      width: 200,
      height: 150,
    });
  });

  it('refuses margins that would make a page larger than PDF allows', () => {
    expect(() => planPage(page(), { top: 0, right: 0, bottom: 0, left: 14_300 }, 0, false)).toThrow(
      'larger than a PDF page can be',
    );
  });
});

describe('addMargins', () => {
  it('enlarges every page and keeps the title and rotation', async () => {
    const output = await addMargins(await makePdf(), 'Notes.pdf', options());
    expect(output.name).toBe('Notes-margins.pdf');
    expect(output.pages).toBe(3);
    const document = await PDFDocument.load(output.data);
    expect(document.getTitle()).toBe('Notizen – 第一');
    const facts = document.getPages().map((p) => [p.getMediaBox(), p.getRotation().angle]);
    expect(facts).toEqual([
      [{ x: -40, y: -30, width: 260, height: 140 }, 0],
      // Turned page: screen top 10 → own left, right 20 → top, bottom 30 → right, left 40 → bottom.
      [{ x: -10, y: -40, width: 240, height: 160 }, 90],
      // Cropped page: grown from its visible area, not from the larger media box.
      [{ x: 60, y: 70, width: 160, height: 90 }, 0],
    ]);
    expect(document.getPage(2).getCropBox()).toEqual(document.getPage(2).getMediaBox());
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      addMargins(await makePdf(), 'a.pdf', options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('handles many pages', async () => {
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 1000; index += 1) pdf.addPage([100, 100]);
    const output = await addMargins(await pdf.save(), 'a.pdf', options({ mirror: true }));
    const document = await PDFDocument.load(output.data);
    expect(document.getPage(998).getMediaBox().x).toBe(-40);
    expect(document.getPage(999).getMediaBox().x).toBe(-20);
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(addMargins(new Uint8Array(0), 'x.pdf', options())).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
  });
});
