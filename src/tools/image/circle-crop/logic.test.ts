import { defaultValues } from '@/lib/fields';
import { describe, expect, it } from 'vitest';
import { planCircle, previewSize } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const opts = (over: Partial<Options>): Options => ({ ...base, ...over });
const message = 'Zoom, position and ring must be numbers within their ranges.';

describe('planCircle', () => {
  it('centres the largest circle in a landscape picture at full resolution', () => {
    expect(planCircle({ width: 400, height: 300 }, base)).toEqual({
      sx: 50,
      sy: 0,
      side: 300,
      diameter: 300,
      ring: 0,
    });
  });

  it('centres it in a portrait picture', () => {
    expect(planCircle({ width: 300, height: 500 }, base)).toMatchObject({
      sx: 0,
      sy: 100,
      side: 300,
    });
  });

  it('slides the square edge to edge with the position sliders', () => {
    expect(planCircle({ width: 400, height: 300 }, opts({ x: -100 })).sx).toBe(0);
    expect(planCircle({ width: 400, height: 300 }, opts({ x: 100 })).sx).toBe(100);
    expect(planCircle({ width: 400, height: 300 }, opts({ x: 50 })).sx).toBe(75);
    // The square fills the height, so there is no room to move up or down.
    expect(planCircle({ width: 400, height: 300 }, opts({ y: 100 })).sy).toBe(0);
  });

  it('zooms in by cutting a smaller square, which always stays inside the picture', () => {
    const plan = planCircle({ width: 400, height: 300 }, opts({ zoom: 200, x: 100, y: -100 }));
    expect(plan).toMatchObject({ side: 150, sx: 250, sy: 0, diameter: 150 });
    expect(plan.sx + plan.side).toBeLessThanOrEqual(400);
    const deepest = planCircle({ width: 400, height: 300 }, opts({ zoom: 500, y: 100 }));
    expect(deepest.side).toBe(60);
    expect(deepest.sy + deepest.side).toBe(300);
  });

  it('scales to a chosen diameter, up or down', () => {
    expect(planCircle({ width: 4000, height: 3000 }, opts({ size: '256' })).diameter).toBe(256);
    expect(planCircle({ width: 40, height: 30 }, opts({ size: '1024' })).diameter).toBe(1024);
  });

  it('sizes the ring as a share of the diameter', () => {
    expect(planCircle({ width: 400, height: 400 }, opts({ size: '512', outline: 5 })).ring).toBe(
      25.6,
    );
    expect(planCircle({ width: 400, height: 400 }, opts({ outline: 15 })).ring).toBe(60);
  });

  it('handles a one-pixel picture and a very thin strip', () => {
    expect(planCircle({ width: 1, height: 1 }, base)).toMatchObject({ diameter: 1, side: 1 });
    const strip = planCircle({ width: 10_000, height: 1 }, opts({ zoom: 500 }));
    expect(strip.diameter).toBe(1);
    expect(strip.side).toBeCloseTo(0.2, 12);
  });

  it('refuses values outside the controls’ ranges and empty pictures', () => {
    for (const over of [
      { zoom: 99 },
      { zoom: 501 },
      { x: -101 },
      { y: 101 },
      { outline: 16 },
      { zoom: Number.NaN },
    ]) {
      expect(() => planCircle({ width: 10, height: 10 }, opts(over))).toThrow(message);
    }
    expect(() => planCircle({ width: 0, height: 10 }, base)).toThrow(message);
  });
});

describe('previewSize', () => {
  it('is a square of the diameter, or one pixel without a picture or with bad values', () => {
    expect(previewSize({ width: 400, height: 300 }, base)).toEqual({ width: 300, height: 300 });
    expect(previewSize(null, base)).toEqual({ width: 1, height: 1 });
    expect(previewSize({ width: 400, height: 300 }, opts({ zoom: 0 }))).toEqual({
      width: 1,
      height: 1,
    });
  });
});
