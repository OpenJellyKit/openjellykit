import { describe, expect, it } from 'vitest';
import { checkOutputSize, LARGE_CANVAS_PIXELS, SMALL_CANVAS_PIXELS } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { backgroundFor, outputName, outputType, planFor } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const landscape = { width: 1200, height: 800 };
const portrait = { width: 600, height: 900 };

describe('planFor', () => {
  it('starts as a two-column grid with cells as large as the largest picture', () => {
    const plan = planFor([landscape, portrait, landscape], base);
    expect(plan).toMatchObject({ width: 2400, height: 1800 });
    expect(plan.placements[1]).toEqual({ x: 1500, y: 0, width: 600, height: 900 });
  });

  it('passes every option through', () => {
    const plan = planFor([landscape, portrait], {
      ...base,
      layout: 'horizontal',
      match: 'smallest',
      alignY: 'top',
      spacing: 20,
      padding: 10,
    });
    expect(plan.placements).toEqual([
      { x: 10, y: 10, width: 1200, height: 800 },
      { x: 1230, y: 10, width: 533, height: 800 },
    ]);
    expect(plan).toMatchObject({ width: 10 + 1200 + 20 + 533 + 10, height: 820 });

    const stacked = planFor([landscape, portrait], {
      ...base,
      layout: 'vertical',
      alignX: 'left',
    });
    expect(stacked.placements[1]).toEqual({ x: 0, y: 800, width: 600, height: 900 });

    const grid = planFor([landscape, portrait, portrait], {
      ...base,
      columns: 3,
      match: 'largest',
    });
    expect(grid).toMatchObject({ width: 3600, height: 900 });
  });

  it('refuses no pictures with a plain message', () => {
    expect(() => planFor([], base)).toThrow('Add at least one image.');
  });
});

describe('backgroundFor', () => {
  it('keeps transparency only where the format has it', () => {
    expect(backgroundFor({ format: 'png', transparent: true, background: '#000000' })).toBe(
      undefined,
    );
    expect(backgroundFor({ format: 'webp', transparent: true, background: '#000000' })).toBe(
      undefined,
    );
    expect(backgroundFor({ format: 'jpeg', transparent: true, background: '#123456' })).toBe(
      '#123456',
    );
    expect(backgroundFor({ format: 'png', transparent: false, background: '#ffffff' })).toBe(
      '#ffffff',
    );
  });
});

describe('outputType and outputName', () => {
  it('maps formats and names the layout', () => {
    expect(outputType('png')).toBe('image/png');
    expect(outputType('jpeg')).toBe('image/jpeg');
    expect(outputType('webp')).toBe('image/webp');
    expect(outputName('horizontal', 'jpeg')).toBe('combined-side-by-side.jpg');
    expect(outputName('vertical', 'png')).toBe('combined-top-to-bottom.png');
    expect(outputName('grid', 'webp')).toBe('combined-grid.webp');
  });
});

describe('screenshot stacks against the canvas limits', () => {
  const screenshot = { width: 1170, height: 2532 };
  const stack = (count: number) =>
    planFor(Array<typeof screenshot>(count).fill(screenshot), {
      ...base,
      layout: 'vertical',
      match: 'smallest',
    });

  it('fits six phone screenshots on a computer but only five on an iPhone or iPad', () => {
    expect(() => checkOutputSize(stack(6), LARGE_CANVAS_PIXELS)).not.toThrow();
    expect(() => checkOutputSize(stack(7), LARGE_CANVAS_PIXELS)).toThrow(ToolError);
    expect(() => checkOutputSize(stack(5), SMALL_CANVAS_PIXELS)).not.toThrow();
    expect(() => checkOutputSize(stack(6), SMALL_CANVAS_PIXELS)).toThrow(ToolError);
  });
});
