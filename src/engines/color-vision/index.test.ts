import { describe, expect, it } from 'vitest';
import {
  DEFICIENCIES,
  fromLinear,
  simulatePixels,
  simulateRgb,
  simulationMatrix,
  toLinear,
} from './index';

function expectMatrix(actual: readonly number[], expected: readonly number[], digits = 4) {
  expect(actual).toHaveLength(9);
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, digits));
}

describe('simulationMatrix', () => {
  // Independently published linear-RGB matrices for the Viénot 1999 method
  // (as tabulated by the DaltonLens project).
  it('matches the published protanopia matrix', () => {
    expectMatrix(
      simulationMatrix('protan'),
      [0.11238, 0.88762, 0, 0.11238, 0.88762, 0, 0.00401, -0.00401, 1],
    );
  });

  it('matches the published deuteranopia matrix', () => {
    expectMatrix(
      simulationMatrix('deutan'),
      [0.29275, 0.70725, 0, 0.29275, 0.70725, 0, -0.02234, 0.02234, 1],
    );
  });

  it('keeps white unchanged for every deficiency (rows sum to one)', () => {
    for (const kind of DEFICIENCIES) {
      const m = simulationMatrix(kind);
      for (let row = 0; row < 3; row += 1) {
        expect(m[row * 3]! + m[row * 3 + 1]! + m[row * 3 + 2]!).toBeCloseTo(1, 6);
      }
    }
  });

  it('keeps the anchor colors: blue for protan and deutan, red for tritan', () => {
    for (const kind of ['protan', 'deutan'] as const) {
      const out = simulateRgb({ r: 0, g: 0, b: 1 }, kind);
      expect(out.r).toBeCloseTo(0, 3);
      expect(out.g).toBeCloseTo(0, 3);
      expect(out.b).toBeCloseTo(1, 3);
    }
    const red = simulateRgb({ r: 1, g: 0, b: 0 }, 'tritan');
    expect(red.r).toBeCloseTo(1, 3);
    expect(red.g).toBeCloseTo(0, 3);
    expect(red.b).toBeCloseTo(0, 3);
  });

  it('is the identity at severity 0 and interpolates linearly', () => {
    expectMatrix(simulationMatrix('protan', 0), [1, 0, 0, 0, 1, 0, 0, 0, 1], 10);
    const half = simulationMatrix('deutan', 0.5);
    const full = simulationMatrix('deutan', 1);
    expect(half[0]).toBeCloseTo((1 + full[0]) / 2, 10);
    expect(half[1]).toBeCloseTo(full[1] / 2, 10);
  });

  it('clamps severity outside 0..1 and treats NaN as full', () => {
    expect(simulationMatrix('tritan', 5)).toEqual(simulationMatrix('tritan', 1));
    expect(simulationMatrix('tritan', -1)).toEqual(simulationMatrix('tritan', 0));
    expect(simulationMatrix('tritan', Number.NaN)).toEqual(simulationMatrix('tritan', 1));
  });

  it('makes red and green indistinguishable for a protanope', () => {
    // The classic confusion: pure red and a dark olive land on the same line.
    const red = simulateRgb({ r: 1, g: 0, b: 0 }, 'protan');
    expect(Math.abs(red.r - red.g)).toBeLessThan(0.01);
  });

  it('turns every color grey with achromatopsia, at its luminance', () => {
    const out = simulateRgb({ r: 0, g: 1, b: 0 }, 'achroma');
    expect(out.r).toBeCloseTo(out.g, 10);
    expect(out.g).toBeCloseTo(out.b, 10);
    expect(toLinear(out.r)).toBeCloseTo(0.7152, 6);
  });
});

describe('transfer functions', () => {
  it('round-trips every 8-bit level', () => {
    for (let level = 0; level < 256; level += 1) {
      expect(Math.round(fromLinear(toLinear(level / 255)) * 255)).toBe(level);
    }
  });

  it('clamps out-of-range linear values', () => {
    expect(fromLinear(-0.5)).toBe(0);
    expect(fromLinear(2)).toBeCloseTo(1, 12);
  });
});

describe('simulatePixels', () => {
  it('agrees with simulateRgb to within one level and leaves alpha alone', () => {
    const data = new Uint8ClampedArray([255, 0, 0, 10, 12, 200, 99, 255, 0, 0, 0, 0]);
    simulatePixels(data, 'deutan', 0.7);
    const expected = simulateRgb({ r: 12 / 255, g: 200 / 255, b: 99 / 255 }, 'deutan', 0.7);
    expect(Math.abs(data[4]! - expected.r * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[5]! - expected.g * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[6]! - expected.b * 255)).toBeLessThanOrEqual(1);
    expect([data[3], data[7], data[11]]).toEqual([10, 255, 0]);
    expect([data[8], data[9], data[10]]).toEqual([0, 0, 0]);
  });

  it('leaves pixels alone at severity 0', () => {
    const data = new Uint8ClampedArray(256 * 4);
    for (let index = 0; index < 256; index += 1)
      data.set([index, 255 - index, index, 255], index * 4);
    const copy = data.slice();
    simulatePixels(data, 'protan', 0);
    expect(data).toEqual(copy);
  });

  it('handles an empty buffer and a large one quickly', () => {
    simulatePixels(new Uint8ClampedArray(0), 'tritan');
    const big = new Uint8ClampedArray(2048 * 2048 * 4).fill(128);
    const start = performance.now();
    simulatePixels(big, 'tritan');
    expect(performance.now() - start).toBeLessThan(2000);
    expect(big[3]).toBe(128);
  });

  it('keeps neutral grays unchanged under Brettel 1997 tritanopia', () => {
    for (const v of [0, 0.2, 0.5, 0.8, 1]) {
      for (const severity of [0, 0.5, 1]) {
        const out = simulateRgb({ r: v, g: v, b: v }, 'tritan', severity);
        expect(out.r).toBeCloseTo(v, 4);
        expect(out.g).toBeCloseTo(v, 4);
        expect(out.b).toBeCloseTo(v, 4);
      }
    }
    const grays = new Uint8ClampedArray([
      0, 0, 0, 255, 64, 64, 64, 255, 128, 128, 128, 255, 255, 255, 255, 255,
    ]);
    const copy = grays.slice();
    simulatePixels(grays, 'tritan', 1);
    expect(grays).toEqual(copy);
  });

  it('uses the 485 nm cyan/blue-green half-plane for cool colors in tritanopia', () => {
    // Pure blue and teal lie on the cyan/blue-green wing: unlike single-matrix Viénot (where G === B),
    // Brettel 1997 preserves bluer B > G separation on the 485 nm half-plane.
    const blue = simulateRgb({ r: 0, g: 0, b: 1 }, 'tritan');
    expect(blue.b).toBeGreaterThan(blue.g + 0.1);
    const teal = simulateRgb({ r: 0, g: 0.7, b: 0.7 }, 'tritan');
    expect(teal.b).toBeGreaterThan(teal.g + 0.05);

    // Pixel path matches simulateRgb on both half-planes (red wing and cyan wing).
    const data = new Uint8ClampedArray([220, 60, 20, 255, 0, 140, 180, 255]);
    simulatePixels(data, 'tritan', 0.85);
    const expectedWarm = simulateRgb({ r: 220 / 255, g: 60 / 255, b: 20 / 255 }, 'tritan', 0.85);
    const expectedCool = simulateRgb({ r: 0, g: 140 / 255, b: 180 / 255 }, 'tritan', 0.85);
    expect(Math.abs(data[0]! - expectedWarm.r * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[1]! - expectedWarm.g * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[2]! - expectedWarm.b * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[4]! - expectedCool.r * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[5]! - expectedCool.g * 255)).toBeLessThanOrEqual(1);
    expect(Math.abs(data[6]! - expectedCool.b * 255)).toBeLessThanOrEqual(1);
  });
});
