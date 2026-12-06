import { describe, expect, it } from 'vitest';
import {
  classify,
  describeKind,
  drawable,
  layout,
  measures,
  solveTriangle,
  triangleReadout,
  type Triangle,
} from './logic';
import type { Options } from './options';

const empty: Options = { a: '', b: '', c: '', angleA: '', angleB: '', angleC: '', decimals: 3 };
const solve = (values: Partial<Options>) => solveTriangle({ ...empty, ...values });
const one = (values: Partial<Options>): Triangle => {
  const [first] = solve(values).triangles;
  if (!first) throw new Error('no triangle');
  return first;
};

function expectTriangle(actual: Triangle, expected: Triangle, digits = 6) {
  for (const key of ['a', 'b', 'c', 'A', 'B', 'C'] as const) {
    expect(actual[key], key).toBeCloseTo(expected[key], digits);
  }
}

const deg = (rad: number) => (rad * 180) / Math.PI;

describe('solveTriangle', () => {
  it('solves the 3-4-5 right triangle from its sides', () => {
    const t = one({ a: '3', b: '4', c: '5' });
    expectTriangle(t, {
      a: 3,
      b: 4,
      c: 5,
      A: deg(Math.atan2(3, 4)),
      B: deg(Math.atan2(4, 3)),
      C: 90,
    });
    expect(classify(t)).toEqual({ sides: 'scalene', angles: 'right' });
    expect(measures(t).area).toBeCloseTo(6, 12);
    expect(measures(t).inradius).toBeCloseTo(1, 12);
    expect(measures(t).circumradius).toBeCloseTo(2.5, 12);
    expect(measures(t).heights[2]).toBeCloseTo(2.4, 12);
    expect(measures(t).medians[2]).toBeCloseTo(2.5, 12);
  });

  it('solves an equilateral triangle from any three values that fix it', () => {
    const expected = { a: 2, b: 2, c: 2, A: 60, B: 60, C: 60 };
    expectTriangle(one({ a: '2', b: '2', c: '2' }), expected);
    expectTriangle(one({ a: '2', b: '2', angleC: '60' }), expected);
    expectTriangle(one({ c: '2', angleA: '60', angleB: '60' }), expected);
    expectTriangle(one({ a: '2', angleA: '60', angleB: '60' }), expected);
    expect(describeKind(one({ a: '2', b: '2', c: '2' }))).toBe('equilateral, acute triangle');
    expect(measures(one({ a: '2', b: '2', c: '2' })).area).toBeCloseTo(Math.sqrt(3), 12);
  });

  it('solves side-angle-side with the law of cosines', () => {
    // a² = 9² + 12² − 2·9·12·cos 40°
    const a = Math.sqrt(81 + 144 - 216 * Math.cos((40 * Math.PI) / 180));
    const t = one({ b: '9', c: '12', angleA: '40' });
    expect(solve({ b: '9', c: '12', angleA: '40' }).method).toBe('SAS');
    expect(t.a).toBeCloseTo(a, 10);
    expect(t.A + t.B + t.C).toBeCloseTo(180, 10);
    expect(measures(t).area).toBeCloseTo(0.5 * 9 * 12 * Math.sin((40 * Math.PI) / 180), 10);
  });

  it('solves an obtuse side-angle-side triangle', () => {
    const t = one({ a: '5', b: '7', angleC: '120' });
    expect(t.c).toBeCloseTo(Math.sqrt(25 + 49 + 35), 10);
    expect(classify(t).angles).toBe('obtuse');
  });

  it('gives both triangles in the ambiguous case', () => {
    // a = 6, b = 8, A = 30°: sin B = 8·0.5/6 = 2/3.
    const result = solve({ a: '6', b: '8', angleA: '30' });
    expect(result.method).toBe('SSA');
    expect(result.triangles).toHaveLength(2);
    const B1 = deg(Math.asin(2 / 3));
    expect(result.triangles[0]?.B).toBeCloseTo(B1, 10);
    expect(result.triangles[1]?.B).toBeCloseTo(180 - B1, 10);
    for (const t of result.triangles) {
      expect(t.A + t.B + t.C).toBeCloseTo(180, 10);
      expect(t.a / Math.sin((t.A * Math.PI) / 180)).toBeCloseTo(
        t.c / Math.sin((t.C * Math.PI) / 180),
        9,
      );
    }
  });

  it('gives one triangle when the opposite side is the longer one', () => {
    const result = solve({ a: '10', b: '8', angleA: '30' });
    expect(result.triangles).toHaveLength(1);
  });

  it('gives one right triangle when the opposite side just reaches', () => {
    const result = solve({ a: '4', b: '8', angleA: '30' });
    expect(result.triangles).toHaveLength(1);
    expect(result.triangles[0]?.B).toBeCloseTo(90, 6);
  });

  it('accepts the Unicode minus only to refuse it as negative, and spaces around values', () => {
    expect(() => solve({ a: '−3', b: '4', c: '5' })).toThrow('Side a must be greater than zero.');
    expectTriangle(one({ a: ' 3 ', b: '4', c: '5 ' }), one({ a: '3', b: '4', c: '5' }));
  });

  it('handles very large and very small triangles', () => {
    const big = one({ a: '3e11', b: '4e11', c: '5e11' });
    expect(big.C).toBeCloseTo(90, 9);
    const small = one({ a: '3e-6', b: '4e-6', c: '5e-6' });
    expect(measures(small).area).toBeCloseTo(6e-12, 20);
  });

  it('explains every impossible or incomplete set of values', () => {
    expect(() => solve({})).toThrow('Fill in exactly three of the six values');
    expect(() => solve({ a: '3', b: '4' })).toThrow('Fill in exactly three');
    expect(() => solve({ a: '3', b: '4', c: '5', angleA: '30' })).toThrow('Fill in exactly three');
    expect(() => solve({ angleA: '60', angleB: '60', angleC: '60' })).toThrow(
      'Three angles fix the shape but not the size.',
    );
    expect(() => solve({ a: '1', b: '2', c: '3' })).toThrow('These sides cannot meet');
    expect(() => solve({ a: '1', b: '2', c: '10' })).toThrow('These sides cannot meet');
    expect(() => solve({ a: '3', angleA: '100', angleB: '80' })).toThrow('add up to 180° or more');
    expect(() => solve({ a: '3', b: '10', angleA: '60' })).toThrow('No triangle fits');
    expect(() => solve({ a: '3', b: '4', angleA: '180' })).toThrow(
      'Angle A must be less than 180°.',
    );
    expect(() => solve({ a: '0', b: '4', c: '5' })).toThrow('Side a must be greater than zero.');
    expect(() => solve({ a: 'x', b: '4', c: '5' })).toThrow('Side a is not a number.');
    expect(() => solve({ a: 'Infinity', b: '4', c: '5' })).toThrow('not a number');
    expect(() => solve({ a: '1e13', b: '1e13', c: '1e13' })).toThrow('Keep lengths between');
  });

  it('keeps needle-thin triangles accurate, whichever side is the short one', () => {
    // Isosceles with apex angle θ: the short side is 2 sin(θ/2), area ½ sin θ.
    const theta = 2 * Math.asin(0.5e-9);
    for (const values of [
      { a: '0.000000001', b: '1', c: '1' },
      { a: '1', b: '0.000000001', c: '1' },
      { a: '1', b: '1', c: '0.000000001' },
    ]) {
      const t = one(values);
      const small = Math.min(t.A, t.B, t.C);
      expect(small / deg(theta)).toBeCloseTo(1, 9);
      const m = measures(t);
      expect(m.area / (0.5 * Math.sin(theta))).toBeCloseTo(1, 9);
      expect(m.circumradius).toBeCloseTo(0.5, 9);
    }
    const t = one({ a: '0.0000001', b: '1', c: '1' });
    expect(measures(t).area / 5e-8).toBeCloseTo(1, 9);
  });

  it('keeps a thin given angle between two sides exactly as given', () => {
    const t = one({ b: '1', c: '1', angleA: '0.000001' });
    expect(t.A).toBe(0.000001);
    expect(t.a / (2 * Math.sin((0.0000005 * Math.PI) / 180))).toBeCloseTo(1, 9);
    expect(t.B).toBeCloseTo(90 - 0.0000005, 9);
  });

  it('solves two sides with an angle between them close to 180°', () => {
    const t = one({ b: '1', c: '1', angleA: '179.99999' });
    expect(t.A).toBe(179.99999);
    expect(t.a).toBeCloseTo(2, 9);
    expect(t.B).toBeCloseTo(0.000005, 12);
  });
});

describe('triangleReadout', () => {
  it('summarises one triangle and tables its sides and angles', () => {
    const readout = triangleReadout({ ...empty, a: '3', b: '4', c: '5' });
    expect(readout.summary).toEqual({ tone: 'ok', text: 'Solved: scalene, right triangle.' });
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows[2]).toEqual(['c', '5', '90°', '1.571']);
  });

  it('labels the two triangles of the ambiguous case', () => {
    const readout = triangleReadout({ ...empty, a: '6', b: '8', angleA: '30', decimals: 1 });
    expect(readout.summary?.tone).toBe('info');
    const titles = readout.sections.flatMap((section) =>
      section.kind === 'table' && section.title ? [section.title] : [],
    );
    expect(titles).toEqual(['Triangle 1', 'Triangle 2']);
  });

  it('respects the decimal places chosen', () => {
    const readout = triangleReadout({ ...empty, b: '9', c: '12', angleA: '40', decimals: 0 });
    const table = readout.sections[0];
    expect(table?.kind === 'table' && table.rows[0]?.[1]).toBe('8');
  });
});

describe('layout', () => {
  it('fits the drawing in the box with the right shape', () => {
    const t = one({ a: '3', b: '4', c: '5' });
    const { points, width, height } = layout(t, 240, 24);
    expect(Math.max(width, height)).toBeCloseTo(240, 9);
    const side = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const ab = side(points.A, points.B);
    expect(side(points.B, points.C) / ab).toBeCloseTo(3 / 5, 9);
    expect(side(points.A, points.C) / ab).toBeCloseTo(4 / 5, 9);
    for (const p of [points.A, points.B, points.C]) {
      expect(p[0]).toBeGreaterThanOrEqual(0);
      expect(p[1]).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps an obtuse angle at A on the page', () => {
    const t = one({ b: '5', c: '2', angleA: '150' });
    const { points } = layout(t);
    expect(Math.min(points.A[0], points.B[0], points.C[0])).toBeCloseTo(24, 9);
  });

  it('draws nothing for values that do not solve', () => {
    expect(drawable({ ...empty, a: '1' }).triangles).toEqual([]);
  });
});
