import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  buildCss,
  clipPathValue,
  outline,
  parsePoints,
  PRESETS,
  previewSize,
  regularPolygon,
  type Point,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const at = (patch: Partial<Options>): Options => ({ ...base, ...patch });

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('parsePoints', () => {
  it('reads percentages', () => {
    expect(parsePoints('50% 0%, 100% 100%, 0% 100%')).toEqual([
      [50, 0],
      [100, 100],
      [0, 100],
    ]);
  });

  it('takes bare numbers, decimals, negatives, extra spaces and a pasted polygon()', () => {
    expect(parsePoints('polygon(12.5 0,  100%   -10% ,0 100%);')).toEqual([
      [12.5, 0],
      [100, -10],
      [0, 100],
    ]);
  });

  it('accepts line breaks between points', () => {
    expect(parsePoints('0% 0%,\n100% 0%,\n50% 100%')).toHaveLength(3);
  });

  it('explains every way a list can be wrong', () => {
    expect(messageOf(() => parsePoints('   '))).toMatch(/at least three points/);
    expect(messageOf(() => parsePoints('0 0, 1 1'))).toMatch(/there are 2/);
    expect(messageOf(() => parsePoints('0 0, 10px 5px, 1 1'))).toBe(
      '“10px 5px” is not a point. Write it as two percentages, such as 25% 75%.',
    );
    expect(messageOf(() => parsePoints('0 0, 50 999, 1 1'))).toMatch(/outside the range/);
    expect(messageOf(() => parsePoints('0 0, 😀 1, 1 1'))).toMatch(/😀 1/);
  });

  it('refuses an enormous list quickly', () => {
    const many = Array.from({ length: 10_000 }, () => '1 1').join(',');
    expect(messageOf(() => parsePoints(many))).toMatch(/at most 64/);
  });
});

describe('presets', () => {
  it('keeps every preset point inside the box', () => {
    for (const points of Object.values(PRESETS)) {
      for (const [x, y] of points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(100);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(100);
      }
    }
  });

  it('builds a regular pentagon starting at the top', () => {
    const pentagon = regularPolygon(5);
    expect(pentagon[0]).toEqual([50, 0]);
    // 50 + 50·cos(-18°) = 97.55, 50 + 50·sin(-18°) = 34.55
    expect(pentagon[1]).toEqual([97.55, 34.55]);
  });

  it('puts a star’s inner corners on the lines between its points', () => {
    const star = PRESETS.star;
    expect(star).toHaveLength(10);
    // The inner corner between point 0 and point 1 lies on the segment from point 0 to point 2.
    const [p0, inner, , , p2] = [star[0], star[1], star[2], star[3], star[4]] as Point[];
    const cross =
      ((p2?.[0] ?? 0) - (p0?.[0] ?? 0)) * ((inner?.[1] ?? 0) - (p0?.[1] ?? 0)) -
      ((p2?.[1] ?? 0) - (p0?.[1] ?? 0)) * ((inner?.[0] ?? 0) - (p0?.[0] ?? 0));
    expect(Math.abs(cross)).toBeLessThan(5);
  });
});

describe('clipPathValue', () => {
  it('writes a preset polygon', () => {
    expect(clipPathValue(at({ shape: 'polygon', preset: 'triangle' }))).toBe(
      'polygon(50% 0%, 100% 100%, 0% 100%)',
    );
  });

  it('writes custom points as typed', () => {
    expect(
      clipPathValue(at({ shape: 'polygon', preset: 'custom', points: '0 0, 100 0, 33.333 100' })),
    ).toBe('polygon(0% 0%, 100% 0%, 33.33% 100%)');
  });

  it('writes circles and ellipses with their centres', () => {
    expect(clipPathValue(at({ shape: 'circle', radius: 40, centerX: 50, centerY: 25 }))).toBe(
      'circle(40% at 50% 25%)',
    );
    expect(
      clipPathValue(at({ shape: 'ellipse', radiusX: 50, radiusY: 30, centerX: 50, centerY: 50 })),
    ).toBe('ellipse(50% 30% at 50% 50%)');
  });

  it('writes inset with and without rounding', () => {
    expect(
      clipPathValue(at({ shape: 'inset', top: 5, right: 10, bottom: 15, left: 20, round: 12 })),
    ).toBe('inset(5% 10% 15% 20% round 12px)');
    expect(clipPathValue(at({ shape: 'inset', round: 0 }))).not.toContain('round');
  });

  it('wraps the value in a rule', () => {
    expect(buildCss(at({ preset: 'rhombus' }))).toBe(
      '.clipped {\n  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);\n}',
    );
  });
});

describe('outline', () => {
  it('resolves a percentage circle radius against the diagonal over √2', () => {
    // 300 × 400: hypot = 500, / √2 = 353.55; 50% of that is 176.78.
    const shape = outline(at({ shape: 'circle', radius: 50 }), 300, 400);
    expect(shape.kind).toBe('ellipse');
    if (shape.kind === 'ellipse') {
      expect(shape.rx).toBeCloseTo(176.78, 2);
      expect(shape.cx).toBe(150);
      expect(shape.cy).toBe(200);
    }
  });

  it('measures ellipse radii against width and height', () => {
    const shape = outline(at({ shape: 'ellipse', radiusX: 50, radiusY: 25 }), 200, 100);
    expect(shape).toMatchObject({ rx: 100, ry: 25 });
  });

  it('scales insets that cross down in proportion, as CSS does', () => {
    const shape = outline(
      at({ shape: 'inset', top: 80, bottom: 80, left: 0, right: 0, round: 0 }),
      100,
      100,
    );
    expect(shape).toMatchObject({ kind: 'rect', y: 50, height: 0 });
  });

  it('limits the corner radius to half the inset box', () => {
    const shape = outline(
      at({ shape: 'inset', top: 0, right: 0, bottom: 0, left: 0, round: 400 }),
      100,
      60,
    );
    expect(shape).toMatchObject({ radius: 30 });
  });

  it('maps polygon points to pixels', () => {
    const shape = outline(at({ preset: 'triangle' }), 200, 100);
    expect(shape).toEqual({
      kind: 'polygon',
      points: [
        [100, 0],
        [200, 100],
        [0, 100],
      ],
    });
  });
});

describe('previewSize', () => {
  it('uses the sample size without an image', () => {
    expect(previewSize(null)).toEqual({ width: 800, height: 600 });
  });

  it('keeps small images as they are and shrinks large ones to 1200 px', () => {
    expect(previewSize({ width: 640, height: 480 })).toEqual({ width: 640, height: 480 });
    expect(previewSize({ width: 6000, height: 4000 })).toEqual({ width: 1200, height: 800 });
    expect(previewSize({ width: 1, height: 20000 })).toEqual({ width: 1, height: 1200 });
  });
});
