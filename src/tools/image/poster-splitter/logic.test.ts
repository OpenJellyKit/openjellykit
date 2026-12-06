import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { pointsToMm } from '@/engines/paper-size';
import { mmToPoints } from '@/engines/pdf-compose';
import {
  columnName,
  describePlan,
  MAX_SLICE_DPI,
  outputName,
  paperUse,
  planPoster,
  sheetMarks,
  sheetsFor,
  type PosterPlan,
} from './logic';
import type { Options } from './options';
import { tileLabel, writePosterPdf, type SliceRequest } from './pdf';
import { s } from './strings';

const options = (patch: Partial<Options> = {}): Options => ({
  paper: 'a4',
  orientation: 'portrait',
  sizeBy: 'across',
  across: 3,
  widthMm: 1000,
  margin: 10,
  overlap: 10,
  cutMarks: true,
  labels: true,
  guide: true,
  ...patch,
});

const mm = (pt: number) => Math.round(pointsToMm(pt) * 1000) / 1000;
const message = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  return null;
};

/** Every tile's source pixels cover its share of the poster, and the shares cover the poster. */
function expectConsistent(plan: PosterPlan, imageWidth: number, imageHeight: number) {
  const eps = 1e-6;
  for (const tile of plan.tiles) {
    const { poster, source, draw, area } = tile;
    expect(source.x * plan.scale).toBeLessThanOrEqual(poster.x + eps);
    expect(source.y * plan.scale).toBeLessThanOrEqual(poster.y + eps);
    expect((source.x + source.width) * plan.scale).toBeGreaterThanOrEqual(
      poster.x + poster.width - eps,
    );
    expect((source.y + source.height) * plan.scale).toBeGreaterThanOrEqual(
      poster.y + poster.height - eps,
    );
    // Less than one source pixel spills past the sheet's share on each side; the clip hides it.
    expect(area.x - draw.x).toBeGreaterThanOrEqual(-eps);
    expect(area.x - draw.x).toBeLessThan(plan.scale + eps);
    expect(source.x + source.width).toBeLessThanOrEqual(imageWidth);
    expect(source.y + source.height).toBeLessThanOrEqual(imageHeight);
    expect(area.width).toBeLessThanOrEqual(plan.printable.width + eps);
    expect(area.height).toBeLessThanOrEqual(plan.printable.height + eps);
  }
  const last = plan.tiles.at(-1)!;
  expect(last.poster.x + last.poster.width).toBeCloseTo(plan.posterWidth, 6);
  expect(last.poster.y + last.poster.height).toBeCloseTo(plan.posterHeight, 6);
  // Neighbours share exactly the overlap.
  const [first, second] = plan.tiles;
  if (first && second && second.row === 0) {
    expect(first.poster.x + first.poster.width - second.poster.x).toBeCloseTo(plan.overlap, 6);
  }
}

describe('sheetsFor', () => {
  it('counts the sheets that cover a length with overlaps', () => {
    expect(sheetsFor(100, 190, 10)).toBe(1);
    expect(sheetsFor(190, 190, 10)).toBe(1);
    expect(sheetsFor(190.01, 190, 10)).toBe(2);
    expect(sheetsFor(370, 190, 10)).toBe(2);
    expect(sheetsFor(370.01, 190, 10)).toBe(3);
    expect(sheetsFor(1000, 190, 0)).toBe(6);
  });
});

describe('columnName', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });
});

describe('planPoster', () => {
  it('works out an A4 poster three sheets across', () => {
    const plan = planPoster(3000, 2000, options());
    expect(mm(plan.sheet.width)).toBe(210);
    expect(mm(plan.printable.width)).toBe(190);
    expect(mm(plan.printable.height)).toBe(277);
    // 3 × 190 − 2 × 10 overlaps.
    expect(mm(plan.posterWidth)).toBe(550);
    expect(mm(plan.posterHeight)).toBeCloseTo(366.667, 3);
    expect([plan.columns, plan.rows]).toEqual([3, 2]);
    expect(plan.dpi).toBeCloseTo(3000 / (550 / 25.4), 6);
    expect(plan.tiles.map((tile) => tile.code)).toEqual(['A1', 'B1', 'C1', 'A2', 'B2', 'C2']);
    expectConsistent(plan, 3000, 2000);
  });

  it('crops each sheet to the pixels it needs', () => {
    const plan = planPoster(3000, 2000, options());
    const tile = plan.tiles[5]!;
    expect(mm(tile.poster.x)).toBe(360);
    expect(mm(tile.poster.y)).toBe(267);
    expect(mm(tile.poster.width)).toBe(190);
    expect(mm(tile.poster.height)).toBeCloseTo(99.667, 3);
    // 360 / 550 of 3000 px is 1963.6: the slice starts at pixel 1963 and runs to the edge.
    expect(tile.source).toEqual({ x: 1963, y: 1456, width: 1037, height: 544 });
    expect(tile.pixels).toEqual({ width: 1037, height: 544 });
    expect(tile.hasRight).toBe(false);
    expect(tile.hasBelow).toBe(false);
    expect(plan.tiles[0]!.source).toEqual({ x: 0, y: 0, width: 1037, height: 1511 });
  });

  it('sizes the poster by its finished width', () => {
    const plan = planPoster(4000, 3000, options({ sizeBy: 'width', widthMm: 1000 }));
    expect(mm(plan.posterWidth)).toBe(1000);
    expect(mm(plan.posterHeight)).toBe(750);
    // (1000 − 10) / 180 = 5.5, so 6 sheets; (750 − 10) / 267 = 2.77, so 3.
    expect([plan.columns, plan.rows]).toEqual([6, 3]);
    expect(mm(plan.tiles[5]!.poster.width)).toBe(100);
    expectConsistent(plan, 4000, 3000);
  });

  it('fits a small poster on one sheet', () => {
    const plan = planPoster(800, 600, options({ sizeBy: 'width', widthMm: 150 }));
    expect([plan.columns, plan.rows]).toEqual([1, 1]);
    expect(plan.tiles[0]!.source).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expect(plan.tiles[0]!.hasRight).toBe(false);
  });

  it('uses Letter and landscape sheets', () => {
    const plan = planPoster(
      2000,
      1000,
      options({ paper: 'letter', orientation: 'landscape', across: 2 }),
    );
    expect(mm(plan.sheet.width)).toBeCloseTo(279.4, 6);
    expect(mm(plan.sheet.height)).toBeCloseTo(215.9, 6);
    expect(plan.orientation).toBe('landscape');
    expectConsistent(plan, 2000, 1000);
  });

  it('picks the orientation that leaves the least paper blank', () => {
    // Portrait: 6 sheets, 64% of their printed area used; landscape: 9 sheets, 93% used.
    const portrait = planPoster(3000, 2000, options());
    const landscape = planPoster(3000, 2000, options({ orientation: 'landscape' }));
    expect(paperUse(portrait)).toBeCloseTo(0.6387, 3);
    expect(paperUse(landscape)).toBeCloseTo(0.9257, 3);
    expect(planPoster(3000, 2000, options({ orientation: 'auto' })).orientation).toBe('landscape');
    // On a tie (same sheets, same area) portrait is kept.
    const tie = planPoster(
      1000,
      3000,
      options({ orientation: 'auto', sizeBy: 'width', widthMm: 500 }),
    );
    expect(tie.orientation).toBe('portrait');
    expect(tie.columns * tie.rows).toBe(18);
  });

  it('works with no margin and no overlap', () => {
    const plan = planPoster(1200, 1200, options({ margin: 0, overlap: 0, across: 2 }));
    expect(mm(plan.posterWidth)).toBe(420);
    expect(plan.marks).toBe(false);
    expect(plan.labels).toBe(false);
    expect(plan.tiles[1]!.poster.x).toBeCloseTo(plan.tiles[0]!.poster.width, 9);
    expectConsistent(plan, 1200, 1200);
  });

  it('keeps slices at 300 dpi when the picture has more detail', () => {
    const plan = planPoster(10_000, 10_000, options({ across: 2 }));
    expect(plan.dpi).toBeGreaterThan(MAX_SLICE_DPI);
    expect(plan.sliceDpi).toBe(MAX_SLICE_DPI);
    const tile = plan.tiles[0]!;
    // 190 mm at 300 dpi is 2244 pixels, a third of the 6,4xx source pixels.
    expect(tile.pixels.width).toBe(Math.round((tile.draw.width / 72) * 300));
    expect(tile.pixels.width).toBeLessThan(tile.source.width / 2);
    expectConsistent(plan, 10_000, 10_000);
  });

  it('handles a one-pixel-wide image', () => {
    const plan = planPoster(1, 50, options({ across: 1 }));
    expect(plan.tiles.every((tile) => tile.source.width === 1)).toBe(true);
    expectConsistent(plan, 1, 50);
  });

  it('refuses settings it cannot meet, in words', () => {
    expect(message(() => planPoster(100, 100, options({ margin: 100 })))).toBe(
      s.marginTooLarge(30),
    );
    expect(
      message(() => planPoster(100, 100, options({ paper: 'a5', margin: 30, overlap: 50 }))),
    ).toBe(s.overlapTooLarge);
    expect(message(() => planPoster(100, 100, options({ across: 0 })))).toBe(s.acrossRange(30));
    expect(message(() => planPoster(100, 100, options({ across: 2.5 })))).toBe(s.acrossRange(30));
    expect(message(() => planPoster(100, 100, options({ sizeBy: 'width', widthMm: 10 })))).toBe(
      s.widthRange(50, 10_000),
    );
    expect(message(() => planPoster(10, 2000, options({ across: 30 })))).toMatch(
      /^That would take [\d,]+ sheets, more than the 300 this tool makes/,
    );
    expect(message(() => planPoster(0, 100, options()))).toBe(s.noImage);
    expect(
      message(() => planPoster(100, 100, options({ paper: 'nonsense' as Options['paper'] }))),
    ).toBe(s.unknownPaper);
  });
});

describe('sheetMarks', () => {
  it('puts cut marks at the corners and join marks where the next sheet goes', () => {
    const plan = planPoster(3000, 2000, options());
    const first = sheetMarks(plan, plan.tiles[0]!);
    expect(first.filter((mark) => mark.kind === 'cut')).toHaveLength(8);
    const joins = first.filter((mark) => mark.kind === 'join');
    expect(joins).toHaveLength(4);
    const margin = mmToPoints(10);
    const joinX = margin + plan.printable.width - plan.overlap;
    expect(joins.filter((mark) => mark.x1 === joinX && mark.x2 === joinX)).toHaveLength(2);
    // Every mark stays in the margin, off the picture and on the sheet.
    for (const mark of first) {
      for (const [x, y] of [
        [mark.x1, mark.y1],
        [mark.x2, mark.y2],
      ] as const) {
        const inside =
          x > margin &&
          x < margin + plan.printable.width &&
          y > margin &&
          y < margin + plan.printable.height;
        expect(inside).toBe(false);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
      }
    }
    // The last sheet has no neighbours to the right or below.
    expect(sheetMarks(plan, plan.tiles[5]!).filter((mark) => mark.kind === 'join')).toHaveLength(0);
  });

  it('leaves marks out when asked, or when the margin has no room', () => {
    expect(
      sheetMarks(
        planPoster(300, 200, options({ cutMarks: false })),
        planPoster(300, 200, options()).tiles[0]!,
      ),
    ).toEqual([]);
    const narrow = planPoster(300, 200, options({ margin: 2 }));
    expect(narrow.marks).toBe(false);
    expect(narrow.labels).toBe(false);
    expect(sheetMarks(narrow, narrow.tiles[0]!)).toEqual([]);
  });
});

describe('describePlan', () => {
  const notes = (plan: PosterPlan) =>
    describePlan(plan, 1, 1).sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );

  it('shows the finished size, sheets and resolution', () => {
    const plan = planPoster(3000, 2000, options());
    const readout = describePlan(plan, 3000, 2000);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'A 55 × 36.7 cm poster on 6 sheets, at 139 pixels per inch.',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => [stat.value, stat.hint])).toEqual([
      ['55 × 36.7 cm', '21.7 × 14.4 in'],
      ['6 (3 × 2)', undefined],
      ['139 dpi', undefined],
    ]);
    expect(notes(plan)).toEqual([s.fair(139), s.actualSize]);
  });

  it('warns when the print will look soft', () => {
    const plan = planPoster(600, 400, options({ across: 5 }));
    expect(plan.dpi).toBeLessThan(100);
    expect(describePlan(plan, 600, 400).summary?.tone).toBe('warn');
    expect(notes(plan)[0]).toBe(s.soft(Math.round(plan.dpi)));
  });

  it('says when slices are stored at 300 dpi and when marks or labels do not fit', () => {
    expect(notes(planPoster(10_000, 10_000, options({ across: 2 })))).toContain(s.capped(300));
    const narrow = notes(planPoster(3000, 2000, options({ margin: 2 })));
    expect(narrow).toContain(s.noRoomForMarks(3));
    expect(narrow).toContain(s.noRoomForLabels(4));
  });
});

describe('outputName and labels', () => {
  it('names the PDF after the image and the grid', () => {
    expect(outputName('Holiday photo.jpeg', { columns: 3, rows: 2 })).toBe(
      'Holiday photo-poster-3x2.pdf',
    );
    expect(outputName('.png', { columns: 1, rows: 1 })).toBe('image-poster-1x1.pdf');
  });

  it('labels a sheet with its place in the grid', () => {
    const plan = planPoster(3000, 2000, options());
    expect(tileLabel(plan, plan.tiles[4]!)).toBe('B2: row 2, column B (sheet 5 of 6)');
  });
});

/** The smallest JPEG header pdf-lib accepts: a start marker, a frame header and an end marker. */
function fakeJpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0,
    17,
    8,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    3,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
    0xff,
    0xd9,
  ]);
}

describe('writePosterPdf', () => {
  it('writes an assembly page and one page per sheet, each with its own slice', async () => {
    const plan = planPoster(3000, 2000, options());
    const requests: SliceRequest[] = [];
    const progress: number[] = [];
    const bytes = await writePosterPdf(
      plan,
      true,
      async (request) => {
        requests.push(request);
        const tile = request.kind === 'tile' ? plan.tiles[request.index] : undefined;
        return fakeJpeg(tile?.pixels.width ?? 300, tile?.pixels.height ?? 200);
      },
      { onProgress: (done, total) => progress.push(done / total) },
    );
    expect(requests).toEqual([
      { kind: 'guide' },
      ...plan.tiles.map((_, index) => ({ kind: 'tile', index })),
    ]);
    expect(progress.at(-1)).toBe(1);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(7);
    for (const page of doc.getPages()) {
      expect(mm(page.getWidth())).toBe(210);
      expect(mm(page.getHeight())).toBe(297);
    }
  });

  it('leaves out the assembly page when asked', async () => {
    const plan = planPoster(500, 500, options({ across: 1, labels: false, cutMarks: false }));
    const bytes = await writePosterPdf(plan, false, async () => fakeJpeg(500, 500));
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(plan.tiles.length);
  });

  it('stops when cancelled', async () => {
    const plan = planPoster(500, 500, options({ across: 2 }));
    const controller = new AbortController();
    controller.abort();
    await expect(
      writePosterPdf(plan, true, async () => fakeJpeg(10, 10), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});
