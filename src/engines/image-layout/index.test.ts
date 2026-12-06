import { describe, expect, it } from 'vitest';
import { fitRect, planComposite, planSheet, planTiles, type Rect, type Size } from './index';

const a = { width: 100, height: 50 };
const b = { width: 40, height: 80 };
const c = { width: 60, height: 60 };

function area(rects: Rect[]): number {
  return rects.reduce((sum, r) => sum + r.width * r.height, 0);
}

function overlaps(p: Rect, q: Rect): boolean {
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
}

describe('planComposite: horizontal', () => {
  it('keeps sizes and centres shorter pictures by default', () => {
    const plan = planComposite([a, b], { layout: 'horizontal' });
    expect(plan).toEqual({
      width: 140,
      height: 80,
      placements: [
        { x: 0, y: 15, width: 100, height: 50 },
        { x: 100, y: 0, width: 40, height: 80 },
      ],
    });
  });

  it('aligns to the top or bottom', () => {
    expect(planComposite([a, b], { layout: 'horizontal', alignY: 'top' }).placements[0]!.y).toBe(0);
    expect(planComposite([a, b], { layout: 'horizontal', alignY: 'bottom' }).placements[0]!.y).toBe(
      30,
    );
  });

  it('matches heights to the smallest or largest', () => {
    const small = planComposite([a, b], { layout: 'horizontal', match: 'smallest' });
    expect(small.placements).toEqual([
      { x: 0, y: 0, width: 100, height: 50 },
      { x: 100, y: 0, width: 25, height: 50 },
    ]);
    expect(small).toMatchObject({ width: 125, height: 50 });
    const large = planComposite([a, b], { layout: 'horizontal', match: 'largest' });
    expect(large.placements[0]).toEqual({ x: 0, y: 0, width: 160, height: 80 });
    expect(large).toMatchObject({ width: 200, height: 80 });
  });

  it('adds spacing between and padding around', () => {
    const plan = planComposite([a, b, c], { layout: 'horizontal', spacing: 10, padding: 5 });
    expect(plan.placements.map((p) => p.x)).toEqual([5, 115, 165]);
    expect(plan).toMatchObject({ width: 5 + 100 + 10 + 40 + 10 + 60 + 5, height: 90 });
  });

  it('handles one picture and keeps a sliver at least one pixel wide', () => {
    expect(planComposite([a], { layout: 'horizontal' })).toMatchObject({ width: 100, height: 50 });
    const plan = planComposite([{ width: 1, height: 1000 }, a], {
      layout: 'horizontal',
      match: 'smallest',
    });
    expect(plan.placements[0]).toMatchObject({ width: 1, height: 50 });
  });
});

describe('planComposite: vertical', () => {
  it('stacks top to bottom and centres narrower pictures', () => {
    const plan = planComposite([a, b], { layout: 'vertical' });
    expect(plan).toEqual({
      width: 100,
      height: 130,
      placements: [
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 30, y: 50, width: 40, height: 80 },
      ],
    });
  });

  it('aligns left or right and matches widths', () => {
    expect(planComposite([a, b], { layout: 'vertical', alignX: 'right' }).placements[1]!.x).toBe(
      60,
    );
    const plan = planComposite([a, b], { layout: 'vertical', match: 'largest', spacing: 4 });
    expect(plan.placements[1]).toEqual({ x: 0, y: 54, width: 100, height: 200 });
    expect(plan).toMatchObject({ width: 100, height: 254 });
  });

  it('stacks many screenshots of the same width exactly', () => {
    const shots: Size[] = Array.from({ length: 50 }, () => ({ width: 1170, height: 2532 }));
    const plan = planComposite(shots, { layout: 'vertical', match: 'smallest' });
    expect(plan).toMatchObject({ width: 1170, height: 2532 * 50 });
    expect(plan.placements[49]!.y).toBe(2532 * 49);
  });
});

describe('planComposite: grid', () => {
  it('uses cells as large as the largest picture without matching', () => {
    const plan = planComposite([a, b, c], { layout: 'grid', columns: 2 });
    expect(plan).toMatchObject({ width: 200, height: 160 });
    expect(plan.placements).toEqual([
      { x: 0, y: 15, width: 100, height: 50 },
      { x: 130, y: 0, width: 40, height: 80 },
      { x: 20, y: 90, width: 60, height: 60 },
    ]);
  });

  it('fits pictures into matched cells', () => {
    const plan = planComposite([a, b, c], { layout: 'grid', columns: 3, match: 'smallest' });
    expect(plan).toMatchObject({ width: 120, height: 50 });
    expect(plan.placements[0]).toEqual({ x: 0, y: 15, width: 40, height: 20 });
    expect(plan.placements[1]).toEqual({ x: 47, y: 0, width: 25, height: 50 });
  });

  it('caps columns at the number of pictures and never overlaps', () => {
    const plan = planComposite([a, b, c], { layout: 'grid', columns: 10, spacing: 3 });
    expect(plan.width).toBe(3 * 100 + 2 * 3);
    const [p, q, r] = plan.placements as [Rect, Rect, Rect];
    expect(overlaps(p, q) || overlaps(q, r) || overlaps(p, r)).toBe(false);
  });

  it('rejects bad options and input', () => {
    expect(() => planComposite([], { layout: 'grid' })).toThrow('Add at least one image.');
    expect(() => planComposite([{ width: 0, height: 4 }], { layout: 'horizontal' })).toThrow(
      'at least one pixel',
    );
    expect(() => planComposite([a], { layout: 'grid', columns: 0 })).toThrow(
      'Columns must be a whole number from 1 to 100.',
    );
    expect(() => planComposite([a], { layout: 'grid', columns: 1.5 })).toThrow('whole number');
    expect(() => planComposite([a], { layout: 'vertical', spacing: -1 })).toThrow(
      'Spacing and margins',
    );
  });
});

describe('fitRect', () => {
  it('fits and positions inside a box, enlarging when the box is larger', () => {
    expect(fitRect(a, { x: 10, y: 10, width: 50, height: 50 })).toEqual({
      x: 10,
      y: 22,
      width: 50,
      height: 25,
    });
    expect(fitRect(b, { x: 0, y: 0, width: 100, height: 100 }, 'left', 'top')).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 100,
    });
  });
});

describe('planTiles', () => {
  it('cuts evenly when the size divides', () => {
    expect(planTiles({ width: 300, height: 100 }, 1, 3)).toEqual([
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 100, y: 0, width: 100, height: 100 },
      { x: 200, y: 0, width: 100, height: 100 },
    ]);
  });

  it('spreads the remainder and covers every pixel once', () => {
    const size = { width: 1081, height: 1349 };
    const tiles = planTiles(size, 4, 3);
    expect(tiles).toHaveLength(12);
    expect(area(tiles)).toBe(size.width * size.height);
    const widths = new Set(tiles.map((t) => t.width));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) expect(overlaps(tiles[i]!, tiles[j]!)).toBe(false);
    }
    expect(tiles[11]).toMatchObject({ x: tiles[11]!.x, width: 1081 - tiles[11]!.x });
  });

  it('allows one pixel per tile and refuses less', () => {
    expect(planTiles({ width: 3, height: 1 }, 1, 3)).toHaveLength(3);
    expect(() => planTiles({ width: 2, height: 10 }, 1, 3)).toThrow(
      'A 2 × 10 pixel image cannot be cut into 3 columns and 1 rows',
    );
    expect(() => planTiles(a, 0, 2)).toThrow('Rows must be a whole number from 1 to 100.');
    expect(() => planTiles(a, 2, 101)).toThrow('Columns must be');
  });

  it('handles the largest grid on a large picture', () => {
    const tiles = planTiles({ width: 16384, height: 16384 }, 100, 100);
    expect(tiles).toHaveLength(10_000);
    expect(area(tiles)).toBe(16384 * 16384);
  });
});

describe('planSheet', () => {
  const page = { width: 1240, height: 1754 };

  it('lays square cells out on a page', () => {
    const plan = planSheet(10, { page, columns: 4, margin: 60, gap: 20, captionHeight: 30 });
    // side = floor((1240 - 120 - 60) / 4) = 265; rows = floor((1754 - 120 + 20) / 315) = 5
    expect(plan).toMatchObject({ pages: 1, columns: 4, rows: 5, perPage: 20 });
    expect(plan.cells[0]).toEqual({
      page: 0,
      thumb: { x: 60, y: 60, width: 265, height: 265 },
      caption: { x: 60, y: 325, width: 265, height: 30 },
    });
    expect(plan.cells[5]!.thumb).toEqual({ x: 345, y: 375, width: 265, height: 265 });
  });

  it('spills onto further pages and drops captions when asked', () => {
    const plan = planSheet(41, { page, columns: 4, margin: 60, gap: 20, captionHeight: 0 });
    // Five rows of 265 + 20 still fit without captions: (1754 - 120 + 20) / 285 = 5.8
    expect(plan.perPage).toBe(20);
    expect(plan.pages).toBe(3);
    expect(plan.cells[20]!.page).toBe(1);
    expect(plan.cells[40]!.page).toBe(2);
    expect(plan.cells[20]!.thumb).toEqual(plan.cells[0]!.thumb);
    expect(plan.cells[40]!.caption).toBeNull();
  });

  it('refuses a page too small or nothing to place', () => {
    expect(() =>
      planSheet(3, {
        page: { width: 100, height: 100 },
        columns: 4,
        margin: 40,
        gap: 10,
        captionHeight: 0,
      }),
    ).toThrow('The page is too small');
    expect(() => planSheet(0, { page, columns: 2, margin: 0, gap: 0, captionHeight: 0 })).toThrow(
      'Add at least one image.',
    );
  });

  it('caps a cell at the page height and centres the narrower grid', () => {
    const wide = { width: 1754, height: 1240 };
    const plan = planSheet(2, { page: wide, columns: 1, margin: 60, gap: 20, captionHeight: 40 });
    expect(plan).toMatchObject({ rows: 1, pages: 2 });
    expect(plan.cells[0]!.thumb).toEqual({ x: 337, y: 60, width: 1080, height: 1080 });
    expect(plan.cells[0]!.caption!.y + 40).toBeLessThanOrEqual(1240 - 60);
  });
});
