import { describe, expect, it } from 'vitest';
import { defaultValues, isVisible, parseValues } from '@/lib/fields';
import { formatMeasure, measure, shapeReadout, solveCircle, type MeasureKey } from './logic';
import { fields, SHAPES_2D, SHAPES_3D, type Options } from './options';

const base = defaultValues(fields) as Options;
const figures = (values: Partial<Options>) => {
  const out: Partial<Record<MeasureKey, number>> = {};
  for (const figure of measure({ ...base, ...values })) out[figure.key] = figure.value;
  return out;
};
const { PI } = Math;

describe('measure, 2D', () => {
  it('square and rectangle', () => {
    expect(figures({ shape: 'square', side: 4 })).toEqual({
      area: 16,
      perimeter: 16,
      diagonal: 4 * Math.SQRT2,
    });
    expect(figures({ shape: 'rectangle', length: 6, width: 8 })).toEqual({
      area: 48,
      perimeter: 28,
      diagonal: 10,
    });
  });

  it('triangle from three sides by Heron’s formula', () => {
    const right = figures({ shape: 'triangle', sideA: 3, sideB: 4, sideC: 5 });
    expect(right.area).toBeCloseTo(6, 12);
    expect(right.perimeter).toBe(12);
    expect(right.heightTo).toBeCloseTo(4, 12);
    expect(figures({ shape: 'triangle', sideA: 2, sideB: 2, sideC: 2 }).area).toBeCloseTo(
      Math.sqrt(3),
      12,
    );
    // A needle: the naive Heron formula loses most digits here.
    const needle = figures({ shape: 'triangle', sideA: 1e5, sideB: 1e5, sideC: 1e-3 });
    expect(needle.area).toBeCloseTo(0.5 * 1e-3 * Math.sqrt(1e10 - 0.25e-6), 6);
  });

  it('circle, ellipse, sector and ring', () => {
    expect(figures({ shape: 'circle', radius: 1 })).toEqual({
      area: PI,
      circumference: 2 * PI,
      diameter: 2,
    });
    const circle = figures({ shape: 'ellipse', semiMajor: 2, semiMinor: 2 });
    expect(circle.perimeter).toBeCloseTo(4 * PI, 12);
    // Reference: the complete elliptic integral of the second kind gives 48.4422411 for a = 10, b = 5.
    expect(figures({ shape: 'ellipse', semiMajor: 10, semiMinor: 5 }).perimeter).toBeCloseTo(
      48.4422411,
      5,
    );
    const half = figures({ shape: 'sector', radius: 2, angle: 180 });
    expect(half.area).toBeCloseTo(2 * PI, 12);
    expect(half.arcLength).toBeCloseTo(2 * PI, 12);
    expect(half.perimeter).toBeCloseTo(2 * PI + 4, 12);
    expect(figures({ shape: 'sector', radius: 2, angle: 360 }).perimeter).toBeCloseTo(4 * PI, 12);
    expect(figures({ shape: 'annulus', radius: 3, innerRadius: 2 }).area).toBeCloseTo(5 * PI, 12);
  });

  it('trapezoid, parallelogram and regular polygons', () => {
    const trap = figures({ shape: 'trapezoid', longBase: 10, shortBase: 4, height: 4 });
    expect(trap).toEqual({ area: 28, perimeter: 24, legLength: 5 });
    expect(figures({ shape: 'parallelogram', base: 8, slantSide: 5, height: 4 })).toEqual({
      area: 32,
      perimeter: 26,
    });
    const hexagon = figures({ shape: 'polygon', sides: 6, side: 2 });
    expect(hexagon.area).toBeCloseTo(6 * Math.sqrt(3), 12);
    expect(hexagon.circumradius).toBeCloseTo(2, 12);
    expect(hexagon.apothem).toBeCloseTo(Math.sqrt(3), 12);
    expect(hexagon.interiorAngle).toBeCloseTo(120, 12);
    expect(figures({ shape: 'polygon', sides: 4, side: 3 }).area).toBeCloseTo(9, 12);
    // Many sides approach the circumscribed circle.
    const many = figures({ shape: 'polygon', sides: 1000, side: (2 * PI) / 1000 });
    expect(many.area).toBeCloseTo(PI, 4);
  });
});

describe('measure, 3D', () => {
  it('cube and box', () => {
    expect(figures({ shape: 'cube', side: 3 })).toEqual({
      volume: 27,
      surfaceArea: 54,
      spaceDiagonal: 3 * Math.sqrt(3),
    });
    expect(figures({ shape: 'cuboid', length: 2, width: 3, height: 6 })).toEqual({
      volume: 36,
      surfaceArea: 72,
      spaceDiagonal: 7,
    });
  });

  it('round solids', () => {
    const sphere = figures({ shape: 'sphere', radius: 3 });
    expect(sphere.volume).toBeCloseTo(36 * PI, 10);
    expect(sphere.surfaceArea).toBeCloseTo(36 * PI, 10);
    const hemi = figures({ shape: 'hemisphere', radius: 3 });
    expect(hemi.volume).toBeCloseTo(18 * PI, 10);
    expect(hemi.surfaceArea).toBeCloseTo(27 * PI, 10);
    const cylinder = figures({ shape: 'cylinder', radius: 2, height: 5 });
    expect(cylinder.volume).toBeCloseTo(20 * PI, 10);
    expect(cylinder.surfaceArea).toBeCloseTo(28 * PI, 10);
    const cone = figures({ shape: 'cone', radius: 3, height: 4 });
    expect(cone.volume).toBeCloseTo(12 * PI, 10);
    expect(cone.slantHeight).toBe(5);
    expect(cone.surfaceArea).toBeCloseTo(24 * PI, 10);
    const torus = figures({ shape: 'torus', ringRadius: 5, tubeRadius: 1 });
    expect(torus.volume).toBeCloseTo(10 * PI * PI, 10);
    expect(torus.surfaceArea).toBeCloseTo(20 * PI * PI, 10);
  });

  it('a frustum with equal radii is a cylinder, and with a zero-like top nears a cone', () => {
    const flat = figures({ shape: 'frustum', bottomRadius: 2, topRadius: 2, height: 5 });
    expect(flat.volume).toBeCloseTo(20 * PI, 10);
    expect(flat.lateralArea).toBeCloseTo(20 * PI, 10);
    const pointed = figures({ shape: 'frustum', bottomRadius: 3, topRadius: 1e-9, height: 4 });
    expect(pointed.volume).toBeCloseTo(12 * PI, 6);
  });

  it('square pyramid', () => {
    const pyramid = figures({ shape: 'pyramid', baseSide: 6, height: 4 });
    expect(pyramid.volume).toBe(48);
    expect(pyramid.slantHeight).toBe(5);
    expect(pyramid.surfaceArea).toBe(96);
  });
});

describe('errors', () => {
  it('explains every impossible size', () => {
    expect(() => measure({ ...base, shape: 'circle', radius: 0 })).toThrow(
      'Radius must be a number greater than zero.',
    );
    expect(() => measure({ ...base, shape: 'circle', radius: Number.NaN })).toThrow(
      'Radius must be a number greater than zero.',
    );
    expect(() => measure({ ...base, shape: 'cube', side: -1 })).toThrow('Side must be');
    expect(() => measure({ ...base, shape: 'cube', side: 2e9 })).toThrow('under one billion');
    expect(() => measure({ ...base, shape: 'triangle', sideA: 1, sideB: 2, sideC: 3 })).toThrow(
      'cannot form a triangle',
    );
    expect(() => measure({ ...base, shape: 'polygon', sides: 2.5 })).toThrow(
      'whole number of sides',
    );
    expect(() => measure({ ...base, shape: 'sector', angle: 0 })).toThrow('at most 360°');
    expect(() => measure({ ...base, shape: 'annulus', radius: 2, innerRadius: 2 })).toThrow(
      'inner radius must be smaller',
    );
    expect(() =>
      measure({ ...base, shape: 'trapezoid', longBase: 4, shortBase: 6, height: 2 }),
    ).toThrow('short parallel side must be shorter');
    expect(() =>
      measure({ ...base, shape: 'parallelogram', base: 4, slantSide: 2, height: 3 }),
    ).toThrow('cannot be more than its slanted side');
    expect(() => measure({ ...base, shape: 'torus', ringRadius: 1, tubeRadius: 2 })).toThrow(
      'tube radius must be smaller',
    );
  });

  it('works for every shape at its defaults', () => {
    for (const shape of [...SHAPES_2D, ...SHAPES_3D]) {
      const readout = shapeReadout({ ...base, shape });
      expect(readout.summary?.text, shape).toMatch(
        SHAPES_3D.includes(shape as never) ? /volume/ : /area/,
      );
    }
  });
});

describe('readout', () => {
  it('puts units on every figure and converts volume to litres', () => {
    const readout = shapeReadout({ ...base, shape: 'cube', side: 10, unit: 'cm', decimals: 2 });
    expect(readout.summary?.text).toBe('Cube: volume 1,000 cm³.');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '17.32 cm',
      '1',
      '0.26',
    ]);
  });

  it('converts imperial units to US gallons', () => {
    const readout = shapeReadout({
      ...base,
      shape: 'cuboid',
      length: 1,
      width: 1,
      height: 1,
      unit: 'ft',
    });
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.at(-1)?.value).toBe('7.481');
  });

  it('leaves the unit off when there is none', () => {
    expect(formatMeasure(12.5, 2, 'none', 1)).toBe('12.5');
    expect(formatMeasure(12.5, 2, 'm', 1)).toBe('12.5 m²');
    expect(formatMeasure(120, 0, 'm', 1)).toBe('120°');
    const readout = shapeReadout({ ...base, shape: 'sphere', unit: 'none' });
    expect(JSON.stringify(readout)).not.toContain('litres');
  });

  it('adds the approximation note for an ellipse only', () => {
    expect(shapeReadout({ ...base, shape: 'ellipse' }).sections.at(-1)).toMatchObject({
      kind: 'note',
    });
    expect(shapeReadout({ ...base, shape: 'circle' }).sections.some((x) => x.kind === 'note')).toBe(
      false,
    );
  });
});

describe('circle from any one measure', () => {
  const circle = (values: Partial<Options>) => figures({ shape: 'circle', ...values });

  it('starts from the radius by default, as before', () => {
    expect(base.circleFrom).toBe('radius');
    expect(circle({ radius: 3 })).toEqual({ area: 9 * PI, circumference: 6 * PI, diameter: 6 });
  });

  it('solves from a diameter', () => {
    expect(circle({ circleFrom: 'diameter', diameter: 10 })).toEqual({
      area: 25 * PI,
      circumference: 10 * PI,
      diameter: 10,
      radius: 5,
    });
  });

  it('solves from a circumference', () => {
    const c = circle({ circleFrom: 'circumference', circumference: 2 * PI });
    expect(c.circumference).toBe(2 * PI);
    expect(c.radius).toBeCloseTo(1, 14);
    expect(c.diameter).toBeCloseTo(2, 14);
    expect(c.area).toBeCloseTo(PI, 14);
    // A wheel 2 m round is 0.6366 m across.
    expect(circle({ circleFrom: 'circumference', circumference: 2 }).diameter).toBeCloseTo(
      0.63662,
      5,
    );
  });

  it('solves from an area', () => {
    const c = circle({ circleFrom: 'area', area: PI });
    expect(c.area).toBe(PI);
    expect(c.radius).toBeCloseTo(1, 14);
    expect(c.diameter).toBeCloseTo(2, 14);
    expect(c.circumference).toBeCloseTo(2 * PI, 14);
    // A 100 m² circle has a radius of 5.6419 m.
    expect(circle({ circleFrom: 'area', area: 100 }).radius).toBeCloseTo(5.641896, 6);
  });

  it('gives the same circle whichever measure it starts from', () => {
    const fromRadius = solveCircle('radius', 7.25);
    for (const known of ['diameter', 'circumference', 'area'] as const) {
      const again = solveCircle(known, fromRadius[known]);
      for (const key of ['radius', 'diameter', 'circumference', 'area'] as const) {
        expect(again[key] / fromRadius[key], `${known} → ${key}`).toBeCloseTo(1, 12);
      }
    }
  });

  it('keeps tiny and huge circles accurate', () => {
    expect(solveCircle('area', 1e-12).radius).toBeCloseTo(Math.sqrt(1e-12 / PI), 20);
    const huge = solveCircle('area', 1e9);
    expect(huge.radius).toBeCloseTo(17841.24116, 4);
    expect(circle({ circleFrom: 'circumference', circumference: 1e9 }).radius).toBeCloseTo(
      1e9 / (2 * PI),
      4,
    );
  });

  it('ignores the fields of the measures not chosen', () => {
    expect(circle({ circleFrom: 'diameter', diameter: 4, radius: 0, area: -1 }).area).toBe(4 * PI);
  });

  it('explains a missing, zero, negative or oversized measure', () => {
    const at = (values: Partial<Options>) => () => measure({ ...base, shape: 'circle', ...values });
    expect(at({ circleFrom: 'diameter', diameter: 0 })).toThrow(
      'Diameter must be a number greater than zero.',
    );
    expect(at({ circleFrom: 'circumference', circumference: -3 })).toThrow(
      'Circumference must be a number greater than zero.',
    );
    expect(at({ circleFrom: 'area', area: Number.NaN })).toThrow(
      'Area must be a number greater than zero.',
    );
    expect(at({ circleFrom: 'area', area: Number.POSITIVE_INFINITY })).toThrow(
      'Area must be a number greater than zero.',
    );
    expect(at({ circleFrom: 'diameter', diameter: 1.5e9 })).toThrow(
      'Keep each measurement under one billion so the results stay accurate.',
    );
  });
});

describe('circle formulas', () => {
  const formulas = (values: Partial<Options>) => {
    const readout = shapeReadout({ ...base, shape: 'circle', ...values });
    const section = readout.sections.find(
      (each) => each.kind === 'rows' && each.title === 'Formulas with your numbers',
    );
    return section?.kind === 'rows' ? section.rows.map((row) => `${row.label}: ${row.value}`) : [];
  };

  it('shows each formula with the radius put in', () => {
    expect(formulas({ radius: 3, unit: 'cm', decimals: 3 })).toEqual([
      'Diameter: d = 2r = 2 × 3 = 6 cm',
      'Circumference: C = 2πr = 2 × π × 3 = 18.85 cm',
      'Area: A = πr² = π × 3² = 28.274 cm²',
    ]);
  });

  it('shows each formula with a diameter, circumference or area put in', () => {
    expect(formulas({ circleFrom: 'diameter', diameter: 10, unit: 'm', decimals: 2 })).toEqual([
      'Radius: r = d ÷ 2 = 10 ÷ 2 = 5 m',
      'Circumference: C = πd = π × 10 = 31.42 m',
      'Area: A = πd² ÷ 4 = π × 10² ÷ 4 = 78.54 m²',
    ]);
    expect(
      formulas({ circleFrom: 'circumference', circumference: 20, unit: 'in', decimals: 3 }),
    ).toEqual([
      'Radius: r = C ÷ 2π = 20 ÷ (2 × π) = 3.183 in',
      'Diameter: d = C ÷ π = 20 ÷ π = 6.366 in',
      'Area: A = C² ÷ 4π = 20² ÷ (4 × π) = 31.831 in²',
    ]);
    expect(formulas({ circleFrom: 'area', area: 50, unit: 'none', decimals: 4 })).toEqual([
      'Radius: r = √(A ÷ π) = √(50 ÷ π) = 3.9894',
      'Diameter: d = 2√(A ÷ π) = 2 × √(50 ÷ π) = 7.9788',
      'Circumference: C = 2√(πA) = 2 × √(π × 50) = 25.0663',
    ]);
  });

  it('rounds results to the chosen decimals but shows the given value in full', () => {
    expect(formulas({ circleFrom: 'diameter', diameter: 2.5, decimals: 0 })).toEqual([
      'Radius: r = d ÷ 2 = 2.5 ÷ 2 = 1 cm',
      'Circumference: C = πd = π × 2.5 = 8 cm',
      'Area: A = πd² ÷ 4 = π × 2.5² ÷ 4 = 5 cm²',
    ]);
    expect(formulas({ radius: 1234567.125, decimals: 1 })[0]).toBe(
      'Diameter: d = 2r = 2 × 1,234,567.125 = 2,469,134.3 cm',
    );
  });

  it('lists the worked-out radius with the other figures, and the circle’s headline stays its area', () => {
    const readout = shapeReadout({ ...base, shape: 'circle', circleFrom: 'area', area: 50 });
    expect(readout.summary?.text).toBe('Circle: area 50 cm².');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.label)).toEqual([
      'Diameter',
      'Radius',
    ]);
  });

  it('appears for a circle only', () => {
    expect(formulas({})).toHaveLength(3);
    const sphere = shapeReadout({ ...base, shape: 'sphere' });
    expect(JSON.stringify(sphere)).not.toContain('Formulas');
  });

  it('refuses an impossible measure rather than showing a formula', () => {
    expect(() => shapeReadout({ ...base, shape: 'circle', circleFrom: 'area', area: 0 })).toThrow(
      'Area must be a number greater than zero.',
    );
  });
});

describe('fields', () => {
  it('shows only the field of the chosen circle measure', () => {
    const visible = (values: Partial<Options>) =>
      Object.entries(fields)
        .filter(([, definition]) => isVisible(definition, { ...base, ...values }))
        .map(([key]) => key);
    expect(visible({ shape: 'circle' })).toEqual([
      'shape',
      'circleFrom',
      'radius',
      'unit',
      'decimals',
    ]);
    expect(visible({ shape: 'circle', circleFrom: 'area' })).toEqual([
      'shape',
      'circleFrom',
      'area',
      'unit',
      'decimals',
    ]);
    // Other round shapes still take a radius, whatever a circle was last set to.
    expect(visible({ shape: 'sphere', circleFrom: 'area' })).toEqual([
      'shape',
      'radius',
      'unit',
      'decimals',
    ]);
  });

  it('reads an old address the same way: a circle from its radius', () => {
    const values = parseValues(fields, new URLSearchParams('shape=circle&radius=2'));
    expect(values.circleFrom).toBe('radius');
    expect(shapeReadout(values).summary?.text).toBe('Circle: area 12.566 cm².');
  });
});

describe('review: circle known answers', () => {
  const circle = (values: Partial<Options>) => figures({ shape: 'circle', ...values });
  const formulas = (values: Partial<Options>) => {
    const readout = shapeReadout({ ...base, shape: 'circle', ...values });
    const section = readout.sections.find(
      (each) => each.kind === 'rows' && each.title === 'Formulas with your numbers',
    );
    return section?.kind === 'rows' ? section.rows.map((row) => row.value) : [];
  };

  it('matches textbook values from each measure', () => {
    // A unit circle: d 2, C 6.283185307, A 3.141592654.
    expect(circle({ radius: 1 })).toEqual({ area: PI, circumference: 2 * PI, diameter: 2 });
    expect(circle({ circleFrom: 'diameter', diameter: 2 }).radius).toBe(1);
    expect(circle({ circleFrom: 'circumference', circumference: 6.283185307179586 }).radius).toBe(
      1,
    );
    expect(circle({ circleFrom: 'area', area: 3.141592653589793 }).radius).toBe(1);
    // A 12-inch pizza: 113.097 in², 37.699 in round.
    expect(formulas({ circleFrom: 'diameter', diameter: 12, unit: 'in', decimals: 3 })).toEqual([
      'r = d ÷ 2 = 12 ÷ 2 = 6 in',
      'C = πd = π × 12 = 37.699 in',
      'A = πd² ÷ 4 = π × 12² ÷ 4 = 113.097 in²',
    ]);
  });

  it('accepts one billion itself and refuses anything above', () => {
    expect(circle({ circleFrom: 'area', area: 1e9 }).area).toBe(1e9);
    expect(() => measure({ ...base, shape: 'circle', circleFrom: 'area', area: 1e9 + 1 })).toThrow(
      'under one billion',
    );
    expect(() =>
      measure({ ...base, shape: 'circle', circleFrom: 'radius', radius: -1e-9 }),
    ).toThrow('Radius must be a number greater than zero.');
  });

  it('puts the number used into the formula, even a tiny or long one', () => {
    expect(formulas({ circleFrom: 'area', area: 1e-11, decimals: 10 })[0]).toBe(
      'r = √(A ÷ π) = √(0.00000000001 ÷ π) = 0.0000017841 cm',
    );
    expect(formulas({ radius: 0.123456789012, decimals: 3 })[0]).toBe(
      'd = 2r = 2 × 0.123456789012 = 0.247 cm',
    );
    expect(formulas({ radius: 0.3, decimals: 3 })[0]).toBe('d = 2r = 2 × 0.3 = 0.6 cm');
    expect(formulas({ circleFrom: 'diameter', diameter: 1e9, decimals: 0 })[0]).toBe(
      'r = d ÷ 2 = 1,000,000,000 ÷ 2 = 500,000,000 cm',
    );
  });
});
