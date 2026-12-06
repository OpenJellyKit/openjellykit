import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  autoColumns,
  backgroundFor,
  containRect,
  coverCrop,
  gridCells,
  outputName,
  partitionRows,
  placeInCell,
  planCollage,
  seededRandom,
  shapeRatio,
  type Placement,
  type Size,
} from './logic';
import meta from './meta';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({
  ...defaults,
  spacing: 0,
  margin: 0,
  ...patch,
});

const square: Size = { width: 100, height: 100 };
const landscape: Size = { width: 300, height: 200 };
const portrait: Size = { width: 200, height: 300 };

/** True when no two frames overlap (for layouts without tilt). */
function disjoint(placements: Placement[]): boolean {
  return placements.every((a, i) =>
    placements.every((b, j) => {
      if (i >= j) return true;
      const fa = a.frame;
      const fb = b.frame;
      const eps = 1e-6;
      return (
        fa.x + fa.width <= fb.x + eps ||
        fb.x + fb.width <= fa.x + eps ||
        fa.y + fa.height <= fb.y + eps ||
        fb.y + fb.height <= fa.y + eps
      );
    }),
  );
}

describe('geometry helpers', () => {
  it('reads shapes', () => {
    expect(shapeRatio('16:9')).toBeCloseTo(16 / 9, 12);
    expect(shapeRatio('4:5')).toBe(0.8);
    expect(shapeRatio('nonsense')).toBe(1);
    expect(shapeRatio('0:3')).toBe(1);
  });
  it('crops the centre to fill a cell', () => {
    expect(coverCrop(landscape, square)).toEqual({ x: 50, y: 0, width: 200, height: 200 });
    expect(coverCrop(portrait, square)).toEqual({ x: 0, y: 50, width: 200, height: 200 });
    expect(coverCrop(square, { width: 50, height: 50 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
  });
  it('fits a whole photo, centred', () => {
    const rect = containRect(landscape, { x: 0, y: 0, width: 100, height: 100 });
    expect([rect.x, rect.width]).toEqual([0, 100]);
    expect(rect.y).toBeCloseTo(50 - 100 / 3, 9);
    expect(rect.height).toBeCloseTo(200 / 3, 9);
  });
  it('insets a filled photo by its border, or wraps the border round a whole one', () => {
    const cell = { x: 10, y: 10, width: 100, height: 100 };
    const filled = placeInCell(landscape, cell, 'cover', 5);
    expect(filled.frame).toEqual(cell);
    expect(filled.photo).toEqual({ x: 15, y: 15, width: 90, height: 90 });
    const whole = placeInCell(landscape, cell, 'contain', 5);
    expect(whole.photo.width).toBe(90);
    expect(whole.frame.width).toBe(100);
    expect(whole.frame.height).toBeCloseTo(70, 10);
    expect(whole.crop).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });
  it('widens the cells of a short last row', () => {
    const cells = gridCells({ x: 0, y: 0, width: 300, height: 200 }, 5, 3, 0);
    expect(cells).toHaveLength(5);
    expect(cells[0]).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(cells[3]).toEqual({ x: 0, y: 100, width: 150, height: 100 });
    expect(cells[4]).toEqual({ x: 150, y: 100, width: 150, height: 100 });
  });
  it('chooses columns that suit the photos', () => {
    expect(autoColumns(4, { width: 100, height: 100 }, 1)).toBe(2);
    expect(autoColumns(3, { width: 300, height: 100 }, 1)).toBe(3);
    expect(autoColumns(3, { width: 100, height: 300 }, 1)).toBe(1);
  });
  it('balances rows by their total width', () => {
    expect(partitionRows([1, 1, 1, 1], 2)).toEqual([0, 2]);
    expect(partitionRows([3, 1, 1, 1], 2)).toEqual([0, 1]);
    expect(partitionRows([1, 2], 1)).toEqual([0]);
    expect(partitionRows([1, 1, 1], 3)).toEqual([0, 1, 2]);
  });
  it('repeats the same random sequence for a seed', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(first.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(first[0]);
  });
});

describe('planCollage', () => {
  it('lays out a grid of equal cells with spacing and margin', () => {
    const plan = planCollage(
      [square, square, square, square],
      opts({
        width: 1000,
        shape: '1:1',
        spacing: 20,
        margin: 40,
      }),
    );
    expect([plan.width, plan.height]).toEqual([1000, 1000]);
    expect(plan.placements.map((p) => p.frame)).toEqual([
      { x: 40, y: 40, width: 450, height: 450 },
      { x: 510, y: 40, width: 450, height: 450 },
      { x: 40, y: 510, width: 450, height: 450 },
      { x: 510, y: 510, width: 450, height: 450 },
    ]);
  });
  it('honours a set column count and the shape', () => {
    const plan = planCollage(
      [square, square, square],
      opts({ width: 900, shape: '16:9', columns: 1 }),
    );
    expect([plan.width, plan.height]).toEqual([900, 506]);
    expect(plan.placements.every((p) => p.frame.width === 900)).toBe(true);
  });
  it('keeps every photo whole and in rows in a mosaic', () => {
    const sizes = [landscape, portrait, square, landscape, landscape];
    const plan = planCollage(
      sizes,
      opts({ layout: 'mosaic', width: 1200, spacing: 10, margin: 10 }),
    );
    expect(plan.width).toBe(1200);
    for (const [i, place] of plan.placements.entries()) {
      const size = sizes[i]!;
      expect(place.frame.width / place.frame.height).toBeCloseTo(size.width / size.height, 9);
      expect(place.frame.x + place.frame.width).toBeLessThanOrEqual(1190 + 1e-6);
    }
    expect(disjoint(plan.placements)).toBe(true);
    const last = plan.placements.at(-1)!.frame;
    expect(plan.height).toBe(Math.round(last.y + last.height + 10));
  });
  it('makes the first photo large in a feature layout', () => {
    const plan = planCollage(
      [landscape, square, square, square],
      opts({
        layout: 'feature',
        width: 1500,
        shape: '3:2',
      }),
    );
    const [big, ...rest] = plan.placements;
    expect(big!.frame).toEqual({ x: 0, y: 0, width: 1000, height: 1000 });
    expect(rest.every((p) => p.frame.x >= 1000)).toBe(true);
    expect(disjoint(plan.placements)).toBe(true);
    const tall = planCollage([square, square, square], opts({ layout: 'feature', shape: '9:16' }));
    expect(tall.placements[0]!.frame.width).toBe(tall.width);
  });
  it('tilts scattered prints within their cells, the same way for the same seed', () => {
    const sizes = [landscape, portrait, square, landscape];
    const plan = planCollage(sizes, opts({ layout: 'scatter', tilt: 15, seed: 42, border: 12 }));
    const again = planCollage(sizes, opts({ layout: 'scatter', tilt: 15, seed: 42, border: 12 }));
    expect(again).toEqual(plan);
    const other = planCollage(sizes, opts({ layout: 'scatter', tilt: 15, seed: 43, border: 12 }));
    expect(other).not.toEqual(plan);
    const cell = 1000;
    for (const place of plan.placements) {
      expect(Math.abs(place.rotation)).toBeLessThanOrEqual(15);
      const rad = (place.rotation * Math.PI) / 180;
      const boundW =
        place.frame.width * Math.abs(Math.cos(rad)) + place.frame.height * Math.abs(Math.sin(rad));
      expect(boundW).toBeLessThanOrEqual(cell + 1e-6);
      expect(place.photo.width / place.photo.height).toBeCloseTo(
        place.crop.width / place.crop.height,
        9,
      );
    }
  });
  it('has no tilt when the most tilt is 0', () => {
    const plan = planCollage([square, square], opts({ layout: 'scatter', tilt: 0 }));
    expect(plan.placements.every((p) => p.rotation === 0)).toBe(true);
  });
  it('refuses too few or too many photos', () => {
    expect(() => planCollage([square], opts())).toThrow('at least two photos');
    expect(() =>
      planCollage(
        Array.from({ length: 61 }, () => square),
        opts(),
      ),
    ).toThrow('up to 60 photos');
  });
  it('refuses settings that leave no room', () => {
    expect(() => planCollage([square, square], opts({ width: 300, margin: 200 }))).toThrow(
      '2 photos do not fit',
    );
    expect(() => planCollage([square, square], opts({ width: 300, border: 100 }))).toThrow(
      'do not fit',
    );
    expect(() =>
      planCollage([square, square, square], opts({ layout: 'mosaic', width: 300, spacing: 200 })),
    ).not.toThrow();
    expect(() =>
      planCollage([square, square], opts({ layout: 'mosaic', width: 300, margin: 150 })),
    ).toThrow('do not fit');
  });
  it('handles sixty photos of mixed shapes', () => {
    const sizes = Array.from({ length: 60 }, (_, i) => [square, landscape, portrait][i % 3]!);
    for (const layout of ['grid', 'mosaic', 'feature', 'scatter'] as const) {
      const plan = planCollage(sizes, opts({ layout, width: 4000, spacing: 8 }));
      expect(plan.placements).toHaveLength(60);
      expect(plan.height).toBeGreaterThan(0);
    }
  });
});

describe('review probes', () => {
  it('keeps every mosaic photo whole and uncropped inside a border', () => {
    const sizes = [landscape, portrait, square, landscape];
    const plan = planCollage(
      sizes,
      opts({ layout: 'mosaic', width: 1200, spacing: 10, margin: 10, border: 40 }),
    );
    for (const [i, place] of plan.placements.entries()) {
      const size = sizes[i]!;
      expect(place.crop.x).toBeCloseTo(0, 6);
      expect(place.crop.y).toBeCloseTo(0, 6);
      expect(place.crop.width).toBeCloseTo(size.width, 6);
      expect(place.crop.height).toBeCloseTo(size.height, 6);
      expect(place.frame.x + place.frame.width).toBeLessThanOrEqual(1190 + 1e-6);
    }
    expect(disjoint(plan.placements)).toBe(true);
  });

  it('copes with extreme shapes, tiny photos and nonsense numbers', () => {
    const sliver: Size = { width: 1, height: 10_000 };
    const dot: Size = { width: 1, height: 1 };
    for (const layout of ['grid', 'mosaic', 'feature', 'scatter'] as const) {
      // A photo too thin to get a whole pixel is refused in words, never drawn as NaN.
      try {
        const plan = planCollage([sliver, dot, landscape], opts({ layout, width: 2000 }));
        expect(Number.isFinite(plan.height)).toBe(true);
        for (const place of plan.placements) {
          for (const value of Object.values(place.photo)) expect(Number.isFinite(value)).toBe(true);
        }
      } catch (error) {
        expect(error).toBeInstanceOf(ToolError);
      }
      const odd = planCollage(
        [square, square],
        opts({
          layout,
          width: 2000,
          spacing: Number.NaN,
          margin: -5,
          columns: 99,
          tilt: Number.NaN,
        }),
      );
      expect(odd.placements).toHaveLength(2);
    }
  });
});

describe('output', () => {
  it('names the file and picks the background', () => {
    expect(outputName({ layout: 'mosaic', format: 'jpeg' })).toBe('collage-mosaic.jpg');
    expect(outputName({ layout: 'grid', format: 'png' })).toBe('collage-grid.png');
    expect(backgroundFor({ format: 'png', transparent: true, background: '#123456' })).toBeNull();
    expect(backgroundFor({ format: 'jpeg', transparent: true, background: '#123456' })).toBe(
      '#123456',
    );
  });
});

describe('copy', () => {
  it('describes reordering the way the file list does it: move buttons, not dragging', () => {
    const copy = [meta.intro, ...meta.faq.map((item) => item.a)].join(' ');
    expect(copy).not.toMatch(/drag (the|a) (photo|list)|drag the photos/i);
    expect(copy).toMatch(/move up|move down/i);
  });
});
