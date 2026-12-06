import {
  PDFDocument,
  StandardFonts,
  degrees,
  LineCapStyle,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { readPageLayout } from '@/engines/pdf-text';
import { openPdf } from '@/lib/vendor/pdfjs';
import { analysePage, cellsOf, checkHasText, type PageResult } from './logic';
import { buildSamplePdf } from './sample';
import { s } from './strings';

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

async function read(data: Uint8Array): Promise<PageResult[]> {
  const doc = await openPdf(data);
  try {
    const pages: PageResult[] = [];
    for (let number = 1; number <= doc.numPages; number += 1) {
      pages.push(analysePage(await readPageLayout(await doc.getPage(number))));
    }
    return pages;
  } finally {
    await doc.loadingTask.destroy();
  }
}

function cells(page: PageResult): string[][][] {
  return page.detected.map((table) => cellsOf(page.lines, table.grid).cells);
}

describe('real PDFs through pdf.js', () => {
  it('finds both tables of the sample, the ruled one and the aligned one', async () => {
    const [page] = await read(await buildSamplePdf());
    expect(page?.detected.map((table) => table.ruled)).toEqual([true, false]);
    expect(page?.detected.every((table) => table.header)).toBe(true);
    expect(cells(page!)).toEqual([
      [
        ['Product', 'Units', 'Unit price', 'Total'],
        ['Garden hose, 25 m', '12', '18.50', '222.00'],
        ['Watering can', '30', '7.25', '217.50'],
        ['Pruning shears', '8', '24.90', '199.20'],
        ['Seed tray, 40 cells', '150', '1.10', '165.00'],
        ['Compost, 50 L bag', '64', '6.80', '435.20'],
      ],
      [
        ['Region', 'Depot', 'Parcels'],
        ['North', 'Leeds', '1,204'],
        ['Midlands', 'Coventry', '986'],
        ['South West', 'Exeter', '412'],
        ['Scotland', 'Glasgow', '538'],
      ],
    ]);
  });

  it('reads a table on a page turned with /Rotate as it is shown', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([612, 792]);
    page.setRotation(degrees(90));
    // Shown turned a quarter clockwise, text drawn going up the page reads left to right.
    const rows = [
      ['City', 'Visitors'],
      ['Lisbon', '1200'],
      ['Porto', '800'],
    ];
    rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        page.drawText(cell, {
          x: 100 + r * 16,
          y: 72 + c * 150,
          size: 11,
          font,
          rotate: degrees(90),
        });
      });
    });
    const [result] = await read(await pdf.save());
    expect(result).toMatchObject({ width: 792, height: 612 });
    expect(cells(result!)).toEqual([rows]);
  });

  it('says a page with only an image is probably a scan', async () => {
    const pdf = await PDFDocument.create();
    const png = await pdf.embedPng(
      Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
        ),
        (c) => c.charCodeAt(0),
      ),
    );
    pdf.addPage([200, 200]).drawImage(png, { x: 0, y: 0, width: 200, height: 200 });
    const [result] = await read(await pdf.save());
    expect(result?.status).toBe('scanned');
  });
});

describe('review: real pages turned, cropped and ruled in other ways', () => {
  const ROWS = [
    ['Town', 'Rainfall', 'Days'],
    ['Bergen', '2,250', '231'],
    ['Oslo', '763', '113'],
    ['Tromsø', '1,031', '178'],
  ];

  /** The table written so that it reads upright once the page's /Rotate is applied. */
  function drawUpright(page: PDFPage, font: PDFFont, turn: 0 | 90 | 180 | 270) {
    const { width, height } = page.getSize();
    ROWS.forEach((row, r) => {
      row.forEach((cell, c) => {
        // Position in the page as shown (top-left origin, y down), then back to user space.
        const sx = 80 + c * 140;
        const sy = 120 + r * 18;
        let x = sx;
        let y = height - sy;
        if (turn === 90) [x, y] = [sy, sx];
        if (turn === 180) [x, y] = [width - sx, sy];
        if (turn === 270) [x, y] = [width - sy, height - sx];
        page.drawText(cell, { x, y, size: 10, font, rotate: degrees(turn) });
      });
    });
  }

  for (const turn of [90, 180, 270] as const) {
    it(`reads a page with /Rotate ${turn} as it is shown`, async () => {
      const pdf = await PDFDocument.create();
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const page = pdf.addPage([595, 842]);
      page.setRotation(degrees(turn));
      drawUpright(page, font, turn);
      const [result] = await read(await pdf.save());
      expect(result?.turned).toBe(0);
      expect(cells(result!)).toEqual([ROWS]);
    });
  }

  it('reads a page whose crop box does not start at the origin', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([800, 1000]);
    page.setMediaBox(-100, 200, 800, 1000);
    page.setCropBox(-50, 250, 600, 700);
    ROWS.forEach((row, r) =>
      row.forEach((cell, c) =>
        page.drawText(cell, { x: -20 + c * 140, y: 900 - r * 18, size: 10, font }),
      ),
    );
    const [result] = await read(await pdf.save());
    expect(result).toMatchObject({ width: 600, height: 700 });
    expect(cells(result!)).toEqual([ROWS]);
    const [table] = result!.detected;
    // Display space: 30 points in from the crop box's left side, 50 down from its top.
    expect(table!.grid.left).toBeGreaterThan(25);
    expect(table!.grid.left).toBeLessThan(31);
    expect(table!.grid.top).toBeGreaterThan(40);
    expect(table!.grid.top).toBeLessThan(52);
  });

  it('reads a grid ruled with thin filled rectangles and with dashed strokes', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const xs = [60, 200, 340, 480];
    const ys = [700, 680, 660, 640, 620];
    for (const [index, page] of [pdf.addPage([595, 842]), pdf.addPage([595, 842])].entries()) {
      for (const y of ys) {
        if (index === 0)
          page.drawRectangle({ x: 60, y: y - 0.4, width: 420, height: 0.8, color: rgb(0, 0, 0) });
        else
          page.drawLine({
            start: { x: 60, y },
            end: { x: 480, y },
            thickness: 0.5,
            dashArray: [3, 2],
            lineCap: LineCapStyle.Butt,
          });
      }
      for (const x of xs) {
        if (index === 0)
          page.drawRectangle({ x: x - 0.4, y: 620, width: 0.8, height: 80, color: rgb(0, 0, 0) });
        else
          page.drawLine({
            start: { x, y: 620 },
            end: { x, y: 700 },
            thickness: 0.5,
            dashArray: [3, 2],
          });
      }
      ROWS.forEach((row, r) =>
        row.forEach((cell, c) =>
          page.drawText(cell, { x: xs[c]! + 4, y: ys[r]! - 14, size: 10, font }),
        ),
      );
    }
    const results = await read(await pdf.save());
    for (const result of results) {
      expect(result.detected.map((table) => table.ruled)).toEqual([true]);
      expect(cells(result)).toEqual([ROWS]);
    }
  });

  it('says in words that a document with only scanned pages has no text', async () => {
    const pdf = await PDFDocument.create();
    const png = await pdf.embedPng(
      Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
        ),
        (c) => c.charCodeAt(0),
      ),
    );
    for (let i = 0; i < 2; i += 1) {
      pdf.addPage([300, 300]).drawImage(png, { x: 0, y: 0, width: 300, height: 300 });
    }
    const pages = await read(await pdf.save());
    expect(() => checkHasText(pages)).toThrow(s.scanned);
  });
});
