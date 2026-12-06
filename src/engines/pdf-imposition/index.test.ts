import {
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFName,
  degrees,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  PAPER_SIZES,
  displayedSizes,
  fitInCell,
  gridCells,
  imposePages,
  orient,
  placeTurned,
  type Sheet,
} from './index';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

async function makeSource(
  sizes: [number, number][],
  options: { blank?: boolean } = {},
): Promise<PDFDocument> {
  const document = await PDFDocument.create();
  for (const size of sizes) {
    const page = document.addPage(size);
    if (!options.blank) page.drawRectangle({ x: 1, y: 1, width: 5, height: 5 });
  }
  return document;
}

function pageContent(document: PDFDocument, page: PDFPage): string {
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray)) return '';
  return contents
    .asArray()
    .map((ref) => {
      const stream = document.context.lookup(ref);
      return stream instanceof PDFContentStream ? stream.getContentsString() : '';
    })
    .join('\n');
}

/** Every cm matrix in a content stream, as numbers. */
function matrices(content: string): number[][] {
  return [...content.matchAll(/((?:-?[\d.]+\s+){6})cm/g)].map((match) =>
    (match[1] ?? '').trim().split(/\s+/).map(Number),
  );
}

describe('orient', () => {
  it('turns a size either way', () => {
    expect(orient(PAPER_SIZES.a4, 'landscape')).toEqual({ width: 841.89, height: 595.28 });
    expect(orient({ width: 800, height: 600 }, 'portrait')).toEqual({ width: 600, height: 800 });
    expect(orient(PAPER_SIZES.letter, 'portrait')).toEqual(PAPER_SIZES.letter);
  });
});

describe('gridCells', () => {
  const sheet = { width: 200, height: 100 };
  const corners = (cells: ReturnType<typeof gridCells>) => cells.map(({ x, y }) => [x, y]);

  it('fills rows from the top left by default', () => {
    expect(corners(gridCells(sheet, 2, 2))).toEqual([
      [0, 50],
      [100, 50],
      [0, 0],
      [100, 0],
    ]);
    expect(gridCells(sheet, 2, 2)[0]).toMatchObject({ width: 100, height: 50 });
  });

  it('fills columns first, or from the right, when asked', () => {
    expect(corners(gridCells(sheet, 2, 2, { order: 'down' }))).toEqual([
      [0, 50],
      [0, 0],
      [100, 50],
      [100, 0],
    ]);
    expect(corners(gridCells(sheet, 2, 2, { order: 'across-rtl' }))).toEqual([
      [100, 50],
      [0, 50],
      [100, 0],
      [0, 0],
    ]);
    expect(corners(gridCells(sheet, 2, 2, { order: 'down-rtl' }))).toEqual([
      [100, 50],
      [100, 0],
      [0, 50],
      [0, 0],
    ]);
  });

  it('keeps margins and gaps', () => {
    const cells = gridCells(sheet, 3, 1, { margin: 5, gap: 5 });
    expect(cells.map(({ x }) => x)).toEqual([5, 70, 135]);
    expect(cells[0]).toMatchObject({ y: 5, width: 60, height: 90 });
    const last = cells[2];
    expect((last?.x ?? 0) + (last?.width ?? 0)).toBe(195);
  });

  it('refuses spacing that leaves nothing, or is out of range', () => {
    expect(() => gridCells(sheet, 4, 4, { margin: 50 })).toThrow(
      'The margins and gaps leave no room for the pages.',
    );
    expect(() => gridCells(sheet, 4, 1, { gap: 70 })).toThrow('leave no room');
    expect(() => gridCells(sheet, 1, 1, { margin: -1 })).toThrow(
      'Margins and gaps must be between 0 and 100 millimetres.',
    );
    expect(() => gridCells(sheet, 1, 1, { gap: Number.NaN })).toThrow('between 0 and 100');
  });
});

describe('fitInCell', () => {
  it('scales to the tighter side and centres', () => {
    expect(fitInCell({ width: 100, height: 50 }, { x: 10, y: 20, width: 50, height: 50 })).toEqual({
      x: 10,
      y: 32.5,
      scale: 0.5,
    });
    expect(fitInCell({ width: 10, height: 20 }, { x: 0, y: 0, width: 100, height: 100 })).toEqual({
      x: 25,
      y: 0,
      scale: 5,
    });
  });
});

describe('placeTurned', () => {
  // Where the corners of a w by h page land once scaled, turned and moved.
  const footprint = (rotation: number, w: number, h: number, scale: number) => {
    const at = placeTurned(rotation, w, h, scale, 100, 200);
    const radians = (at.angle * Math.PI) / 180;
    const points = [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ].map(([px = 0, py = 0]) => [
      at.x + scale * (px * Math.cos(radians) - py * Math.sin(radians)),
      at.y + scale * (px * Math.sin(radians) + py * Math.cos(radians)),
    ]);
    const xs = points.map(([x = 0]) => x);
    const ys = points.map(([, y = 0]) => y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(
      (n) => Math.round(n * 1000) / 1000,
    );
  };

  it('fills the displayed box exactly for every rotation', () => {
    expect(footprint(0, 30, 40, 2)).toEqual([100, 200, 160, 280]);
    expect(footprint(90, 30, 40, 2)).toEqual([100, 200, 180, 260]);
    expect(footprint(180, 30, 40, 2)).toEqual([100, 200, 160, 280]);
    expect(footprint(270, 30, 40, 2)).toEqual([100, 200, 180, 260]);
    expect(footprint(-90, 30, 40, 2)).toEqual(footprint(270, 30, 40, 2));
  });

  it('turns content clockwise as viewers do', () => {
    // The page's top-left corner shows at the top right after a quarter turn clockwise.
    const at = placeTurned(90, 30, 40, 1, 0, 0);
    const radians = (at.angle * Math.PI) / 180;
    const topLeft = [at.x - 40 * Math.sin(radians), at.y + 40 * Math.cos(radians)];
    expect(topLeft.map((n) => Math.round(n))).toEqual([40, 30]);
  });
});

describe('displayedSizes', () => {
  it('reads the crop box and swaps sides for turned pages', async () => {
    const document = await makeSource([
      [300, 400],
      [300, 400],
      [300, 400],
    ]);
    document.getPage(1).setRotation(degrees(90));
    document.getPage(2).setCropBox(50, 50, 100, 120);
    expect(displayedSizes(document)).toEqual([
      { width: 300, height: 400 },
      { width: 400, height: 300 },
      { width: 100, height: 120 },
    ]);
  });

  it('falls back to the media box when the crop box misses the page', async () => {
    const document = await makeSource([[300, 400]]);
    document.getPage(0).setCropBox(1000, 1000, 50, 50);
    expect(displayedSizes(document)).toEqual([{ width: 300, height: 400 }]);
  });
});

describe('imposePages', () => {
  const half = (page: number | null, x: number): Sheet['slots'][number] => ({
    page,
    cell: { x, y: 0, width: 100, height: 100 },
  });

  it('draws each slot scaled and centred, leaving null slots blank', async () => {
    const source = await makeSource([
      [200, 100],
      [50, 100],
      [100, 100],
    ]);
    source.setTitle('Report');
    const sheets: Sheet[] = [
      { width: 200, height: 100, slots: [half(0, 0), half(1, 100)] },
      { width: 200, height: 100, slots: [half(2, 0), half(null, 100)] },
    ];
    const output = await imposePages(source, sheets);
    expect(output.getPageCount()).toBe(2);
    expect(output.getPage(0).getSize()).toEqual({ width: 200, height: 100 });
    expect(output.getTitle()).toBe('Report');

    const first = pageContent(output, output.getPage(0));
    expect(first.match(/ Do/g)).toHaveLength(2);
    const cms = matrices(first);
    // Page 1 (200 by 100) at half size, centred vertically: translate 0, 25; scale 0.5.
    expect(cms).toContainEqual([1, 0, 0, 1, 0, 25]);
    expect(cms).toContainEqual([0.5, 0, 0, 0.5, 0, 0]);
    // Page 2 (50 by 100) at full size, centred across its cell.
    expect(cms).toContainEqual([1, 0, 0, 1, 125, 0]);
    expect(pageContent(output, output.getPage(1)).match(/ Do/g)).toHaveLength(1);

    const reloaded = await PDFDocument.load(await output.save());
    expect(reloaded.getPageCount()).toBe(2);
  });

  it('turns pages the source displays turned', async () => {
    const source = await makeSource([[100, 50]]);
    source.getPage(0).setRotation(degrees(90));
    const output = await imposePages(source, [
      {
        width: 100,
        height: 100,
        slots: [{ page: 0, cell: { x: 0, y: 0, width: 50, height: 100 } }],
      },
    ]);
    const cms = matrices(pageContent(output, output.getPage(0)));
    // Displayed 50 by 100, filling the cell: drawn from (0, 100) turned clockwise.
    expect(cms).toContainEqual([1, 0, 0, 1, 0, 100]);
    const turn = cms.find(([a = 1, b = 0]) => Math.abs(a) < 1e-6 && Math.abs(b) > 0.5);
    expect(turn?.[1]).toBeCloseTo(-1);
  });

  it('uses only the visible area of a cropped page', async () => {
    const source = await makeSource([[400, 400]]);
    source.getPage(0).setCropBox(100, 100, 100, 50);
    const output = await imposePages(source, [
      {
        width: 200,
        height: 100,
        slots: [{ page: 0, cell: { x: 0, y: 0, width: 200, height: 100 } }],
      },
    ]);
    const cms = matrices(pageContent(output, output.getPage(0)));
    expect(cms).toContainEqual([2, 0, 0, 2, 0, 0]);
  });

  it('copes with blank pages, repeats and borders', async () => {
    const source = await makeSource(
      [
        [100, 100],
        [100, 100],
      ],
      { blank: true },
    );
    const output = await imposePages(
      source,
      [{ width: 200, height: 100, slots: [half(1, 0), half(1, 100)] }],
      { border: true },
    );
    const content = pageContent(output, output.getPage(0));
    expect(content).not.toContain(' Do');
    expect(content.match(/^S$/gm)).toHaveLength(2);
  });

  it('shares one embedded copy of a page used twice', async () => {
    const source = await makeSource([[100, 100]]);
    const output = await imposePages(source, [
      { width: 200, height: 100, slots: [half(0, 0), half(0, 100)] },
    ]);
    expect(pageContent(output, output.getPage(0)).match(/ Do/g)).toHaveLength(2);
    const xObjects = output.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
    const refs = xObjects?.values().map(String) ?? [];
    expect(refs).toHaveLength(2);
    expect(new Set(refs).size).toBe(1);
  });

  it('refuses unknown pages and stops when aborted', async () => {
    const source = await makeSource([[100, 100]]);
    await expect(
      imposePages(source, [{ width: 100, height: 100, slots: [half(3, 0)] }]),
    ).rejects.toThrow(RangeError);
    const controller = new AbortController();
    controller.abort();
    await expect(
      imposePages(source, [{ width: 100, height: 100, slots: [half(0, 0)] }], {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });

  it('places a thousand pages sixteen to a sheet, reporting progress', async () => {
    const source = await makeSource(Array.from({ length: 1000 }, () => [612, 792]));
    const cells = gridCells(PAPER_SIZES.a4, 4, 4);
    const sheets: Sheet[] = [];
    for (let first = 0; first < 1000; first += 16) {
      sheets.push({
        ...PAPER_SIZES.a4,
        slots: cells.map((cell, at) => ({ page: first + at < 1000 ? first + at : null, cell })),
      });
    }
    const onProgress = vi.fn();
    const started = performance.now();
    const output = await imposePages(source, sheets, { onProgress });
    expect(output.getPageCount()).toBe(63);
    expect(onProgress).toHaveBeenLastCalledWith(63, 63);
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it('copies a resource every page shares only once, however many pages there are', async () => {
    const source = await makeSource(Array.from({ length: 100 }, () => [100, 100]));
    const bulk = Uint8Array.from({ length: 200_000 }, (_, at) => (at * 7919) % 251);
    const shared = source.context.register(source.context.stream(bulk));
    for (const page of source.getPages()) {
      const resources = page.node.Resources() as PDFDict;
      resources.set(PDFName.of('XObject'), source.context.obj({ Logo: shared }));
    }
    const sheets: Sheet[] = source
      .getPages()
      .map((_, index) => ({ width: 100, height: 100, slots: [half(index, 0)] }));
    const output = await imposePages(source, sheets);
    const saved = await output.save({ useObjectStreams: false });
    expect(saved.length).toBeLessThan(bulk.length * 1.5);
  });
});
