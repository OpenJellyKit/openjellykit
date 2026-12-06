import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  assertDrawable,
  canvasSize,
  filename,
  gradientLine,
  isDrawable,
  meshPoints,
  noiseTile,
  palette,
  patternTile,
  requestedSize,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('sizes', () => {
  it('maps presets to their pixel sizes', () => {
    expect(requestedSize(base)).toEqual({ width: 1920, height: 1080 });
    expect(requestedSize({ ...base, size: 'desktop-4k' })).toEqual({ width: 3840, height: 2160 });
    expect(requestedSize({ ...base, size: 'phone-tall' })).toEqual({ width: 1179, height: 2556 });
    expect(requestedSize({ ...base, size: 'custom', width: 640.4, height: 480 })).toEqual({
      width: 640,
      height: 480,
    });
  });

  it('accepts every preset and refuses what iPhones cannot draw', () => {
    for (const size of [
      'desktop-hd',
      'desktop-qhd',
      'desktop-4k',
      'phone',
      'phone-tall',
      'square',
      'banner',
    ] as const) {
      expect(isDrawable(requestedSize({ ...base, size }))).toBe(true);
    }
    expect(isDrawable({ width: 4096, height: 4096 })).toBe(true);
    expect(isDrawable({ width: 4097, height: 4096 })).toBe(false);
    expect(isDrawable({ width: 8192, height: 2048 })).toBe(true);
    expect(isDrawable({ width: 8193, height: 16 })).toBe(false);
    expect(isDrawable({ width: 0, height: 100 })).toBe(false);
  });

  it('throws a readable error for an oversized custom size, and keeps the canvas safe', () => {
    const huge: Options = { ...base, size: 'custom', width: 8000, height: 8000 };
    expect(() => assertDrawable(huge)).toThrow(
      '8000 × 8000 is more than this tool draws. Keep each side to 8,192 pixels',
    );
    expect(canvasSize(huge)).toEqual({ width: 1920, height: 1080 });
    expect(canvasSize({ ...base, size: 'custom', width: Number.NaN, height: 10 })).toEqual({
      width: 1,
      height: 10,
    });
  });

  it('names the download after the style and size', () => {
    expect(filename(base)).toBe('background-mesh-1920x1080');
  });
});

describe('gradientLine', () => {
  it('follows CSS angles: 0° up, 90° right, 180° down', () => {
    expect(gradientLine(100, 50, 90)).toEqual({ x0: 0, y0: 25, x1: 100, y1: 25 });
    expect(gradientLine(100, 50, 180)).toEqual({ x0: 50, y0: 0, x1: 50, y1: 50 });
    expect(gradientLine(100, 50, 0)).toEqual({ x0: 50, y0: 50, x1: 50, y1: 0 });
    expect(gradientLine(100, 50, 360)).toEqual(gradientLine(100, 50, 0));
  });

  it('runs corner to corner at 45° on a square', () => {
    expect(gradientLine(100, 100, 45)).toEqual({ x0: 0, y0: 100, x1: 100, y1: 0 });
  });

  it('is long enough to reach the corners on a wide box', () => {
    const { x0, y0, x1, y1 } = gradientLine(1920, 1080, 135);
    const length = Math.hypot(x1 - x0, y1 - y0);
    // CSS: |w sin a| + |h cos a| for the gradient line length.
    expect(length).toBeCloseTo(1920 * Math.SQRT1_2 + 1080 * Math.SQRT1_2, 1);
  });
});

describe('palette and mesh', () => {
  it('uses as many colors as chosen', () => {
    expect(palette(base)).toEqual(['#1e1b4b', '#7c3aed', '#0b7c78', '#f59e0b']);
    expect(palette({ ...base, colors: '2' })).toEqual(['#1e1b4b', '#7c3aed']);
  });

  it('places one spot per color, inside the canvas, the same way for a seed', () => {
    const points = meshPoints(palette(base), 3);
    expect(points).toHaveLength(4);
    expect(meshPoints(palette(base), 3)).toEqual(points);
    expect(meshPoints(palette(base), 4)).not.toEqual(points);
    for (const point of points) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(1);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(1);
    }
  });

  it('puts four spots in four different quarters', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const quarters = meshPoints(['a', 'b', 'c', 'd'], seed).map(
        (point) => `${Math.floor(point.x * 2)}${Math.floor(point.y * 2)}`,
      );
      expect(new Set(quarters).size).toBe(4);
    }
  });
});

describe('noiseTile', () => {
  it('makes grey RGBA pixels of one opacity', () => {
    const tile = noiseTile(4, 100, 7);
    expect(tile).toHaveLength(64);
    for (let index = 0; index < tile.length; index += 4) {
      expect(tile[index]).toBe(tile[index + 1]);
      expect(tile[index]).toBe(tile[index + 2]);
      expect(tile[index + 3]).toBe(128);
    }
  });

  it('is transparent at zero, repeatable, and capped in size', () => {
    expect(noiseTile(2, 0).filter((_, index) => index % 4 === 3)).toEqual(
      new Uint8ClampedArray([0, 0, 0, 0]),
    );
    expect(noiseTile(8, 50, 3)).toEqual(noiseTile(8, 50, 3));
    expect(noiseTile(99_999, 50)).toHaveLength(1024 * 1024 * 4);
  });
});

describe('patternTile', () => {
  const pattern = (pattern: Options['pattern'], spacing: number, mark: number) =>
    patternTile({ ...base, kind: 'pattern', pattern, spacing, mark });

  it('centres a dot in each cell', () => {
    expect(pattern('dots', 40, 10)).toEqual({
      tile: 40,
      shapes: [{ type: 'circle', cx: 20, cy: 20, r: 5 }],
    });
  });

  it('draws grid lines and stripes of the chosen thickness', () => {
    expect(pattern('grid', 20, 2).shapes).toEqual([
      { type: 'rect', x: 0, y: 0, width: 20, height: 2 },
      { type: 'rect', x: 0, y: 0, width: 2, height: 20 },
    ]);
    expect(pattern('stripes', 30, 10).shapes).toEqual([
      { type: 'rect', x: 0, y: 0, width: 10, height: 30 },
    ]);
  });

  it('makes checks on a tile twice the spacing', () => {
    expect(pattern('checks', 25, 3)).toEqual({
      tile: 50,
      shapes: [
        { type: 'rect', x: 0, y: 0, width: 25, height: 25 },
        { type: 'rect', x: 25, y: 25, width: 25, height: 25 },
      ],
    });
  });

  it('keeps a mark smaller than its cell so the pattern never fills solid', () => {
    expect(pattern('stripes', 8, 200).shapes[0]).toMatchObject({ width: 7 });
    expect(pattern('dots', 1, 1).tile).toBe(8);
  });
});
