import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { openPdf } from '@/lib/vendor/pdfjs';
import { findRules, multiply, placeRuns, readPageLayout, type Matrix, type PathOps } from './index';

// pdf.js in Node: the same package the site serves, in its Node build.
vi.mock('@/lib/vendor/pdfjs', () => {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const load = () => import('pdfjs-dist/legacy/build/pdf.mjs');
  return {
    loadPdfJs: load,
    openPdf: async (data: Uint8Array) =>
      (await load()).getDocument({ data, useSystemFonts: false }).promise,
  };
});

/** A Letter page shown upright: user y up from the bottom, display y down from the top. */
const UPRIGHT: Matrix = [1, 0, 0, -1, 0, 792];
/** The same page with /Rotate 90: display x is user y, display y is user x. */
const TURNED: Matrix = [0, 1, 1, 0, 0, 0];

// pdf.js's operator codes, as numbers, so these tests do not depend on loading it.
const OPS: PathOps = {
  save: 10,
  restore: 11,
  transform: 12,
  setLineWidth: 2,
  setGState: 9,
  constructPath: 91,
  paintFormXObjectBegin: 74,
  paintFormXObjectEnd: 75,
  beginGroup: 76,
  endGroup: 77,
  stroke: 20,
  closeStroke: 21,
  fill: 22,
  eoFill: 23,
  fillStroke: 24,
  eoFillStroke: 25,
  closeFillStroke: 26,
  closeEOFillStroke: 27,
  paintImageXObject: 85,
  paintInlineImageXObject: 86,
  paintImageXObjectRepeat: 88,
  paintImageMaskXObject: 83,
  paintInlineImageXObjectGroup: 87,
  paintImageMaskXObjectGroup: 84,
};
const VIEW = { width: 612, height: 792, transform: UPRIGHT };
const M = 0;
const L = 1;
const C = 2;
const Z = 4;

function path(paint: number, data: number[]): [number, unknown] {
  return [OPS.constructPath, [paint, [new Float32Array(data)], null]];
}

function rulesOf(ops: [number, unknown][], view = VIEW) {
  return findRules(
    ops.map(([fn]) => fn),
    ops.map(([, args]) => args),
    OPS,
    view,
  );
}

describe('multiply', () => {
  it('applies the second transform first', () => {
    const scale: Matrix = [2, 0, 0, 2, 0, 0];
    const shift: Matrix = [1, 0, 0, 1, 10, 0];
    // Shift then scale moves the origin to x = 20.
    expect(multiply(scale, shift)).toEqual([2, 0, 0, 2, 20, 0]);
    expect(multiply(shift, scale)).toEqual([2, 0, 0, 2, 10, 0]);
  });
});

describe('placeRuns', () => {
  it('puts upright text in display space with a box around it', () => {
    const [run] = placeRuns(
      [{ str: 'Total', transform: [10, 0, 0, 10, 72, 700], width: 30, dir: 'ltr' }],
      UPRIGHT,
    );
    expect(run).toEqual({
      text: 'Total',
      x0: 72,
      x1: 102,
      top: 84,
      bottom: 94,
      baseline: 92,
      size: 10,
      horizontal: true,
      rtl: false,
    });
  });

  it('turns text drawn sideways on a rotated page into upright text', () => {
    // Drawn going up the user-space page, which /Rotate 90 shows going right.
    const [run] = placeRuns(
      [{ str: 'Name', transform: [0, 12, -12, 0, 300, 100], width: 40 }],
      TURNED,
    );
    expect(run?.horizontal).toBe(true);
    expect(run?.x0).toBeCloseTo(100, 6);
    expect(run?.x1).toBeCloseTo(140, 6);
    expect(run?.baseline).toBeCloseTo(300, 6);
    expect(run?.size).toBeCloseTo(12, 6);
  });

  it('marks text that a reader sees turned as not horizontal', () => {
    const runs = placeRuns(
      [
        { str: 'up', transform: [0, 10, -10, 0, 50, 50], width: 10 },
        { str: 'upside down', transform: [-10, 0, 0, -10, 300, 300], width: 50 },
      ],
      UPRIGHT,
    );
    expect(runs.map((run) => run.horizontal)).toEqual([false, false]);
    expect(runs[0]?.baseline).toBeCloseTo((runs[0]!.top + runs[0]!.bottom) / 2, 6);
  });

  it('leaves out what cannot be placed, and keeps right-to-left marks', () => {
    const runs = placeRuns(
      [
        { type: 'beginMarkedContent' },
        { str: 'broken', transform: [1, 2] },
        { str: 'nan', transform: [10, 0, 0, 10, Number.NaN, 5] },
        { str: 'infinite', transform: [10, 0, 0, Number.POSITIVE_INFINITY, 5, 5] },
        { str: 'flat', transform: [0, 0, 0, 0, 5, 5] },
        { str: 'שלום', transform: [10, 0, 0, 10, 300, 680], width: 20, dir: 'rtl' },
        { str: 'no width', transform: [10, 0, 0, 10, 72, 600] },
        null,
        7,
      ],
      UPRIGHT,
    );
    expect(runs.map((run) => run.text)).toEqual(['שלום', 'no width']);
    expect(runs[0]?.rtl).toBe(true);
    expect(runs[1]?.x1).toBe(72);
  });
});

describe('findRules', () => {
  it('reads stroked lines in display space, with their thickness', () => {
    const found = rulesOf([
      [OPS.setLineWidth, [0.5]],
      path(OPS.stroke, [M, 72, 700, L, 540, 700]),
      path(OPS.stroke, [M, 200, 720, L, 200, 600]),
    ]);
    expect(found.rules).toEqual([
      { axis: 'h', at: 92, from: 72, to: 540, thickness: 0.5 },
      { axis: 'v', at: 200, from: 72, to: 192, thickness: 0.5 },
    ]);
    expect(found).toMatchObject({ images: 0, truncated: false });
  });

  it('follows the transform stack, forms and groups', () => {
    const found = rulesOf([
      [OPS.save, []],
      [OPS.transform, [2, 0, 0, 2, 10, 0]],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
      [OPS.restore, []],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
      [
        OPS.paintFormXObjectBegin,
        [
          [1, 0, 0, 1, 0, -50],
          [0, 0, 100, 100],
        ],
      ],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
      [OPS.paintFormXObjectEnd, []],
      [OPS.beginGroup, [{ matrix: [1, 0, 0, 1, 100, 0] }]],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
      [OPS.endGroup, []],
      // A restore with nothing saved changes nothing.
      [OPS.restore, []],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
    ]);
    expect(found.rules.map(({ at, from, to, thickness }) => [at, from, to, thickness])).toEqual([
      [592, 10, 110, 2],
      [692, 0, 50, 1],
      [742, 0, 50, 1],
      [692, 100, 150, 1],
      [692, 0, 50, 1],
    ]);
  });

  it('takes the line width from a graphics state', () => {
    const found = rulesOf([
      [
        OPS.setGState,
        [
          [
            ['LW', 3],
            ['CA', 1],
          ],
        ],
      ],
      path(OPS.stroke, [M, 0, 100, L, 50, 100]),
    ]);
    expect(found.rules[0]?.thickness).toBe(3);
  });

  it('reads both edges of a stroked box, including the closing one', () => {
    const found = rulesOf([
      path(OPS.closeStroke, [M, 100, 100, L, 200, 100, L, 200, 150, L, 100, 150, Z]),
    ]);
    expect(found.rules.map((rule) => `${rule.axis}${rule.at}`).sort()).toEqual([
      'h642',
      'h692',
      'v100',
      'v200',
    ]);
  });

  it('turns thin filled boxes into rules and shaded cells into their edges', () => {
    const found = rulesOf([
      path(OPS.fill, [M, 72, 500, L, 540, 500, L, 540, 501, L, 72, 501, Z]),
      path(OPS.fill, [M, 300, 400, L, 301, 400, L, 301, 480, L, 300, 480, Z]),
      path(OPS.fill, [M, 72, 300, L, 172, 300, L, 172, 320, L, 72, 320, Z]),
    ]);
    expect(found.rules).toEqual([
      { axis: 'h', at: 291.5, from: 72, to: 540, thickness: 1 },
      { axis: 'v', at: 300.5, from: 312, to: 392, thickness: 1 },
      { axis: 'h', at: 472, from: 72, to: 172, thickness: 0 },
      { axis: 'h', at: 492, from: 72, to: 172, thickness: 0 },
      { axis: 'v', at: 72, from: 472, to: 492, thickness: 0 },
      { axis: 'v', at: 172, from: 472, to: 492, thickness: 0 },
    ]);
  });

  it('ignores curves, slants, page-sized fills, clips and unpainted paths', () => {
    const found = rulesOf([
      path(OPS.stroke, [M, 0, 0, C, 10, 10, 20, 10, 30, 0]),
      path(OPS.stroke, [M, 0, 0, L, 100, 100]),
      path(OPS.stroke, [M, 0, 0, L, 1, 0]),
      path(OPS.fill, [M, 0, 0, L, 612, 0, L, 612, 792, L, 0, 792, Z]),
      path(OPS.fill, [M, 0, 0, L, 50, 10, L, 60, 60, L, 0, 50, Z]),
      path(28, [M, 0, 0, L, 300, 0]),
      [OPS.constructPath, [OPS.stroke, null, null]],
      [OPS.constructPath, 'nonsense'],
      path(OPS.stroke, [M, 0, Number.NaN, L, 300, 0]),
    ]);
    expect(found.rules).toEqual([]);
  });

  it('counts painted images', () => {
    const found = rulesOf([
      [OPS.paintImageXObject, ['img1', 100, 100]],
      [OPS.paintInlineImageXObject, [{}]],
    ]);
    expect(found.images).toBe(2);
  });

  it('stops at its limits and says so', () => {
    const many: [number, unknown][] = [];
    for (let i = 0; i < 50; i += 1) many.push(path(OPS.stroke, [M, 0, i * 5, L, 300, i * 5]));
    const fewRules = findRules(
      many.map(([fn]) => fn),
      many.map(([, args]) => args),
      OPS,
      VIEW,
      { maxRules: 10 },
    );
    expect(fewRules.rules).toHaveLength(10);
    expect(fewRules.truncated).toBe(true);
    const fewSegments = findRules(
      many.map(([fn]) => fn),
      many.map(([, args]) => args),
      OPS,
      VIEW,
      { maxSegments: 21 },
    );
    expect(fewSegments.rules).toHaveLength(10);
    expect(fewSegments.truncated).toBe(true);
  });

  it('reads a hundred thousand segments quickly', () => {
    const data: number[] = [];
    for (let i = 0; i < 100_000; i += 1) data.push(M, 0, i % 700, L, 300, i % 700);
    const started = performance.now();
    const found = rulesOf([path(OPS.stroke, data)]);
    expect(found.rules.length).toBe(20_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('readPageLayout', () => {
  async function tablePdf(): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([612, 792]);
    page.drawText('Item', { x: 80, y: 700, size: 10, font });
    page.drawLine({ start: { x: 72, y: 690 }, end: { x: 300, y: 690 }, thickness: 1 });
    page.drawRectangle({
      x: 72,
      y: 600,
      width: 228,
      height: 110,
      borderWidth: 0.5,
      borderColor: rgb(0, 0, 0),
    });
    const turned = pdf.addPage([612, 792]);
    turned.setRotation(degrees(90));
    turned.drawText('Sideways', { x: 300, y: 100, size: 12, font, rotate: degrees(90) });
    return pdf.save();
  }

  it('reads text and rules of real pages, rotation applied', async () => {
    const doc = await openPdf(await tablePdf());
    try {
      const first = await readPageLayout(await doc.getPage(1));
      expect(first).toMatchObject({
        number: 1,
        width: 612,
        height: 792,
        rotation: 0,
        truncated: false,
      });
      expect(first.runs[0]).toMatchObject({ text: 'Item', horizontal: true, x0: 80, baseline: 92 });
      const keys = first.rules.map(
        (r) => `${r.axis}${Math.round(r.at)}:${Math.round(r.from)}-${Math.round(r.to)}`,
      );
      expect(keys).toContain('h102:72-300');
      expect(keys).toContain('v72:82-192');
      expect(keys).toContain('v300:82-192');

      const second = await readPageLayout(await doc.getPage(2));
      expect(second).toMatchObject({ number: 2, width: 792, height: 612, rotation: 90 });
      expect(second.runs[0]?.horizontal).toBe(true);
      expect(second.runs[0]?.x0).toBeCloseTo(100, 3);
      expect(second.runs[0]?.baseline).toBeCloseTo(300, 3);
    } finally {
      await doc.loadingTask.destroy();
    }
  });

  it('stops when the signal is aborted', async () => {
    const doc = await openPdf(await tablePdf());
    const controller = new AbortController();
    controller.abort();
    try {
      await expect(
        readPageLayout(await doc.getPage(1), { signal: controller.signal }),
      ).rejects.toThrow();
    } finally {
      await doc.loadingTask.destroy();
    }
  });
});
